import { AuthClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { AppStateStatus } from 'react-native';
import { observeIosSessionRefresh } from '../iosSessionRefresh';

let mockPlatform = 'ios';
let mockCurrent: AppStateStatus = 'active';
const mockListeners = new Set<(value: AppStateStatus) => void>();

jest.mock('react-native', () => ({
  Platform: { get OS() { return mockPlatform; } },
  AppState: {
    get currentState() { return mockCurrent; },
    addEventListener: (_: string, handler: (value: AppStateStatus) => void) => {
      mockListeners.add(handler);
      return { remove: () => mockListeners.delete(handler) };
    },
  },
}));

function move(state: AppStateStatus) {
  mockCurrent = state;
  mockListeners.forEach(fn => fn(state));
}

describe('Supabase refresh while the iOS keychain is locked', () => {
  let auth: InstanceType<typeof AuthClient>;
  let dispose: (() => void) | undefined;
  const read = jest.fn(async (_key: string) => null);

  beforeEach(async () => {
    jest.useFakeTimers();
    mockPlatform = 'ios';
    mockCurrent = 'active';
    auth = new AuthClient({
      url: 'https://auth-test.invalid',
      storageKey: 'local-refresh-test',
      autoRefreshToken: true,
      detectSessionInUrl: false,
      persistSession: true,
      storage: { getItem: read, setItem: async () => {}, removeItem: async () => {} },
    });
    await auth.initialize();
    await jest.advanceTimersByTimeAsync(1);
    read.mockClear();
  });

  afterEach(async () => {
    dispose?.();
    dispose = undefined;
    await jest.advanceTimersByTimeAsync(1);
    await auth.stopAutoRefresh();
    mockListeners.clear();
    jest.useRealTimers();
  });

  it('does not read secure storage over three ticks during lock and resumes on unlock', async () => {
    dispose = observeIosSessionRefresh(auth);
    await jest.advanceTimersByTimeAsync(1);
    read.mockClear();
    move('inactive');
    move('background');
    await jest.advanceTimersByTimeAsync(90_000);
    expect(read).not.toHaveBeenCalled();
    move('active');
    await jest.advanceTimersByTimeAsync(10);
    expect(read).toHaveBeenCalled();
    read.mockClear();
    move('active');
    await jest.advanceTimersByTimeAsync(5);
    expect(read).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(30_000);
    expect(read).toHaveBeenCalled();
  });

  it('handles a background start, rapid transitions and unmounts without a stray timer', async () => {
    move('background');
    dispose = observeIosSessionRefresh(auth);
    await jest.advanceTimersByTimeAsync(35_000);
    expect(read).not.toHaveBeenCalled();
    move('active');
    move('inactive');
    await jest.advanceTimersByTimeAsync(35_000);
    expect(read).not.toHaveBeenCalled();
    move('active');
    await jest.advanceTimersByTimeAsync(10);
    expect(read).toHaveBeenCalled();
    dispose?.();
    expect(mockListeners.size).toBe(0);
    read.mockClear();
    move('background');
    move('active');
    await jest.advanceTimersByTimeAsync(65_000);
    expect(read).not.toHaveBeenCalled();
  });

  it.each(['web', 'android'])('leaves %s lifecycle management unchanged', (os: string) => {
    mockPlatform = os;
    expect(observeIosSessionRefresh(auth)).toBeUndefined();
    expect(mockListeners.size).toBe(0);
  });
});
