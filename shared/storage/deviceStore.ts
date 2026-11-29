import * as FileSystem from 'expo-file-system';
import * as FileSystemLegacy from 'expo-file-system/legacy';
import { Platform } from 'react-native';

import { storageKeys } from '@/shared/storage/schema';
import { logger } from '@/shared/platform/logger';
import { createSerialLock } from '@/shared/platform/serialLock';

/**
 * The device key-value store both apps persist to: expo-sqlite/kv-store on native
 * (legacy AsyncStorage values and large file-backed keys are copied in lazily, key by
 * key), IndexedDB on the web (localStorage copied in the same way), memory as a last
 * resort. One module holds the handles and the one lock that serializes every key, so
 * there must only ever be one copy of it. Key names live in shared/storage/schema.ts
 * and must never change: they are the users' data.
 */

// Store large payloads on the filesystem to avoid Android CursorWindow limits in AsyncStorage
const FILE_STORAGE_DIR = FileSystemLegacy.documentDirectory ?? FileSystemLegacy.cacheDirectory ?? null;
const FILE_STORAGE_PREFIX = FILE_STORAGE_DIR ? `${FILE_STORAGE_DIR}storage/` : null;
const FILE_BACKED_KEYS = new Set([
  storageKeys.dreams,
  storageKeys.remoteDreamsCache,
  storageKeys.dreamMutations,
]);

type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

type AsyncStorageModule = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

type IndexedDBStorage = {
  updateItem(key: string, update: (previous: string | null) => string): Promise<void>;
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

type ModuleWithDefault<T> = T | { default: T };
type ModuleLoader<T> = {
  importModule: () => Promise<T>;
  requireModule: () => T;
};

// In-memory fallback if AsyncStorage is not installed yet
const memoryStore: Record<string, string> = {};
let AsyncStorageRef: AsyncStorageModule | null | undefined;
let SQLiteKvStoreRef: AsyncStorageModule | null | undefined;
let indexedDBStorage: IndexedDBStorage | null | undefined;
let indexedDBInitPromise: Promise<IndexedDBStorage> | undefined;
let indexedDBInitializationFailed = false;

const KV_RETRY_LIMIT = 2;
const KV_RETRY_DELAY_MS = 60;

const extractErrorText = (error: unknown): string => {
  if (!error) return '';
  if (typeof error === 'string') return error;
  if (error instanceof Error) {
    const cause = (error as Error & { cause?: unknown }).cause;
    const causeText =
      typeof cause === 'string' ? cause : cause instanceof Error ? cause.message : '';
    return `${error.message} ${causeText}`.trim();
  }
  if (typeof error === 'object' && error && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    return typeof message === 'string' ? message : '';
  }
  return '';
};

export const isSQLiteBusyError = (error: unknown): boolean => {
  const text = extractErrorText(error).toLowerCase();
  if (text.includes('database is locked') || text.includes('sqlite_busy')) {
    return true;
  }
  if (typeof error === 'object' && error && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && code.toLowerCase().includes('sqlite')) {
      return true;
    }
  }
  return false;
};

const IDB_DB_NAME = 'gemini_dream_journal';
const IDB_STORE_NAME = 'storage';
const IDB_VERSION = 1;

const getFileBackedPath = (key: string): string | null =>
  FILE_STORAGE_PREFIX ? `${FILE_STORAGE_PREFIX}${key}.json` : null;

const shouldUseFileStorage = (key: string): boolean =>
  Platform.OS !== 'web' && FILE_BACKED_KEYS.has(key) && Boolean(FILE_STORAGE_PREFIX);

async function readFileBackedItem(
  key: string,
  options?: { strict?: boolean }
): Promise<string | null> {
  const path = getFileBackedPath(key);
  if (!path) return null;
  try {
    const info = await FileSystemLegacy.getInfoAsync(path);
    if (!info.exists || info.isDirectory) return null;
    const file = new FileSystem.File(path);
    return await file.text();
  } catch (error) {
    if (__DEV__) {
      console.warn(
        `Failed to read file-backed key ${key}${options?.strict ? '' : `: ${extractErrorText(error)}`}`
      );
    }
    if (options?.strict) throw error;
    return null;
  }
}

