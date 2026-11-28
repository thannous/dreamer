import * as FileSystem from 'expo-file-system';
import * as FileSystemLegacy from 'expo-file-system/legacy';
import { Platform } from 'react-native';

import { QUOTAS } from '@/constants/limits';
import { DEFAULT_DAILY_REMINDER_SETTINGS } from '@/lib/dreamerNotifications';
import {
  DEFAULT_JOURNAL_LAYOUT_PREFERENCE,
  DEFAULT_LANGUAGE_PREFERENCE,
  DEFAULT_THEME_PREFERENCE,
  GUEST_RECORDING_DRAFT_KEY,
  isJournalLayoutPreference,
  recordingDraftKey,
  scopedStorageKey,
  storageKeys,
} from '@/services/storageSchema';
import { getDreamIdentityKey } from '@/lib/dreamIdentity';
import { parsePendingDreamMutationsPayload } from '@/lib/dreamMutationPayload';
import { createJournalRecordStore } from './journalRecordStore';
import {
  getIndexedDBStorage,
  getItem,
  getLegacyAsyncStorage,
  getSQLiteKvStore,
  isSQLiteBusyError,
  loadModule,
  removeItem,
  retryLegacyAsyncStorageLoad,
  retrySQLiteKvStoreLoad,
  setItem,
  webStorage,
  withKvRetry,
} from '@/shared/storage/deviceStore';
import { markPerformance, performanceTraceId } from '@/lib/performanceTrace';
import { logger } from '@/lib/logger';
import { createSerialLock } from '@/lib/serialLock';
import { reportSyncQueueClearedWithPending } from '@/lib/syncObservability';
import type {
  DreamAnalysis,
  DreamListReadResult,
  DreamMutation,
  GuestDreamMigrationOwner,
  LanguagePreference,
  JournalLayoutPreference,
  NotificationSettings,
  PendingImageJob,
  RecordingDraftReadResult,
  RecordingDraftScope,
  RecordingInputModePreference,
  RitualStepProgress,
  ThemePreference,
} from '@/lib/types';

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

