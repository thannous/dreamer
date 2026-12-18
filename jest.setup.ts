import { jest } from '@jest/globals';
import { TextDecoderStream, TextEncoderStream } from 'node:stream/web';

// Expo 58 installs lazy native stream getters. jsdom enumerates globals during
// teardown, after Jest has closed module loading. Use Node's standard Web
// Streams implementations here, rather than requiring a native module then.
for (const [name, value] of Object.entries({ TextDecoderStream, TextEncoderStream })) {
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
}
// Resolve the remaining Expo-only lazy polyfills while module loading is open.
for (const name of ['structuredClone', '__ExpoImportMetaRegistry']) {
  Reflect.get(globalThis, name);
}

jest.mock('react-native-enriched-markdown', () => require('react-native-enriched-markdown/jest'));
// The SwiftUI entry point registers native views at import time. Dismissal
// tests supply the separate gesture and completion events in their own mock.
jest.mock('@expo/ui/swift-ui', () => {
  const ui = jest.requireActual<typeof import('./tests/expo-ui-stub')>('./tests/expo-ui-stub');
  return { Host: ui.Host, Group: ui.Column, BottomSheet: ui.BottomSheet };
});
// A required `.txt` asset is its path in Jest (tests/jest/text-asset-transformer.js).
jest.mock('@/apps/dreamer/features/symbols/contentAsset', () => ({
  readSymbolContentAsset: (source: unknown) => require('node:fs').promises.readFile(String(source), 'utf8'),
}));

// Expo modules expect these globals during evaluation.
// Keep a single definition here to avoid redefining in each test.
(globalThis as any).__DEV__ = (globalThis as any).__DEV__ ?? false;

// jest-expo can install a lazy Expo fetch getter that loads native modules when
// jsdom tests enumerate window globals. Replace it with a writable test double.
const mockFetch = jest.fn();
Object.defineProperty(globalThis, 'fetch', {
  configurable: true,
  writable: true,
  value: mockFetch,
});
if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'fetch', {
    configurable: true,
    writable: true,
    value: mockFetch,
  });
}

const expoGlobal = (globalThis as any).expo ?? {};
expoGlobal.EventEmitter =
  expoGlobal.EventEmitter ??
  class {
    // Minimal shim to satisfy expo-modules-core EventEmitter usage in tests.
    addListener() {
      return { remove: () => {} };
    }
    removeAllListeners() {}
    emit() {}
  };
(globalThis as any).expo = expoGlobal;

// expo-modules-core pulls TurboModuleRegistry directly; provide a stub.
const mockSourceCodeModule = {
  getConstants: () => ({ scriptURL: 'http://localhost/index.bundle?platform=ios' }),
};
const mockDeviceInfoModule = {
  getConstants: () => ({
    Dimensions: {
      window: { width: 375, height: 812, scale: 2, fontScale: 1 },
      screen: { width: 375, height: 812, scale: 2, fontScale: 1 },
    },
  }),
};
const mockTurboModuleGet = jest.fn((moduleName: string) =>
  moduleName === 'SourceCode'
    ? mockSourceCodeModule
    : moduleName === 'DeviceInfo'
      ? mockDeviceInfoModule
      : null
);
const mockTurboModuleGetEnforcing = jest.fn((moduleName: string) =>
  mockTurboModuleGet(moduleName) ?? {}
);

jest.mock('react-native/Libraries/TurboModule/TurboModuleRegistry', () => ({
  __esModule: true,
  get: mockTurboModuleGet,
  getEnforcing: mockTurboModuleGetEnforcing,
  default: {
    get: mockTurboModuleGet,
    getEnforcing: mockTurboModuleGetEnforcing,
  },
}), { virtual: true });

// Provide a lightweight Constants mock used by shared/network/config and other imports.
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    appOwnership: 'standalone',
    nativeAppVersion: '0.0.0',
    expoConfig: { extra: {} },
    manifest: null,
  },
}));

