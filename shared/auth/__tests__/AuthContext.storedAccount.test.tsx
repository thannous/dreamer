/* @jest-environment jsdom */
import { runInThisContext } from 'node:vm';
import React from 'react';
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

// The provider, the account code and the auth library are the real ones: only the device
// storage, the network and the router are replaced.
const mockStore = new Map<string, string>();
const mockNetworkListeners = new Set<(state: { isConnected: boolean }) => void>();

jest.mock('expo-secure-store', () => ({
  getItemAsync: async (key: string) => mockStore.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => { mockStore.set(key, value); },
  deleteItemAsync: async (key: string) => { mockStore.delete(key); },
}));
jest.mock('expo-network', () => ({
  addNetworkStateListener: (listener: (state: { isConnected: boolean }) => void) => {
    mockNetworkListeners.add(listener);
    return { remove: () => mockNetworkListeners.delete(listener) };
  },
}));
jest.mock('expo-router', () => ({ router: { replace: jest.fn() } }));
jest.mock('@/shared/platform/env', () => ({ isMockModeEnabled: () => false, getExpoPublicEnvValue: () => undefined }));
jest.mock('@/shared/auth/deviceFingerprint', () => ({ markAccountCreatedOnDevice: async () => undefined }));

const STORAGE_KEY = 'sb-proj-auth-token';
const USER_ID = '11111111-1111-4111-8111-111111111111';
const originalFetch = globalThis.fetch;
// jsdom has no Response; the phones do. Take Node's.
globalThis.Response = runInThisContext('Response') as typeof Response;
const originalEnv = { url: process.env.EXPO_PUBLIC_SUPABASE_URL, key: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY };

const user = { id: USER_ID, app_metadata: { tier: 'plus' }, user_metadata: {}, aud: 'authenticated', created_at: '' };
function session(expiresInSeconds: number, refreshToken = 'refresh-0') {
  const expiresAt = Math.floor(Date.now() / 1000) + expiresInSeconds;
  const claims = Buffer.from(JSON.stringify({ sub: USER_ID, exp: expiresAt, session_id: 'login-1' })).toString('base64url');
  return {
    access_token: `header.${claims}.signature`, refresh_token: refreshToken, token_type: 'bearer',
    expires_in: 3600, expires_at: expiresAt, user,
  };
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const later = (ms: number, answer: () => Response) => () =>
  new Promise<Response>(resolve => { setTimeout(() => resolve(answer()), ms); });
const offline = async (): Promise<Response> => { throw new TypeError('Network request failed'); };

describe('opening the app with an account known on the device', () => {
  let renewToken: () => Promise<Response>;
  let renewals: number;
  let log: string[];
  let unmount: (() => void) | undefined;

  /** `clientFirstMs`: how long the auth client has been running when the provider mounts. */
  async function open(clientFirstMs = 0) {
    const { AppState, Platform } = require('react-native') as typeof import('react-native');
    Platform.OS = 'android';
    AppState.currentState = 'active';
    const { AuthProvider, useAuth } = require('../AuthContext') as typeof import('../AuthContext');
    await jest.advanceTimersByTimeAsync(clientFirstMs);
    const Probe = () => {
      const { loading, user: current, sessionReady, sessionGeneration } = useAuth();
      const state = loading ? 'loading' : `${current ? 'account' : 'guest'} ready=${sessionReady} session=${sessionGeneration}`;
      React.useEffect(() => { log.push(state); }, [state]);
      return null;
    };
    const onAccountSwitch = async () => { log.push('cleanup'); };
    await act(async () => {
      unmount = render(<AuthProvider onAccountSwitch={onAccountSwitch}><Probe /></AuthProvider>).unmount;
    });
  }
  const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

  /** A cold start: the client and its memory are new, the device storage is not. */
  function restart() {
    unmount?.();
    unmount = undefined;
    jest.resetModules();
    jest.doMock('react', () => React);
    log = [];
  }

  beforeEach(() => {
    restart();
    jest.useFakeTimers();
    for (const level of ['log', 'warn', 'error'] as const) jest.spyOn(console, level).mockImplementation(() => undefined);
    process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://proj.supabase.co';
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'sb_publishable_test';
    mockStore.clear();
    mockNetworkListeners.clear();
    renewals = 0;
    renewToken = offline;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const { pathname } = new URL(String(input));
      if (pathname !== '/auth/v1/token') return renewToken === offline ? offline() : json(user);
      renewals += 1;
      return renewToken();
    }) as typeof fetch;
  });

  afterEach(async () => {
    unmount?.();
    unmount = undefined;
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
    globalThis.fetch = originalFetch;
    process.env.EXPO_PUBLIC_SUPABASE_URL = originalEnv.url;
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = originalEnv.key;
  });

  it('shows the account before its token is renewed, then says when it is ready', async () => {
    mockStore.set(STORAGE_KEY, JSON.stringify(session(-7200)));
    renewToken = later(1_500, () => json(session(3600, 'refresh-1')));
    await open();
    await wait(10);
    expect(log).toEqual(['loading', 'account ready=false session=1']);

    await wait(1_500);
    // The same login all along: nothing is cleaned up and no screen starts over.
    expect(log).toEqual(['loading', 'account ready=false session=1', 'account ready=true session=1']);
    expect(renewals).toBe(1);
  });

  it('keeps the account offline, and gets its token when the network returns', async () => {
    mockStore.set(STORAGE_KEY, JSON.stringify(session(-7200)));
    await open(100);
    await wait(40_000);
    expect(log).toEqual(['loading', 'account ready=false session=1']);
    expect(mockStore.has(STORAGE_KEY)).toBe(true);

    renewToken = async () => json(session(3600, 'refresh-1'));
    await act(async () => { mockNetworkListeners.forEach(listener => listener({ isConnected: true })); });
    await wait(10);
    expect(log.at(-1)).toBe('account ready=true session=1');
    expect(log).not.toContain('cleanup');
  });

  it.each([
    ['while the account is shown', 800, 100],
    ['before the first screen', 50, 100],
  ])('signs out when the server refuses the session %s', async (_name: string, answerMs: number, clientFirstMs: number) => {
    mockStore.set(STORAGE_KEY, JSON.stringify(session(-7200)));
    renewToken = later(answerMs, () => json({ code: 'refresh_token_not_found', message: 'Invalid Refresh Token' }, 400));
    await open(clientFirstMs);
    await wait(1_000);

    expect(log.at(-1)).toMatch(/^guest ready=false/);
    expect(mockStore.has(STORAGE_KEY)).toBe(false);
    if (answerMs > clientFirstMs) {
      expect(log).toEqual(['loading', 'account ready=false session=1', 'cleanup', 'guest ready=false session=2']);
    }
  });

  it('still signs out on request while the token cannot be renewed', async () => {
    mockStore.set(STORAGE_KEY, JSON.stringify(session(-7200)));
    await open();
    await wait(40_000);
    const { signOut } = require('../auth') as typeof import('../auth');
    await act(async () => { await signOut(); });
    await wait(10);

    expect(log.slice(-2)).toEqual(['cleanup', 'guest ready=false session=2']);
    expect(mockStore.has(STORAGE_KEY)).toBe(false);
  });

  it('asks nothing more of a token that is still good, nor of a guest', async () => {
    mockStore.set(STORAGE_KEY, JSON.stringify(session(1_800)));
    renewToken = async () => json(session(3600, 'refresh-1'));
    await open();
    await wait(10);
    expect(log.filter(entry => entry !== 'cleanup')).toEqual(['loading', 'account ready=true session=1']);
    expect(renewals).toBe(0);

    restart();
    mockStore.clear();
    await open();
    await wait(10);
    expect(log).toEqual(['loading', 'guest ready=false session=0']);
  });
});