async function writeFileBackedItem(key: string, value: string): Promise<void> {
  const path = getFileBackedPath(key);
  if (!path) {
    throw new Error('File storage unavailable');
  }
  try {
    await FileSystemLegacy.makeDirectoryAsync(FILE_STORAGE_PREFIX!, { intermediates: true });
    const file = new FileSystem.File(path);
    await file.write(value, { encoding: 'utf8' });
  } catch (error) {
    if (__DEV__) {
      console.warn(`Failed to write file-backed key ${key}`, error);
    }
    throw error;
  }
}

async function deleteFileBackedItem(key: string): Promise<void> {
  const path = getFileBackedPath(key);
  if (!path) return;
  try {
    await FileSystemLegacy.deleteAsync(path, { idempotent: true });
  } catch (error) {
    if (__DEV__) {
      console.warn(`Failed to delete file-backed key ${key}`, error);
    }
  }
}

async function createIndexedDBStorage(): Promise<IndexedDBStorage> {
  const globalWithIDB = globalThis as typeof globalThis & { indexedDB?: IDBFactory };
  const factory = globalWithIDB.indexedDB;
  if (!factory) {
    throw new Error('IndexedDB not available');
  }

  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open(IDB_DB_NAME, IDB_VERSION);
    let failed = false;

    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(IDB_STORE_NAME)) {
        database.createObjectStore(IDB_STORE_NAME);
      }
    };

    request.onerror = () => {
      failed = true;
      reject(request.error ?? new Error('Failed to open IndexedDB'));
    };

    request.onblocked = () => {
      failed = true;
      reject(new Error('IndexedDB upgrade blocked by another connection'));
    };

    request.onsuccess = () => {
      if (failed) {
        request.result.close();
        return;
      }
      resolve(request.result);
    };
  });

  db.onversionchange = () => {
    db.close();
    indexedDBStorage = undefined;
  };

  const run = <T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      let request: IDBRequest<T>;
      try {
        const tx = db.transaction(IDB_STORE_NAME, mode);
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
        const store = tx.objectStore(IDB_STORE_NAME);
        request = operation(store);
        request.onerror = () => {
          reject(request.error ?? new Error('IndexedDB request failed'));
        };
        tx.oncomplete = () => {
          resolve(request.result);
        };
      } catch (error) {
        reject(error as Error);
      }
    });

  return {
    async updateItem(key, update) {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
        const store = tx.objectStore(IDB_STORE_NAME);
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB update aborted'));
        const read = store.get(key);
        read.onsuccess = () => {
          try {
            const previous: unknown = read.result;
            if (previous !== undefined && typeof previous !== 'string') throw new Error('Invalid IndexedDB storage value');
            store.put(update(previous ?? webStorage?.getItem(key) ?? null), key);
          } catch (error) {
            tx.abort();
            reject(error);
          }
        };
      });
    },

    async getItem(key: string): Promise<string | null> {
      const result = await run<string | undefined>('readonly', (store) => store.get(key));
      if (result !== undefined && typeof result !== 'string') {
        throw new Error('Invalid IndexedDB storage value');
      }
      return typeof result === 'string' ? result : null;
    },

    async setItem(key: string, value: string): Promise<void> {
      await run<IDBValidKey>('readwrite', (store) => store.put(value, key));
    },

    async removeItem(key: string): Promise<void> {
      await run<undefined>('readwrite', (store) => store.delete(key));
    },
  };
}

export async function getIndexedDBStorage(strict = false): Promise<IndexedDBStorage | null> {
  if (indexedDBStorage || (indexedDBStorage === null && !strict)) {
    return indexedDBStorage;
  }

  if (Platform.OS !== 'web' || typeof globalThis === 'undefined') {
    indexedDBStorage = null;
    return indexedDBStorage;
  }

  if (!globalThis.indexedDB) {
    if (strict && indexedDBInitializationFailed) {
      throw new Error('Previously inaccessible IndexedDB cannot be treated as absent');
    }
    return null;
  }

  // Strict draft reads retry failed initialization and share an in-flight open.
  // Other callers retain their permissive localStorage fallback on failure.
  const pending = indexedDBInitPromise ?? (indexedDBInitPromise = createIndexedDBStorage());
  try {
    indexedDBStorage = await pending;
    indexedDBInitializationFailed = false;
  } catch (error) {
    indexedDBInitializationFailed = true;
    if (strict) throw error;
    if (__DEV__) {
      console.warn('IndexedDB unavailable, falling back to localStorage:', error);
    }
    indexedDBStorage = null;
  } finally {
    if (indexedDBInitPromise === pending) indexedDBInitPromise = undefined;
  }

  return indexedDBStorage;
}

