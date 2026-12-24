/** The Journal's data on the device: saved dreams, the remote cache, the sync queue, image jobs and migrations. */
import * as FileSystem from 'expo-file-system';
import * as FileSystemLegacy from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { QUOTAS } from '@/apps/dreamer/features/quota/limits';
import { scopedStorageKey, storageKeys } from '@/shared/storage/schema';
import { journalStorageKeys } from '@/apps/dreamer/features/journal/storage/storageSchema';
import { getDreamIdentityKey } from '@/apps/dreamer/core/dream/identity';
import { areDreamsEqualForLocalState, normalizeDreamList, sortDreams } from '@/apps/dreamer/core/dream/utils';
import { parsePendingDreamMutationsPayload } from '@/apps/dreamer/features/journal/sync/mutationPayload';
import { GuestDreamConflictError } from './storageRead';
import { createJournalRecordStore } from '@/apps/dreamer/features/journal/storage/recordStore';
import { getItem, isSQLiteBusyError, removeItem, setItem, updateWebItem } from '@/shared/storage/deviceStore';
import { markPerformance, performanceTraceId } from '@/shared/platform/performanceTrace';
import { logger } from '@/shared/platform/logger';
import { reportSyncQueueClearedWithPending } from '@/apps/dreamer/features/journal/sync/observability';
import type {
  DreamAnalysis,
  DreamListReadResult,
  DreamMutation,
  GuestDreamMigrationOwner,
  PendingImageJob,
} from '@/apps/dreamer/core/types';

// Each user turn and its reply occupy two entries in the stored chat history.
const MAX_CHAT_HISTORY_FOR_STORAGE = 2 * (QUOTAS.plus.messagesPerDream ?? Infinity);
const IMAGE_CACHE_DIR = FileSystemLegacy.cacheDirectory ?? FileSystemLegacy.documentDirectory ?? null;
const isDataUriImage = (value?: string | null): value is string =>
  Boolean(value && value.startsWith('data:image'));

const extractBase64Payload = (value: string): string | null => {
  const separatorIndex = value.indexOf(',');
  if (separatorIndex === -1) return null;
  return value.slice(separatorIndex + 1);
};

async function persistDataUriImage(imageUrl: string, dreamId: number): Promise<string | null> {
  if (!IMAGE_CACHE_DIR) return null;
  const base64 = extractBase64Payload(imageUrl);
  if (!base64) return null;

  const extMatch = /^data:image\/(.+);base64/.exec(imageUrl);
  const extension = (extMatch?.[1] ?? 'jpg').split('+')[0];
  const dir = `${IMAGE_CACHE_DIR}dream-images/`;
  const filePath = `${dir}${dreamId}.${extension}`;

  try {
    await FileSystemLegacy.makeDirectoryAsync(dir, { intermediates: true });
    const file = new FileSystem.File(filePath);
    await file.write(base64, { encoding: 'base64' });
    return filePath;
  } catch (error) {
    if (__DEV__) {
      console.warn('Failed to persist inline image, dropping to save space', error);
    }
    return null;
  }
}

const normalizedRecordCache = new WeakMap<DreamAnalysis, DreamAnalysis>();

function storedRecord(dream: DreamAnalysis): DreamAnalysis | undefined {
  const cached = normalizedRecordCache.get(dream);
  if (cached) return cached;
  // Journal updates replace records. A complete row with ordinary image
  // references can be shared by the UI and the storage snapshot as-is.
  return Array.isArray(dream.chatHistory) && dream.chatHistory.length <= MAX_CHAT_HISTORY_FOR_STORAGE &&
    !isDataUriImage(dream.imageUrl) && !isDataUriImage(dream.thumbnailUrl) ? dream : undefined;
}

