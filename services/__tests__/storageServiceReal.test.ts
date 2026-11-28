/**
 * @jest-environment jsdom
 */
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { DreamAnalysis } from '../../lib/types';

type AnyFunction = (...args: any[]) => any;
const typedJestFn = <T extends AnyFunction>() => jest.fn() as jest.MockedFunction<T>;

function deferredValue<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => { resolve = res; });
  return { promise, resolve };
}

const requireLoadedDreams = (result: {
  status: string;
  value?: DreamAnalysis[];
}): DreamAnalysis[] => {
  expect(result.status).toBe('loaded');
  return result.value ?? [];
};

// Fault injection and durable-value checks use the text inside the persisted
// ownership record; asserting the JSON layout would duplicate implementation.
function persistedDraftText(value: string | null | undefined): string | null | undefined {
  if (value == null) return value;
  try {
    const record = JSON.parse(value);
    return record?.format === 'noctalia-recording-draft-v1' ? record.value : value;
  } catch { return value; }
}

const DREAMS_STORAGE_KEY = 'gemini_dream_journal_dreams';
const REMOTE_DREAMS_CACHE_KEY = 'gemini_dream_journal_remote_dreams_cache';
const DREAM_MUTATIONS_KEY = 'gemini_dream_journal_pending_mutations';
const IMAGE_JOBS_KEY = 'gemini_dream_journal_pending_image_jobs';
const RECORDING_TRANSCRIPT_KEY = 'gemini_dream_journal_recording_transcript';
const GUEST_DRAFT_KEY = `${RECORDING_TRANSCRIPT_KEY}:guest`;
const NOTIFICATION_SETTINGS_KEY = 'gemini_dream_journal_notification_settings';
const THEME_PREFERENCE_KEY = 'gemini_dream_journal_theme_preference';
const LANGUAGE_PREFERENCE_KEY = 'gemini_dream_journal_language_preference';
const RECORDING_INPUT_MODE_PREFERENCE_KEY = 'gemini_dream_journal_recording_input_mode_preference';
const RECORDING_VOICE_HINT_COMPLETED_KEY = 'gemini_dream_journal_recording_voice_hint_completed_v1';
const RITUAL_PREFERENCE_KEY = 'gemini_dream_journal_ritual_preference';
const RITUAL_PROGRESS_KEY = 'gemini_dream_journal_ritual_progress';
const FIRST_LAUNCH_COMPLETED_KEY = 'gemini_dream_journal_first_launch_completed';
const LAST_SEEN_RELEASE_NOTES_VERSION_KEY = 'gemini_dream_journal_last_seen_release_notes_version';
const ONBOARDING_STATE_KEY = 'gemini_dream_journal_onboarding_state_v2';
const ONBOARDING_GUEST_CLAIMED_BY_KEY = 'gemini_dream_journal_onboarding_guest_claimed_by_v2';
const PENDING_RECORDING_NOTIFICATION_KEY = 'gemini_dream_journal_pending_recording_notification_v1';
const DREAMS_MIGRATION_SYNCED_PREFIX = 'gemini_dream_journal_dreams_migration_synced_';

const mockAsyncStorage = {
  getItem: typedJestFn<(key: string) => Promise<string | null>>(),
  setItem: typedJestFn<(key: string, value: string) => Promise<void>>(),
  removeItem: typedJestFn<(key: string) => Promise<void>>(),
};

const mockReportSyncQueueClearedWithPending = jest.fn();
const mockForgetCaptureQuestion = jest.fn(async (_scope?: string) => undefined);

jest.mock('@/services/captureQuestionStore', () => ({
  forgetCaptureQuestion: (scope?: string) => mockForgetCaptureQuestion(scope),
}));

// Exercise the real record-store SQL against SQLite while retaining legacy KV fixtures.
jest.mock('expo-sqlite', () => {
  const { DatabaseSync } = jest.requireActual('node:sqlite') as typeof import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  const adapter = {
    execAsync: async (sql: string) => { db.exec(sql); },
    getAllAsync: async (sql: string, ...args: (string | number | null)[]) => db.prepare(sql).all(...args),
    runAsync: async (sql: string, ...args: (string | number | null)[]) => db.prepare(sql).run(...args),
    withExclusiveTransactionAsync: async (task: (tx: unknown) => Promise<void>) => {
      db.exec('BEGIN IMMEDIATE');
      try { await task(adapter); db.exec('COMMIT'); }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    },
  };
  return { openDatabaseAsync: async () => adapter };
});

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: mockAsyncStorage,
}));

jest.mock('@/apps/dreamer/features/journal/sync/observability', () => ({
  reportSyncQueueClearedWithPending: (...args: unknown[]) =>
    mockReportSyncQueueClearedWithPending(...args),
}));

const createFakeIndexedDB = (initialValues?: Record<string, string>) => {
  const stores = new Map<string, Map<string, string>>();
  if (initialValues) stores.set('storage', new Map(Object.entries(initialValues)));
  const schedule = (cb: () => void) => Promise.resolve().then(cb);

  class FakeDB {
    onversionchange: (() => void) | null = null;
    objectStoreNames = {
      contains: (name: string) => stores.has(name),
    };

    createObjectStore(name: string) {
      if (!stores.has(name)) {
        stores.set(name, new Map());
      }
      return {};
    }

    transaction(name: string) {
      if (!stores.has(name)) {
        stores.set(name, new Map());
      }
      const storeData = stores.get(name)!;
      const tx = { onabort: undefined as undefined | (() => void), oncomplete: undefined as undefined | (() => void), error: null as Error | null };
      const store = {
        get: (key: string) => {
          const request = { result: storeData.get(key), error: null } as any;
          schedule(() => tx.oncomplete?.());
          return request;
        },
        put: (value: string, key: string) => {
          storeData.set(key, value);
          const request = { result: key, error: null } as any;
          schedule(() => tx.oncomplete?.());
          return request;
        },
        delete: (key: string) => {
          storeData.delete(key);
          const request = { result: undefined, error: null } as any;
          schedule(() => tx.oncomplete?.());
          return request;
        },
      };
      (tx as any).objectStore = () => store;
      return tx as any;
    }

    close() {}
  }

  return {
    open: () => {
      const request = { result: new FakeDB(), error: null } as any;
      schedule(() => {
        request.onupgradeneeded?.();
        request.onsuccess?.();
      });
      return request;
    },
  } as any;
};