async function normalizeDreamForStorage(dream: DreamAnalysis): Promise<DreamAnalysis> {
  const cached = normalizedRecordCache.get(dream);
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
  return Promise.all(dreams.map((dream) => normalizeDreamForStorage(dream)));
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

async function readNativeDreamRecords(key: string): Promise<DreamAnalysis[] | null> {
  const values = await nativeJournalRecords.read(key, () => readLegacyDreamRecords(key));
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
      : await nativeJournalRecords.read(key, async () => null) ?? [];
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

export async function getSavedDreams(): Promise<DreamListReadResult> {
  try {
    if (Platform.OS !== 'web') {
      const value = await readNativeDreamRecords(storageKeys.dreams);
      return value === null ? { status: 'absent' } : { status: 'loaded', value: [...value].sort((a, b) => b.id - a.id) };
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

export async function getSavedTranscript(scope: RecordingDraftScope): Promise<string> {
  // A badge read must not adopt a guest draft before Capture's final flush.
  const result = await withRecordingDraftLock(() => readRecordingDraft(scope, false));
  return result.status === 'loaded' ? result.value : '';
}

const loadedRecordingDraft = (value: string | null): RecordingDraftReadResult =>
  value == null ? { status: 'absent' } : { status: 'loaded', value };

type GuestRecordingDraft = RecordingDraftReadResult & { owner?: RecordingDraftScope };
const GUEST_RECORDING_DRAFT_FORMAT = 'noctalia-recording-draft-v1';

function encodeGuestRecordingDraft(value: string, owner: RecordingDraftScope = 'guest'): string {
  return JSON.stringify({ format: GUEST_RECORDING_DRAFT_FORMAT, owner, value });
}

function decodeGuestRecordingDraft(result: RecordingDraftReadResult): GuestRecordingDraft {
  if (result.status !== 'loaded') return result;
  try {
    const record = JSON.parse(result.value);
    if (record?.format === GUEST_RECORDING_DRAFT_FORMAT) {
      if (typeof record.value !== 'string' || typeof record.owner !== 'string'
        || (record.owner !== 'guest' && !record.owner.startsWith('user:'))) return { status: 'error' };
      return { status: 'loaded', value: record.value, owner: record.owner as RecordingDraftScope };
    }
  } catch {
    // Read the earlier explicit guest namespace without attributing global data.
  }
  return { ...result, owner: 'guest' };
}

// Adoption reads one key and writes two: serialize draft operations so a
// concurrent reader cannot replay a stale guest draft over a newer save.
// A lock of its own: draft operations run inside `withKvRetry`, which takes the KV lock.
const withRecordingDraftLock = createSerialLock();

async function readGuestRecordingDraft(): Promise<RecordingDraftReadResult> {
  if (Platform.OS !== 'web') {
    // A failed module initialization is retryable, not proof of no draft.
    retrySQLiteKvStoreLoad();
    const kv = await getSQLiteKvStore();
    if (!kv) return { status: 'error' };
    return await withKvRetry(async () => {
      const value = await kv.getItem(GUEST_RECORDING_DRAFT_KEY);
      if (value != null) return loadedRecordingDraft(value);

      retryLegacyAsyncStorageLoad();
      const legacy = await getLegacyAsyncStorage();
      if (!legacy) return { status: 'error' };
      const legacyValue = await legacy.getItem(GUEST_RECORDING_DRAFT_KEY);
      if (legacyValue != null) {
        await kv.setItem(GUEST_RECORDING_DRAFT_KEY, legacyValue);
        try {
          await legacy.removeItem(GUEST_RECORDING_DRAFT_KEY);
        } catch {
          // The primary copy is durable; cleanup can be retried later.
        }
      }
      return loadedRecordingDraft(legacyValue);
    });
  }

  const primary = await getIndexedDBStorage(true);
  if (primary) {
    const value = await primary.getItem(GUEST_RECORDING_DRAFT_KEY);
    if (value != null) return loadedRecordingDraft(value);
    if (!webStorage) return loadedRecordingDraft(null);
    const legacyValue = webStorage.getItem(GUEST_RECORDING_DRAFT_KEY);
    if (legacyValue != null) {
      await primary.setItem(GUEST_RECORDING_DRAFT_KEY, legacyValue);
      try {
        webStorage.removeItem(GUEST_RECORDING_DRAFT_KEY);
      } catch {
        // Keep the confirmed primary copy even if legacy cleanup fails.
      }
    }
    return loadedRecordingDraft(legacyValue);
  }

  // localStorage is authoritative only when IndexedDB is truly unavailable,
  // not when opening or reading an existing IndexedDB database failed.
  return webStorage ? loadedRecordingDraft(webStorage.getItem(GUEST_RECORDING_DRAFT_KEY)) : { status: 'error' };
}

// Account keys postdate the legacy stores: only the primary store holds them.
async function readAccountRecordingDraft(key: string): Promise<RecordingDraftReadResult> {
  if (Platform.OS !== 'web') {
    retrySQLiteKvStoreLoad();
    const kv = await getSQLiteKvStore();
    if (!kv) return { status: 'error' };
    return loadedRecordingDraft(await withKvRetry(() => kv.getItem(key)));
  }
  const primary = await getIndexedDBStorage(true);
  if (primary) return loadedRecordingDraft(await primary.getItem(key));
  return webStorage ? loadedRecordingDraft(webStorage.getItem(key)) : { status: 'error' };
}

async function writeRecordingDraft(key: string, transcript: string): Promise<void> {
  // Match the readers' authority. An empty primary value is a durable
  // tombstone: failed legacy cleanup cannot resurrect a journal-saved draft.
  const hasLegacyCopy = key === GUEST_RECORDING_DRAFT_KEY;
  if (Platform.OS !== 'web') {
    retrySQLiteKvStoreLoad();
    const kv = await getSQLiteKvStore();
    if (!kv) throw new Error('Recording draft primary storage unavailable');
    await withKvRetry(() => kv.setItem(key, transcript));
    if (!hasLegacyCopy) return;
    try {
      const legacy = await getLegacyAsyncStorage();
      await legacy?.removeItem(key);
    } catch {
      // The primary write is durable; legacy cleanup is optional.
    }
    return;
  }

  const primary = await getIndexedDBStorage(true);
  if (primary) {
    await primary.setItem(key, transcript);
    if (!hasLegacyCopy) return;
    try {
      webStorage?.removeItem(key);
    } catch {
      // Keep the confirmed primary value even if legacy cleanup fails.
    }
    return;
  }
  if (!webStorage) throw new Error('Recording draft durable storage unavailable');
  webStorage.setItem(key, transcript);
}

/**
 * Capture must not confuse an unreadable primary store with an empty draft.
 * Legacy data is consulted/migrated only after a successful primary read.
 * This API distinguishes unreadable from absent. Neither transcript reader
 * reports an in-memory fallback as durable or exposes a legacy value after a
 * primary read failure.
 *
 * Each account reads only its own draft, so signing out never exposes it to the
 * next guest or account. A guest draft follows the account that signs in, and
 * only into an empty account draft: two texts are never merged or dropped.
 */
/**
 * The guest's last capture question can quote a draft that has moved into an account, so it
 * does not stay behind; best-effort, and loaded lazily like AsyncStorage itself here.
 */
async function forgetGuestCaptureQuestion(): Promise<void> {
  try {
    const { forgetCaptureQuestion } = await loadModule<typeof import('@/services/captureQuestionStore')>({
      importModule: () => import('@/services/captureQuestionStore'),
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      requireModule: () => require('@/services/captureQuestionStore') as typeof import('@/services/captureQuestionStore'),
    });
    await forgetCaptureQuestion('guest');
  } catch {
    // The record names its draft by a digest only and is overwritten by the next question.
  }
}

export function getRecordingDraft(scope: RecordingDraftScope): Promise<RecordingDraftReadResult> {
  return withRecordingDraftLock(() => readRecordingDraft(scope));
}

async function readRecordingDraft(scope: RecordingDraftScope, adoptGuest = true): Promise<RecordingDraftReadResult> {
  try {
    if (scope === 'guest') {
      const guest = decodeGuestRecordingDraft(await readGuestRecordingDraft());
      if (guest.status !== 'loaded') return guest;
      return { status: 'loaded', value: guest.owner === 'guest' ? guest.value : '' };
    }
    const key = recordingDraftKey(scope);
    const own = await readAccountRecordingDraft(key);
    if (!adoptGuest || own.status === 'error' || (own.status === 'loaded' && own.value)) return own;

    const guest = decodeGuestRecordingDraft(await readGuestRecordingDraft());
    if (guest.status === 'error') return guest;
    if (guest.status === 'absent' || !guest.value || (guest.owner !== 'guest' && guest.owner !== scope)) return own;
    // Persist ownership in the same record as the text before copying it. A
    // crash or failed cleanup cannot expose it to the next guest or account.
    if (guest.owner === 'guest') {
      await writeRecordingDraft(GUEST_RECORDING_DRAFT_KEY, encodeGuestRecordingDraft(guest.value, scope));
    }
    await writeRecordingDraft(key, guest.value);
    await forgetGuestCaptureQuestion();
    try {
      await writeRecordingDraft(GUEST_RECORDING_DRAFT_KEY, '');
    } catch {
      // The account copy and its ownership claim are durable; retry cleanup later.
    }
    return { status: 'loaded', value: guest.value };
  } catch {
    return { status: 'error' };
  }
}

export async function saveTranscript(transcript: string, scope: RecordingDraftScope): Promise<void> {
  try {
    await withRecordingDraftLock(async () => {
      if (scope !== 'guest') {
        if (!transcript) {
          const pending = decodeGuestRecordingDraft(await readGuestRecordingDraft());
          if (pending.status === 'error') throw new Error('Recording draft ownership unavailable');
          if (pending.status === 'loaded' && pending.owner === scope && pending.value) {
            // Do not publish an account clear while its earlier claim could
            // resurrect the journaled text. Preserve a failed initial copy first.
            const own = await readAccountRecordingDraft(recordingDraftKey(scope));
            if (own.status === 'error') throw new Error('Recording draft owner unavailable');
            if (own.status === 'absent' || !own.value) await writeRecordingDraft(recordingDraftKey(scope), pending.value);
            await writeRecordingDraft(GUEST_RECORDING_DRAFT_KEY, '');
            await forgetGuestCaptureQuestion();
          }
        }
        return writeRecordingDraft(recordingDraftKey(scope), transcript);
      }
      const pending = decodeGuestRecordingDraft(await readGuestRecordingDraft());
      if (pending.status === 'error') throw new Error('Recording draft ownership unavailable');
      if (pending.status === 'loaded' && pending.owner && pending.owner !== 'guest' && pending.value) {
        // If copying a claimed draft failed, preserve that owner's recovery copy
        // before a new guest can replace this record. A failure leaves both intact.
        const ownerKey = recordingDraftKey(pending.owner);
        const own = await readAccountRecordingDraft(ownerKey);
        if (own.status === 'error') throw new Error('Recording draft owner unavailable');
        if (own.status === 'absent' || !own.value) await writeRecordingDraft(ownerKey, pending.value);
      }
      await writeRecordingDraft(GUEST_RECORDING_DRAFT_KEY, encodeGuestRecordingDraft(transcript));
    });
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to save transcript:', error);
    }
    throw new Error('Failed to save transcript');
  }
}

export async function clearSavedTranscript(scope: RecordingDraftScope): Promise<void> {
  try {
    await saveTranscript('', scope);
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to clear transcript:', error);
    }
    // Non-critical operation, don't throw
  }
}

export async function getNotificationSettings(): Promise<NotificationSettings> {
  try {
    const savedSettings = await getItem(storageKeys.notificationSettings);
    if (savedSettings) {
      const parsed = JSON.parse(savedSettings) as unknown;

      // Handle migration from old format with isEnabled to new format with separate flags
      if (
        typeof parsed === 'object' &&
        parsed !== null &&
        'isEnabled' in parsed &&
        !('weekdayEnabled' in parsed)
      ) {
        const oldFormat = parsed as { isEnabled: boolean; weekdayTime?: string; weekendTime?: string };
        const migratedSettings: NotificationSettings = {
          weekdayEnabled: oldFormat.isEnabled,
          weekdayTime: oldFormat.weekdayTime || DEFAULT_DAILY_REMINDER_SETTINGS.weekdayTime,
          weekendEnabled: oldFormat.isEnabled,
          weekendTime: oldFormat.weekendTime || DEFAULT_DAILY_REMINDER_SETTINGS.weekendTime,
        };
        // Save migrated settings back to storage
        await saveNotificationSettings(migratedSettings);
        return migratedSettings;
      }

      return parsed as NotificationSettings;
    }
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to retrieve notification settings:', error);
    }
  }
  return { ...DEFAULT_DAILY_REMINDER_SETTINGS };
}

export async function saveNotificationSettings(settings: NotificationSettings): Promise<void> {
  try {
    await setItem(storageKeys.notificationSettings, JSON.stringify(settings));
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to save notification settings:', error);
    }
    throw new Error('Failed to save notification settings');
  }
}

export async function getThemePreference(): Promise<ThemePreference> {
  try {
    const savedPreference = await getItem(storageKeys.themePreference);
    if (savedPreference) {
      return JSON.parse(savedPreference) as ThemePreference;
    }
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to retrieve theme preference:', error);
    }
  }
  return DEFAULT_THEME_PREFERENCE;
}

