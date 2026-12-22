import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import type { QuotaStatus } from '@/apps/dreamer/core/types';

type AnyFunction = (...args: any[]) => any;
const typedJestFn = <T extends AnyFunction>() => jest.fn() as jest.MockedFunction<T>;

jest.mock('@/shared/network/http', () => ({
  fetchJSON: jest.fn(),
}));

jest.mock('@/shared/auth/deviceFingerprint', () => ({
  getDeviceFingerprint: jest.fn().mockResolvedValue('fingerprint'),
}));

jest.mock('@/shared/auth/guestSession', () => ({
  getGuestHeaders: jest.fn().mockResolvedValue({}),
  invalidateGuestSession: jest.fn().mockResolvedValue(undefined),
  getGuestBootstrapState: jest.fn().mockReturnValue({ status: 'ready', updatedAt: 0 }),
}));

jest.mock('@/shared/network/errors', () => {
  const GuestSessionErrorCode = {
    UNAVAILABLE: 'guest_session_unavailable',
    EXPIRED: 'guest_session_expired',
    PLATFORM_UNSUPPORTED: 'guest_platform_unsupported',
    QUOTA_UNAVAILABLE: 'guest_quota_unavailable',
  };

  class GuestSessionError extends Error {
    code: string;

    constructor(code: string, message?: string) {
      super(message ?? code);
      this.name = 'GuestSessionError';
      this.code = code;
    }
  }

  return {
    GuestSessionError,
    GuestSessionErrorCode,
    isGuestSessionError: jest.fn().mockReturnValue(false),
  };
});

jest.mock('@/shared/network/config', () => ({
  getApiBaseUrl: () => 'https://example.com',
}));

jest.mock('../GuestAnalysisCounter', () => ({
  syncWithServerCount: jest.fn(),
}));

let mockFetchJSON: ReturnType<typeof jest.fn>;
let mockSyncWithServerCount: ReturnType<typeof jest.fn>;
let mockGetGuestHeaders: ReturnType<typeof jest.fn>;
let mockInvalidateGuestSession: ReturnType<typeof jest.fn>;
let mockIsGuestSessionError: ReturnType<typeof jest.fn>;
let mockGetGuestBootstrapState: ReturnType<typeof jest.fn>;

const buildUsage = (analysisUsed: number, imageUsed = 0) => ({
  analysis: { used: analysisUsed, limit: 2, remaining: Math.max(2 - analysisUsed, 0) },
  exploration: { used: 0, limit: 2, remaining: 2 },
  messages: { used: 0, limit: 20, remaining: 20 },
  image: { used: imageUsed, limit: 2, remaining: Math.max(2 - imageUsed, 0) },
});

const createFallback = (initialAnalysisUsed: number, initialImageUsed = 0) => {
  let analysisUsed = initialAnalysisUsed;
  let imageUsed = initialImageUsed;

  const getQuotaStatus = typedJestFn<() => Promise<QuotaStatus>>().mockImplementation(() =>
    Promise.resolve({
      tier: 'guest',
      usage: buildUsage(analysisUsed, imageUsed),
      canAnalyze: analysisUsed < 2,
      canExplore: true,
      canGenerateImage: imageUsed < 2,
    })
  );

  return {
    setAnalysisUsed(next: number) {
      analysisUsed = next;
    },
    setImageUsed(next: number) {
      imageUsed = next;
    },
    getQuotaStatus,
    invalidate: jest.fn(),
  };
};