async function normalizeDreamForStorage(dream: DreamAnalysis): Promise<DreamAnalysis> {
  const cached = storedRecord(dream);
  if (cached) return cached;
  const trimmedChatHistory = Array.isArray(dream.chatHistory)
    ? dream.chatHistory.slice(-MAX_CHAT_HISTORY_FOR_STORAGE)
    : [];

  let imageUrl = dream.imageUrl;
  let thumbnailUrl = dream.thumbnailUrl;

  if (isDataUriImage(imageUrl)) {
    const persisted = await persistDataUriImage(imageUrl, dream.id);
    imageUrl = persisted ?? '';
    if (!thumbnailUrl || isDataUriImage(thumbnailUrl)) {
      thumbnailUrl = persisted ?? undefined;
    }
  } else if (thumbnailUrl && isDataUriImage(thumbnailUrl)) {
    const persisted = await persistDataUriImage(thumbnailUrl, dream.id);
    thumbnailUrl = persisted ?? undefined;
  }

  const normalized = { ...dream, imageUrl, thumbnailUrl, chatHistory: trimmedChatHistory };
  normalizedRecordCache.set(dream, normalized);
  normalizedRecordCache.set(normalized, normalized);
  return normalized;
}

async function normalizeDreamsForStorage(dreams: DreamAnalysis[]): Promise<DreamAnalysis[]> {
  // Own the list but allocate promises only for records that need work.
  const rows = new Array<DreamAnalysis>(dreams.length);
  const pending: Promise<void>[] = [];
  for (let i = 0; i < dreams.length; i++) {
    const dream = dreams[i];
    const stored = storedRecord(dream);
    if (stored) rows[i] = stored;
    else pending.push(normalizeDreamForStorage(dream).then(value => { rows[i] = value; }));
  }
  if (pending.length) await Promise.all(pending);
  return rows;
}

async function normalizeMutationsForStorage(mutations: DreamMutation[]): Promise<DreamMutation[]> {
  return Promise.all(
    mutations.map(async (mutation) => {
      const legacyMutation = mutation as DreamMutation & {
        dream?: DreamAnalysis;
        dreamId?: number;
        remoteId?: number;
      };
      const payload =
        mutation.payload && typeof mutation.payload === 'object'
          ? mutation.payload
          : {
              ...(legacyMutation.dream ? { dream: legacyMutation.dream } : {}),
              ...(legacyMutation.dreamId != null ? { dreamId: legacyMutation.dreamId } : {}),
              ...(legacyMutation.remoteId != null ? { remoteId: legacyMutation.remoteId } : {}),
            };
      const dream = payload.dream
        ? await normalizeDreamForStorage(payload.dream)
        : undefined;
      const tombstone = payload.tombstone
        ? await normalizeDreamForStorage(payload.tombstone)
        : undefined;

      if (dream || tombstone) {
        return {
          ...mutation,
          payload: {
            ...payload,
            ...(dream ? { dream } : {}),
            ...(tombstone ? { tombstone } : {}),
          },
          dream,
          dreamId: payload.dreamId,
          remoteId: payload.remoteId,
        };
      }
      return {
        ...mutation,
        payload,
        dream: payload.dream,
        dreamId: payload.dreamId,
        remoteId: payload.remoteId,
      };
    })
  );
}

// Native journal records share one engine/connection. Existing web KV semantics remain.
const nativeJournalRecords = createJournalRecordStore<DreamAnalysis>({
  database: async () => {
    // Resolve only on native access; web keeps its existing IndexedDB adapter.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { openDatabaseAsync } = require('expo-sqlite') as typeof import('expo-sqlite');
    return openDatabaseAsync('dreamer-journal-v1.db');
  },
  keyOf: getDreamIdentityKey,
  orderKey: (scope, value) => scope.startsWith('server-checkpoint-v1:') ? value.remoteId ?? 0 : value.id,
  validate: (value) => typeof value === 'object' && value !== null &&
    Number.isSafeInteger((value as DreamAnalysis).id) &&
    typeof (value as DreamAnalysis).transcript === 'string',
  encode: async (value) => JSON.stringify(value),
  onWriteProgress: (phase, counts) => markPerformance(`journal.records_${phase}`, counts),
});

async function readLegacyDreamRecords(key: string): Promise<DreamAnalysis[] | null> {
  const raw = await getItem(key, { strict: true });
  if (raw === null) return null;
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('Invalid legacy journal');
  return normalizeDreamsForStorage(parsed);
}

async function readNativeDreamRecords(key: string, firstPage?: { size: number; publish: (dreams: DreamAnalysis[]) => void }): Promise<DreamAnalysis[] | null> {
  const values = await nativeJournalRecords.read(key, () => readLegacyDreamRecords(key), firstPage);
  values?.forEach(value => normalizedRecordCache.set(value, value));
  return values;
}

