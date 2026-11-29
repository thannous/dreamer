import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import type { DreamAnalysis, DreamListReadResult } from '@/apps/dreamer/core/types';
import type { User } from '@supabase/supabase-js';
import { MockQuotaProvider } from '../MockQuotaProvider';

type AnyFunction = (...args: any[]) => any;
const typedJestFn = <T extends AnyFunction>() => jest.fn() as jest.MockedFunction<T>;
const loadedDreams = (value: DreamAnalysis[]): DreamListReadResult => ({ status: 'loaded', value });

// Use jest.hoisted to ensure mock is available during module loading
const { mockGetSavedDreams, mockQuotaEventStore } = ((factory: any) => factory())(() => ({
  mockGetSavedDreams: typedJestFn<() => Promise<DreamListReadResult>>(),
  mockQuotaEventStore: {
    analysisCount: 0,
    explorationCount: 0,
    imageCount: 0,
    analyzedDreamIds: [] as number[],
    exploredDreamIds: [] as number[],
    imagedDreamIds: [] as number[],
  },
}));

const setSavedDreams = (value: DreamAnalysis[]) => mockGetSavedDreams.mockResolvedValue(loadedDreams(value));
const setSavedDreamsOnce = (value: DreamAnalysis[]) => mockGetSavedDreams.mockResolvedValueOnce(loadedDreams(value));

// Mock using the relative path from this test file to storageService
jest.mock('@/apps/dreamer/features/journal/storage', () => ({
  getSavedDreams: () => mockGetSavedDreams(),
}));

// Mock MockQuotaEventStore to avoid AsyncStorage access
jest.mock('../MockQuotaEventStore', () => ({
  getMockAnalysisCount: jest.fn().mockImplementation(async () => mockQuotaEventStore.analysisCount),
  getMockExplorationCount: jest.fn().mockImplementation(async () => mockQuotaEventStore.explorationCount),
  getMockImageCount: jest.fn().mockImplementation(async () => mockQuotaEventStore.imageCount),
  isDreamAnalyzedMock: jest.fn().mockImplementation(async (dreamId?: number) => {
    return dreamId ? mockQuotaEventStore.analyzedDreamIds.includes(dreamId) : false;
  }),
  isDreamExploredMock: jest.fn().mockImplementation(async (dreamId?: number) => {
    return dreamId ? mockQuotaEventStore.exploredDreamIds.includes(dreamId) : false;
  }),
  recordMockAnalysis: jest.fn().mockImplementation(async (dreamId: number) => {
    mockQuotaEventStore.analysisCount++;
    if (dreamId && !mockQuotaEventStore.analyzedDreamIds.includes(dreamId)) {
      mockQuotaEventStore.analyzedDreamIds.push(dreamId);
    }
  }),
  recordMockExploration: jest.fn().mockImplementation(async (dreamId: number) => {
    mockQuotaEventStore.explorationCount++;
    if (dreamId && !mockQuotaEventStore.exploredDreamIds.includes(dreamId)) {
      mockQuotaEventStore.exploredDreamIds.push(dreamId);
    }
  }),
  invalidateMockQuotaCache: jest.fn(),
}));
const buildDream = (overrides: Partial<DreamAnalysis> = {}): DreamAnalysis => ({
  id: Date.now() + Math.floor(Math.random() * 1000),
  transcript: 'Dream',
  title: 'Title',
  interpretation: '',
  shareableQuote: '',
  imageUrl: '',
  chatHistory: [],
  dreamType: 'Symbolic Dream',
  isAnalyzed: false,
  ...overrides,
});

const userFree = { id: 'u1', user_metadata: { tier: 'free' } } as unknown as User;
const userPlus = { id: 'u2', user_metadata: { tier: 'plus' } } as unknown as User;