export async function saveThemePreference(preference: ThemePreference): Promise<void> {
  try {
    await setItem(storageKeys.themePreference, JSON.stringify(preference));
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to save theme preference:', error);
    }
    throw new Error('Failed to save theme preference');
  }
}

export async function getLanguagePreference(): Promise<LanguagePreference> {
  try {
    const savedPreference = await getItem(storageKeys.languagePreference);
    if (savedPreference) {
      return JSON.parse(savedPreference) as LanguagePreference;
    }
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to retrieve language preference:', error);
    }
  }
  return DEFAULT_LANGUAGE_PREFERENCE;
}

export async function saveLanguagePreference(preference: LanguagePreference): Promise<void> {
  try {
    await setItem(storageKeys.languagePreference, JSON.stringify(preference));
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to save language preference:', error);
    }
    throw new Error('Failed to save language preference');
  }
}

export async function getJournalLayoutPreference(): Promise<JournalLayoutPreference> {
  try {
    const savedPreference = await getItem(storageKeys.journalLayoutPreference);
    if (savedPreference) {
      const parsed = JSON.parse(savedPreference) as unknown;
      if (isJournalLayoutPreference(parsed)) {
        return parsed;
      }
    }
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to retrieve journal layout preference:', error);
    }
  }
  return DEFAULT_JOURNAL_LAYOUT_PREFERENCE;
}

