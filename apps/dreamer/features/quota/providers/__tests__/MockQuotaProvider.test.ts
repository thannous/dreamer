import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import type { DreamAnalysis, DreamListReadResult } from '@/apps/dreamer/core/types';

let MockQuotaProvider: typeof import('../MockQuotaProvider').MockQuotaProvider;

type AnyFunction = (...args: any[]) => any;
const typedJestFn = <T extends AnyFunction>() => jest.fn() as jest.MockedFunction<T>;
const loadedDreams = (value: DreamAnalysis[]): DreamListReadResult => ({ status: 'loaded', value });

// Use jest.hoisted to ensure mock is available during module loading
const { mockGetSavedDreams, mockStorage } = ((factory: any) => factory())(() => ({
  mockGetSavedDreams: typedJestFn<() => Promise<DreamListReadResult>>(),
  mockStorage: new Map<string, string>(),
}));

const setSavedDreams = (value: DreamAnalysis[]) => mockGetSavedDreams.mockResolvedValue(loadedDreams(value));
const setSavedDreamsOnce = (value: DreamAnalysis[]) => mockGetSavedDreams.mockResolvedValueOnce(loadedDreams(value));

const mockAsyncStorage = {
  getItem: jest.fn((key: string) => Promise.resolve(mockStorage.get(key) ?? null)),
  setItem: jest.fn((key: string, value: string) => {
    mockStorage.set(key, value);
    return Promise.resolve();
  }),
  removeItem: jest.fn((key: string) => {
    mockStorage.delete(key);
    return Promise.resolve();
  }),
  multiRemove: jest.fn((keys: string[]) => {
    keys.forEach((key) => mockStorage.delete(key));
    return Promise.resolve();
  }),
};

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: mockAsyncStorage,
  ...mockAsyncStorage,
}));

jest.mock('@/apps/dreamer/features/journal/storage', () => ({
  getSavedDreams: mockGetSavedDreams,
}));

const buildDream = (overrides: Partial<DreamAnalysis> = {}): DreamAnalysis => {
  const dream: DreamAnalysis = {
    id: Date.now(),
    transcript: 'Mock transcript',
    title: 'Dream title',
    interpretation: '',
    shareableQuote: '',
    imageUrl: '',
    chatHistory: [],
    dreamType: 'Symbolic Dream',
    isAnalyzed: false,
    analysisStatus: 'none',
    ...overrides,
  };

  if (dream.isAnalyzed) {
    dream.analysisStatus = dream.analysisStatus === 'none' ? 'done' : dream.analysisStatus;
    dream.interpretation = dream.interpretation || 'Mock interpretation';
  }

  return dream;
};

