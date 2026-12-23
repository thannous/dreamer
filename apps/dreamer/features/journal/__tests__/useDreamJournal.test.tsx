/**
 * @jest-environment jsdom
 */
import { renderHook, act, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import type {
  GuestDreamMigrationOwner,
  DreamAnalysis,
  DreamListReadResult,
  DreamMutation,
  PendingImageJob,
  QuotaStatus,
} from '@/apps/dreamer/core/types';
import { wasHttpRequestDispatched } from '@/shared/network/httpDispatch';
import { AiConsentWithdrawnError, GuestDreamLimitError } from '@/shared/network/errors';
import { QuotaError, QuotaErrorCode } from '@/apps/dreamer/features/quota/errors';
import { getDreamAnalysisFreshness, hashDreamTranscript } from '@/apps/dreamer/features/analysis/freshness';
import { markDreamNamed } from '@/apps/dreamer/core/dream/naming';
import { createDreamChatSend } from '@/apps/dreamer/features/chat/send';
import { IncompleteJournalAckError } from '../remote/errors';
import type { SyncMutationResult } from '../sync/contracts';

type AnyFunction = (...args: any[]) => any;
const typedJestFn = <T extends AnyFunction>() => jest.fn() as jest.MockedFunction<T>;
const loadedDreams = (value: DreamAnalysis[]): DreamListReadResult => ({ status: 'loaded', value });

// Hoist mock functions
const {
  mockGetDreamsMigrationSynced,
  mockGetSavedDreams,
  mockSaveDreams,
  mockGetCachedRemoteDreams,
  mockSaveCachedRemoteDreams,
  mockGetPendingDreamMutations,
  mockSavePendingDreamMutations,
  mockGetPendingImageJobs,
  mockSavePendingImageJobs,
  mockCreateDreamInSupabase,
  mockUpdateDreamInSupabase,
  mockDeleteDreamFromSupabase,
  mockFetchDreamFromSupabase,
  mockFetchDreamsFromSupabase,
  mockAnalyzeDreamText,
  mockSubmitDreamAnalysisJob,
  mockGetDreamAnalysisJobStatus,
  mockSubmitImageGenerationJob,
  mockGetImageGenerationJobStatus,
  mockGetQuotaStatus,
  mockInvalidateQuota,
  mockGetThumbnailUrl,
  mockIncrementLocalAnalysisCount,
  mockIncrementLocalImageCount,
  mockSyncWithServerCount,
  mockGuestDreamCounterState,
  mockUseAuth,
  mockGetAccessToken,
  mockMarkMockAnalysis,
  mockMarkMockImage,
  mockGetGuestDreamMigrationOwner,
  mockSetGuestDreamMigrationOwner,
} = ((factory: any) => factory())(() => ({
  mockGetDreamsMigrationSynced: typedJestFn<() => Promise<boolean>>(),
  mockGetSavedDreams: typedJestFn<() => Promise<DreamListReadResult>>(),
  mockSaveDreams: typedJestFn<(dreams: DreamAnalysis[]) => Promise<void>>(),
  mockGetCachedRemoteDreams: typedJestFn<(scope?: string | null) => Promise<DreamListReadResult>>(),
  mockSaveCachedRemoteDreams: typedJestFn<(dreams: DreamAnalysis[], scope?: string | null) => Promise<void>>(),
  mockGetPendingDreamMutations: typedJestFn<(scope?: string | null) => Promise<DreamMutation[]>>(),
  mockSavePendingDreamMutations: typedJestFn<(mutations: DreamMutation[], scope?: string | null) => Promise<void>>(),
  mockGetPendingImageJobs: typedJestFn<() => Promise<PendingImageJob[]>>(),
  mockSavePendingImageJobs: typedJestFn<(jobs: PendingImageJob[]) => Promise<void>>(),
  mockCreateDreamInSupabase: typedJestFn<(dream: DreamAnalysis, userId: string) => Promise<DreamAnalysis>>(),
  mockUpdateDreamInSupabase: typedJestFn<(dream: DreamAnalysis) => Promise<DreamAnalysis>>(),
  mockDeleteDreamFromSupabase: typedJestFn<(remoteId: number) => Promise<void>>(),
  mockFetchDreamFromSupabase: typedJestFn<(remoteId: number) => Promise<DreamAnalysis>>(),
  mockFetchDreamsFromSupabase: typedJestFn<() => Promise<DreamAnalysis[]>>(),
  mockAnalyzeDreamText:
    typedJestFn<(transcript: string, lang?: string, fingerprint?: string, context?: unknown) => Promise<unknown>>(),
  mockSubmitDreamAnalysisJob: typedJestFn<(request: unknown) => Promise<unknown>>(),
  mockGetDreamAnalysisJobStatus: typedJestFn<(jobId: string) => Promise<unknown>>(),
  mockSubmitImageGenerationJob: typedJestFn<(request: unknown) => Promise<unknown>>(),
  mockGetImageGenerationJobStatus: typedJestFn<(jobId: string) => Promise<unknown>>(),
  mockGetQuotaStatus: typedJestFn<(user: unknown, tier: string, target?: unknown) => Promise<QuotaStatus>>(),
  mockInvalidateQuota: typedJestFn<(user: unknown) => void>(),
  mockGetThumbnailUrl: typedJestFn<(url: string | undefined) => string | undefined>(),
  mockIncrementLocalAnalysisCount: typedJestFn<() => Promise<number>>(),
  mockIncrementLocalImageCount: typedJestFn<(claim?: { jobId?: string | null }) => Promise<number>>(),
  mockSyncWithServerCount: typedJestFn<(count: number, quotaType: 'analysis' | 'exploration' | 'image') => Promise<number>>(),
  mockGuestDreamCounterState: { count: 0, pending: null as string | null },
  mockUseAuth: typedJestFn<
    () => { user: { id: string; app_metadata?: Record<string, unknown> } | null; sessionReady: boolean }
  >(),
  mockGetAccessToken: typedJestFn<() => Promise<string | null>>(),
  mockMarkMockAnalysis: typedJestFn<() => Promise<number>>(),
  mockMarkMockImage: typedJestFn<(dream?: { id: number }) => Promise<number>>(),
  mockGetGuestDreamMigrationOwner: typedJestFn<() => Promise<GuestDreamMigrationOwner | null>>(),
  mockSetGuestDreamMigrationOwner: typedJestFn<(ownerUserId: GuestDreamMigrationOwner | null) => Promise<void>>(),
}));

const setSavedDreams = (value: DreamAnalysis[]) => mockGetSavedDreams.mockResolvedValue(loadedDreams(value));
const setCachedRemoteDreams = (value: DreamAnalysis[]) => mockGetCachedRemoteDreams.mockResolvedValue(loadedDreams(value));

let mockSubscriptionStatus: any = { tier: 'free' };
const mockEnvState = { analysisJobsEnabled: false, mockMode: false };
const mockNetworkState = {
  isInternetReachable: true as boolean | null,
  isConnected: true as boolean | null,
};

const mockGetCurrentNetworkState = jest.fn(async () => mockNetworkState);

// Mock dependencies
jest.mock('expo-network', () => ({
  useNetworkState: () => mockNetworkState,
  getNetworkStateAsync: () => mockGetCurrentNetworkState(),
}));

jest.mock('expo-localization', () => ({
  useLocales: () => [
    {
      languageTag: 'en-US',
      languageCode: 'en',
      regionCode: 'US',
      textDirection: 'ltr',
    },
  ],
  getLocales: () => [
    {
      languageTag: 'en-US',
      languageCode: 'en',
      regionCode: 'US',
      textDirection: 'ltr',
    },
  ],
}));

jest.mock('@/shared/platform/env', () => ({
  ...(jest.requireActual('@/shared/platform/env') as Record<string, unknown>),
  isMockModeEnabled: () => mockEnvState.mockMode,
  isAnalysisJobsEnabled: () => mockEnvState.analysisJobsEnabled,
}));

// Ensure EXPO_PUBLIC_MOCK_MODE is not set (to avoid mock mode being enabled)
((key: string, value: unknown) => { Object.defineProperty(globalThis, key, { configurable: true, writable: true, value }); })('process', {
  ...process,
  env: {
    ...process.env,
    EXPO_PUBLIC_MOCK_MODE: '',
    EXPO_PUBLIC_ANALYSIS_JOBS_ENABLED: '',
  },
});

// Mock AuthContext with hoisted mock function
jest.mock('@/shared/auth/AuthContext', () => ({
  useAuth: mockUseAuth,
}));

// Mock useSubscription
jest.mock('@/shared/subscription/useSubscription', () => ({
  useSubscription: () => {
    return {
      status: mockSubscriptionStatus,
      loading: false,
    };
  },
}));

// Mock storageService
jest.mock('@/apps/dreamer/features/journal/storage', () => ({
  getServerDreamCheckpoint: async () => [],
  saveServerDreamCheckpoint: async () => undefined,
  getDreamsMigrationSynced: mockGetDreamsMigrationSynced,
  setDreamsMigrationSynced: async () => undefined,
  getSavedDreams: mockGetSavedDreams,
  saveDreams: mockSaveDreams,
  getCachedRemoteDreams: mockGetCachedRemoteDreams,
  saveCachedRemoteDreams: mockSaveCachedRemoteDreams,
  getPendingDreamMutations: mockGetPendingDreamMutations,
  savePendingDreamMutations: mockSavePendingDreamMutations,
  getPendingImageJobs: mockGetPendingImageJobs,
  savePendingImageJobs: mockSavePendingImageJobs,
  getGuestDreamMigrationOwner: mockGetGuestDreamMigrationOwner,
  setGuestDreamMigrationOwner: mockSetGuestDreamMigrationOwner,
}));

// Without it, the queue sends each change through the single-dream functions.
type SyncBatch = (mutations: DreamMutation[]) => Promise<SyncMutationResult[]>;
const mockSyncBatch: { current?: SyncBatch } = {};

// Mock supabaseDreamService
jest.mock('../remote/supabaseDreamService', () => ({
  createDreamInSupabase: mockCreateDreamInSupabase,
  updateDreamInSupabase: mockUpdateDreamInSupabase,
  deleteDreamFromSupabase: mockDeleteDreamFromSupabase,
  get syncDreamMutationsInSupabase() { return mockSyncBatch.current; },
  fetchDreamFromSupabase: mockFetchDreamFromSupabase,
  fetchDreamFullPage: async () => ({ items: await mockFetchDreamsFromSupabase(), complete: true, nextCursor: null }),
  fetchDreamByClientRequestId: async (id: string) => (await mockFetchDreamsFromSupabase()).find((dream: DreamAnalysis) => dream.clientRequestId === id) ?? null,
}));

// Mock geminiService
jest.mock('@/apps/dreamer/features/analysis/ai', () => ({
  analyzeDream: mockAnalyzeDreamText,
  submitDreamAnalysisJob: mockSubmitDreamAnalysisJob,
  getDreamAnalysisJobStatus: mockGetDreamAnalysisJobStatus,
  submitImageGenerationJob: mockSubmitImageGenerationJob,
  getImageGenerationJobStatus: mockGetImageGenerationJobStatus,
}));

// Mock quotaService
jest.mock('@/apps/dreamer/features/quota/service', () => ({
  quotaService: {
    getQuotaStatus: mockGetQuotaStatus,
    invalidate: mockInvalidateQuota,
  },
}));

const mockRemoveRecallDraft = jest.fn(async (_dreamId: string) => {});
jest.mock('@/apps/dreamer/features/capture/recall/storage', () => ({
  remove: (dreamId: string) => mockRemoveRecallDraft(dreamId),
}));

// Mock imageUtils
jest.mock('@/apps/dreamer/core/dream/images', () => ({
  getThumbnailUrl: mockGetThumbnailUrl,
}));

jest.mock('@/shared/auth/auth', () => ({
  getAccessToken: mockGetAccessToken,
}));

// Mock GuestAnalysisCounter
jest.mock('@/apps/dreamer/features/quota/providers/GuestAnalysisCounter', () => ({
  incrementLocalAnalysisCount: mockIncrementLocalAnalysisCount,
  incrementLocalImageCount: mockIncrementLocalImageCount,
  syncWithServerCount: mockSyncWithServerCount,
}));

jest.mock('@/apps/dreamer/features/quota/providers/MockQuotaEventStore', () => ({
  markMockAnalysis: mockMarkMockAnalysis,
  markMockImage: mockMarkMockImage,
}));

// Mock GuestDreamCounter (avoid persisting between tests)
const mockGetGuestRecordedDreamCount = typedJestFn<(currentDreamCount: number) => Promise<number>>();
const mockReserveGuestDreamRecording = typedJestFn<(dream: DreamAnalysis, currentDreamCount: number, limit: number) => Promise<void>>();
const mockCommitGuestDreamRecording = typedJestFn<(dream: DreamAnalysis) => Promise<void>>();
const mockPreserveGuestDreamRecordingCountBeforeDeletion = typedJestFn<(currentDreamCount: number) => Promise<void>>();
const mockReconcilePendingGuestDreamRecording = typedJestFn<() => Promise<'saved' | 'absent' | 'none'>>();

jest.mock('@/apps/dreamer/features/quota/providers/GuestDreamCounter', () => ({
  reserveGuestDreamRecording: mockReserveGuestDreamRecording,
  commitGuestDreamRecording: mockCommitGuestDreamRecording,
  preserveGuestDreamRecordingCountBeforeDeletion: mockPreserveGuestDreamRecordingCountBeforeDeletion,
  reconcilePendingGuestDreamRecording: mockReconcilePendingGuestDreamRecording,
  getGuestRecordedDreamCount: mockGetGuestRecordedDreamCount,
  withGuestDreamRecordingLock: async (fn: () => Promise<unknown>) => fn(),
}));

// Mock logger
jest.mock('@/shared/platform/logger', () => {
  const scopedLogger = {
    debug: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    log: jest.fn(),
  };
  return {
    logger: scopedLogger,
    createScopedLogger: jest.fn(() => scopedLogger),
  };
});

jest.mock('@/shared/analytics/productAnalytics', () => ({
  setProductAnalyticsLocale: jest.fn(),
}));

// Import after mocks
const { useDreamJournal } = require('../useDreamJournal');
const { mapDreamToSyncPayload, mapRowToDream } = require('../remote/dreamMapper') as typeof import('../remote/dreamMapper');
const { createJournalMutationTransport } = require('../remote/mutationTransport') as typeof import('../remote/mutationTransport');

const buildDream = (overrides: Partial<DreamAnalysis> = {}): DreamAnalysis => ({
  id: Date.now(),
  transcript: 'Test dream transcript',
  title: 'Test Dream',
  interpretation: 'Test interpretation',
  shareableQuote: 'Test quote',
  imageUrl: 'https://example.com/image.jpg',
  thumbnailUrl: 'https://example.com/thumb.jpg',
  dreamType: 'Symbolic Dream',
  theme: 'surreal',
  chatHistory: [],
  isAnalyzed: true,
  analyzedAt: Date.now(),
  analysisStatus: 'done',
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

// Helper to set mock user for tests
const setMockUser = (user: { id: string; app_metadata?: Record<string, unknown> } | null) => {
  mockUseAuth.mockReturnValue({ user, sessionReady: Boolean(user) });
};

const FAST_WAIT_OPTIONS = { interval: 1 } as const;

const renderLoadedDreamJournal = async () => {
  const hook = renderHook(() => useDreamJournal());

  await waitFor(() => {
    expect(hook.result.current.loaded).toBe(true);
  }, FAST_WAIT_OPTIONS);

  return hook;
};

const resolveLatest = (dreams: DreamAnalysis[], id: number): DreamAnalysis =>
  dreams.find((dream) => dream.id === id)!;

describe('useDreamJournal', () => {
  describe('cold-cache remote detail', () => {
    it('persists only the requested full detail before exhaustive loading finishes', async () => {
      setMockUser({ id: 'user-1' });
      mockFetchDreamsFromSupabase.mockImplementation(() => new Promise(() => {}));
      const detail = buildDream({ remoteId: 101, transcript: 'Original '.repeat(1000) });
      mockFetchDreamFromSupabase.mockResolvedValue(detail);
      const { result, unmount } = renderHook(() => useDreamJournal());
      await waitFor(() => expect(result.current.remotePreviewAllowed).toBe(true));
      await act(async () => {
        expect(await result.current.loadRemoteDreamForPreview(101)).toEqual(detail);
      });
      expect(mockFetchDreamFromSupabase).toHaveBeenCalledWith(101, 'user-1');
      expect(result.current.dreams[0].transcript).toBe(detail.transcript);
      expect(result.current.remotePreviewAllowed).toBe(false);
      expect(result.current.completeness.status).not.toBe('complete');
      unmount();
    });

    it('rejects an in-flight detail when another local write invalidates previews', async () => {
      setMockUser({ id: 'user-1' });
      mockFetchDreamsFromSupabase.mockImplementation(() => new Promise(() => {}));
      let resolveDetail!: (dream: DreamAnalysis) => void;
      mockFetchDreamFromSupabase.mockImplementation(() => new Promise(resolve => { resolveDetail = resolve; }));
      const { result, unmount } = renderHook(() => useDreamJournal());
      await waitFor(() => expect(result.current.remotePreviewAllowed).toBe(true));
      const opening = result.current.loadRemoteDreamForPreview(101);
      const rejected = expect(opening).rejects.toThrow('invalidated');
      const other = buildDream({ id: 100, remoteId: 102 });
      await act(async () => { await result.current.applyServerDreamState(other); });
      await act(async () => { resolveDetail(buildDream({ remoteId: 101 })); await rejected; });
      expect(result.current.dreams.map((dream: DreamAnalysis) => dream.remoteId)).toEqual([102]);
      unmount();
    });

    it('never inserts the previous account detail after an account change', async () => {
      setMockUser({ id: 'user-1' });
      mockFetchDreamsFromSupabase.mockImplementation(() => new Promise(() => {}));
      let resolveDetail!: (dream: DreamAnalysis) => void;
      mockFetchDreamFromSupabase.mockImplementation(() => new Promise(resolve => { resolveDetail = resolve; }));
      const { result, rerender, unmount } = renderHook(() => useDreamJournal());
      await waitFor(() => expect(result.current.remotePreviewAllowed).toBe(true));
      const opening = result.current.loadRemoteDreamForPreview(101);
      const rejected = expect(opening).rejects.toThrow('scope changed');
      setMockUser({ id: 'user-2' });
      rerender();
      await act(async () => { resolveDetail(buildDream({ remoteId: 101 })); await rejected; });
      expect(result.current.dreams).toEqual([]);
      expect(mockSaveCachedRemoteDreams).not.toHaveBeenCalled();
      unmount();
    });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetDreamsMigrationSynced.mockResolvedValue(true);
    mockSubscriptionStatus = { tier: 'free' };
    mockEnvState.analysisJobsEnabled = false;
    mockEnvState.mockMode = false;
    setMockUser(null);
    mockGuestDreamCounterState.count = 0;
    mockGuestDreamCounterState.pending = null;
    mockNetworkState.isInternetReachable = true;
    mockNetworkState.isConnected = true;
    mockGetCurrentNetworkState.mockImplementation(async () => mockNetworkState);
    mockGetGuestRecordedDreamCount.mockImplementation(async (count) => Math.max(mockGuestDreamCounterState.count, count));
    mockReserveGuestDreamRecording.mockImplementation(async (dream, count, limit) => {
      const used = Math.max(mockGuestDreamCounterState.count, count);
      if (used >= limit) throw new GuestDreamLimitError();
      mockGuestDreamCounterState.count = used + 1;
      mockGuestDreamCounterState.pending = dream.clientRequestId ?? `local:${dream.id}`;
    });
    mockCommitGuestDreamRecording.mockImplementation(async (dream) => {
      if (mockGuestDreamCounterState.pending === (dream.clientRequestId ?? `local:${dream.id}`)) {
        mockGuestDreamCounterState.pending = null;
      }
    });
    mockPreserveGuestDreamRecordingCountBeforeDeletion.mockImplementation(async (count) => {
      mockGuestDreamCounterState.count = Math.max(mockGuestDreamCounterState.count, count);
    });
    mockReconcilePendingGuestDreamRecording.mockImplementation(async () => {
      if (!mockGuestDreamCounterState.pending) return 'none';
      mockGuestDreamCounterState.count -= 1;
      mockGuestDreamCounterState.pending = null;
      return 'absent';
    });
    process.env.EXPO_PUBLIC_ANALYSIS_JOBS_ENABLED = '';
    setSavedDreams([]);
    mockSaveDreams.mockResolvedValue(undefined);
    setCachedRemoteDreams([]);
    mockSaveCachedRemoteDreams.mockResolvedValue(undefined);
    mockGetPendingDreamMutations.mockResolvedValue([]);
    mockSavePendingDreamMutations.mockResolvedValue(undefined);
    mockGetPendingImageJobs.mockResolvedValue([]);
    mockSavePendingImageJobs.mockResolvedValue(undefined);
    mockFetchDreamsFromSupabase.mockResolvedValue([]);
    mockFetchDreamFromSupabase.mockResolvedValue(buildDream({ remoteId: 101 }));
    mockGetThumbnailUrl.mockImplementation((url: string | undefined) => url ? `${url}-thumb` : undefined);
    mockIncrementLocalAnalysisCount.mockResolvedValue(1);
    mockIncrementLocalImageCount.mockResolvedValue(1);
    mockSyncWithServerCount.mockResolvedValue(1);
    mockGetAccessToken.mockResolvedValue('test-token');
    mockMarkMockAnalysis.mockResolvedValue(1);
    mockMarkMockImage.mockResolvedValue(1);
    mockGetGuestDreamMigrationOwner.mockResolvedValue(null);
    mockSetGuestDreamMigrationOwner.mockResolvedValue(undefined);
    mockSubmitImageGenerationJob.mockResolvedValue({
      jobId: 'job-1',
      status: 'queued',
      clientRequestId: 'image-job-request-1',
    });
    mockGetImageGenerationJobStatus.mockResolvedValue({
      jobId: 'job-1',
      status: 'queued',
      clientRequestId: 'image-job-request-1',
    });
    mockSubmitDreamAnalysisJob.mockResolvedValue({
      jobId: 'analysis-job-1',
      status: 'queued',
      clientRequestId: 'analysis-request-1',
    });
    mockGetDreamAnalysisJobStatus.mockResolvedValue({
      jobId: 'analysis-job-1',
      status: 'succeeded',
      clientRequestId: 'analysis-request-1',
      resultPayload: { dreamId: 101 },
    });
    mockGetQuotaStatus.mockResolvedValue(buildQuotaStatus());
  });

  describe('initialization and loading', () => {

    it('falls back to cached dreams when remote fetch fails', async () => {
      setMockUser({ id: 'user-1' });
      const cachedDreams = [buildDream({ id: 1, title: 'Cached before the outage' })];
      mockFetchDreamsFromSupabase.mockRejectedValue(new Error('Network error'));
      mockGetCachedRemoteDreams.mockImplementation(async (scope?: string | null) =>
        loadedDreams(scope === 'user:user-1' ? cachedDreams : []));

      const { result } = await renderLoadedDreamJournal();

      await waitFor(() => {
        expect(result.current.refreshState).toEqual({ status: 'error' });
      }, FAST_WAIT_OPTIONS);
      expect(result.current.dreams).toEqual([
        expect.objectContaining({ id: 1, title: 'Cached before the outage' }),
      ]);
    });

    it('applies pending mutations on top of remote dreams', async () => {
      setMockUser({ id: 'user-1' });
      const remoteDreams = [buildDream({ id: 1, remoteId: 101 })];
      const pendingMutations: DreamMutation[] = [
        legacyMutation({
          id: 'mut-1',
          type: 'create',
          createdAt: Date.now(),
          dream: buildDream({ id: 2 }),
        }),
      ];

      mockFetchDreamsFromSupabase.mockResolvedValue(remoteDreams);
      mockGetPendingDreamMutations.mockResolvedValue(pendingMutations);

      const { result } = await renderLoadedDreamJournal();

      expect(result.current.dreams).toHaveLength(2);
      expect(result.current.dreams.some((d: DreamAnalysis) => d.id === 2)).toBe(true);
    });

    it('does not carry account A queue data into account B while B storage is still loading', async () => {
      setMockUser({ id: 'user-a' });
      mockNetworkState.isInternetReachable = false;
      mockNetworkState.isConnected = false;
      const hook = await renderLoadedDreamJournal();
      const dreamA = buildDream({ id: 301, clientRequestId: 'account-a-301' });

      await act(async () => {
        await hook.result.current.addDream(dreamA);
      });
      expect(mockSavePendingDreamMutations).toHaveBeenCalledWith(
        expect.arrayContaining([expect.objectContaining({ userScope: 'user:user-a' })]),
        'user:user-a'
      );
      mockSavePendingDreamMutations.mockClear();

      let resolveBMutations!: (mutations: DreamMutation[]) => void;
      let resolveBCache!: (result: DreamListReadResult) => void;
      mockGetPendingDreamMutations.mockImplementation((scope: string | null | undefined) =>
        scope === 'user:user-b'
          ? new Promise((resolve) => {
              resolveBMutations = resolve;
            })
          : Promise.resolve([])
      );
      mockGetCachedRemoteDreams.mockImplementation((scope: string | null | undefined) =>
        scope === 'user:user-b'
          ? new Promise((resolve) => {
              resolveBCache = resolve;
            })
          : Promise.resolve(loadedDreams([]))
      );
      setMockUser({ id: 'user-b' });
      hook.rerender();

      expect(hook.result.current.dreams).toEqual([]);
      expect(hook.result.current.loaded).toBe(false);
      expect(mockSavePendingDreamMutations).not.toHaveBeenCalled();

      const dreamB = buildDream({ id: 302, clientRequestId: 'account-b-302' });
      resolveBMutations([
        legacyMutation({
          id: 'mutation-b-302',
          type: 'create',
          dream: dreamB,
          createdAt: 302,
        }),
      ]);
      resolveBCache(loadedDreams([]));

      await waitFor(() => {
        expect(hook.result.current.loaded).toBe(true);
      }, FAST_WAIT_OPTIONS);
      await waitFor(() => {
        expect(hook.result.current.dreams).toEqual([
          expect.objectContaining({ id: 302, clientRequestId: 'account-b-302' }),
        ]);
      }, FAST_WAIT_OPTIONS);
      expect(mockSavePendingDreamMutations).not.toHaveBeenCalledWith(
        expect.arrayContaining([expect.objectContaining({ userScope: 'user:user-a' })]),
        'user:user-b'
      );
    });

    it('normalizes dream images with thumbnails', async () => {
      const dreamWithImage = buildDream({
        id: 1,
        imageUrl: 'https://example.com/image.jpg',
        thumbnailUrl: undefined,
      });
      setSavedDreams([dreamWithImage]);

      const { result } = await renderLoadedDreamJournal();

      const dream = result.current.dreams[0];
      expect(dream.thumbnailUrl).toBe('https://example.com/image.jpg-thumb');
      expect(mockGetThumbnailUrl).toHaveBeenCalledWith('https://example.com/image.jpg');
    });
  });

  describe('addDream - local mode', () => {
    it('does not persist a new guest dream if its quota reservation fails', async () => {
      const { DreamPersistenceError } = require('../storage/storageRead');
      mockReserveGuestDreamRecording.mockRejectedValueOnce(new Error('storage full'));
      const { result } = await renderLoadedDreamJournal();
      await act(async () => {
        await expect(result.current.addDream(buildDream({ id: 1 }))).rejects.toBeInstanceOf(DreamPersistenceError);
      });
      expect(mockSaveDreams).not.toHaveBeenCalled();
      expect(result.current.dreams).toHaveLength(0);
    });

    it('releases a failed new save without leaving an unsaved journal row', async () => {
      const { DreamPersistenceError } = require('../storage/storageRead');
      mockSaveDreams.mockRejectedValueOnce(new Error('storage full'));
      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await expect(result.current.addDream(buildDream({ id: 1 }))).rejects.toBeInstanceOf(DreamPersistenceError);
      });
      expect(result.current.dreams).toHaveLength(0);
      expect(mockGuestDreamCounterState.count).toBe(0);

      await act(async () => {
        await result.current.addDream(buildDream({ id: 2 }));
      });
      expect(result.current.dreams.map((dream: DreamAnalysis) => dream.id)).toEqual([2]);
      expect(mockGuestDreamCounterState.count).toBe(1);
    });

    it('keeps the slot and saved dream when the writer rejects after a durable write', async () => {
      mockSaveDreams.mockImplementationOnce(async (dreams: DreamAnalysis[]) => {
        setSavedDreams(dreams);
        throw new Error('write acknowledgement lost');
      });
      mockReconcilePendingGuestDreamRecording.mockResolvedValueOnce('saved');
      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.addDream(buildDream({ id: 1 }));
      });
      expect(result.current.dreams.map((dream: DreamAnalysis) => dream.id)).toEqual([1]);
      expect(mockGuestDreamCounterState.count).toBe(1);
    });

    it('keeps the draft and retries a confirmed save without another slot if reload fails', async () => {
      const { DreamPersistenceError } = require('../storage/storageRead');
      const draft = buildDream({ id: 1, clientRequestId: 'capture-1' });
      const { result } = await renderLoadedDreamJournal();
      let savedDreams: DreamAnalysis[] = [];
      let postWriteReads = 0;
      mockGetSavedDreams.mockImplementation(async () => {
        if (savedDreams.length > 0 && ++postWriteReads === 1) return { status: 'error' };
        return loadedDreams(savedDreams);
      });
      mockSaveDreams.mockImplementationOnce(async (dreams: DreamAnalysis[]) => {
        savedDreams = dreams;
        throw new Error('write acknowledgement lost');
      });
      mockReconcilePendingGuestDreamRecording.mockResolvedValueOnce('saved');

      await act(async () => {
        await expect(result.current.addDream(draft)).rejects.toBeInstanceOf(DreamPersistenceError);
      });
      expect(result.current.dreams).toHaveLength(0);
      expect(mockGuestDreamCounterState.count).toBe(1);

      await act(async () => {
        await result.current.addDream(draft);
      });
      expect(result.current.dreams.map((dream: DreamAnalysis) => dream.id)).toEqual([1]);
      expect(mockReserveGuestDreamRecording).toHaveBeenCalledTimes(1);
      expect(mockGuestDreamCounterState.count).toBe(1);

      await act(async () => { await result.current.toggleFavorite(1); });
      expect(result.current.dreams[0].isFavorite).toBe(true);
    });

    it('waits for quota reconciliation before persisting a concurrent guest edit', async () => {
      const { DreamPersistenceError } = require('../storage/storageRead');
      setSavedDreams([buildDream({ id: 1, isFavorite: false })]);
      const { result } = await renderLoadedDreamJournal();
      let rejectFirstWrite!: (error: Error) => void;
      mockSaveDreams.mockImplementationOnce(() => new Promise<void>((_resolve, reject) => {
        rejectFirstWrite = reject;
      }));
      const reconcileNormally = mockReconcilePendingGuestDreamRecording.getMockImplementation()!;
      let finishReconcile!: () => void;
      const reconcileGate = new Promise<void>((resolve) => { finishReconcile = resolve; });
      mockReconcilePendingGuestDreamRecording.mockImplementationOnce(async () => {
        await reconcileGate;
        return reconcileNormally();
      });

      let adding!: Promise<DreamAnalysis>;
      await act(async () => {
        adding = result.current.addDream(buildDream({ id: 2 }));
        await Promise.resolve();
      });
      await waitFor(() => expect(mockSaveDreams).toHaveBeenCalledTimes(1));

      let favoriting!: Promise<void>;
      await act(async () => {
        favoriting = result.current.toggleFavorite(1);
        await Promise.resolve();
      });
      expect(mockSaveDreams).toHaveBeenCalledTimes(1);

      // The old verifier could fail here, wake the rebasing edit, then release
      // the quota slot after a second read reported the new dream absent.
      const readSavedDreams = mockGetSavedDreams.getMockImplementation()!;
      let failVerificationRead = true;
      mockGetSavedDreams.mockImplementation(async () => {
        if (failVerificationRead) {
          failVerificationRead = false;
          return { status: 'error' };
        }
        return readSavedDreams();
      });
      const rejectedAdd = expect(adding).rejects.toBeInstanceOf(DreamPersistenceError);
      act(() => { rejectFirstWrite(new Error('write acknowledgement lost')); });
      await waitFor(() => expect(mockReconcilePendingGuestDreamRecording).toHaveBeenCalledTimes(1));
      expect(mockSaveDreams).toHaveBeenCalledTimes(1);
      await act(async () => { finishReconcile(); await Promise.all([rejectedAdd, favoriting]); });

      expect(mockGuestDreamCounterState.count).toBe(1);
      expect(result.current.dreams.map((dream: DreamAnalysis) => dream.id)).toEqual([1]);
      expect(result.current.dreams[0].isFavorite).toBe(true);
      expect(mockSaveDreams).toHaveBeenLastCalledWith([
        expect.objectContaining({ id: 1, isFavorite: true }),
      ]);
    });

    it('blocks a concurrent edit after an unreadable reconciliation until a fresh journal reload', async () => {
      const { DreamPersistenceError } = require('../storage/storageRead');
      setSavedDreams([buildDream({ id: 1, isFavorite: false })]);
      const { result } = await renderLoadedDreamJournal();
      let rejectFirstWrite!: (error: Error) => void;
      mockSaveDreams.mockImplementationOnce(() => new Promise<void>((_resolve, reject) => {
        rejectFirstWrite = reject;
      }));
      mockReconcilePendingGuestDreamRecording.mockRejectedValueOnce(new Error('journal unreadable'));

      let adding!: Promise<DreamAnalysis>;
      await act(async () => {
        adding = result.current.addDream(buildDream({ id: 2 }));
        await Promise.resolve();
      });
      await waitFor(() => expect(mockSaveDreams).toHaveBeenCalledTimes(1));

      let favoriting!: Promise<void>;
      await act(async () => {
        favoriting = result.current.toggleFavorite(1);
        await Promise.resolve();
      });
      const rejectedAdd = expect(adding).rejects.toBeInstanceOf(DreamPersistenceError);
      const rejectedEdit = expect(favoriting).rejects.toBeInstanceOf(DreamPersistenceError);
      await act(async () => {
        rejectFirstWrite(new Error('write acknowledgement lost'));
        await Promise.all([rejectedAdd, rejectedEdit]);
      });
      expect(mockSaveDreams).toHaveBeenCalledTimes(1);
      expect(mockGuestDreamCounterState.count).toBe(2);

      await act(async () => { await result.current.reloadDreams(); });
      await act(async () => { await result.current.toggleFavorite(1); });
      expect(mockSaveDreams).toHaveBeenLastCalledWith([
        expect.objectContaining({ id: 1, isFavorite: true }),
      ]);
    });

    it('rebases a concurrent edit after a durable guest write loses its acknowledgement', async () => {
      setSavedDreams([buildDream({ id: 1, isFavorite: false })]);
      const { result } = await renderLoadedDreamJournal();
      let finishFirstWrite!: () => void;
      const firstWriteGate = new Promise<void>((resolve) => { finishFirstWrite = resolve; });
      mockSaveDreams.mockImplementation(async (dreams: DreamAnalysis[]) => { setSavedDreams(dreams); });
      mockSaveDreams.mockImplementationOnce(async (dreams: DreamAnalysis[]) => {
        await firstWriteGate;
        setSavedDreams(dreams);
        throw new Error('write acknowledgement lost');
      });
      mockReconcilePendingGuestDreamRecording.mockImplementationOnce(async () => {
        mockGuestDreamCounterState.pending = null;
        return 'saved';
      });

      let adding!: Promise<DreamAnalysis>;
      await act(async () => {
        adding = result.current.addDream(buildDream({ id: 2 }));
        await Promise.resolve();
      });
      await waitFor(() => expect(mockSaveDreams).toHaveBeenCalledTimes(1));

      let favoriting!: Promise<void>;
      await act(async () => {
        favoriting = result.current.toggleFavorite(1);
        await Promise.resolve();
      });
      expect(mockSaveDreams).toHaveBeenCalledTimes(1);

      await act(async () => {
        finishFirstWrite();
        await Promise.all([adding, favoriting]);
      });
      expect(result.current.dreams.map((dream: DreamAnalysis) => dream.id)).toEqual([2, 1]);
      expect(result.current.dreams.find((dream: DreamAnalysis) => dream.id === 1)?.isFavorite).toBe(true);
      expect(mockGuestDreamCounterState.count).toBe(2);
      expect(mockSaveDreams).toHaveBeenLastCalledWith(expect.arrayContaining([
        expect.objectContaining({ id: 1, isFavorite: true }),
        expect.objectContaining({ id: 2 }),
      ]));
    });

    it('uses the latest journal after a concurrent edit finishes during quota reservation', async () => {
      setSavedDreams([buildDream({ id: 1, isFavorite: false })]);
      const { result } = await renderLoadedDreamJournal();
      const normalReserve = mockReserveGuestDreamRecording.getMockImplementation()!;
      let finishReservation!: () => void;
      const reservationGate = new Promise<void>((resolve) => { finishReservation = resolve; });
      mockReserveGuestDreamRecording.mockImplementationOnce(async (dream, count, limit) => {
        await reservationGate;
        await normalReserve(dream, count, limit);
      });

      let adding!: Promise<DreamAnalysis>;
      await act(async () => {
        adding = result.current.addDream(buildDream({ id: 2 }));
        await Promise.resolve();
      });
      await waitFor(() => expect(mockReserveGuestDreamRecording).toHaveBeenCalledTimes(1));
      await act(async () => { await result.current.toggleFavorite(1); });

      await act(async () => {
        finishReservation();
        await adding;
      });
      expect(result.current.dreams.map((dream: DreamAnalysis) => dream.id)).toEqual([2, 1]);
      expect(result.current.dreams.find((dream: DreamAnalysis) => dream.id === 1)?.isFavorite).toBe(true);
      expect(mockSaveDreams).toHaveBeenLastCalledWith(expect.arrayContaining([
        expect.objectContaining({ id: 1, isFavorite: true }),
        expect.objectContaining({ id: 2 }),
      ]));
    });

    it('keeps a new dream when another guest journal edit starts during its write', async () => {
      setSavedDreams([buildDream({ id: 1, isFavorite: false })]);
      const { result } = await renderLoadedDreamJournal();
      let finishFirstWrite!: () => void;
      mockSaveDreams.mockImplementationOnce(() => new Promise<void>((resolve) => {
        finishFirstWrite = resolve;
      }));

      let adding!: Promise<DreamAnalysis>;
      await act(async () => {
        adding = result.current.addDream(buildDream({ id: 2 }));
        await Promise.resolve();
      });
      await waitFor(() => expect(mockSaveDreams).toHaveBeenCalledTimes(1));

      let favoriting!: Promise<void>;
      await act(async () => {
        favoriting = result.current.toggleFavorite(1);
        await Promise.resolve();
      });
      expect(mockSaveDreams).toHaveBeenCalledTimes(1);

      await act(async () => {
        finishFirstWrite();
        await Promise.all([adding, favoriting]);
      });
      expect(result.current.dreams.map((dream: DreamAnalysis) => dream.id)).toEqual([2, 1]);
      expect(result.current.dreams.find((dream: DreamAnalysis) => dream.id === 1)?.isFavorite).toBe(true);
      expect(mockSaveDreams).toHaveBeenLastCalledWith(expect.arrayContaining([
        expect.objectContaining({ id: 1, isFavorite: true }),
        expect.objectContaining({ id: 2 }),
      ]));
      expect(mockGuestDreamCounterState.count).toBe(2);
    });

    it('sorts dreams by id descending', async () => {
      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.addDream(buildDream({ id: 1 }));
      });

      await act(async () => {
        await result.current.addDream(buildDream({ id: 3 }));
      });

      await act(async () => {
        await result.current.addDream(buildDream({ id: 2 }));
      });

      expect(result.current.dreams.map((d: DreamAnalysis) => d.id)).toEqual([3, 2, 1]);
    });

    it('allows five cumulative guest recordings, then protects the sixth without writing it', async () => {
      const { GuestDreamLimitError } = require('@/shared/network/errors');
      const { result } = await renderLoadedDreamJournal();
      for (let id = 1; id <= 5; id += 1) {
        await act(async () => { await result.current.addDream(buildDream({ id })); });
      }
      expect(result.current.dreams).toHaveLength(5);
      expect(mockGuestDreamCounterState.count).toBe(5);
      const writes = mockSaveDreams.mock.calls.length;
      await act(async () => {
        await expect(result.current.addDream(buildDream({ id: 6 }))).rejects.toBeInstanceOf(GuestDreamLimitError);
      });
      expect(mockSaveDreams).toHaveBeenCalledTimes(writes);
      expect(result.current.dreams).toHaveLength(5);
    });

    it('does not restore a guest recording after deletion and permits retry of an existing identity', async () => {
      const { GuestDreamLimitError } = require('@/shared/network/errors');
      const { result } = await renderLoadedDreamJournal();
      for (let id = 1; id <= 5; id += 1) {
        await act(async () => { await result.current.addDream(buildDream({ id })); });
      }
      await act(async () => { await result.current.addDream({ ...result.current.dreams.find((d: DreamAnalysis) => d.id === 5)!, title: 'Updated' }); });
      expect(mockGuestDreamCounterState.count).toBe(5);
      mockRemoveRecallDraft.mockClear();
      await act(async () => { await result.current.deleteDream(5); });
      expect(mockRemoveRecallDraft).toHaveBeenCalledTimes(1);
      await act(async () => {
        await expect(result.current.addDream(buildDream({ id: 6 }))).rejects.toBeInstanceOf(GuestDreamLimitError);
      });
      expect(result.current.dreams).toHaveLength(4);
    });

    it('seeds a legacy guest undercount before deleting the fifth saved dream', async () => {
      const { GuestDreamLimitError } = require('@/shared/network/errors');
      mockGuestDreamCounterState.count = 4;
      setSavedDreams([1, 2, 3, 4, 5].map((id) => buildDream({ id })));
      const { result } = await renderLoadedDreamJournal();

      await act(async () => { await result.current.deleteDream(5); });
      expect(mockPreserveGuestDreamRecordingCountBeforeDeletion).toHaveBeenCalledWith(5);
      expect(mockGuestDreamCounterState.count).toBe(5);
      await act(async () => {
        await expect(result.current.addDream(buildDream({ id: 6 }))).rejects.toBeInstanceOf(GuestDreamLimitError);
      });
      expect(result.current.dreams).toHaveLength(4);
    });

    it('keeps prior dreams readable when an older guest has already exceeded the new limit', async () => {
      const { GuestDreamLimitError } = require('@/shared/network/errors');
      mockGuestDreamCounterState.count = 9;
      setSavedDreams([buildDream({ id: 1 })]);
      const { result } = await renderLoadedDreamJournal();
      expect(result.current.dreams).toHaveLength(1);
      await act(async () => {
        await expect(result.current.addDream(buildDream({ id: 2 }))).rejects.toBeInstanceOf(GuestDreamLimitError);
      });
      expect(result.current.dreams).toHaveLength(1);
    });

  });

  describe('addDream - remote mode', () => {
    beforeEach(() => {
      setMockUser({ id: 'user-1' });
    });

    it('persists a 10000-character transcript locally and passes it unchanged to remote create', async () => {
      const longTranscript = 'a'.repeat(10_000);
      const remoteDream = buildDream({ id: 1, remoteId: 101, transcript: longTranscript });
      mockCreateDreamInSupabase.mockResolvedValue(remoteDream);

      const { result } = await renderLoadedDreamJournal();
      const newDream = buildDream({ id: 1, transcript: longTranscript });

      await act(async () => {
        const saved = await result.current.addDream(newDream);
        expect(saved.transcript).toBe(longTranscript);
        expect(saved.transcript).toHaveLength(10_000);
      });

      expect(result.current.dreams[0].transcript).toBe(longTranscript);
      expect(mockSaveCachedRemoteDreams).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ id: 1, transcript: longTranscript }),
        ]),
        'user:user-1'
      );
      expect(mockSavePendingDreamMutations).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            operation: 'create',
            payload: expect.objectContaining({
              dream: expect.objectContaining({ id: 1, transcript: longTranscript }),
            }),
          }),
        ]),
        'user:user-1'
      );

      await waitFor(() => {
        expect(mockCreateDreamInSupabase).toHaveBeenCalledWith(
          expect.objectContaining({ id: 1, transcript: longTranscript }),
          'user-1'
        );
      }, FAST_WAIT_OPTIONS);
    });

    it('persists locally before creating the authenticated dream in Supabase', async () => {
      const remoteDream = buildDream({ id: 1, remoteId: 101 });
      let resolveRemoteCreate: ((dream: DreamAnalysis) => void) | undefined;
      mockCreateDreamInSupabase.mockImplementationOnce(
        () => new Promise((resolve) => {
          resolveRemoteCreate = resolve;
        })
      );

      const { result } = await renderLoadedDreamJournal();

      const newDream = buildDream({ id: 1 });
      let savedDream: DreamAnalysis | undefined;

      await act(async () => {
        savedDream = await result.current.addDream(newDream);
      });

      expect(savedDream).toEqual(expect.objectContaining({ id: 1, pendingSync: true }));
      expect(savedDream?.remoteId).toBeUndefined();

      await waitFor(() => {
        expect(mockCreateDreamInSupabase).toHaveBeenCalledWith(
          expect.objectContaining({ id: 1 }),
          'user-1'
        );
      }, FAST_WAIT_OPTIONS);

      await act(async () => {
        resolveRemoteCreate?.(remoteDream);
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(result.current.dreams[0].remoteId).toBe(101);
      }, FAST_WAIT_OPTIONS);
    });

    it('preserves remembered dream metadata when the remote create response omits memory', async () => {
      const memory: NonNullable<DreamAnalysis['memory']> = {
        version: 1,
        origin: 'remembered',
        anchorDream: true,
        dejaVu: true,
        rememberedKind: 'recurring',
        approximatePeriod: 'childhood',
        strongestFragment: 'place',
        createdFrom: 'onboarding',
        createdFromOnboarding: true,
      };
      const remoteDream = buildDream({ id: 1, remoteId: 101, memory: undefined });
      mockCreateDreamInSupabase.mockResolvedValue(remoteDream);

      const { result } = await renderLoadedDreamJournal();

      const newDream = buildDream({ id: 1, memory });

      await act(async () => {
        const saved = await result.current.addDream(newDream);
        expect(saved.memory).toEqual(memory);
      });

      await waitFor(() => {
        expect(result.current.dreams[0].memory).toEqual(memory);
      }, FAST_WAIT_OPTIONS);
    });

    it('queues dream when Supabase create fails', async () => {
      mockCreateDreamInSupabase.mockRejectedValue(new Error('Network error'));

      const { result } = await renderLoadedDreamJournal();

      const newDream = buildDream({ id: 1 });

      await act(async () => {
        const saved = await result.current.addDream(newDream);
        expect(saved.pendingSync).toBe(true);
      });

      expect(mockSavePendingDreamMutations).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            type: 'create',
            dream: expect.objectContaining({ id: 1, pendingSync: true }),
          }),
        ]),
        'user:user-1'
      );
    });

    it('replays a 10000-character offline create and keeps it after server reopen', async () => {
      const longTranscript = 'a'.repeat(10_000);
      const localDream = buildDream({
        id: 77,
        clientRequestId: 'offline-10k-create',
        transcript: longTranscript,
      });
      mockNetworkState.isInternetReachable = false;
      mockNetworkState.isConnected = false;
      mockCreateDreamInSupabase.mockImplementation(async (dream: DreamAnalysis) => ({
        ...dream,
        remoteId: 777,
        transcript: dream.transcript,
      }));

      const { result, rerender, unmount } = await renderLoadedDreamJournal();

      await act(async () => {
        const saved = await result.current.addDream(localDream);
        expect(saved.transcript).toHaveLength(10_000);
        expect(saved.pendingSync).toBe(true);
      });

      expect(mockCreateDreamInSupabase).not.toHaveBeenCalled();
      const queuedMutations = mockSavePendingDreamMutations.mock.calls.at(-1)?.[0] as DreamMutation[];
      expect(queuedMutations).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            operation: 'create',
            clientRequestId: 'offline-10k-create',
            payload: expect.objectContaining({
              dream: expect.objectContaining({
                id: 77,
                clientRequestId: 'offline-10k-create',
                transcript: longTranscript,
              }),
            }),
          }),
        ])
      );

      mockGetPendingDreamMutations.mockResolvedValue(queuedMutations);
      setCachedRemoteDreams(result.current.dreams);
      mockNetworkState.isInternetReachable = true;
      mockNetworkState.isConnected = true;
      rerender();

      await waitFor(() => {
        expect(mockCreateDreamInSupabase).toHaveBeenCalledWith(
          expect.objectContaining({
            id: 77,
            clientRequestId: 'offline-10k-create',
            transcript: longTranscript,
          }),
          'user-1'
        );
      }, FAST_WAIT_OPTIONS);

      await waitFor(() => {
        expect(result.current.dreams[0]).toEqual(
          expect.objectContaining({
            id: 77,
            remoteId: 777,
            transcript: longTranscript,
          })
        );
      }, FAST_WAIT_OPTIONS);

      unmount();
      mockFetchDreamsFromSupabase.mockResolvedValue([
        buildDream({
          id: 1_590_000_000_000,
          remoteId: 777,
          clientRequestId: 'offline-10k-create',
          transcript: longTranscript,
        }),
      ]);
      mockGetPendingDreamMutations.mockResolvedValue([]);
      setCachedRemoteDreams([]);

      const reopened = await renderLoadedDreamJournal();
      expect(reopened.result.current.dreams).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            remoteId: 777,
            clientRequestId: 'offline-10k-create',
            transcript: longTranscript,
          }),
        ])
      );
      expect(reopened.result.current.dreams[0].transcript).toHaveLength(10_000);
    });
  });

  describe('updateDream', () => {
    it('sends a follow-up edit when the cached network state is offline but native connectivity has recovered', async () => {
      setMockUser({ id: 'user-1' });
      mockNetworkState.isInternetReachable = false;
      mockNetworkState.isConnected = false;
      const original = buildDream({ id: 97, remoteId: 1097, syncState: 'clean' });
      mockFetchDreamsFromSupabase.mockResolvedValue([original]);
      mockUpdateDreamInSupabase.mockImplementation(async (value: DreamAnalysis) => value);
      const { result } = await renderLoadedDreamJournal();
      mockGetCurrentNetworkState.mockResolvedValueOnce({ isInternetReachable: true, isConnected: true });
      await act(async () => { await result.current.updateDream({ ...original, title: 'Follow-up edit' }); });
      await waitFor(() => expect(mockUpdateDreamInSupabase).toHaveBeenCalledWith(expect.objectContaining({
        remoteId: 1097, title: 'Follow-up edit',
      })));
      await waitFor(() => expect(result.current.dreams[0]).toMatchObject({ title: 'Follow-up edit', syncState: 'clean' }));
    });

    it('keeps edits and deletions in the queue until the account has its token, then sends them', async () => {
      const edited = buildDream({ id: 98, remoteId: 1098, syncState: 'clean' });
      const deleted = buildDream({ id: 99, remoteId: 1099, syncState: 'clean' });
      setCachedRemoteDreams([edited, deleted]);
      mockUpdateDreamInSupabase.mockImplementation(async (value: DreamAnalysis) => value);
      mockGetAccessToken.mockRejectedValue(new Error('Network request failed'));
      mockUseAuth.mockReturnValue({ user: { id: 'user-1' }, sessionReady: false });
      const { result, rerender } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.updateDream({ ...edited, title: 'Written at launch' });
        await result.current.deleteDream(99);
      });

      expect(mockUpdateDreamInSupabase).not.toHaveBeenCalled();
      expect(mockDeleteDreamFromSupabase).not.toHaveBeenCalled();
      expect(mockSavePendingDreamMutations.mock.calls.at(-1)?.[0]).toEqual([
        expect.objectContaining({ operation: 'update', status: 'pending', retryCount: 0 }),
        expect.objectContaining({ operation: 'delete', status: 'pending', retryCount: 0 }),
      ]);

      mockGetAccessToken.mockResolvedValue('token');
      mockFetchDreamsFromSupabase.mockResolvedValue([edited, deleted]);
      setMockUser({ id: 'user-1' });
      rerender();
      await waitFor(() => {
        expect(mockUpdateDreamInSupabase).toHaveBeenCalledWith(expect.objectContaining({ title: 'Written at launch' }));
        expect(mockDeleteDreamFromSupabase).toHaveBeenCalledTimes(1);
      });
    });

    it('keeps a favourite tapped before the token arrives when the last activity was a chat', async () => {
      const known = buildDream({ id: 98, remoteId: 1098, revisionId: 'r1', isFavorite: false, syncState: 'clean' });
      const server = { ...known, revisionId: 'r3', chatHistory: [
        { id: 'question', role: 'user' as const, text: 'Why the tide?' }, { id: 'answer', role: 'model' as const, text: 'Because it returns.' },
      ] };
      setCachedRemoteDreams([known]);
      mockFetchDreamsFromSupabase.mockResolvedValue([server]);
      mockGetAccessToken.mockRejectedValue(new Error('Network request failed'));
      mockUseAuth.mockReturnValue({ user: { id: 'user-1' }, sessionReady: false });
      const batch = typedJestFn<SyncBatch>().mockImplementation(async (sent) => sent.map((mutation) => ({
        mutationId: mutation.id, clientRequestId: mutation.clientRequestId, operation: mutation.operation, remoteId: 1098,
        ...(mutation.baseRevision === 'r3'
          ? { status: 'ack' as const, dream: { ...mutation.payload.dream!, revisionId: 'r4' } }
          : { status: 'conflict' as const, error: 'Dream revision conflict', dream: server }),
      })));
      mockSyncBatch.current = batch;
      try {
        const { result, rerender } = await renderLoadedDreamJournal();
        await act(async () => { await result.current.toggleFavorite(98); });
        expect(batch).not.toHaveBeenCalled();
        expect(mockSavePendingDreamMutations.mock.calls.at(-1)?.[0]).toEqual([
          expect.objectContaining({ baseRevision: 'r1', before: { isFavorite: false } }),
        ]);

        mockGetAccessToken.mockResolvedValue('token');
        setMockUser({ id: 'user-1' });
        rerender();
        await waitFor(() => expect(result.current.dreams[0]).toMatchObject({ revisionId: 'r4', syncState: 'clean' }));
        expect(result.current.dreams[0]).toMatchObject({ isFavorite: true, chatHistory: server.chatHistory });
        expect(result.current.dreams[0].conflictRemoteDream).toBeUndefined();
        expect(batch).toHaveBeenCalledTimes(2);
        expect(mockSavePendingDreamMutations.mock.calls.at(-1)?.[0]).toEqual([]);
      } finally { mockSyncBatch.current = undefined; }
    });

    it('sends a deletion made just before the token arrives', async () => {
      mockFetchDreamsFromSupabase.mockResolvedValue([buildDream({ id: 99, remoteId: 1099, syncState: 'clean' })]);
      mockUseAuth.mockReturnValue({ user: { id: 'user-1' }, sessionReady: false });
      const { result } = await renderLoadedDreamJournal();

      await act(async () => { await result.current.deleteDream(99); });

      await waitFor(() => expect(mockDeleteDreamFromSupabase).toHaveBeenCalledTimes(1));
      expect(mockSavePendingDreamMutations.mock.invocationCallOrder[0])
        .toBeLessThan(mockDeleteDreamFromSupabase.mock.invocationCallOrder[0]);
    });

    it('updates dream in Supabase when authenticated', async () => {
      setMockUser({ id: 'user-1' });
      const existingDream = buildDream({ id: 1, remoteId: 101 });
      mockFetchDreamsFromSupabase.mockResolvedValue([existingDream]);
      mockUpdateDreamInSupabase.mockResolvedValue({ ...existingDream, title: 'Updated' });

      const { result } = await renderLoadedDreamJournal();

      const updatedDream = { ...existingDream, title: 'Updated' };

      await act(async () => {
        await result.current.updateDream(updatedDream);
      });

      expect(mockUpdateDreamInSupabase).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Updated', remoteId: 101 }),
        expect.objectContaining({ keepLocalImageOnUploadFailure: true })
      );
    });

    it('adopts server identity when an unsynced dream is created before updateDream', async () => {
      setMockUser({ id: 'user-1' });
      const localDream = buildDream({
        id: 1,
        clientRequestId: 'offline-create-1',
        remoteId: undefined,
        revisionId: undefined,
        updatedAt: undefined,
        syncState: 'pending',
        pendingSync: true,
      });
      const syncedDream = {
        ...localDream,
        id: 1000,
        remoteId: 101,
        revisionId: 'revision-1',
        updatedAt: 2000,
        syncState: 'clean' as const,
        pendingSync: undefined,
      };
      mockFetchDreamsFromSupabase.mockResolvedValue([localDream]);

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.updateDream(syncedDream);
      });

      expect(mockUpdateDreamInSupabase).not.toHaveBeenCalled();
      expect(result.current.dreams).toHaveLength(1);
      expect(result.current.dreams[0]).toEqual(
        expect.objectContaining({
          id: 1,
          clientRequestId: 'offline-create-1',
          remoteId: 101,
          revisionId: 'revision-1',
          updatedAt: 2000,
          syncState: 'clean',
          pendingSync: undefined,
        })
      );

      const persisted = result.current.dreams[0];
      mockUpdateDreamInSupabase.mockResolvedValue({
        ...persisted,
        title: 'Edited after sync',
        revisionId: 'revision-2',
      });
      mockSavePendingDreamMutations.mockClear();

      await act(async () => {
        await result.current.updateDream({
          ...persisted,
          title: 'Edited after sync',
        });
      });

      expect(mockUpdateDreamInSupabase).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Edited after sync',
          remoteId: 101,
          revisionId: 'revision-1',
        }),
        expect.objectContaining({ keepLocalImageOnUploadFailure: true })
      );
      expect(mockSavePendingDreamMutations).not.toHaveBeenCalled();
    });

    it('skips Supabase update when dream is unchanged', async () => {
      setMockUser({ id: 'user-1' });
      const existingDream = buildDream({ id: 1, remoteId: 101 });
      mockFetchDreamsFromSupabase.mockResolvedValue([existingDream]);

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.updateDream({ ...existingDream });
      });

      expect(mockUpdateDreamInSupabase).not.toHaveBeenCalled();
    });

    // The engine-only recovery test cannot observe this direct online-write fallback.
    it.each([true, false])('preserves notes and rebases only a confirmed incomplete online ACK (%s)', async (incomplete: boolean) => {
      setMockUser({ id: 'user-1' });
      const existingDream = buildDream({ id: 1, remoteId: 101, revisionId: 'before-write', personalNotes: [] });
      const personalNotes = [{ id: '11111111-1111-4111-8111-111111111111', text: 'My thought', createdAt: 1, updatedAt: 1 }];
      mockFetchDreamsFromSupabase.mockResolvedValue([existingDream]);
      mockUpdateDreamInSupabase.mockRejectedValue(incomplete
        ? new IncompleteJournalAckError('Old schema', { remoteId: 101, revisionId: 'legacy-ack' })
        : new Error('Network error'));
      const { result } = await renderLoadedDreamJournal();
      await act(async () => { await result.current.updateDream({ ...existingDream, personalNotes }); });
      expect(mockSavePendingDreamMutations).toHaveBeenCalledWith(expect.arrayContaining([
        expect.objectContaining({ operation: 'update', baseRevision: incomplete ? 'legacy-ack' : 'before-write',
          payload: { dream: expect.objectContaining({ personalNotes, remoteId: 101 }) } }),
      ]), 'user:user-1');
      expect(result.current.dreams[0].personalNotes).toEqual(personalNotes);
      // The server may have made the change whose answer was lost: only the same request tells.
      const [queued] = mockSavePendingDreamMutations.mock.calls[0][0] as DreamMutation[];
      const { clientRequestId } = mockUpdateDreamInSupabase.mock.calls[0][1];
      expect(clientRequestId).toEqual(expect.any(String));
      expect(queued.clientRequestId === clientRequestId).toBe(!incomplete);
    });

    it('queues update when Supabase update fails', async () => {
      setMockUser({ id: 'user-1' });
      const existingDream = buildDream({ id: 1, remoteId: 101 });
      mockFetchDreamsFromSupabase.mockResolvedValue([existingDream]);
      mockUpdateDreamInSupabase.mockRejectedValue(new Error('Network error'));

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.updateDream({ ...existingDream, title: 'Updated' });
      });

      expect(mockSavePendingDreamMutations).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            type: 'update',
            dream: expect.objectContaining({ pendingSync: true }),
          }),
        ]),
        'user:user-1'
      );
    });

    it('sends a second edit behind the first one still waiting, never around it', async () => {
      setMockUser({ id: 'user-1' });
      const existingDream = buildDream({ id: 1, remoteId: 101 });
      mockFetchDreamsFromSupabase.mockResolvedValue([existingDream]);
      let queue: DreamMutation[] = [];
      mockGetPendingDreamMutations.mockImplementation(async () => queue);
      mockSavePendingDreamMutations.mockImplementation(async (value: DreamMutation[]) => { queue = value; });
      mockUpdateDreamInSupabase.mockRejectedValueOnce(new Error('Network error'));
      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.updateDream({ ...existingDream, title: 'First edit' });
      });
      expect(queue.length).toBeGreaterThan(0);

      // The network is back. A direct write now would move the server past the
      // revision the queued edit was built on; its replay would then conflict
      // and put 'First edit' back over 'Second edit'.
      mockUpdateDreamInSupabase.mockImplementation(async (value: DreamAnalysis) => value);
      await act(async () => {
        await result.current.updateDream({ ...resolveLatest(result.current.dreams, 1), title: 'Second edit' });
      });

      await waitFor(() => expect(queue).toHaveLength(0));
      // Whatever reaches the server last wins there: it has to be the later edit.
      const sentTitles = mockUpdateDreamInSupabase.mock.calls.map(([sent]: [DreamAnalysis]) => sent.title);
      expect(sentTitles.at(-1)).toBe('Second edit');
      expect(sentTitles.indexOf('Second edit')).toBeGreaterThan(sentTitles.lastIndexOf('First edit'));
      expect(result.current.dreams.find((dream: DreamAnalysis) => dream.id === 1)?.title).toBe('Second edit');
    });

    it('keeps analysis text when the transcript is edited after analysis', async () => {
      const existingDream = buildDream({
        id: 1,
        transcript: 'Original transcript',
        interpretation: 'Kept reading',
        shareableQuote: 'Kept quote',
        isAnalyzed: true,
        analysisStatus: 'done',
        analysisTranscriptHash: hashDreamTranscript('Original transcript'),
      });
      setSavedDreams([existingDream]);

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.updateDream({
          ...existingDream,
          transcript: 'Edited transcript',
        });
      });

      const updated = result.current.dreams[0];
      expect(updated.transcript).toBe('Edited transcript');
      expect(updated.interpretation).toBe('Kept reading');
      expect(updated.shareableQuote).toBe('Kept quote');
      expect(updated.isAnalyzed).toBe(true);
      expect(updated.analysisStatus).toBe('done');
      expect(updated.analysisTranscriptHash).toBe(hashDreamTranscript('Original transcript'));
      expect(getDreamAnalysisFreshness(updated)).toBe('stale');
    });

    it('serializes categorization and analysis updates on the same dream revision', async () => {
      setMockUser({ id: 'user-1' });
      const existingDream = buildDream({
        id: 1,
        remoteId: 101,
        revisionId: 'revision-1',
        title: 'Original title',
        interpretation: '',
        isAnalyzed: false,
        analysisStatus: 'none',
      });
      mockFetchDreamsFromSupabase.mockResolvedValue([existingDream]);

      let resolveCategorization!: (dream: DreamAnalysis) => void;
      const categorizationWrite = new Promise<DreamAnalysis>((resolve) => {
        resolveCategorization = resolve;
      });
      mockUpdateDreamInSupabase
        .mockReturnValueOnce(categorizationWrite)
        .mockImplementationOnce(async (dream: DreamAnalysis) => ({ ...dream, revisionId: 'revision-3' }));

      const { result } = await renderLoadedDreamJournal();
      let categorizationPromise!: Promise<DreamAnalysis | null>;
      let analysisPromise!: Promise<void>;

      act(() => {
        categorizationPromise = result.current.applyDreamCategorization(1, {
          title: 'Categorized title',
          theme: 'mystical',
          dreamType: 'Lucid Dream',
          hasPerson: true,
          hasAnimal: false,
        });
        analysisPromise = result.current.updateDream({
          ...result.current.dreams[0],
          analysisStatus: 'pending',
          analysisRequestId: 'analysis-request-1',
        });
      });

      await waitFor(() => {
        expect(mockUpdateDreamInSupabase).toHaveBeenCalledTimes(1);
      }, FAST_WAIT_OPTIONS);

      await act(async () => {
        resolveCategorization({
          ...existingDream,
          title: 'Categorized title',
          theme: 'mystical',
          dreamType: 'Lucid Dream',
          hasPerson: true,
          hasAnimal: false,
          revisionId: 'revision-2',
        });
        await Promise.all([categorizationPromise, analysisPromise]);
      });

      expect(mockUpdateDreamInSupabase).toHaveBeenCalledTimes(2);
      expect(mockUpdateDreamInSupabase.mock.calls[1]?.[0]).toEqual(
        expect.objectContaining({
          revisionId: 'revision-2',
          title: 'Categorized title',
          analysisStatus: 'pending',
          analysisRequestId: 'analysis-request-1',
        })
      );
    });

    it('rebases a non-overlapping local edit after a worker advances the revision', async () => {
      setMockUser({ id: 'user-1' });
      const existingDream = buildDream({
        id: 1,
        remoteId: 101,
        revisionId: 'revision-1',
        title: 'Original title',
        interpretation: '',
        isAnalyzed: false,
        analysisStatus: 'pending',
      });
      const workerDream = {
        ...existingDream,
        revisionId: 'revision-2',
        interpretation: 'Worker-owned interpretation',
        shareableQuote: 'Worker-owned quote',
        isAnalyzed: true,
        analysisStatus: 'done' as const,
      };
      const conflict = Object.assign(new Error('Dream revision conflict'), {
        code: 'CONFLICT',
        remoteDream: workerDream,
      });
      mockFetchDreamsFromSupabase.mockResolvedValue([existingDream]);
      mockUpdateDreamInSupabase
        .mockRejectedValueOnce(conflict)
        .mockImplementationOnce(async (dream: DreamAnalysis) => ({ ...dream, revisionId: 'revision-3' }));

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.updateDream({ ...existingDream, title: 'Local title' });
      });

      expect(mockUpdateDreamInSupabase).toHaveBeenCalledTimes(2);
      expect(mockUpdateDreamInSupabase.mock.calls[1]?.[0]).toEqual(
        expect.objectContaining({
          revisionId: 'revision-2',
          title: 'Local title',
          interpretation: 'Worker-owned interpretation',
          shareableQuote: 'Worker-owned quote',
          isAnalyzed: true,
          analysisStatus: 'done',
        })
      );
      expect(result.current.dreams[0]).toEqual(
        expect.objectContaining({
          revisionId: 'revision-3',
          title: 'Local title',
          interpretation: 'Worker-owned interpretation',
          analysisStatus: 'done',
          syncState: 'clean',
        })
      );
    });

    it('keeps a real conflict when the server changed the same field', async () => {
      setMockUser({ id: 'user-1' });
      const existingDream = buildDream({
        id: 1,
        remoteId: 101,
        revisionId: 'revision-1',
        title: 'Original title',
      });
      const remoteDream = {
        ...existingDream,
        revisionId: 'revision-2',
        title: 'Title from another device',
      };
      mockFetchDreamsFromSupabase.mockResolvedValue([existingDream]);
      mockUpdateDreamInSupabase.mockRejectedValue(
        Object.assign(new Error('Dream revision conflict'), {
          code: 'CONFLICT',
          remoteDream,
        })
      );

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.updateDream({ ...existingDream, title: 'Local title' });
      });

      expect(mockUpdateDreamInSupabase).toHaveBeenCalledTimes(1);
      expect(result.current.dreams[0]).toEqual(
        expect.objectContaining({
          title: 'Local title',
          syncState: 'conflict',
          conflictRemoteDream: expect.objectContaining({
            revisionId: 'revision-2',
            title: 'Title from another device',
          }),
        })
      );
    });

    it('keeps the text of a conflict through a favourite and a full read, until the person chooses', async () => {
      setMockUser({ id: 'user-1' });
      const known = buildDream({ id: 1, remoteId: 101, revisionId: 'revision-1', title: 'Original title', isFavorite: false });
      const remoteDream = { ...known, revisionId: 'revision-2', title: 'Title from another device' };
      mockFetchDreamsFromSupabase.mockResolvedValueOnce([known]).mockResolvedValue([remoteDream]);
      mockFetchDreamFromSupabase.mockResolvedValue(remoteDream);
      mockGetPendingDreamMutations.mockImplementation(async () => mockSavePendingDreamMutations.mock.calls.at(-1)?.[0] ?? []);
      mockUpdateDreamInSupabase.mockRejectedValue(Object.assign(new Error('Dream revision conflict'), { code: 'CONFLICT', remoteDream }));
      mockSyncBatch.current = async (sent) => sent.map(({ id, clientRequestId, operation, baseRevision, payload }) => ({
        mutationId: id, clientRequestId, operation, remoteId: 101, ...(baseRevision === 'revision-2'
          ? { status: 'ack' as const, dream: { ...payload.dream!, revisionId: 'revision-3' } }
          : { status: 'conflict' as const, error: 'Dream revision conflict', dream: remoteDream }) }));
      try {
        const { result } = await renderLoadedDreamJournal();
        await act(async () => { await result.current.updateDream({ ...known, title: 'Local title' }); });
        await act(async () => { await result.current.toggleFavorite(1); });
        await waitFor(() => expect(result.current.dreams[0].syncState).toBe('conflict'));
        await act(async () => { await result.current.reloadDreams(); });
        expect(result.current.dreams).toMatchObject([{ title: 'Local title', isFavorite: true, syncState: 'conflict' }]);

        await act(async () => { await result.current.resolveDreamConflict(1, 'keep_local'); });
        expect(result.current.dreams).toMatchObject([{ title: 'Local title', isFavorite: true, revisionId: 'revision-3', syncState: 'clean' }]);
        expect(mockSavePendingDreamMutations.mock.calls.at(-1)?.[0]).toEqual([]);
      } finally { mockSyncBatch.current = undefined; }
    });

    it('keeps a conflict and the text written during it through an analysis request and a full read', async () => {
      setMockUser({ id: 'user-1' });
      const known = buildDream({ id: 1, remoteId: 101, revisionId: 'revision-1', clientUpdatedAt: 1_000, transcript: 'First story', isFavorite: false });
      const remoteDream = { ...known, revisionId: 'revision-2', clientUpdatedAt: 2_000, transcript: 'Story from another device' };
      mockFetchDreamsFromSupabase.mockResolvedValueOnce([known]).mockResolvedValue([remoteDream]);
      mockFetchDreamFromSupabase.mockResolvedValue(remoteDream);
      mockGetPendingDreamMutations.mockImplementation(async () => mockSavePendingDreamMutations.mock.calls.at(-1)?.[0] ?? []);
      mockUpdateDreamInSupabase.mockRejectedValue(Object.assign(new Error('Dream revision conflict'), { code: 'CONFLICT', remoteDream }));
      mockSyncBatch.current = async (sent) => sent.map(({ id, clientRequestId, operation, baseRevision, payload }) => ({
        mutationId: id, clientRequestId, operation, remoteId: 101, ...(baseRevision === 'revision-2'
          ? { status: 'ack' as const, dream: { ...payload.dream!, revisionId: 'revision-3' } }
          : { status: 'conflict' as const, error: 'Dream revision conflict', dream: remoteDream }) }));
      try {
        const { result } = await renderLoadedDreamJournal();
        await act(async () => { await result.current.updateDream({ ...known, transcript: 'Story A', clientUpdatedAt: 3_000 }); });
        await act(async () => { await expect(result.current.analyzeDream(1, 'Story A')).rejects.toThrow('must be synchronized'); });
        expect(result.current.dreams).toMatchObject([{ transcript: 'Story A', syncState: 'conflict' }]);

        // A story is saved without a new time of its own.
        await act(async () => { await result.current.updateDream({ ...result.current.dreams[0], transcript: 'Story B, longer' }); });
        await act(async () => { await result.current.reloadDreams(); });
        expect(result.current.dreams).toMatchObject([{ transcript: 'Story B, longer', syncState: 'conflict' }]);
        await act(async () => { await result.current.resolveDreamConflict(1, 'keep_local'); });
        expect(result.current.dreams).toMatchObject([{ transcript: 'Story B, longer', revisionId: 'revision-3', syncState: 'clean' }]);
      } finally { mockSyncBatch.current = undefined; }
    });

    it('keeps the conversation and the reading a dream received while its conflict waited', async () => {
      setMockUser({ id: 'user-1' });
      const known = buildDream({ id: 1, remoteId: 101, revisionId: 'revision-1', title: 'Original title', isAnalyzed: false, analysisStatus: 'none' });
      const refusedBy = { ...known, revisionId: 'revision-2', title: 'Title from another device' };
      const chatHistory = [{ id: 'question', role: 'user' as const, text: 'Why?' }, { id: 'answer', role: 'model' as const, text: 'Because.' }];
      const grown: DreamAnalysis = { ...refusedBy, revisionId: 'revision-4', chatHistory, isAnalyzed: true, analysisStatus: 'done', interpretation: 'Reading' };
      mockFetchDreamsFromSupabase.mockResolvedValueOnce([known]).mockResolvedValue([grown]);
      mockFetchDreamFromSupabase.mockResolvedValue(grown);
      mockGetPendingDreamMutations.mockImplementation(async () => mockSavePendingDreamMutations.mock.calls.at(-1)?.[0] ?? []);
      mockUpdateDreamInSupabase.mockRejectedValue(Object.assign(new Error('Dream revision conflict'), { code: 'CONFLICT', remoteDream: refusedBy }));
      const written: DreamAnalysis[] = [];
      mockSyncBatch.current = async (sent) => sent.map(({ id, clientRequestId, operation, payload }) => {
        written.push(payload.dream!);
        return { mutationId: id, clientRequestId, operation, remoteId: 101, status: 'ack' as const, dream: { ...payload.dream!, revisionId: 'revision-5' } };
      });
      const kept = { title: 'Local title', chatHistory, isAnalyzed: true, analysisStatus: 'done', interpretation: 'Reading' };
      try {
        const { result } = await renderLoadedDreamJournal();
        await act(async () => { await result.current.updateDream({ ...known, title: 'Local title' }); });
        await act(async () => { await result.current.reloadDreams(); });
        expect(result.current.dreams).toMatchObject([{ ...kept, syncState: 'conflict', revisionId: 'revision-1' }]);

        await act(async () => { await result.current.resolveDreamConflict(1, 'keep_local'); });
        expect(written).toMatchObject([{ ...kept, revisionId: 'revision-4' }]);
        expect(result.current.dreams).toMatchObject([{ ...kept, syncState: 'clean', revisionId: 'revision-5' }]);
      } finally { mockSyncBatch.current = undefined; }
    });

    it('accepts a conflicting revision that already contains the requested value', async () => {
      setMockUser({ id: 'user-1' });
      const existingDream = buildDream({
        id: 1,
        remoteId: 101,
        revisionId: 'revision-1',
        isFavorite: false,
      });
      const remoteDream = {
        ...existingDream,
        revisionId: 'revision-2',
        isFavorite: true,
      };
      mockFetchDreamsFromSupabase.mockResolvedValue([existingDream]);
      mockUpdateDreamInSupabase.mockRejectedValue(
        Object.assign(new Error('Dream revision conflict'), {
          code: 'CONFLICT',
          remoteDream,
        })
      );

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.updateDream({ ...existingDream, isFavorite: true });
      });

      expect(mockUpdateDreamInSupabase).toHaveBeenCalledTimes(1);
      expect(result.current.dreams[0]).toEqual(
        expect.objectContaining({
          revisionId: 'revision-2',
          isFavorite: true,
          syncState: 'clean',
        })
      );
    });
  });

  describe('a chat reply', () => {
    const sendFrom = (dream: DreamAnalysis, userId: string | undefined, journal: { current: ReturnType<typeof useDreamJournal> },
      syncDream: (value: DreamAnalysis) => Promise<DreamAnalysis> = async (value) => value) => {
      let answer!: () => void;
      const reply = new Promise<{ text: string }>((resolve) => { answer = () => resolve({ text: 'Because it returns.' }); });
      const sent = createDreamChatSend().send({
        dream, userId, mock: false, text: 'Why the tide?', displayText: 'Why the tide?', language: 'en', requestId: 'question',
        baseMessages: [], onAccepted: () => {}, onReply: () => {}, onDelta: () => {},
      }, {
        createId: () => 'answer', now: () => 10, getFingerprint: async () => 'device', syncDream,
        updateDream: journal.current.updateDream, applyServerDream: journal.current.applyServerDreamState, requestReply: () => reply,
      });
      return { sent, answer };
    };
    const question = { id: 'question', role: 'user' as const, text: 'Why the tide?' };
    const reply = { id: 'answer', role: 'model' as const, text: 'Because it returns.' };
    const elsewhere = [{ id: 'tablet', role: 'user' as const, text: 'And the boat?' }, { id: 'tablet-reply', role: 'model' as const, text: 'It waits.' }];

    /** The server's rows, revisions and receipts behind the app's own transport. */
    const journalServer = (...initial: DreamAnalysis[]) => {
      type Row = Record<string, any>;
      let revision = 0;
      const rows = new Map<number, Row>(initial.map((dream) => [dream.remoteId!, { ...mapDreamToSyncPayload(dream), id: dream.remoteId,
        created_at: new Date(dream.id).toISOString(), revision_id: dream.revisionId, personal_notes: dream.personalNotes ?? [] }]));
      const receipts = new Map<string, Row>();
      const write = (id: number, values: Row) => {
        rows.set(id, { personal_notes: [], created_at: new Date(7).toISOString(), ...rows.get(id), ...values, id, revision_id: `s${++revision}` });
        return rows.get(id)!;
      };
      const rpc = async (_name: string, { mutations }: { mutations: Row[] }) => ({ error: null, data: mutations.map((mutation) => {
        const { client_request_id: key, operation, payload } = mutation;
        if (!receipts.has(key)) {
          const id = operation === 'create' ? 5000 : Number(payload.remote_id);
          const refused = operation === 'update' && mutation.base_revision !== rows.get(id)!.revision_id;
          receipts.set(key, { mutation_id: mutation.mutation_id, client_request_id: key, operation, remote_id: id,
            status: refused ? 'conflict' : 'ack', dream: refused ? rows.get(id) : write(id, payload) });
        }
        return receipts.get(key);
      }) });
      const { syncDreamMutationsInSupabase: sync } = createJournalMutationTransport({
        getClient: () => ({ rpc }) as never, ensureRemoteImage: async (dream) => dream });
      let requests = 0;
      const send = async (operation: 'create' | 'update', dream: DreamAnalysis) => {
        const id = `direct-${++requests}`;
        const [result] = await sync([{ version: 1, id, userScope: 'user:user-1', entityType: 'dream', entityKey: 'direct', operation,
          clientRequestId: operation === 'create' ? dream.clientRequestId! : id, baseRevision: operation === 'create' ? undefined : dream.revisionId,
          clientUpdatedAt: 1, createdAt: 1, status: 'pending', retryCount: 0, payload: { dream } }], 'user-1');
        if (result.status === 'conflict') throw Object.assign(new Error('conflict'), { code: 'CONFLICT', remoteDream: result.dream });
        return result.dream!;
      };
      mockUpdateDreamInSupabase.mockImplementation((dream: DreamAnalysis) => send('update', dream));
      return {
        sync: (sent: DreamMutation[]) => sync(sent, 'user-1'),
        create: (dream: DreamAnalysis) => send('create', dream),
        chat: (id: number, chatHistory: DreamAnalysis['chatHistory']) => { write(id, { chat_history: chatHistory }); },
        dreams: () => [...rows.values()].map((row) => mapRowToDream(row as never)),
      };
    };

    const conversation = [expect.objectContaining({ id: 'question' }), expect.objectContaining({ id: 'answer' })];

    it('leaves alone an edit the server acknowledged during the turn', async () => {
      const known = buildDream({ id: 98, remoteId: 1098, revisionId: 'r1', title: 'Tide', syncState: 'clean' });
      setCachedRemoteDreams([known]);
      mockFetchDreamsFromSupabase.mockResolvedValue([known]);
      mockUpdateDreamInSupabase.mockImplementation(async (value: DreamAnalysis) => ({ ...value, revisionId: 'r2' }));
      mockGetAccessToken.mockRejectedValue(new Error('Network request failed'));
      mockUseAuth.mockReturnValue({ user: { id: 'user-1' }, sessionReady: false });
      const { result, rerender } = await renderLoadedDreamJournal();
      await act(async () => { await result.current.updateDream({ ...known, title: 'High tide' }); });
      expect(result.current.dreams[0]).toMatchObject({ revisionId: 'r1', syncState: 'pending' });
      const turn = sendFrom(result.current.dreams[0], 'user-1', result);

      mockGetAccessToken.mockResolvedValue('token');
      setMockUser({ id: 'user-1' });
      rerender();
      await waitFor(() => expect(result.current.dreams[0]).toMatchObject({ revisionId: 'r2', syncState: 'clean' }));
      await act(async () => { turn.answer(); expect(await turn.sent).toMatchObject({ status: 'sent' }); });

      expect(result.current.dreams[0]).toMatchObject({ title: 'High tide', revisionId: 'r2', syncState: 'clean', chatHistory: conversation });
      expect(result.current.dreams[0].pendingSync).toBeUndefined();
    });

    it('does not bring back a dream deleted during the turn', async () => {
      const known = buildDream({ id: 98, remoteId: 1098, revisionId: 'r1', syncState: 'clean' });
      setMockUser({ id: 'user-1' });
      mockFetchDreamsFromSupabase.mockResolvedValue([known]);
      const { result } = await renderLoadedDreamJournal();
      const turn = sendFrom(result.current.dreams[0], 'user-1', result);
      await act(async () => { await result.current.deleteDream(98); });
      await act(async () => { turn.answer(); await turn.sent; });
      expect(result.current.dreams).toEqual([]);
    });

    it.each([['an account', 'user-1'], ['a guest', undefined]])('keeps an exchange the screen of %s did not show', async (_who: string, userId?: string) => {
      const known = buildDream({ id: 98, clientRequestId: 'dream-a', chatHistory: elsewhere, syncState: 'clean',
        ...(userId ? { remoteId: 1098, revisionId: 'r1' } : {}) });
      setMockUser(userId ? { id: userId } : null);
      if (userId) mockFetchDreamsFromSupabase.mockResolvedValue([known]);
      else setSavedDreams([known]);
      const { result } = await renderLoadedDreamJournal();
      await waitFor(() => expect(result.current.dreams).toHaveLength(1));
      const turn = sendFrom(result.current.dreams[0], userId, result);
      await act(async () => { turn.answer(); await turn.sent; });
      expect(result.current.dreams[0].chatHistory).toMatchObject([...elsewhere, question, reply]);
    });

    it('does not erase on the server an exchange read during the turn', async () => {
      const known = buildDream({ id: 98, remoteId: 1098, revisionId: 'r1', isFavorite: false, syncState: 'clean' });
      setMockUser({ id: 'user-1' });
      setCachedRemoteDreams([known]);
      const server = journalServer({ ...known, revisionId: 'r3', chatHistory: elsewhere });
      let read!: () => void;
      mockFetchDreamsFromSupabase.mockImplementation(() => new Promise((resolve) => { read = () => resolve(server.dreams()); }));
      const { result } = renderHook(() => useDreamJournal());
      await waitFor(() => expect(result.current.dreams).toHaveLength(1));
      await waitFor(() => expect(read).toBeDefined());
      const turn = sendFrom(result.current.dreams[0], 'user-1', result);

      // The server ends the turn, the running read brings that row, then the reply is handled.
      server.chat(1098, [...elsewhere, question, reply]);
      await act(async () => { read(); });
      await waitFor(() => expect(result.current.dreams[0].revisionId).toBe('s1'));
      await act(async () => { turn.answer(); expect(await turn.sent).toMatchObject({ status: 'sent' }); });
      await act(async () => { await result.current.toggleFavorite(98); });

      expect(server.dreams()[0]).toMatchObject({ isFavorite: true, chatHistory: [...elsewhere, question, reply] });
      expect(result.current.dreams[0]).toMatchObject({ isFavorite: true, chatHistory: [...elsewhere, question, reply] });
    });

    describe('to the first message of a dream not on the server yet', () => {
      const personalNotes = [{ id: '11111111-1111-4111-8111-111111111111', text: 'The boat is my father\'s', createdAt: 1, updatedAt: 1 }];
      const recorded = () => buildDream({ id: 7, clientRequestId: 'dream-a', title: 'Tide', imageUrl: '', thumbnailUrl: undefined,
        isAnalyzed: false, analysisStatus: 'none', analyzedAt: undefined });
      const written = { title: 'High tide', personalNotes };

      /** Recorded and edited before the token; the queue and the message then leave together. */
      const start = async (waits: { queue?: Promise<void>; message?: Promise<void>; read?: Promise<void> }) => {
        const server = journalServer();
        mockFetchDreamsFromSupabase.mockImplementation(async () => { await waits.read; return server.dreams(); });
        // The session's arrival reads the phone again: it finds what was saved.
        mockGetCachedRemoteDreams.mockImplementation(async () => loadedDreams(mockSaveCachedRemoteDreams.mock.calls.at(-1)?.[0] ?? []));
        mockGetPendingDreamMutations.mockImplementation(async () => mockSavePendingDreamMutations.mock.calls.at(-1)?.[0] ?? []);
        mockUseAuth.mockReturnValue({ user: { id: 'user-1' }, sessionReady: false });
        mockGetAccessToken.mockRejectedValue(new Error('Network request failed'));
        mockSyncBatch.current = async (sent) => { await waits.queue; return server.sync(sent); };
        const { result, rerender } = await renderLoadedDreamJournal();
        await act(async () => { await result.current.addDream(recorded()); });
        await act(async () => { await result.current.updateDream({ ...result.current.dreams[0], ...written }); });
        const turn = sendFrom(result.current.dreams[0], 'user-1', result, async (dream) => { await waits.message; return server.create(dream); });
        mockGetAccessToken.mockResolvedValue('token');
        setMockUser({ id: 'user-1' });
        rerender();
        await waitFor(() => expect(server.dreams()).toHaveLength(1), FAST_WAIT_OPTIONS);
        return { server, result, turn };
      };
      const settled = () => waitFor(() => expect(mockSavePendingDreamMutations.mock.calls.at(-1)?.[0]).toEqual([]), FAST_WAIT_OPTIONS);
      const gate = () => {
        let open!: () => void;
        const wait = new Promise<void>((resolve) => { open = resolve; });
        return { wait, open };
      };
      afterEach(() => { mockSyncBatch.current = undefined; });

      it.each([['the queue', true], ['the message', false]])('keeps what was written since the recording when %s creates it', async (_first: string, queueFirst: boolean) => {
        const { wait, open } = gate();
        const { server, result, turn } = await start(queueFirst ? { message: wait } : { queue: wait });
        if (queueFirst) await settled();
        await act(async () => { open(); turn.answer(); expect(await turn.sent).toMatchObject({ status: 'sent' }); });
        await settled();

        expect(server.dreams()).toMatchObject([written]);
        expect(result.current.dreams).toMatchObject([{ ...written, remoteId: 5000, revisionId: 's2', syncState: 'clean' }]);
      });

      it('keeps the exchange when the queue, slowed by a picture, answers after a full read', async () => {
        const queue = gate();
        const read = gate();
        const { server, result, turn } = await start({ queue: queue.wait, read: read.wait });
        server.chat(5000, [question, reply]);
        await act(async () => { read.open(); });
        await waitFor(() => expect(result.current.refreshState).toEqual({ status: 'idle' }));
        await act(async () => { turn.answer(); await turn.sent; queue.open(); });
        await settled();
        expect(server.dreams()).toMatchObject([{ ...written, chatHistory: [question, reply] }]);
        expect(result.current.dreams).toMatchObject([{ ...written, chatHistory: [question, reply], syncState: 'clean' }]);
      });

      it('sends the queued edits at once when the answer to an earlier creation was lost', async () => {
        const server = journalServer();
        setMockUser({ id: 'user-1' });
        let lost = true;
        mockSyncBatch.current = async (sent) => {
          const answer = await server.sync(sent);
          if (!lost) return answer;
          lost = false;
          throw new Error('Network request failed');
        };
        const { result } = await renderLoadedDreamJournal();
        await act(async () => { await result.current.addDream(recorded()); });
        await waitFor(() => expect(result.current.dreams[0].syncState).toBe('failed'), FAST_WAIT_OPTIONS);
        await act(async () => { await result.current.updateDream({ ...result.current.dreams[0], ...written }); });
        const turn = sendFrom(result.current.dreams[0], 'user-1', result, server.create);
        await act(async () => { turn.answer(); expect(await turn.sent).toMatchObject({ status: 'sent' }); });
        await settled();
        expect(server.dreams()).toMatchObject([written]);
        expect(result.current.dreams).toMatchObject([{ ...written, remoteId: 5000, revisionId: 's2', syncState: 'clean' }]);
      });

      it('sends what the phone holds when no queued change does and the server answers with an older row', async () => {
        const server = journalServer();
        await server.create(recorded());
        setMockUser({ id: 'user-1' });
        setCachedRemoteDreams([{ ...recorded(), ...written, syncState: 'failed' }]);
        mockFetchDreamsFromSupabase.mockImplementation(() => new Promise(() => {}));
        const { result } = renderHook(() => useDreamJournal());
        await waitFor(() => expect(result.current.dreams).toHaveLength(1));
        const turn = sendFrom(result.current.dreams[0], 'user-1', result, server.create);
        await act(async () => { turn.answer(); expect(await turn.sent).toMatchObject({ status: 'sent' }); });
        expect(server.dreams()).toMatchObject([written]);
        expect(result.current.dreams).toMatchObject([{ ...written, id: 7, remoteId: 5000, revisionId: 's2', syncState: 'clean' }]);
      });
    });

    it('keeps the painting a guest received during the turn', async () => {
      setMockUser(null);
      setSavedDreams([buildDream({ id: 1, imageUrl: '', thumbnailUrl: undefined })]);
      const { result } = await renderLoadedDreamJournal();
      const turn = sendFrom(result.current.dreams[0], undefined, result);
      await act(async () => { await result.current.updateDream({ ...result.current.dreams[0], imageUrl: 'https://example.com/tide.jpg' }); });
      await act(async () => { turn.answer(); await turn.sent; });
      expect(result.current.dreams[0]).toMatchObject({ imageUrl: 'https://example.com/tide.jpg', chatHistory: conversation });
    });
  });

  describe('applyDreamCategorization', () => {
    it('enriches the latest unanalyzed dream after it has been saved', async () => {
      const existingDream = buildDream({
        id: 1,
        title: 'Local title',
        analysisStatus: 'none',
        isAnalyzed: false,
      });
      setSavedDreams([existingDream]);

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.applyDreamCategorization(1, {
          title: 'Enriched title',
          theme: 'mystical',
          dreamType: 'Lucid Dream',
          hasPerson: true,
          hasAnimal: false,
        });
      });

      expect(result.current.dreams[0]).toEqual(
        expect.objectContaining({
          title: 'Enriched title',
          theme: 'mystical',
          dreamType: 'Lucid Dream',
          hasPerson: true,
          hasAnimal: false,
        })
      );
    });

    it('keeps the name a dream was given on arrival when its categorization lands later', async () => {
      // Its own id: the names given on arrival last for the session.
      const namedDream = buildDream({ id: 77, title: 'First words', analysisStatus: 'none', isAnalyzed: false, theme: undefined });
      setSavedDreams([namedDream]);
      markDreamNamed(namedDream);

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.applyDreamCategorization(77, {
          title: 'Late title',
          theme: 'calm',
          dreamType: 'Lucid Dream',
          hasPerson: false,
          hasAnimal: true,
        });
      });

      expect(result.current.dreams[0]).toEqual(
        expect.objectContaining({ title: 'First words', theme: 'calm', dreamType: 'Lucid Dream', hasAnimal: true })
      );
    });

    it('renames a dream whose first words stood in for a name when its categorization lands later', async () => {
      // Its own id: the names given on arrival last for the session.
      const standIn = buildDream({ id: 78, title: 'First words', analysisStatus: 'none', isAnalyzed: false, theme: undefined });
      setSavedDreams([standIn]);
      markDreamNamed(standIn, true);

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.applyDreamCategorization(78, {
          title: 'Late title',
          theme: 'calm',
          dreamType: 'Lucid Dream',
          hasPerson: false,
          hasAnimal: false,
        });
      });

      expect(result.current.dreams[0]).toEqual(expect.objectContaining({ title: 'Late title', theme: 'calm' }));
    });

    it('does not let late categorization overwrite pending analysis', async () => {
      const pendingDream = buildDream({
        id: 1,
        title: 'Analysis title',
        analysisStatus: 'pending',
        isAnalyzed: false,
      });
      setSavedDreams([pendingDream]);

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.applyDreamCategorization(1, {
          title: 'Late title',
          theme: 'noir',
          dreamType: 'Nightmare',
        });
      });

      expect(result.current.dreams[0].title).toBe('Analysis title');
      expect(result.current.dreams[0].analysisStatus).toBe('pending');
    });

    it('preserves the selected type for a remembered dream', async () => {
      const rememberedDream = buildDream({
        id: 1,
        dreamType: 'Recurring Dream',
        memory: { origin: 'remembered' },
        analysisStatus: 'none',
        isAnalyzed: false,
      });
      setSavedDreams([rememberedDream]);

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.applyDreamCategorization(1, {
          title: 'Enriched memory',
          theme: 'calm',
          dreamType: 'Symbolic Dream',
        });
      });

      expect(result.current.dreams[0].title).toBe('Enriched memory');
      expect(result.current.dreams[0].dreamType).toBe('Recurring Dream');
    });
  });

  describe('deleteDream', () => {
    it('retains deletion during migration upload and removes the server result on the next fetch', async () => {
      setMockUser({ id: 'user-1' });
      mockGetDreamsMigrationSynced.mockResolvedValue(false);
      const original = buildDream({ id: 870, clientRequestId: 'upload-870' });
      let cache = [original];
      let queue: DreamMutation[] = [];
      mockGetCachedRemoteDreams.mockImplementation(async () => loadedDreams(cache));
      mockSaveCachedRemoteDreams.mockImplementation(async (value: DreamAnalysis[]) => { cache = value; });
      mockGetPendingDreamMutations.mockImplementation(async () => queue);
      mockSavePendingDreamMutations.mockImplementation(async (value: DreamMutation[]) => { queue = value; });
      mockFetchDreamsFromSupabase.mockResolvedValue([original]);
      let finishUpload!: (dream: DreamAnalysis) => void;
      mockCreateDreamInSupabase.mockReturnValue(new Promise((resolve) => { finishUpload = resolve; }));
      const hook = await renderLoadedDreamJournal();
      await waitFor(() => expect(mockCreateDreamInSupabase).toHaveBeenCalledTimes(1));
      mockRemoveRecallDraft.mockClear();
      await act(async () => { await hook.result.current.deleteDream(870); });
      // The recall draft keeps the dream's transcript: it is removed with the dream.
      expect(mockRemoveRecallDraft).toHaveBeenCalledWith('user-1:client:upload-870');
      expect(queue).toEqual([expect.objectContaining({ operation: 'delete', payload: expect.objectContaining({ tombstone: expect.objectContaining({ clientRequestId: 'upload-870' }) }) })]);
      mockFetchDreamsFromSupabase.mockResolvedValue([]);
      let earlyRefresh!: Promise<void>;
      await act(async () => { earlyRefresh = hook.result.current.reloadDreams(); });
      expect(queue).toHaveLength(1);
      expect(mockDeleteDreamFromSupabase).not.toHaveBeenCalled();
      const remote = { ...original, id: 999, remoteId: 1870 };
      await act(async () => { finishUpload(remote); await earlyRefresh; });
      expect(hook.result.current.dreams).toEqual([]);
      mockFetchDreamsFromSupabase.mockResolvedValue([remote]);
      mockDeleteDreamFromSupabase.mockResolvedValue(undefined);
      await act(async () => { await hook.result.current.reloadDreams(); });
      await waitFor(() => expect(mockDeleteDreamFromSupabase).toHaveBeenCalledWith(1870));
      expect(hook.result.current.dreams).toEqual([]);
      expect(queue).toEqual([]);
    });

    it('keeps the unresolved deletion scoped to A when its upload settles under B', async () => {
      setMockUser({ id: 'user-1' });
      mockGetDreamsMigrationSynced.mockResolvedValue(false);
      const original = buildDream({ id: 871, clientRequestId: 'upload-871' });
      let cache = [original];
      let queue: DreamMutation[] = [];
      mockGetCachedRemoteDreams.mockImplementation(async (scope?: string | null) => loadedDreams(scope === 'user:user-1' ? cache : []));
      mockSaveCachedRemoteDreams.mockImplementation(async (value: DreamAnalysis[], scope?: string | null) => { if (scope === 'user:user-1') cache = value; });
      mockGetPendingDreamMutations.mockImplementation(async (scope?: string | null) => scope === 'user:user-1' ? queue : []);
      mockSavePendingDreamMutations.mockImplementation(async (value: DreamMutation[], scope?: string | null) => { if (scope === 'user:user-1') queue = value; });
      mockFetchDreamsFromSupabase.mockResolvedValue([original]);
      let finishUpload!: (dream: DreamAnalysis) => void;
      mockCreateDreamInSupabase.mockReturnValue(new Promise((resolve) => { finishUpload = resolve; }));
      const hook = await renderLoadedDreamJournal();
      await waitFor(() => expect(mockCreateDreamInSupabase).toHaveBeenCalledTimes(1));
      await act(async () => { await hook.result.current.deleteDream(871); });
      mockFetchDreamsFromSupabase.mockResolvedValue([]);
      setMockUser({ id: 'user-b' });
      hook.rerender();
      await act(async () => { finishUpload({ ...original, remoteId: 1871 }); });
      expect(mockDeleteDreamFromSupabase).not.toHaveBeenCalled();
      expect(queue).toHaveLength(1);
      expect(queue[0].userScope).toBe('user:user-1');
      expect(hook.result.current.dreams).toEqual([]);
    });

    it('keeps an edit made during migration queued until its remote identity is known', async () => {
      setMockUser({ id: 'user-1' });
      mockGetDreamsMigrationSynced.mockResolvedValue(false);
      const original = buildDream({ id: 872, clientRequestId: 'upload-872' });
      let cache = [original];
      let queue: DreamMutation[] = [];
      mockGetCachedRemoteDreams.mockImplementation(async () => loadedDreams(cache));
      mockSaveCachedRemoteDreams.mockImplementation(async (value: DreamAnalysis[]) => { cache = value; });
      mockGetPendingDreamMutations.mockImplementation(async () => queue);
      mockSavePendingDreamMutations.mockImplementation(async (value: DreamMutation[]) => { queue = value; });
      mockFetchDreamsFromSupabase.mockResolvedValue([original]);
      let finishUpload!: (dream: DreamAnalysis) => void;
      mockCreateDreamInSupabase.mockReturnValue(new Promise((resolve) => { finishUpload = resolve; }));
      const hook = await renderLoadedDreamJournal();
      await waitFor(() => expect(mockCreateDreamInSupabase).toHaveBeenCalledTimes(1));
      await act(async () => { await hook.result.current.updateDream({ ...original, title: 'Edited while uploading' }); });
      expect(queue).toEqual(expect.arrayContaining([expect.objectContaining({ operation: 'update' })]));
      const remote = { ...original, remoteId: 1872 };
      await act(async () => { finishUpload(remote); });
      expect(hook.result.current.dreams[0].title).toBe('Edited while uploading');
      mockGetDreamsMigrationSynced.mockResolvedValue(true);
      mockFetchDreamsFromSupabase.mockResolvedValue([remote]);
      mockUpdateDreamInSupabase.mockImplementation(async (dream: DreamAnalysis) => dream);
      await act(async () => { await hook.result.current.reloadDreams(); });
      await waitFor(() => expect(mockUpdateDreamInSupabase).toHaveBeenCalledWith(expect.objectContaining({ remoteId: 1872, title: 'Edited while uploading' })));
      expect(hook.result.current.dreams[0].title).toBe('Edited while uploading');
      expect(queue).toEqual([]);
    });

    it('does not restore a create rejected after the user deleted it', async () => {
      setMockUser({ id: 'user-1' });
      const original = buildDream({ id: 873, clientRequestId: 'upload-873' });
      let cache = [original];
      let queue = [legacyMutation({ id: 'create-873', type: 'create', dream: original, createdAt: 1 })];
      mockGetCachedRemoteDreams.mockImplementation(async () => loadedDreams(cache));
      mockSaveCachedRemoteDreams.mockImplementation(async (value: DreamAnalysis[]) => { cache = value; });
      mockGetPendingDreamMutations.mockImplementation(async () => queue);
      mockSavePendingDreamMutations.mockImplementation(async (value: DreamMutation[]) => { queue = value; });
      mockFetchDreamsFromSupabase.mockResolvedValue([]);
      let rejectUpload!: (error: Error) => void;
      mockCreateDreamInSupabase.mockReturnValue(new Promise((_resolve, reject) => { rejectUpload = reject; }));
      const hook = await renderLoadedDreamJournal();
      let replay!: Promise<void>;
      await act(async () => { replay = hook.result.current.retryDreamSync(873); });
      await waitFor(() => expect(mockCreateDreamInSupabase).toHaveBeenCalledTimes(1));
      await act(async () => { await hook.result.current.deleteDream(873); });
      await act(async () => { rejectUpload(new Error('network response lost')); await replay; });
      expect(hook.result.current.dreams).toEqual([]);
      expect(cache).toEqual([]);
      expect(queue).toEqual([expect.objectContaining({ operation: 'delete' })]);
    });

    it('does not rehydrate a consumed create queue when an old cache read completes', async () => {
      setMockUser({ id: 'user-1' });
      const original = buildDream({ id: 875, clientRequestId: 'upload-875' });
      let cache = [original];
      let queue = [legacyMutation({ id: 'create-875', type: 'create', dream: original, createdAt: 1 })];
      mockGetCachedRemoteDreams.mockImplementation(async () => loadedDreams(cache));
      mockSaveCachedRemoteDreams.mockImplementation(async (value: DreamAnalysis[]) => { cache = value; });
      mockGetPendingDreamMutations.mockImplementation(async () => queue);
      mockSavePendingDreamMutations.mockImplementation(async (value: DreamMutation[]) => { queue = value; });
      mockFetchDreamsFromSupabase.mockResolvedValue([]);
      let finishCreate!: (dream: DreamAnalysis) => void;
      mockCreateDreamInSupabase.mockReturnValueOnce(new Promise((resolve) => { finishCreate = resolve; }));
      const hook = await renderLoadedDreamJournal();
      let finishCacheRead!: (value: DreamListReadResult) => void;
      mockGetCachedRemoteDreams.mockReturnValueOnce(new Promise((resolve) => { finishCacheRead = resolve; }));
      let reload!: Promise<void>;
      await act(async () => { reload = hook.result.current.reloadDreams(); });
      await act(async () => {
        const retry = hook.result.current.retryDreamSync(875);
        finishCreate({ ...original, remoteId: 1875 });
        await retry;
      });
      expect(queue).toEqual([]);
      expect(hook.result.current.dreams[0]).toMatchObject({ remoteId: 1875, syncState: 'clean' });
      mockDeleteDreamFromSupabase.mockResolvedValue(undefined);
      await act(async () => { await hook.result.current.deleteDream(875); });
      expect(cache).toEqual([]);
      await act(async () => { finishCacheRead(loadedDreams([original])); await reload; });
      expect(hook.result.current.dreams).toEqual([]);
      expect(queue).toEqual([]);
      expect(mockCreateDreamInSupabase).toHaveBeenCalledTimes(1);
      expect(mockSavePendingDreamMutations).toHaveBeenLastCalledWith([], 'user:user-1');
    });

    it('deletes dream locally when not authenticated', async () => {
      const existingDream = buildDream({ id: 1 });
      setSavedDreams([existingDream]);

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.deleteDream(1);
      });

      expect(result.current.dreams).toHaveLength(0);
      expect(mockSaveDreams).toHaveBeenCalledWith([]);
    });

    it('keeps a guest dream when its lifetime count cannot be preserved before deletion', async () => {
      setSavedDreams([buildDream({ id: 1 })]);
      const { result } = await renderLoadedDreamJournal();
      mockPreserveGuestDreamRecordingCountBeforeDeletion.mockRejectedValueOnce(new Error('journal unreadable'));

      await act(async () => {
        await expect(result.current.deleteDream(1)).rejects.toThrow('journal unreadable');
      });
      expect(mockSaveDreams).not.toHaveBeenCalled();
      expect(result.current.dreams).toHaveLength(1);
    });

    it.each([
      ['deletes a dream just talked about', { chatHistory: [{ id: 'question', role: 'user' as const, text: 'Why the tide?' }] }, true],
      ['shows the conflict when its writing changed elsewhere', { title: 'Title from another device' }, false],
    ])('%s, refused for a newer revision', async (_case: string, change: Partial<DreamAnalysis>, removed: boolean) => {
      setMockUser({ id: 'user-1' });
      const known = buildDream({ id: 1, remoteId: 101, revisionId: 'revision-1' });
      mockFetchDreamsFromSupabase.mockResolvedValue([known]);
      mockDeleteDreamFromSupabase.mockImplementation(async (_id: number, revision?: string) => {
        if (revision !== 'revision-2') throw Object.assign(new Error('conflict'), { code: 'CONFLICT', remoteDream: { ...known, ...change, revisionId: 'revision-2' } });
      });
      const { result } = await renderLoadedDreamJournal();
      await act(async () => { await result.current.deleteDream(1); });
      expect(mockDeleteDreamFromSupabase).toHaveBeenCalledTimes(removed ? 2 : 1);
      expect(result.current.dreams).toMatchObject(removed ? [] : [{ remoteId: 101, syncState: 'conflict' }]);
    });

    it('deletes dream from Supabase when authenticated', async () => {
      setMockUser({ id: 'user-1' });
      const existingDream = buildDream({ id: 1, remoteId: 101 });
      mockFetchDreamsFromSupabase.mockResolvedValue([existingDream]);
      mockDeleteDreamFromSupabase.mockResolvedValue(undefined);

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.deleteDream(1);
      });

      expect(mockDeleteDreamFromSupabase).toHaveBeenCalledWith(101, undefined);
      expect(result.current.dreams).toHaveLength(0);
    });

    it('queues delete when Supabase delete fails', async () => {
      setMockUser({ id: 'user-1' });
      const existingDream = buildDream({ id: 1, remoteId: 101 });
      mockFetchDreamsFromSupabase.mockResolvedValue([existingDream]);
      mockDeleteDreamFromSupabase.mockRejectedValue(new Error('Network error'));

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.deleteDream(1);
      });

      expect(mockSavePendingDreamMutations).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            type: 'delete',
            dreamId: 1,
            remoteId: 101,
          }),
        ]),
        'user:user-1'
      );
      expect(result.current.dreams).toHaveLength(0);
    });
  });

  it('promotes an explicitly selected identityless dream without duplicating it', async () => {
    const original = buildDream({ id: 899 });
    setSavedDreams([original]);
    const { result } = await renderLoadedDreamJournal();
    await act(async () => { await result.current.updateDream({ ...original, clientRequestId: 'promoted' }, original); });
    expect(result.current.dreams).toHaveLength(1);
    expect(result.current.dreams[0].clientRequestId).toBe('promoted');
  });

  it('rejects ambiguous promotion before a remote write', async () => {
    setMockUser({ id: 'user-1' });
    const first = buildDream({ id: 898, remoteId: 1898 });
    const second = buildDream({ id: 898, remoteId: 1899 });
    mockFetchDreamsFromSupabase.mockResolvedValue([first, second]);
    const { result } = await renderLoadedDreamJournal();
    await act(async () => {
      await expect(result.current.updateDream({ ...second, title: 'changed' }, 898)).rejects.toThrow('ambiguous');
    });
    expect(mockUpdateDreamInSupabase).not.toHaveBeenCalled();
  });

  it('targets only the selected same-date remote dream for favorite and deletion', async () => {
    setMockUser({ id: 'user-1' });
    const first = buildDream({ id: 900, remoteId: 1900, clientRequestId: 'first', isFavorite: false });
    const second = buildDream({ id: 900, remoteId: 1901, clientRequestId: 'second', isFavorite: false });
    mockFetchDreamsFromSupabase.mockResolvedValue([first, second]);
    mockUpdateDreamInSupabase.mockResolvedValue({ ...second, isFavorite: true });
    const { result } = await renderLoadedDreamJournal();
    await act(async () => { await expect(result.current.deleteDream(900)).rejects.toThrow('ambiguous'); });
    expect(mockDeleteDreamFromSupabase).not.toHaveBeenCalled();
    await act(async () => { await result.current.toggleFavorite(second); });
    expect(mockUpdateDreamInSupabase).toHaveBeenCalledWith(expect.objectContaining({ remoteId: 1901 }), expect.objectContaining({ keepLocalImageOnUploadFailure: true }));
    expect(result.current.dreams.find((dream: DreamAnalysis) => dream.remoteId === 1900)?.isFavorite).toBe(false);
    expect(result.current.dreams).toHaveLength(2);
    await act(async () => { await result.current.deleteDream(second); });
    expect(mockDeleteDreamFromSupabase).toHaveBeenCalledWith(1901, undefined);
    expect(result.current.dreams.map((dream: DreamAnalysis) => dream.remoteId)).toEqual([1900]);
  });

  describe('toggleFavorite', () => {

    it('updates favorite in Supabase when authenticated', async () => {
      setMockUser({ id: 'user-1' });
      const existingDream = buildDream({ id: 1, remoteId: 101, isFavorite: false });
      mockFetchDreamsFromSupabase.mockResolvedValue([existingDream]);
      mockUpdateDreamInSupabase.mockResolvedValue({ ...existingDream, isFavorite: true });

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.toggleFavorite(1);
      });

      expect(mockUpdateDreamInSupabase).toHaveBeenCalledWith(
        expect.objectContaining({ isFavorite: true, remoteId: 101 }),
        expect.objectContaining({ keepLocalImageOnUploadFailure: true })
      );
      expect(result.current.dreams[0].isFavorite).toBe(true);
    });

    it('rejects a missing dream target', async () => {
      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await expect(result.current.toggleFavorite(999)).rejects.toThrow('Dream identity is ambiguous or missing');
      });

      expect(mockSaveDreams).not.toHaveBeenCalled();
    });
  });

  describe('retryDreamSync', () => {
    it('rebuilds a missing update mutation for a failed remote sync', async () => {
      setMockUser({ id: 'user-1' });
      const failedSyncDream = buildDream({
        id: 1,
        remoteId: 101,
        revisionId: 'revision-1',
        syncState: 'failed',
        lastSyncError: 'Network error',
      });
      mockFetchDreamsFromSupabase.mockResolvedValue([failedSyncDream]);
      mockUpdateDreamInSupabase.mockImplementation(async (dream: DreamAnalysis) => ({
        ...dream,
        syncState: 'clean',
      }));

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.retryDreamSync(1);
      });

      expect(mockUpdateDreamInSupabase).toHaveBeenCalledWith(
        expect.objectContaining({ remoteId: 101 })
      );
    });
  });

  describe('resolveDreamConflict', () => {
    it.each(['edit', 'delete'] as const)('keeps a pending guest recovery under one writer during %s and reload', async (action: 'edit' | 'delete') => {
      setMockUser({ id: 'user-1' });
      mockGetDreamsMigrationSynced.mockResolvedValue(false);
      const personalNotes = [{ id: '11111111-1111-4111-8111-111111111111', text: 'Guest note', createdAt: 1, updatedAt: 1 }];
      const recovery = { userId: 'user-1', remoteId: 101, revisionId: 'r1', mutationId: 'recover', receiptId: 'recover' };
      const original = buildDream({ id: 1, clientRequestId: 'guest-edit-delete', personalNotes, migrationRecovery: recovery });
      let local: DreamAnalysis[] = [original];
      let cache: DreamAnalysis[] = [];
      let server: DreamAnalysis[] = [{ ...original, remoteId: 101, migrationRecovery: undefined, personalNotes: [] }];
      let owner: GuestDreamMigrationOwner | null = { userId: 'user-1', dreamIds: [1] };
      mockGetSavedDreams.mockImplementation(async () => loadedDreams(local));
      mockSaveDreams.mockImplementation(async (value: DreamAnalysis[]) => { local = JSON.parse(JSON.stringify(value)); });
      mockGetCachedRemoteDreams.mockImplementation(async () => loadedDreams(cache));
      mockSaveCachedRemoteDreams.mockImplementation(async (value: DreamAnalysis[]) => { cache = JSON.parse(JSON.stringify(value)); });
      mockGetGuestDreamMigrationOwner.mockImplementation(async () => owner);
      mockSetGuestDreamMigrationOwner.mockImplementation(async (value: GuestDreamMigrationOwner | null) => { owner = value; });
      mockFetchDreamsFromSupabase.mockImplementation(async () => server);
      mockCreateDreamInSupabase.mockRejectedValue(new Error('Network unavailable'));
      const hook = await renderLoadedDreamJournal();
      await act(async () => { await expect(hook.result.current.analyzeDream(1)).rejects.toThrow('must be synchronized'); });
      expect(mockAnalyzeDreamText).not.toHaveBeenCalled();
      if (action === 'edit') {
        mockNetworkState.isConnected = false;
        mockNetworkState.isInternetReachable = false;
        hook.rerender();
        await act(async () => { await hook.result.current.updateDream({ ...hook.result.current.dreams[0], title: 'Edited title', personalNotes: [{ ...personalNotes[0], text: 'Edited note' }] }); });
        expect(local[0]).toMatchObject({ title: 'Edited title', personalNotes: [{ text: 'Edited note' }], migrationRecovery: { receiptId: 'recover', localChanges: true } });
        expect(cache[0]).toMatchObject({ title: 'Edited title', personalNotes: [{ text: 'Edited note' }] });
        mockCreateDreamInSupabase.mockImplementation(async (dream: DreamAnalysis) => {
          server = [{ ...dream, remoteId: 101, revisionId: 'r2', migrationRecovery: undefined }];
          return server[0];
        });
      } else {
        mockDeleteDreamFromSupabase.mockImplementation(async () => { server = []; throw new Error('Deletion response lost'); });
        await act(async () => { await hook.result.current.deleteDream(1); });
        expect(local[0].migrationRecovery).toMatchObject({ operation: 'delete', remoteId: 101, revisionId: 'r1' });
        expect(local[0].personalNotes).toEqual(personalNotes);
        const deleteReceipt = local[0].migrationRecovery;
        mockDeleteDreamFromSupabase.mockResolvedValue(undefined);
        await act(async () => { await hook.result.current.reloadDreams(); });
        expect(mockDeleteDreamFromSupabase).toHaveBeenLastCalledWith(101, 'r1', deleteReceipt);
      }
      await act(async () => { await hook.result.current.reloadDreams(); });
      expect(local).toEqual([]);
      expect(owner).toBeNull();
      expect(cache).toEqual(action === 'delete' ? [] : [expect.objectContaining({ title: 'Edited title', personalNotes: [{ ...personalNotes[0], text: 'Edited note' }] })]);
      expect(mockSavePendingDreamMutations.mock.calls.flatMap(([queue]: [DreamMutation[]]) => queue)).toEqual([]);
      hook.unmount();
    });

    it.each(['keep_local', 'use_server'] as const)('resolves a guest recovery conflict with %s without an automatic overwrite or second writer', async (resolution: 'keep_local' | 'use_server') => {
      setMockUser({ id: 'user-1' });
      mockGetDreamsMigrationSynced.mockResolvedValue(false);
      const localNotes = [{ id: '11111111-1111-4111-8111-111111111111', text: 'Unsynced guest note', createdAt: 1, updatedAt: 1 }];
      const serverNotes = [{ id: '22222222-2222-4222-8222-222222222222', text: 'Other session note', createdAt: 2, updatedAt: 2 }];
      const recovery = { userId: 'user-1', remoteId: 101, revisionId: 'r1', mutationId: 'conflicting-mutation', receiptId: 'conflicting-receipt' };
      const original = buildDream({ id: 1, clientRequestId: 'guest-conflict', personalNotes: localNotes, migrationRecovery: recovery });
      const { migrationRecovery: _recovery, ...serverBase } = original;
      let server = { ...serverBase, remoteId: 101, revisionId: 'r2', personalNotes: serverNotes };
      let local: DreamAnalysis[] = [original];
      let cache: DreamAnalysis[] = [];
      let owner: GuestDreamMigrationOwner | null = { userId: 'user-1', dreamIds: [1] };
      mockGetSavedDreams.mockImplementation(async () => loadedDreams(local));
      mockSaveDreams.mockImplementation(async (value: DreamAnalysis[]) => { local = JSON.parse(JSON.stringify(value)); });
      mockGetCachedRemoteDreams.mockImplementation(async () => loadedDreams(cache));
      mockSaveCachedRemoteDreams.mockImplementation(async (value: DreamAnalysis[]) => { cache = JSON.parse(JSON.stringify(value)); });
      mockGetGuestDreamMigrationOwner.mockImplementation(async () => owner);
      mockSetGuestDreamMigrationOwner.mockImplementation(async (value: GuestDreamMigrationOwner | null) => { owner = value; });
      mockFetchDreamsFromSupabase.mockImplementation(async () => [server]);
      mockFetchDreamFromSupabase.mockImplementation(async () => server);
      mockCreateDreamInSupabase.mockRejectedValue(Object.assign(new Error('Revision conflict'), { code: 'CONFLICT', remoteDream: server }));
      const hook = await renderLoadedDreamJournal();
      await waitFor(() => expect(hook.result.current.dreams[0].syncState).toBe('conflict'));
      expect(local[0]).toMatchObject({ personalNotes: localNotes, syncState: 'conflict', conflictRemoteDream: server });
      expect(cache[0]).toMatchObject({ personalNotes: localNotes, syncState: 'conflict', conflictRemoteDream: server });
      expect(local[0].remoteId).toBeUndefined();
      const failedCalls = mockCreateDreamInSupabase.mock.calls.length;
      await act(async () => { await hook.result.current.reloadDreams(); await hook.result.current.retryDreamSync(1); });
      expect(mockCreateDreamInSupabase).toHaveBeenCalledTimes(failedCalls);
      mockCreateDreamInSupabase.mockImplementation(async (dream: DreamAnalysis) => {
        expect(dream.migrationRecovery).toMatchObject({ remoteId: 101, revisionId: 'r2' });
        expect(dream.migrationRecovery?.receiptId).not.toBe(recovery.receiptId);
        server = { ...server, revisionId: 'r3', personalNotes: localNotes };
        return server;
      });
      await act(async () => { await hook.result.current.resolveDreamConflict(1, resolution); });
      expect(local).toEqual([]);
      expect(owner).toBeNull();
      expect(cache[0].personalNotes).toEqual(resolution === 'keep_local' ? localNotes : serverNotes);
      expect(cache[0].migrationRecovery).toBeUndefined();
      expect(mockCreateDreamInSupabase).toHaveBeenCalledTimes(failedCalls + (resolution === 'keep_local' ? 1 : 0));
      expect(mockUpdateDreamInSupabase).not.toHaveBeenCalled();
      expect(mockSavePendingDreamMutations.mock.calls.flatMap(([queue]: [DreamMutation[]]) => queue)).toEqual([]);
      hook.unmount();
    });

    it('rebases the local version on the latest server revision before syncing it', async () => {
      setMockUser({ id: 'user-1' });
      const staleServerDream = buildDream({
        id: 1,
        remoteId: 101,
        revisionId: 'server-revision-old',
        title: 'Old server title',
      });
      const conflictedDream = buildDream({
        id: 1,
        remoteId: 101,
        revisionId: 'local-revision-stale',
        title: 'Successful local analysis',
        syncState: 'conflict',
        lastSyncError: 'Dream revision conflict',
        conflictRemoteDream: staleServerDream,
      });
      const latestServerDream = buildDream({
        id: 1,
        remoteId: 101,
        revisionId: 'server-revision-latest',
        title: 'Latest server title',
      });
      mockFetchDreamsFromSupabase.mockResolvedValue([conflictedDream]);
      mockFetchDreamFromSupabase.mockResolvedValue(latestServerDream);
      mockUpdateDreamInSupabase.mockImplementation(async (dream: DreamAnalysis) => ({
        ...dream,
        revisionId: 'server-revision-acked',
        syncState: 'clean',
      }));

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.resolveDreamConflict(1, 'keep_local');
      });

      expect(mockFetchDreamsFromSupabase).toHaveBeenCalledTimes(1);
      expect(mockFetchDreamFromSupabase).toHaveBeenCalledWith(101, 'user-1');
      expect(mockUpdateDreamInSupabase).toHaveBeenCalledWith(
        expect.objectContaining({
          remoteId: 101,
          revisionId: 'server-revision-latest',
          title: 'Successful local analysis',
        })
      );
    });

    it('loads the latest server version instead of a stale conflict snapshot', async () => {
      setMockUser({ id: 'user-1' });
      const conflictedDream = buildDream({
        id: 1,
        remoteId: 101,
        title: 'Successful local analysis',
        syncState: 'conflict',
        conflictRemoteDream: buildDream({
          id: 1,
          remoteId: 101,
          revisionId: 'server-revision-old',
          title: 'Old server title',
        }),
      });
      const latestServerDream = buildDream({
        id: 1,
        remoteId: 101,
        revisionId: 'server-revision-latest',
        title: 'Latest server title',
      });
      mockFetchDreamsFromSupabase.mockResolvedValue([conflictedDream]);
      mockFetchDreamFromSupabase.mockResolvedValue(latestServerDream);

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.resolveDreamConflict(1, 'use_server');
      });

      expect(result.current.dreams[0]).toEqual(
        expect.objectContaining({
          revisionId: 'server-revision-latest',
          title: 'Latest server title',
          syncState: 'clean',
        })
      );
      expect(mockUpdateDreamInSupabase).not.toHaveBeenCalled();
    });
  });

  describe('image job reconciliation', () => {
    it('refreshes the worker-owned server revision without sending a redundant image update', async () => {
      setMockUser({ id: 'user-1' });
      const dreamBeforeImageCompletion = buildDream({
        id: 1,
        remoteId: 101,
        revisionId: 'revision-before-image',
        imageUrl: '',
        imageJobId: 'job-succeeded',
        imageJobStatus: 'running',
        imageJobRequestId: 'image-request-1',
      });
      const dreamAfterWorkerUpdate = buildDream({
        id: 1,
        remoteId: 101,
        revisionId: 'revision-after-image',
        imageUrl: 'https://example.com/generated-image.jpg',
        imageGenerationFailed: false,
      });
      mockFetchDreamsFromSupabase.mockResolvedValueOnce([dreamBeforeImageCompletion]);
      mockFetchDreamFromSupabase.mockResolvedValue(dreamAfterWorkerUpdate);
      mockGetPendingImageJobs.mockResolvedValue([
        {
          dreamId: 1,
          remoteDreamId: 101,
          jobId: 'job-succeeded',
          clientRequestId: 'image-request-1',
          status: 'running',
          requestedAt: Date.now(),
        },
      ]);
      mockGetImageGenerationJobStatus.mockResolvedValue({
        jobId: 'job-succeeded',
        status: 'succeeded',
        clientRequestId: 'image-request-1',
        resultPayload: {
          imageUrl: 'https://example.com/generated-image.jpg',
        },
      });

      const { result } = await renderLoadedDreamJournal();

      await waitFor(() => {
        expect(result.current.dreams[0]).toEqual(
          expect.objectContaining({
            revisionId: 'revision-after-image',
            imageUrl: 'https://example.com/generated-image.jpg',
            syncState: 'clean',
            imageJobId: undefined,
            imageJobStatus: undefined,
          })
        );
      }, FAST_WAIT_OPTIONS);

      expect(mockFetchDreamsFromSupabase).toHaveBeenCalledTimes(1);
      expect(mockFetchDreamFromSupabase).toHaveBeenCalledWith(101, 'user-1');
      expect(mockUpdateDreamInSupabase).not.toHaveBeenCalled();
    });

    it('invalidates quota after a terminal image success is reconciled from the server', async () => {
      setMockUser({ id: 'user-1' });
      const pendingDream = buildDream({
        id: 1,
        remoteId: 101,
        imageUrl: '',
        imageJobId: 'job-succeeded',
        imageJobStatus: 'running',
        imageJobRequestId: 'image-request-1',
      });
      mockFetchDreamsFromSupabase.mockResolvedValueOnce([pendingDream]);
      mockFetchDreamFromSupabase.mockResolvedValue({
        ...pendingDream,
        imageUrl: 'https://example.com/generated-image.jpg',
      });
      mockGetPendingImageJobs.mockResolvedValue([
        {
          dreamId: 1,
          remoteDreamId: 101,
          jobId: 'job-succeeded',
          clientRequestId: 'image-request-1',
          status: 'running',
          requestedAt: Date.now(),
        },
      ]);
      mockGetImageGenerationJobStatus.mockResolvedValue({
        jobId: 'job-succeeded',
        status: 'succeeded',
        clientRequestId: 'image-request-1',
        resultPayload: { imageUrl: 'https://example.com/generated-image.jpg' },
      });

      const { result } = await renderLoadedDreamJournal();

      await waitFor(() => {
        expect(result.current.dreams[0].imageUrl).toBe('https://example.com/generated-image.jpg');
      }, FAST_WAIT_OPTIONS);

      expect(mockInvalidateQuota).toHaveBeenCalledWith(expect.objectContaining({ id: 'user-1' }));
    });

    it('invalidates quota after a terminal image success is persisted when server refresh fails', async () => {
      setMockUser({ id: 'user-1' });
      const pendingDream = buildDream({
        id: 1,
        remoteId: 101,
        imageUrl: '',
        imageJobId: 'job-succeeded',
        imageJobStatus: 'running',
        imageJobRequestId: 'image-request-1',
      });
      mockFetchDreamsFromSupabase.mockResolvedValueOnce([pendingDream]);
      mockFetchDreamFromSupabase.mockRejectedValue(new Error('refresh failed'));
      mockGetPendingImageJobs.mockResolvedValue([
        {
          dreamId: 1,
          remoteDreamId: 101,
          jobId: 'job-succeeded',
          clientRequestId: 'image-request-1',
          status: 'running',
          requestedAt: Date.now(),
        },
      ]);
      mockGetImageGenerationJobStatus.mockResolvedValue({
        jobId: 'job-succeeded',
        status: 'succeeded',
        clientRequestId: 'image-request-1',
        resultPayload: { imageUrl: 'https://example.com/local-persist.jpg' },
      });

      const { result } = await renderLoadedDreamJournal();

      await waitFor(() => {
        expect(result.current.dreams[0].imageUrl).toBe('https://example.com/local-persist.jpg');
      }, FAST_WAIT_OPTIONS);

      expect(mockSavePendingImageJobs).toHaveBeenCalledWith([]);
      expect(result.current.dreams[0].imageJobId).toBeUndefined();
      expect(mockInvalidateQuota).toHaveBeenCalledWith(expect.objectContaining({ id: 'user-1' }));
    });

    it('leaves an image job alone when its dream is not in the journal on screen', async () => {
      setMockUser({ id: 'user-2' });
      mockFetchDreamsFromSupabase.mockResolvedValueOnce([buildDream({ id: 7, remoteId: 707 })]);
      mockGetPendingImageJobs.mockResolvedValue([
        {
          dreamId: 1,
          remoteDreamId: 101,
          jobId: 'job-of-another-account',
          clientRequestId: 'image-request-1',
          status: 'running',
          requestedAt: Date.now(),
        },
        // Reconciled after the foreign job in the same pass: its status request
        // shows that the pass has already handled the foreign job.
        {
          dreamId: 7,
          remoteDreamId: 707,
          jobId: 'job-on-screen',
          clientRequestId: 'image-request-7',
          status: 'running',
          requestedAt: Date.now(),
        },
      ]);

      await renderLoadedDreamJournal();
      await waitFor(() => {
        expect(mockGetImageGenerationJobStatus).toHaveBeenCalledWith('job-on-screen');
      }, FAST_WAIT_OPTIONS);

      expect(mockGetImageGenerationJobStatus).not.toHaveBeenCalledWith('job-of-another-account');
      for (const [savedJobs] of mockSavePendingImageJobs.mock.calls) {
        expect(savedJobs).toContainEqual(expect.objectContaining({ jobId: 'job-of-another-account' }));
      }
    });

    it('forgets an image job whose dream has been missing for more than a day', async () => {
      setMockUser({ id: 'user-2' });
      mockFetchDreamsFromSupabase.mockResolvedValueOnce([buildDream({ id: 7, remoteId: 707 })]);
      mockGetPendingImageJobs.mockResolvedValue([
        {
          dreamId: 1,
          remoteDreamId: 101,
          jobId: 'job-long-gone',
          clientRequestId: 'image-request-1',
          status: 'running',
          requestedAt: Date.now() - 25 * 60 * 60 * 1000,
        },
      ]);

      await renderLoadedDreamJournal();

      await waitFor(() => {
        expect(mockSavePendingImageJobs).toHaveBeenCalledWith([]);
      }, FAST_WAIT_OPTIONS);
      expect(mockGetImageGenerationJobStatus).not.toHaveBeenCalled();
    });

    it('invalidates quota after a terminal image success is persisted locally', async () => {
      const pendingDream = buildDream({
        id: 1,
        imageUrl: '',
        imageJobId: 'job-local-success',
        imageJobStatus: 'queued',
        imageJobRequestId: 'image-request-local',
      });
      setSavedDreams([pendingDream]);
      mockGetPendingImageJobs.mockResolvedValue([
        {
          dreamId: 1,
          jobId: 'job-local-success',
          clientRequestId: 'image-request-local',
          status: 'queued',
          requestedAt: Date.now(),
        },
      ]);
      mockGetImageGenerationJobStatus.mockResolvedValue({
        jobId: 'job-local-success',
        status: 'succeeded',
        clientRequestId: 'image-request-local',
        resultPayload: { imageUrl: 'https://example.com/guest-image.jpg' },
      });

      const { result } = await renderLoadedDreamJournal();

      await waitFor(() => {
        expect(result.current.dreams[0].imageUrl).toBe('https://example.com/guest-image.jpg');
      }, FAST_WAIT_OPTIONS);

      expect(mockInvalidateQuota).toHaveBeenCalledWith(null);
    });

    it('increments guest image quota after a terminal image success', async () => {
      const pendingDream = buildDream({
        id: 1,
        imageUrl: '',
        imageJobId: 'job-guest-image',
        imageJobStatus: 'queued',
        imageJobRequestId: 'image-request-guest',
      });
      setSavedDreams([pendingDream]);
      mockGetPendingImageJobs.mockResolvedValue([
        {
          dreamId: 1,
          jobId: 'job-guest-image',
          clientRequestId: 'image-request-guest',
          status: 'queued',
          requestedAt: Date.now(),
        },
      ]);
      mockGetImageGenerationJobStatus.mockResolvedValue({
        jobId: 'job-guest-image',
        status: 'succeeded',
        clientRequestId: 'image-request-guest',
        resultPayload: { imageUrl: 'https://example.com/guest-image-count.jpg' },
      });

      const { result } = await renderLoadedDreamJournal();

      await waitFor(() => {
        expect(result.current.dreams[0].imageUrl).toBe('https://example.com/guest-image-count.jpg');
      }, FAST_WAIT_OPTIONS);

      expect(mockIncrementLocalImageCount).toHaveBeenCalledTimes(1);
      expect(mockIncrementLocalImageCount).toHaveBeenCalledWith({ jobId: 'job-guest-image' });
      expect(mockInvalidateQuota).toHaveBeenCalledWith(null);
      expect(mockIncrementLocalImageCount.mock.invocationCallOrder[0]).toBeLessThan(
        mockInvalidateQuota.mock.invocationCallOrder[0]
      );
    });

    it('does not increment guest image quota for authenticated users', async () => {
      setMockUser({ id: 'user-1' });
      const pendingDream = buildDream({
        id: 1,
        remoteId: 101,
        imageUrl: '',
        imageJobId: 'job-auth-image',
        imageJobStatus: 'queued',
        imageJobRequestId: 'image-request-auth',
      });
      mockFetchDreamsFromSupabase.mockResolvedValue([pendingDream]);
      mockGetPendingImageJobs.mockResolvedValue([
        {
          dreamId: 1,
          jobId: 'job-auth-image',
          clientRequestId: 'image-request-auth',
          status: 'queued',
          requestedAt: Date.now(),
        },
      ]);
      mockGetImageGenerationJobStatus.mockResolvedValue({
        jobId: 'job-auth-image',
        status: 'succeeded',
        clientRequestId: 'image-request-auth',
        resultPayload: { imageUrl: 'https://example.com/auth-image.jpg' },
      });
      mockFetchDreamFromSupabase.mockResolvedValue({
        ...pendingDream,
        imageUrl: 'https://example.com/auth-image.jpg',
      });

      const { result } = await renderLoadedDreamJournal();

      await waitFor(() => {
        expect(result.current.dreams[0].imageUrl).toBe('https://example.com/auth-image.jpg');
      }, FAST_WAIT_OPTIONS);

      expect(mockIncrementLocalImageCount).not.toHaveBeenCalled();
      expect(mockInvalidateQuota).toHaveBeenCalledWith(expect.objectContaining({ id: 'user-1' }));
    });

    it('keeps the pending image job when guest quota claim fails then counts once on retry', async () => {
      jest.useFakeTimers();
      mockIncrementLocalImageCount
        .mockRejectedValueOnce(new Error('image ledger unavailable'))
        .mockResolvedValueOnce(1);
      const pendingDream = buildDream({
        id: 1,
        imageUrl: '',
        imageJobId: 'job-guest-claim-retry',
        imageJobStatus: 'queued',
        imageJobRequestId: 'image-request-guest-retry',
      });
      setSavedDreams([pendingDream]);
      mockGetPendingImageJobs.mockResolvedValue([
        {
          dreamId: 1,
          jobId: 'job-guest-claim-retry',
          clientRequestId: 'image-request-guest-retry',
          status: 'queued',
          requestedAt: Date.now(),
        },
      ]);
      mockGetImageGenerationJobStatus.mockResolvedValue({
        jobId: 'job-guest-claim-retry',
        status: 'succeeded',
        clientRequestId: 'image-request-guest-retry',
        resultPayload: { imageUrl: 'https://example.com/guest-claim-retry.jpg' },
      });

      try {
        const { result } = await renderLoadedDreamJournal();

        await waitFor(() => {
          expect(result.current.dreams[0].imageUrl).toBe('https://example.com/guest-claim-retry.jpg');
        }, FAST_WAIT_OPTIONS);

        await waitFor(() => {
          expect(mockIncrementLocalImageCount).toHaveBeenCalledTimes(1);
        }, FAST_WAIT_OPTIONS);
        expect(mockSavePendingImageJobs).not.toHaveBeenCalledWith([]);

        await act(async () => {
          jest.advanceTimersByTime(2000);
        });

        await waitFor(() => {
          expect(mockIncrementLocalImageCount).toHaveBeenCalledTimes(2);
        }, FAST_WAIT_OPTIONS);
        await waitFor(() => {
          expect(mockSavePendingImageJobs).toHaveBeenCalledWith([]);
        }, FAST_WAIT_OPTIONS);

        expect(mockIncrementLocalImageCount.mock.calls).toEqual([
          [{ jobId: 'job-guest-claim-retry' }],
          [{ jobId: 'job-guest-claim-retry' }],
        ]);
      } finally {
        jest.useRealTimers();
      }
    });

    it('does not increment guest image quota after a terminal image failure', async () => {
      const pendingDream = buildDream({
        id: 1,
        imageUrl: '',
        imageJobId: 'job-guest-fail',
        imageJobStatus: 'running',
        imageJobRequestId: 'image-request-guest-fail',
      });
      setSavedDreams([pendingDream]);
      mockGetPendingImageJobs.mockResolvedValue([
        {
          dreamId: 1,
          jobId: 'job-guest-fail',
          clientRequestId: 'image-request-guest-fail',
          status: 'running',
          requestedAt: Date.now(),
        },
      ]);
      mockGetImageGenerationJobStatus.mockResolvedValue({
        jobId: 'job-guest-fail',
        status: 'failed',
        clientRequestId: 'image-request-guest-fail',
        errorCode: 'IMAGE_PROVIDER_FAILED',
        errorMessage: 'provider failed',
      });

      const { result } = await renderLoadedDreamJournal();

      await waitFor(() => {
        expect(result.current.dreams[0].imageJobId).toBeUndefined();
      }, FAST_WAIT_OPTIONS);

      expect(mockIncrementLocalImageCount).not.toHaveBeenCalled();
    });

    it('records mock image quota before invalidating on terminal success', async () => {
      mockEnvState.mockMode = true;
      const pendingDream = buildDream({
        id: 1,
        imageUrl: '',
        imageJobId: 'job-mock-success',
        imageJobStatus: 'queued',
        imageJobRequestId: 'image-request-mock',
      });
      setSavedDreams([pendingDream]);
      mockGetPendingImageJobs.mockResolvedValue([
        {
          dreamId: 1,
          jobId: 'job-mock-success',
          clientRequestId: 'image-request-mock',
          status: 'queued',
          requestedAt: Date.now(),
        },
      ]);
      mockGetImageGenerationJobStatus.mockResolvedValue({
        jobId: 'job-mock-success',
        status: 'succeeded',
        clientRequestId: 'image-request-mock',
        resultPayload: { imageUrl: 'https://example.com/mock-image.jpg' },
      });

      const { result } = await renderLoadedDreamJournal();

      await waitFor(() => {
        expect(result.current.dreams[0].imageUrl).toBe('https://example.com/mock-image.jpg');
      }, FAST_WAIT_OPTIONS);

      expect(mockMarkMockImage).toHaveBeenCalledTimes(1);
      expect(mockMarkMockImage).toHaveBeenCalledWith({ id: 1 });
      expect(mockInvalidateQuota).toHaveBeenCalledWith(null);
      expect(mockMarkMockImage.mock.invocationCallOrder[0]).toBeLessThan(
        mockInvalidateQuota.mock.invocationCallOrder[0]
      );
    });

    it('invalidates quota after terminal image success even if markMockImage fails', async () => {
      mockEnvState.mockMode = true;
      mockMarkMockImage.mockRejectedValueOnce(new Error('mock image counter failed'));
      const pendingDream = buildDream({
        id: 1,
        imageUrl: '',
        imageJobId: 'job-mock-counter-fail',
        imageJobStatus: 'queued',
        imageJobRequestId: 'image-request-mock-fail',
      });
      setSavedDreams([pendingDream]);
      mockGetPendingImageJobs.mockResolvedValue([
        {
          dreamId: 1,
          jobId: 'job-mock-counter-fail',
          clientRequestId: 'image-request-mock-fail',
          status: 'queued',
          requestedAt: Date.now(),
        },
      ]);
      mockGetImageGenerationJobStatus.mockResolvedValue({
        jobId: 'job-mock-counter-fail',
        status: 'succeeded',
        clientRequestId: 'image-request-mock-fail',
        resultPayload: { imageUrl: 'https://example.com/mock-counter-fail.jpg' },
      });

      const { result } = await renderLoadedDreamJournal();

      await waitFor(() => {
        expect(result.current.dreams[0].imageUrl).toBe('https://example.com/mock-counter-fail.jpg');
      }, FAST_WAIT_OPTIONS);

      expect(mockMarkMockImage).toHaveBeenCalledWith({ id: 1 });
      expect(mockInvalidateQuota).toHaveBeenCalledWith(null);
    });

    it('invalidates quota after terminal image success even if pending-job cleanup fails', async () => {
      const pendingDream = buildDream({
        id: 1,
        imageUrl: '',
        imageJobId: 'job-cleanup-fail',
        imageJobStatus: 'queued',
        imageJobRequestId: 'image-request-cleanup',
      });
      setSavedDreams([pendingDream]);
      mockGetPendingImageJobs.mockResolvedValue([
        {
          dreamId: 1,
          jobId: 'job-cleanup-fail',
          clientRequestId: 'image-request-cleanup',
          status: 'queued',
          requestedAt: Date.now(),
        },
      ]);
      mockGetImageGenerationJobStatus.mockResolvedValue({
        jobId: 'job-cleanup-fail',
        status: 'succeeded',
        clientRequestId: 'image-request-cleanup',
        resultPayload: { imageUrl: 'https://example.com/cleanup-fail.jpg' },
      });
      mockSavePendingImageJobs.mockRejectedValueOnce(new Error('cleanup failed'));

      const { result } = await renderLoadedDreamJournal();

      await waitFor(() => {
        expect(result.current.dreams[0].imageUrl).toBe('https://example.com/cleanup-fail.jpg');
      }, FAST_WAIT_OPTIONS);

      expect(mockInvalidateQuota).toHaveBeenCalledWith(null);
    });

    it('invalidates quota after a terminal image failure is persisted', async () => {
      const pendingDream = buildDream({
        id: 1,
        imageUrl: '',
        imageJobId: 'job-failed',
        imageJobStatus: 'running',
        imageJobRequestId: 'image-request-failed',
      });
      setSavedDreams([pendingDream]);
      mockGetPendingImageJobs.mockResolvedValue([
        {
          dreamId: 1,
          jobId: 'job-failed',
          clientRequestId: 'image-request-failed',
          status: 'running',
          requestedAt: Date.now(),
        },
      ]);
      mockGetImageGenerationJobStatus.mockResolvedValue({
        jobId: 'job-failed',
        status: 'failed',
        clientRequestId: 'image-request-failed',
        errorCode: 'IMAGE_PROVIDER_FAILED',
        errorMessage: 'illustration failed',
      });

      const { result } = await renderLoadedDreamJournal();

      await waitFor(() => {
        expect(result.current.dreams[0]).toEqual(
          expect.objectContaining({
            imageGenerationFailed: true,
            imageJobErrorCode: 'IMAGE_PROVIDER_FAILED',
            imageJobId: undefined,
          })
        );
      }, FAST_WAIT_OPTIONS);

      expect(mockInvalidateQuota).toHaveBeenCalledWith(null);
    });

    it.each(['queued', 'running'] as const)(
      'does not invalidate quota while an image job is %s',
      async (status: 'queued' | 'running') => {
        const pendingDream = buildDream({
          id: 1,
          imageUrl: '',
          imageJobId: 'job-active',
          imageJobStatus: status,
          imageJobRequestId: 'image-request-active',
        });
        setSavedDreams([pendingDream]);
        mockGetPendingImageJobs.mockResolvedValue([
          {
            dreamId: 1,
            jobId: 'job-active',
            clientRequestId: 'image-request-active',
            status,
            requestedAt: Date.now(),
          },
        ]);
        mockGetImageGenerationJobStatus.mockResolvedValue({
          jobId: 'job-active',
          status,
          clientRequestId: 'image-request-active',
        });

        await renderLoadedDreamJournal();

        await waitFor(() => {
          expect(mockGetImageGenerationJobStatus).toHaveBeenCalledWith('job-active');
        }, FAST_WAIT_OPTIONS);

        await act(async () => {
          await Promise.resolve();
        });

        expect(mockInvalidateQuota).not.toHaveBeenCalled();
      }
    );

    it('merges a fast image response into the latest analyzed dream state', async () => {
      let resolveImageStatus!: (value: {
        jobId: string;
        status: 'succeeded';
        clientRequestId: string;
        resultPayload: { imageUrl: string };
      }) => void;
      const imageStatusPromise = new Promise<{
        jobId: string;
        status: 'succeeded';
        clientRequestId: string;
        resultPayload: { imageUrl: string };
      }>((resolve) => {
        resolveImageStatus = resolve;
      });
      const pendingDream = buildDream({
        id: 1,
        interpretation: '',
        shareableQuote: '',
        imageUrl: '',
        isAnalyzed: false,
        analysisStatus: 'pending',
        imageJobId: 'job-fast',
        imageJobStatus: 'running',
        imageJobRequestId: 'image-request-fast',
      });
      setSavedDreams([pendingDream]);
      mockGetPendingImageJobs.mockResolvedValue([
        {
          dreamId: 1,
          jobId: 'job-fast',
          clientRequestId: 'image-request-fast',
          status: 'running',
          requestedAt: Date.now(),
        },
      ]);
      mockGetImageGenerationJobStatus.mockReturnValue(imageStatusPromise);

      const { result } = await renderLoadedDreamJournal();

      await waitFor(() => {
        expect(mockGetImageGenerationJobStatus).toHaveBeenCalledWith('job-fast');
      }, FAST_WAIT_OPTIONS);

      await act(async () => {
        await result.current.updateDream({
          ...result.current.dreams[0],
          title: 'Completed analysis',
          interpretation: 'The interpretation must survive image completion.',
          shareableQuote: 'Keep the latest state.',
          isAnalyzed: true,
          analysisStatus: 'done',
        });
      });

      await act(async () => {
        resolveImageStatus({
          jobId: 'job-fast',
          status: 'succeeded',
          clientRequestId: 'image-request-fast',
          resultPayload: { imageUrl: 'https://example.com/fast-image.jpg' },
        });
        await imageStatusPromise;
      });

      await waitFor(() => {
        expect(result.current.dreams[0]).toEqual(
          expect.objectContaining({
            title: 'Completed analysis',
            interpretation: 'The interpretation must survive image completion.',
            isAnalyzed: true,
            analysisStatus: 'done',
            imageUrl: 'https://example.com/fast-image.jpg',
          })
        );
      }, FAST_WAIT_OPTIONS);
    });
  });

  // Native recovery caught a completed durable job stranded as pending after
  // restart. Isolate account/edit races that a serial device run cannot time.
  describe('pending analysis recovery', () => {
    const requestId = '8a7d32e9-bc37-4cae-b9da-49de51ca7a2e';
    const pendingDream = () => buildDream({
      id: 1, remoteId: 101, analysisRequestId: requestId,
      analysisStatus: 'pending', isAnalyzed: false, syncState: 'clean',
      captureOriginalTranscript: 'Original voice capture',
    });

    beforeEach(() => {
      mockEnvState.analysisJobsEnabled = true;
      setMockUser({ id: 'user-1' });
    });

    it.each(['done', 'failed'] as const)('observes the %s result after rehydration without another admission', async (status: 'done' | 'failed') => {
      const pending = pendingDream();
      mockFetchDreamsFromSupabase.mockResolvedValue([pending]);
      mockFetchDreamFromSupabase.mockResolvedValueOnce(pending).mockResolvedValue({
        ...pending, title: 'Recovered server result', analysisStatus: status,
        isAnalyzed: status === 'done', captureOriginalTranscript: undefined,
      });
      const { result, unmount } = await renderLoadedDreamJournal();
      await waitFor(() => expect(result.current.dreams[0]?.analysisStatus).toBe(status), { timeout: 2500 });
      expect(result.current.dreams[0]).toMatchObject({
        title: 'Recovered server result', captureOriginalTranscript: 'Original voice capture',
        analysisRequestId: status === 'done' ? requestId : undefined,
      });
      if (status === 'done') expect(getDreamAnalysisFreshness(result.current.dreams[0])).toBe('fresh');
      expect(mockFetchDreamFromSupabase).toHaveBeenCalledWith(101, 'user-1');
      expect(mockSubmitDreamAnalysisJob).not.toHaveBeenCalled();
      expect(mockAnalyzeDreamText).not.toHaveBeenCalled();
      expect(mockUpdateDreamInSupabase).not.toHaveBeenCalled();
      expect(mockIncrementLocalAnalysisCount).not.toHaveBeenCalled();
      expect(mockInvalidateQuota).toHaveBeenCalled();
      unmount();
    });

    it('discards a previous account result after switching away and back', async () => {
      const pending = pendingDream();
      mockFetchDreamsFromSupabase.mockResolvedValue([pending]);
      let finish!: (dream: DreamAnalysis) => void;
      mockFetchDreamFromSupabase.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
      const { result, rerender, unmount } = await renderLoadedDreamJournal();
      await waitFor(() => expect(finish).toBeDefined());
      mockFetchDreamsFromSupabase.mockResolvedValue([]);
      setMockUser({ id: 'user-2' });
      rerender();
      await waitFor(() => expect(result.current.dreams).toEqual([]));
      setMockUser({ id: 'user-1' });
      rerender();
      await waitFor(() => expect(result.current.loaded).toBe(true));
      mockSaveCachedRemoteDreams.mockClear();
      await act(async () => { finish({ ...pending, title: 'Previous session result', analysisStatus: 'done', isAnalyzed: true }); });
      expect(result.current.dreams).toEqual([]);
      expect(mockSaveCachedRemoteDreams).not.toHaveBeenCalled();
      expect(mockInvalidateQuota).not.toHaveBeenCalled();
      unmount();
    });

    it('does not replace an edit completed while the analysis read was in flight', async () => {
      const pending = pendingDream();
      mockFetchDreamsFromSupabase.mockResolvedValue([pending]);
      let finish!: (dream: DreamAnalysis) => void;
      mockFetchDreamFromSupabase
        .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
        .mockImplementation(() => new Promise(() => {}));
      const { result, unmount } = await renderLoadedDreamJournal();
      await waitFor(() => expect(finish).toBeDefined());
      await act(async () => {
        await result.current.applyServerDreamState({ ...pending, transcript: 'An edited dream', title: 'My edit' });
      });
      mockSaveCachedRemoteDreams.mockClear();
      await act(async () => { finish({ ...pending, title: 'Stale analysis result', analysisStatus: 'done', isAnalyzed: true }); });
      expect(result.current.dreams[0]).toMatchObject({ transcript: 'An edited dream', title: 'My edit', analysisStatus: 'pending' });
      expect(mockSaveCachedRemoteDreams).not.toHaveBeenCalled();
      expect(mockInvalidateQuota).not.toHaveBeenCalled();
      unmount();
    });

    it('does not publish an old outcome after a newer request starts during the cache write', async () => {
      const pending = pendingDream();
      mockFetchDreamsFromSupabase.mockResolvedValue([pending]);
      mockFetchDreamFromSupabase.mockResolvedValue({
        ...pending, title: 'Recovered blocked write', analysisStatus: 'done', isAnalyzed: true,
      });
      let finishWrite!: () => void;
      mockSaveCachedRemoteDreams.mockImplementation(async (dreams: DreamAnalysis[]) => {
        if (dreams.some(dream => dream.title === 'Recovered blocked write')) {
          await new Promise<void>(resolve => { finishWrite = resolve; });
        }
      });
      const { result, unmount } = await renderLoadedDreamJournal();
      await waitFor(() => expect(finishWrite).toBeDefined());
      let newerWrite!: Promise<void>;
      act(() => {
        newerWrite = result.current.applyServerDreamState({
          ...pending, title: 'Newer request', analysisRequestId: '3f73ab45-9a14-4db9-94a3-d24724457d9e',
        });
      });
      await waitFor(() => expect(result.current.dreams[0]?.title).toBe('Newer request'));
      await act(async () => { finishWrite(); await newerWrite; });
      expect(result.current.dreams[0]).toMatchObject({ title: 'Newer request', analysisStatus: 'pending' });
      expect(result.current.lastAnalysisOutcome).toBeNull();
      expect(mockInvalidateQuota).not.toHaveBeenCalled();
      unmount();
    });

    it('ignores a terminal result for a different request', async () => {
      const pending = pendingDream();
      mockFetchDreamsFromSupabase.mockResolvedValue([pending]);
      mockFetchDreamFromSupabase.mockResolvedValue({
        ...pending, analysisRequestId: '3f73ab45-9a14-4db9-94a3-d24724457d9e',
        title: 'Another request', analysisStatus: 'done', isAnalyzed: true,
      });
      const { result, unmount } = await renderLoadedDreamJournal();
      await waitFor(() => expect(mockFetchDreamFromSupabase).toHaveBeenCalled());
      expect(result.current.dreams[0]).toMatchObject({ title: pending.title, analysisStatus: 'pending', analysisRequestId: requestId });
      expect(mockInvalidateQuota).not.toHaveBeenCalled();
      unmount();
    });
  });

  describe('analyzeDream', () => {
    beforeEach(() => {
      mockGetQuotaStatus.mockResolvedValue(buildQuotaStatus({ canAnalyze: true }));
      mockAnalyzeDreamText.mockResolvedValue({
        title: 'Analyzed Title',
        interpretation: 'Deep meaning',
        shareableQuote: 'Insightful quote',
        theme: 'surreal',
        dreamType: 'Lucid Dream',
        imagePrompt: 'A surreal landscape',
      });
      mockSubmitImageGenerationJob.mockResolvedValue({
        jobId: 'job-queued',
        status: 'queued',
        clientRequestId: 'image-job-request-queued',
      });
    });

    it('uses the durable server job for an authenticated synced dream', async () => {
      mockEnvState.analysisJobsEnabled = true;
      setMockUser({ id: 'user-1' });
      const requestId = '3f73ab45-9a14-4db9-94a3-d24724457d9e';
      const existingDream = buildDream({
        id: 1,
        remoteId: 101,
        isAnalyzed: false,
        analysisStatus: 'failed',
        analysisRequestId: requestId,
        imageUrl: '',
      });
      const analyzedRemote = buildDream({
        ...existingDream,
        title: 'Server-owned title',
        interpretation: 'Server-owned interpretation',
        isAnalyzed: true,
        analysisStatus: 'done',
      });
      mockFetchDreamsFromSupabase.mockResolvedValue([existingDream]);
      mockUpdateDreamInSupabase.mockImplementation(async (dream: DreamAnalysis) => ({ ...dream }));
      mockFetchDreamFromSupabase.mockResolvedValue(analyzedRemote);
      mockGetDreamAnalysisJobStatus.mockResolvedValue({
        jobId: 'analysis-job-1',
        status: 'succeeded',
        clientRequestId: requestId,
        resultPayload: {
          dreamId: 101,
          imageJob: {
            id: 'image-job-from-analysis',
            status: 'queued',
            client_request_id: requestId,
            dream_id: 101,
          },
        },
      });

      const { result } = await renderLoadedDreamJournal();

      await waitFor(() => expect(result.current.completeness.status).toBe('complete'));
      let analyzed: DreamAnalysis | undefined;
      await act(async () => {
        analyzed = await result.current.analyzeDream(1, existingDream.transcript, { lang: 'fr' });
      });

      expect(mockGetQuotaStatus).not.toHaveBeenCalled();
      expect(mockAnalyzeDreamText).not.toHaveBeenCalled();
      expect(mockSubmitImageGenerationJob).not.toHaveBeenCalled();
      expect(mockSubmitDreamAnalysisJob).toHaveBeenCalledWith({
        dreamId: 101,
        analysisRequestId: expect.any(String),
        lang: 'fr',
        replaceExistingImage: false,
      });
      expect(mockGetDreamAnalysisJobStatus).toHaveBeenCalledWith('analysis-job-1');
      expect(mockFetchDreamFromSupabase).toHaveBeenCalledWith(101, 'user-1');
      expect(mockSavePendingImageJobs).not.toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ jobId: 'image-job-from-analysis' }),
        ])
      );
      expect(analyzed).toEqual(expect.objectContaining({
        title: 'Server-owned title',
        interpretation: 'Server-owned interpretation',
        analysisStatus: 'done',
        isAnalyzed: true,
        imageJobId: undefined,
        imageJobStatus: undefined,
      }));
      expect(analyzed?.analysisTranscriptHash).toBe(hashDreamTranscript(existingDream.transcript));
      expect(getDreamAnalysisFreshness(analyzed)).toBe('fresh');
    });

    it('registers the image bundled with a Plus server analysis without a second request', async () => {
      mockEnvState.analysisJobsEnabled = true;
      setMockUser({ id: 'user-1' });
      mockSubscriptionStatus = { tier: 'plus' };
      const requestId = '3f73ab45-9a14-4db9-94a3-d24724457d9e';
      const existingDream = buildDream({
        id: 1,
        remoteId: 101,
        isAnalyzed: false,
        analysisStatus: 'failed',
        analysisRequestId: requestId,
        imageUrl: '',
      });
      const analyzedRemote = buildDream({
        ...existingDream,
        title: 'Server-owned title',
        interpretation: 'Server-owned interpretation',
        isAnalyzed: true,
        analysisStatus: 'done',
      });
      mockFetchDreamsFromSupabase.mockResolvedValue([existingDream]);
      mockUpdateDreamInSupabase.mockImplementation(async (dream: DreamAnalysis) => ({ ...dream }));
      mockFetchDreamFromSupabase.mockResolvedValue(analyzedRemote);
      mockGetDreamAnalysisJobStatus.mockResolvedValue({
        jobId: 'analysis-job-1',
        status: 'succeeded',
        clientRequestId: requestId,
        resultPayload: {
          dreamId: 101,
          imageJob: {
            id: 'image-job-from-analysis',
            status: 'queued',
            client_request_id: requestId,
            dream_id: 101,
          },
        },
      });

      const { result } = await renderLoadedDreamJournal();

      let analyzed: DreamAnalysis | undefined;
      await act(async () => {
        analyzed = await result.current.analyzeDream(1, existingDream.transcript, {
          lang: 'fr',
          replaceExistingImage: true,
        });
      });

      expect(mockSubmitDreamAnalysisJob).toHaveBeenCalledWith({
        dreamId: 101,
        analysisRequestId: expect.any(String),
        lang: 'fr',
        replaceExistingImage: true,
      });
      expect(mockSubmitImageGenerationJob).not.toHaveBeenCalled();
      expect(analyzed).toEqual(expect.objectContaining({
        title: 'Server-owned title',
        analysisStatus: 'done',
        imageJobId: 'image-job-from-analysis',
        imageJobStatus: 'queued',
      }));
    });

    it('keeps the analysis pending when its result read fails after the bundled image registers', async () => {
      mockEnvState.analysisJobsEnabled = true;
      setMockUser({ id: 'user-1' });
      mockSubscriptionStatus = { tier: 'plus' };
      const requestId = '3f73ab45-9a14-4db9-94a3-d24724457d9e';
      const existingDream = buildDream({
        id: 1,
        remoteId: 101,
        isAnalyzed: true,
        analysisStatus: 'done',
        analysisRequestId: requestId,
        interpretation: 'Previous interpretation',
        imageUrl: 'https://example.com/previous.webp',
      });
      let cache: DreamAnalysis[] = [];
      mockSaveCachedRemoteDreams.mockImplementation(async (value: DreamAnalysis[]) => { cache = value; });
      mockFetchDreamsFromSupabase.mockResolvedValue([existingDream]);
      mockUpdateDreamInSupabase.mockImplementation(async (dream: DreamAnalysis) => ({ ...dream }));
      mockFetchDreamFromSupabase.mockRejectedValue(new Error('Network request failed'));
      mockGetDreamAnalysisJobStatus.mockResolvedValue({
        jobId: 'analysis-job-1',
        status: 'succeeded',
        clientRequestId: requestId,
        resultPayload: {
          dreamId: 101,
          imageJob: {
            id: 'image-job-from-analysis',
            status: 'queued',
            client_request_id: requestId,
            dream_id: 101,
          },
        },
      });

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await expect(result.current.analyzeDream(1, existingDream.transcript, {
          lang: 'fr',
          replaceExistingImage: true,
        })).rejects.toThrow('Network request failed');
      });

      // The image job is durable, but the new interpretation was never read: a restart
      // must still find the analysis pending, not the previous reading marked complete.
      expect(cache.find((dream) => dream.remoteId === 101)).toEqual(expect.objectContaining({
        imageJobId: 'image-job-from-analysis',
        analysisStatus: 'pending',
        interpretation: 'Previous interpretation',
      }));
    });

    it('keeps the analysis pending when an image registers after its result read fails', async () => {
      mockEnvState.analysisJobsEnabled = true;
      setMockUser({ id: 'user-1' });
      const requestId = '3f73ab45-9a14-4db9-94a3-d24724457d9e';
      const existingDream = buildDream({
        id: 1,
        remoteId: 101,
        isAnalyzed: true,
        analysisStatus: 'done',
        analysisRequestId: requestId,
        interpretation: 'Previous interpretation',
        imageUrl: 'https://example.com/previous.webp',
      });
      let cache: DreamAnalysis[] = [];
      mockSaveCachedRemoteDreams.mockImplementation(async (value: DreamAnalysis[]) => { cache = value; });
      mockFetchDreamsFromSupabase.mockResolvedValue([existingDream]);
      mockUpdateDreamInSupabase.mockImplementation(async (dream: DreamAnalysis) => ({ ...dream }));
      mockFetchDreamFromSupabase.mockRejectedValue(new Error('Network request failed'));
      mockGetDreamAnalysisJobStatus.mockResolvedValue({
        jobId: 'analysis-job-1',
        status: 'succeeded',
        clientRequestId: requestId,
        resultPayload: { dreamId: 101 },
      });

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await expect(result.current.analyzeDream(1, existingDream.transcript, { lang: 'fr' }))
          .rejects.toThrow('Network request failed');
      });
      await act(async () => {
        await result.current.generateDreamImage(1);
      });

      // The new interpretation was never read: an image requested before any retry or
      // recovery must not mark the previous reading complete and hide it from recovery.
      expect(mockSubmitImageGenerationJob).toHaveBeenCalledTimes(1);
      expect(cache.find((dream) => dream.remoteId === 101)).toEqual(expect.objectContaining({
        imageJobId: 'job-queued',
        analysisStatus: 'pending',
        interpretation: 'Previous interpretation',
      }));
    });

    it('keeps the latest server revision when legacy image admission fails', async () => {
      setMockUser({ id: 'user-1' });
      const existingDream = buildDream({
        id: 1,
        remoteId: 101,
        revisionId: 'revision-before-analysis',
        isAnalyzed: false,
        analysisStatus: 'none',
        imageUrl: '',
      });
      mockFetchDreamsFromSupabase.mockResolvedValue([existingDream]);
      mockSubmitImageGenerationJob.mockRejectedValueOnce(
        Object.assign(new Error('Too many image requests'), { status: 429 })
      );
      mockUpdateDreamInSupabase
        .mockImplementationOnce(async (dream: DreamAnalysis) => ({
          ...dream,
          revisionId: 'revision-pending-acked',
        }))
        .mockImplementationOnce(async (dream: DreamAnalysis) => ({
          ...dream,
          revisionId: 'revision-analysis-acked',
        }))
        .mockImplementationOnce(async (dream: DreamAnalysis) => ({
          ...dream,
          revisionId: 'revision-image-failure-acked',
        }));

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.analyzeDream(1, existingDream.transcript, {
          lang: 'fr',
          replaceExistingImage: true,
        });
      });

      expect(mockUpdateDreamInSupabase).toHaveBeenCalledTimes(3);
      expect(mockUpdateDreamInSupabase.mock.calls[1]?.[0]).toEqual(
        expect.objectContaining({
          revisionId: 'revision-pending-acked',
          // Classed before its reading, the dream keeps its name.
          title: 'Test Dream',
          interpretation: 'Deep meaning',
          analysisStatus: 'done',
          isAnalyzed: true,
        })
      );
      expect(mockUpdateDreamInSupabase.mock.calls[2]?.[0]).toEqual(
        expect.objectContaining({
          revisionId: 'revision-analysis-acked',
          analysisStatus: 'done',
          imageGenerationFailed: true,
          imageJobErrorCode: 'IMAGE_JOB_SUBMISSION_FAILED',
        })
      );
      expect(result.current.dreams[0]).toEqual(
        expect.objectContaining({
          revisionId: 'revision-image-failure-acked',
          syncState: 'clean',
        })
      );
    });

    it('keeps the reading and leaves the illustration askable when consent is withdrawn before it is sent', async () => {
      setMockUser({ id: 'user-1' });
      const existingDream = buildDream({
        id: 1,
        remoteId: 101,
        isAnalyzed: false,
        analysisStatus: 'none',
        imageUrl: '',
      });
      mockFetchDreamsFromSupabase.mockResolvedValue([existingDream]);
      mockSubmitImageGenerationJob.mockRejectedValueOnce(new AiConsentWithdrawnError());
      mockUpdateDreamInSupabase.mockImplementation(async (dream: DreamAnalysis) => dream);

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.analyzeDream(1, existingDream.transcript, {
          lang: 'fr',
          replaceExistingImage: true,
        });
      });

      // Pending, then the reading: no third write records a failed illustration.
      expect(mockUpdateDreamInSupabase).toHaveBeenCalledTimes(2);
      expect(result.current.dreams[0]).toEqual(expect.objectContaining({
        analysisStatus: 'done',
        interpretation: 'Deep meaning',
        imageGenerationFailed: false,
        imageJobErrorCode: undefined,
      }));
    });

    it('keeps an accepted durable analysis pending when status observation goes offline', async () => {
      mockEnvState.analysisJobsEnabled = true;
      setMockUser({ id: 'user-1' });
      const requestId = '8a7d32e9-bc37-4cae-b9da-49de51ca7a2e';
      const existingDream = buildDream({
        id: 1,
        remoteId: 101,
        isAnalyzed: false,
        analysisStatus: 'pending',
        analysisRequestId: requestId,
      });
      mockFetchDreamsFromSupabase.mockResolvedValue([existingDream]);
      mockUpdateDreamInSupabase.mockImplementation(async (dream: DreamAnalysis) => ({ ...dream }));
      mockGetDreamAnalysisJobStatus.mockRejectedValue(new Error('Network unavailable'));

      const { result } = await renderLoadedDreamJournal();
      let observedError: unknown;
      await act(async () => {
        try {
          await result.current.analyzeDream(1, existingDream.transcript, { lang: 'fr' });
        } catch (error) {
          observedError = error;
        }
      });

      expect(observedError).toEqual(expect.objectContaining({ message: 'Network unavailable' }));
      expect(result.current.dreams[0]).toEqual(expect.objectContaining({
        analysisStatus: 'pending',
        analysisRequestId: requestId,
      }));
      expect(mockSubmitDreamAnalysisJob).toHaveBeenCalledTimes(1);
      expect(mockAnalyzeDreamText).not.toHaveBeenCalled();
    });

    it.each([false, true])('restores analysis state without a failure indicator on consent withdrawal (jobs=%s)', async (jobs: boolean) => {
      mockEnvState.analysisJobsEnabled = jobs;
      setMockUser({ id: 'user-1' });
      const existingDream = buildDream({ id: 1, remoteId: 101, isAnalyzed: false, analysisStatus: 'none' });
      mockFetchDreamsFromSupabase.mockResolvedValue([existingDream]);
      mockUpdateDreamInSupabase.mockImplementation(async (dream: DreamAnalysis) => ({ ...dream }));
      const withdrawal = new AiConsentWithdrawnError();
      const { result } = await renderLoadedDreamJournal();
      const withdraw = async () => {
        await result.current.updateDream({ ...result.current.dreams[0], title: 'Renamed meanwhile' });
        throw withdrawal;
      };
      if (jobs) mockSubmitDreamAnalysisJob.mockImplementationOnce(withdraw);
      else mockAnalyzeDreamText.mockImplementationOnce(withdraw);
      await act(async () => {
        await expect(result.current.analyzeDream(1, existingDream.transcript)).rejects.toBe(withdrawal);
      });
      expect(result.current.dreams[0]).toEqual(expect.objectContaining({
        analysisStatus: 'none', isAnalyzed: false, transcript: existingDream.transcript, title: 'Renamed meanwhile',
      }));
      expect(result.current.dreams[0].analysisRequestId).toBeUndefined();
      expect(result.current.lastAnalysisOutcome).toBeNull();
      expect(result.current.activeAnalysis).toBeNull();
      expect(mockUpdateDreamInSupabase.mock.calls.some(([dream]: [DreamAnalysis]) => dream.analysisStatus === 'failed')).toBe(false);
    });

    it.each([false, true])('keeps the admitted request pending when consent is withdrawn before a transport replay (jobs=%s)', async (jobs: boolean) => {
      mockEnvState.analysisJobsEnabled = jobs;
      setMockUser({ id: 'user-1' });
      const existingDream = buildDream({ id: 1, remoteId: 101, isAnalyzed: false, analysisStatus: 'none' });
      mockFetchDreamsFromSupabase.mockResolvedValue([existingDream]);
      mockUpdateDreamInSupabase.mockImplementation(async (dream: DreamAnalysis) => ({ ...dream }));
      const withdrawal = new AiConsentWithdrawnError();
      const originalFetch = global.fetch;
      const transport = jest.fn().mockRejectedValue(new TypeError('Reply lost'));
      global.fetch = transport;
      const submit = async () => {
        const { fetchJSON } = require('@/shared/network/http') as typeof import('@/shared/network/http');
        let checks = 0;
        return fetchJSON('https://example.test/analysis-jobs', {
          method: 'POST', body: { analysisRequestId: 'stable-key' }, retries: 1, retryDelay: 0,
          beforeRequest: async () => { if (++checks > 1) throw withdrawal; },
        });
      };
      if (jobs) mockSubmitDreamAnalysisJob.mockImplementationOnce(submit);
      else mockAnalyzeDreamText.mockImplementationOnce(submit);
      try {
        const { result } = await renderLoadedDreamJournal();
        await act(async () => {
          await expect(result.current.analyzeDream(1, existingDream.transcript)).rejects.toBe(withdrawal);
        });
        expect(transport).toHaveBeenCalledTimes(1);
        expect(wasHttpRequestDispatched(withdrawal)).toBe(true);
        const pending = result.current.dreams[0];
        expect(pending.analysisStatus).toBe('pending');
        expect(pending.analysisRequestId).toBeTruthy();
        expect(result.current.lastAnalysisOutcome).toBeNull();
        expect(result.current.activeAnalysis).toBeNull();
        expect(mockUpdateDreamInSupabase.mock.calls.some(([dream]: [DreamAnalysis]) => dream.analysisStatus !== 'pending')).toBe(false);
        if (jobs) {
          mockGetDreamAnalysisJobStatus.mockRejectedValueOnce(new Error('offline'));
          await act(async () => { await result.current.analyzeDream(1, existingDream.transcript).catch(() => undefined); });
          expect(mockSubmitDreamAnalysisJob.mock.calls[1][0].analysisRequestId).toBe(pending.analysisRequestId);
        }
      } finally { global.fetch = originalFetch; }
    });

    it('resumes an ambiguously submitted POST with the same key after a restart', async () => {
      mockEnvState.analysisJobsEnabled = true;
      setMockUser({ id: 'user-1' });
      const existingDream = buildDream({ id: 1, remoteId: 101, isAnalyzed: false, analysisStatus: 'none' });
      mockFetchDreamsFromSupabase.mockResolvedValue([existingDream]);
      mockUpdateDreamInSupabase.mockImplementation(async (dream: DreamAnalysis) => ({ ...dream }));
      mockSubmitDreamAnalysisJob.mockRejectedValueOnce(new TypeError('Network reply lost'));
      const first = await renderLoadedDreamJournal();
      await act(async () => {
        await expect(first.result.current.analyzeDream(1, existingDream.transcript)).rejects.toThrow('Network reply lost');
      });
      const pending = first.result.current.dreams[0];
      expect(pending.analysisStatus).toBe('pending');
      expect(pending.analysisRequestId).toBeTruthy();
      expect(first.result.current.lastAnalysisOutcome).toBeNull();
      first.unmount();
      setCachedRemoteDreams([pending]);
      mockFetchDreamsFromSupabase.mockResolvedValue([pending]);
      // Both the automatic read and the explicit retry still see the network failure.
      mockGetDreamAnalysisJobStatus.mockRejectedValue(new Error('Still offline'));
      const restarted = await renderLoadedDreamJournal();
      await act(async () => {
        await expect(restarted.result.current.analyzeDream(1, pending.transcript)).rejects.toThrow('Still offline');
      });
      expect(mockSubmitDreamAnalysisJob).toHaveBeenNthCalledWith(2, expect.objectContaining({
        analysisRequestId: pending.analysisRequestId,
      }));
    });

    it.each([
      [401, undefined, false], [408, undefined, false], [400, undefined, false],
      // Gateway-shaped codes do not prove the preceding POST was rejected.
      [403, 'UNKNOWN', false], [404, 'NOT_FOUND', false], [503, 'AI_ADMISSION_UNAVAILABLE', false],
      [429, 'QUOTA_EXCEEDED', true], [429, 'DAILY_ANALYSIS_LIMIT', true],
      [409, 'ANALYSIS_IDEMPOTENCY_KEY_REUSED', true], [404, 'DREAM_NOT_FOUND', true],
      [409, 'ANALYSIS_ALREADY_CLAIMED', true], [409, 'ANALYSIS_TRANSCRIPT_MISMATCH', true],
      [409, 'ANALYSIS_REQUEST_CONFLICT', true],
      [429, 'ANALYSIS_REQUEST_MISMATCH', true], [401, 'UNAUTHORIZED', false], [408, 'TIMEOUT', false],
      [400, 'INVALID_INPUT', true], [429, 'AI_ADMISSION_DENIED', true],
      [503, 'AI_GLOBAL_BACKLOG_LIMIT', true],
    ])('retains ambiguous admission keys and clears confirmed rejections (%s/%s)', async (status: number, code: string | undefined, rejected: boolean) => {
      mockEnvState.analysisJobsEnabled = true;
      setMockUser({ id: 'user-1' });
      const existingDream = buildDream({ id: 1, remoteId: 101, isAnalyzed: false, analysisStatus: 'none' });
      mockFetchDreamsFromSupabase.mockResolvedValue([existingDream]);
      mockFetchDreamFromSupabase.mockResolvedValue(existingDream);
      mockUpdateDreamInSupabase.mockImplementation(async (dream: DreamAnalysis) => ({ ...dream }));
      const error = Object.assign(new Error('submission response'), { status, body: { code } });
      mockSubmitDreamAnalysisJob.mockRejectedValueOnce(error);
      const { result } = await renderLoadedDreamJournal();
      await act(async () => { await result.current.analyzeDream(1, existingDream.transcript).catch(() => undefined); });
      const key = mockSubmitDreamAnalysisJob.mock.calls[0][0].analysisRequestId;
      expect(result.current.dreams[0].analysisStatus).toBe(rejected ? 'failed' : 'pending');
      expect(result.current.dreams[0].analysisRequestId).toBe(rejected ? undefined : key);
      if (!rejected) {
        expect(result.current.lastAnalysisOutcome).toBeNull();
        mockGetDreamAnalysisJobStatus.mockRejectedValueOnce(new Error('offline'));
        await act(async () => { await result.current.analyzeDream(1, existingDream.transcript).catch(() => undefined); });
        expect(mockSubmitDreamAnalysisJob.mock.calls[1][0].analysisRequestId).toBe(key);
        expect(mockUpdateDreamInSupabase.mock.calls.some(([dream]: [DreamAnalysis]) => dream.analysisStatus === 'failed')).toBe(false);
      }
    });

    it.each([
      [409, 'ANALYSIS_ALREADY_CLAIMED'], [409, 'ANALYSIS_TRANSCRIPT_MISMATCH'],
      [409, 'ANALYSIS_REQUEST_CONFLICT'],
      [429, 'ANALYSIS_REQUEST_MISMATCH'], [409, 'ANALYSIS_IDEMPOTENCY_KEY_REUSED'],
    ])('R4-A jobs path, post-lookup rejection %s/%s over three taps', async (status: number, code: string) => {
      mockEnvState.analysisJobsEnabled = true;
      setMockUser({ id: 'user-1' });
      const existingDream = buildDream({ id: 1, remoteId: 101, isAnalyzed: false, analysisStatus: 'none' });
      mockFetchDreamsFromSupabase.mockResolvedValue([existingDream]);
      mockFetchDreamFromSupabase.mockResolvedValue(existingDream);
      mockUpdateDreamInSupabase.mockImplementation(async (dream: DreamAnalysis) => ({ ...dream }));
      mockSubmitDreamAnalysisJob.mockRejectedValue(Object.assign(new Error(`HTTP ${status}`), { status, body: { code } }));
      const { result } = await renderLoadedDreamJournal();
      for (let i = 0; i < 3; i++) {
        await act(async () => { await result.current.analyzeDream(1, existingDream.transcript).catch(() => undefined); });
      }
      const keys = mockSubmitDreamAnalysisJob.mock.calls.map(([request]: any[]) => request.analysisRequestId);
      const d = result.current.dreams[0];
      expect(d.analysisStatus).toBe('failed');
      expect(d.analysisRequestId).toBeUndefined();
      expect(new Set(keys).size).toBe(3);
      expect(result.current.lastAnalysisOutcome?.status).toBe('failed');
    });

    it('asks again after a failure the server recorded under a revision this phone never read', async () => {
      mockEnvState.analysisJobsEnabled = true;
      setMockUser({ id: 'user-1' });
      const known = buildDream({ id: 1, remoteId: 101, revisionId: 'revision-1', isAnalyzed: false, analysisStatus: 'failed' });
      const failed = { ...known, revisionId: 'revision-2', analysisRequestId: '3f73ab45-9a14-4db9-94a3-d24724457d9e' };
      mockFetchDreamsFromSupabase.mockResolvedValue([known]);
      mockUpdateDreamInSupabase.mockImplementation(async (dream: DreamAnalysis) => {
        if (dream.revisionId !== 'revision-2') throw Object.assign(new Error('Dream revision conflict'), { code: 'CONFLICT', remoteDream: failed });
        return { ...dream, revisionId: 'revision-3' };
      });
      mockSubmitDreamAnalysisJob.mockRejectedValueOnce(new Error('Reply lost'));
      const { result } = await renderLoadedDreamJournal();
      await act(async () => { await result.current.analyzeDream(1, known.transcript).catch(() => undefined); });
      expect(mockSubmitDreamAnalysisJob).toHaveBeenCalledTimes(1);
      const { analysisRequestId } = mockSubmitDreamAnalysisJob.mock.calls[0][0];
      expect(result.current.dreams[0]).toMatchObject({ syncState: 'clean', revisionId: 'revision-3', analysisStatus: 'pending', analysisRequestId });
      expect(mockSavePendingDreamMutations.mock.calls.at(-1)?.[0] ?? []).toEqual([]);
    });

    it.each([
      ['received', { isAnalyzed: true, analysisStatus: 'done', interpretation: 'Reading from the tablet' }],
      ['asked for', { isAnalyzed: false, analysisStatus: 'pending' }],
    ] as const)('leaves the analysis another device %s in place instead of asking over it', async (_name: string, state: Partial<DreamAnalysis>) => {
      mockEnvState.analysisJobsEnabled = true;
      setMockUser({ id: 'user-1' });
      const known = buildDream({ id: 1, remoteId: 101, revisionId: 'revision-1', isAnalyzed: false, analysisStatus: 'none' });
      const theirs: DreamAnalysis = { ...known, ...state, revisionId: 'revision-2', analysisRequestId: '3f73ab45-9a14-4db9-94a3-d24724457d9e' };
      mockFetchDreamsFromSupabase.mockResolvedValue([known]);
      mockFetchDreamFromSupabase.mockResolvedValue(theirs);
      mockUpdateDreamInSupabase.mockRejectedValue(Object.assign(new Error('Dream revision conflict'), { code: 'CONFLICT', remoteDream: theirs }));
      const { result } = await renderLoadedDreamJournal();
      await act(async () => { await result.current.analyzeDream(1, known.transcript); });
      expect(mockUpdateDreamInSupabase).toHaveBeenCalledTimes(1);
      expect(mockSubmitDreamAnalysisJob).not.toHaveBeenCalled();
      expect(result.current.dreams[0]).toMatchObject({ ...state, syncState: 'clean', analysisRequestId: theirs.analysisRequestId });
      expect(result.current.lastAnalysisOutcome?.status).toBe(state.isAnalyzed ? 'done' : undefined);
    });

    it('asks again for a corrected story when another device only added a photo', async () => {
      mockEnvState.analysisJobsEnabled = true;
      setMockUser({ id: 'user-1' });
      const known = buildDream({ id: 1, remoteId: 101, revisionId: 'revision-1', isAnalyzed: true, analysisStatus: 'done', analyzedAt: 5_000,
        interpretation: 'First reading', analysisRequestId: '3f73ab45-9a14-4db9-94a3-d24724457d9e' });
      const withPhoto: DreamAnalysis = { ...known, revisionId: 'revision-2', imageUrl: 'https://example.com/photo.jpg', imageSource: 'user', analysisRequestId: '7777ab45-9a14-4db9-94a3-d24724457d9e' };
      mockFetchDreamsFromSupabase.mockResolvedValue([known]);
      mockUpdateDreamInSupabase.mockRejectedValue(Object.assign(new Error('Dream revision conflict'), { code: 'CONFLICT', remoteDream: withPhoto }));
      mockSubmitDreamAnalysisJob.mockRejectedValue(new Error('asked'));
      const { result } = await renderLoadedDreamJournal();
      await act(async () => { await expect(result.current.analyzeDream(1, known.transcript)).rejects.toThrow('asked'); });
      expect(mockSubmitDreamAnalysisJob).toHaveBeenCalledTimes(1);
    });

    it('keeps a conflict when a request already waiting is tried again', async () => {
      mockEnvState.analysisJobsEnabled = true;
      setMockUser({ id: 'user-1' });
      const known = buildDream({ id: 1, remoteId: 101, revisionId: 'revision-1', title: 'Original title', isAnalyzed: false,
        analysisStatus: 'pending', analysisRequestId: '3f73ab45-9a14-4db9-94a3-d24724457d9e' });
      const remoteDream = { ...known, revisionId: 'revision-2', title: 'Title from another device' };
      mockFetchDreamsFromSupabase.mockResolvedValue([known]);
      mockGetPendingDreamMutations.mockImplementation(async () => mockSavePendingDreamMutations.mock.calls.at(-1)?.[0] ?? []);
      mockUpdateDreamInSupabase.mockRejectedValue(Object.assign(new Error('Dream revision conflict'), { code: 'CONFLICT', remoteDream }));
      const { result } = await renderLoadedDreamJournal();
      await act(async () => { await result.current.updateDream({ ...result.current.dreams[0], title: 'Local title' }); });
      await act(async () => { await expect(result.current.analyzeDream(1, known.transcript)).rejects.toThrow('must be synchronized'); });
      expect(result.current.dreams[0]).toMatchObject({ title: 'Local title', syncState: 'conflict' });
    });

    it('does not mark as failed the analysis that took over while its own request was refused', async () => {
      mockEnvState.analysisJobsEnabled = true;
      setMockUser({ id: 'user-1' });
      const known = buildDream({ id: 1, remoteId: 101, revisionId: 'revision-1', isAnalyzed: false, analysisStatus: 'none' });
      mockFetchDreamsFromSupabase.mockResolvedValueOnce([known]);
      mockUpdateDreamInSupabase.mockImplementation(async (dream: DreamAnalysis) => ({ ...dream, revisionId: 'revision-2' }));
      const { result } = await renderLoadedDreamJournal();
      mockSubmitDreamAnalysisJob.mockImplementation(async () => {
        mockFetchDreamsFromSupabase.mockResolvedValue([{ ...known, revisionId: 'revision-3', analysisStatus: 'pending', analysisRequestId: '3f73ab45-9a14-4db9-94a3-d24724457d9e' }]);
        await result.current.reloadDreams();
        throw Object.assign(new Error('busy'), { status: 409, body: { code: 'ANALYSIS_REQUEST_CONFLICT' } });
      });
      await act(async () => { await expect(result.current.analyzeDream(1, known.transcript)).rejects.toThrow('busy'); });
      expect(mockUpdateDreamInSupabase.mock.calls.map(([dream]: [DreamAnalysis]) => dream.analysisStatus)).toEqual(['pending']);
      expect(result.current.dreams[0]).toMatchObject({ analysisStatus: 'pending', analysisRequestId: '3f73ab45-9a14-4db9-94a3-d24724457d9e' });
    });

    it('leaves no reading in progress when the request never reached the server', async () => {
      mockEnvState.analysisJobsEnabled = true;
      setMockUser({ id: 'user-1' });
      const known = buildDream({ id: 1, remoteId: 101, revisionId: 'revision-1', isAnalyzed: false, analysisStatus: 'none' });
      mockFetchDreamsFromSupabase.mockResolvedValue([known]);
      mockGetPendingDreamMutations.mockImplementation(async () => mockSavePendingDreamMutations.mock.calls.at(-1)?.[0] ?? []);
      mockUpdateDreamInSupabase.mockRejectedValue(new Error('Network request failed'));
      mockSyncBatch.current = async () => { throw new Error('Network request failed'); };
      try {
        const { result } = await renderLoadedDreamJournal();
        await act(async () => { await expect(result.current.analyzeDream(1, known.transcript)).rejects.toThrow(); });
        expect(mockSubmitDreamAnalysisJob).not.toHaveBeenCalled();
        expect(result.current.dreams[0].analysisStatus).toBe('none');
        expect(result.current.dreams[0].analysisRequestId).toBeUndefined();
        expect((mockSavePendingDreamMutations.mock.calls.at(-1)![0] as DreamMutation[]).at(-1)!.payload.dream).toMatchObject({ analysisStatus: 'none' });
      } finally { mockSyncBatch.current = undefined; }
    });

    it('restores a Free stale reading locally and remotely when reanalysis is refused', async () => {
      mockEnvState.analysisJobsEnabled = true;
      setMockUser({ id: 'user-1' });
      mockSubscriptionStatus = { tier: 'free' };
      const { getDreamAnalysisState } = require('@/apps/dreamer/features/journal/usage') as typeof import('@/apps/dreamer/features/journal/usage');
      // Analyzed for an earlier transcript, then edited: freshness says stale, the UI offers re-analysis.
      const analyzed = buildDream({ id: 1, remoteId: 101, transcript: 'Edited transcript', interpretation: 'Old reading',
        isAnalyzed: true, analysisStatus: 'done', analysisTranscriptHash: hashDreamTranscript('Original transcript') });
      mockFetchDreamsFromSupabase.mockResolvedValue([analyzed]);
      // The server applies the client's own pending write (coalesce), so the recovery read sees it.
      let serverCopy: DreamAnalysis = { ...analyzed };
      mockUpdateDreamInSupabase.mockImplementation(async (dream: DreamAnalysis) => { serverCopy = { ...serverCopy, ...dream }; return { ...serverCopy }; });
      mockFetchDreamFromSupabase.mockImplementation(async () => ({ ...serverCopy }));
      mockSubmitDreamAnalysisJob.mockRejectedValue(Object.assign(new Error('already complete'), { status: 409, body: { code: 'ANALYSIS_ALREADY_COMPLETE' } }));
      const { result } = await renderLoadedDreamJournal();
      expect(getDreamAnalysisFreshness(result.current.dreams[0])).toBe('stale');
      for (let i = 0; i < 2; i++) {
        await act(async () => { await result.current.analyzeDream(1, analyzed.transcript).catch(() => undefined); });
      }
      const d = result.current.dreams[0];
      expect(d).toEqual(expect.objectContaining({ analysisStatus: 'done', isAnalyzed: true,
        interpretation: analyzed.interpretation, analysisTranscriptHash: analyzed.analysisTranscriptHash }));
      expect(getDreamAnalysisFreshness(d)).toBe('stale');
      expect(getDreamAnalysisState(d).isAnalyzed).toBe(true);
      expect(serverCopy).toEqual(expect.objectContaining({ analysisStatus: 'done', isAnalyzed: true,
        interpretation: analyzed.interpretation, analysisTranscriptHash: analyzed.analysisTranscriptHash }));
      expect(result.current.lastAnalysisOutcome).toBeNull();
      expect(mockGetDreamAnalysisJobStatus).not.toHaveBeenCalled();
      expect(mockAnalyzeDreamText).not.toHaveBeenCalled();
      expect(mockUpdateDreamInSupabase.mock.calls.some(([dream]: [DreamAnalysis]) => dream.analysisStatus === 'failed')).toBe(false);
    });

    it('keeps the key when fetchJSON loses a reply then receives an unknown gateway 404', async () => {
      mockEnvState.analysisJobsEnabled = true;
      setMockUser({ id: 'user-1' });
      const existingDream = buildDream({ id: 1, remoteId: 101, isAnalyzed: false, analysisStatus: 'none' });
      mockFetchDreamsFromSupabase.mockResolvedValue([existingDream]);
      mockUpdateDreamInSupabase.mockImplementation(async (dream: DreamAnalysis) => ({ ...dream }));
      const originalFetch = global.fetch;
      global.fetch = jest.fn()
        .mockRejectedValueOnce(new TypeError('Reply lost'))
        .mockResolvedValueOnce({ ok: false, status: 404, statusText: 'Not Found', headers: { get: () => 'application/json' }, text: async () => '{"code":"NOT_FOUND","message":"Requested function was not found"}' }) as any;
      mockSubmitDreamAnalysisJob.mockImplementationOnce(async (request: any) => {
        const { fetchJSON } = require('@/shared/network/http') as typeof import('@/shared/network/http');
        return fetchJSON('https://example.test/analysis-jobs', { method: 'POST', body: request, retries: 1, retryDelay: 0 });
      });
      try {
        const { result } = await renderLoadedDreamJournal();
        await act(async () => { await result.current.analyzeDream(1, existingDream.transcript).catch(() => undefined); });
        const requestId = mockSubmitDreamAnalysisJob.mock.calls[0][0].analysisRequestId;
        expect(global.fetch).toHaveBeenCalledTimes(2);
        expect(result.current.dreams[0]).toEqual(expect.objectContaining({
          analysisStatus: 'pending', analysisRequestId: requestId,
        }));
        expect(result.current.lastAnalysisOutcome).toBeNull();
        expect(mockUpdateDreamInSupabase.mock.calls.some(([dream]: [DreamAnalysis]) => dream.analysisStatus === 'failed')).toBe(false);
        mockGetDreamAnalysisJobStatus.mockRejectedValueOnce(new Error('Still offline'));
        await act(async () => { await result.current.analyzeDream(1, existingDream.transcript).catch(() => undefined); });
        expect(mockSubmitDreamAnalysisJob.mock.calls[1][0].analysisRequestId).toBe(requestId);
      } finally { global.fetch = originalFetch; }
    });

    it('recovers an already completed synchronous reading on job resume', async () => {
      mockEnvState.analysisJobsEnabled = true;
      setMockUser({ id: 'user-1' });
      const pending = buildDream({ id: 1, remoteId: 101, analysisStatus: 'none',
        analysisRequestId: '3f73ab45-9a14-4db9-94a3-d24724457d9e', isAnalyzed: false });
      mockFetchDreamsFromSupabase.mockResolvedValue([pending]);
      mockUpdateDreamInSupabase.mockImplementation(async (dream: DreamAnalysis) => ({ ...dream }));
      mockSubmitDreamAnalysisJob.mockRejectedValueOnce(Object.assign(new Error('already complete'), {
        status: 409, body: { code: 'ANALYSIS_ALREADY_COMPLETE' },
      }));
      mockFetchDreamFromSupabase.mockResolvedValue(buildDream({ ...pending,
        analysisStatus: 'done', isAnalyzed: true, interpretation: 'Saved server reading' }));
      const { result } = await renderLoadedDreamJournal();
      await act(async () => {
        const recovered = await result.current.analyzeDream(1, pending.transcript);
        expect(recovered.interpretation).toBe('Saved server reading');
      });
      expect(mockSubmitDreamAnalysisJob).toHaveBeenCalledTimes(1);
      expect(mockGetDreamAnalysisJobStatus).not.toHaveBeenCalled();
      expect(mockAnalyzeDreamText).not.toHaveBeenCalled();
      expect(result.current.dreams[0]).toEqual(expect.objectContaining({ analysisStatus: 'done', isAnalyzed: true }));
      expect(result.current.lastAnalysisOutcome?.status).toBe('done');
    });

    it('surfaces a durable analysis quota denial as an upgrade error', async () => {
      mockEnvState.analysisJobsEnabled = true;
      setMockUser({ id: 'user-1' });
      const existingDream = buildDream({
        id: 1,
        remoteId: 101,
        isAnalyzed: false,
        analysisStatus: 'failed',
      });
      mockFetchDreamsFromSupabase.mockResolvedValue([existingDream]);
      mockUpdateDreamInSupabase.mockImplementation(async (dream: DreamAnalysis) => ({ ...dream }));
      mockSubmitDreamAnalysisJob.mockRejectedValueOnce(Object.assign(
        new Error('HTTP 429 Too Many Requests'),
        {
          status: 429,
          body: {
            code: 'QUOTA_EXCEEDED',
            tier: 'free',
            usage: { analysis: { used: 6, limit: 3 } },
          },
        }
      ));

      const { result } = await renderLoadedDreamJournal();
      let observedError: unknown;
      await act(async () => {
        try {
          await result.current.analyzeDream(1, existingDream.transcript, { lang: 'fr' });
        } catch (error) {
          observedError = error;
        }
      });

      expect(observedError).toEqual(expect.objectContaining({
        code: QuotaErrorCode.ANALYSIS_LIMIT_REACHED,
        tier: 'free',
        canUpgrade: true,
      }));
      expect(mockGetDreamAnalysisJobStatus).not.toHaveBeenCalled();
      expect(result.current.dreams[0]).toEqual(expect.objectContaining({
        analysisStatus: 'failed',
      }));
    });

    it('marks a durable analysis failed only after the server reports a terminal failure', async () => {
      mockEnvState.analysisJobsEnabled = true;
      setMockUser({ id: 'user-1' });
      const requestId = '81ba9f69-eeba-4e18-8697-67fb1f36446e';
      const existingDream = buildDream({
        id: 1,
        remoteId: 101,
        isAnalyzed: false,
        analysisStatus: 'failed',
        analysisRequestId: requestId,
      });
      mockFetchDreamsFromSupabase.mockResolvedValue([existingDream]);
      mockUpdateDreamInSupabase.mockImplementation(async (dream: DreamAnalysis) => ({ ...dream }));
      mockGetDreamAnalysisJobStatus.mockResolvedValue({
        jobId: 'analysis-job-1',
        status: 'failed',
        clientRequestId: requestId,
        errorCode: 'PROVIDER_FAILED',
        errorMessage: 'Dream analysis failed',
      });

      const { result } = await renderLoadedDreamJournal();
      let observedError: unknown;
      await act(async () => {
        try {
          await result.current.analyzeDream(1, existingDream.transcript, { lang: 'fr' });
        } catch (error) {
          observedError = error;
        }
      });

      expect(observedError).toEqual(expect.objectContaining({ message: 'Dream analysis failed' }));
      expect(result.current.dreams[0]).toEqual(expect.objectContaining({
        analysisStatus: 'failed',
        analysisRequestId: undefined,
      }));
      expect(mockSubmitDreamAnalysisJob).toHaveBeenCalledTimes(1);
      const firstRequest = mockSubmitDreamAnalysisJob.mock.calls[0][0] as { analysisRequestId: string };
      // A terminal server failure was refunded; an explicit retry reserves anew.
      await act(async () => {
        await expect(result.current.analyzeDream(1, existingDream.transcript)).rejects.toThrow('Dream analysis failed');
      });
      const retryRequest = mockSubmitDreamAnalysisJob.mock.calls[1][0] as { analysisRequestId: string };
      expect(retryRequest.analysisRequestId).not.toBe(firstRequest.analysisRequestId);
      expect(firstRequest.analysisRequestId).not.toBe(requestId);
      expect(mockInvalidateQuota).toHaveBeenCalled();
    });

    it('checks quota before analyzing', async () => {
      mockGetQuotaStatus.mockResolvedValue(buildQuotaStatus({ canAnalyze: false }));
      const existingDream = buildDream({ id: 1, isAnalyzed: false, analysisStatus: 'none' });
      setSavedDreams([existingDream]);

      const { result } = await renderLoadedDreamJournal();

      await expect(async () => {
        await act(async () => {
          await result.current.analyzeDream(1, 'My dream transcript');
        });
      }).rejects.toThrow(QuotaError);

      expect(mockGetQuotaStatus).toHaveBeenCalledWith(null, 'guest');
    });

    it.each([
      ['a check that failed', () => mockGetQuotaStatus.mockRejectedValue(new Error('Quota request timeout'))],
      ['a guest quota that could not be read', () => mockGetQuotaStatus.mockResolvedValue(
        buildQuotaStatus({ canAnalyze: false, guestBootstrapStatus: 'degraded' })
      )],
    ])('leaves the decision to the server after %s', async (_case: string, answer: () => unknown) => {
      answer();
      const existingDream = buildDream({ id: 1, isAnalyzed: false, analysisStatus: 'none' });
      setSavedDreams([existingDream]);
      const { result } = await renderLoadedDreamJournal();

      await act(async () => { await result.current.analyzeDream(1, 'My dream transcript'); });

      expect(mockAnalyzeDreamText).toHaveBeenCalledTimes(1);
      expect(result.current.dreams[0]).toMatchObject({ isAnalyzed: true, analysisStatus: 'done' });
    });

    it('treats Supabase plus users as plus before RevenueCat resolves', async () => {
      setMockUser({ id: 'user-1', app_metadata: { tier: 'plus' } });
      mockSubscriptionStatus = null;
      mockGetQuotaStatus.mockResolvedValue(buildQuotaStatus({ tier: 'plus', canAnalyze: false }));

      const existingDream = buildDream({ id: 1, isAnalyzed: false, analysisStatus: 'none' });
      setSavedDreams([existingDream]);

      const { result } = await renderLoadedDreamJournal();

      await expect(async () => {
        await act(async () => {
          await result.current.analyzeDream(1, 'My dream transcript');
        });
      }).rejects.toThrow(QuotaError);

      expect(mockGetQuotaStatus).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'user-1' }),
        'plus'
      );
    });

    it('keeps the theme and type its pre-analysis gave a dream through its reading', async () => {
      setSavedDreams([buildDream({ id: 1, isAnalyzed: false, analysisStatus: 'none', theme: 'luminous', dreamType: 'Everyday Dream' })]);

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.analyzeDream(1, 'My dream transcript');
      });

      expect(result.current.dreams[0]).toEqual(expect.objectContaining({
        interpretation: 'Deep meaning', isAnalyzed: true, theme: 'luminous', dreamType: 'Everyday Dream',
      }));
    });

    // The mock analysis ignores the request context, so no journey sees a key that is not
    // sent: the next reading would then name a returning place under a new key.
    it('sends the dreamer\'s own symbols with a text analysis so their keys are reused', async () => {
      setSavedDreams([
        buildDream({ id: 1, isAnalyzed: false, analysisStatus: 'none' }),
        buildDream({
          id: 2, isAnalyzed: true, analysisStatus: 'done',
          symbols: [
            { name: 'Maison de grand-mère', meaning: 'Le seuil.', key: 'grandmother-house' },
            { name: 'Chat', meaning: 'Il veille.', symbolId: 'cat' },
          ],
        }),
      ]);

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.analyzeDream(1, 'My dream transcript');
      });

      expect(mockAnalyzeDreamText.mock.calls[0]?.[3]?.knownSymbols).toEqual([
        { key: 'grandmother-house', name: 'Maison de grand-mère' },
      ]);
    });

    it('reuses the analysis image prompt when queuing image generation', async () => {
      const existingDream = buildDream({
        id: 1,
        transcript: 'My dream transcript',
        isAnalyzed: false,
        analysisStatus: 'none',
        imageUrl: '',
      });
      setSavedDreams([existingDream]);

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.analyzeDream(1, 'My dream transcript', { replaceExistingImage: true });
      });

      expect(mockAnalyzeDreamText).toHaveBeenCalledWith('My dream transcript', undefined, 'mock-hash-fingerprint', {
        remoteDreamId: undefined,
        analysisRequestId: expect.any(String),
      });
      const analysisRequestId = mockAnalyzeDreamText.mock.calls[0]?.[3]?.analysisRequestId;
      expect(mockSubmitImageGenerationJob).toHaveBeenCalledWith(
        expect.objectContaining({
          clientRequestId: analysisRequestId,
          prompt: 'A surreal landscape',
          previousImageUrl: undefined,
        })
      );
      expect(mockSubmitImageGenerationJob).not.toHaveBeenCalledWith(
        expect.objectContaining({ transcript: 'My dream transcript' })
      );
      expect(mockInvalidateQuota).toHaveBeenCalled();
      expect(mockIncrementLocalAnalysisCount).toHaveBeenCalled();

      const analyzedDream = result.current.dreams[0];
      // A guest's dream keeps the name its seal gave it; the reading fills in the rest.
      expect(analyzedDream.title).toBe('Test Dream');
      expect(analyzedDream.interpretation).toBe('Deep meaning');
      expect(analyzedDream.imageUrl).toBe('');
      expect(analyzedDream.isAnalyzed).toBe(true);
      expect(analyzedDream.analysisStatus).toBe('done');
      expect(analyzedDream.imageJobId).toBe('job-queued');
      expect(analyzedDream.imageJobStatus).toBe('queued');
      expect(analyzedDream.analyzedAt).toBeDefined();
      expect(analyzedDream.clientUpdatedAt).toEqual(expect.any(Number));
      expect(analyzedDream.analysisTranscriptHash).toBe(hashDreamTranscript(analyzedDream.transcript));
      expect(getDreamAnalysisFreshness(analyzedDream)).toBe('fresh');
    });

    it('persists the guest interpretation before image admission completes', async () => {
      let resolveImageAdmission!: (value: {
        jobId: string;
        status: 'queued';
        clientRequestId: string;
      }) => void;
      const imageAdmissionPromise = new Promise<{
        jobId: string;
        status: 'queued';
        clientRequestId: string;
      }>((resolve) => {
        resolveImageAdmission = resolve;
      });
      const existingDream = buildDream({
        id: 1,
        interpretation: '',
        shareableQuote: '',
        isAnalyzed: false,
        analysisStatus: 'none',
        imageUrl: '',
      });
      setSavedDreams([existingDream]);
      mockSubmitImageGenerationJob.mockReturnValue(imageAdmissionPromise);

      const { result } = await renderLoadedDreamJournal();
      let analysisPromise!: Promise<DreamAnalysis>;

      act(() => {
        analysisPromise = result.current.analyzeDream(1, existingDream.transcript, {
          replaceExistingImage: true,
        });
      });

      await waitFor(() => {
        expect(mockSubmitImageGenerationJob).toHaveBeenCalled();
        expect(result.current.dreams[0]).toEqual(
          expect.objectContaining({
            title: 'Test Dream',
            interpretation: 'Deep meaning',
            isAnalyzed: true,
            analysisStatus: 'done',
          })
        );
      }, FAST_WAIT_OPTIONS);

      await act(async () => {
        resolveImageAdmission({
          jobId: 'job-queued',
          status: 'queued',
          clientRequestId: 'image-job-request-queued',
        });
        await analysisPromise;
      });
    });

    it('reuses an unclaimed persisted request id so the server can decide whether quota was spent', async () => {
      const persistedRequestId = '3f73ab45-9a14-4db9-94a3-d24724457d9e';
      const existingDream = buildDream({
        id: 1,
        isAnalyzed: false,
        analysisStatus: 'failed',
        analysisRequestId: persistedRequestId,
        imageUrl: '',
      });
      setSavedDreams([existingDream]);
      // The earlier attempt may have failed before admission. Only the server
      // knows whether this receipt was already spent.
      mockGetQuotaStatus.mockResolvedValue(buildQuotaStatus({ canAnalyze: false }));

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.analyzeDream(1, 'My dream transcript');
      });

      expect(mockGetQuotaStatus).not.toHaveBeenCalled();
      expect(mockAnalyzeDreamText).toHaveBeenCalledWith(
        'My dream transcript',
        undefined,
        'mock-hash-fingerprint',
        {
          remoteDreamId: undefined,
          analysisRequestId: persistedRequestId,
        }
      );
      expect(mockSubmitImageGenerationJob).not.toHaveBeenCalled();
      expect(result.current.dreams[0]).toEqual(
        expect.objectContaining({
          analysisRequestId: persistedRequestId,
          analysisStatus: 'done',
          isAnalyzed: true,
        })
      );
    });

    it.each([
      'ANALYSIS_ALREADY_CLAIMED',
      'ANALYSIS_TRANSCRIPT_MISMATCH',
      'ANALYSIS_IDEMPOTENCY_KEY_REUSED',
    ])('clears a non-reusable %s receipt before an explicit retry', async (code: string) => {
      const spentRequestId = '3f73ab45-9a14-4db9-94a3-d24724457d9e';
      setSavedDreams([buildDream({
        id: 1,
        isAnalyzed: false,
        analysisStatus: 'failed',
        analysisRequestId: spentRequestId,
      })]);
      mockAnalyzeDreamText.mockRejectedValueOnce(Object.assign(new Error('HTTP 409 Conflict'), {
        status: 409,
        body: { code },
      }));
      mockGetQuotaStatus.mockResolvedValue(buildQuotaStatus({ canAnalyze: true }));

      const { result } = await renderLoadedDreamJournal();
      await act(async () => {
        await expect(result.current.analyzeDream(1, 'My dream transcript')).rejects.toThrow('HTTP 409');
      });
      expect(result.current.dreams[0]).toEqual(expect.objectContaining({
        analysisStatus: 'failed',
        analysisRequestId: undefined,
      }));
      expect(mockInvalidateQuota).toHaveBeenCalled();

      await act(async () => {
        await result.current.analyzeDream(1, 'My dream transcript');
      });
      expect(mockGetQuotaStatus).toHaveBeenCalled();
      expect(mockAnalyzeDreamText.mock.calls[1]?.[3]?.analysisRequestId).not.toBe(spentRequestId);
      expect(result.current.dreams[0].analysisStatus).toBe('done');
    });

    it('resumes a persisted pending request without blocking on optimistic quota', async () => {
      const persistedRequestId = '9ae2bca5-975f-4f22-8d50-238aa6f67817';
      const existingDream = buildDream({
        id: 1,
        isAnalyzed: false,
        analysisStatus: 'pending',
        analysisRequestId: persistedRequestId,
        imageUrl: '',
      });
      setSavedDreams([existingDream]);
      mockGetQuotaStatus.mockResolvedValue(buildQuotaStatus({ canAnalyze: false }));

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.analyzeDream(1, 'My dream transcript');
      });

      expect(mockGetQuotaStatus).not.toHaveBeenCalled();
      expect(mockAnalyzeDreamText).toHaveBeenCalledWith(
        'My dream transcript',
        undefined,
        'mock-hash-fingerprint',
        expect.objectContaining({ analysisRequestId: persistedRequestId })
      );
      expect(result.current.dreams[0]).toEqual(
        expect.objectContaining({
          analysisRequestId: persistedRequestId,
          analysisStatus: 'done',
          isAnalyzed: true,
        })
      );
    });

    it('re-resolves an offline-created dream after sync before submitting the image job', async () => {
      setMockUser({ id: 'user-1' });
      const localDream = buildDream({
        id: 1,
        clientRequestId: 'offline-create-1',
        isAnalyzed: false,
        analysisStatus: 'none',
        imageUrl: '',
      });
      const syncedDream = {
        ...localDream,
        id: 1000,
        remoteId: 101,
        pendingSync: undefined,
      };

      mockFetchDreamsFromSupabase.mockResolvedValue([]);
      mockGetPendingDreamMutations.mockResolvedValue([
        legacyMutation({
          id: 'mutation-create-1',
          type: 'create',
          createdAt: Date.now(),
          dream: { ...localDream, pendingSync: true },
        }),
      ]);
      mockCreateDreamInSupabase.mockResolvedValue(syncedDream);
      mockUpdateDreamInSupabase.mockImplementation(async (dream: DreamAnalysis) => ({ ...dream }));

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.analyzeDream(1, 'My dream transcript', { replaceExistingImage: true });
      });

      expect(mockAnalyzeDreamText).toHaveBeenCalledWith('My dream transcript', undefined, undefined, {
        remoteDreamId: 101,
        analysisRequestId: expect.any(String),
      });
      expect(mockSubmitImageGenerationJob).toHaveBeenCalledWith(
        expect.objectContaining({
          dreamId: 101,
          prompt: 'A surreal landscape',
        })
      );
      expect(result.current.dreams).toHaveLength(1);
      expect(result.current.dreams[0]).toEqual(
        expect.objectContaining({
          id: 1,
          remoteId: 101,
          imageJobId: 'job-queued',
          imageJobStatus: 'queued',
        })
      );
    });

    it('marks image as failed if job submission fails and there is no existing image', async () => {
      const existingDream = buildDream({
        id: 1,
        isAnalyzed: false,
        analysisStatus: 'none',
        imageUrl: '',
      });
      setSavedDreams([existingDream]);
      mockSubmitImageGenerationJob.mockRejectedValue(new Error('Image generation failed'));

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.analyzeDream(1, 'My dream transcript', { replaceExistingImage: true });
      });

      const analyzedDream = result.current.dreams[0];
      expect(analyzedDream.isAnalyzed).toBe(true);
      expect(analyzedDream.imageGenerationFailed).toBe(true);
      expect(analyzedDream.imageJobId).toBeUndefined();
    });

    it('marks analysis as failed if analysis throws error', async () => {
      const existingDream = buildDream({
        id: 1,
        isAnalyzed: false,
        analysisStatus: 'none',
      });
      setSavedDreams([existingDream]);
      mockAnalyzeDreamText.mockRejectedValue(new Error('Analysis failed'));

      const { result } = await renderLoadedDreamJournal();

      let thrownError: Error | undefined;
      await act(async () => {
        try {
          await result.current.analyzeDream(1, 'My dream transcript');
        } catch (error) {
          thrownError = error as Error;
        }
      });

      expect(thrownError?.message).toBe('Analysis failed');

      await waitFor(() => {
        expect(result.current.dreams[0]?.analysisStatus).toBe('failed');
      }, FAST_WAIT_OPTIONS);

      const failedDream = result.current.dreams[0];
      expect(failedDream.analysisStatus).toBe('failed');
      expect(failedDream.isAnalyzed).toBe(false);
      expect(mockSubmitImageGenerationJob).not.toHaveBeenCalled();
    });

    it('never lets a failed or retried analysis rewrite the original transcript', async () => {
      const originalTranscript = 'Original remembered dream ' + 'x'.repeat(120);
      const existingDream = buildDream({
        id: 9,
        transcript: originalTranscript,
        interpretation: '',
        shareableQuote: '',
        isAnalyzed: false,
        analysisStatus: 'none',
        imageUrl: '',
      });
      setSavedDreams([existingDream]);
      mockAnalyzeDreamText
        .mockRejectedValueOnce(new Error('Analysis failed'))
        .mockResolvedValueOnce({
          title: 'AI title',
          interpretation: 'AI interpretation',
          shareableQuote: 'AI quote',
          theme: 'surreal',
          dreamType: 'Symbolic Dream',
          imagePrompt: 'prompt',
          transcript: 'AI rewritten transcript',
        });

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await expect(result.current.analyzeDream(9, originalTranscript)).rejects.toThrow('Analysis failed');
      });

      expect(result.current.dreams[0].transcript).toBe(originalTranscript);
      expect(result.current.dreams[0].analysisStatus).toBe('failed');
      expect(result.current.dreams[0].isAnalyzed).toBe(false);

      await act(async () => {
        await result.current.analyzeDream(9, originalTranscript);
      });

      expect(result.current.dreams[0].transcript).toBe(originalTranscript);
      expect(result.current.dreams[0].transcript).not.toBe('AI rewritten transcript');
      expect(result.current.dreams[0].interpretation).toBe('AI interpretation');
      expect(result.current.dreams[0].analysisStatus).toBe('done');
      expect(result.current.dreams[0].isAnalyzed).toBe(true);
    });

    it('keeps a story edited during analysis and marks the returned reading stale', async () => {
      const original = buildDream({ id: 19, transcript: 'A quiet lake', isAnalyzed: false, analysisStatus: 'none' });
      setSavedDreams([original]);
      let finish!: (result: unknown) => void;
      mockAnalyzeDreamText.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
      const { result } = await renderLoadedDreamJournal();
      let analyzing!: Promise<DreamAnalysis>;
      await act(async () => {
        analyzing = result.current.analyzeDream(original.id, original.transcript);
      });
      await waitFor(() => expect(mockAnalyzeDreamText).toHaveBeenCalled());
      await act(async () => {
        await result.current.updateDream({ ...result.current.dreams[0], transcript: 'A quiet lake and a red boat' });
      });
      await act(async () => {
        finish({ title: 'Lake', interpretation: 'A reading of the lake', shareableQuote: 'A verse',
          theme: 'surreal', dreamType: 'Symbolic Dream', imagePrompt: 'Lake' });
        await analyzing;
      });
      expect(result.current.dreams[0].transcript).toBe('A quiet lake and a red boat');
      expect(getDreamAnalysisFreshness(result.current.dreams[0])).toBe('stale');
      expect(result.current.dreams[0].analysisTranscriptHash).toBe(hashDreamTranscript(original.transcript));
    });

    it('passes language option to analysis', async () => {
      const existingDream = buildDream({
        id: 1,
        isAnalyzed: false,
        analysisStatus: 'none',
      });
      setSavedDreams([existingDream]);

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.analyzeDream(1, 'Mon rêve', { lang: 'fr' });
      });

      expect(mockAnalyzeDreamText).toHaveBeenCalledWith('Mon rêve', 'fr', 'mock-hash-fingerprint', {
        remoteDreamId: undefined,
        analysisRequestId: expect.any(String),
      });
      expect(mockSubmitImageGenerationJob).not.toHaveBeenCalled();
    });

    it.each([undefined, false] as const)(
      'completes text analysis without submitting an image job when replaceExistingImage is %s',
      async (replaceExistingImage: undefined | false) => {
        const existingDream = buildDream({
          id: 1,
          interpretation: '',
          shareableQuote: '',
          isAnalyzed: false,
          analysisStatus: 'none',
          imageUrl: '',
        });
        setSavedDreams([existingDream]);
        const onProgress = jest.fn();

        const { result } = await renderLoadedDreamJournal();

        let analyzed: DreamAnalysis | undefined;
        await act(async () => {
          analyzed = await result.current.analyzeDream(
            1,
            existingDream.transcript,
            replaceExistingImage === undefined
              ? { onProgress }
              : { replaceExistingImage, onProgress }
          );
        });

        expect(mockAnalyzeDreamText).toHaveBeenCalled();
        expect(mockSubmitImageGenerationJob).not.toHaveBeenCalled();
        expect(onProgress).not.toHaveBeenCalledWith('generating_image');
        expect(onProgress).toHaveBeenCalledWith('finalizing');
        expect(onProgress).toHaveBeenCalledWith('complete');
        expect(analyzed).toEqual(
          expect.objectContaining({
            title: 'Test Dream',
            interpretation: 'Deep meaning',
            isAnalyzed: true,
            analysisStatus: 'done',
          })
        );
        expect(analyzed?.imageJobId).toBeUndefined();
        expect(analyzed?.imageJobStatus).toBeUndefined();
        expect(result.current.dreams[0]).toEqual(
          expect.objectContaining({
            title: 'Test Dream',
            interpretation: 'Deep meaning',
            isAnalyzed: true,
            analysisStatus: 'done',
          })
        );
        expect(result.current.dreams[0].imageJobId).toBeUndefined();
      }
    );

    it('preserves a pending image job while text analysis completes', async () => {
      const existingDream = buildDream({
        id: 1,
        interpretation: '',
        shareableQuote: '',
        isAnalyzed: false,
        analysisStatus: 'none',
        imageUrl: 'https://example.com/pending.jpg',
        thumbnailUrl: 'https://example.com/pending-thumb.jpg',
        imageSource: 'ai',
        imageUpdatedAt: 1_700_000_123_000,
        imageGenerationFailed: false,
        imageJobId: 'job-inflight',
        imageJobStatus: 'running',
        imageJobRequestId: 'image-request-inflight',
        imageJobErrorCode: undefined,
        imageJobErrorMessage: undefined,
      });
      setSavedDreams([existingDream]);

      const { result } = await renderLoadedDreamJournal();
      const imageSidecar = {
        imageUrl: result.current.dreams[0].imageUrl,
        thumbnailUrl: result.current.dreams[0].thumbnailUrl,
        imageSource: result.current.dreams[0].imageSource,
        imageUpdatedAt: result.current.dreams[0].imageUpdatedAt,
        imageGenerationFailed: result.current.dreams[0].imageGenerationFailed,
        imageJobId: result.current.dreams[0].imageJobId,
        imageJobStatus: result.current.dreams[0].imageJobStatus,
        imageJobRequestId: result.current.dreams[0].imageJobRequestId,
        imageJobErrorCode: result.current.dreams[0].imageJobErrorCode,
        imageJobErrorMessage: result.current.dreams[0].imageJobErrorMessage,
      };

      let analyzed: DreamAnalysis | undefined;
      await act(async () => {
        analyzed = await result.current.analyzeDream(1, existingDream.transcript);
      });

      expect(mockSubmitImageGenerationJob).not.toHaveBeenCalled();
      expect(analyzed).toEqual(
        expect.objectContaining({
          title: 'Test Dream',
          interpretation: 'Deep meaning',
          isAnalyzed: true,
          analysisStatus: 'done',
          ...imageSidecar,
        })
      );
      expect(result.current.dreams[0]).toEqual(
        expect.objectContaining({
          interpretation: 'Deep meaning',
          isAnalyzed: true,
          analysisStatus: 'done',
          ...imageSidecar,
        })
      );
      expect(imageSidecar).toEqual({
        imageUrl: 'https://example.com/pending.jpg',
        thumbnailUrl: 'https://example.com/pending-thumb.jpg',
        imageSource: 'ai',
        imageUpdatedAt: 1_700_000_123_000,
        imageGenerationFailed: false,
        imageJobId: 'job-inflight',
        imageJobStatus: 'running',
        imageJobRequestId: 'image-request-inflight',
        imageJobErrorCode: undefined,
        imageJobErrorMessage: undefined,
      });
    });

    it('preserves a failed image sidecar while text analysis completes', async () => {
      const existingDream = buildDream({
        id: 1,
        interpretation: '',
        shareableQuote: '',
        isAnalyzed: false,
        analysisStatus: 'none',
        imageUrl: '',
        thumbnailUrl: undefined,
        imageSource: 'ai',
        imageUpdatedAt: 1_700_000_456_000,
        imageGenerationFailed: true,
        imageJobId: undefined,
        imageJobStatus: undefined,
        imageJobRequestId: undefined,
        imageJobErrorCode: 'IMAGE_PROVIDER_FAILED',
        imageJobErrorMessage: 'previous illustration failed',
      });
      setSavedDreams([existingDream]);

      const { result } = await renderLoadedDreamJournal();
      const imageSidecar = {
        imageUrl: result.current.dreams[0].imageUrl,
        thumbnailUrl: result.current.dreams[0].thumbnailUrl,
        imageSource: result.current.dreams[0].imageSource,
        imageUpdatedAt: result.current.dreams[0].imageUpdatedAt,
        imageGenerationFailed: result.current.dreams[0].imageGenerationFailed,
        imageJobId: result.current.dreams[0].imageJobId,
        imageJobStatus: result.current.dreams[0].imageJobStatus,
        imageJobRequestId: result.current.dreams[0].imageJobRequestId,
        imageJobErrorCode: result.current.dreams[0].imageJobErrorCode,
        imageJobErrorMessage: result.current.dreams[0].imageJobErrorMessage,
      };

      let analyzed: DreamAnalysis | undefined;
      await act(async () => {
        analyzed = await result.current.analyzeDream(1, existingDream.transcript, {
          replaceExistingImage: false,
        });
      });

      expect(mockSubmitImageGenerationJob).not.toHaveBeenCalled();
      expect(analyzed).toEqual(
        expect.objectContaining({
          title: 'Test Dream',
          interpretation: 'Deep meaning',
          isAnalyzed: true,
          analysisStatus: 'done',
          ...imageSidecar,
        })
      );
      expect(result.current.dreams[0]).toEqual(
        expect.objectContaining({
          interpretation: 'Deep meaning',
          isAnalyzed: true,
          analysisStatus: 'done',
          ...imageSidecar,
        })
      );
      expect(imageSidecar).toEqual(
        expect.objectContaining({
          imageUrl: '',
          imageSource: 'ai',
          imageUpdatedAt: 1_700_000_456_000,
          imageGenerationFailed: true,
          imageJobId: undefined,
          imageJobStatus: undefined,
          imageJobRequestId: undefined,
          imageJobErrorCode: 'IMAGE_PROVIDER_FAILED',
          imageJobErrorMessage: 'previous illustration failed',
        })
      );
    });

    it('queues illustration when replaceExistingImage is explicitly true', async () => {
      const existingDream = buildDream({
        id: 1,
        isAnalyzed: false,
        analysisStatus: 'none',
        imageUrl: '',
      });
      setSavedDreams([existingDream]);
      const onProgress = jest.fn();

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.analyzeDream(1, existingDream.transcript, {
          replaceExistingImage: true,
          onProgress,
        });
      });

      expect(mockSubmitImageGenerationJob).toHaveBeenCalledWith(
        expect.objectContaining({ prompt: 'A surreal landscape' })
      );
      expect(onProgress).toHaveBeenCalledWith('generating_image');
      expect(result.current.dreams[0]).toEqual(
        expect.objectContaining({
          isAnalyzed: true,
          analysisStatus: 'done',
          imageJobId: 'job-queued',
          imageJobStatus: 'queued',
        })
      );
    });

    it('throws error when dream not found', async () => {
      const { result } = await renderLoadedDreamJournal();

      await expect(async () => {
        await act(async () => {
          await result.current.analyzeDream(999, 'My dream transcript');
        });
      }).rejects.toThrow('Dream with id 999 not found');
    });
  });

  describe('generateDreamImage', () => {
    it('submits a standard image job for a Plus account', async () => {
      setMockUser({ id: 'user-1' });
      mockSubscriptionStatus = { tier: 'plus' };
      mockFetchDreamsFromSupabase.mockResolvedValue([buildDream({ id: 1, remoteId: 101 })]);
      const { result } = await renderLoadedDreamJournal();
      await act(async () => { await result.current.generateDreamImage(1); });
      expect(mockSubmitImageGenerationJob).toHaveBeenLastCalledWith(expect.objectContaining({ dreamId: 101 }));
      expect(mockSubmitImageGenerationJob.mock.calls.at(-1)?.[0]).not.toHaveProperty('imageSize');
    });
    it('reuses the analysis request id to recover a missing bundled image', async () => {
      setMockUser({ id: 'user-1' });
      const analysisRequestId = '3f73ab45-9a14-4db9-94a3-d24724457d9e';
      const analyzedDream = buildDream({
        id: 1,
        remoteId: 101,
        isAnalyzed: true,
        analysisStatus: 'done',
        analysisRequestId,
        imageUrl: '',
        imageGenerationFailed: true,
      });
      mockFetchDreamsFromSupabase.mockResolvedValue([analyzedDream]);

      const { result } = await renderLoadedDreamJournal();

      await act(async () => {
        await result.current.generateDreamImage(1, {
          transcript: analyzedDream.transcript,
        });
      });

      expect(mockSubmitImageGenerationJob).toHaveBeenCalledWith(
        expect.objectContaining({
          clientRequestId: analysisRequestId,
          dreamId: 101,
        })
      );
    });
  });

  describe('back in the app', () => {
    beforeEach(() => {
      setMockUser({ id: 'user-1' });
    });

    it('reads the account journal again, so a dream saved on another device appears', async () => {
      const { AppState } = require('react-native');
      const listeners: ((state: string) => void)[] = [];
      const addListener = jest.spyOn(AppState, 'addEventListener').mockImplementation(((_type: string, listener: (state: string) => void) => {
        listeners.push(listener);
        return { remove: () => undefined };
      }) as never);
      try {
        const first = buildDream({ id: 1, remoteId: 101, title: 'Here' });
        mockFetchDreamsFromSupabase.mockResolvedValue([first]);
        const { result } = await renderLoadedDreamJournal();
        await waitFor(() => expect(result.current.dreams.map((dream: DreamAnalysis) => dream.remoteId)).toEqual([101]), FAST_WAIT_OPTIONS);

        const fromOtherDevice = buildDream({ id: 2, remoteId: 202, title: 'From the other phone' });
        mockFetchDreamsFromSupabase.mockResolvedValue([fromOtherDevice, first]);
        await act(async () => { listeners.forEach((listener) => listener('background')); });
        await act(async () => { listeners.forEach((listener) => listener('active')); });

        await waitFor(() => expect(result.current.dreams.map((dream: DreamAnalysis) => dream.remoteId).sort()).toEqual([101, 202]), FAST_WAIT_OPTIONS);
      } finally {
        addListener.mockRestore();
      }
    });

    it('waits for the network after waking, then reads the account journal', async () => {
      const { AppState } = require('react-native');
      const listeners: ((state: string) => void)[] = [];
      const addListener = jest.spyOn(AppState, 'addEventListener').mockImplementation(((_type: string, listener: (state: string) => void) => {
        listeners.push(listener);
        return { remove: () => undefined };
      }) as never);
      try {
        const first = buildDream({ id: 1, remoteId: 101, title: 'Here' });
        mockFetchDreamsFromSupabase.mockResolvedValue([first]);
        const { result, rerender } = await renderLoadedDreamJournal();
        await waitFor(() => expect(result.current.dreams.map((dream: DreamAnalysis) => dream.remoteId)).toEqual([101]), FAST_WAIT_OPTIONS);

        const fromOtherDevice = buildDream({ id: 2, remoteId: 202, title: 'From the other phone' });
        mockFetchDreamsFromSupabase.mockResolvedValue([fromOtherDevice, first]);
        await act(async () => { listeners.forEach((listener) => listener('background')); });
        mockNetworkState.isInternetReachable = false;
        mockNetworkState.isConnected = false;
        rerender();
        await act(async () => { listeners.forEach((listener) => listener('active')); });
        expect(result.current.dreams.map((dream: DreamAnalysis) => dream.remoteId)).toEqual([101]);

        mockNetworkState.isInternetReachable = true;
        mockNetworkState.isConnected = true;
        rerender();
        await waitFor(() => expect(result.current.dreams.map((dream: DreamAnalysis) => dream.remoteId).sort()).toEqual([101, 202]), FAST_WAIT_OPTIONS);
      } finally {
        addListener.mockRestore();
      }
    });
  });
});
