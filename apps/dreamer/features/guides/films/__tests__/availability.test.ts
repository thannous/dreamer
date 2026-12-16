import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { dreamFilmsAvailable, supportsDreamFilms } from '../availability';

let mockPlatform = 'android';
let mockInstalledVersion: string | null;
let mockWebVersion: string | undefined;

jest.mock('react-native', () => ({ Platform: { get OS() { return mockPlatform; } } }));
jest.mock('expo-application', () => ({ get nativeApplicationVersion() { return mockInstalledVersion; } }));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { get expoConfig() { return { version: mockWebVersion }; } },
}));

describe('supportsDreamFilms', () => {
  it.each(['4.2', '4.2.0', '4.10.1', '5.0.0'])('allows %s', (version: string) => {
    expect(supportsDreamFilms(version)).toBe(true);
  });

  it.each([null, undefined, '', '4', '3.20.0', '4.1.99', '4.2.x', '4.2.0-preview'])('rejects %s', (version: string | null | undefined) => {
    expect(supportsDreamFilms(version)).toBe(false);
  });
});

describe('dreamFilmsAvailable', () => {
  const globals = globalThis as typeof globalThis & { __DEV__: boolean };
  afterEach(() => { jest.restoreAllMocks(); });

  it.each(['ios', 'android'])('uses only the installed version on %s, even after an OTA', (platform: string) => {
    jest.replaceProperty(globals, '__DEV__', false);
    mockPlatform = platform;
    mockWebVersion = '4.2.0';
    mockInstalledVersion = '4.1.0';
    expect(dreamFilmsAvailable()).toBe(false);
    mockInstalledVersion = null;
    expect(dreamFilmsAvailable()).toBe(false);
    mockWebVersion = '4.1.0';
    mockInstalledVersion = '4.2.0';
    expect(dreamFilmsAvailable()).toBe(true);
  });

  it('uses the Expo config on the web', () => {
    jest.replaceProperty(globals, '__DEV__', false);
    mockPlatform = 'web';
    mockInstalledVersion = null;
    mockWebVersion = undefined;
    expect(dreamFilmsAvailable()).toBe(false);
    mockWebVersion = '4.2.0';
    expect(dreamFilmsAvailable()).toBe(true);
  });

  it('allows a development preview before 4.2', () => {
    jest.replaceProperty(globals, '__DEV__', true);
    mockPlatform = 'android';
    mockInstalledVersion = '4.1.0';
    expect(dreamFilmsAvailable()).toBe(true);
  });
});
