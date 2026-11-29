/** The capture draft: the transcript being dictated or typed, kept durably until the dream is saved. */
import { Platform } from 'react-native';
import { GUEST_RECORDING_DRAFT_KEY, recordingDraftKey } from '@/apps/dreamer/features/capture/draftStorage/storageSchema';
import {
  getIndexedDBStorage,
  getLegacyAsyncStorage,
  getSQLiteKvStore,
  loadModule,
  retryLegacyAsyncStorageLoad,
  retrySQLiteKvStoreLoad,
  webStorage,
  withKvRetry,
} from '@/shared/storage/deviceStore';
import { createSerialLock } from '@/shared/platform/serialLock';
import type { RecordingDraftReadResult, RecordingDraftScope } from '@/apps/dreamer/core/types';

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
    const { forgetCaptureQuestion } = await loadModule<typeof import('@/apps/dreamer/features/capture/conversation/questionStore')>({
      importModule: () => import('@/apps/dreamer/features/capture/conversation/questionStore'),
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      requireModule: () => require('@/apps/dreamer/features/capture/conversation/questionStore') as typeof import('@/apps/dreamer/features/capture/conversation/questionStore'),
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
