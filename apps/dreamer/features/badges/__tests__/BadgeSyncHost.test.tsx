/** @jest-environment jsdom */
import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { AppState, type AppStateStatus } from 'react-native';
import type { NetworkState } from 'expo-network';

import { BadgeSyncHost } from '../BadgeSyncHost';
import { applyBadgeEvent, createEmptyBadgeLedger, type BadgeLedger } from '../ledger';
import { activateBadgeScope, recordBadgeEvent, resetBadgeLedgerStoreForTests } from '../ledgerStore';
import { useBadgeSyncStatus } from '../syncStatus';

const mockUser = { id: 'a' };
let mockSessionReady = true;
const mockRpc = jest.fn();
let mockEmitNetwork: (state: NetworkState) => void;
jest.mock('@/shared/auth/AuthContext', () => ({ useAuth: () => ({ user: mockUser, loading: false, sessionReady: mockSessionReady }) }));
jest.mock('@/shared/platform/env', () => ({ isMockModeEnabled: () => false }));
jest.mock('@/shared/network/supabase', () => ({
  supabase: { rpc: (_name: string, args: unknown) => ({ abortSignal: async () => mockRpc(args) }) },
}));
jest.mock('@/shared/storage/keyValueStorage', () => ({
  getKeyValueStorage: () => ({ getItem: async () => null, setItem: async () => {}, removeItem: async () => {} }),
}));
jest.mock('expo-network', () => ({
  addNetworkStateListener: (listener: (state: NetworkState) => void) => {
    mockEmitNetwork = listener;
    return { remove: () => {} };
  },
}));

const MINUTE = 60_000;
let server: { ledger: BadgeLedger; revision: number };
let emitAppState: (state: AppStateStatus) => void;
const Status = () => <output>{useBadgeSyncStatus('a')}</output>;
const status = () => screen.getByRole('status').textContent;

const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
async function openSynced() {
  await activateBadgeScope('user:a');
  render(<><BadgeSyncHost /><Status /></>);
  await wait(5_000);
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
    emitAppState = listener as (state: AppStateStatus) => void;
    return { remove: () => {} } as ReturnType<typeof AppState.addEventListener>;
  });
  mockSessionReady = true;
  resetBadgeLedgerStoreForTests();
  server = { ledger: createEmptyBadgeLedger(), revision: 0 };
  mockRpc.mockReset().mockImplementation(({ p_revision, p_ledger }: { p_revision: number | null; p_ledger: BadgeLedger | null }) => {
    const accepted = p_ledger !== null && p_revision === server.revision;
    if (accepted) server = { ledger: p_ledger, revision: server.revision + 1 };
    return { data: { ...server, accepted }, error: null };
  });
});
afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('asks the server nothing more while an account already in sync stays open', async () => {
  await openSynced();
  expect(status()).toBe('synced');
  expect(mockRpc).toHaveBeenCalledTimes(1);
  await wait(10 * MINUTE);
  expect(mockRpc).toHaveBeenCalledTimes(1);
});

it('waits for the session of an account shown before it, then syncs at once', async () => {
  mockSessionReady = false;
  await activateBadgeScope('user:a');
  const { rerender } = render(<><BadgeSyncHost /><Status /></>);
  await wait(10 * MINUTE);
  expect(mockRpc).not.toHaveBeenCalled();
  mockSessionReady = true;
  rerender(<><BadgeSyncHost /><Status /></>);
  await wait(5_000);
  expect(mockRpc).toHaveBeenCalledTimes(1);
  expect(status()).toBe('synced');
});

it('still syncs on a local change, a return to the foreground and a recovered connection', async () => {
  await openSynced();
  await act(async () => recordBadgeEvent({ type: 'symbol_read', symbolId: 'water' }));
  expect(status()).toBe('pending');
  await wait(5_000);
  expect(status()).toBe('synced');
  expect(server.ledger.keys['symbol-explorer']).toEqual(['water']);

  // A badge another device sent meanwhile arrives with the next return to the app.
  server = { ledger: applyBadgeEvent(server.ledger, { type: 'symbol_read', symbolId: 'moon' }), revision: server.revision + 1 };
  let calls = mockRpc.mock.calls.length;
  await act(async () => emitAppState('active'));
  expect(mockRpc.mock.calls.length).toBeGreaterThan(calls);
  await wait(5_000);
  calls = mockRpc.mock.calls.length;
  await act(async () => mockEmitNetwork({ isConnected: true, isInternetReachable: true }));
  expect(mockRpc.mock.calls.length).toBeGreaterThan(calls);
});

it('retries a failed sync by itself, less and less often, until it goes through', async () => {
  const answer = mockRpc.getMockImplementation()!;
  mockRpc.mockImplementation(() => { throw new Error('offline'); });
  await openSynced();
  expect(status()).toBe('unavailable');
  expect(mockRpc).toHaveBeenCalledTimes(1);
  // 30 s, then 1, 2 and 5 minutes, then every 5.
  for (const [delay, calls] of [[30_000, 2], [MINUTE, 3], [2 * MINUTE, 4], [5 * MINUTE, 5], [5 * MINUTE, 6]]) {
    await wait(delay - 5_000);
    expect(mockRpc).toHaveBeenCalledTimes(calls - 1);
    await wait(5_000);
    expect(mockRpc).toHaveBeenCalledTimes(calls);
  }
  mockRpc.mockImplementation(answer);
  await wait(5 * MINUTE);
  expect(status()).toBe('synced');
  const calls = mockRpc.mock.calls.length;
  await wait(10 * MINUTE);
  expect(mockRpc).toHaveBeenCalledTimes(calls);
});