const MockSharedObject = class {};
const mockExpoFetchModule = {
  NativeRequest: class extends MockSharedObject {
    start() {}
    cancel() {}
  },
  NativeResponse: class extends MockSharedObject {
    startStreaming() {}
    cancelStreaming() {}
    arrayBuffer() {}
    text() {}
  },
};
const mockNativeModules = {
  ExpoFetchModule: mockExpoFetchModule,
};

// Avoid loading native/react-native specific logic from expo-modules-core in unit tests.
jest.mock('expo-modules-core', () => ({
  CodedError: class CodedError extends Error {},
  EventEmitter: class {
    addListener() {
      return { remove: () => {} };
    }
    removeAllListeners() {}
    emit() {}
  },
  NativeModule: class NativeModule<T = any> {
    // Minimal stub so legacy Expo modules can extend this base class during tests.
    constructor(..._args: any[]) {}
  },
  SharedObject: MockSharedObject,
  NativeModulesProxy: mockNativeModules,
  requireNativeModule: jest.fn((moduleName: string) => mockNativeModules[moduleName as keyof typeof mockNativeModules] ?? {}),
  requireOptionalNativeModule: jest.fn((moduleName: string) => mockNativeModules[moduleName as keyof typeof mockNativeModules] ?? null),
}));


// Stub secure store to satisfy supabase client helpers in tests.
jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK: 'AFTER_FIRST_UNLOCK',
  WHEN_UNLOCKED: 'WHEN_UNLOCKED',
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'WHEN_UNLOCKED_THIS_DEVICE_ONLY',
  ALWAYS: 'ALWAYS',
  ALWAYS_THIS_DEVICE_ONLY: 'ALWAYS_THIS_DEVICE_ONLY',
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
  isAvailableAsync: jest.fn(async () => true),
}));

// Mock expo-crypto for fingerprint generation in tests.
jest.mock('expo-crypto', () => ({
  randomUUID: jest.fn(() => 'mock-uuid-1234'),
  digestStringAsync: jest.fn(async () => 'mock-hash-fingerprint'),
  CryptoDigestAlgorithm: { SHA256: 'SHA256' },
}));

jest.mock('expo-apple-authentication', () => ({
  isAvailableAsync: jest.fn(async () => false),
  signInAsync: jest.fn(),
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
}));

jest.mock('expo-file-system', () => {
  const fileContents = new Map<string, string>();

  class MockFile {
    uri: string;
    constructor(uri: string) {
      this.uri = uri;
    }
    base64() {
      return '';
    }
    async text() {
      return fileContents.get(this.uri) ?? '';
    }
    write(value: string) {
      fileContents.set(this.uri, value);
    }
  }

  return {
    File: MockFile,
    ExpoFileSystem: { FileSystemFile: class {} },
    documentDirectory: '/tmp/',
    cacheDirectory: '/tmp/',
    readAsStringAsync: jest.fn(async () => ''),
    writeAsStringAsync: jest.fn(async () => undefined),
    deleteAsync: jest.fn(async () => undefined),
    getInfoAsync: jest.fn(async () => ({ exists: true })),
    makeDirectoryAsync: jest.fn(async () => undefined),
    EncodingType: { Base64: 'base64' },
    FileSystemUploadType: { RAW: 'raw' },
  };
});

jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: '/tmp/',
  cacheDirectory: '/tmp/',
  readAsStringAsync: jest.fn(async () => ''),
  writeAsStringAsync: jest.fn(async () => undefined),
  deleteAsync: jest.fn(async () => undefined),
  getInfoAsync: jest.fn(async () => ({ exists: true, isDirectory: false })),
  makeDirectoryAsync: jest.fn(async () => undefined),
  EncodingType: { Base64: 'base64' },
  FileSystemUploadType: { RAW: 'raw' },
}));

process.env.EXPO_PUBLIC_MOCK_MODE = process.env.EXPO_PUBLIC_MOCK_MODE ?? 'false';
