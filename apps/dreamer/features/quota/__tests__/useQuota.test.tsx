/**
 * @jest-environment jsdom
 */
import { act, renderHook, waitFor as testingWaitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import type { QuotaStatus } from '@/apps/dreamer/core/types';
import { AppState, type AppStateStatus } from 'react-native';

const waitFor = <T,>(callback: () => T | Promise<T>) =>
  testingWaitFor(callback, { interval: 1 });

// Hoist mock functions
const {
  mockGetQuotaStatus,
  mockInvalidate,
  mockInvalidateAll,
  mockCanAnalyzeDream,
  mockCanExploreDream,
  mockCanSendChatMessage,
  mockGetUsedAnalysisCount,
  mockGetUsedExplorationCount,
  mockGetUsedMessagesCount,
  mockSubscribe,
  mockEnvState,
} = ((factory: any) => factory())(() => ({
  mockGetQuotaStatus: jest.fn(),
  mockInvalidate: jest.fn(),
  mockInvalidateAll: jest.fn(),
  mockCanAnalyzeDream: jest.fn(),
  mockCanExploreDream: jest.fn(),
  mockCanSendChatMessage: jest.fn(),
  mockGetUsedAnalysisCount: jest.fn(),
  mockGetUsedExplorationCount: jest.fn(),
  mockGetUsedMessagesCount: jest.fn(),
  mockSubscribe: jest.fn(),
  mockEnvState: { mockModeEnabled: false },
}));

let mockUser: any = null;
let mockSessionReady: boolean | undefined;
let mockSubscriptionStatus: any = null;
let mockSubscriptionLoading = false;
let mockGuestBootstrapState: any = { status: 'ready', updatedAt: 0 };
let mockGuestBootstrapListener: (() => void) | undefined;

jest.mock('@/shared/auth/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    sessionReady: mockSessionReady,
  }),
}));

jest.mock('@/shared/subscription/useSubscription', () => {
  return {
    useSubscription: () => {
      // Return values dynamically so they can be changed in tests
      return {
        status: mockSubscriptionStatus,
        loading: mockSubscriptionLoading,
      };
    },
  };
});

jest.mock('../service', () => ({
  quotaService: {
    getQuotaStatus: mockGetQuotaStatus,
    invalidate: mockInvalidate,
    invalidateAll: mockInvalidateAll,
    canAnalyzeDream: mockCanAnalyzeDream,
    canExploreDream: mockCanExploreDream,
    canSendChatMessage: mockCanSendChatMessage,
    getUsedAnalysisCount: mockGetUsedAnalysisCount,
    getUsedExplorationCount: mockGetUsedExplorationCount,
    getUsedMessagesCount: mockGetUsedMessagesCount,
    subscribe: mockSubscribe,
  },
}));

jest.mock('@/shared/platform/env', () => ({
  isMockModeEnabled: () => mockEnvState.mockModeEnabled,
}));

jest.mock('@/shared/auth/guestSession', () => ({
  getGuestBootstrapState: () => mockGuestBootstrapState,
  subscribeGuestBootstrapState: (listener: () => void) => {
    mockGuestBootstrapListener = listener;
    return () => {
      mockGuestBootstrapListener = undefined;
    };
  },
}));

// Import after mocks
const { useQuota } = require('../useQuota');

const settleQuotaStatus = async (result: { current: { loading: boolean } }) => {
  await act(async () => {
    await Promise.allSettled(
      mockGetQuotaStatus.mock.results.map(({ value }: { value: unknown }) => value)
    );
  });
  expect(result.current.loading).toBe(false);
};

const buildQuotaStatus = (overrides: Partial<QuotaStatus> = {}): QuotaStatus => ({
  tier: 'guest',
  canAnalyze: true,
  canExplore: true,
  usage: {
    analysis: { used: 0, limit: 3, remaining: 3 },
    exploration: { used: 0, limit: 1, remaining: 1 },
    messages: { used: 0, limit: 20, remaining: 20 },
  },
  reasons: [],
  ...overrides,
});

