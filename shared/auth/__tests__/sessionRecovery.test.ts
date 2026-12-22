import { AuthClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { NetworkState } from 'expo-network';
import type { AppStateStatus } from 'react-native';

import { observeSessionRecovery } from '../sessionRecovery';

let mockPlatform = 'android';
let mockCurrent: AppStateStatus = 'active';
const mockAppListeners = new Set<(value: AppStateStatus) => void>();
const mockNetworkListeners = new Set<(value: NetworkState) => void>();

jest.mock('react-native', () => ({
  Platform: { get OS() { return mockPlatform; } },
  AppState: {
    get currentState() { return mockCurrent; },
    addEventListener: (_: string, handler: (value: AppStateStatus) => void) => {
      mockAppListeners.add(handler);
      return { remove: () => mockAppListeners.delete(handler) };
    },
  },
}));
jest.mock('expo-network', () => ({
  addNetworkStateListener: (handler: (value: NetworkState) => void) => {
    mockNetworkListeners.add(handler);
    return { remove: () => mockNetworkListeners.delete(handler) };
  },
}));

const STORAGE_KEY = 'session-recovery-test';

function session(expiresInSeconds: number, refreshToken: string) {
  return {
    access_token: 'token', refresh_token: refreshToken, token_type: 'bearer', expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + expiresInSeconds, user: { id: 'user-1' },
  };
}

function moveApp(state: AppStateStatus) {
  mockCurrent = state;
  mockAppListeners.forEach(listener => listener(state));
}
const moveNetwork = (isConnected: boolean) =>
  mockNetworkListeners.forEach(listener => listener({ isConnected, isInternetReachable: isConnected }));

describe('an account whose token could not be renewed', () => {
  let auth: InstanceType<typeof AuthClient>;
  let dispose: (() => void) | undefined;
  let online: boolean;
  let requests: number;
  let events: string[];

  beforeEach(async () => {
    jest.useFakeTimers();
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockPlatform = 'android';
    mockCurrent = 'active';
    online = false;
    requests = 0;
    events = [];
    const store = new Map([[STORAGE_KEY, JSON.stringify(session(-7200, 'refresh-0'))]]);
    auth = new AuthClient({
      url: 'https://auth-test.invalid', storageKey: STORAGE_KEY,
      autoRefreshToken: false, detectSessionInUrl: false, persistSession: true,
      storage: {
        getItem: async key => store.get(key) ?? null,
        setItem: async (key, value) => { store.set(key, value); },
        removeItem: async key => { store.delete(key); },
      },
      fetch: async () => {
        requests += 1;
        if (!online) throw new TypeError('Network request failed');
        return new Response(JSON.stringify(session(3600, 'refresh-1')), { status: 200 });
      },
    });
    auth.onAuthStateChange(event => { events.push(event); });
    dispose = observeSessionRecovery(auth);
    await jest.advanceTimersByTimeAsync(30_000);
    expect(events).toEqual(['INITIAL_SESSION']);
    requests = 0;
  });

  afterEach(async () => {
    dispose?.();
    dispose = undefined;
    await jest.advanceTimersByTimeAsync(60_000);
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('gets its token as soon as the network is back, not after the minute the library waits', async () => {
    online = true;
    await auth.getSession();
    expect(requests).toBe(0);

    moveNetwork(true);
    await jest.advanceTimersByTimeAsync(10);

    expect(requests).toBe(1);
    expect(events).toEqual(['INITIAL_SESSION', 'TOKEN_REFRESHED']);
  });

  it('asks again when the app comes back, never from the background', async () => {
    moveApp('background');
    online = true;
    moveNetwork(true);
    await jest.advanceTimersByTimeAsync(10);
    expect(requests).toBe(0);

    moveApp('active');
    await jest.advanceTimersByTimeAsync(10);
    expect(events).toEqual(['INITIAL_SESSION', 'TOKEN_REFRESHED']);

    // A token that is still good costs no request.
    moveApp('background');
    moveApp('active');
    moveNetwork(true);
    await jest.advanceTimersByTimeAsync(10);
    expect(requests).toBe(1);
  });

  it('waits when the network is lost and keeps one renewal at a time', async () => {
    moveNetwork(false);
    await jest.advanceTimersByTimeAsync(10);
    expect(requests).toBe(0);

    moveNetwork(true);
    moveNetwork(true);
    moveApp('active');
    await jest.advanceTimersByTimeAsync(10);
    expect(requests).toBe(1);
  });

  it('leaves the pace to the library while the network stays and the server does not answer', async () => {
    moveNetwork(true);
    await jest.advanceTimersByTimeAsync(30_000);
    const oneRound = requests;
    expect(oneRound).toBeGreaterThan(0);

    // Android reports each change of signal, on a network that never left.
    for (let event = 0; event < 36; event += 1) {
      moveNetwork(true);
      await jest.advanceTimersByTimeAsync(5_000);
    }
    expect(requests).toBe(oneRound);

    moveNetwork(false);
    online = true;
    moveNetwork(true);
    await jest.advanceTimersByTimeAsync(10);
    expect(requests).toBe(oneRound + 1);
    expect(events).toEqual(['INITIAL_SESSION', 'TOKEN_REFRESHED']);
  });

  it('stops with its provider and leaves the web to its own client', () => {
    dispose?.();
    dispose = undefined;
    expect(mockAppListeners.size + mockNetworkListeners.size).toBe(0);
    mockPlatform = 'web';
    expect(observeSessionRecovery(auth)).toBeUndefined();
    expect(mockAppListeners.size + mockNetworkListeners.size).toBe(0);
  });
});