describe('MockQuotaProvider', () => {
  beforeEach(() => {
    jest.resetModules();
    mockGetSavedDreams.mockReset();
    mockStorage.clear();
    jest.clearAllMocks();
    MockQuotaProvider = require('../MockQuotaProvider').MockQuotaProvider;
  });

  describe('analysis counting', () => {
    it('counts only dreams that have both isAnalyzed and analyzedAt set', async () => {
      const dreams = [
        buildDream({ id: 1, isAnalyzed: true }), // missing analyzedAt
        buildDream({ id: 2, isAnalyzed: true, analyzedAt: Date.now() }),
        buildDream({ id: 3 }),
      ];
      setSavedDreamsOnce(dreams);

      const provider = new MockQuotaProvider();
      await expect(provider.getUsedAnalysisCount(null)).resolves.toBe(1);
    });

    it('persists analysis usage after dream deletion in mock mode', async () => {
      const analyzedDream = buildDream({ id: 4, isAnalyzed: true, analyzedAt: Date.now() });
      setSavedDreamsOnce([analyzedDream]);

      const provider = new MockQuotaProvider();
      await provider.getUsedAnalysisCount(null);

      // Simulate deletion of the analyzed dream
      setSavedDreamsOnce([]);
      provider.invalidate();

      const refreshedCount = await provider.getUsedAnalysisCount(null);

      expect(refreshedCount).toBe(1); // Usage remains even if dream is gone
    });

    it('given cache invalidation when counting analysis then keeps persisted usage', async () => {
      const analyzedDream = buildDream({ id: 4, isAnalyzed: true, analyzedAt: Date.now() });
      setSavedDreamsOnce([analyzedDream]);

      const provider = new MockQuotaProvider();
      await provider.getUsedAnalysisCount(null);

      setSavedDreamsOnce([]);
      provider.invalidate();

      const refreshedCount = await provider.getUsedAnalysisCount(null);

      expect(refreshedCount).toBe(1);
      // May call storage multiple times due to sync logic
      expect(mockGetSavedDreams).toHaveBeenCalled();
    });
  });

  describe('message counting', () => {
    it('given dream target when counting messages then returns chat message count for specific dream', async () => {
      const targetDream = buildDream({
        id: 123,
        chatHistory: Array.from({ length: 5 }, (_, i) => ({ id: `m${i}`, role: 'user' as const, text: 'test' })),
      });
      const otherDream = buildDream({
        id: 456,
        chatHistory: Array.from({ length: 10 }, (_, i) => ({ id: `m${i}`, role: 'user' as const, text: 'test' })),
      });
      setSavedDreamsOnce([targetDream, otherDream]);

      const provider = new MockQuotaProvider();

      const count = await provider.getUsedMessagesCount({ dreamId: 123 }, null);

      expect(count).toBe(5);
    });

    it('given dream object target when counting messages then returns chat message count', async () => {
      const targetDream = buildDream({
        id: 123,
        chatHistory: Array.from({ length: 8 }, (_, i) => ({ id: `m${i}`, role: 'user' as const, text: 'test' })),
      });
      setSavedDreamsOnce([targetDream]);

      const provider = new MockQuotaProvider();

      const count = await provider.getUsedMessagesCount({ dream: targetDream }, null);

      expect(count).toBe(8);
    });

    it('given no target when counting messages then returns 0', async () => {
      const dreams = [buildDream({ id: 123 })];
      setSavedDreamsOnce(dreams);

      const provider = new MockQuotaProvider();

      const count = await provider.getUsedMessagesCount(undefined, null);

      expect(count).toBe(0);
    });

    it('given non-existent dream when counting messages then returns 0', async () => {
      const dreams = [buildDream({ id: 456 })];
      setSavedDreamsOnce(dreams);

      const provider = new MockQuotaProvider();

      const count = await provider.getUsedMessagesCount({ dreamId: 999 }, null);

      expect(count).toBe(0);
    });
  });

  describe('exploration validation', () => {
    it('given unexplored dream when checking exploration then validates against limits', async () => {
      const unexploredDream = buildDream({ id: 123, explorationStartedAt: undefined });
      setSavedDreamsOnce([unexploredDream]);

      const provider = new MockQuotaProvider();

      const canExplore = await provider.canExploreDream({ dreamId: 123 }, null, 'free');

      expect(canExplore).toBe(true); // Free tier with 0 explorations used
    });

    it('given already explored dream when checking exploration then always allows', async () => {
      const exploredDream = buildDream({
        id: 123,
        explorationStartedAt: Date.now(),
        chatHistory: Array.from({ length: 20 }, (_, i) => ({ id: `m${i}`, role: 'user' as const, text: 'test' })),
      });
      setSavedDreamsOnce([exploredDream]);

      const provider = new MockQuotaProvider();

      const canExplore = await provider.canExploreDream({ dreamId: 123 }, null, 'guest');

      expect(canExplore).toBe(true); // Already explored, always allowed
    });

    it('keeps exploration usage after dream deletion in mock mode', async () => {
      const exploredDreams = [
        buildDream({ id: 1, explorationStartedAt: Date.now() }),
        buildDream({ id: 2, explorationStartedAt: Date.now() }),
      ];
      setSavedDreamsOnce(exploredDreams);

      const provider = new MockQuotaProvider();
      await provider.getUsedExplorationCount(null);

      // Simulate dream deletion after usage was recorded
      setSavedDreamsOnce([]);
      provider.invalidate();

      const canExplore = await provider.canExploreDream({ dreamId: 999 }, null, 'guest');

      expect(canExplore).toBe(true); // Exploration is included with interpreted dreams
    });

    it('given plus user when checking exploration then always allows', async () => {
      const dreams = [buildDream({ id: 123 })];
      setSavedDreamsOnce(dreams);

      const provider = new MockQuotaProvider();

      const canExplore = await provider.canExploreDream({ dreamId: 123 }, null, 'plus');

      expect(canExplore).toBe(true); // Plus has unlimited exploration
    });

    it('given guest user with prior explorations when checking exploration then allows', async () => {
      const exploredDreams = Array(3).fill(null).map((_, i) =>
        buildDream({ id: i + 1, explorationStartedAt: Date.now() })
      );
      setSavedDreams(exploredDreams);

      const provider = new MockQuotaProvider();

      const canExplore = await provider.canExploreDream({ dreamId: 999 }, null, 'guest');

      expect(canExplore).toBe(true);
    });
  });

  describe('analysis validation', () => {
    it('given plus user when checking analysis then always allows', async () => {
      const dreams = Array(100).fill(null).map((_, i) =>
        buildDream({ id: i + 1, isAnalyzed: true, analyzedAt: Date.now() })
      );
      setSavedDreamsOnce(dreams);

      const provider = new MockQuotaProvider();

      const canAnalyze = await provider.canAnalyzeDream(null, 'plus');

      expect(canAnalyze).toBe(true); // Plus has unlimited analysis
    });

    it('given free user within limits when checking analysis then allows', async () => {
      const dreams = Array(2).fill(null).map((_, i) =>
        buildDream({ id: i + 1, isAnalyzed: true, analyzedAt: Date.now() })
      );
      setSavedDreamsOnce(dreams);

      const provider = new MockQuotaProvider();

      const canAnalyze = await provider.canAnalyzeDream(null, 'free');

      expect(canAnalyze).toBe(true); // Free user within 3 analysis limit
    });

    it('keeps illustration usage separate from analysis usage', async () => {
      setSavedDreams([
        buildDream({
          id: 1,
          isAnalyzed: true,
          analyzedAt: Date.now(),
        }),
        buildDream({
          id: 2,
          isAnalyzed: true,
          analyzedAt: Date.now(),
          imageUrl: 'https://example.test/dream.png',
          imageSource: 'ai',
        }),
      ]);

      const provider = new MockQuotaProvider();
      const status = await provider.getQuotaStatus(null, 'guest');

      expect(status.usage.analysis.used).toBe(2);
      expect(status.usage.image?.used).toBe(1);
      expect(status.canAnalyze).toBe(false);
      expect(status.canGenerateImage).toBe(true);
    });

    it('denies guest illustrations once the image pool is exhausted', async () => {
      setSavedDreams([
        buildDream({ id: 1, imageUrl: 'https://example.test/one.png', imageSource: 'ai' }),
        buildDream({ id: 2, imageUrl: 'https://example.test/two.png', imageSource: 'ai' }),
        buildDream({ id: 3, isAnalyzed: true, analyzedAt: Date.now() }),
      ]);

      const provider = new MockQuotaProvider();
      const status = await provider.getQuotaStatus(null, 'guest');

      expect(status.canAnalyze).toBe(true);
      expect(status.canGenerateImage).toBe(false);
      expect(status.usage.image).toEqual({ used: 2, limit: 2, remaining: 0 });
    });

    it('does not expose a monthly illustration credit for authenticated free', async () => {
      setSavedDreams([
        buildDream({ id: 1, imageUrl: 'https://example.test/one.png', imageSource: 'ai' }),
      ]);

      const provider = new MockQuotaProvider();
      const status = await provider.getQuotaStatus({ id: 'free-user' } as any, 'free');

      expect(status.canGenerateImage).toBe(false);
      expect(status.usage.image).toEqual({ used: 0, limit: 0, remaining: 0 });
      expect(await provider.canGenerateImage({ id: 'free-user' } as any, 'free')).toBe(false);
    });

    it('treats plus illustrations as unlimited', async () => {
      setSavedDreams(
        Array.from({ length: 8 }, (_, i) =>
          buildDream({ id: i + 1, imageUrl: `https://example.test/${i}.png`, imageSource: 'ai' })
        )
      );

      const provider = new MockQuotaProvider();
      const status = await provider.getQuotaStatus({ id: 'plus-user' } as any, 'plus');

      expect(status.canGenerateImage).toBe(true);
      expect(status.usage.image?.limit).toBeNull();
      expect(await provider.canGenerateImage({ id: 'plus-user' } as any, 'plus')).toBe(true);
    });

    it('given free user beyond limits when checking analysis then denies', async () => {
      const dreams = Array(4).fill(null).map((_, i) =>
        buildDream({ id: i + 1, isAnalyzed: true, analyzedAt: Date.now() })
      );
      setSavedDreamsOnce(dreams);

      const provider = new MockQuotaProvider();

      const canAnalyze = await provider.canAnalyzeDream(null, 'free');

      expect(canAnalyze).toBe(false); // Free user exceeded 3 analysis limit
    });
  });

  describe('message validation', () => {
    it('given user within message limit when checking messages then allows', async () => {
      const targetDream = buildDream({
        id: 123,
        chatHistory: Array.from({ length: 9 }, (_, i) => ({ id: `m${i}`, role: 'user' as const, text: 'test' })),
      });
      setSavedDreamsOnce([targetDream]);

      const provider = new MockQuotaProvider();

      const canSendMessage = await provider.canSendChatMessage({ dreamId: 123 }, null, 'free');

      expect(canSendMessage).toBe(true); // Free user is below the 10-message safety limit
    });

    it('given user beyond message limit when checking messages then denies', async () => {
      const targetDream = buildDream({
        id: 123,
        chatHistory: Array.from({ length: 25 }, (_, i) => ({ id: `m${i}`, role: 'user' as const, text: 'test' })),
      });
      setSavedDreamsOnce([targetDream]);

      const provider = new MockQuotaProvider();

      const canSendMessage = await provider.canSendChatMessage({ dreamId: 123 }, null, 'free');

      expect(canSendMessage).toBe(false); // Free user exceeded the 10-message safety limit
    });
  });
});