export async function saveJournalLayoutPreference(preference: JournalLayoutPreference): Promise<void> {
  try {
    await setItem(storageKeys.journalLayoutPreference, JSON.stringify(preference));
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to save journal layout preference:', error);
    }
    throw new Error('Failed to save journal layout preference');
  }
}

export async function getRecordingInputModePreference(
  actorScope?: string | null
): Promise<RecordingInputModePreference | null> {
  try {
    const scopedKey = scopedStorageKey(storageKeys.recordingInputModePreference, actorScope);
    const savedPreference =
      (await getItem(scopedKey)) ??
      (actorScope === 'guest' ? await getItem(storageKeys.recordingInputModePreference) : null);
    if (savedPreference) {
      const parsed = JSON.parse(savedPreference);
      if (parsed === 'text' || parsed === 'voice') {
        return parsed;
      }
    }
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to retrieve recording input mode preference:', error);
    }
  }
  return null;
}

export async function saveRecordingInputModePreference(
  preference: RecordingInputModePreference,
  actorScope?: string | null
): Promise<void> {
  try {
    await setItem(
      scopedStorageKey(storageKeys.recordingInputModePreference, actorScope),
      JSON.stringify(preference)
    );
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to save recording input mode preference:', error);
    }
    throw new Error('Failed to save recording input mode preference');
  }
}