export const webStorage: StorageLike | null =
  Platform.OS === 'web' && typeof globalThis !== 'undefined' && 'localStorage' in globalThis
    ? ((globalThis as unknown as { localStorage?: StorageLike }).localStorage ?? null)
    : null;

/** Read and commit together, including the first write to a legacy localStorage journal. */
export async function updateWebItem(key: string, update: (previous: string | null) => string): Promise<void> {
  const db = await getIndexedDBStorage(true);
  if (db) return db.updateItem(key, update);
  if (!webStorage || !globalThis.navigator?.locks) throw new Error('Atomic web storage unavailable');
  await navigator.locks.request(key, () => webStorage.setItem(key, update(webStorage.getItem(key))));
}

export const loadModule = async <T>(loader: ModuleLoader<T>): Promise<T> => {
  try {
    return await loader.importModule();
  } catch (dynamicImportError) {
    try {
      // Jest can fail to resolve dynamic imports for mocked native modules; require keeps tests deterministic.
      return loader.requireModule();
    } catch {
      throw dynamicImportError;
    }
  }
};

export async function getLegacyAsyncStorage(): Promise<AsyncStorageModule | null> {
  // The web implementation of AsyncStorage is a thin wrapper around localStorage,
  // which does not have enough quota for storing dream images. Force the web
  // platform to use the IndexedDB pathway instead so we can persist large payloads.
  if (Platform.OS === 'web') {
    AsyncStorageRef = null;
    return AsyncStorageRef;
  }

  if (AsyncStorageRef !== undefined) return AsyncStorageRef;
  try {
    const mod = await loadModule<ModuleWithDefault<AsyncStorageModule>>({
      importModule: () => import('@react-native-async-storage/async-storage'),
      requireModule: () =>
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        require('@react-native-async-storage/async-storage') as ModuleWithDefault<AsyncStorageModule>,
    });
    AsyncStorageRef = 'default' in mod ? mod.default : mod;
  } catch {
    AsyncStorageRef = null;
  }
  return AsyncStorageRef;
}

export async function getSQLiteKvStore(): Promise<AsyncStorageModule | null> {
  // Web support for expo-sqlite requires additional WASM + COOP/COEP setup; keep the
  // existing IndexedDB/localStorage pathway on web to avoid bundling issues.
  if (Platform.OS === 'web') {
    SQLiteKvStoreRef = null;
    return SQLiteKvStoreRef;
  }

  if (SQLiteKvStoreRef !== undefined) return SQLiteKvStoreRef;
  try {
    const mod = await loadModule<ModuleWithDefault<AsyncStorageModule>>({
      importModule: () => import('expo-sqlite/kv-store'),
      requireModule: () =>
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        require('expo-sqlite/kv-store') as ModuleWithDefault<AsyncStorageModule>,
    });
    SQLiteKvStoreRef = 'default' in mod ? mod.default : mod;
  } catch {
    SQLiteKvStoreRef = null;
  }
  return SQLiteKvStoreRef;
}

// Serialize kv-store access to avoid SQLite "database is locked" errors.
const withKvLock = createSerialLock();

export async function withKvRetry<T>(operation: () => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt <= KV_RETRY_LIMIT; attempt += 1) {
    try {
      return await withKvLock(operation);
    } catch (error) {
      if (!isSQLiteBusyError(error) || attempt === KV_RETRY_LIMIT) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, KV_RETRY_DELAY_MS * (attempt + 1)));
    }
  }
  throw new Error('KV retry exhausted');
}

