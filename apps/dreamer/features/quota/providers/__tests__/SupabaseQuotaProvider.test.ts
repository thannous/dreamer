import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { supabase } from '@/shared/network/supabase';
import type { DreamAnalysis, DreamListReadResult } from '@/apps/dreamer/core/types';
import { SupabaseQuotaProvider } from '../SupabaseQuotaProvider';

type AnyFunction = (...args: any[]) => any;
const typedJestFn = <T extends AnyFunction>() => jest.fn() as jest.MockedFunction<T>;
const loadedDreams = (value: unknown[]): DreamListReadResult => ({ status: 'loaded', value: value as DreamAnalysis[] });

// Use jest.hoisted for mocks that need to be accessed
const { mockBuilder, mockGetCachedRemoteDreams } = ((factory: any) => factory())(() => {
  const mockBuilder = {
    select: jest.fn(),
    eq: jest.fn(),
    not: jest.fn(),
    gte: jest.fn(),
    lt: jest.fn(),
    single: jest.fn(),
    count: 0,
    error: null as Error | null,
    data: null as unknown,
  };
  // Make builder methods chainable
  mockBuilder.select.mockReturnValue(mockBuilder);
  mockBuilder.eq.mockReturnValue(mockBuilder);
  mockBuilder.not.mockReturnValue(mockBuilder);
  mockBuilder.gte.mockReturnValue(mockBuilder);
  mockBuilder.lt.mockReturnValue(mockBuilder);
  mockBuilder.single.mockReturnValue(mockBuilder);

  const mockGetCachedRemoteDreams = typedJestFn<() => Promise<DreamListReadResult>>();
  mockGetCachedRemoteDreams.mockResolvedValue(loadedDreams([]));

  return { mockBuilder, mockGetCachedRemoteDreams };
});

// Mock using relative paths from this test file
jest.mock('@/shared/network/supabase', () => ({
  supabase: {
    from: () => mockBuilder,
  },
}));

jest.mock('@/apps/dreamer/features/journal/storage', () => ({
  getCachedRemoteDreams: () => mockGetCachedRemoteDreams(),
}));

jest.mock('@/apps/dreamer/features/quota/reset', () => ({
  getMonthlyQuotaPeriod: () => ({
    periodStart: new Date('2024-01-01'),
    periodEnd: new Date('2024-02-01'),
  }),
}));

const freeUser = { id: 'free-user', app_metadata: { tier: 'free' } } as any;
const plusUser = { id: 'plus-user', app_metadata: { tier: 'plus' } } as any;
const guestUser = null;