/**
 * Whether the in-app "morning reminder" opt-in card was dismissed. Once true the
 * card never comes back; the user can still enable reminders from Settings.
 */
export async function getReminderPromptDismissed(): Promise<boolean> {
  try {
    const savedPreference = await getItem(storageKeys.reminderPromptDismissed);
    if (savedPreference) {
      return JSON.parse(savedPreference) === true;
    }
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to retrieve reminder prompt state:', error);
    }
  }
  return false;
}

export async function saveReminderPromptDismissed(dismissed: boolean): Promise<void> {
  try {
    await setItem(storageKeys.reminderPromptDismissed, JSON.stringify(dismissed));
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to save reminder prompt state:', error);
    }
    throw new Error('Failed to save reminder prompt state');
  }
}

/**
 * Whether the "analysis may be outdated" banner on a dream was closed. Once true it
 * never comes back; the next-step card still offers the update.
 */
export async function getStaleAnalysisBannerDismissed(): Promise<boolean> {
  try {
    const savedPreference = await getItem(storageKeys.staleAnalysisBannerDismissed);
    if (savedPreference) {
      return JSON.parse(savedPreference) === true;
    }
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to retrieve stale analysis banner state:', error);
    }
  }
  return false;
}

export async function saveStaleAnalysisBannerDismissed(dismissed: boolean): Promise<void> {
  try {
    await setItem(storageKeys.staleAnalysisBannerDismissed, JSON.stringify(dismissed));
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to save stale analysis banner state:', error);
    }
    throw new Error('Failed to save stale analysis banner state');
  }
}