describe('useQuota', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUser = null;
    mockSessionReady = undefined;
    mockSubscriptionStatus = { tier: 'free' };
    mockSubscriptionLoading = false;
    mockGuestBootstrapState = { status: 'ready', updatedAt: 0 };
    mockGuestBootstrapListener = undefined;
    mockEnvState.mockModeEnabled = false;
    mockGetQuotaStatus.mockResolvedValue(buildQuotaStatus());
    mockCanAnalyzeDream.mockResolvedValue(true);
    mockCanExploreDream.mockResolvedValue(true);
    mockCanSendChatMessage.mockResolvedValue(true);
    mockGetUsedAnalysisCount.mockResolvedValue(0);
    mockGetUsedExplorationCount.mockResolvedValue(0);
    mockGetUsedMessagesCount.mockResolvedValue(0);
    mockSubscribe.mockImplementation(() => () => {});
  });

  describe('initialization and loading', () => {
    it('fetches quota status once on mount and once per guest bootstrap change', async () => {
      let renderCount = 0;
      const { result } = renderHook(() => {
        renderCount += 1;
        return useQuota();
      });

      expect(result.current.loading).toBe(true);

      await settleQuotaStatus(result);

      expect(mockGetQuotaStatus).toHaveBeenCalledTimes(1);
      expect(mockGetQuotaStatus).toHaveBeenCalledWith(null, 'guest', undefined);
      expect(result.current.quotaStatus).toBeDefined();

      mockGuestBootstrapState = {
        status: 'degraded',
        reasonCode: 'guest_session_unavailable',
        updatedAt: Date.now(),
      };
      await act(async () => {
        mockGuestBootstrapListener?.();
      });
      await settleQuotaStatus(result);

      expect(mockGetQuotaStatus).toHaveBeenCalledTimes(2);
      expect(result.current.guestBootstrapStatus).toBe('degraded');

      const degradedRenderCount = renderCount;
      mockGuestBootstrapState = {
        status: 'degraded',
        reasonCode: 'platform_unsupported',
        updatedAt: Date.now(),
      };
      await act(async () => {
        mockGuestBootstrapListener?.();
      });

      expect(renderCount).toBe(degradedRenderCount);
      expect(mockGetQuotaStatus).toHaveBeenCalledTimes(2);
    });

    it('provides guest tier by default when not authenticated', async () => {
      // When not authenticated, user is null and tier defaults to 'guest'
      mockGetQuotaStatus.mockResolvedValue(buildQuotaStatus({ tier: 'guest' }));

      const { result } = renderHook(() => useQuota());

      await settleQuotaStatus(result);

      // Guest users are marked as guest tier (no subscription), but quotaStatus shows guest limits
      expect(result.current.tier).toBe('guest');
      expect(result.current.quotaStatus?.tier).toBe('guest');
    });

    it('provides free tier when authenticated', async () => {
      mockUser = { id: 'user-1' };
      mockGetQuotaStatus.mockResolvedValue(buildQuotaStatus({ tier: 'free' }));

      const { result } = renderHook(() => useQuota());

      await settleQuotaStatus(result);

      expect(result.current.tier).toBe('free');
      expect(mockGetQuotaStatus).toHaveBeenCalledWith(mockUser, 'free', undefined);
    });

    it('handles errors gracefully', async () => {
      const testError = new Error('Quota service error');
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
      mockGetQuotaStatus.mockRejectedValue(testError);

      try {
        const { result } = renderHook(() => useQuota());

        await settleQuotaStatus(result);

        expect(result.current.error).toBe(testError);
        expect(result.current.quotaStatus).toBeNull();
        expect(consoleError).toHaveBeenCalledWith('Error fetching quota status:', testError);
      } finally {
        consoleError.mockRestore();
      }
    });

    it('treats Supabase plus users as paid while RevenueCat loads', async () => {
      mockUser = { id: 'user-1', app_metadata: { tier: 'plus' } };
      mockSubscriptionStatus = null;
      mockSubscriptionLoading = true;

      const { result } = renderHook(() => useQuota());

      await settleQuotaStatus(result);

      expect(result.current.tier).toBe('plus');
      expect(mockGetQuotaStatus).not.toHaveBeenCalled();
      await expect(result.current.canAnalyze()).resolves.toBe(true);
      expect(mockCanAnalyzeDream).not.toHaveBeenCalled();
    });

    it('waits for RevenueCat when Supabase tier is free', async () => {
      mockUser = { id: 'user-1', app_metadata: { tier: 'free' } };
      mockSubscriptionStatus = null;
      mockSubscriptionLoading = true;

      const { result } = renderHook(() => useQuota());

      expect(result.current.loading).toBe(true);
      expect(result.current.tier).toBe('free');
      expect(mockGetQuotaStatus).not.toHaveBeenCalled();
    });
  });

  describe('quota status with target dream', () => {
    it('fetches quota status with dreamId target', async () => {
      const { result } = renderHook(() => useQuota({ dreamId: 123 }));

      await settleQuotaStatus(result);

      expect(mockGetQuotaStatus).toHaveBeenCalledWith(
        null,
        'guest',
        expect.objectContaining({ dreamId: 123 })
      );
    });

    it('fetches quota status with dream object target', async () => {
      const dream = { id: 456, transcript: 'Test dream' } as any;
      const { result } = renderHook(() => useQuota({ dream }));

      await settleQuotaStatus(result);

      expect(mockGetQuotaStatus).toHaveBeenCalledWith(
        null,
        'guest',
        expect.objectContaining({ dreamId: 456 })
      );
    });

    it('normalizes target when both dreamId and dream provided', async () => {
      const dream = { id: 789, transcript: 'Test dream' } as any;
      const { result } = renderHook(() => useQuota({ dreamId: 123, dream }));

      await settleQuotaStatus(result);

      // Should use dream.id when both provided
      expect(mockGetQuotaStatus).toHaveBeenCalledWith(
        null,
        'guest',
        expect.objectContaining({ dreamId: 789 })
      );
    });
  });

  describe('convenience flags', () => {
    it('defaults canAnalyzeNow/canExploreNow to true while loading, then reflects fetched status', async () => {
      mockGetQuotaStatus.mockResolvedValue(buildQuotaStatus({ canAnalyze: false, canExplore: false }));

      const { result } = renderHook(() => useQuota());

      // Optimistic until the status resolves to avoid false gating
      expect(result.current.canAnalyzeNow).toBe(true);
      expect(result.current.canExploreNow).toBe(true);

      await settleQuotaStatus(result);

      expect(result.current.canAnalyzeNow).toBe(false);
      expect(result.current.canExploreNow).toBe(false);
    });

    it('fails closed for guest AI when guest bootstrap is degraded', async () => {
      mockGuestBootstrapState = {
        status: 'degraded',
        reasonCode: 'guest_session_unavailable',
        updatedAt: Date.now(),
      };

      const { result } = renderHook(() => useQuota());

      expect(result.current.canAnalyzeNow).toBe(false);
      expect(result.current.canExploreNow).toBe(false);

      await settleQuotaStatus(result);
      expect(result.current.guestBootstrapStatus).toBe('degraded');
    });

    it('keeps guest AI available in mock mode when web guest bootstrap is unsupported', async () => {
      mockEnvState.mockModeEnabled = true;
      mockGuestBootstrapState = {
        status: 'degraded',
        reasonCode: 'guest_platform_unsupported',
        updatedAt: Date.now(),
      };

      const { result } = renderHook(() => useQuota());

      await settleQuotaStatus(result);

      expect(result.current.canAnalyzeNow).toBe(true);
      expect(result.current.canExploreNow).toBe(true);
    });

    it('provides canAnalyzeNow flag from quota status', async () => {
      mockGetQuotaStatus.mockResolvedValue(buildQuotaStatus({ canAnalyze: true }));

      const { result } = renderHook(() => useQuota());

      await settleQuotaStatus(result);

      expect(result.current.canAnalyzeNow).toBe(true);
    });

    it('provides usage data from quota status', async () => {
      const usage = {
        analysis: { used: 2, limit: 3, remaining: 1 },
        exploration: { used: 1, limit: 1, remaining: 0 },
        messages: { used: 0, limit: 20, remaining: 20 },
      };
      mockGetQuotaStatus.mockResolvedValue(buildQuotaStatus({ usage }));

      const { result } = renderHook(() => useQuota());

      await settleQuotaStatus(result);

      expect(result.current.usage).toEqual(usage);
    });

    it('provides reasons array from quota status', async () => {
      const reasons = ['Guest limit reached', 'Sign in to continue'];
      mockGetQuotaStatus.mockResolvedValue(buildQuotaStatus({ reasons }));

      const { result } = renderHook(() => useQuota());

      await settleQuotaStatus(result);

      expect(result.current.reasons).toEqual(reasons);
    });
  });

  describe('refetch and invalidation', () => {
    it('refetches quota status on demand', async () => {
      const { result } = renderHook(() => useQuota());

      await settleQuotaStatus(result);

      const initialCallCount = mockGetQuotaStatus.mock.calls.length;

      await act(async () => {
        await result.current.refetch();
      });

      expect(mockGetQuotaStatus).toHaveBeenCalledTimes(initialCallCount + 1);
    });

    it('settles a refetch held from before the user refreshed', async () => {
      // The subscription QA lab refreshes the user, then calls the refetch it captured
      // before that refresh: the quota must still load for the refreshed user.
      mockUser = { id: 'free-user', version: 1 };
      const { result, rerender } = renderHook(() => useQuota());
      await settleQuotaStatus(result);
      const heldRefetch = result.current.refetch;

      mockUser = { id: 'free-user', version: 2 };
      rerender();
      await act(async () => {
        await heldRefetch();
      });
      await settleQuotaStatus(result);

      expect(result.current.quotaStatus).not.toBeNull();
      expect(mockGetQuotaStatus).toHaveBeenLastCalledWith(mockUser, 'free', undefined);
    });

    it('keeps the answer on screen while a refreshed user or dream object asks again', async () => {
      mockUser = { id: 'free-user' };
      mockGetQuotaStatus.mockResolvedValue(buildQuotaStatus({ tier: 'free', canAnalyze: false }));
      const { result, rerender } = renderHook(
        ({ dream }: { dream: any }) => useQuota({ dream }),
        { initialProps: { dream: { id: 7 } as any } }
      );
      await settleQuotaStatus(result);
      const known = result.current.quotaStatus;

      let answer: (status: QuotaStatus) => void = () => {};
      mockGetQuotaStatus.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
      mockUser = { id: 'free-user' };
      rerender({ dream: { id: 7, remoteId: 70 } });

      expect(result.current.quotaStatus).toBe(known);
      expect(result.current.loading).toBe(false);
      expect(result.current.canAnalyzeNow).toBe(false);
      expect(mockGetQuotaStatus).toHaveBeenLastCalledWith(
        mockUser, 'free', { dreamId: 7, dream: { id: 7, remoteId: 70 } }
      );

      await act(async () => { answer(buildQuotaStatus({ tier: 'free', canAnalyze: true })); });
      expect(result.current.canAnalyzeNow).toBe(true);
    });

    it('does not show the answer of another account or another dream', async () => {
      mockUser = { id: 'free-user' };
      const { result, rerender } = renderHook(
        ({ dreamId }: { dreamId: number }) => useQuota({ dreamId }),
        { initialProps: { dreamId: 7 } }
      );
      await settleQuotaStatus(result);

      mockGetQuotaStatus.mockImplementation(() => new Promise(() => {}));
      rerender({ dreamId: 8 });
      expect(result.current.quotaStatus).toBeNull();
      expect(result.current.loading).toBe(true);

      rerender({ dreamId: 7 });
      mockUser = { id: 'other-user' };
      rerender({ dreamId: 7 });
      expect(result.current.quotaStatus).toBeNull();
      expect(result.current.loading).toBe(true);
    });

    it('empties the cache before asking for a new account, not after', async () => {
      const { result, rerender } = renderHook(() => useQuota());
      await settleQuotaStatus(result);
      mockInvalidateAll.mockClear();
      mockGetQuotaStatus.mockClear();

      mockUser = { id: 'asks-after-clearing' };
      rerender();
      await settleQuotaStatus(result);

      expect(mockInvalidateAll).toHaveBeenCalledTimes(1);
      expect(mockInvalidateAll.mock.invocationCallOrder[0])
        .toBeLessThan(mockGetQuotaStatus.mock.invocationCallOrder[0]);
    });

    it('asks again when the session of a known user arrives', async () => {
      mockUser = { id: 'restoring-user' };
      mockSessionReady = false;
      mockGetQuotaStatus.mockRejectedValue(new Error('Not authenticated'));
      const errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
      const { result, rerender } = renderHook(() => useQuota());
      await settleQuotaStatus(result);
      expect(result.current.error).not.toBeNull();
      errorLog.mockRestore();

      mockInvalidateAll.mockClear();
      mockGetQuotaStatus.mockResolvedValue(buildQuotaStatus({ tier: 'free' }));
      mockSessionReady = true;
      rerender();
      await settleQuotaStatus(result);

      expect(mockInvalidateAll).toHaveBeenCalledTimes(1);
      expect(result.current.error).toBeNull();
      expect(result.current.quotaStatus?.tier).toBe('free');
    });

    it('invalidates cache and refetches', async () => {
      const { result } = renderHook(() => useQuota());

      await settleQuotaStatus(result);

      const initialCallCount = mockGetQuotaStatus.mock.calls.length;
      await act(async () => {
        result.current.invalidate();
      });

      expect(mockInvalidate).toHaveBeenCalledWith(null);
      await waitFor(() => {
        expect(mockGetQuotaStatus).toHaveBeenCalledTimes(initialCallCount + 1);
      });
    });

    it('invalidates all caches when user changes', async () => {
      const { result, rerender } = renderHook(() => useQuota());

      await settleQuotaStatus(result);
      expect(mockGetQuotaStatus.mock.calls.length).toBeGreaterThan(0);

      // Change user
      mockUser = { id: 'user-1' };
      rerender();
      await settleQuotaStatus(result);

      expect(mockInvalidateAll).toHaveBeenCalled();
    });

    it('refetches when quota service notifies subscribers', async () => {
      let listener: (() => void) | undefined;
      mockSubscribe.mockImplementation((cb: () => void) => {
        listener = cb;
        return () => {
          listener = undefined;
        };
      });

      const { result } = renderHook(() => useQuota());

      await settleQuotaStatus(result);

      const initialCallCount = mockGetQuotaStatus.mock.calls.length;

      mockGetQuotaStatus.mockResolvedValue(buildQuotaStatus({ tier: 'free' }));
      await act(async () => {
        listener?.();
      });

      await waitFor(() => {
        expect(mockGetQuotaStatus).toHaveBeenCalledTimes(initialCallCount + 1);
      });
    });
  });

  describe('capability checks', () => {
    it('checks if user can analyze', async () => {
      mockCanAnalyzeDream.mockResolvedValue(true);

      const { result } = renderHook(() => useQuota());

      await settleQuotaStatus(result);

      const canAnalyze = await result.current.canAnalyze();

      expect(canAnalyze).toBe(true);
      expect(mockCanAnalyzeDream).toHaveBeenCalledWith(null, 'guest');
    });

    it('checks if user can explore with target', async () => {
      mockCanExploreDream.mockResolvedValue(false);

      const { result } = renderHook(() => useQuota({ dreamId: 123 }));

      await settleQuotaStatus(result);

      const canExplore = await result.current.canExplore();

      expect(canExplore).toBe(false);
      expect(mockCanExploreDream).toHaveBeenCalledWith(
        expect.objectContaining({ dreamId: 123 }),
        null,
        'guest'
      );
    });

    it('checks if user can explore with override target', async () => {
      mockCanExploreDream.mockResolvedValue(true);

      const { result } = renderHook(() => useQuota({ dreamId: 123 }));

      await settleQuotaStatus(result);

      // Override with different dreamId
      const canExplore = await result.current.canExplore({ dreamId: 456 });

      expect(canExplore).toBe(true);
      expect(mockCanExploreDream).toHaveBeenCalledWith(
        expect.objectContaining({ dreamId: 456 }),
        null,
        'guest'
      );
    });

    it('checks if user can chat', async () => {
      mockCanSendChatMessage.mockResolvedValue(true);

      const { result } = renderHook(() => useQuota({ dreamId: 123 }));

      await settleQuotaStatus(result);

      const canChat = await result.current.canChat();

      expect(canChat).toBe(true);
      expect(mockCanSendChatMessage).toHaveBeenCalledWith(
        expect.objectContaining({ dreamId: 123 }),
        null,
        'guest'
      );
    });
  });

  describe('usage counts', () => {
    it('retrieves usage counts', async () => {
      mockGetUsedAnalysisCount.mockResolvedValue(2);
      mockGetUsedExplorationCount.mockResolvedValue(1);
      mockGetUsedMessagesCount.mockResolvedValue(5);

      const { result } = renderHook(() => useQuota({ dreamId: 123 }));

      await settleQuotaStatus(result);

      const counts = await result.current.getUsageCounts();

      expect(counts).toEqual({
        analysis: 2,
        exploration: 1,
        messages: 5,
        image: 0,
      });
      expect(mockGetUsedAnalysisCount).toHaveBeenCalledWith(null);
      expect(mockGetUsedExplorationCount).toHaveBeenCalledWith(null);
      expect(mockGetUsedMessagesCount).toHaveBeenCalledWith(
        expect.objectContaining({ dreamId: 123 }),
        null
      );
    });

    it('returns 0 message count when no target provided', async () => {
      mockGetUsedAnalysisCount.mockResolvedValue(2);
      mockGetUsedExplorationCount.mockResolvedValue(1);

      const { result } = renderHook(() => useQuota());

      await settleQuotaStatus(result);

      const counts = await result.current.getUsageCounts();

      expect(counts).toEqual({
        analysis: 2,
        exploration: 1,
        messages: 0,
        image: 0,
      });
      expect(mockGetUsedMessagesCount).not.toHaveBeenCalled();
    });
  });

  describe('user authentication changes', () => {
    it('refetches quota when user signs in', async () => {
      const { result, rerender } = renderHook(() => useQuota());

      await settleQuotaStatus(result);
      const initialCallCount = mockGetQuotaStatus.mock.calls.length;
      expect(initialCallCount).toBeGreaterThan(0);

      // User signs in
      mockUser = { id: 'user-1' };
      mockGetQuotaStatus.mockResolvedValue(buildQuotaStatus({ tier: 'free' }));
      rerender();

      await settleQuotaStatus(result);
      expect(mockGetQuotaStatus).toHaveBeenCalledTimes(initialCallCount + 1);

      expect(mockGetQuotaStatus).toHaveBeenLastCalledWith(mockUser, 'free', undefined);
    });

    it('refetches quota when user signs out', async () => {
      mockUser = { id: 'user-1' };
      const { result, rerender } = renderHook(() => useQuota());

      const initialCallCount = mockGetQuotaStatus.mock.calls.length;
      await settleQuotaStatus(result);

      // User signs out
      mockUser = null;
      mockGetQuotaStatus.mockResolvedValue(buildQuotaStatus({ tier: 'guest' }));
      rerender();

      await settleQuotaStatus(result);
      expect(mockGetQuotaStatus).toHaveBeenCalledTimes(initialCallCount + 1);

      expect(mockGetQuotaStatus).toHaveBeenLastCalledWith(null, 'guest', undefined);
    });
  });

  describe('illustration quota', () => {
    it('allows guest illustrations when analysis is exhausted but image remaining', async () => {
      mockGetQuotaStatus.mockResolvedValue(buildQuotaStatus({
        canAnalyze: false,
        canGenerateImage: true,
        usage: {
          analysis: { used: 2, limit: 2, remaining: 0 },
          exploration: { used: 0, limit: null, remaining: null },
          messages: { used: 0, limit: 10, remaining: 10 },
          image: { used: 1, limit: 2, remaining: 1 },
        },
      }));

      const { result } = renderHook(() => useQuota());
      await settleQuotaStatus(result);

      expect(result.current.canAnalyzeNow).toBe(false);
      expect(result.current.canGenerateImageNow).toBe(true);
    });

    it('denies guest illustrations when the image pool is exhausted even if analysis remains', async () => {
      mockGetQuotaStatus.mockResolvedValue(buildQuotaStatus({
        canAnalyze: true,
        canGenerateImage: false,
        usage: {
          analysis: { used: 1, limit: 2, remaining: 1 },
          exploration: { used: 0, limit: null, remaining: null },
          messages: { used: 0, limit: 10, remaining: 10 },
          image: { used: 2, limit: 2, remaining: 0 },
        },
      }));

      const { result } = renderHook(() => useQuota());
      await settleQuotaStatus(result);

      expect(result.current.canAnalyzeNow).toBe(true);
      expect(result.current.canGenerateImageNow).toBe(false);
    });

    it('does not grant authenticated free a generic monthly illustration credit', async () => {
      mockUser = { id: 'user-1' };
      mockGetQuotaStatus.mockResolvedValue(buildQuotaStatus({
        tier: 'free',
        canAnalyze: true,
        usage: {
          analysis: { used: 1, limit: 3, remaining: 2 },
          exploration: { used: 0, limit: null, remaining: null },
          messages: { used: 0, limit: 10, remaining: 10 },
        },
      }));

      const { result } = renderHook(() => useQuota());
      await settleQuotaStatus(result);

      expect(result.current.canGenerateImageNow).toBe(false);
      await expect(result.current.canGenerateImage()).resolves.toBe(false);
    });

    it('treats plus illustrations as unlimited without fetching quota', async () => {
      mockUser = { id: 'user-1', app_metadata: { tier: 'plus' } };
      mockSubscriptionStatus = { tier: 'plus' };

      const { result } = renderHook(() => useQuota());
      await settleQuotaStatus(result);

      expect(mockGetQuotaStatus).not.toHaveBeenCalled();
      expect(result.current.canGenerateImageNow).toBe(true);
      expect(result.current.usage?.image?.limit).toBeNull();
      await expect(result.current.canGenerateImage()).resolves.toBe(true);
    });

    it('defaults missing older guest image fields without coupling to analysis', async () => {
      mockGetQuotaStatus.mockResolvedValue(buildQuotaStatus({
        canAnalyze: false,
        usage: {
          analysis: { used: 2, limit: 2, remaining: 0 },
          exploration: { used: 0, limit: null, remaining: null },
          messages: { used: 0, limit: 10, remaining: 10 },
        },
      }));

      const { result } = renderHook(() => useQuota());
      await settleQuotaStatus(result);

      expect(result.current.canAnalyzeNow).toBe(false);
      expect(result.current.canGenerateImageNow).toBe(true);
    });
  });
});