describe('SupabaseQuotaProvider', () => {
  let provider: SupabaseQuotaProvider;

  beforeEach(() => {
    jest.clearAllMocks();
    // Reset mock states
    mockBuilder.count = 0;
    mockBuilder.error = null;
    mockBuilder.data = null;
    mockGetCachedRemoteDreams.mockResolvedValue(loadedDreams([]));
    // Reset supabase.from mock in case a previous test overwrote it
    (supabase as any).from = () => mockBuilder;
    // Re-setup chainable methods
    mockBuilder.select.mockReturnValue(mockBuilder);
    mockBuilder.eq.mockReturnValue(mockBuilder);
    mockBuilder.not.mockReturnValue(mockBuilder);
    mockBuilder.gte.mockReturnValue(mockBuilder);
    mockBuilder.lt.mockReturnValue(mockBuilder);
    mockBuilder.single.mockReturnValue(mockBuilder);
    delete (supabase as any).rpc;
    provider = new SupabaseQuotaProvider();
  });

  it('says the check failed, never that a limit is reached, while the token cannot be renewed', async () => {
    const client = supabase as any;
    const unreachable = { data: { session: null }, error: { name: 'AuthRetryableFetchError' } };
    client.auth = { getSession: jest.fn(async () => unreachable) };
    const from = jest.fn(() => mockBuilder);
    client.from = from;
    mockBuilder.error = new Error('Network request failed');
    const checks = () => [
      provider.getQuotaStatus(freeUser, 'free'),
      provider.canAnalyzeDream(freeUser, 'free'),
      provider.canExploreDream({ dreamId: 1 }, freeUser, 'free'),
    ];
    try {
      for (const check of checks()) await expect(check).rejects.toThrow('Network request failed');
      expect(from).not.toHaveBeenCalled();

      // Nothing was remembered from the failure: the next check has the real counts.
      client.auth.getSession.mockResolvedValue({ data: { session: { access_token: 'token' } }, error: null });
      mockBuilder.error = null;
      for (const check of checks().slice(1)) await expect(check).resolves.toBe(true);
    } finally {
      delete client.auth;
    }
  });

  describe('private method testing via public interface', () => {
    it('given user when getting used analysis count then queries Supabase correctly', async () => {
      const user = { id: 'test-user' } as any;
      const mockSupabase = jest.requireMock('@/shared/network/supabase') as any;
      const mockBuilder: any = {
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        count: 5,
        error: null,
      };
      mockSupabase.supabase.from = jest.fn().mockReturnValue(mockBuilder);
      const count = await provider.getUsedAnalysisCount(user);
      expect(count).toBe(5);
      expect(mockBuilder.select).toHaveBeenCalledWith('id', { count: 'exact', head: true });
      expect(mockBuilder.eq).toHaveBeenCalledWith('user_id', 'test-user');
      expect(mockBuilder.eq).toHaveBeenCalledWith('quota_type', 'analysis');
    });

    it('given user when getting used exploration count then queries Supabase correctly', async () => {
      const user = { id: 'test-user' } as any;
      const mockSupabase = jest.requireMock('@/shared/network/supabase') as any;
      const mockBuilder: any = {
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        count: 3,
        error: null,
      };
      mockSupabase.supabase.from = jest.fn().mockReturnValue(mockBuilder);
      const count = await provider.getUsedExplorationCount(user);
      expect(count).toBe(3);
      expect(mockBuilder.select).toHaveBeenCalledWith('id', { count: 'exact', head: true });
      expect(mockBuilder.eq).toHaveBeenCalledWith('user_id', 'test-user');
      expect(mockBuilder.eq).toHaveBeenCalledWith('quota_type', 'exploration');
    });

    it('given user when getting used messages count then queries Supabase correctly', async () => {
      const user = { id: 'test-user' } as any;
      const dream = {
        id: 123,
        chatHistory: Array.from({ length: 10 }, (_, i) => ({ id: `m${i}`, role: 'user' as const, text: 'x' })),
      };
      const mockStorage = jest.requireMock('@/apps/dreamer/features/journal/storage') as any;
      mockStorage.getCachedRemoteDreams = jest.fn().mockResolvedValue(loadedDreams([dream]));
      const count = await provider.getUsedMessagesCount({ dreamId: 123 }, user);
      expect(count).toBe(10);
    });

    it('given Supabase error when counting analyses then handles error gracefully', async () => {
      const user = { id: 'test-user' } as any;
      const mockSupabase = jest.requireMock('@/shared/network/supabase') as any;
      const mockBuilder = {
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        count: null,
        error: { message: 'Column does not exist' },
      };
      mockSupabase.supabase.from = jest.fn().mockReturnValue(mockBuilder);
      const count = await provider.getUsedAnalysisCount(user);
      // On error, return 0 as safe fallback (higher-level methods handle tier-specific fallback)
      expect(count).toBe(0);
    });

    it('given Supabase error when counting explorations then returns 0', async () => {
      const user = { id: 'test-user' } as any;
      const mockSupabase = jest.requireMock('@/shared/network/supabase') as any;
      const mockBuilder = {
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        not: jest.fn().mockReturnThis(),
        count: null,
        error: { message: 'Database error' },
      };
      mockSupabase.supabase.from = jest.fn().mockReturnValue(mockBuilder);
      const count = await provider.getUsedExplorationCount(user);
      // On error, return 0 as safe fallback (higher-level methods handle tier-specific fallback)
      expect(count).toBe(0);
    });
  });

  describe('monthly quota counting', () => {
    it('given user when getting monthly analysis count then queries with date range', async () => {
      const user = { id: 'test-user' } as any;
      const p = provider as any;
      const mockSupabase = jest.requireMock('@/shared/network/supabase') as any;
      const eventsBuilder: any = {
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        gte: jest.fn().mockReturnThis(),
        lt: jest.fn().mockReturnThis(),
        count: 2,
        error: null,
      };
      const dreamsBuilder: any = {
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        gte: jest.fn().mockReturnThis(),
        lt: jest.fn().mockReturnThis(),
        count: 1,
        error: null,
      };
      mockSupabase.supabase.from = jest.fn((table: string) => (table === 'quota_usage' ? eventsBuilder : dreamsBuilder));
      const count = await p.getMonthlyAnalysisCount(user);
      expect(count).toBe(2);
      expect(eventsBuilder.eq).toHaveBeenCalledWith('user_id', 'test-user');
      expect(eventsBuilder.eq).toHaveBeenCalledWith('quota_type', 'analysis');
      expect(eventsBuilder.gte).toHaveBeenCalledWith('occurred_at', '2024-01-01T00:00:00.000Z');
      expect(eventsBuilder.lt).toHaveBeenCalledWith('occurred_at', '2024-02-01T00:00:00.000Z');
      expect(dreamsBuilder.eq).toHaveBeenCalledWith('user_id', 'test-user');
      expect(dreamsBuilder.eq).toHaveBeenCalledWith('is_analyzed', true);
      expect(dreamsBuilder.gte).toHaveBeenCalledWith('analyzed_at', '2024-01-01T00:00:00.000Z');
      expect(dreamsBuilder.lt).toHaveBeenCalledWith('analyzed_at', '2024-02-01T00:00:00.000Z');
    });

    it('given user when getting monthly exploration count then queries with date range', async () => {
      const user = { id: 'test-user' } as any;
      const p = provider as any;
      const mockSupabase = jest.requireMock('@/shared/network/supabase') as any;
      const eventsBuilder: any = {
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        gte: jest.fn().mockReturnThis(),
        lt: jest.fn().mockReturnThis(),
        count: 1,
        error: null,
      };
      const dreamsBuilder: any = {
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        not: jest.fn().mockReturnThis(),
        gte: jest.fn().mockReturnThis(),
        lt: jest.fn().mockReturnThis(),
        count: 1,
        error: null,
      };
      mockSupabase.supabase.from = jest.fn((table: string) => (table === 'quota_usage' ? eventsBuilder : dreamsBuilder));
      const count = await p.getMonthlyExplorationCount(user);
      expect(count).toBe(1);
      expect(eventsBuilder.eq).toHaveBeenCalledWith('user_id', 'test-user');
      expect(eventsBuilder.eq).toHaveBeenCalledWith('quota_type', 'exploration');
      expect(eventsBuilder.gte).toHaveBeenCalledWith('occurred_at', '2024-01-01T00:00:00.000Z');
      expect(eventsBuilder.lt).toHaveBeenCalledWith('occurred_at', '2024-02-01T00:00:00.000Z');
      expect(dreamsBuilder.eq).toHaveBeenCalledWith('user_id', 'test-user');
      expect(dreamsBuilder.not).toHaveBeenCalledWith('exploration_started_at', 'is', null);
      expect(dreamsBuilder.gte).toHaveBeenCalledWith('exploration_started_at', '2024-01-01T00:00:00.000Z');
      expect(dreamsBuilder.lt).toHaveBeenCalledWith('exploration_started_at', '2024-02-01T00:00:00.000Z');
    });

    it('given Supabase error when counting monthly analyses then returns monthly limit', async () => {
      const user = { id: 'test-user' } as any;
      const p = provider as any;
      const mockSupabase = jest.requireMock('@/shared/network/supabase') as any;
      const mockBuilder: any = {
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        gte: jest.fn().mockReturnThis(),
        lt: jest.fn().mockReturnThis(),
        count: null,
        error: { message: 'Database error' },
      };
      mockSupabase.supabase.from = jest.fn().mockReturnValue(mockBuilder);
      const count = await p.getMonthlyAnalysisCount(user);
      expect(count).toBe(3);
    });

    it('given Supabase error when counting monthly explorations then returns monthly limit', async () => {
      const user = { id: 'test-user' } as any;
      const p = provider as any;
      const mockSupabase = jest.requireMock('@/shared/network/supabase') as any;
      const mockBuilder: any = {
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        gte: jest.fn().mockReturnThis(),
        lt: jest.fn().mockReturnThis(),
        count: null,
        error: { message: 'Database error' },
      };
      mockSupabase.supabase.from = jest.fn().mockReturnValue(mockBuilder);
      const count = await p.getMonthlyExplorationCount(user);
      expect(count).toBe(0);
    });
  });

  describe('cache key generation', () => {
    it('given user and prefix when generating monthly cache key then includes month and user ID', async () => {
      const user = { id: 'test-user' } as any;
      const p = provider as any;
      const mockDate = new Date('2024-01-15T12:00:00Z');
      jest.useFakeTimers();
      jest.setSystemTime(mockDate);
      const cacheKey = p.getMonthlyCacheKey('test_prefix', user);
      expect(cacheKey).toBe('test_prefix_test-user_2024-1');
      jest.useRealTimers();
    });
  });

  describe('dream resolution and validation', () => {
    it('given dream ID when resolving dream then retrieves from storage', async () => {
      const dreamId = 123;
      const mockDream = { id: 123, title: 'Test Dream' };
      const mockStorage = jest.requireMock('@/apps/dreamer/features/journal/storage') as any;
      mockStorage.getCachedRemoteDreams = jest.fn().mockResolvedValue(loadedDreams([mockDream]));
      const dream = await (provider as any).resolveDream({ dreamId }, freeUser);
      expect(dream).toEqual(mockDream);
      expect(mockStorage.getCachedRemoteDreams).toHaveBeenCalled();
    });

    it('given non-existent dream ID when resolving then returns undefined', async () => {
      const dreamId = 999;
      const mockStorage = jest.requireMock('@/apps/dreamer/features/journal/storage') as any;
      mockStorage.getCachedRemoteDreams = jest.fn().mockResolvedValue(loadedDreams([{ id: 123 }]));
      const dream = await (provider as any).resolveDream({ dreamId }, freeUser);
      expect(dream).toBeUndefined();
    });
  });

  describe('quota validation methods', () => {

    it('given plus user when checking analysis then always allows', async () => {
      const p = provider as any;
      p.getUsedAnalysisCount = jest.fn().mockResolvedValue(100);
      const canAnalyze = await provider.canAnalyzeDream(plusUser, 'plus');
      expect(canAnalyze).toBe(true);
    });

    it('given plus user when checking exploration then always allows', async () => {
      const p = provider as any;
      p.getUsedExplorationCount = jest.fn().mockResolvedValue(100);
      const canExplore = await provider.canExploreDream({ dreamId: 123 }, plusUser, 'plus');
      expect(canExplore).toBe(true);
    });
  });

  it('reuses usage until invalidation or expiry, keeping a separate count for each account', async () => {
    mockBuilder.count = 1;
    const other = { ...freeUser, id: 'other-user' };
    await expect(provider.getUsedAnalysisCount(freeUser)).resolves.toBe(1);
    mockBuilder.count = 2;
    await expect(provider.getUsedAnalysisCount(freeUser)).resolves.toBe(1);
    await expect(provider.getUsedAnalysisCount(other)).resolves.toBe(2);
    provider.invalidate();
    await expect(provider.getUsedAnalysisCount(freeUser)).resolves.toBe(2);

    jest.useFakeTimers();
    try {
      jest.setSystemTime(Date.now() + 31_000);
      mockBuilder.count = 3;
      await expect(provider.getUsedAnalysisCount(freeUser)).resolves.toBe(3);
    } finally {
      jest.useRealTimers();
    }
  });

  describe('dream resolution', () => {
    it('given dream target when resolving then returns dream directly', async () => {
      const dream = { id: 123, title: 'Test Dream' };
      const target = { dream };
      const p = provider as any;
      const result = await p.resolveDream(target, freeUser);
      expect(result).toBe(dream);
    });

    it('given no target when resolving then returns undefined', async () => {
      const p = provider as any;
      const result = await p.resolveDream(undefined);
      expect(result).toBeUndefined();
    });
  });

  describe('free tier monthly analysis quotas', () => {
    it('given custom DB quota limits when checking analysis then uses DB limit', async () => {
      const p = provider as any;
      // quota_limits for free: analysis limit = 1
      mockBuilder.data = [
        { quota_type: 'analysis', quota_limit: 1 },
        { quota_type: 'exploration', quota_limit: 2 },
        { quota_type: 'messages_per_dream', quota_limit: 20 },
      ];
      mockBuilder.error = null;

      p.getMonthlyAnalysisCount = jest.fn().mockResolvedValue(1);
      const result = await provider.canAnalyzeDream(freeUser);
      expect(result).toBe(false);
    });

    it('given analyses within limits when checking then allows analysis', async () => {
      const p = provider as any;
      p.getUsedAnalysisCount = jest.fn().mockResolvedValue(4);
      p.getMonthlyAnalysisCount = jest.fn().mockResolvedValue(0);
      const result = await provider.canAnalyzeDream(freeUser);
      expect(result).toBe(true);
    });

    it('given analyses at limit when checking then denies analysis', async () => {
      const p = provider as any;
      p.getUsedAnalysisCount = jest.fn().mockResolvedValue(10);
      p.getMonthlyAnalysisCount = jest.fn().mockResolvedValue(3);
      const result = await provider.canAnalyzeDream(freeUser);
      expect(result).toBe(false);
    });
  });

  describe('free tier monthly exploration quotas', () => {
    it('given explorations within limits when checking then allows exploration', async () => {
      const p = provider as any;
      p.resolveDream = jest.fn().mockResolvedValue(undefined);
      p.getUsedExplorationCount = jest.fn().mockResolvedValue(1);
      p.getMonthlyExplorationCount = jest.fn().mockResolvedValue(0);
      const result = await provider.canExploreDream({ dreamId: 1 }, freeUser);
      expect(result).toBe(true);
    });
  });

  describe('guest user restrictions', () => {
    it('given guest user when checking analysis then denies', async () => {
      // Guest user is null
      const result = await provider.canAnalyzeDream(guestUser);
      expect(result).toBe(false);
    });

    it('given guest user when checking exploration then denies', async () => {
      // Guest user is null
      const result = await provider.canExploreDream({ dreamId: 1 }, guestUser);
      expect(result).toBe(false);
    });

    it('given guest user when getting quota status then returns guest status', async () => {
      // Guest user is null
      const status = await provider.getQuotaStatus(guestUser, 'guest');
      expect(status.tier).toBe('guest');
      expect(status.canAnalyze).toBe(false);
      expect(status.canExplore).toBe(false);
    });
  });

  describe('chat message limits', () => {
    it('given messages within limit when checking then allows sending', async () => {
      const dream: DreamAnalysis = {
        id: 123,
        transcript: 'Test dream',
        title: 'Test dream',
        interpretation: '',
        shareableQuote: '',
        imageUrl: '',
        chatHistory: [
          { id: 'm1', role: 'user', text: 'hi' },
          { id: 'm2', role: 'model', text: 'ok' },
        ],
        dreamType: 'Symbolic Dream',
      };
      const p = provider as any;
      p.resolveDream = jest.fn().mockResolvedValue(dream);
      p.getUsedMessagesCount = jest.fn().mockResolvedValue(2);
      const result = await provider.canSendChatMessage({ dream }, freeUser);
      expect(result).toBe(true);
    });

    it('given messages at limit when checking then denies sending', async () => {
      const dream: DreamAnalysis = {
        id: 123,
        transcript: 'Test dream',
        title: 'Test dream',
        interpretation: '',
        shareableQuote: '',
        imageUrl: '',
        chatHistory: Array.from({ length: 20 }, (_, i) => ({ id: `m${i}`, role: 'user' as const, text: 'x' })),
        dreamType: 'Symbolic Dream',
      };
      const p = provider as any;
      p.resolveDream = jest.fn().mockResolvedValue(dream);
      p.getUsedMessagesCount = jest.fn().mockResolvedValue(20);
      const result = await provider.canSendChatMessage({ dream }, freeUser);
      expect(result).toBe(false);
    });

    it('given no user when checking messages then denies', async () => {
      // No user provided
      const result = await provider.canSendChatMessage({ dreamId: 1 }, guestUser);
      expect(result).toBe(false);
    });
  });

  describe('comprehensive quota status', () => {
    it('given free tier when getting status then shows monthly limits', async () => {
      const p = provider as any;
      p.getMonthlyAnalysisCount = jest.fn().mockResolvedValue(1);
      p.getMonthlyExplorationCount = jest.fn().mockResolvedValue(0);
      p.getUsedMessagesCount = jest.fn().mockResolvedValue(2);
      p.canAnalyzeDream = jest.fn().mockResolvedValue(true);
      p.canExploreDream = jest.fn().mockResolvedValue(true);
      const status = await provider.getQuotaStatus(freeUser, 'free', { dreamId: 1 });
      expect(status.tier).toBe('free');
      expect(status.usage.analysis.limit).toBe(3);
      expect(status.usage.analysis.used).toBe(1);
      expect(status.usage.exploration.limit).toBeNull();
      expect(status.usage.exploration.used).toBe(0);
      expect(status.usage.messages.limit).toBe(10);
      expect(status.usage.messages.used).toBe(2);
      expect(status.canAnalyze).toBe(true);
      expect(status.canExplore).toBe(true);
      expect(status.canGenerateImage).toBe(false);
      expect(status.usage.image).toEqual({ used: 0, limit: 0, remaining: 0 });
    });

    it('given plus tier when getting status then shows unlimited interpretations and the chat safety limit', async () => {
      const p = provider as any;
      p.getUsedAnalysisCount = jest.fn().mockResolvedValue(100);
      p.getUsedExplorationCount = jest.fn().mockResolvedValue(50);
      p.getUsedMessagesCount = jest.fn().mockResolvedValue(20);
      const status = await provider.getQuotaStatus(plusUser, 'plus', { dreamId: 1 });
      expect(status.tier).toBe('plus');
      expect(status.usage.analysis.limit).toBeNull();
      expect(status.usage.exploration.limit).toBeNull();
      expect(status.usage.messages.limit).toBe(100);
      expect(status.canAnalyze).toBe(true);
      expect(status.canExplore).toBe(true);
      expect(status.canGenerateImage).toBe(true);
      expect(status.usage.image?.limit).toBeNull();
    });

    it('given limits exceeded when getting status then includes reasons', async () => {
      const p = provider as any;
      p.getUsedAnalysisCount = jest.fn().mockResolvedValue(10);
      p.getUsedExplorationCount = jest.fn().mockResolvedValue(5);
      p.getMonthlyAnalysisCount = jest.fn().mockResolvedValue(3);
      p.getMonthlyExplorationCount = jest.fn().mockResolvedValue(2);
      p.getUsedMessagesCount = jest.fn().mockResolvedValue(0);
      p.canAnalyzeDream = jest.fn().mockResolvedValue(false);
      p.canExploreDream = jest.fn().mockResolvedValue(false);
      const status = await provider.getQuotaStatus(freeUser, 'free', { dreamId: 1 });
      expect(status.canAnalyze).toBe(false);
      expect(status.canExplore).toBe(false);
      // One upgrade reason per exhausted free quota, analysis first.
      expect(status.reasons).toEqual([
        expect.stringContaining('free monthly analysis limit'),
        expect.stringContaining('free monthly exploration limit'),
      ]);
    });
  });

  describe('compatibility fallback: caller tier while snapshot RPC is unavailable', () => {
    it('should use tier parameter instead of user.app_metadata.tier', async () => {
      // Compatibility path still uses the caller tier, never mutable user metadata.
      // Given: User has 'plus' in app_metadata, but we pass 'free' as tier parameter
      const userWithPlusMetadata = { id: 'user-123', app_metadata: { tier: 'plus' } } as any;
      const p = provider as any;
      p.getMonthlyAnalysisCount = jest.fn().mockResolvedValue(2);
      p.getMonthlyExplorationCount = jest.fn().mockResolvedValue(0);
      p.getUsedMessagesCount = jest.fn().mockResolvedValue(0);

      // Act: Pass 'free' tier explicitly (simulating RevenueCat saying user is free)
      const status = await provider.getQuotaStatus(userWithPlusMetadata, 'free', { dreamId: 1 });

      // Assert: Provider should use 'free' tier (parameter), NOT 'plus' (metadata)
      expect(status.tier).toBe('free');
      // Free tier has 3 monthly analyses, plus would be unlimited (null)
      expect(status.usage.analysis.limit).toBe(3);
      expect(status.usage.analysis.used).toBe(2);
      expect(status.usage.analysis.remaining).toBe(1);

      // Verify canAnalyze respects the 'free' tier limit (2 used out of 3, so true)
      expect(status.canAnalyze).toBe(true);
    });

    it('should use tier parameter even when user has free in metadata but plus passed', async () => {
      // Verify the opposite: user has 'free' in metadata, but tier='plus' passed
      const userWithFreeMetadata = { id: 'user-456', app_metadata: { tier: 'free' } } as any;
      const p = provider as any;
      p.getMonthlyAnalysisCount = jest.fn().mockResolvedValue(100);
      p.getMonthlyExplorationCount = jest.fn().mockResolvedValue(0);
      p.getUsedMessagesCount = jest.fn().mockResolvedValue(0);

      // Act: Pass 'plus' tier explicitly
      const status = await provider.getQuotaStatus(userWithFreeMetadata, 'plus', { dreamId: 1 });

      // Assert: Provider should use 'plus' tier (parameter), showing unlimited
      expect(status.tier).toBe('plus');
      // Plus tier has unlimited analyses
      expect(status.usage.analysis.limit).toBeNull();
      // Can analyze should always be true for plus
      expect(status.canAnalyze).toBe(true);
    });
  });

  describe('consolidated authenticated snapshot', () => {
    it('uses one server-authoritative RPC without quota table fan-out', async () => {
      const from = jest.fn();
      const rpc = jest.fn().mockResolvedValue({
        data: {
          tier: 'plus',
          usage: {
            analysis: { used: 4, limit: null, remaining: null },
            exploration: { used: 2, limit: null, remaining: null },
            messages: { used: 3, limit: null, remaining: null },
          },
          canAnalyze: true,
          canExplore: true,
        },
        error: null,
      });
      (supabase as any).from = from;
      (supabase as any).rpc = rpc;

      const status = await provider.getQuotaStatus(freeUser, 'free', {
        dream: { id: 7, remoteId: 77 } as DreamAnalysis,
      });

      expect(status.tier).toBe('plus');
      expect(status.usage.analysis).toEqual({ used: 4, limit: null, remaining: null });
      expect(rpc).toHaveBeenCalledTimes(1);
      expect(rpc).toHaveBeenCalledWith('get_authenticated_quota_snapshot', {
        p_target_dream_id: 77,
      });
      expect(from).not.toHaveBeenCalled();
      expect(status.canGenerateImage).toBe(true);
      expect(status.usage.image?.limit).toBeNull();
    });

    it('does not turn a missing image field into a free monthly illustration credit', async () => {
      const rpc = jest.fn().mockResolvedValue({
        data: {
          tier: 'free',
          usage: {
            analysis: { used: 1, limit: 3, remaining: 2 },
            exploration: { used: 0, limit: null, remaining: null },
            messages: { used: 0, limit: 10, remaining: 10 },
          },
          canAnalyze: true,
          canExplore: true,
        },
        error: null,
      });
      (supabase as any).rpc = rpc;

      const status = await provider.getQuotaStatus(freeUser, 'free');

      expect(status.canAnalyze).toBe(true);
      expect(status.canGenerateImage).toBe(false);
      expect(status.usage.image).toEqual({ used: 0, limit: 0, remaining: 0 });
      expect(await provider.canGenerateImage(freeUser, 'free')).toBe(false);
    });

    const snapshot = (analysisUsed: number) => ({
      data: {
        tier: 'free',
        usage: {
          analysis: { used: analysisUsed, limit: 3 },
          exploration: { used: 0, limit: null },
          messages: { used: 0, limit: 10 },
        },
        canAnalyze: analysisUsed < 3,
        canExplore: true,
      },
      error: null,
      status: 200,
    });

    it('answers the analysis check and the displayed quota with one request', async () => {
      const from = jest.fn();
      const rpc = jest.fn().mockResolvedValue(snapshot(3));
      (supabase as any).from = from;
      (supabase as any).rpc = rpc;

      const [allowed, status] = await Promise.all([
        provider.canAnalyzeDream(freeUser, 'free'),
        provider.getQuotaStatus(freeUser, 'free'),
      ]);

      expect(allowed).toBe(false);
      expect(status.usage.analysis.used).toBe(3);
      expect(await provider.canAnalyzeDream(freeUser, 'free')).toBe(false);
      expect(rpc).toHaveBeenCalledTimes(1);
      expect(from).not.toHaveBeenCalled();
    });

    it('leaves an analysis to a plan the server has not recorded yet', async () => {
      (supabase as any).rpc = jest.fn().mockResolvedValue(snapshot(3));

      expect(await provider.canAnalyzeDream(plusUser, 'plus')).toBe(true);
    });

    describe('when the server gives no answer', () => {
      const noConnection = { data: null, error: { message: 'TypeError: Network request failed', code: '' }, status: 0 };
      const failingServer = { data: null, error: { message: 'Service unavailable' }, status: 503 };
      const noSession = { data: null, error: { message: 'Not authenticated', code: '42501' }, status: 401 };
      let from: jest.Mock;
      let rpc: jest.MockedFunction<AnyFunction>;

      beforeEach(() => {
        jest.useFakeTimers();
        from = jest.fn();
        rpc = typedJestFn<AnyFunction>();
        (supabase as any).from = from;
        (supabase as any).rpc = rpc;
      });
      afterEach(() => { jest.useRealTimers(); });

      it.each([
        ['no connection', noConnection, 2],
        ['a failing server', failingServer, 2],
        ['no valid session', noSession, 1],
      ])('does not count credits after %s, and asks again next time', async (_case: string, failure: { error: { message: string } }, attempts: number) => {
        rpc.mockResolvedValue(failure);

        for (const read of [() => provider.canAnalyzeDream(freeUser, 'free'), () => provider.getQuotaStatus(freeUser, 'free')]) {
          rpc.mockClear();
          const rejected = expect(read()).rejects.toThrow(failure.error.message);
          await jest.runAllTimersAsync();
          await rejected;
          expect(rpc).toHaveBeenCalledTimes(attempts);
        }
        expect(from).not.toHaveBeenCalled();

        rpc.mockResolvedValue(snapshot(1));
        expect(await provider.canAnalyzeDream(freeUser, 'free')).toBe(true);
      });

      it('recovers from one lost request, for everyone who was waiting for it', async () => {
        rpc.mockResolvedValueOnce(noConnection).mockResolvedValue(snapshot(1));

        const reads = Promise.all([provider.canAnalyzeDream(freeUser, 'free'), provider.getQuotaStatus(freeUser, 'free')]);
        await jest.runAllTimersAsync();

        const [allowed, status] = await reads;
        expect(allowed).toBe(true);
        expect(status.usage.analysis.used).toBe(1);
        expect(rpc).toHaveBeenCalledTimes(2);
      });

      it('stops waiting after ten seconds, a second attempt included', async () => {
        rpc
          .mockImplementationOnce(() => new Promise((resolve) => { setTimeout(() => resolve(noConnection), 5_000); }))
          .mockImplementation(() => new Promise(() => {}));
        const check = expect(provider.canAnalyzeDream(freeUser, 'free')).rejects.toThrow('timeout');
        await jest.advanceTimersByTimeAsync(10_000);
        await check;
        expect(rpc).toHaveBeenCalledTimes(2);
      });
    });

    it('still counts for itself on a server without the snapshot', async () => {
      (supabase as any).rpc = jest.fn().mockResolvedValue({
        data: null, error: { message: 'Could not find the function', code: 'PGRST202' }, status: 404,
      });
      mockBuilder.count = 1;

      expect(await provider.canAnalyzeDream(freeUser, 'free')).toBe(true);
    });

    it('neither joins nor keeps an answer requested before the credits changed', async () => {
      let answerOld: (value: unknown) => void = () => {};
      const rpc = jest.fn()
        .mockImplementationOnce(() => new Promise((resolve) => { answerOld = resolve; }))
        .mockResolvedValue(snapshot(3));
      (supabase as any).rpc = rpc;

      const before = provider.getQuotaStatus(freeUser, 'free');
      await Promise.resolve();
      provider.invalidate();
      const after = await provider.getQuotaStatus(freeUser, 'free');
      answerOld(snapshot(2));

      expect(after.usage.analysis.used).toBe(3);
      expect((await before).usage.analysis.used).toBe(2);
      expect((await provider.getQuotaStatus(freeUser, 'free')).usage.analysis.used).toBe(3);
      expect(rpc).toHaveBeenCalledTimes(2);
    });
  });
});