export async function getRecordingVoiceHintCompleted(actorScope?: string | null): Promise<boolean> {
  try {
    const savedFlag = await getItem(scopedStorageKey(storageKeys.recordingVoiceHintCompleted, actorScope));
    if (savedFlag) {
      return JSON.parse(savedFlag) === true;
    }
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to retrieve recording voice hint flag:', error);
    }
  }
  return false;
}

export async function saveRecordingVoiceHintCompleted(
  completed: boolean,
  actorScope?: string | null
): Promise<void> {
  try {
    await setItem(
      scopedStorageKey(storageKeys.recordingVoiceHintCompleted, actorScope),
      JSON.stringify(completed)
    );
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to save recording voice hint flag:', error);
    }
    throw new Error('Failed to save recording voice hint flag');
  }
}

export async function getRitualPreference(): Promise<string | null> {
  try {
    const savedPreference = await getItem(storageKeys.ritualPreference);
    if (savedPreference) {
      return JSON.parse(savedPreference) as string;
    }
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to retrieve ritual preference:', error);
    }
  }
  return null;
}

export async function saveRitualPreference(preference: string): Promise<void> {
  try {
    await setItem(storageKeys.ritualPreference, JSON.stringify(preference));
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to save ritual preference:', error);
    }
    throw new Error('Failed to save ritual preference');
  }
}

export async function getRitualStepProgress(): Promise<RitualStepProgress | null> {
  try {
    const savedProgress = await getItem(storageKeys.ritualProgress);
    if (savedProgress) {
      return JSON.parse(savedProgress) as RitualStepProgress;
    }
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to retrieve ritual step progress:', error);
    }
  }
  return null;
}

export async function saveRitualStepProgress(progress: RitualStepProgress): Promise<void> {
  try {
    await setItem(storageKeys.ritualProgress, JSON.stringify(progress));
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to save ritual step progress:', error);
    }
    throw new Error('Failed to save ritual step progress');
  }
}

export async function getFirstLaunchCompleted(): Promise<boolean> {
  try {
    const savedFlag = await getItem(storageKeys.firstLaunchCompleted);
    if (savedFlag) {
      return JSON.parse(savedFlag) as boolean;
    }
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to retrieve first launch flag:', error);
    }
  }
  return false;
}

export async function saveFirstLaunchCompleted(completed: boolean): Promise<void> {
  try {
    await setItem(storageKeys.firstLaunchCompleted, JSON.stringify(completed));
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to save first launch flag:', error);
    }
    throw new Error('Failed to save first launch flag');
  }
}

export async function getLastSeenReleaseNotesVersion(): Promise<string | null> {
  try {
    const savedVersion = await getItem(storageKeys.lastSeenReleaseNotesVersion);
    if (!savedVersion) return null;
    const parsed = JSON.parse(savedVersion) as unknown;
    return typeof parsed === 'string' && parsed.length > 0 ? parsed : null;
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to retrieve release notes version:', error);
    }
    return null;
  }
}

export async function saveLastSeenReleaseNotesVersion(version: string): Promise<void> {
  try {
    await setItem(storageKeys.lastSeenReleaseNotesVersion, JSON.stringify(version));
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to save release notes version:', error);
    }
    throw new Error('Failed to save release notes version');
  }
}

/**
 * Low-level storage for the versioned onboarding state machine.
 *
 * Validation and migration intentionally live in lib/onboardingState so both
 * real and mock storage follow the exact same state rules.
 */
export async function getOnboardingStateSnapshot(actorScope: string): Promise<string | null> {
  return getItem(scopedStorageKey(storageKeys.onboardingState, actorScope));
}