describe('storageServiceReal', () => {
  beforeEach(async () => {
    jest.resetModules();
    jest.clearAllMocks();
    localStorage.clear();
    mockAsyncStorage.getItem.mockReset().mockResolvedValue(null);
    mockAsyncStorage.setItem.mockReset().mockResolvedValue(undefined);
    mockAsyncStorage.removeItem.mockReset().mockResolvedValue(undefined);
    mockReportSyncQueueClearedWithPending.mockReset();
    const { Platform } = require('react-native');
    Platform.OS = 'web';
  });

  describe('strict recording draft storage', () => {
    function nativeStore(initialValue: string | null) {
      const { Platform } = require('react-native');
      Platform.OS = 'android';
      const values = new Map<string, string>();
      if (initialValue != null) values.set(GUEST_DRAFT_KEY, initialValue);
      const kv = {
        getItem: typedJestFn<(key: string) => Promise<string | null>>()
          .mockImplementation(async (key) => values.get(key) ?? null),
        setItem: typedJestFn<(key: string, value: string) => Promise<void>>()
          .mockImplementation(async (key, value) => { values.set(key, value); }),
        removeItem: typedJestFn<(key: string) => Promise<void>>()
          .mockImplementation(async (key) => { values.delete(key); }),
      };
      jest.doMock('expo-sqlite/kv-store', () => ({ default: kv }));
      jest.doMock('@react-native-async-storage/async-storage', () => ({ default: mockAsyncStorage }));
      return { kv, values };
    }

    it.each(['new draft', ''])('rejects an exhausted native write of %j without changing authority', async (value: string) => {
      jest.useFakeTimers();
      try {
        const { kv, values } = nativeStore('original native draft');
        kv.setItem.mockRejectedValue(new Error('SQLITE_BUSY'));
        kv.removeItem.mockRejectedValue(new Error('SQLITE_BUSY'));
        const storage = require('../storageServiceReal');
        const pending = storage.saveTranscript(value, 'guest').then(() => null, (error: unknown) => error);
        await jest.runAllTimersAsync();
        expect(await pending).toEqual(new Error('Failed to save transcript'));
        expect(kv.setItem).toHaveBeenCalledTimes(3);
        expect(kv.removeItem).not.toHaveBeenCalled();
        expect(mockAsyncStorage.setItem).not.toHaveBeenCalled();
        expect(mockAsyncStorage.removeItem).not.toHaveBeenCalled();
        expect(persistedDraftText(values.get(GUEST_DRAFT_KEY))).toBe('original native draft');
        expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'loaded', value: 'original native draft' });

        kv.setItem.mockImplementation(async (key, saved) => { values.set(key, saved); });
        await storage.saveTranscript(value, 'guest');
        expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'loaded', value });
      } finally {
        await jest.runAllTimersAsync();
        jest.useRealTimers();
      }
    });

    it('keeps a durable empty tombstone when native legacy cleanup fails', async () => {
      const { kv, values } = nativeStore('already journaled');
      mockAsyncStorage.getItem.mockResolvedValue('stale legacy dream');
      mockAsyncStorage.removeItem.mockRejectedValue(new Error('legacy cleanup failed'));
      const storage = require('../storageServiceReal');
      await storage.saveTranscript('', 'guest');
      expect(kv.setItem.mock.calls.some(([key, value]) => key === GUEST_DRAFT_KEY && persistedDraftText(value) === '')).toBe(true);
      expect(kv.removeItem).not.toHaveBeenCalled();
      expect(persistedDraftText(values.get(GUEST_DRAFT_KEY))).toBe('');
      expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'loaded', value: '' });
      expect(mockAsyncStorage.getItem).not.toHaveBeenCalled();
    });

    it('requires native primary storage even when legacy writes would succeed', async () => {
      const { kv } = nativeStore('original native draft');
      let unavailable = true;
      jest.doMock('expo-sqlite/kv-store', () => {
        if (unavailable) throw new Error('primary unavailable');
        return { default: kv };
      });
      const storage = require('../storageServiceReal');
      await expect(storage.saveTranscript('cannot claim durable', 'guest')).rejects.toThrow('Failed to save transcript');
      await expect(storage.saveTranscript('', 'guest')).rejects.toThrow('Failed to save transcript');
      expect(mockAsyncStorage.setItem).not.toHaveBeenCalled();
      expect(mockAsyncStorage.removeItem).not.toHaveBeenCalled();
      unavailable = false;
      await storage.saveTranscript('recovered native draft', 'guest');
      expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'loaded', value: 'recovered native draft' });
    });

    it.each(['onblocked', 'onerror'])('rejects draft writes after IndexedDB %s without changing localStorage', async (event: string) => {
      const previous = globalThis.indexedDB;
      try {
        (globalThis as any).indexedDB = { open: () => {
          const request: any = { error: new Error('primary unavailable') };
          Promise.resolve().then(() => request[event]?.());
          return request;
        } };
        localStorage.setItem(GUEST_DRAFT_KEY, 'stale legacy dream');
        const storage = require('../storageServiceReal');
        await expect(storage.saveTranscript('new draft', 'guest')).rejects.toThrow('Failed to save transcript');
        await expect(storage.saveTranscript('', 'guest')).rejects.toThrow('Failed to save transcript');
        expect(persistedDraftText(localStorage.getItem(GUEST_DRAFT_KEY))).toBe('stale legacy dream');
        expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'error' });
      } finally {
        (globalThis as any).indexedDB = previous;
      }
    });

    it('retains a web empty tombstone when stale localStorage cannot be removed', async () => {
      const previous = globalThis.indexedDB;
      const remove = jest.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('cleanup denied'); });
      try {
        (globalThis as any).indexedDB = createFakeIndexedDB({ [GUEST_DRAFT_KEY]: 'already journaled' });
        localStorage.setItem(GUEST_DRAFT_KEY, 'stale legacy dream');
        const storage = require('../storageServiceReal');
        await storage.saveTranscript('', 'guest');
        expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'loaded', value: '' });
        expect(persistedDraftText(localStorage.getItem(GUEST_DRAFT_KEY))).toBe('stale legacy dream');
      } finally {
        remove.mockRestore();
        (globalThis as any).indexedDB = previous;
      }
    });

    it.each(['new web draft', ''])('rejects an aborted IndexedDB write of %j and preserves the primary copy', async (value: string) => {
      const previous = globalThis.indexedDB;
      const factory = createFakeIndexedDB({ [GUEST_DRAFT_KEY]: 'original web draft' });
      const open = factory.open;
      let abortWrites = true;
      factory.open = () => {
        const request = open();
        const transaction = request.result.transaction.bind(request.result);
        request.result.transaction = (name: string, mode: string) => {
          if (!abortWrites || mode !== 'readwrite') return transaction(name, mode);
          const tx: any = { error: new Error('transaction aborted') };
          tx.objectStore = () => ({ put: () => {
            Promise.resolve().then(() => tx.onabort?.());
            return {};
          } });
          return tx;
        };
        return request;
      };
      try {
        (globalThis as any).indexedDB = factory;
        localStorage.setItem(GUEST_DRAFT_KEY, 'stale legacy dream');
        const storage = require('../storageServiceReal');
        await expect(storage.saveTranscript(value, 'guest')).rejects.toThrow('Failed to save transcript');
        expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'loaded', value: 'original web draft' });
        expect(persistedDraftText(localStorage.getItem(GUEST_DRAFT_KEY))).toBe('stale legacy dream');
        abortWrites = false;
        await storage.saveTranscript(value, 'guest');
        expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'loaded', value });
      } finally {
        (globalThis as any).indexedDB = previous;
      }
    });

    it('propagates localStorage write errors when IndexedDB is genuinely unavailable', async () => {
      const previous = globalThis.indexedDB;
      try {
        delete (globalThis as any).indexedDB;
        localStorage.setItem(GUEST_DRAFT_KEY, 'original local draft');
        const set = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota exceeded'); });
        try {
          const storage = require('../storageServiceReal');
          await expect(storage.saveTranscript('new local draft', 'guest')).rejects.toThrow('Failed to save transcript');
          await expect(storage.saveTranscript('', 'guest')).rejects.toThrow('Failed to save transcript');
          expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'loaded', value: 'original local draft' });
        } finally {
          set.mockRestore();
        }
      } finally {
        (globalThis as any).indexedDB = previous;
      }
    });

    it.each([null, 'older legacy text'])('does not overwrite an unreadable native draft using legacy %s', async (legacy: string | null) => {
      const { kv, values } = nativeStore('original dream');
      mockAsyncStorage.getItem.mockResolvedValue(legacy);
      kv.getItem.mockRejectedValueOnce(new Error('temporary read failure'));
      const storage = require('../storageServiceReal');
      expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'error' });
      expect(kv.setItem).not.toHaveBeenCalled();
      expect(mockAsyncStorage.getItem).not.toHaveBeenCalled();
      expect(mockAsyncStorage.removeItem).not.toHaveBeenCalled();
      expect(persistedDraftText(values.get(GUEST_DRAFT_KEY))).toBe('original dream');
      expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'loaded', value: 'original dream' });
    });

    it('returns error after SQLite busy retries and still allows a later retry', async () => {
      jest.useFakeTimers();
      try {
        const { kv } = nativeStore('original dream');
        kv.getItem.mockRejectedValueOnce(new Error('SQLITE_BUSY'))
          .mockRejectedValueOnce(new Error('SQLITE_BUSY'))
          .mockRejectedValueOnce(new Error('SQLITE_BUSY'));
        const storage = require('../storageServiceReal');
        const pending = storage.getRecordingDraft('guest');
        await jest.runAllTimersAsync();
        expect(await pending).toEqual({ status: 'error' });
        expect(kv.getItem).toHaveBeenCalledTimes(3);
        expect(kv.setItem).not.toHaveBeenCalled();
        expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'loaded', value: 'original dream' });
      } finally {
        jest.useRealTimers();
      }
    });

    it('does not let the legacy transcript reader migrate stale text after a primary read error', async () => {
      const { kv, values } = nativeStore('original dream');
      mockAsyncStorage.getItem.mockResolvedValue('older legacy text');
      kv.getItem.mockRejectedValueOnce(new Error('temporary primary read failure'));
      const storage = require('../storageServiceReal');
      expect(await storage.getSavedTranscript('guest')).toBe('');
      expect(persistedDraftText(values.get(GUEST_DRAFT_KEY))).toBe('original dream');
      expect(kv.setItem).not.toHaveBeenCalled();
      expect(mockAsyncStorage.removeItem).not.toHaveBeenCalled();
    });

    it('reports absence only after primary and legacy reads succeed', async () => {
      const { kv } = nativeStore(null);
      const storage = require('../storageServiceReal');
      expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'absent' });
      expect(kv.getItem).toHaveBeenCalledTimes(1);
      expect(mockAsyncStorage.getItem).toHaveBeenCalledTimes(1);
      expect(kv.setItem).not.toHaveBeenCalled();
      mockAsyncStorage.getItem.mockRejectedValueOnce(new Error('legacy unreadable'));
      expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'error' });
    });

    it('migrates legacy text only after confirmed absence and successful persistence', async () => {
      const { kv, values } = nativeStore(null);
      mockAsyncStorage.getItem.mockResolvedValue('legacy dream');
      kv.setItem.mockRejectedValueOnce(new Error('disk full'));
      const storage = require('../storageServiceReal');
      expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'error' });
      expect(mockAsyncStorage.removeItem).not.toHaveBeenCalled();
      expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'loaded', value: 'legacy dream' });
      expect(persistedDraftText(values.get(GUEST_DRAFT_KEY))).toBe('legacy dream');
      expect(mockAsyncStorage.removeItem).toHaveBeenCalledTimes(1);
    });

    it('retries unavailable native module initialization without claiming legacy or memory is durable', async () => {
      const { kv } = nativeStore('original dream');
      let unavailable = true;
      jest.doMock('expo-sqlite/kv-store', () => {
        if (unavailable) throw new Error('native module not ready');
        return { default: kv };
      });
      mockAsyncStorage.getItem.mockResolvedValue('stale legacy');
      const storage = require('../storageServiceReal');
      expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'error' });
      expect(mockAsyncStorage.getItem).not.toHaveBeenCalled();
      unavailable = false;
      expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'loaded', value: 'original dream' });
    });

    it.each(['onblocked', 'onerror'])('does not fall back on IndexedDB %s and retries even after a permissive read', async (event: string) => {
      const previous = globalThis.indexedDB;
      let fail = true;
      const healthy = createFakeIndexedDB({ [GUEST_DRAFT_KEY]: 'primary dream' });
      const open = jest.fn(() => {
        if (!fail) return healthy.open();
        const request: any = { error: new Error('open failed') };
        Promise.resolve().then(() => request[event]?.());
        return request;
      });
      try {
        (globalThis as any).indexedDB = { open };
        localStorage.setItem(GUEST_DRAFT_KEY, 'stale legacy');
        const storage = require('../storageServiceReal');
        expect(await storage.getSavedTranscript('guest')).toBe('');
        expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'error' });
        expect(persistedDraftText(localStorage.getItem(GUEST_DRAFT_KEY))).toBe('stale legacy');
        fail = false;
        expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'loaded', value: 'primary dream' });
        expect(open).toHaveBeenCalledTimes(3);
      } finally {
        (globalThis as any).indexedDB = previous;
      }
    });

    it('does not migrate localStorage after an IndexedDB read failure', async () => {
      const previous = globalThis.indexedDB;
      const factory = createFakeIndexedDB({ [GUEST_DRAFT_KEY]: 'original web dream' });
      const open = factory.open;
      let unreadable = true;
      factory.open = () => {
        const request = open();
        const transaction = request.result.transaction.bind(request.result);
        request.result.transaction = (...args: unknown[]) => {
          if (unreadable) throw new Error('read blocked');
          return transaction(...args);
        };
        return request;
      };
      try {
        (globalThis as any).indexedDB = factory;
        localStorage.setItem(GUEST_DRAFT_KEY, 'stale legacy');
        const storage = require('../storageServiceReal');
        expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'error' });
        unreadable = false;
        expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'loaded', value: 'original web dream' });
        expect(persistedDraftText(localStorage.getItem(GUEST_DRAFT_KEY))).toBe('stale legacy');
      } finally {
        (globalThis as any).indexedDB = previous;
      }
    });

    it.each([null, 42])('does not mistake malformed IndexedDB value %s for absence', async (value: unknown) => {
      const previous = globalThis.indexedDB;
      try {
        (globalThis as any).indexedDB = createFakeIndexedDB({ [GUEST_DRAFT_KEY]: value as string });
        localStorage.setItem(GUEST_DRAFT_KEY, 'stale legacy');
        const storage = require('../storageServiceReal');
        expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'error' });
        expect(persistedDraftText(localStorage.getItem(GUEST_DRAFT_KEY))).toBe('stale legacy');
      } finally {
        (globalThis as any).indexedDB = previous;
      }
    });

    it('closes a late IndexedDB open after it was already rejected as blocked', async () => {
      const previous = globalThis.indexedDB;
      const close = jest.fn();
      const request: any = { result: { close } };
      try {
        (globalThis as any).indexedDB = {
          open: () => {
            Promise.resolve().then(() => request.onblocked?.());
            return request;
          },
        };
        const storage = require('../storageServiceReal');
        expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'error' });
        request.onsuccess();
        expect(close).toHaveBeenCalledTimes(1);
      } finally {
        (globalThis as any).indexedDB = previous;
      }
    });

    it('does not downgrade a previously failed IndexedDB open to absence if the factory disappears', async () => {
      const previous = globalThis.indexedDB;
      try {
        (globalThis as any).indexedDB = { open: () => { throw new Error('temporarily inaccessible'); } };
        const storage = require('../storageServiceReal');
        expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'error' });
        delete (globalThis as any).indexedDB;
        expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'error' });
        await expect(storage.saveTranscript('must not downgrade', 'guest')).rejects.toThrow('Failed to save transcript');
      } finally {
        (globalThis as any).indexedDB = previous;
      }
    });

    it('uses localStorage only when IndexedDB is genuinely unavailable', async () => {
      const previous = globalThis.indexedDB;
      try {
        delete (globalThis as any).indexedDB;
        const storage = require('../storageServiceReal');
        expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'absent' });
        localStorage.setItem(GUEST_DRAFT_KEY, 'local dream');
        expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'loaded', value: 'local dream' });
        await storage.saveTranscript('new local dream', 'guest');
        expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'loaded', value: 'new local dream' });
        await storage.saveTranscript('', 'guest');
        expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'loaded', value: '' });
        const spy = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
        try {
          expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'error' });
        } finally {
          spy.mockRestore();
        }
      } finally {
        (globalThis as any).indexedDB = previous;
      }
    });
    describe('per-account drafts', () => {
      const ACCOUNT_A = 'user:account-a';
      const ACCOUNT_B = 'user:account-b';

      it('never shows an account draft to the next guest or account', async () => {
        const { values } = nativeStore(null);
        const storage = require('../storageServiceReal');
        await storage.saveTranscript('private dream of A', ACCOUNT_A);
        expect(persistedDraftText(values.get(GUEST_DRAFT_KEY))).toBeUndefined();
        expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'absent' });
        expect(await storage.getRecordingDraft(ACCOUNT_B)).toEqual({ status: 'absent' });
        expect(await storage.getSavedTranscript(ACCOUNT_B)).toBe('');
        // Signing back in finds the draft where A left it.
        expect(await storage.getRecordingDraft(ACCOUNT_A)).toEqual({ status: 'loaded', value: 'private dream of A' });
      });

      it('never assigns an unowned legacy draft to a guest or the next account', async () => {
        const { values } = nativeStore(null);
        const legacyKey = 'gemini_dream_journal_recording_transcript';
        values.set(legacyKey, 'private dream written before account scoping');
        const storage = require('../storageServiceReal');
        expect(await storage.getRecordingDraft(ACCOUNT_B)).toEqual({ status: 'absent' });
        expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'absent' });
        expect(values.get(legacyKey)).toBe('private dream written before account scoping');
      });

      it('moves a guest draft to the account that signs in, then to no other account', async () => {
        const { values } = nativeStore('typed before signing in');
        const storage = require('../storageServiceReal');
        expect(await storage.getRecordingDraft(ACCOUNT_A)).toEqual({ status: 'loaded', value: 'typed before signing in' });
        expect(values.get(`${RECORDING_TRANSCRIPT_KEY}:${ACCOUNT_A}`)).toBe('typed before signing in');
        expect(persistedDraftText(values.get(GUEST_DRAFT_KEY))).toBe('');
        // The guest's last capture question does not stay behind either.
        expect(mockForgetCaptureQuestion).toHaveBeenCalledWith('guest');
        expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'loaded', value: '' });
        expect(await storage.getRecordingDraft(ACCOUNT_B)).toEqual({ status: 'absent' });
      });

      it('keeps a transferred guest draft private when its cleanup fails, including after restart', async () => {
        const { kv, values } = nativeStore('typed before signing in');
        const write = kv.setItem.getMockImplementation()!;
        kv.setItem.mockImplementation(async (key, value) => {
          if (key === GUEST_DRAFT_KEY && value === '') throw new Error('cleanup failed');
          await write(key, value);
        });
        const storage = require('../storageServiceReal');
        expect(await storage.getRecordingDraft(ACCOUNT_A)).toEqual({ status: 'loaded', value: 'typed before signing in' });
        jest.resetModules();
        const restored = require('../storageServiceReal');
        expect(await restored.getRecordingDraft('guest')).toEqual({ status: 'loaded', value: '' });
        expect(await restored.getRecordingDraft(ACCOUNT_B)).toEqual({ status: 'absent' });
        expect(values.get(`${RECORDING_TRANSCRIPT_KEY}:${ACCOUNT_A}`)).toBe('typed before signing in');
      });

      it('recovers a claimed draft after account-write failure before allowing a new guest to replace it', async () => {
        const { kv } = nativeStore('guest claimed by A');
        const write = kv.setItem.getMockImplementation()!;
        kv.setItem.mockImplementation(async (key, value) => {
          if (key === `${RECORDING_TRANSCRIPT_KEY}:${ACCOUNT_A}`) throw new Error('account write failed');
          await write(key, value);
        });
        const storage = require('../storageServiceReal');
        expect(await storage.getRecordingDraft(ACCOUNT_A)).toEqual({ status: 'error' });
        expect(await storage.getRecordingDraft(ACCOUNT_B)).toEqual({ status: 'absent' });
        expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'loaded', value: '' });
        await expect(storage.saveTranscript('new guest dream', 'guest')).rejects.toThrow('Failed to save transcript');
        kv.setItem.mockImplementation(write);
        await storage.saveTranscript('new guest dream', 'guest');
        expect(await storage.getSavedTranscript(ACCOUNT_A)).toBe('guest claimed by A');
        expect(await storage.getRecordingDraft(ACCOUNT_B)).toEqual({ status: 'loaded', value: 'new guest dream' });
        expect(await storage.getRecordingDraft(ACCOUNT_A)).toEqual({ status: 'loaded', value: 'guest claimed by A' });
      });

      it('does not resurrect an adopted draft after a journal clear whose guest cleanup needed retry', async () => {
        const { kv } = nativeStore('guest journaled by A');
        const write = kv.setItem.getMockImplementation()!;
        kv.setItem.mockImplementation(async (key, value) => {
          if (key === GUEST_DRAFT_KEY && value === '') throw new Error('cleanup failed');
          await write(key, value);
        });
        const storage = require('../storageServiceReal');
        expect(await storage.getRecordingDraft(ACCOUNT_A)).toEqual({ status: 'loaded', value: 'guest journaled by A' });
        await expect(storage.saveTranscript('', ACCOUNT_A)).rejects.toThrow('Failed to save transcript');
        kv.setItem.mockImplementation(write);
        await storage.saveTranscript('', ACCOUNT_A);
        expect(await storage.getRecordingDraft(ACCOUNT_A)).toEqual({ status: 'loaded', value: '' });
        expect(await storage.getRecordingDraft(ACCOUNT_B)).toEqual({ status: 'absent' });
      });

      it('preserves a failed adoption into an existing empty account before a new guest writes', async () => {
        const { kv, values } = nativeStore('guest claimed by A');
        values.set(`${RECORDING_TRANSCRIPT_KEY}:${ACCOUNT_A}`, '');
        const write = kv.setItem.getMockImplementation()!;
        kv.setItem.mockImplementation(async (key, value) => {
          if (key === `${RECORDING_TRANSCRIPT_KEY}:${ACCOUNT_A}`) throw new Error('account write failed');
          await write(key, value);
        });
        const storage = require('../storageServiceReal');
        expect(await storage.getRecordingDraft(ACCOUNT_A)).toEqual({ status: 'error' });
        kv.setItem.mockImplementation(write);
        await storage.saveTranscript('new guest dream', 'guest');
        expect(await storage.getSavedTranscript(ACCOUNT_A)).toBe('guest claimed by A');
        expect(await storage.getRecordingDraft(ACCOUNT_B)).toEqual({ status: 'loaded', value: 'new guest dream' });
      });

      it('round-trips text that resembles ownership metadata without treating it as a claim', async () => {
        nativeStore(null);
        const storage = require('../storageServiceReal');
        const text = JSON.stringify({ format: 'noctalia-recording-draft-v1', owner: ACCOUNT_A, value: 'literal text' });
        await storage.saveTranscript(text, 'guest');
        expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'loaded', value: text });
        expect(await storage.getRecordingDraft(ACCOUNT_B)).toEqual({ status: 'loaded', value: text });
      });

      it('does not let the Home badge adopt a guest draft before its final flush', async () => {
        nativeStore('guest v1');
        const storage = require('../storageServiceReal');
        const flush = Promise.resolve().then(() => storage.saveTranscript('guest v2', 'guest'));
        const badge = storage.getSavedTranscript(ACCOUNT_A);
        await Promise.all([flush, badge]);
        expect(await badge).toBe('');
        expect(await storage.getRecordingDraft(ACCOUNT_A)).toEqual({ status: 'loaded', value: 'guest v2' });
      });

      it('adopts a guest draft into an account whose own draft was journaled', async () => {
        const { values } = nativeStore(null);
        const storage = require('../storageServiceReal');
        await storage.saveTranscript('', ACCOUNT_A);
        await storage.saveTranscript('typed while signed out', 'guest');
        expect(await storage.getRecordingDraft(ACCOUNT_A)).toEqual({ status: 'loaded', value: 'typed while signed out' });
        expect(persistedDraftText(values.get(GUEST_DRAFT_KEY))).toBe('');
      });

      it('keeps both texts when the account already has its own draft', async () => {
        const { values } = nativeStore(null);
        const storage = require('../storageServiceReal');
        await storage.saveTranscript('own unfinished dream', ACCOUNT_A);
        await storage.saveTranscript('typed while signed out', 'guest');
        expect(await storage.getRecordingDraft(ACCOUNT_A)).toEqual({ status: 'loaded', value: 'own unfinished dream' });
        expect(persistedDraftText(values.get(GUEST_DRAFT_KEY))).toBe('typed while signed out');
      });

      it('does not assign unowned AsyncStorage values to an account, and keeps them intact', async () => {
        nativeStore(null);
        mockAsyncStorage.getItem.mockImplementation(async (key) =>
          key === RECORDING_TRANSCRIPT_KEY ? 'private draft from an earlier version' : null);
        const storage = require('../storageServiceReal');
        expect(await storage.getRecordingDraft(ACCOUNT_A)).toEqual({ status: 'absent' });
        expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'absent' });
        expect(mockAsyncStorage.removeItem).not.toHaveBeenCalledWith(RECORDING_TRANSCRIPT_KEY);
      });

      it('reports an unreadable guest draft instead of an empty account draft', async () => {
        const { kv } = nativeStore('typed before signing in');
        const storage = require('../storageServiceReal');
        kv.getItem.mockImplementation(async (key) => {
          if (key === GUEST_DRAFT_KEY) throw new Error('read failure');
          return null;
        });
        expect(await storage.getRecordingDraft(ACCOUNT_A)).toEqual({ status: 'error' });
        expect(kv.setItem).not.toHaveBeenCalled();
      });

      it('does not let a stale adoption overwrite a newer account save', async () => {
        const { kv, values } = nativeStore('typed before signing in');
        const storage = require('../storageServiceReal');
        const firstGuestRead = deferredValue<string | null>();
        const read = kv.getItem.getMockImplementation()!;
        kv.getItem.mockImplementationOnce(async (key) => read(key))
          .mockImplementationOnce(async () => firstGuestRead.promise);
        const adoption = storage.getRecordingDraft(ACCOUNT_A);
        const save = storage.saveTranscript('newer text', ACCOUNT_A);
        firstGuestRead.resolve('typed before signing in');
        expect(await adoption).toEqual({ status: 'loaded', value: 'typed before signing in' });
        await save;
        expect(values.get(`${RECORDING_TRANSCRIPT_KEY}:${ACCOUNT_A}`)).toBe('newer text');
      });

      it('isolates account drafts in IndexedDB on the web', async () => {
        const previous = globalThis.indexedDB;
        try {
          (globalThis as any).indexedDB = createFakeIndexedDB({ [GUEST_DRAFT_KEY]: 'typed before signing in' });
          const storage = require('../storageServiceReal');
          expect(await storage.getRecordingDraft(ACCOUNT_A)).toEqual({ status: 'loaded', value: 'typed before signing in' });
          await storage.saveTranscript('private dream of A', ACCOUNT_A);
          expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'loaded', value: '' });
          expect(await storage.getRecordingDraft(ACCOUNT_B)).toEqual({ status: 'absent' });
          expect(await storage.getRecordingDraft(ACCOUNT_A)).toEqual({ status: 'loaded', value: 'private dream of A' });
          expect(localStorage.getItem(`${RECORDING_TRANSCRIPT_KEY}:${ACCOUNT_A}`)).toBeNull();
        } finally {
          (globalThis as any).indexedDB = previous;
        }
      });
    });
  });

  it('persists and reads notification settings via localStorage when IndexedDB is unavailable', async () => {
    const originalIndexedDB = (globalThis as any).indexedDB;
    try {
      // Force IndexedDB branch to be unavailable so we fall back to localStorage.
      delete (globalThis as any).indexedDB;

      const storage = require('../storageServiceReal');
      await storage.saveNotificationSettings({
        weekdayEnabled: true,
        weekdayTime: '06:30',
        weekendEnabled: false,
        weekendTime: '10:00',
      });

      expect(localStorage.getItem(NOTIFICATION_SETTINGS_KEY)).toContain('"weekdayEnabled":true');
      const settings = await storage.getNotificationSettings();
      expect(settings).toEqual({
        weekdayEnabled: true,
        weekdayTime: '06:30',
        weekendEnabled: false,
        weekendTime: '10:00',
      });
    } finally {
      (globalThis as any).indexedDB = originalIndexedDB;
    }
  });

  it('migrates legacy notification settings format (isEnabled) to the new split flags', async () => {
    const originalIndexedDB = (globalThis as any).indexedDB;
    try {
      delete (globalThis as any).indexedDB;

      localStorage.setItem(
        NOTIFICATION_SETTINGS_KEY,
        JSON.stringify({ isEnabled: true, weekdayTime: '08:15' }),
      );

      const storage = require('../storageServiceReal');
      const settings = await storage.getNotificationSettings();

      expect(settings).toEqual({
        weekdayEnabled: true,
        weekdayTime: '08:15',
        weekendEnabled: true,
        weekendTime: '10:00',
      });

      expect(localStorage.getItem(NOTIFICATION_SETTINGS_KEY)).toBe(
        JSON.stringify(settings),
      );
    } finally {
      (globalThis as any).indexedDB = originalIndexedDB;
    }
  });

  it('stores native records and retains the legacy copy during migration', async () => {
    const { Platform } = require('react-native');
    Platform.OS = 'ios';

    const kvStoreData: Record<string, string> = {};
    const kvStore = {
      getItem: jest.fn(async (key: string) => kvStoreData[key] ?? null),
      setItem: jest.fn(async (key: string, value: string) => {
        kvStoreData[key] = value;
      }),
      removeItem: jest.fn(async (key: string) => {
        delete kvStoreData[key];
      }),
    };
    jest.doMock('expo-sqlite/kv-store', () => ({ default: kvStore }));

    mockAsyncStorage.removeItem.mockResolvedValue(undefined);
    mockAsyncStorage.getItem.mockResolvedValue(null);

    const { getInfoAsync } = require('expo-file-system/legacy');
    const getInfoSpy = jest.mocked(getInfoAsync);
    getInfoSpy.mockResolvedValue({ exists: false } as any);

    const storage = require('../storageServiceReal');

    const dreams = [
      {
        id: 123,
        title: 'A dream',
        transcript: 'hello',
        interpretation: '',
        shareableQuote: '',
        imageUrl: '',
        dreamType: 'Symbolic Dream',
        chatHistory: [],
        isFavorite: false,
      },
    ] as any;

    await storage.saveDreams(dreams);

    expect(mockAsyncStorage.removeItem).not.toHaveBeenCalledWith(DREAMS_STORAGE_KEY);
    expect(kvStore.setItem).not.toHaveBeenCalled();

    mockAsyncStorage.getItem.mockClear();
    const loaded = requireLoadedDreams(await storage.getSavedDreams());
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.title).toBe('A dream');
    expect(mockAsyncStorage.getItem).not.toHaveBeenCalled();
    expect(kvStore.getItem).toHaveBeenCalledWith(DREAMS_STORAGE_KEY);
  });

  it('preserves native AsyncStorage keys that fail with "Row too big"', async () => {
    const { Platform } = require('react-native');
    Platform.OS = 'ios';

    const { getInfoAsync } = require('expo-file-system/legacy');
    jest.mocked(getInfoAsync).mockResolvedValue({ exists: false, isDirectory: false } as any);

    const kvStore = {
      getItem: jest.fn(async () => null),
      setItem: jest.fn(async () => undefined),
      removeItem: jest.fn(async () => undefined),
    };
    jest.doMock('expo-sqlite/kv-store', () => ({ default: kvStore }));

    mockAsyncStorage.getItem.mockRejectedValueOnce(new Error('Row too big'));
    mockAsyncStorage.removeItem.mockResolvedValue(undefined);

    const storage = require('../storageServiceReal');
    const loaded = await storage.getSavedDreams();

    expect(loaded).toEqual({ status: 'error' });
    expect(mockAsyncStorage.removeItem).not.toHaveBeenCalledWith(DREAMS_STORAGE_KEY);
  });

  it('distinguishes an absent journal from a valid empty journal', async () => {
    const originalIndexedDB = (globalThis as any).indexedDB;
    try {
      delete (globalThis as any).indexedDB;
      const storage = require('../storageServiceReal');
      expect(await storage.getSavedDreams()).toEqual({ status: 'absent' });

      localStorage.setItem(DREAMS_STORAGE_KEY, '[]');
      expect(await storage.getSavedDreams()).toEqual({ status: 'loaded', value: [] });
    } finally {
      (globalThis as any).indexedDB = originalIndexedDB;
    }
  });

  it('recovers on a second native primary read without deleting the original key', async () => {
    const { Platform } = require('react-native');
    Platform.OS = 'ios';
    const payload = JSON.stringify([{ id: 73, transcript: 'recovered intact' }]);
    const kvStore = {
      getItem: jest.fn()
        .mockRejectedValueOnce(new Error('temporary read failure'))
        .mockResolvedValue(payload),
      setItem: jest.fn(async () => undefined),
      removeItem: jest.fn(async () => undefined),
    };
    jest.doMock('expo-sqlite/kv-store', () => ({ default: kvStore }));
    const storage = require('../storageServiceReal');

    expect(await storage.getSavedDreams()).toEqual({ status: 'error' });
    expect(await storage.getSavedDreams()).toEqual({
      status: 'loaded',
      value: [expect.objectContaining({ id: 73, transcript: 'recovered intact' })],
    });
    expect(kvStore.removeItem).not.toHaveBeenCalled();
    expect(mockAsyncStorage.removeItem).not.toHaveBeenCalledWith(DREAMS_STORAGE_KEY);
  });

  it('reads a legacy file-backed journal without deleting it before validation', async () => {
    const { Platform } = require('react-native');
    Platform.OS = 'ios';
    const dreams = [
      {
        id: 123,
        title: 'A dream',
        transcript: 'hello',
        interpretation: '',
        shareableQuote: '',
        imageUrl: '',
        dreamType: 'Symbolic Dream',
        chatHistory: [],
        isFavorite: false,
      },
    ] as any;
    const persistedDreamsPayload = JSON.stringify(dreams);
    const kvStoreData: Record<string, string> = {};
    const kvStore = {
      getItem: jest.fn(async (key: string) => kvStoreData[key] ?? null),
      setItem: jest.fn(async (key: string, value: string) => {
        kvStoreData[key] = value;
      }),
      removeItem: jest.fn(async (key: string) => {
        delete kvStoreData[key];
      }),
    };
    jest.doMock('expo-sqlite/kv-store', () => ({ default: kvStore }));

    const { File: FileAfterReset } = require('expo-file-system');
    const fileAfterReset = new FileAfterReset('/tmp/storage/gemini_dream_journal_dreams.json');
    fileAfterReset.write(persistedDreamsPayload);

    const { getInfoAsync, deleteAsync } = require('expo-file-system/legacy');
    jest.mocked(getInfoAsync).mockResolvedValue({ exists: true, isDirectory: false } as any);
    const deleteSpy = jest.mocked(deleteAsync);

    const storage = require('../storageServiceReal');
    const loaded = requireLoadedDreams(await storage.getSavedDreams());

    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.title).toBe('A dream');
    expect(kvStore.setItem).not.toHaveBeenCalledWith(DREAMS_STORAGE_KEY, expect.any(String));
    expect(deleteSpy).not.toHaveBeenCalled();
  });

  it('persists transcript data in localStorage on web', async () => {
    const originalIndexedDB = (globalThis as any).indexedDB;
    try {
      delete (globalThis as any).indexedDB;

      const storage = require('../storageServiceReal');
      await storage.saveTranscript('draft transcript', 'guest');

      expect(persistedDraftText(localStorage.getItem(GUEST_DRAFT_KEY))).toBe('draft transcript');
      expect(await storage.getSavedTranscript('guest')).toBe('draft transcript');

      await storage.clearSavedTranscript('guest');
      expect(persistedDraftText(localStorage.getItem(GUEST_DRAFT_KEY))).toBe('');
      expect(await storage.getSavedTranscript('guest')).toBe('');
    } finally {
      (globalThis as any).indexedDB = originalIndexedDB;
    }
  });

  it('preserves a 10000-character dream transcript through web localStorage', async () => {
    const originalIndexedDB = (globalThis as any).indexedDB;
    try {
      delete (globalThis as any).indexedDB;

      const storage = require('../storageServiceReal');
      const longTranscript = 'a'.repeat(10_000);
      const dream = {
        id: 123,
        title: 'A long dream',
        transcript: longTranscript,
        interpretation: '',
        shareableQuote: '',
        imageUrl: '',
        dreamType: 'Symbolic Dream',
        chatHistory: [],
        isFavorite: false,
      } as DreamAnalysis;

      await storage.saveDreams([dream]);
      const loaded = requireLoadedDreams(await storage.getSavedDreams());
      expect(loaded).toHaveLength(1);
      expect(loaded[0]?.transcript).toBe(longTranscript);
      expect(loaded[0]?.transcript).toHaveLength(10_000);

      await storage.saveTranscript(longTranscript, 'guest');
      expect(await storage.getSavedTranscript('guest')).toBe(longTranscript);
      expect((await storage.getSavedTranscript('guest')).length).toBe(10_000);
    } finally {
      (globalThis as any).indexedDB = originalIndexedDB;
    }
  });

  it('stores preferences and flags using localStorage on web', async () => {
    const originalIndexedDB = (globalThis as any).indexedDB;
    try {
      delete (globalThis as any).indexedDB;

      const storage = require('../storageServiceReal');

      await storage.saveThemePreference('dark');
      await storage.saveLanguagePreference('fr');
      await storage.saveRecordingInputModePreference('voice');
      await storage.saveStaleAnalysisBannerDismissed(true);
      await storage.saveRitualPreference('focus');
      await storage.saveRitualStepProgress({ stepIndex: 2, completedAt: 123 } as any);
      await storage.saveFirstLaunchCompleted(true);
      await storage.saveLastSeenReleaseNotesVersion('2.0.3');
      await storage.setDreamsMigrationSynced('user-1', true);

      expect(localStorage.getItem(THEME_PREFERENCE_KEY)).toBe(JSON.stringify('dark'));
      expect(localStorage.getItem(LANGUAGE_PREFERENCE_KEY)).toBe(JSON.stringify('fr'));
      expect(localStorage.getItem(RECORDING_INPUT_MODE_PREFERENCE_KEY)).toBe(JSON.stringify('voice'));
      expect(localStorage.getItem(RITUAL_PREFERENCE_KEY)).toBe(JSON.stringify('focus'));
      expect(localStorage.getItem(RITUAL_PROGRESS_KEY)).toContain('"stepIndex":2');
      expect(localStorage.getItem(FIRST_LAUNCH_COMPLETED_KEY)).toBe(JSON.stringify(true));
      expect(localStorage.getItem(LAST_SEEN_RELEASE_NOTES_VERSION_KEY)).toBe(
        JSON.stringify('2.0.3')
      );
      expect(localStorage.getItem(`${DREAMS_MIGRATION_SYNCED_PREFIX}user-1`)).toBe('true');

      expect(await storage.getThemePreference()).toBe('dark');
      expect(await storage.getLanguagePreference()).toBe('fr');
      expect(await storage.getRecordingInputModePreference()).toBe('voice');
      expect(await storage.getStaleAnalysisBannerDismissed()).toBe(true);
      expect(await storage.getRitualPreference()).toBe('focus');
      expect(await storage.getRitualStepProgress()).toEqual({ stepIndex: 2, completedAt: 123 });
      expect(await storage.getFirstLaunchCompleted()).toBe(true);
      expect(await storage.getLastSeenReleaseNotesVersion()).toBe('2.0.3');
      expect(await storage.getDreamsMigrationSynced('user-1')).toBe(true);
    } finally {
      (globalThis as any).indexedDB = originalIndexedDB;
    }
  });

  it('stores onboarding state and recording mode per actor while reading legacy mode', async () => {
    const originalIndexedDB = (globalThis as any).indexedDB;
    try {
      delete (globalThis as any).indexedDB;
      localStorage.setItem(RECORDING_INPUT_MODE_PREFERENCE_KEY, JSON.stringify('text'));

      const storage = require('../storageServiceReal');
      expect(await storage.getRecordingInputModePreference('guest')).toBe('text');
      expect(await storage.getRecordingInputModePreference('user:legacy')).toBeNull();

      await storage.saveRecordingInputModePreference('voice', 'guest');
      await storage.saveRecordingInputModePreference('text', 'user:one');
      await storage.saveRecordingVoiceHintCompleted(true, 'guest');
      await storage.saveRecordingVoiceHintCompleted(false, 'user:one');
      await storage.saveOnboardingStateSnapshot('guest', '{"status":"in_progress"}');
      await storage.saveOnboardingStateSnapshot('user:one', '{"status":"completed"}');
      await storage.saveOnboardingGuestClaimedBy('one');

      expect(
        localStorage.getItem(`${RECORDING_INPUT_MODE_PREFERENCE_KEY}:guest`)
      ).toBe(JSON.stringify('voice'));
      expect(await storage.getRecordingInputModePreference('guest')).toBe('voice');
      expect(await storage.getRecordingInputModePreference('user:one')).toBe('text');
      expect(await storage.getRecordingVoiceHintCompleted('guest')).toBe(true);
      expect(await storage.getRecordingVoiceHintCompleted('user:one')).toBe(false);
      expect(
        localStorage.getItem(`${RECORDING_VOICE_HINT_COMPLETED_KEY}:guest`)
      ).toBe(JSON.stringify(true));
      expect(await storage.getOnboardingStateSnapshot('guest')).toBe('{"status":"in_progress"}');
      expect(await storage.getOnboardingStateSnapshot('user:one')).toBe('{"status":"completed"}');
      expect(await storage.getOnboardingGuestClaimedBy()).toBe('one');
      expect(localStorage.getItem(ONBOARDING_GUEST_CLAIMED_BY_KEY)).toBe(JSON.stringify('one'));
      expect(localStorage.getItem(`${ONBOARDING_STATE_KEY}:guest`)).toBe(
        '{"status":"in_progress"}'
      );
    } finally {
      (globalThis as any).indexedDB = originalIndexedDB;
    }
  });

  it('restores and consumes a persisted recording notification across module restarts', async () => {
    const originalIndexedDB = (globalThis as any).indexedDB;
    try {
      delete (globalThis as any).indexedDB;
      const storage = require('../storageServiceReal');

      await storage.savePendingRecordingNotification('/recording');
      expect(await storage.getPendingRecordingNotification()).toBe('/recording');
      expect(localStorage.getItem(PENDING_RECORDING_NOTIFICATION_KEY)).toContain('/recording');

      jest.resetModules();
      const { Platform } = require('react-native');
      Platform.OS = 'web';
      const restoredStorage = require('../storageServiceReal');
      expect(await restoredStorage.getPendingRecordingNotification()).toBe('/recording');

      await restoredStorage.clearPendingRecordingNotification();
      expect(await restoredStorage.getPendingRecordingNotification()).toBeNull();
      expect(localStorage.getItem(PENDING_RECORDING_NOTIFICATION_KEY)).toBeNull();
    } finally {
      (globalThis as any).indexedDB = originalIndexedDB;
    }
  });

  it('normalizes dreams, cached dreams, and mutations before saving', async () => {
    const originalIndexedDB = (globalThis as any).indexedDB;
    try {
      delete (globalThis as any).indexedDB;

      const storage = require('../storageServiceReal');

      const { QUOTAS } = require('@/constants/limits');
      const retainedEntries = 2 * QUOTAS.plus.messagesPerDream;
      const chatHistory = Array.from({ length: retainedEntries + 10 }, (_, index) => ({
        role: index % 2 === 0 ? 'user' : 'model',
        content: `entry-${index}`,
      }));

      const dream = {
        id: 42,
        title: 'Dream',
        transcript: 'hello',
        interpretation: '',
        shareableQuote: '',
        imageUrl: 'data:image/png;base64,dGVzdA==',
        thumbnailUrl: 'data:image/png;base64,dGVzdA==',
        dreamType: 'Symbolic Dream',
        chatHistory,
        isFavorite: false,
      } as any;

      await storage.saveDreams([dream]);
      await storage.saveCachedRemoteDreams([dream]);
      await storage.savePendingDreamMutations([{ type: 'create', dream }] as any);

      const savedDreams = JSON.parse(localStorage.getItem(DREAMS_STORAGE_KEY) ?? '[]');
      expect(savedDreams).toHaveLength(1);
      expect(savedDreams[0].chatHistory).toHaveLength(retainedEntries);
      expect(savedDreams[0].chatHistory[0].content).toBe('entry-10');
      expect(savedDreams[0].imageUrl).toContain('/tmp/dream-images/42.');

      const cachedDreams = JSON.parse(localStorage.getItem(REMOTE_DREAMS_CACHE_KEY) ?? '[]');
      expect(cachedDreams).toHaveLength(1);
      expect(cachedDreams[0].thumbnailUrl).toContain('/tmp/dream-images/42.');

      const pending = JSON.parse(localStorage.getItem(DREAM_MUTATIONS_KEY) ?? '[]');
      expect(pending).toHaveLength(1);
      expect(pending[0].dream.chatHistory).toHaveLength(retainedEntries);
    } finally {
      (globalThis as any).indexedDB = originalIndexedDB;
    }
  });

  it('migrates localStorage values into IndexedDB when available', async () => {
    const originalIndexedDB = (globalThis as any).indexedDB;
    try {
      (globalThis as any).indexedDB = createFakeIndexedDB();
      localStorage.setItem(GUEST_DRAFT_KEY, 'legacy transcript');

      const storage = require('../storageServiceReal');
      const migrated = await storage.getSavedTranscript('guest');

      expect(migrated).toBe('legacy transcript');
      expect(persistedDraftText(localStorage.getItem(GUEST_DRAFT_KEY))).toBeNull();

      await storage.saveTranscript('fresh transcript', 'guest');
      expect(await storage.getSavedTranscript('guest')).toBe('fresh transcript');

      await storage.saveTranscript('', 'guest');
      expect(await storage.getSavedTranscript('guest')).toBe('');
    } finally {
      (globalThis as any).indexedDB = originalIndexedDB;
    }
  });

  it('returns sorted dreams and handles invalid JSON', async () => {
    const originalIndexedDB = (globalThis as any).indexedDB;
    try {
      delete (globalThis as any).indexedDB;

      localStorage.setItem(
        DREAMS_STORAGE_KEY,
        JSON.stringify([{ id: 2 }, { id: 5 }, { id: 3 }]),
      );

      const storage = require('../storageServiceReal');
      const sorted = requireLoadedDreams(await storage.getSavedDreams());

      expect(sorted.map((dream: DreamAnalysis) => dream.id)).toEqual([5, 3, 2]);

      localStorage.setItem(DREAMS_STORAGE_KEY, '{invalid json');
      const fallback = await storage.getSavedDreams();
      expect(fallback).toEqual({ status: 'error' });
      expect(localStorage.getItem(DREAMS_STORAGE_KEY)).toBe('{invalid json');
    } finally {
      (globalThis as any).indexedDB = originalIndexedDB;
    }
  });

  it('reports errors when cached or mutation data is malformed', async () => {
    const originalIndexedDB = (globalThis as any).indexedDB;
    try {
      delete (globalThis as any).indexedDB;

      localStorage.setItem(REMOTE_DREAMS_CACHE_KEY, 'not-json');
      localStorage.setItem(DREAM_MUTATIONS_KEY, 'not-json');

      const storage = require('../storageServiceReal');
      expect(await storage.getCachedRemoteDreams()).toEqual({ status: 'error' });
      await expect(storage.getPendingDreamMutations()).rejects.toThrow(
        'Failed to read pending dream mutations'
      );
    } finally {
      (globalThis as any).indexedDB = originalIndexedDB;
    }
  });

  it('reports an error without consulting file fallback when native primary storage is unavailable', async () => {
    const originalDev = (globalThis as any).__DEV__;
    (globalThis as any).__DEV__ = true;
    const { Platform } = require('react-native');
    Platform.OS = 'ios';

    jest.doMock('expo-sqlite/kv-store', () => {
      throw new Error('kv-store unavailable');
    });

    const storage = require('../storageServiceReal');
    expect(await storage.getSavedDreams()).toEqual({ status: 'error' });
    expect(mockAsyncStorage.getItem).not.toHaveBeenCalledWith(DREAMS_STORAGE_KEY);
    (globalThis as any).__DEV__ = originalDev;
  });

  it('throws when file-backed writes fail', async () => {
    const originalDev = (globalThis as any).__DEV__;
    (globalThis as any).__DEV__ = true;
    const { Platform } = require('react-native');
    Platform.OS = 'ios';

    jest.doMock('expo-sqlite/kv-store', () => {
      throw new Error('kv-store unavailable');
    });

    const { makeDirectoryAsync } = require('expo-file-system/legacy');
    jest.mocked(makeDirectoryAsync).mockRejectedValueOnce(new Error('mkdir failed'));

    const storage = require('../storageServiceReal');
    const dreams = [
      {
        id: 1,
        title: 'Dream',
        transcript: 'hello',
        interpretation: '',
        shareableQuote: '',
        imageUrl: '',
        dreamType: 'Symbolic Dream',
        chatHistory: [],
        isFavorite: false,
      },
    ] as any;

    await expect(storage.saveDreams(dreams)).rejects.toThrow('Failed to persist dreams to storage');
    (globalThis as any).__DEV__ = originalDev;
  });

  it('keeps the legacy file even when its deletion would fail', async () => {
    const originalDev = (globalThis as any).__DEV__;
    (globalThis as any).__DEV__ = true;
    const { Platform } = require('react-native');
    Platform.OS = 'ios';

    const kvStoreData: Record<string, string> = {};
    const kvStore = {
      getItem: jest.fn(async (key: string) => kvStoreData[key] ?? null),
      setItem: jest.fn(async (key: string, value: string) => {
        kvStoreData[key] = value;
      }),
      removeItem: jest.fn(async (key: string) => {
        delete kvStoreData[key];
      }),
    };
    jest.doMock('expo-sqlite/kv-store', () => ({ default: kvStore }));

    const { deleteAsync, getInfoAsync } = require('expo-file-system/legacy');
    jest.mocked(getInfoAsync).mockResolvedValue({ exists: false } as any);
    jest.mocked(deleteAsync).mockRejectedValueOnce(new Error('delete failed'));

    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const storage = require('../storageServiceReal');
    const dreams = [
      {
        id: 2,
        title: 'Dream',
        transcript: 'hello',
        interpretation: '',
        shareableQuote: '',
        imageUrl: '',
        dreamType: 'Symbolic Dream',
        chatHistory: [],
        isFavorite: false,
      },
    ] as any;

    await storage.saveDreams(dreams);

    expect(kvStore.setItem).not.toHaveBeenCalled();
    expect(deleteAsync).not.toHaveBeenCalled();
    expect(requireLoadedDreams(await storage.getSavedDreams())[0].transcript).toBe('hello');
    warnSpy.mockRestore();
    (globalThis as any).__DEV__ = originalDev;
  });

  it('migrates legacy AsyncStorage values into kv-store for file-backed keys', async () => {
    const originalDev = (globalThis as any).__DEV__;
    (globalThis as any).__DEV__ = true;
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    const { Platform } = require('react-native');
    Platform.OS = 'ios';

    const kvStoreData: Record<string, string> = {};
    const kvStore = {
      getItem: jest.fn(async () => null),
      setItem: jest.fn(async (key: string, value: string) => {
        kvStoreData[key] = value;
      }),
      removeItem: jest.fn(async (key: string) => {
        delete kvStoreData[key];
      }),
    };
    jest.doMock('expo-sqlite/kv-store', () => ({ default: kvStore }));

    const legacyValue = JSON.stringify([
      {
        id: 11,
        title: 'Legacy dream',
        transcript: 'hello',
        interpretation: '',
        shareableQuote: '',
        imageUrl: '',
        dreamType: 'Symbolic Dream',
        chatHistory: [],
        isFavorite: false,
      },
    ]);
    mockAsyncStorage.getItem.mockResolvedValueOnce(legacyValue);
    mockAsyncStorage.removeItem.mockResolvedValue(undefined);

    const { getInfoAsync } = require('expo-file-system/legacy');
    jest.mocked(getInfoAsync).mockResolvedValue({ exists: false, isDirectory: false } as any);

    const storage = require('../storageServiceReal');
    const loaded = requireLoadedDreams(await storage.getSavedDreams());

    expect(loaded[0]?.title).toBe('Legacy dream');
    expect(kvStore.setItem).not.toHaveBeenCalledWith(DREAMS_STORAGE_KEY, legacyValue);
    expect(mockAsyncStorage.removeItem).not.toHaveBeenCalledWith(DREAMS_STORAGE_KEY);

    (globalThis as any).__DEV__ = originalDev;
    logSpy.mockRestore();
  });

  it('migrates legacy AsyncStorage values into kv-store for non-file-backed keys', async () => {
    const { Platform } = require('react-native');
    Platform.OS = 'ios';

    const kvStoreData: Record<string, string> = {};
    const kvStore = {
      getItem: jest.fn(async () => null),
      setItem: jest.fn(async (key: string, value: string) => {
        kvStoreData[key] = value;
      }),
      removeItem: jest.fn(async (key: string) => {
        delete kvStoreData[key];
      }),
    };
    jest.doMock('expo-sqlite/kv-store', () => ({ default: kvStore }));

    mockAsyncStorage.getItem.mockImplementation((async (key: string) =>
      key === GUEST_DRAFT_KEY ? 'legacy transcript' : null) as any);
    mockAsyncStorage.removeItem.mockResolvedValue(undefined);

    const storage = require('../storageServiceReal');
    const transcript = await storage.getSavedTranscript('guest');

    expect(transcript).toBe('legacy transcript');
    expect(kvStore.setItem).toHaveBeenCalledWith(GUEST_DRAFT_KEY, 'legacy transcript');
    expect(mockAsyncStorage.removeItem).toHaveBeenCalledWith(GUEST_DRAFT_KEY);
  });

  it('does not treat legacy AsyncStorage as authoritative when native primary storage is unavailable', async () => {
    const { Platform } = require('react-native');
    Platform.OS = 'ios';

    jest.doMock('expo-sqlite/kv-store', () => {
      throw new Error('kv-store unavailable');
    });

    const legacyValue = JSON.stringify([
      {
        id: 9,
        title: 'Legacy file dream',
        transcript: 'hello',
        interpretation: '',
        shareableQuote: '',
        imageUrl: '',
        dreamType: 'Symbolic Dream',
        chatHistory: [],
        isFavorite: false,
      },
    ]);
    mockAsyncStorage.getItem.mockResolvedValueOnce(legacyValue);
    mockAsyncStorage.removeItem.mockResolvedValue(undefined);

    const { getInfoAsync, deleteAsync, documentDirectory, cacheDirectory } = require('expo-file-system/legacy');
    jest.mocked(getInfoAsync).mockResolvedValue({ exists: false, isDirectory: false } as any);

    const dir = documentDirectory ?? cacheDirectory ?? '/tmp/';
    const filePath = `${dir}storage/${DREAMS_STORAGE_KEY}.json`;
    await deleteAsync(filePath, { idempotent: true });

    const storage = require('../storageServiceReal');
    expect(await storage.getSavedDreams()).toEqual({ status: 'error' });
    expect(mockAsyncStorage.removeItem).not.toHaveBeenCalledWith(DREAMS_STORAGE_KEY);

    const { File } = require('expo-file-system');
    const file = new File(filePath);
    expect(await file.text()).toBe('');
    expect(mockAsyncStorage.getItem).not.toHaveBeenCalledWith(DREAMS_STORAGE_KEY);
  });

  it('keeps memory fallback for preferences but never reports a durable transcript when native stores are unavailable', async () => {
    const { Platform } = require('react-native');
    Platform.OS = 'ios';

    jest.doMock('expo-sqlite/kv-store', () => {
      throw new Error('kv-store unavailable');
    });
    jest.doMock('@react-native-async-storage/async-storage', () => {
      throw new Error('async-storage unavailable');
    });

    const storage = require('../storageServiceReal');
    await storage.saveThemePreference('dark');
    expect(await storage.getThemePreference()).toBe('dark');
    await expect(storage.saveTranscript('non-durable transcript', 'guest')).rejects.toThrow('Failed to save transcript');
    expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'error' });
    expect(await storage.getSavedTranscript('guest')).toBe('');
  });

  it('keeps permissive preference fallback when IndexedDB is blocked without exposing a stale draft', async () => {
    const originalIndexedDB = (globalThis as any).indexedDB;
    const originalDev = (globalThis as any).__DEV__;
    (globalThis as any).__DEV__ = true;

    const createBlockedIndexedDB = () => ({
      open: () => {
        const request = {} as any;
        Promise.resolve().then(() => request.onblocked?.());
        return request;
      },
    });

    (globalThis as any).indexedDB = createBlockedIndexedDB();
    localStorage.setItem(GUEST_DRAFT_KEY, 'blocked transcript');
    localStorage.setItem(THEME_PREFERENCE_KEY, JSON.stringify('dark'));

    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const storage = require('../storageServiceReal');

    expect(await storage.getThemePreference()).toBe('dark');
    expect(await storage.getSavedTranscript('guest')).toBe('');
    expect(await storage.getRecordingDraft('guest')).toEqual({ status: 'error' });
    expect(persistedDraftText(localStorage.getItem(GUEST_DRAFT_KEY))).toBe('blocked transcript');
    expect(warnSpy).toHaveBeenCalled();

    warnSpy.mockRestore();
    (globalThis as any).__DEV__ = originalDev;
    (globalThis as any).indexedDB = originalIndexedDB;
  });

  it('logs kv-store hits in dev mode for file-backed keys', async () => {
    const originalDev = (globalThis as any).__DEV__;
    (globalThis as any).__DEV__ = true;
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});

    const { Platform } = require('react-native');
    Platform.OS = 'ios';

    const kvStore = {
      getItem: jest.fn(async () =>
        JSON.stringify([
          {
            id: 31,
            title: 'KV dream',
            transcript: 'hello',
            interpretation: '',
            shareableQuote: '',
            imageUrl: '',
            dreamType: 'Symbolic Dream',
            chatHistory: [],
            isFavorite: false,
          },
        ]),
      ),
      setItem: jest.fn(async () => {}),
      removeItem: jest.fn(async () => {}),
    };
    jest.doMock('expo-sqlite/kv-store', () => ({ default: kvStore }));

    const storage = require('../storageServiceReal');
    const loaded = requireLoadedDreams(await storage.getSavedDreams());

    expect(loaded[0]?.title).toBe('KV dream');
    expect(logSpy).toHaveBeenCalled();

    (globalThis as any).__DEV__ = originalDev;
    logSpy.mockRestore();
  });

  it('warns and returns empty when kv-store read fails in dev', async () => {
    const originalDev = (globalThis as any).__DEV__;
    (globalThis as any).__DEV__ = true;
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const { Platform } = require('react-native');
    Platform.OS = 'ios';

    const kvStore = {
      getItem: jest.fn(async () => {
        throw new Error('kv read failed');
      }),
      setItem: jest.fn(async () => {}),
      removeItem: jest.fn(async () => {}),
    };
    jest.doMock('expo-sqlite/kv-store', () => ({ default: kvStore }));
    mockAsyncStorage.getItem.mockResolvedValue(null);

    const { getInfoAsync } = require('expo-file-system/legacy');
    jest.mocked(getInfoAsync).mockResolvedValue({ exists: false, isDirectory: false } as any);

    const storage = require('../storageServiceReal');
    expect(await storage.getSavedDreams()).toEqual({ status: 'error' });
    expect(warnSpy).toHaveBeenCalled();

    (globalThis as any).__DEV__ = originalDev;
    warnSpy.mockRestore();
  });

  it('persists delete mutations without normalization', async () => {
    const originalIndexedDB = (globalThis as any).indexedDB;
    try {
      delete (globalThis as any).indexedDB;

      const storage = require('../storageServiceReal');
      await storage.savePendingDreamMutations([
        { id: 'mutation-1', type: 'delete', createdAt: 123, dreamId: 9 },
      ] as any);

      const stored = JSON.parse(localStorage.getItem(DREAM_MUTATIONS_KEY) ?? '[]');
      expect(stored).toEqual([
        expect.objectContaining({
          id: 'mutation-1',
          type: 'delete',
          createdAt: 123,
          dreamId: 9,
        }),
      ]);
    } finally {
      (globalThis as any).indexedDB = originalIndexedDB;
    }
  });

  it('does not migrate legacy global sync data into a scoped user bucket', async () => {
    const originalIndexedDB = (globalThis as any).indexedDB;
    try {
      delete (globalThis as any).indexedDB;

      localStorage.setItem(
        REMOTE_DREAMS_CACHE_KEY,
        JSON.stringify([
          {
            id: 7,
            title: 'Legacy cache',
            transcript: 'hello',
            interpretation: '',
            shareableQuote: '',
            imageUrl: '',
            dreamType: 'Symbolic Dream',
            chatHistory: [],
            isFavorite: false,
          },
        ]),
      );
      localStorage.setItem(
        DREAM_MUTATIONS_KEY,
        JSON.stringify([
          {
            id: 'legacy-mutation',
            type: 'delete',
            createdAt: 123,
            dreamId: 7,
          },
        ]),
      );

      const storage = require('../storageServiceReal');

      expect(await storage.getCachedRemoteDreams('user:user-b')).toEqual({ status: 'absent' });
      expect(await storage.getPendingDreamMutations('user:user-b')).toEqual([]);
      expect(localStorage.getItem(`${REMOTE_DREAMS_CACHE_KEY}:user:user-b`)).toBeNull();
      expect(localStorage.getItem(`${DREAM_MUTATIONS_KEY}:user:user-b`)).toBeNull();
      expect(localStorage.getItem(REMOTE_DREAMS_CACHE_KEY)).not.toBeNull();
      expect(localStorage.getItem(DREAM_MUTATIONS_KEY)).not.toBeNull();
    } finally {
      (globalThis as any).indexedDB = originalIndexedDB;
    }
  });

  it('persists pending image jobs on web storage', async () => {
    const originalIndexedDB = (globalThis as any).indexedDB;
    try {
      delete (globalThis as any).indexedDB;

      const storage = require('../storageServiceReal');
      await storage.savePendingImageJobs([
        {
          dreamId: 7,
          jobId: 'job-7',
          clientRequestId: 'image-request-7',
          status: 'queued',
          requestedAt: 123,
        },
      ]);

      const stored = JSON.parse(localStorage.getItem(IMAGE_JOBS_KEY) ?? '[]');
      expect(stored).toEqual([
        {
          dreamId: 7,
          jobId: 'job-7',
          clientRequestId: 'image-request-7',
          status: 'queued',
          requestedAt: 123,
        },
      ]);
      expect(await storage.getPendingImageJobs()).toEqual(stored);
    } finally {
      (globalThis as any).indexedDB = originalIndexedDB;
    }
  });

  it('alerts before clearing scoped queue data when pending mutations still exist', async () => {
    const originalIndexedDB = (globalThis as any).indexedDB;
    try {
      delete (globalThis as any).indexedDB;

      localStorage.setItem(
        `${DREAM_MUTATIONS_KEY}:user:user-1`,
        JSON.stringify([
          {
            version: 1,
            id: 'mutation-1',
            userScope: 'user:user-1',
            entityType: 'dream',
            entityKey: 'local:1',
            operation: 'update',
            clientRequestId: 'request-1',
            clientUpdatedAt: 1000,
            payload: { dreamId: 1 },
            status: 'pending',
            retryCount: 0,
            createdAt: 1000,
          },
        ]),
      );

      const storage = require('../storageServiceReal');
      await storage.clearRemoteDreamStorage('user:user-1');

      expect(mockReportSyncQueueClearedWithPending).toHaveBeenCalledWith(
        expect.objectContaining({
          reason: 'clear_remote_dream_storage',
          userScope: 'user:user-1',
        })
      );
      expect(localStorage.getItem(`${DREAM_MUTATIONS_KEY}:user:user-1`)).toBeNull();
    } finally {
      (globalThis as any).indexedDB = originalIndexedDB;
    }
  });

  it('alerts before clearing when legacy global pending mutations still exist', async () => {
    const originalIndexedDB = (globalThis as any).indexedDB;
    try {
      delete (globalThis as any).indexedDB;

      localStorage.setItem(
        DREAM_MUTATIONS_KEY,
        JSON.stringify([
          {
            id: 'legacy-mutation-1',
            type: 'update',
            dreamId: 1,
            createdAt: 1000,
          },
        ]),
      );

      const storage = require('../storageServiceReal');
      await storage.clearRemoteDreamStorage('user:user-1');

      expect(mockReportSyncQueueClearedWithPending).toHaveBeenCalledWith(
        expect.objectContaining({
          reason: 'clear_remote_dream_storage',
          userScope: 'user:user-1',
          mutations: [
            expect.objectContaining({
              id: 'legacy-mutation-1',
              userScope: 'user:user-1',
              status: 'pending',
            }),
          ],
        })
      );
      expect(localStorage.getItem(DREAM_MUTATIONS_KEY)).toBeNull();
    } finally {
      (globalThis as any).indexedDB = originalIndexedDB;
    }
  });
});
