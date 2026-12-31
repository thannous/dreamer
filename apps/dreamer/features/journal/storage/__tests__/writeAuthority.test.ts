import type { DreamAnalysis } from '@/apps/dreamer/core/types';

const originalDream: DreamAnalysis = {
  id: 1,
  title: 'Original',
  transcript: 'A fictional dream used only by this test.',
  interpretation: '',
  shareableQuote: '',
  imageUrl: '',
  dreamType: 'Symbolic Dream',
  isAnalyzed: false,
  chatHistory: [],
};

describe('Journal primary storage write authority', () => {
  beforeEach(() => {
    jest.resetModules();
    jest.doMock('react-native', () => ({ Platform: { OS: 'android' } }));
    jest.doMock('@/shared/platform/logger', () => ({
      logger: { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() },
    }));
    jest.doMock('@/apps/dreamer/features/journal/sync/observability', () => ({
      reportSyncQueueClearedWithPending: jest.fn(),
    }));
  });

  it.each(['{}', '[{}]'])(
    'preserves an invalid pending queue instead of treating %s as empty',
    async (payload) => {
      const primary = {
        getItem: jest.fn(async () => payload),
        setItem: jest.fn(async () => {}),
        removeItem: jest.fn(async () => {}),
      };
      const legacy = {
        getItem: jest.fn(async () => null),
        setItem: jest.fn(async () => {}),
        removeItem: jest.fn(async () => {}),
      };
      jest.doMock('expo-sqlite/kv-store', () => ({ default: primary }));
      jest.doMock('@react-native-async-storage/async-storage', () => ({ default: legacy }));
      const storage: typeof import('../real') = require('../real');

      await expect(storage.getPendingDreamMutations('user:authority-test')).rejects.toThrow();
      expect(primary.setItem).not.toHaveBeenCalled();
      expect(primary.removeItem).not.toHaveBeenCalled();
      expect(legacy.setItem).not.toHaveBeenCalled();
      expect(legacy.removeItem).not.toHaveBeenCalled();
    }
  );

  it('preserves primary and legacy keys when a pending queue read reports Row too big', async () => {
    const primary = {
      getItem: jest.fn(async () => { throw new Error('Row too big'); }),
      setItem: jest.fn(async () => {}),
      removeItem: jest.fn(async () => {}),
    };
    const legacy = {
      getItem: jest.fn(async () => '[]'),
      setItem: jest.fn(async () => {}),
      removeItem: jest.fn(async () => {}),
    };
    jest.doMock('expo-sqlite/kv-store', () => ({ default: primary }));
    jest.doMock('@react-native-async-storage/async-storage', () => ({ default: legacy }));
    const storage: typeof import('../real') = require('../real');

    await expect(storage.getPendingDreamMutations('user:authority-test')).rejects.toThrow();
    expect(primary.setItem).not.toHaveBeenCalled();
    expect(primary.removeItem).not.toHaveBeenCalled();
    expect(legacy.getItem).not.toHaveBeenCalled();
    expect(legacy.removeItem).not.toHaveBeenCalled();
  });

  it('retains a durable guest migration owner across module restart and refuses a shadow claim', async () => {
    const values = new Map<string, string>();
    let writeFails = true;
    const primary = {
      getItem: jest.fn(async (key: string) => values.get(key) ?? null),
      setItem: jest.fn(async (key: string, value: string) => {
        if (writeFails) throw new Error('SQLITE_BUSY');
        values.set(key, value);
      }),
      removeItem: jest.fn(async () => {}),
    };
    const legacy = {
      getItem: jest.fn(async () => null),
      setItem: jest.fn(async () => {}),
      removeItem: jest.fn(async () => {}),
    };
    jest.doMock('expo-sqlite/kv-store', () => ({ default: primary }));
    jest.doMock('@react-native-async-storage/async-storage', () => ({ default: legacy }));
    const storage: typeof import('../real') = require('../real');
    await expect(storage.setGuestDreamMigrationOwner({ userId: 'account-a', dreamIds: [1] })).rejects.toThrow();
    expect(values.size).toBe(0);
    expect(legacy.setItem).not.toHaveBeenCalled();
    writeFails = false;
    const owner = { userId: 'account-a', dreamIds: [1], sent: { 1: 'digest' } };
    await storage.setGuestDreamMigrationOwner(owner);
    jest.resetModules();
    const restarted: typeof import('../real') = require('../real');
    expect(await restarted.getGuestDreamMigrationOwner()).toEqual(owner);
    await restarted.setGuestDreamMigrationOwner(null);
    expect(await restarted.getGuestDreamMigrationOwner()).toBeNull();
  });

  it('rejects an unreadable migration owner without treating it as unclaimed', async () => {
    const primary = {
      getItem: jest.fn(async () => { throw new Error('Storage unavailable'); }),
      setItem: jest.fn(async () => {}),
      removeItem: jest.fn(async () => {}),
    };
    const legacy = {
      getItem: jest.fn(async () => null),
      setItem: jest.fn(async () => {}),
      removeItem: jest.fn(async () => {}),
    };
    jest.doMock('expo-sqlite/kv-store', () => ({ default: primary }));
    jest.doMock('@react-native-async-storage/async-storage', () => ({ default: legacy }));
    const storage: typeof import('../real') = require('../real');
    await expect(storage.getGuestDreamMigrationOwner()).rejects.toThrow();
    expect(primary.setItem).not.toHaveBeenCalled();
    expect(primary.removeItem).not.toHaveBeenCalled();
    expect(legacy.getItem).not.toHaveBeenCalled();
  });

  it.each(['account-cache', 'pending-queue'] as const)(
    'acknowledges a durable web %s write when legacy cleanup fails',
    async (target) => {
      const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
      const previousIndexedDB = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
      const values = new Map<string, string>();
      const primary = {
        getItem: jest.fn((key: string) => values.get(key) ?? null),
        setItem: jest.fn((key: string, value: string) => { values.set(key, value); }),
        removeItem: jest.fn(() => { throw new Error('Legacy cleanup unavailable'); }),
      };
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: primary });
      Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: undefined });
      jest.doMock('react-native', () => ({ Platform: { OS: 'web' } }));
      try {
        const storage: typeof import('../real') = require('../real');
        const scope = 'user:authority-test';
        if (target === 'account-cache') {
          await expect(storage.saveCachedRemoteDreams([originalDream], scope)).resolves.toBeUndefined();
          expect(await storage.getCachedRemoteDreams(scope)).toMatchObject({
            status: 'loaded', value: [originalDream],
          });
        } else {
          await expect(storage.savePendingDreamMutations([], scope)).resolves.toBeUndefined();
          expect(await storage.getPendingDreamMutations(scope)).toEqual([]);
        }
        expect(primary.removeItem).toHaveBeenCalled();
        expect(primary.setItem).toHaveBeenCalledTimes(1);
      } finally {
        if (previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage);
        else Reflect.deleteProperty(globalThis, 'localStorage');
        if (previousIndexedDB) Object.defineProperty(globalThis, 'indexedDB', previousIndexedDB);
        else Reflect.deleteProperty(globalThis, 'indexedDB');
      }
    }
  );

  it.each(['journal', 'account-cache'] as const)(
    'rejects a shadow fallback for %s, then reloads the successful retry from the primary store',
    async (target) => {
      const scope = 'user:authority-test';
      const key = target === 'journal'
        ? 'gemini_dream_journal_dreams'
        : `gemini_dream_journal_remote_dreams_cache:${scope}`;
      const primaryValues = new Map([[key, JSON.stringify([originalDream])]]);
      const fileValues = new Map<string, string>();
      let busy = true;
      const primary = {
        getItem: jest.fn(async (storageKey: string) => primaryValues.get(storageKey) ?? null),
        setItem: jest.fn(async (storageKey: string, value: string) => {
          if (busy) throw new Error('SQLITE_BUSY: database is locked');
          primaryValues.set(storageKey, value);
        }),
        removeItem: jest.fn(async () => {}),
      };
      const legacy = {
        getItem: jest.fn(async () => null),
        setItem: jest.fn(async () => {}),
        removeItem: jest.fn(async () => {}),
      };
      jest.doMock('expo-sqlite/kv-store', () => ({ default: primary }));
      jest.doMock('@react-native-async-storage/async-storage', () => ({ default: legacy }));
      jest.doMock('expo-file-system/legacy', () => ({
        documentDirectory: 'file:///test/',
        cacheDirectory: 'file:///cache/',
        getInfoAsync: jest.fn(async (path: string) => ({ exists: fileValues.has(path) })),
        makeDirectoryAsync: jest.fn(async () => {}),
        deleteAsync: jest.fn(async (path: string) => { fileValues.delete(path); }),
      }));
      jest.doMock('expo-file-system', () => ({
        File: class {
          constructor(private readonly path: string) {}
          async text() { return fileValues.get(this.path) ?? ''; }
          write(value: string) { fileValues.set(this.path, value); }
          delete() { fileValues.delete(this.path); }
        },
      }));

      // The native primary journal is now a record database, not the legacy KV blob.
      // Keep it alive across module reload and inject the same busy boundary there.
      const { DatabaseSync } = jest.requireActual('node:sqlite') as typeof import('node:sqlite');
      const db = new DatabaseSync(':memory:');
      const adapter = {
        execAsync: async (sql: string) => { db.exec(sql); },
        getAllAsync: async (sql: string, ...args: (string | number | null)[]) => db.prepare(sql).all(...args),
        runAsync: async (sql: string, ...args: (string | number | null)[]) => db.prepare(sql).run(...args),
        withExclusiveTransactionAsync: async (task: (tx: unknown) => Promise<void>) => {
          if (busy) throw new Error('SQLITE_BUSY: database is locked');
          db.exec('BEGIN IMMEDIATE');
          try { await task(adapter); db.exec('COMMIT'); }
          catch (error) { db.exec('ROLLBACK'); throw error; }
        },
      };
      jest.doMock('expo-sqlite', () => ({ openDatabaseAsync: async () => adapter }));
      const storage: typeof import('../real') = require('../real');
      const changed = [{ ...originalDream, title: 'Latest edit' }];
      const save = () => target === 'journal'
        ? storage.saveDreams(changed)
        : storage.saveCachedRemoteDreams(changed, scope);

      await expect(save()).rejects.toThrow();
      expect(JSON.parse(primaryValues.get(key)!)).toEqual([originalDream]);
      expect(fileValues.size).toBe(0);
      expect(legacy.setItem).not.toHaveBeenCalled();

      busy = false;
      await save();
      // A fresh module instance must find the acknowledged write, without relying on memory.
      jest.resetModules();
      const restarted: typeof import('../real') = require('../real');
      const result = target === 'journal'
        ? await restarted.getSavedDreams()
        : await restarted.getCachedRemoteDreams(scope);
      expect(result).toMatchObject({ status: 'loaded', value: changed });
      expect(JSON.parse(primaryValues.get(key)!)).toEqual([originalDream]);
      if (result.status !== 'loaded') throw new Error('Expected the committed journal');
      const history = Array.from({ length: 205 }, (_, i) => ({ id: String(i), role: 'user' as const, text: String(i) }));
      const next = [{ ...originalDream, id: 2, chatHistory: history }, ...result.value];
      const changes = () => Number(db.prepare('SELECT total_changes() AS n').get()!.n);
      const before = changes();
      if (target === 'journal') await restarted.saveDreams(next);
      else await restarted.saveCachedRemoteDreams(next, scope);
      expect(changes() - before).toBe(2);
      expect(history).toHaveLength(205);
      jest.resetModules();
      const cold: typeof import('../real') = require('../real');
      const persisted = target === 'journal' ? await cold.getSavedDreams() : await cold.getCachedRemoteDreams(scope);
      expect(persisted).toMatchObject({ status: 'loaded', value: [
        { id: 2, chatHistory: history.slice(-200) }, ...changed,
      ] });
      if (target === 'account-cache') {
        const server = [{ ...originalDream, remoteId: 31, revisionId: 'v1', chatHistory: [] }];
        await cold.saveServerDreamCheckpoint(server, scope);
        await cold.saveCachedRemoteDreams(server, scope);
        const accountB = 'user:other';
        await cold.saveCachedRemoteDreams([{ ...server[0], captureOriginalTranscript: 'private' }], accountB);
        jest.resetModules();
        const refreshed: typeof import('../real') = require('../real');
        await refreshed.getCachedRemoteDreams(scope);
        await refreshed.getCachedRemoteDreams(accountB);
        const checkpoint = await refreshed.getServerDreamCheckpoint(scope);
        expect(checkpoint).toEqual(server);
        const start = changes();
        await refreshed.saveCachedRemoteDreams(checkpoint.slice(), scope);
        expect(changes() - start).toBe(0);
      }
      db.close();
    }
  );
});