describe('Quota rules by user tier (MockQuotaProvider)', () => {
  beforeEach(() => {
    mockGetSavedDreams.mockReset();
    // Reset mock quota state
    mockQuotaEventStore.analysisCount = 0;
    mockQuotaEventStore.explorationCount = 0;
    mockQuotaEventStore.imageCount = 0;
    mockQuotaEventStore.analyzedDreamIds = [];
    mockQuotaEventStore.exploredDreamIds = [];
    mockQuotaEventStore.imagedDreamIds = [];
  });

  it('Guest: 2 analyses, 2 explorations, 10 messages per dream', async () => {
    // Set up quota state: 2 analyses used
    mockQuotaEventStore.analysisCount = 2;

    const dreams: DreamAnalysis[] = [
      buildDream({ id: 1, isAnalyzed: true, analyzedAt: Date.now() }),
      buildDream({ id: 2, isAnalyzed: true, analyzedAt: Date.now() }),
      buildDream({ id: 3 }),
    ];
    setSavedDreamsOnce(dreams);

    // Set up mock state to reflect 2 analyses already done
    mockQuotaEventStore.analysisCount = 2;
    mockQuotaEventStore.analyzedDreamIds = [1, 2];

    const provider = new MockQuotaProvider();
    await expect(provider.canAnalyzeDream(null, 'guest')).resolves.toBe(false);

    // Exploration: allow for already explored dream
    mockQuotaEventStore.exploredDreamIds = [10];
    const explored = buildDream({ id: 10, explorationStartedAt: Date.now() });
    setSavedDreamsOnce([explored, ...dreams]);
    mockQuotaEventStore.exploredDreamIds = [10];
    await expect(provider.canExploreDream({ dreamId: explored.id }, null, 'guest')).resolves.toBe(true);

    // (Messages per dream covered in MockQuotaProvider.test.ts)
  });

  it('Free: 3 interpretations per month with exploration included', async () => {
    // Start with 2 analyses used
    mockQuotaEventStore.analysisCount = 2;

    const base: DreamAnalysis[] = [
      buildDream({ id: 100, isAnalyzed: true, analyzedAt: Date.now() }),
      buildDream({ id: 101, isAnalyzed: true, analyzedAt: Date.now() }),
    ];

    // Set mock state: 2 analyses done
    mockQuotaEventStore.analysisCount = 2;
    mockQuotaEventStore.analyzedDreamIds = [100, 101];

    setSavedDreamsOnce(base);
    const provider = new MockQuotaProvider();
    await expect(provider.canAnalyzeDream(userFree, 'free')).resolves.toBe(true);

    // Use 1 more => total 3 (limit for free tier)
    mockQuotaEventStore.analysisCount = 3;
    const five: DreamAnalysis[] = [
      ...base,
      buildDream({ id: 102, isAnalyzed: true, analyzedAt: Date.now() }),
    ];

    // Set mock state: 3 analyses done
    mockQuotaEventStore.analysisCount = 3;
    mockQuotaEventStore.analyzedDreamIds = [100, 101, 102];

    const provider2 = new MockQuotaProvider();
    setSavedDreamsOnce(five);
    await expect(provider2.canAnalyzeDream(userFree, 'free')).resolves.toBe(false);

    // Exploration telemetry does not create another commercial gate.
    mockQuotaEventStore.explorationCount = 2;
    mockQuotaEventStore.exploredDreamIds = [200, 201];
    const now2 = Date.now();
    const threeExplored: DreamAnalysis[] = [
      buildDream({ id: 200, explorationStartedAt: now2, chatHistory: [{ id: 'm1', role: 'user', text: 'hi' }] }),
      buildDream({ id: 201, explorationStartedAt: now2, chatHistory: [{ id: 'm1', role: 'user', text: 'hi2' }] }),
    ];
    const provider3 = new MockQuotaProvider();
    setSavedDreamsOnce(threeExplored);
    await expect(provider3.canExploreDream({ dreamId: 999 }, userFree, 'free')).resolves.toBe(true);

    // But for those same explored dreams, allow continuing the chat
    const provider4 = new MockQuotaProvider();
    setSavedDreamsOnce(threeExplored);
    await expect(provider4.getUsedExplorationCount(userFree)).resolves.toBe(2);
    await expect(provider4.canExploreDream({ dreamId: 200 }, userFree, 'free')).resolves.toBe(true);
  });

  it('Plus: unlimited interpretations and exploration with a per-dream chat safety limit', async () => {
    const heavy: DreamAnalysis[] = Array.from({ length: 50 }).map((_, i) =>
      buildDream({
        id: i + 1000,
        isAnalyzed: true,
        analyzedAt: Date.now(),
        explorationStartedAt: Date.now(),
        chatHistory: Array.from({ length: 200 }, (_, j) => ({
          id: `m${j}`,
          role: j % 2 === 0 ? 'user' : 'model',
          text: 'x',
        })),
      })
    );
    setSavedDreams(heavy);

    const provider = new MockQuotaProvider();
    await expect(provider.canAnalyzeDream(userPlus, 'plus')).resolves.toBe(true);
    await expect(provider.canExploreDream({ dreamId: 12345 }, userPlus, 'plus')).resolves.toBe(true);
    await expect(provider.canSendChatMessage({ dreamId: heavy[0].id }, userPlus, 'plus')).resolves.toBe(false);
    const status = await provider.getQuotaStatus(userPlus, 'plus');
    expect(status.usage.analysis.limit).toBeNull();
    expect(status.usage.exploration.limit).toBeNull();
    expect(status.usage.messages.limit).toBe(100);
    expect(status.usage.image?.limit).toBeNull();
    expect(status.canGenerateImage).toBe(true);
  });
});