/** Only complete, unmodified server rows belong to this separate checkpoint. */
export async function getServerDreamCheckpoint(userScope: string): Promise<DreamAnalysis[]> {
  if (!userScope) return [];
  try {
    const key = `server-checkpoint-v1:${userScope}`;
    const values = Platform.OS === 'web'
      ? JSON.parse(await getItem(key, { strict: true }) ?? '[]') as unknown
      : await nativeJournalRecords.read(key, async () => null, undefined,
        scopedStorageKey(storageKeys.remoteDreamsCache, userScope)) ?? [];
    if (!Array.isArray(values) || values.some(value => !Number.isSafeInteger(value?.remoteId) ||
      !value?.revisionId || !Number.isSafeInteger(value?.id) || typeof value?.transcript !== 'string')) return [];
    return values;
  } catch { return []; } // Optional optimization; corruption never authorizes deletion.
}

export async function saveServerDreamCheckpoint(dreams: DreamAnalysis[], userScope: string): Promise<void> {
  if (!userScope || dreams.some(dream => !Number.isSafeInteger(dream.remoteId) || !dream.revisionId)) return;
  const key = `server-checkpoint-v1:${userScope}`;
  if (Platform.OS === 'web') await setItem(key, JSON.stringify(dreams), { strict: true });
  else await nativeJournalRecords.write(key, dreams, async () => null);
}

export async function getSavedDreams(firstPage?: { size: number; publish: (dreams: DreamAnalysis[]) => void }): Promise<DreamListReadResult> {
  try {
    if (Platform.OS !== 'web') {
      const value = await readNativeDreamRecords(storageKeys.dreams, firstPage);
      return value === null ? { status: 'absent' } : { status: 'loaded', value: [...value] };
    }
    const savedDreams = await getItem(storageKeys.dreams, { strict: true });
    if (savedDreams == null) return { status: 'absent' };
    const dreams = JSON.parse(savedDreams) as unknown;
    if (!Array.isArray(dreams)) return { status: 'error' };
    return {
      status: 'loaded',
      value: (dreams as DreamAnalysis[]).sort((a, b) => b.id - a.id),
    };
  } catch {
    if (__DEV__) {
      console.error('Failed to retrieve dreams');
    }
    return { status: 'error' };
  }
}

/** Only apply changes made in this tab. Concurrent edits of the same entry must be retried. */
export async function commitWebGuestDreams(base: DreamAnalysis[], next: DreamAnalysis[]): Promise<DreamAnalysis[]> {
  const before = new Map(base.map(dream => [getDreamIdentityKey(dream), dream]));
  const after = new Map(next.map(dream => [getDreamIdentityKey(dream), dream]));
  const changes = [...new Set([...before.keys(), ...after.keys()])].filter(key => {
    const old = before.get(key);
    const value = after.get(key);
    return !old || !value || !areDreamsEqualForLocalState(old, value);
  });
  const encoded = new Map(await Promise.all(changes.map(async key => {
    const value = after.get(key);
    return [key, value && await normalizeDreamForStorage(value)] as const;
  })));
  let committed: DreamAnalysis[] = [];
  await updateWebItem(storageKeys.dreams, raw => {
    const rows: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(rows)) throw new Error('Invalid guest journal');
    const current = normalizeDreamList(rows);
    const latest = new Map(current.map(dream => [getDreamIdentityKey(dream), dream]));
    for (const key of changes) {
      const old = before.get(key);
      const stored = latest.get(key);
      const value = encoded.get(key);
      if (!stored && !value) continue;
      if (stored && value && areDreamsEqualForLocalState(stored, value)) continue;
      if (old || stored) {
        if (!old || !stored || !areDreamsEqualForLocalState(old, stored)) throw new GuestDreamConflictError(sortDreams(current));
      }
      if (value) latest.set(key, value);
      else latest.delete(key);
    }
    committed = sortDreams([...latest.values()]);
    return JSON.stringify(committed);
  });
  return committed;
}

export async function saveDreams(dreams: DreamAnalysis[]): Promise<void> {
  try {
    const trace = performanceTraceId();
    markPerformance('journal.storage_started', { trace, count: dreams.length });
    const normalized = await normalizeDreamsForStorage(dreams);
    markPerformance('journal.storage_normalized', { trace, count: dreams.length });
    if (Platform.OS !== 'web') await nativeJournalRecords.write(storageKeys.dreams, normalized, () => readLegacyDreamRecords(storageKeys.dreams));
    else await setItem(storageKeys.dreams, JSON.stringify(normalized), { strict: true });
    markPerformance('journal.storage_committed', { trace, count: dreams.length });
  } catch {
    if (__DEV__) {
      console.error('Failed to save dreams');
    }
    throw new Error('Failed to persist dreams to storage');
  }
}

