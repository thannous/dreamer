/**
 * @jest-environment jsdom
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { DreamPersistenceError } from '@/apps/dreamer/features/journal/storage/storageRead';
import type { DreamAnalysis, DreamMutation } from '@/apps/dreamer/core/types';
import { useOfflineSyncQueue } from '../useOfflineSyncQueue';

const mockGetNetworkState = jest.fn(async () => ({ isConnected: true, isInternetReachable: true }));
const mockAppStateListeners = new Set<(state: string) => void>();
jest.mock('expo-network', () => ({ getNetworkStateAsync: () => mockGetNetworkState() }));
jest.mock('react-native', () => ({ AppState: {
  addEventListener: (_event: string, listener: (state: string) => void) => {
    mockAppStateListeners.add(listener);
    return { remove: () => mockAppStateListeners.delete(listener) };
  },
} }));

// Mock AuthContext
const mockUser = ((factory: any) => factory())(() => ({ current: { id: 'user-123' } as { id: string } | null }));

jest.mock('@/shared/auth/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser.current,
  }),
}));

const mockGetAccessToken = jest.fn();
jest.mock('@/shared/auth/auth', () => ({ getAccessToken: () => mockGetAccessToken() }));

// Mock storageService
const mockSavePendingMutations = jest.fn(
  async (_mutations: DreamMutation[], _scope?: string | null): Promise<void> => undefined
);

jest.mock('@/apps/dreamer/features/journal/storage', () => ({
  savePendingDreamMutations: (mutations: DreamMutation[], scope?: string | null) =>
    mockSavePendingMutations(mutations, scope),
}));

// Mock supabaseDreamService
const mockCreateDream = jest.fn();
const mockUpdateDream = jest.fn();
const mockDeleteDream = jest.fn();

jest.mock('@/apps/dreamer/features/journal/remote/supabaseDreamService', () => ({
  createDreamInSupabase: (...args: unknown[]) => mockCreateDream(...args),
  updateDreamInSupabase: (...args: unknown[]) => mockUpdateDream(...args),
  deleteDreamFromSupabase: (...args: unknown[]) => mockDeleteDream(...args),
}));

jest.mock('@/shared/platform/logger', () => ({
  logger: {
    warn: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    debug: jest.fn(),
  },
}));

const getMockLogger = () => require('@/shared/platform/logger').logger as {
  warn: jest.Mock;
  error: jest.Mock;
  info: jest.Mock;
  debug: jest.Mock;
};


const buildDream = (overrides: Partial<DreamAnalysis> = {}): DreamAnalysis => ({
  id: Date.now(),
  transcript: 'Test dream',
  title: 'Test Title',
  interpretation: 'Test interpretation',
  shareableQuote: 'Test quote',
  imageUrl: '',
  chatHistory: [],
  dreamType: 'Symbolic Dream',
  ...overrides,
});

const legacyMutation = (mutation: {
  id: string;
  type: DreamMutation['operation'];
  dream?: DreamAnalysis;
  dreamId?: number;
  remoteId?: number;
  createdAt: number;
}): DreamMutation => mutation as unknown as DreamMutation;

describe('useOfflineSyncQueue', () => {
  const defaultOptions = {
    canUseRemoteSync: true,
    hasNetwork: true,
    persistRemoteDreams: jest.fn().mockResolvedValue(undefined),
    resolveRemoteId: jest.fn((id: number) => id + 1000),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockUser.current = { id: 'user-123' };
    mockGetAccessToken.mockResolvedValue('token');
    mockGetNetworkState.mockResolvedValue({ isConnected: true, isInternetReachable: true });
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it('keeps durable command identities stable when only connectivity changes', () => {
    const { result, rerender } = renderHook(({ hasNetwork }) => useOfflineSyncQueue({
      ...defaultOptions, hasNetwork,
    }), { initialProps: { hasNetwork: false } });
    const before = result.current;
    rerender({ hasNetwork: true });
    expect(result.current.queueOfflineOperation).toBe(before.queueOfflineOperation);
    expect(result.current.clearQueuedMutationsForDream).toBe(before.clearQueuedMutationsForDream);
    expect(result.current.retryDreamMutations).toBe(before.retryDreamMutations);
    expect(result.current.setPendingMutations).toBe(before.setPendingMutations);
    expect(result.current.syncPendingMutations).not.toBe(before.syncPendingMutations);
  });

  it('replays a matching queue that hydrates after the initial effect without another render dependency changing', async () => {
    const dream = buildDream({ id: 92 });
    mockCreateDream.mockResolvedValue({ ...dream, remoteId: 1092 });
    const scope = 'user:user-123';
    const { result, rerender } = renderHook(({ loaded, mutations }) => useOfflineSyncQueue({
      ...defaultOptions, userScope: scope, initialMutationsLoaded: loaded,
      initialMutationsScope: scope, initialMutations: mutations,
    }), { initialProps: { loaded: false, mutations: [] as DreamMutation[] } });
    expect(mockCreateDream).not.toHaveBeenCalled();
    rerender({ loaded: true, mutations: [legacyMutation({
      id: 'late-hydration', type: 'create', dream, createdAt: 92,
    })] });
    await waitFor(() => expect(mockCreateDream).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.pendingMutationsRef.current).toEqual([]));
  });

  it('replays a failed change by itself after a short wait, with no foreground or connectivity event', async () => {
    jest.useFakeTimers();
    try {
      const dream = buildDream({ id: 94 });
      const scope = 'user:user-123';
      // The attempt on load fails as well; nothing else would ever send it again.
      mockCreateDream.mockRejectedValueOnce(new Error('temporary outage'));
      mockCreateDream.mockResolvedValue({ ...dream, remoteId: 1094 });
      const failed = {
        ...legacyMutation({ id: 'failed-earlier', type: 'create', dream, createdAt: 94 }),
        status: 'failed', retryCount: 1, lastAttemptAt: Date.now(),
      } as DreamMutation;
      const hook = renderHook(() => useOfflineSyncQueue({
        ...defaultOptions, userScope: scope, initialMutationsLoaded: true,
        initialMutationsScope: scope, initialMutations: [failed],
      }));
      await act(async () => { await jest.advanceTimersByTimeAsync(0); });
      expect(mockCreateDream).toHaveBeenCalledTimes(1);

      await act(async () => { await jest.advanceTimersByTimeAsync(15_000); });

      expect(mockCreateDream).toHaveBeenCalledTimes(2);
      expect(hook.result.current.pendingMutationsRef.current).toEqual([]);
    } finally { jest.useRealTimers(); }
  });

  it.each(['manual', 'foreground'] as const)('refreshes stale offline state on %s replay without remounting', async (trigger: 'manual' | 'foreground') => {
    const dream = buildDream({ id: 93 });
    mockCreateDream.mockResolvedValue({ ...dream, remoteId: 1093 });
    const { result } = renderHook(() => useOfflineSyncQueue({ ...defaultOptions, hasNetwork: false }));
    await act(async () => {
      await result.current.queueOfflineOperation(legacyMutation({ id: 'stale-offline', type: 'create', dream, createdAt: 93 }), [dream]);
    });
    expect(mockCreateDream).not.toHaveBeenCalled();
    await act(async () => {
      if (trigger === 'manual') await result.current.syncPendingMutations({ refreshNetworkState: true });
      else mockAppStateListeners.forEach((listener) => listener('active'));
    });
    await waitFor(() => expect(result.current.pendingMutationsRef.current).toEqual([]));
    expect(mockGetNetworkState).toHaveBeenCalledTimes(1);
    expect(mockCreateDream).toHaveBeenCalledTimes(1);
  });

  it('retains the queue and rejects an explicit retry while genuinely offline', async () => {
    mockGetNetworkState.mockResolvedValue({ isConnected: false, isInternetReachable: false });
    const dream = buildDream({ id: 94 });
    const { result } = renderHook(() => useOfflineSyncQueue({ ...defaultOptions, hasNetwork: false }));
    await result.current.queueOfflineOperation(legacyMutation({ id: 'offline', type: 'create', dream, createdAt: 94 }), [dream]);
    await expect(result.current.syncPendingMutations({ refreshNetworkState: true })).rejects.toThrow('internet connection');
    expect(mockCreateDream).not.toHaveBeenCalled();
    expect(result.current.pendingMutationsRef.current).toEqual([expect.objectContaining({ id: 'offline', status: 'pending' })]);
  });

  it('bounds a stalled connectivity probe and removes its foreground listener on unmount', async () => {
    jest.useFakeTimers();
    try {
      mockGetNetworkState.mockImplementationOnce(() => new Promise(() => {}));
      const { result, unmount } = renderHook(() => useOfflineSyncQueue(defaultOptions));
      const attempt = result.current.syncPendingMutations({ refreshNetworkState: true });
      const failure = expect(attempt).rejects.toThrow('timed out');
      await act(async () => { jest.advanceTimersByTime(5000); });
      await failure;
      expect(mockCreateDream).not.toHaveBeenCalled();
      unmount();
      expect(mockAppStateListeners.size).toBe(0);
    } finally { jest.useRealTimers(); }
  });

  describe('initialization', () => {
    it('initializes with empty pending mutations', () => {
      const { result } = renderHook(() => useOfflineSyncQueue(defaultOptions));

      expect(result.current.pendingMutationsRef.current).toEqual([]);
    });

    it('initializes with provided initial mutations', async () => {
      const dream = buildDream({ id: 1 });
      const initialMutations: DreamMutation[] = [
        legacyMutation({ id: 'mut-1', type: 'create', dream, createdAt: Date.now() }),
      ];

      // Offline, so no replay changes the hydrated entry before it is read.
      const { result } = renderHook(() =>
        useOfflineSyncQueue({
          ...defaultOptions,
          hasNetwork: false,
          userScope: 'user:user-123',
          initialMutations,
        })
      );

      expect(result.current.pendingMutationsRef.current).toEqual([
        expect.objectContaining({
          id: 'mut-1',
          operation: 'create',
          status: 'pending',
          retryCount: 0,
          userScope: 'user:user-123',
          payload: expect.objectContaining({ dream: expect.objectContaining({ id: 1 }) }),
        }),
      ]);
    });

    it('does not expose or relabel an account snapshot after the account changes', async () => {
      const mutationA = legacyMutation({
        id: 'mut-a',
        type: 'create',
        dream: buildDream({ id: 1 }),
        createdAt: 1,
      });
      const mutationB = legacyMutation({
        id: 'mut-b',
        type: 'create',
        dream: buildDream({ id: 2 }),
        createdAt: 2,
      });
      let userScope = 'user:user-a';
      let snapshotScope = userScope;
      let initialMutations = [mutationA];
      const hook = renderHook(() =>
        useOfflineSyncQueue({
          ...defaultOptions,
          userScope,
          initialMutations,
          initialMutationsLoaded: true,
          initialMutationsScope: snapshotScope,
        })
      );
      expect(hook.result.current.pendingMutationsRef.current).toHaveLength(1);
      mockSavePendingMutations.mockClear();

      mockUser.current = { id: 'user-b' };
      userScope = 'user:user-b';
      hook.rerender();
      expect(hook.result.current.pendingMutationsRef.current).toEqual([]);
      expect(mockSavePendingMutations).not.toHaveBeenCalled();

      snapshotScope = userScope;
      initialMutations = [mutationB];
      hook.rerender();
      await waitFor(() => {
        expect(hook.result.current.pendingMutationsRef.current).toEqual([
          expect.objectContaining({ id: 'mut-b', userScope: 'user:user-b' }),
        ]);
      });
      expect(hook.result.current.pendingMutationsRef.current).not.toEqual(
        expect.arrayContaining([expect.objectContaining({ id: 'mut-a' })])
      );
    });
  });

  describe('generateMutationId', () => {
    it('returns unique mutation IDs', () => {
      const { result } = renderHook(() => useOfflineSyncQueue(defaultOptions));

      const id1 = result.current.generateMutationId();
      const id2 = result.current.generateMutationId();

      expect(id1).not.toBe(id2);
      expect(typeof id1).toBe('string');
      expect(typeof id2).toBe('string');
    });
  });

  describe('setPendingMutations', () => {
    it('sets pending mutations directly', () => {
      const { result } = renderHook(() => useOfflineSyncQueue(defaultOptions));

      const dream = buildDream({ id: 1 });
      const mutations: DreamMutation[] = [
        legacyMutation({ id: 'mut-1', type: 'create', dream, createdAt: Date.now() }),
      ];

      act(() => {
        result.current.setPendingMutations(mutations);
      });

      expect(result.current.pendingMutationsRef.current).toHaveLength(1);
      expect(result.current.pendingMutationsRef.current[0].id).toBe('mut-1');
    });

    it('adds clientRequestId if missing', () => {
      const { result } = renderHook(() => useOfflineSyncQueue(defaultOptions));

      const dream = buildDream({ id: 1 });
      const mutations: DreamMutation[] = [
        legacyMutation({ id: 'mut-1', type: 'create', dream, createdAt: Date.now() }),
      ];

      act(() => {
        result.current.setPendingMutations(mutations);
      });

      const [queued] = result.current.pendingMutationsRef.current;
      expect(queued.operation).toBe('create');
      expect(queued.clientRequestId).toBe('dream-1');
      expect(queued.payload.dream?.clientRequestId).toBe('dream-1');
    });
  });

  describe('queueOfflineOperation', () => {
    it.each(['queue', 'cache'] as const)(
      'reuses the initial create mutation identity when capture is retried after a %s failure',
      async (failure: 'queue' | 'cache') => {
        const dream = buildDream({ id: 80, clientRequestId: 'same-capture-80' });
        const persistRemoteDreams = jest.fn(async (_updater: unknown): Promise<void> => undefined);
        if (failure === 'queue') mockSavePendingMutations.mockRejectedValueOnce(new Error('Queue unavailable'));
        else persistRemoteDreams.mockRejectedValueOnce(new DreamPersistenceError('write', 'remote-cache'));
        mockCreateDream.mockResolvedValue({ ...dream, remoteId: 1080 });
        const { result } = renderHook(() => useOfflineSyncQueue({ ...defaultOptions, persistRemoteDreams }));
        await expect(result.current.queueOfflineOperation(
          legacyMutation({ id: 'first-attempt', type: 'create', dream, createdAt: 80 }), [dream]
        )).rejects.toBeInstanceOf(DreamPersistenceError);
        await result.current.queueOfflineOperation(
          legacyMutation({ id: 'second-attempt', type: 'create', dream, createdAt: 81 }), [dream]
        );
        expect(result.current.pendingMutationsRef.current).toEqual([
          expect.objectContaining({ id: 'first-attempt', createdAt: 80, clientRequestId: 'same-capture-80' }),
        ]);
        await act(async () => { await result.current.syncPendingMutations(); });
        expect(mockCreateDream).toHaveBeenCalledTimes(1);
        expect(result.current.pendingMutationsRef.current).toEqual([]);
      }
    );

    it('exposes a typed write failure to capture without losing the queued operation', async () => {
      const dream = buildDream({ id: 79 });
      mockSavePendingMutations.mockRejectedValueOnce(new Error('Raw storage details'));
      const { result } = renderHook(() => useOfflineSyncQueue({ ...defaultOptions, hasNetwork: false }));
      const attempt = result.current.queueOfflineOperation(
        legacyMutation({ id: 'capture-write', type: 'create', dream, createdAt: 79 }), [dream]
      );
      await expect(attempt).rejects.toBeInstanceOf(DreamPersistenceError);
      await expect(attempt).rejects.toMatchObject({ operation: 'write', target: 'remote-cache' });
      expect(result.current.pendingMutationsRef.current).toEqual([
        expect.objectContaining({ id: 'capture-write' }),
      ]);
    });

    it('serializes durable queue writes so an older completion cannot drop a newer mutation', async () => {
      const firstWrite = (() => {
        let resolve!: () => void;
        const promise = new Promise<void>((done) => {
          resolve = done;
        });
        return { promise, resolve };
      })();
      let persisted: DreamMutation[] = [];
      mockSavePendingMutations
        .mockImplementationOnce(async (mutations: DreamMutation[]) => {
          await firstWrite.promise;
          persisted = mutations;
        })
        .mockImplementationOnce(async (mutations: DreamMutation[]) => {
          persisted = mutations;
        });
      const userScope = 'user:user-123';
      const { result } = renderHook(() =>
        useOfflineSyncQueue({
          ...defaultOptions,
          userScope,
          initialMutationsLoaded: true,
          initialMutationsScope: userScope,
        })
      );
      const dreamA = buildDream({ id: 11 });
      const dreamB = buildDream({ id: 12 });
      const mutationA = legacyMutation({
        id: 'mut-11',
        type: 'create',
        dream: dreamA,
        createdAt: 11,
      });
      const mutationB = legacyMutation({
        id: 'mut-12',
        type: 'create',
        dream: dreamB,
        createdAt: 12,
      });

      let firstOperation!: Promise<void>;
      let secondOperation!: Promise<void>;
      act(() => {
        firstOperation = result.current.queueOfflineOperation(mutationA, [dreamA]);
        secondOperation = result.current.queueOfflineOperation(mutationB, [dreamA, dreamB]);
      });
      await waitFor(() => expect(mockSavePendingMutations).toHaveBeenCalledTimes(1));

      firstWrite.resolve();
      await act(async () => {
        await Promise.all([firstOperation, secondOperation]);
      });

      expect(mockSavePendingMutations).toHaveBeenCalledTimes(2);
      expect(mockSavePendingMutations).toHaveBeenLastCalledWith(
        [
          expect.objectContaining({ id: 'mut-11', userScope }),
          expect.objectContaining({ id: 'mut-12', userScope }),
        ],
        userScope
      );
      expect(persisted).toEqual([
        expect.objectContaining({ id: 'mut-11', userScope }),
        expect.objectContaining({ id: 'mut-12', userScope }),
      ]);
    });

    it('rejects queue changes while the durable queue is unreadable', async () => {
      const userScope = 'user:user-123';
      const { result } = renderHook(() =>
        useOfflineSyncQueue({
          ...defaultOptions,
          userScope,
          initialMutationsLoaded: false,
          initialMutationsScope: userScope,
        })
      );
      const dream = buildDream({ id: 20 });
      const mutation = legacyMutation({
        id: 'mut-20',
        type: 'create',
        dream,
        createdAt: 20,
      });

      await expect(result.current.queueOfflineOperation(mutation, [dream])).rejects.toMatchObject({
        name: 'DreamPersistenceError', operation: 'read', target: 'remote-cache',
      });
      expect(mockSavePendingMutations).not.toHaveBeenCalled();
      expect(defaultOptions.persistRemoteDreams).not.toHaveBeenCalled();
    });

    it('queues a create mutation', async () => {
      const { result } = renderHook(() => useOfflineSyncQueue({ ...defaultOptions, userScope: 'user:user-123' }));

      const dream = buildDream({ id: 1 });
      const mutation: DreamMutation = {
        id: 'mut-1',
        type: 'create',
        dream,
        createdAt: Date.now(),
      } as unknown as DreamMutation;

      await act(async () => {
        await result.current.queueOfflineOperation(mutation, [dream]);
      });

      const queuedCreate = expect.objectContaining({
        id: 'mut-1',
        operation: 'create',
        userScope: 'user:user-123',
        payload: expect.objectContaining({ dream: expect.objectContaining({ id: 1 }) }),
      });
      expect(mockSavePendingMutations).toHaveBeenLastCalledWith([queuedCreate], 'user:user-123');
      expect(result.current.pendingMutationsRef.current).toEqual([queuedCreate]);
      expect(defaultOptions.persistRemoteDreams).toHaveBeenCalledWith([dream]);
    });

    it('queues an update mutation', async () => {
      const { result } = renderHook(() => useOfflineSyncQueue(defaultOptions));

      const dream = buildDream({ id: 1, title: 'Updated Title' });
      const mutation: DreamMutation = {
        id: 'mut-2',
        type: 'update',
        dream,
        createdAt: Date.now(),
      } as unknown as DreamMutation;

      const updater = (prev: DreamAnalysis[]) => prev.map((d) => (d.id === dream.id ? dream : d));
      await act(async () => {
        await result.current.queueOfflineOperation(mutation, updater);
      });

      const queuedUpdate = expect.objectContaining({
        id: 'mut-2',
        operation: 'update',
        payload: expect.objectContaining({ dream: expect.objectContaining({ id: 1, title: 'Updated Title' }) }),
      });
      expect(result.current.pendingMutationsRef.current).toEqual([queuedUpdate]);
      expect(mockSavePendingMutations).toHaveBeenLastCalledWith([queuedUpdate], undefined);
      expect(defaultOptions.persistRemoteDreams).toHaveBeenCalledWith(updater);
    });

    it('queues a delete mutation', async () => {
      const { result } = renderHook(() => useOfflineSyncQueue(defaultOptions));

      const mutation: DreamMutation = {
        id: 'mut-3',
        type: 'delete',
        dreamId: 1,
        createdAt: Date.now(),
      } as unknown as DreamMutation;

      const updater = (prev: DreamAnalysis[]) => prev.filter((d) => d.id !== 1);
      await act(async () => {
        await result.current.queueOfflineOperation(mutation, updater);
      });

      const queuedDelete = expect.objectContaining({
        id: 'mut-3',
        operation: 'delete',
        payload: expect.objectContaining({ dreamId: 1 }),
      });
      expect(result.current.pendingMutationsRef.current).toEqual([queuedDelete]);
      expect(mockSavePendingMutations).toHaveBeenLastCalledWith([queuedDelete], undefined);
      expect(defaultOptions.persistRemoteDreams).toHaveBeenCalledWith(updater);
    });

    it('does not raise stale pending mutation alerts when remote sync is disabled', async () => {
      const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(1_000 + 60 * 60 * 1000 + 1);
      const dream = buildDream({ id: 1 });
      const { result } = renderHook(() =>
        useOfflineSyncQueue({
          ...defaultOptions,
          canUseRemoteSync: false,
        })
      );

      await act(async () => {
        await result.current.queueOfflineOperation(
          legacyMutation({
            id: 'stale-local-only',
            type: 'update',
            dream,
            createdAt: 1_000,
          }),
          [dream]
        );
      });

      const mockLogger = getMockLogger();
      expect(mockLogger.error).not.toHaveBeenCalledWith(
        expect.stringContaining('pending mutation age threshold exceeded'),
        expect.anything()
      );
      expect(mockSavePendingMutations).not.toHaveBeenCalled();
      nowSpy.mockRestore();
    });
  });

  describe('clearQueuedMutationsForDream', () => {
    it('removes all mutations for a specific dream', async () => {
      const { result } = renderHook(() => useOfflineSyncQueue(defaultOptions));

      const dream1 = buildDream({ id: 1 });
      const dream2 = buildDream({ id: 2 });

      act(() => {
        result.current.setPendingMutations([
          legacyMutation({ id: 'mut-1', type: 'create', dream: dream1, createdAt: Date.now() }),
          legacyMutation({ id: 'mut-2', type: 'update', dream: dream1, createdAt: Date.now() }),
          legacyMutation({ id: 'mut-3', type: 'create', dream: dream2, createdAt: Date.now() }),
        ]);
      });

      let changed: boolean;
      await act(async () => {
        changed = await result.current.clearQueuedMutationsForDream(1);
      });

      expect(changed!).toBe(true);
      expect(result.current.pendingMutationsRef.current).toHaveLength(1);
      expect(result.current.pendingMutationsRef.current[0].id).toBe('mut-3');
    });

    it('returns false when no mutations match', async () => {
      const { result } = renderHook(() => useOfflineSyncQueue(defaultOptions));

      const dream = buildDream({ id: 1 });

      act(() => {
        result.current.setPendingMutations([
          legacyMutation({ id: 'mut-1', type: 'create', dream, createdAt: Date.now() }),
        ]);
      });

      let changed: boolean;
      await act(async () => {
        changed = await result.current.clearQueuedMutationsForDream(999);
      });

      expect(changed!).toBe(false);
    });

    it('clears delete mutations by dreamId', async () => {
      const { result } = renderHook(() => useOfflineSyncQueue(defaultOptions));

      act(() => {
        result.current.setPendingMutations([
          legacyMutation({ id: 'mut-1', type: 'delete', dreamId: 1, createdAt: Date.now() }),
          legacyMutation({ id: 'mut-2', type: 'delete', dreamId: 2, createdAt: Date.now() }),
        ]);
      });

      await act(async () => {
        await result.current.clearQueuedMutationsForDream(1);
      });

      expect(result.current.pendingMutationsRef.current).toHaveLength(1);
      expect(result.current.pendingMutationsRef.current[0].id).toBe('mut-2');
    });
  });

  describe('retryDreamMutations', () => {
    it('makes pending and interrupted sending mutations retryable', async () => {
      const { result } = renderHook(() => useOfflineSyncQueue(defaultOptions));
      const dream = buildDream({ id: 1, remoteId: 1001 });

      act(() => {
        result.current.setPendingMutations([
          {
            ...legacyMutation({ id: 'mut-pending', type: 'update', dream, createdAt: Date.now() }),
            status: 'pending',
          },
          {
            ...legacyMutation({ id: 'mut-sending', type: 'update', dream, createdAt: Date.now() }),
            status: 'sending',
          },
        ]);
      });

      let retried = false;
      await act(async () => {
        retried = await result.current.retryDreamMutations(1);
      });

      expect(retried).toBe(true);
      expect(result.current.pendingMutationsRef.current.map((mutation) => mutation.status)).toEqual([
        'pending',
        'pending',
      ]);
    });
  });

  it('preserves a deletion added while an acknowledged create waits for cache persistence', async () => {
    const original = buildDream({ id: 874 });
    let finishCache!: () => void;
    const cacheWrite = new Promise<void>((resolve) => { finishCache = resolve; });
    const persist = jest.fn().mockReturnValueOnce(cacheWrite).mockResolvedValue(undefined);
    mockCreateDream.mockResolvedValue({ ...original, remoteId: 1874 });
    const { result } = renderHook(() => useOfflineSyncQueue({ ...defaultOptions, persistRemoteDreams: persist }));
    act(() => result.current.setPendingMutations([legacyMutation({ id: 'create-874', type: 'create', dream: original, createdAt: 1 })]));
    let sync!: Promise<void>;
    await act(async () => { sync = result.current.syncPendingMutations(); });
    expect(persist).toHaveBeenCalledTimes(1);
    const deletion: DreamMutation = {
      version: 1, id: 'delete-874', userScope: 'user:user-123', entityType: 'dream', entityKey: '874',
      operation: 'delete', clientRequestId: 'delete-874', clientUpdatedAt: 2, createdAt: 2,
      payload: { dreamId: 874, tombstone: original }, status: 'pending', retryCount: 0,
    };
    await act(async () => { await result.current.queueOfflineOperation(deletion, []); });
    await act(async () => { finishCache(); await sync; });
    expect(mockDeleteDream).toHaveBeenCalledWith(1874);
    expect(result.current.pendingMutationsRef.current).toEqual([]);
    expect(mockSavePendingMutations).toHaveBeenLastCalledWith([], undefined);
  });

  it('keeps independent same-date mutations and replays each remote identity', async () => {
    const first = buildDream({ id: 890, remoteId: 1890, clientRequestId: 'first' });
    const second = buildDream({ id: 890, remoteId: 1891, clientRequestId: 'second' });
    mockUpdateDream.mockImplementation(async (dream: DreamAnalysis) => dream);
    const { result } = renderHook(() => useOfflineSyncQueue(defaultOptions));
    act(() => result.current.setPendingMutations([
      legacyMutation({ id: 'update-first', type: 'update', dream: first, createdAt: 1 }),
      legacyMutation({ id: 'update-second', type: 'update', dream: second, createdAt: 2 }),
    ]));
    await act(async () => {
      await result.current.queueOfflineOperation(legacyMutation({ id: 'delete-second', type: 'delete', dreamId: 890, remoteId: 1891, createdAt: 3 }), [first]);
    });
    expect(result.current.pendingMutationsRef.current.map((entry: DreamMutation) => entry.id)).toEqual(['update-first', 'delete-second']);
    await act(async () => { await result.current.syncPendingMutations(); });
    expect(mockUpdateDream).toHaveBeenCalledWith(expect.objectContaining({ remoteId: 1890 }));
    expect(mockDeleteDream).toHaveBeenCalledWith(1891);
    expect(result.current.pendingMutationsRef.current).toEqual([]);
  });

  it('cancels a definitely unsent create and its dependent update when deleted offline', async () => {
    const original = buildDream({ id: 880 });
    const { result } = renderHook(() => useOfflineSyncQueue({ ...defaultOptions, hasNetwork: false }));
    act(() => result.current.setPendingMutations([
      legacyMutation({ id: 'create-880', type: 'create', dream: original, createdAt: 1 }),
      legacyMutation({ id: 'update-880', type: 'update', dream: { ...original, title: 'latest' }, createdAt: 2 }),
    ]));
    await act(async () => {
      await result.current.queueOfflineOperation(legacyMutation({ id: 'delete-880', type: 'delete', dreamId: 880, createdAt: 3 }), []);
    });
    expect(result.current.pendingMutationsRef.current).toEqual([]);
    expect(mockCreateDream).not.toHaveBeenCalled();
    expect(mockDeleteDream).not.toHaveBeenCalled();
  });

  it('resolves a later deletion from an unchanged successful remote snapshot', async () => {
    const original = buildDream({ id: 885, clientRequestId: 'client-885' });
    const snapshot = { userScope: 'user:user-123', dreams: [{ ...original, remoteId: 1885 }] };
    const { result } = renderHook(() => useOfflineSyncQueue({
      ...defaultOptions, userScope: snapshot.userScope, remoteSnapshot: snapshot,
    }));
    act(() => result.current.setPendingMutations([{
      ...legacyMutation({ id: 'create-885', type: 'create', dream: original, createdAt: 1 }),
      status: 'failed', lastAttemptAt: 2, retryCount: 1,
    }]));
    await act(async () => {
      await result.current.queueOfflineOperation({
        version: 1, id: 'delete-885', userScope: snapshot.userScope, entityType: 'dream', entityKey: '885',
        operation: 'delete', clientRequestId: 'delete-885', clientUpdatedAt: 3, createdAt: 3,
        payload: { dreamId: 885, tombstone: original }, status: 'pending', retryCount: 0,
      }, []);
    });
    await waitFor(() => expect(mockDeleteDream).toHaveBeenCalledWith(1885));
    expect(result.current.pendingMutationsRef.current).toEqual([]);
    expect(mockCreateDream).not.toHaveBeenCalled();
  });

  it.each(['delete', 'update'] as const)('reconciles a legacy migration finishing after a queued %s', async (operation: 'delete' | 'update') => {
    const original = buildDream({ id: 887 });
    let snapshot: { userScope: string; dreams: DreamAnalysis[] } | null = null;
    const { result, rerender } = renderHook(() => useOfflineSyncQueue({
      ...defaultOptions, userScope: 'user:user-123', remoteSnapshot: snapshot,
    }));
    const edited = { ...original, title: 'Edited during migration' };
    mockUpdateDream.mockResolvedValue({ ...edited, remoteId: 1887, clientRequestId: 'dream-887' });
    await act(async () => {
      await result.current.queueOfflineOperation({
        version: 1, id: 'migration-mutation', userScope: 'user:user-123', entityType: 'dream', entityKey: 'local:887',
        operation, clientRequestId: 'independent-receipt-uuid', clientUpdatedAt: 2, createdAt: 2,
        payload: operation === 'delete' ? { dreamId: 887, tombstone: original } : { dream: edited },
        status: 'pending', retryCount: 0,
      }, operation === 'delete' ? [] : [edited]);
    });
    const pending = result.current.pendingMutationsRef.current[0];
    expect(pending.clientRequestId).toBe('independent-receipt-uuid');
    expect((pending.payload.dream ?? pending.payload.tombstone)?.clientRequestId).toBe('dream-887');
    // The actual guest migration contract supplies this key when its upload finishes.
    snapshot = { userScope: 'user:user-123', dreams: [{ ...original, remoteId: 1887, clientRequestId: 'dream-887' }] };
    rerender();
    await waitFor(() => expect(result.current.pendingMutationsRef.current).toEqual([]));
    if (operation === 'delete') expect(mockDeleteDream).toHaveBeenCalledWith(1887);
    else expect(mockUpdateDream).toHaveBeenCalledWith(expect.objectContaining({
      remoteId: 1887, clientRequestId: 'dream-887', title: 'Edited during migration',
    }));
  });

  it('preserves a modern dream UUID independently of the mutation receipt key', async () => {
    const original = buildDream({ id: 888, clientRequestId: 'modern-draft-uuid' });
    const { result } = renderHook(() => useOfflineSyncQueue({ ...defaultOptions, hasNetwork: false }));
    act(() => result.current.setPendingMutations([{
      ...legacyMutation({ id: 'modern-create', type: 'create', dream: original, createdAt: 1 }),
      clientRequestId: 'modern-receipt-uuid',
    }]));
    expect(result.current.pendingMutationsRef.current[0]).toEqual(expect.objectContaining({
      clientRequestId: 'modern-receipt-uuid',
      payload: expect.objectContaining({ dream: expect.objectContaining({ clientRequestId: 'modern-draft-uuid' }) }),
    }));
  });

  it.each([true, false])('cancels a create deleted during its sending-state write (failure=%s)', async (fails: boolean) => {
    const original = buildDream({ id: 886 });
    let finishWrite!: () => void;
    let failWrite!: (error: Error) => void;
    mockSavePendingMutations.mockImplementationOnce(() => new Promise<void>((resolve, reject) => {
      finishWrite = resolve; failWrite = reject;
    }));
    const { result } = renderHook(() => useOfflineSyncQueue(defaultOptions));
    act(() => result.current.setPendingMutations([
      legacyMutation({ id: 'create-886', type: 'create', dream: original, createdAt: 1 }),
    ]));
    let sync!: Promise<void>;
    await act(async () => { sync = result.current.syncPendingMutations(); });
    let deletion!: Promise<void>;
    await act(async () => {
      deletion = result.current.queueOfflineOperation(
        legacyMutation({ id: 'delete-886', type: 'delete', dreamId: 886, createdAt: 2 }), []);
    });
    await act(async () => {
      if (fails) failWrite(new Error('Disk unavailable')); else finishWrite();
      await Promise.all([sync, deletion]);
    });
    expect(mockCreateDream).not.toHaveBeenCalled();
    expect(mockDeleteDream).not.toHaveBeenCalled();
    expect(result.current.pendingMutationsRef.current).toEqual([]);
    expect(mockSavePendingMutations).toHaveBeenLastCalledWith([], undefined);
  });

  it('resolves a deletion replacing an in-flight create without restoring the dream', async () => {
    const original = buildDream({ id: 881 });
    let finishCreate!: (dream: DreamAnalysis) => void;
    mockCreateDream.mockReturnValue(new Promise<DreamAnalysis>((resolve) => { finishCreate = resolve; }));
    let visible: DreamAnalysis[] = [original];
    const persist = jest.fn(async (updater: any) => { visible = typeof updater === 'function' ? updater(visible) : updater; });
    const { result } = renderHook(() => useOfflineSyncQueue({ ...defaultOptions, persistRemoteDreams: persist }));
    act(() => result.current.setPendingMutations([legacyMutation({ id: 'create-881', type: 'create', dream: original, createdAt: 1 })]));
    let sync!: Promise<void>;
    await act(async () => { sync = result.current.syncPendingMutations(); });
    await act(async () => { await result.current.queueOfflineOperation(legacyMutation({ id: 'delete-881', type: 'delete', dreamId: 881, createdAt: 2 }), []); });
    await act(async () => { finishCreate({ ...original, remoteId: 1881 }); await sync; });
    expect(visible).toEqual([]);
    expect(mockDeleteDream).toHaveBeenCalledWith(1881);
    expect(result.current.pendingMutationsRef.current).toEqual([]);
  });

  it('does not resolve or replay an old account receipt into the new account queue', async () => {
    const original = buildDream({ id: 883 });
    let finishCreate!: (dream: DreamAnalysis) => void;
    mockCreateDream.mockReturnValue(new Promise<DreamAnalysis>((resolve) => { finishCreate = resolve; }));
    let scope = 'user:user-123';
    const { result, rerender } = renderHook(() => useOfflineSyncQueue({ ...defaultOptions, userScope: scope }));
    act(() => result.current.setPendingMutations([legacyMutation({ id: 'create-883', type: 'create', dream: original, createdAt: 1 })]));
    let sync!: Promise<void>;
    await act(async () => { sync = result.current.syncPendingMutations(); });
    await act(async () => { await result.current.queueOfflineOperation(legacyMutation({ id: 'delete-883', type: 'delete', dreamId: 883, createdAt: 2 }), []); });
    scope = 'user:other';
    mockUser.current = { id: 'other' };
    rerender();
    await act(async () => { finishCreate({ ...original, remoteId: 1883 }); await sync; });
    expect(result.current.pendingMutationsRef.current).toEqual([]);
    expect(mockDeleteDream).not.toHaveBeenCalled();
    expect(mockSavePendingMutations.mock.calls.filter((call: unknown[]) => call[1] === 'user:other')).toEqual([]);
  });

  it('retains a tombstone for a previously attempted create even after retry resets its status', async () => {
    const original = buildDream({ id: 884 });
    const { result } = renderHook(() => useOfflineSyncQueue({ ...defaultOptions, hasNetwork: false }));
    act(() => result.current.setPendingMutations([{
      ...legacyMutation({ id: 'create-884', type: 'create', dream: original, createdAt: 1 }),
      status: 'failed', lastAttemptAt: 2, retryCount: 1,
    }]));
    await act(async () => {
      await result.current.retryDreamMutations(884);
      await result.current.queueOfflineOperation(legacyMutation({ id: 'delete-884', type: 'delete', dreamId: 884, createdAt: 3 }), []);
    });
    expect(result.current.pendingMutationsRef.current).toEqual([expect.objectContaining({ id: 'delete-884' })]);
  });

  it('keeps the latest offline edit visible while its create is acknowledged and replays it', async () => {
    const original = buildDream({ id: 882 });
    const edited = { ...original, title: 'latest offline edit' };
    let finishUpdate!: (dream: DreamAnalysis) => void;
    mockCreateDream.mockResolvedValue({ ...original, remoteId: 1882, revisionId: 'rev-1' });
    mockUpdateDream.mockReturnValue(new Promise<DreamAnalysis>((resolve) => { finishUpdate = resolve; }));
    let visible = [edited];
    const persist = jest.fn(async (updater: any) => { visible = typeof updater === 'function' ? updater(visible) : updater; });
    const { result } = renderHook(() => useOfflineSyncQueue({ ...defaultOptions, persistRemoteDreams: persist }));
    act(() => result.current.setPendingMutations([
      legacyMutation({ id: 'create-882', type: 'create', dream: original, createdAt: 1 }),
      legacyMutation({ id: 'update-882', type: 'update', dream: edited, createdAt: 2 }),
    ]));
    let sync!: Promise<void>;
    await act(async () => { sync = result.current.syncPendingMutations(); });
    expect(visible[0].title).toBe('latest offline edit');
    expect(mockUpdateDream).toHaveBeenCalledWith(expect.objectContaining({ title: 'latest offline edit', remoteId: 1882, revisionId: 'rev-1' }));
    await act(async () => { finishUpdate({ ...edited, remoteId: 1882, revisionId: 'rev-2' }); await sync; });
    expect(result.current.pendingMutationsRef.current).toEqual([]);
    expect(visible[0].title).toBe('latest offline edit');
  });

  describe('syncPendingMutations', () => {
    it('retries after the initial sending-state write fails without remounting', async () => {
      const dream = buildDream({ id: 77 });
      mockCreateDream.mockResolvedValue({ ...dream, remoteId: 1077 });
      mockSavePendingMutations.mockRejectedValueOnce(new Error('Primary write unavailable'));
      const { result } = renderHook(() => useOfflineSyncQueue(defaultOptions));
      act(() => result.current.setPendingMutations([
        legacyMutation({ id: 'retry-write', type: 'create', dream, createdAt: 77 }),
      ]));
      await act(async () => { await result.current.syncPendingMutations(); });
      expect(mockCreateDream).not.toHaveBeenCalled();
      expect(result.current.pendingMutationsRef.current).toEqual([
        expect.objectContaining({ id: 'retry-write', status: 'pending' }),
      ]);
      await act(async () => { await result.current.syncPendingMutations(); });
      expect(mockCreateDream).toHaveBeenCalledTimes(1);
      expect(result.current.pendingMutationsRef.current).toEqual([]);
    });

    it('contains automatic sync write failures and allows a later explicit retry', async () => {
      const dream = buildDream({ id: 78 });
      const mutation = legacyMutation({ id: 'effect-retry', type: 'create', dream, createdAt: 78 });
      mockCreateDream.mockResolvedValue({ ...dream, remoteId: 1078 });
      mockSavePendingMutations.mockRejectedValue(new Error('Primary write unavailable'));
      const { result } = renderHook(() => useOfflineSyncQueue({
        ...defaultOptions, initialMutations: [mutation],
      }));
      await waitFor(() => expect(getMockLogger().warn).toHaveBeenCalledWith(
        'Offline dream sync could not complete'
      ));
      expect(mockCreateDream).not.toHaveBeenCalled();
      expect(result.current.pendingMutationsRef.current).toHaveLength(1);
      mockSavePendingMutations.mockResolvedValue(undefined);
      await act(async () => { await result.current.syncPendingMutations(); });
      expect(mockCreateDream).toHaveBeenCalledTimes(1);
      expect(result.current.pendingMutationsRef.current).toEqual([]);
    });

    it('does not sync when remote sync is disabled', async () => {
      const options = { ...defaultOptions, canUseRemoteSync: false };
      const { result } = renderHook(() => useOfflineSyncQueue(options));

      const dream = buildDream({ id: 1 });
      act(() => {
        result.current.setPendingMutations([
          legacyMutation({ id: 'mut-1', type: 'create', dream, createdAt: Date.now() }),
        ]);
      });

      await act(async () => {
        await result.current.syncPendingMutations();
      });

      expect(mockCreateDream).not.toHaveBeenCalled();
    });

    it('does not sync when user is not authenticated', async () => {
      mockUser.current = null;
      const { result } = renderHook(() => useOfflineSyncQueue(defaultOptions));

      const dream = buildDream({ id: 1 });
      act(() => {
        result.current.setPendingMutations([
          legacyMutation({ id: 'mut-1', type: 'create', dream, createdAt: Date.now() }),
        ]);
      });

      await act(async () => {
        await result.current.syncPendingMutations();
      });

      expect(mockCreateDream).not.toHaveBeenCalled();
    });

    it('does not sync when network is unavailable', async () => {
      const options = { ...defaultOptions, hasNetwork: false };
      const { result } = renderHook(() => useOfflineSyncQueue(options));

      const dream = buildDream({ id: 1 });
      act(() => {
        result.current.setPendingMutations([
          legacyMutation({ id: 'mut-1', type: 'create', dream, createdAt: Date.now() }),
        ]);
      });

      await act(async () => {
        await result.current.syncPendingMutations();
      });

      expect(mockCreateDream).not.toHaveBeenCalled();
    });

    it('does not sync when queue is empty', async () => {
      const { result } = renderHook(() => useOfflineSyncQueue(defaultOptions));

      await act(async () => {
        await result.current.syncPendingMutations();
      });

      expect(mockCreateDream).not.toHaveBeenCalled();
      expect(mockUpdateDream).not.toHaveBeenCalled();
      expect(mockDeleteDream).not.toHaveBeenCalled();
    });

    it('syncs create mutations to Supabase', async () => {
      const dream = buildDream({ id: 1 });
      const createdDream = { ...dream, remoteId: 1001 };
      mockCreateDream.mockResolvedValue(createdDream);

      const { result } = renderHook(() => useOfflineSyncQueue(defaultOptions));

      act(() => {
        result.current.setPendingMutations([
          legacyMutation({ id: 'mut-1', type: 'create', dream, createdAt: Date.now() }),
        ]);
      });

      await act(async () => {
        await result.current.syncPendingMutations();
      });

      expect(mockCreateDream).toHaveBeenCalledWith(
        expect.objectContaining({ id: dream.id }),
        'user-123'
      );
    });

    it('replays a 10000-character create mutation with a stable clientRequestId', async () => {
      const longTranscript = 'a'.repeat(10_000);
      const dream = buildDream({
        id: 88,
        clientRequestId: 'offline-10k-queue',
        transcript: longTranscript,
      });
      mockCreateDream.mockResolvedValue({ ...dream, remoteId: 888 });
      const persistRemoteDreams = jest.fn().mockResolvedValue(undefined);
      const { result, rerender } = renderHook(
        ({ hasNetwork }: { hasNetwork: boolean }) =>
          useOfflineSyncQueue({
            ...defaultOptions,
            hasNetwork,
            persistRemoteDreams,
          }),
        { initialProps: { hasNetwork: false } }
      );

      await act(async () => {
        await result.current.queueOfflineOperation(
          legacyMutation({
            id: 'mut-10k',
            type: 'create',
            dream,
            createdAt: Date.now(),
          }),
          (prev) => [...prev, dream]
        );
      });

      expect(mockCreateDream).not.toHaveBeenCalled();
      expect(result.current.pendingMutationsRef.current[0]).toEqual(
        expect.objectContaining({
          operation: 'create',
          clientRequestId: 'offline-10k-queue',
          payload: expect.objectContaining({
            dream: expect.objectContaining({
              transcript: longTranscript,
              clientRequestId: 'offline-10k-queue',
            }),
          }),
        })
      );

      rerender({ hasNetwork: true });

      await waitFor(() => {
        expect(mockCreateDream).toHaveBeenCalledWith(
          expect.objectContaining({
            id: 88,
            clientRequestId: 'offline-10k-queue',
            transcript: longTranscript,
          }),
          'user-123'
        );
      });
      expect(String((mockCreateDream.mock.calls[0][0] as DreamAnalysis).transcript)).toHaveLength(10_000);
    });

    it('syncs update mutations to Supabase', async () => {
      const dream = buildDream({ id: 1, remoteId: 1001 });
      const updatedDream = { ...dream, title: 'Updated' };
      mockUpdateDream.mockResolvedValue(updatedDream);

      const { result } = renderHook(() => useOfflineSyncQueue(defaultOptions));

      act(() => {
        result.current.setPendingMutations([
          legacyMutation({ id: 'mut-1', type: 'update', dream, createdAt: Date.now() }),
        ]);
      });

      await act(async () => {
        await result.current.syncPendingMutations();
      });

      expect(mockUpdateDream).toHaveBeenCalledWith(expect.objectContaining({ remoteId: 1001 }));
    });

    it('replays an update left sending by an interrupted sync', async () => {
      const dream = buildDream({ id: 1, remoteId: 1001 });
      mockUpdateDream.mockResolvedValue({ ...dream, title: 'Recovered' });

      const { result } = renderHook(() => useOfflineSyncQueue(defaultOptions));

      act(() => {
        result.current.setPendingMutations([
          {
            ...legacyMutation({ id: 'mut-sending', type: 'update', dream, createdAt: Date.now() }),
            status: 'sending',
          },
        ]);
      });

      await act(async () => {
        await result.current.syncPendingMutations();
      });

      expect(mockUpdateDream).toHaveBeenCalledWith(expect.objectContaining({ remoteId: 1001 }));
    });

    it('syncs delete mutations to Supabase', async () => {
      mockDeleteDream.mockResolvedValue(undefined);

      const { result } = renderHook(() => useOfflineSyncQueue(defaultOptions));

      act(() => {
        result.current.setPendingMutations([
          legacyMutation({ id: 'mut-1', type: 'delete', dreamId: 1, remoteId: 1001, createdAt: Date.now() }),
        ]);
      });

      await act(async () => {
        await result.current.syncPendingMutations();
      });

      expect(mockDeleteDream).toHaveBeenCalledWith(1001);
    });
  });

  describe('when the token of the account cannot be renewed yet', () => {
    it('keeps every change as it is, then sends them all once the token is there', async () => {
      const dream = buildDream({ id: 1 });
      const mutations = [
        { ...legacyMutation({ id: 'mut-1', type: 'create', dream, createdAt: 1 }), status: 'failed' as const, retryCount: 2 },
        legacyMutation({ id: 'mut-2', type: 'create', dream: buildDream({ id: 2 }), createdAt: 2 }),
      ];
      mockCreateDream.mockImplementation(async (sent: DreamAnalysis) => ({ ...sent, remoteId: 1001 }));
      mockGetAccessToken.mockRejectedValue(new Error('Network request failed'));
      const { result, rerender } = renderHook(() => useOfflineSyncQueue(defaultOptions));
      act(() => result.current.setPendingMutations(mutations));

      for (let attempt = 0; attempt < 10; attempt += 1) {
        await act(async () => { await result.current.syncPendingMutations({ refreshNetworkState: true }); });
      }
      expect(mockCreateDream).not.toHaveBeenCalled();
      expect(mockSavePendingMutations).not.toHaveBeenCalled();
      expect(result.current.pendingMutationsRef.current).toEqual([
        expect.objectContaining({ id: 'mut-1', status: 'failed', retryCount: 2 }),
        expect.objectContaining({ id: 'mut-2', status: 'pending', retryCount: 0 }),
      ]);

      // The renewed token publishes the account again: that alone starts the replay.
      mockGetAccessToken.mockResolvedValue('token');
      mockUser.current = { id: 'user-123' };
      rerender();
      await waitFor(() => expect(result.current.pendingMutationsRef.current).toEqual([]));
      expect(mockCreateDream).toHaveBeenCalledTimes(2);
    });
  });

  describe('error handling', () => {
    it('stops syncing on error and keeps remaining mutations', async () => {
      const first = buildDream({ id: 1 });
      const second = buildDream({ id: 2 });
      mockCreateDream.mockRejectedValueOnce(new Error('Network error'));
      mockCreateDream.mockResolvedValue({ ...second, remoteId: 1002 });

      const { result } = renderHook(() => useOfflineSyncQueue(defaultOptions));

      act(() => {
        result.current.setPendingMutations([
          legacyMutation({ id: 'mut-1', type: 'create', dream: first, createdAt: 1 }),
          legacyMutation({ id: 'mut-2', type: 'create', dream: second, createdAt: 2 }),
        ]);
      });

      await act(async () => {
        await result.current.syncPendingMutations();
      });

      expect(mockCreateDream).toHaveBeenCalledTimes(1);
      expect(mockCreateDream).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }), 'user-123');
      expect(result.current.pendingMutationsRef.current).toEqual([
        expect.objectContaining({ id: 'mut-1', status: 'failed', retryCount: 1, lastError: 'Network error' }),
        expect.objectContaining({ id: 'mut-2' }),
      ]);
    });
  });
});