export async function saveOnboardingStateSnapshot(
  actorScope: string,
  serializedState: string
): Promise<void> {
  await setItem(scopedStorageKey(storageKeys.onboardingState, actorScope), serializedState);
}

export async function getOnboardingGuestClaimedBy(): Promise<string | null> {
  const savedUserId = await getItem(storageKeys.onboardingGuestClaimedBy);
  if (!savedUserId) return null;

  try {
    const parsed = JSON.parse(savedUserId) as unknown;
    return typeof parsed === 'string' && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export async function saveOnboardingGuestClaimedBy(userId: string): Promise<void> {
  await setItem(storageKeys.onboardingGuestClaimedBy, JSON.stringify(userId));
}

export async function getPendingRecordingNotification(): Promise<'/recording' | null> {
  const serialized = await getItem(storageKeys.pendingRecordingNotification);
  if (!serialized) return null;

  try {
    const parsed = JSON.parse(serialized) as unknown;
    if (parsed === '/recording') return parsed;
    if (
      parsed &&
      typeof parsed === 'object' &&
      'url' in parsed &&
      (parsed as { url?: unknown }).url === '/recording'
    ) {
      return '/recording';
    }
  } catch {
    // Corrupted notification intents are ignored and cleaned up by the caller.
  }
  return null;
}

export async function savePendingRecordingNotification(url: '/recording'): Promise<void> {
  await setItem(
    storageKeys.pendingRecordingNotification,
    JSON.stringify({ url, queuedAt: Date.now() })
  );
}

export async function clearPendingRecordingNotification(): Promise<void> {
  await removeItem(storageKeys.pendingRecordingNotification);
}

export async function getPendingAuthReturn(): Promise<string | null> {
  return getItem(storageKeys.authReturn, { strict: true });
}

export async function savePendingAuthReturn(serialized: string): Promise<void> {
  await setItem(storageKeys.authReturn, serialized, { strict: true });
}

export async function getDreamsMigrationSynced(userId: string): Promise<boolean> {
  if (!userId) return false;
  try {
    return (await getItem(`${storageKeys.dreamsMigrationSyncedPrefix}${userId}`)) === 'true';
  } catch {
    return false;
  }
}

export async function setDreamsMigrationSynced(userId: string, synced: boolean): Promise<void> {
  if (!userId) return;
  await setItem(`${storageKeys.dreamsMigrationSyncedPrefix}${userId}`, synced ? 'true' : 'false');
}

export async function getGuestDreamMigrationOwner(): Promise<GuestDreamMigrationOwner | null> {
  try {
    const raw = await getItem(storageKeys.guestDreamMigrationOwner, { strict: true });
    if (raw == null || raw === '') return null;
    const owner: unknown = JSON.parse(raw);
    if (!owner || typeof owner !== 'object' || !('userId' in owner) ||
        typeof owner.userId !== 'string' || !owner.userId.trim() ||
        !('dreamIds' in owner) || !Array.isArray(owner.dreamIds) ||
        !owner.dreamIds.every((id: unknown) => typeof id === 'number' && Number.isFinite(id))) {
      throw new Error('Invalid guest migration attribution');
    }
    return { userId: owner.userId, dreamIds: owner.dreamIds };
  } catch {
    if (__DEV__) console.error('Failed to read guest dream migration owner');
    throw new Error('Failed to read guest dream migration owner');
  }
}

export async function setGuestDreamMigrationOwner(owner: GuestDreamMigrationOwner | null): Promise<void> {
  try {
    await setItem(storageKeys.guestDreamMigrationOwner, owner ? JSON.stringify(owner) : '', { strict: true });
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
    const pending = await getItem(storageKeys.imageJobs);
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
    await setItem(storageKeys.imageJobs, JSON.stringify(jobs));
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to save pending image jobs:', error);
    }
    throw new Error('Failed to save pending image jobs');
  }
}