export async function getDreamsMigrationSynced(userId: string): Promise<boolean> {
  if (!userId) return false;
  try {
    return (await getItem(`${journalStorageKeys.dreamsMigrationSyncedPrefix}${userId}`)) === 'true';
  } catch {
    return false;
  }
}

export async function setDreamsMigrationSynced(userId: string, synced: boolean): Promise<void> {
  if (!userId) return;
  await setItem(`${journalStorageKeys.dreamsMigrationSyncedPrefix}${userId}`, synced ? 'true' : 'false');
}

export async function getGuestDreamMigrationOwner(): Promise<GuestDreamMigrationOwner | null> {
  try {
    const raw = await getItem(journalStorageKeys.guestDreamMigrationOwner, { strict: true });
    if (raw == null || raw === '') return null;
    const owner: unknown = JSON.parse(raw);
    if (!owner || typeof owner !== 'object' || !('userId' in owner) ||
        typeof owner.userId !== 'string' || !owner.userId.trim() ||
        !('dreamIds' in owner) || !Array.isArray(owner.dreamIds) ||
        !owner.dreamIds.every((id: unknown) => typeof id === 'number' && Number.isFinite(id))) {
      throw new Error('Invalid guest migration attribution');
    }
    const sent = 'sent' in owner && owner.sent && typeof owner.sent === 'object'
      ? { sent: owner.sent as Record<string, string> } : {};
    return { userId: owner.userId, dreamIds: owner.dreamIds, ...sent };
  } catch {
    if (__DEV__) console.error('Failed to read guest dream migration owner');
    throw new Error('Failed to read guest dream migration owner');
  }
}

export async function setGuestDreamMigrationOwner(owner: GuestDreamMigrationOwner | null): Promise<void> {
  try {
    await setItem(journalStorageKeys.guestDreamMigrationOwner, owner ? JSON.stringify(owner) : '', { strict: true });
  } catch {
    if (__DEV__) console.error('Failed to save guest dream migration owner');
    throw new Error('Failed to save guest dream migration owner');
  }
}

// Only the scoped key is read: legacy global sync blobs predate per-user
// scoping, so they cannot be safely attributed to whichever account reads them first.
async function readScopedJson(
  baseKey: string,
  userScope?: string | null,
  options?: { strict?: boolean }
): Promise<string | null> {
  return getItem(scopedStorageKey(baseKey, userScope), options);
}

async function writeScopedJson(
  baseKey: string,
  payload: string,
  userScope?: string | null
): Promise<void> {
  await setItem(scopedStorageKey(baseKey, userScope), payload, { strict: true });
  if (userScope) {
    try {
      await removeItem(baseKey);
    } catch {
      // The scoped primary copy is durable; legacy cleanup cannot invalidate it.
    }
  }
}

export async function getCachedRemoteDreams(
  userScope?: string | null
): Promise<DreamListReadResult> {
  try {
    if (Platform.OS !== 'web') {
      const value = await readNativeDreamRecords(scopedStorageKey(storageKeys.remoteDreamsCache, userScope));
      return value === null ? { status: 'absent' } : { status: 'loaded', value };
    }
    const cachedDreams = await readScopedJson(
      storageKeys.remoteDreamsCache,
      userScope,
      { strict: true }
    );
    if (cachedDreams == null) return { status: 'absent' };
    const parsed = JSON.parse(cachedDreams) as unknown;
    if (!Array.isArray(parsed)) return { status: 'error' };
    return { status: 'loaded', value: parsed as DreamAnalysis[] };
  } catch {
    if (__DEV__) {
      console.error('Failed to read cached remote dreams');
    }
    return { status: 'error' };
  }
}