export async function getItem(
  key: string,
  options?: { strict?: boolean }
): Promise<string | null> {
  const strict = options?.strict === true;
  if (strict && Platform.OS !== 'web' && SQLiteKvStoreRef === null) {
    SQLiteKvStoreRef = undefined;
  }
  const kv = await getSQLiteKvStore();
  const legacyAS = await getLegacyAsyncStorage();
  if (strict && Platform.OS !== 'web' && !kv) {
    throw new Error('Native journal primary storage unavailable');
  }

  if (Platform.OS !== 'web' && FILE_BACKED_KEYS.has(key) && kv) {
    const start = Date.now();
    try {
      const value = await withKvRetry(() => kv.getItem(key));
      if (value != null) {
        if (__DEV__) {
          logger.debug('[storageServiceReal] kv-store hit', {
            key,
            bytes: value.length,
            ms: Date.now() - start,
          });
        }
        return value;
      }
    } catch (error) {
      if (__DEV__) {
        console.warn(`Failed to read kv-store key ${key}${strict ? '' : `: ${extractErrorText(error)}`}`);
      }
      if (strict) throw error;
    }

    const fileValue = await readFileBackedItem(key, { strict });
    if (fileValue != null) {
      if (strict) return fileValue;
      await withKvRetry(() => kv.setItem(key, fileValue));
      await deleteFileBackedItem(key);
      if (legacyAS) {
        try {
          await legacyAS.removeItem(key);
        } catch {
          // Best-effort cleanup
        }
      }
      if (__DEV__) {
        logger.debug('[storageServiceReal] migrated file-backed key to kv-store', {
          key,
          bytes: fileValue.length,
        });
      }
      return fileValue;
    }

    if (legacyAS) {
      try {
        const legacyValue = await legacyAS.getItem(key);
        if (legacyValue != null) {
          if (strict) return legacyValue;
          await withKvRetry(() => kv.setItem(key, legacyValue));
          try {
            await legacyAS.removeItem(key);
          } catch {
            // Best-effort cleanup
          }
          if (__DEV__) {
            logger.debug('[storageServiceReal] migrated AsyncStorage key to kv-store', {
              key,
              bytes: legacyValue.length,
            });
          }
          return legacyValue;
        }
      } catch (error) {
        if (__DEV__) {
          console.warn(
            `Failed to read legacy AsyncStorage key ${key}${strict ? '' : `: ${extractErrorText(error)}`}`
          );
        }
        throw error;
      }
    }

    return null;
  }

  if (shouldUseFileStorage(key)) {
    const fileValue = await readFileBackedItem(key, { strict });
    if (fileValue != null) {
      return fileValue;
    }
  }

  if (kv) {
    try {
      const value = await withKvRetry(() => kv.getItem(key));
      if (value != null) return value;
    } catch (error) {
      if (__DEV__) {
        console.warn(`Failed to read kv-store key ${key}${strict ? '' : `: ${extractErrorText(error)}`}`);
      }
      if (strict) throw error;
    }

    if (legacyAS) {
      try {
        const legacyValue = await legacyAS.getItem(key);
        if (legacyValue != null) {
          if (strict) return legacyValue;
          await withKvRetry(() => kv.setItem(key, legacyValue));
          try {
            await legacyAS.removeItem(key);
          } catch {
            // Best-effort cleanup
          }
          return legacyValue;
        }
      } catch (error) {
        if (strict) throw error;
        // Ignore legacy read failures; caller can fall back to other stores.
      }
    }
  }

  if (legacyAS) {
    try {
      const value = await legacyAS.getItem(key);
      if (!strict && value != null && shouldUseFileStorage(key)) {
        await writeFileBackedItem(key, value);
        await legacyAS.removeItem(key);
      }
      return value;
    } catch (error) {
      if (__DEV__) {
        console.warn(
          `Failed to read AsyncStorage key ${key}${strict ? '' : `: ${extractErrorText(error)}`}`
        );
      }
      throw error;
    }
  }
  const idb = await getIndexedDBStorage(strict);
  if (idb) {
    const value = await idb.getItem(key);
    if (value != null) {
      return value;
    }

    if (webStorage) {
      const legacyValue = webStorage.getItem(key);
      if (legacyValue != null) {
        if (strict) return legacyValue;
        try {
          await idb.setItem(key, legacyValue);
          webStorage.removeItem(key);
        } catch (migrationError) {
          if (__DEV__) {
            console.warn('Failed to migrate localStorage value to IndexedDB', migrationError);
          }
        }
        return legacyValue;
      }
    }
    return null;
  }
  if (webStorage) return webStorage.getItem(key);
  return memoryStore[key] ?? null;
}