describe('RemoteGuestQuotaProvider', () => {
  beforeEach(async () => {
    jest.resetModules();
    jest.clearAllMocks();
    const { fetchJSON } = require('@/shared/network/http');
    mockFetchJSON = jest.mocked(fetchJSON);
    const { syncWithServerCount } = require('../GuestAnalysisCounter');
    mockSyncWithServerCount = jest.mocked(syncWithServerCount);
    const { getGuestHeaders, invalidateGuestSession } = require('@/shared/auth/guestSession');
    mockGetGuestHeaders = jest.mocked(getGuestHeaders);
    mockInvalidateGuestSession = jest.mocked(invalidateGuestSession);
    mockGetGuestBootstrapState = jest.mocked(require('@/shared/auth/guestSession').getGuestBootstrapState);
    const { isGuestSessionError } = require('@/shared/network/errors');
    mockIsGuestSessionError = jest.mocked(isGuestSessionError);
    mockFetchJSON.mockReset();
    mockSyncWithServerCount.mockResolvedValue(undefined);
    mockGetGuestHeaders.mockReset();
    mockGetGuestHeaders.mockResolvedValue({});
    mockInvalidateGuestSession.mockReset();
    mockInvalidateGuestSession.mockResolvedValue(undefined);
    mockGetGuestBootstrapState.mockReset();
    mockGetGuestBootstrapState.mockReturnValue({ status: 'ready', updatedAt: 0 });
    mockIsGuestSessionError.mockReset();
    mockIsGuestSessionError.mockReturnValue(false);
  });

  it('merges local guest usage when remote response does not track counts', async () => {
    // Given remote returns zero usage but fallback reports one analyzed dream
    const fallback = createFallback(1);
    mockFetchJSON.mockResolvedValue({
      tier: 'guest',
      usage: {
        analysis: { used: 0, limit: 2 },
        exploration: { used: 0, limit: 2 },
        messages: { used: 0, limit: 20 },
      },
      canAnalyze: true,
      canExplore: true,
    });

    const { RemoteGuestQuotaProvider } = require('../RemoteGuestQuotaProvider');
    const provider = new RemoteGuestQuotaProvider(fallback as any);

    const status = await provider.getQuotaStatus(null, 'guest');

    // Then usage should reflect the fallback counts, not the remote zeros
    expect(status.usage.analysis.used).toBe(1);
    expect(status.canAnalyze).toBe(true);
    expect(fallback.getQuotaStatus).toHaveBeenCalled();
  });

  it('re-reads exhausted credits at the UTC renewal and uses the new server counts', async () => {
    const renewal = '2027-01-01T00:00:00Z';
    const nextRenewal = '2027-02-01T00:00:00Z';
    const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.parse(renewal) - 1000);

    try {
      const fallback = createFallback(2, 2);
      mockFetchJSON
        .mockResolvedValueOnce({ usage: buildUsage(2, 2), guestQuotaResetsAt: renewal })
        .mockResolvedValueOnce({ usage: buildUsage(0, 0), guestQuotaResetsAt: nextRenewal });
      const { RemoteGuestQuotaProvider } = require('../RemoteGuestQuotaProvider');
      const provider = new RemoteGuestQuotaProvider(fallback as any);
      expect(await provider.getQuotaStatus(null, 'guest')).toMatchObject({
        guestQuotaResetsAt: renewal, canAnalyze: false, canGenerateImage: false,
      });

      clock.mockReturnValue(Date.parse(renewal));
      expect(await provider.getQuotaStatus(null, 'guest')).toMatchObject({
        guestQuotaResetsAt: nextRenewal, canAnalyze: true, canGenerateImage: true,
        usage: { analysis: { used: 0, remaining: 2 }, image: { used: 0, remaining: 2 } },
      });
      expect(mockFetchJSON).toHaveBeenCalledTimes(2);
      expect(mockSyncWithServerCount).not.toHaveBeenCalledWith(expect.anything(), 'analysis');
      expect(mockSyncWithServerCount).not.toHaveBeenCalledWith(expect.anything(), 'image');
    } finally {
      clock.mockRestore();
    }
  });

  it('invalidates both remote and fallback caches', async () => {
    // Given fallback reports one analysis used initially
    const fallback = createFallback(1);
    mockFetchJSON.mockResolvedValue({
      tier: 'guest',
      usage: {
        analysis: { used: 0, limit: 2 },
        exploration: { used: 0, limit: 2 },
        messages: { used: 0, limit: 20 },
      },
    });

    const { RemoteGuestQuotaProvider } = require('../RemoteGuestQuotaProvider');
    const provider = new RemoteGuestQuotaProvider(fallback as any);
    const initial = await provider.getQuotaStatus(null, 'guest');
    expect(initial.usage.analysis.used).toBe(1);

    // When local usage drops and caches are invalidated
    fallback.setAnalysisUsed(0);
    provider.invalidate();
    const refreshed = await provider.getQuotaStatus(null, 'guest');

    // Then refreshed status reflects new fallback counts and calls fallback.invalidate
    expect(refreshed.usage.analysis.used).toBe(0);
    expect(fallback.invalidate).toHaveBeenCalled();
  }, 10_000);

  it('ignores a legacy device-upgraded flag as a standalone block', async () => {
    const fallback = createFallback(0);
    mockFetchJSON.mockResolvedValue({
      tier: 'guest',
      isUpgraded: true,
      usage: {
        analysis: { used: 1, limit: 2 },
        exploration: { used: 1, limit: null },
        messages: { used: 1, limit: 5 },
      },
    });

    const { RemoteGuestQuotaProvider } = require('../RemoteGuestQuotaProvider');
    const provider = new RemoteGuestQuotaProvider(fallback as any);
    const status = await provider.getQuotaStatus(null, 'guest');

    expect(mockFetchJSON).toHaveBeenCalledWith(expect.stringContaining('/quota/status'),
      expect.objectContaining({ readOnly: true, retries: 1 }));
    expect(status).not.toHaveProperty('isUpgraded');
    expect(status.canAnalyze).toBe(true);
    expect(status.canExplore).toBe(true);
    expect(status.reasons).toBeUndefined();
  });

  it('respects remote flags and usage limits', async () => {
    const fallback = createFallback(0);
    mockFetchJSON.mockResolvedValue({
      tier: 'guest',
      canAnalyze: false,
      canExplore: false,
      usage: {
        analysis: { used: 2, limit: 2 },
        exploration: { used: 2, limit: 2 },
        messages: { used: 1, limit: 1 },
      },
    });

    const { RemoteGuestQuotaProvider } = require('../RemoteGuestQuotaProvider');
    const provider = new RemoteGuestQuotaProvider(fallback as any);
    const status = await provider.getQuotaStatus(null, 'guest');

    expect(status.canAnalyze).toBe(false);
    expect(status.canExplore).toBe(false);
    expect(status.usage.analysis.remaining).toBe(0);
  });

  it('enters degraded mode when endpoint becomes unavailable', async () => {
    const fallback = createFallback(0);
    mockFetchJSON.mockRejectedValueOnce(new Error('HTTP 401'));

    const { RemoteGuestQuotaProvider } = require('../RemoteGuestQuotaProvider');
    const provider = new RemoteGuestQuotaProvider(fallback as any);
    const first = await provider.getQuotaStatus(null, 'guest');
    const second = await provider.getQuotaStatus(null, 'guest');

    expect(first.usage.analysis.used).toBe(0);
    expect(first.canAnalyze).toBe(false);
    expect(first.guestBootstrapStatus).toBe('degraded');
    expect(second.canAnalyze).toBe(false);
    expect(mockFetchJSON).toHaveBeenCalledTimes(1);
  });

  it('syncs server counts and allows unlimited messages', async () => {
    const fallback = createFallback(0);
    mockFetchJSON.mockResolvedValue({
      tier: 'guest',
      usage: {
        analysis: { used: 2, limit: 2 },
        exploration: { used: 1, limit: 2 },
        messages: { used: 4, limit: null },
      },
    });

    const { RemoteGuestQuotaProvider } = require('../RemoteGuestQuotaProvider');
    const provider = new RemoteGuestQuotaProvider(fallback as any);
    const canSend = await provider.canSendChatMessage(undefined, null, 'guest');

    expect(canSend).toBe(true);
    expect(mockSyncWithServerCount).toHaveBeenCalledWith(2, 'analysis');
    expect(mockSyncWithServerCount).toHaveBeenCalledWith(1, 'exploration');
  });

  it('retries once with fresh guest session when guest token is expired', async () => {
    const fallback = createFallback(0);
    const guestSessionError = Object.assign(new Error('HTTP 401 Unauthorized'), {
      status: 401,
      body: {
        error: {
          message: 'missing integrity token',
        },
      },
    });

    mockIsGuestSessionError.mockReturnValue(true);
    mockGetGuestHeaders
      .mockResolvedValueOnce({ 'x-guest-token': 'stale-token' })
      .mockResolvedValueOnce({ 'x-guest-token': 'fresh-token' });
    mockFetchJSON
      .mockRejectedValueOnce(guestSessionError)
      .mockResolvedValueOnce({
        tier: 'guest',
        usage: {
          analysis: { used: 1, limit: 2 },
          exploration: { used: 0, limit: 2 },
          messages: { used: 0, limit: 20 },
        },
        canAnalyze: true,
        canExplore: true,
      });

    const { RemoteGuestQuotaProvider } = require('../RemoteGuestQuotaProvider');
    const provider = new RemoteGuestQuotaProvider(fallback as any);
    const status = await provider.getQuotaStatus(null, 'guest');

    expect(status.usage.analysis.used).toBe(1);
    expect(mockFetchJSON).toHaveBeenCalledTimes(2);
    expect(mockInvalidateGuestSession).toHaveBeenCalledTimes(1);
    expect(mockFetchJSON).toHaveBeenLastCalledWith(
      'https://example.com/quota/status',
      expect.objectContaining({
        headers: { 'x-guest-token': 'fresh-token' },
      })
    );
  });

  it('renews an expired guest session before reusing cached quota', async () => {
    const fallback = createFallback(0);
    mockGetGuestHeaders
      .mockResolvedValueOnce({ 'x-guest-token': 'stale-token' })
      .mockResolvedValueOnce({ 'x-guest-token': 'fresh-token' });
    mockFetchJSON
      .mockResolvedValueOnce({
        tier: 'guest',
        usage: buildUsage(1, 1),
        canAnalyze: true,
        canExplore: true,
        canGenerateImage: true,
      })
      .mockResolvedValueOnce({
        tier: 'guest',
        usage: buildUsage(0),
        canAnalyze: true,
        canExplore: true,
        canGenerateImage: true,
      });

    const { RemoteGuestQuotaProvider } = require('../RemoteGuestQuotaProvider');
    const provider = new RemoteGuestQuotaProvider(fallback as any);
    expect((await provider.getQuotaStatus(null, 'guest')).usage.analysis.used).toBe(1);

    mockGetGuestBootstrapState.mockReturnValue({
      status: 'degraded',
      reasonCode: 'guest_session_expired',
      updatedAt: Date.now(),
    });
    const status = await provider.getQuotaStatus(null, 'guest');

    expect(mockGetGuestHeaders).toHaveBeenNthCalledWith(2, { requireSession: true });
    expect(mockFetchJSON).toHaveBeenLastCalledWith(
      'https://example.com/quota/status',
      expect.objectContaining({ headers: { 'x-guest-token': 'fresh-token' } })
    );
    expect(status.guestBootstrapReasonCode).toBeUndefined();
    expect(status).toMatchObject({
      canAnalyze: true,
      canGenerateImage: true,
      usage: { analysis: { used: 0 }, image: { used: 0 } },
    });
  });

  it('fails closed when guest bootstrap is already degraded', async () => {
    const fallback = createFallback(1);
    mockGetGuestBootstrapState.mockReturnValue({
      status: 'degraded',
      reasonCode: 'guest_platform_unsupported',
      updatedAt: Date.now(),
    });

    const { RemoteGuestQuotaProvider } = require('../RemoteGuestQuotaProvider');
    const provider = new RemoteGuestQuotaProvider(fallback as any);
    const status = await provider.getQuotaStatus(null, 'guest');

    expect(status.canAnalyze).toBe(false);
    expect(status.canExplore).toBe(false);
    expect(status.guestBootstrapStatus).toBe('degraded');
    expect(status.guestBootstrapReasonCode).toBe('guest_platform_unsupported');
    expect(mockFetchJSON).not.toHaveBeenCalled();
  });

  it('does not cache degraded bootstrap results after recovery', async () => {
    const fallback = createFallback(0);
    mockGetGuestBootstrapState
      .mockReturnValueOnce({
        status: 'degraded',
        reasonCode: 'guest_session_unavailable',
        updatedAt: Date.now(),
      })
      .mockReturnValue({
        status: 'ready',
        updatedAt: Date.now(),
      });
    mockFetchJSON.mockResolvedValue({
      tier: 'guest',
      usage: {
        analysis: { used: 1, limit: 2 },
        exploration: { used: 0, limit: 2 },
        messages: { used: 0, limit: 20 },
      },
      canAnalyze: true,
      canExplore: true,
    });

    const { RemoteGuestQuotaProvider } = require('../RemoteGuestQuotaProvider');
    const provider = new RemoteGuestQuotaProvider(fallback as any);

    const degraded = await provider.getQuotaStatus(null, 'guest');
    const recovered = await provider.getQuotaStatus(null, 'guest');

    expect(degraded.guestBootstrapStatus).toBe('degraded');
    expect(recovered.guestBootstrapStatus).toBeUndefined();
    expect(recovered.canAnalyze).toBe(true);
    expect(recovered.usage.analysis.used).toBe(1);
    expect(mockFetchJSON).toHaveBeenCalledTimes(1);
  });

  it('allows illustrations when analysis is exhausted but image remaining', async () => {
    const fallback = createFallback(2, 1);
    mockFetchJSON.mockResolvedValue({
      tier: 'guest',
      usage: {
        analysis: { used: 2, limit: 2 },
        exploration: { used: 0, limit: null },
        messages: { used: 0, limit: 10 },
        image: { used: 1, limit: 2 },
      },
      canAnalyze: false,
      canExplore: true,
      canGenerateImage: true,
    });

    const { RemoteGuestQuotaProvider } = require('../RemoteGuestQuotaProvider');
    const provider = new RemoteGuestQuotaProvider(fallback as any);
    const status = await provider.getQuotaStatus(null, 'guest');

    expect(status.canAnalyze).toBe(false);
    expect(status.canGenerateImage).toBe(true);
    expect(status.usage.image).toEqual({ used: 1, limit: 2, remaining: 1 });
    expect(await provider.canGenerateImage(null, 'guest')).toBe(true);
  });

  it('denies illustrations when the image pool is exhausted even if analysis remains', async () => {
    const fallback = createFallback(0, 2);
    mockFetchJSON.mockResolvedValue({
      tier: 'guest',
      usage: {
        analysis: { used: 1, limit: 2 },
        exploration: { used: 0, limit: null },
        messages: { used: 0, limit: 10 },
        image: { used: 2, limit: 2 },
      },
      canAnalyze: true,
      canExplore: true,
      canGenerateImage: false,
    });

    const { RemoteGuestQuotaProvider } = require('../RemoteGuestQuotaProvider');
    const provider = new RemoteGuestQuotaProvider(fallback as any);
    const status = await provider.getQuotaStatus(null, 'guest');

    expect(status.canAnalyze).toBe(true);
    expect(status.canGenerateImage).toBe(false);
    expect(status.usage.image?.remaining).toBe(0);
  });

  it('defaults missing older image fields from the guest pool without coupling to analysis', async () => {
    const fallback = createFallback(2, 0);
    mockFetchJSON.mockResolvedValue({
      tier: 'guest',
      usage: {
        analysis: { used: 2, limit: 2 },
        exploration: { used: 0, limit: null },
        messages: { used: 0, limit: 10 },
      },
      canAnalyze: false,
      canExplore: true,
    });

    const { RemoteGuestQuotaProvider } = require('../RemoteGuestQuotaProvider');
    const provider = new RemoteGuestQuotaProvider(fallback as any);
    const status = await provider.getQuotaStatus(null, 'guest');

    expect(status.canAnalyze).toBe(false);
    expect(status.canGenerateImage).toBe(true);
    expect(status.usage.image).toEqual({ used: 0, limit: 2, remaining: 2 });
  });

  it('syncs remote illustration counts separately from analysis', async () => {
    const fallback = createFallback(0, 0);
    mockFetchJSON.mockResolvedValue({
      tier: 'guest',
      usage: {
        analysis: { used: 2, limit: 2 },
        exploration: { used: 0, limit: null },
        messages: { used: 0, limit: 10 },
        image: { used: 1, limit: 2 },
      },
    });

    const { RemoteGuestQuotaProvider } = require('../RemoteGuestQuotaProvider');
    const provider = new RemoteGuestQuotaProvider(fallback as any);
    await provider.getQuotaStatus(null, 'guest');

    expect(mockSyncWithServerCount).toHaveBeenCalledWith(2, 'analysis');
    expect(mockSyncWithServerCount).toHaveBeenCalledWith(1, 'image');
  });

  describe('requests under way', () => {
    const serverQuota = (analysisUsed: number) => ({
      tier: 'guest',
      usage: {
        analysis: { used: analysisUsed, limit: 2 },
        exploration: { used: 0, limit: 2 },
        messages: { used: 0, limit: 20 },
      },
      canAnalyze: analysisUsed < 2,
      canExplore: true,
    });
    const createProvider = () => {
      const { RemoteGuestQuotaProvider } = require('../RemoteGuestQuotaProvider');
      return new RemoteGuestQuotaProvider(createFallback(0) as any);
    };

    it('answers identical simultaneous checks with one request', async () => {
      mockFetchJSON.mockResolvedValue(serverQuota(2));
      const provider = createProvider();

      const [status, allowed] = await Promise.all([
        provider.getQuotaStatus(null, 'guest'),
        provider.canAnalyzeDream(null, 'guest'),
      ]);

      expect(status.usage.analysis.used).toBe(2);
      expect(allowed).toBe(false);
      expect(mockFetchJSON).toHaveBeenCalledTimes(1);
    });

    it('says it could not check, not that credits are spent, and asks again once back online', async () => {
      mockFetchJSON.mockRejectedValueOnce(new TypeError('Network request failed'));
      const provider = createProvider();

      await expect(provider.canAnalyzeDream(null, 'guest')).rejects.toThrow('guest_session_unavailable');

      mockFetchJSON.mockResolvedValue(serverQuota(0));
      expect(await provider.canAnalyzeDream(null, 'guest')).toBe(true);
    });

    it('does not keep an answer requested before the credits changed', async () => {
      let answerOld: (value: unknown) => void = () => {};
      mockFetchJSON
        .mockImplementationOnce(() => new Promise((resolve) => { answerOld = resolve; }))
        .mockResolvedValue(serverQuota(2));
      const provider = createProvider();

      const before = provider.getQuotaStatus(null, 'guest');
      while (mockFetchJSON.mock.calls.length === 0) await Promise.resolve();
      provider.invalidate();
      expect(await provider.canAnalyzeDream(null, 'guest')).toBe(false);
      answerOld(serverQuota(1));
      await before;

      expect(await provider.canAnalyzeDream(null, 'guest')).toBe(false);
      expect(mockFetchJSON).toHaveBeenCalledTimes(2);
    });
  });
});