export async function saveCachedRemoteDreams(
  dreams: DreamAnalysis[],
  userScope?: string | null
): Promise<void> {
  try {
    const trace = performanceTraceId();
    markPerformance('journal.storage_started', { trace, count: dreams.length });
    const normalized = await normalizeDreamsForStorage(dreams);
    const key = scopedStorageKey(storageKeys.remoteDreamsCache, userScope);
    markPerformance('journal.storage_normalized', { trace, count: dreams.length });
    if (Platform.OS !== 'web') await nativeJournalRecords.write(key, normalized, () => readLegacyDreamRecords(key));
    else await writeScopedJson(storageKeys.remoteDreamsCache, JSON.stringify(normalized), userScope);
    markPerformance('journal.storage_committed', { trace, count: dreams.length });
  } catch (error) {
    if (__DEV__) {
      if (isSQLiteBusyError(error)) {
        logger.debug('[storageServiceReal] cache write skipped while SQLite busy');
      } else {
        console.error('Failed to cache remote dreams');
      }
    }
    throw new Error('Failed to cache remote dreams');
  }
}

async function getPendingDreamMutationsBeforeClear(userScope?: string | null): Promise<DreamMutation[]> {
  const scopedMutations = await getPendingDreamMutations(userScope);
  if (!userScope) {
    return scopedMutations;
  }

  try {
    const legacyPayload = await getItem(storageKeys.dreamMutations);
    const legacyMutations = parsePendingDreamMutationsPayload(legacyPayload, userScope);
    if (legacyMutations.length === 0) {
      return scopedMutations;
    }

    const deduped = new Map<string, DreamMutation>();
    for (const mutation of scopedMutations) {
      deduped.set(mutation.id, mutation);
    }
    for (const mutation of legacyMutations) {
      deduped.set(mutation.id, mutation);
    }
    return Array.from(deduped.values());
  } catch {
    if (__DEV__) {
      console.error('Failed to inspect legacy pending dream mutations before clearing');
    }
    return scopedMutations;
  }
}

export async function clearRemoteDreamStorage(userScope?: string | null): Promise<void> {
  if (Platform.OS !== 'web') {
    await nativeJournalRecords.clear(scopedStorageKey(storageKeys.remoteDreamsCache, userScope));
    if (userScope) await nativeJournalRecords.clear(`server-checkpoint-v1:${userScope}`);
  } else if (userScope) await removeItem(`server-checkpoint-v1:${userScope}`);
  const pendingMutations = await getPendingDreamMutationsBeforeClear(userScope);
  if (pendingMutations.length > 0) {
    reportSyncQueueClearedWithPending({
      mutations: pendingMutations,
      reason: 'clear_remote_dream_storage',
      userScope,
    });
  }

  await Promise.all([
    removeItem(scopedStorageKey(storageKeys.remoteDreamsCache, userScope)),
    removeItem(scopedStorageKey(storageKeys.dreamMutations, userScope)),
    ...(userScope ? [removeItem(storageKeys.remoteDreamsCache), removeItem(storageKeys.dreamMutations)] : []),
  ]);
}

export async function getPendingDreamMutations(userScope?: string | null): Promise<DreamMutation[]> {
  try {
    const pending = await readScopedJson(storageKeys.dreamMutations, userScope, { strict: true });
    return parsePendingDreamMutationsPayload(pending, userScope);
  } catch {
    if (__DEV__) {
      console.error('Failed to read pending dream mutations');
    }
    throw new Error('Failed to read pending dream mutations');
  }
}

export async function savePendingDreamMutations(
  mutations: DreamMutation[],
  userScope?: string | null
): Promise<void> {
  try {
    const normalized = await normalizeMutationsForStorage(mutations);
    await writeScopedJson(storageKeys.dreamMutations, JSON.stringify(normalized), userScope);
  } catch {
    if (__DEV__) {
      console.error('Failed to save pending dream mutations');
    }
    throw new Error('Failed to save pending dream mutations');
  }
}

export async function getPendingImageJobs(): Promise<PendingImageJob[]> {
  try {
    const pending = await getItem(journalStorageKeys.imageJobs);
    if (pending) {
      return JSON.parse(pending) as PendingImageJob[];
    }
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to read pending image jobs:', error);
    }
  }
  return [];
}

export async function savePendingImageJobs(jobs: PendingImageJob[]): Promise<void> {
  try {
    await setItem(journalStorageKeys.imageJobs, JSON.stringify(jobs));
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to save pending image jobs:', error);
    }
    throw new Error('Failed to save pending image jobs');
  }
}