export async function setItem(
  key: string,
  value: string,
  options?: { strict?: boolean }
): Promise<void> {
  const strict = options?.strict === true;
  if (strict && Platform.OS !== 'web' && SQLiteKvStoreRef === null) {
    SQLiteKvStoreRef = undefined;
  }
  const kv = await getSQLiteKvStore();
  const legacyAS = await getLegacyAsyncStorage();

  if (strict) {
    if (Platform.OS !== 'web') {
      if (!kv) throw new Error('Native journal primary storage unavailable');
      await withKvRetry(() => kv.setItem(key, value));
      await deleteFileBackedItem(key);
      if (legacyAS) {
        try {
          await legacyAS.removeItem(key);
        } catch {
          // The primary copy is durable; cleanup can be retried later.
        }
      }
      return;
    }

    const primary = await getIndexedDBStorage(true);
    if (primary) {
      await primary.setItem(key, value);
      return;
    }
    if (webStorage) {
      webStorage.setItem(key, value);
      return;
    }
    throw new Error('Web journal primary storage unavailable');
  }

  if (Platform.OS !== 'web' && FILE_BACKED_KEYS.has(key) && kv) {
    const start = Date.now();
    try {
      await withKvRetry(() => kv.setItem(key, value));
      await deleteFileBackedItem(key);
      if (legacyAS) {
        try {
          await legacyAS.removeItem(key);
        } catch {
          // Best-effort cleanup
        }
      }
      if (__DEV__) {
        logger.debug('[storageServiceReal] kv-store write', {
          key,
          bytes: value.length,
          ms: Date.now() - start,
        });
      }
      return;
    } catch (error) {
      if (isSQLiteBusyError(error) && shouldUseFileStorage(key)) {
        await writeFileBackedItem(key, value);
        if (__DEV__) {
          logger.warn('[storageServiceReal] kv-store busy; wrote file-backed value', { key });
        }
        return;
      }
      throw error;
    }
  }

  if (shouldUseFileStorage(key)) {
    await writeFileBackedItem(key, value);
    if (legacyAS) {
      try {
        await legacyAS.removeItem(key);
      } catch {
        // Swallow cleanup errors
      }
    }
    return;
  }

  if (kv) {
    try {
      await withKvRetry(() => kv.setItem(key, value));
      if (legacyAS) {
        try {
          await legacyAS.removeItem(key);
        } catch {
          // Best-effort cleanup
        }
      }
      return;
    } catch (error) {
      if (isSQLiteBusyError(error) && legacyAS) {
        await legacyAS.setItem(key, value);
        return;
      }
      throw error;
    }
  }

  if (legacyAS) return legacyAS.setItem(key, value);
  const idb = await getIndexedDBStorage();
  if (idb) {
    await idb.setItem(key, value);
    return;
  }
  if (webStorage) {
    webStorage.setItem(key, value);
    return;
  }
  memoryStore[key] = value;
}

export async function removeItem(key: string): Promise<void> {
  if (shouldUseFileStorage(key)) {
    await deleteFileBackedItem(key);
  }

  const kv = await getSQLiteKvStore();
  const legacyAS = await getLegacyAsyncStorage();

  if (kv) {
    try {
      await withKvRetry(() => kv.removeItem(key));
    } catch {
      // Best-effort cleanup
    }
  }

  if (legacyAS) {
    try {
      await legacyAS.removeItem(key);
    } catch {
      // Best-effort cleanup
    }
  }

  if (kv || legacyAS) return;
  const idb = await getIndexedDBStorage();
  if (idb) {
    await idb.removeItem(key);
    return;
  }
  if (webStorage) {
    webStorage.removeItem(key);
    return;
  }
  delete memoryStore[key];
}

/** A kv-store that failed to load is tried again on the next call instead of staying absent. */
export function retrySQLiteKvStoreLoad(): void {
  if (SQLiteKvStoreRef === null) SQLiteKvStoreRef = undefined;
}

/** Same for the legacy AsyncStorage module. */
export function retryLegacyAsyncStorageLoad(): void {
  if (AsyncStorageRef === null) AsyncStorageRef = undefined;
}