// Real Store journeys cannot freeze RevenueCat/cache failures and advance 24 hours.
// These controls assert quota outcomes without accounts, payments or network access.
describe('non-renewing quota expiry', () => {
  const hour = 60 * 60 * 1000;
  const start = Date.parse('2026-10-19T00:00:00Z');
  let resume: ((state: AppStateStatus) => void) | undefined;
  let appStateSpy: ReturnType<typeof jest.spyOn>;
  beforeEach(() => {
    jest.useFakeTimers(); jest.setSystemTime(start);
    mockUser = { id: 'quota-expiry', app_metadata: { tier: 'plus' } };
    mockSubscriptionLoading = false;
    mockSubscriptionStatus = { tier: 'plus', isActive: true, expiryDate: new Date(start + 60000).toISOString(), willRenew: false };
    mockGetQuotaStatus.mockResolvedValue(buildQuotaStatus({ tier: 'free', canAnalyze: false, canExplore: false }));
    mockCanAnalyzeDream.mockResolvedValue(false);
    mockGetQuotaStatus.mockClear();
    appStateSpy = jest.spyOn(AppState, 'addEventListener').mockImplementation((_event: 'change', listener: (state: AppStateStatus) => void) => {
      resume = listener; return { remove: () => { resume = undefined; } };
    });
  });
  afterEach(() => { appStateSpy.mockRestore(); jest.useRealTimers(); });

  it('leaves the strict24h allowance without a changed RevenueCat object or available refresh', async () => {
    const { result, unmount } = renderHook(() => useQuota());
    expect(result.current.tier).toBe('plus');
    await act(async () => { jest.advanceTimersByTime(60000 + 24 * hour); });
    expect(result.current.tier).toBe('plus');
    await act(async () => { jest.advanceTimersByTime(1); });
    expect(result.current.tier).toBe('free');
    expect(result.current.canAnalyzeNow).toBe(false);
    expect(result.current.canGenerateImageNow).toBe(false);
    await expect(result.current.canAnalyze()).resolves.toBe(false);
    expect(mockGetQuotaStatus).toHaveBeenLastCalledWith(mockUser, 'free', undefined);
    unmount();
  });

  it('rechecks the same expiry when resuming after timers were suspended', async () => {
    const { result, unmount } = renderHook(() => useQuota());
    jest.setSystemTime(start + 25 * hour);
    await act(async () => { resume?.('active'); });
    expect(result.current.tier).toBe('free');
    expect(result.current.canGenerateImageNow).toBe(false);
    unmount();
  });

  it.each([true, undefined])('retains paid access when willRenew=%s rather than explicitly false', async (willRenew: boolean | undefined) => {
    mockSubscriptionStatus = { ...mockSubscriptionStatus, expiryDate: new Date(start - 25 * hour).toISOString(), willRenew };
    mockSubscriptionLoading = true;
    const { result, unmount } = renderHook(() => useQuota());
    await act(async () => { jest.advanceTimersByTime(25 * hour); });
    expect(result.current.tier).toBe('plus');
    expect(result.current.loading).toBe(false);
    expect(result.current.canGenerateImageNow).toBe(true);
    expect(mockGetQuotaStatus).not.toHaveBeenCalled();
    unmount();
  });

  it('replaces the old deadline after renewal and stops work after unmount', async () => {
    const { result, rerender, unmount } = renderHook(() => useQuota());
    mockSubscriptionStatus = { ...mockSubscriptionStatus, expiryDate: new Date(start + 7 * 24 * hour).toISOString() };
    rerender();
    await act(async () => { jest.advanceTimersByTime(25 * hour); });
    expect(result.current.tier).toBe('plus');
    unmount();
    await act(async () => { jest.advanceTimersByTime(8 * 24 * hour); });
    expect(mockGetQuotaStatus).not.toHaveBeenCalled();
  });

  it('does not let an earlier free request overwrite paid quotas after a tier change', async () => {
    let resolveOld!: (value: QuotaStatus) => void;
    mockSubscriptionStatus = { tier: 'free', isActive: false };
    mockUser = { id: 'free-before-purchase' };
    mockGetQuotaStatus.mockReturnValueOnce(new Promise<QuotaStatus>(resolve => { resolveOld = resolve; }));
    const { result, rerender, unmount } = renderHook(() => useQuota());
    mockSubscriptionStatus = { tier: 'plus', isActive: true };
    rerender();
    await act(async () => { resolveOld(buildQuotaStatus({ tier: 'free', canAnalyze: false, canExplore: false })); });
    expect(result.current.quotaStatus?.tier).toBe('plus');
    expect(result.current.canAnalyzeNow).toBe(true);
    expect(result.current.canExploreNow).toBe(true);
    unmount();
  });
});
