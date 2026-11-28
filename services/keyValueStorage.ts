import { Platform } from 'react-native';

export type KeyValueStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

type ModuleWithDefault<T> = T & { default?: T };

let webStorage: KeyValueStorage | undefined;
let nativeStorage: KeyValueStorage | undefined;

function unwrapStorage(mod: ModuleWithDefault<KeyValueStorage>): KeyValueStorage {
  return 'default' in mod && mod.default ? mod.default : mod;
}

function getWebStorage(): KeyValueStorage {
  if (!webStorage) {
    // Static require stays inside the web branch so native/Jest never evaluates
    // AsyncStorage.native.ts (`NativeModule: AsyncStorage is null`).
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('@react-native-async-storage/async-storage') as ModuleWithDefault<KeyValueStorage>;
    webStorage = unwrapStorage(mod);
  }
  return webStorage;
}

function getNativeStorage(): KeyValueStorage {
  if (!nativeStorage) {
    // Web `expo-sqlite/kv-store` never resolves getItem in the current runtime
    // (WASM/COOP-COEP). There is therefore no readable SQLite web payload to
    // migrate; Lucid local state on web uses AsyncStorage only.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-sqlite/kv-store') as ModuleWithDefault<KeyValueStorage>;
    nativeStorage = unwrapStorage(mod);
  }
  return nativeStorage;
}

export function getKeyValueStorage(): KeyValueStorage {
  return Platform.OS === 'web' ? getWebStorage() : getNativeStorage();
}

export function isNativeKeyValueStorage(
  storage: KeyValueStorage
): boolean {
  if (Platform.OS === 'web') return false;
  return storage === getNativeStorage();
}
