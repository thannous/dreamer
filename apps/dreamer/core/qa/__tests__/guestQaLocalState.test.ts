import type { DreamAnalysis, DreamListReadResult } from '@/apps/dreamer/core/types';
import type { GuestQaLocalStateError } from '../guestQaLocalState';

const mockClearAccountCreated = jest.fn();
const mockInvalidateGuestSession = jest.fn();
const mockResetAnalysisQuota = jest.fn();
const mockResetDreamQuota = jest.fn();
const mockClearTranscript = jest.fn();
const mockGetSavedDreams = jest.fn() as jest.MockedFunction<() => Promise<DreamListReadResult>>;
const mockSaveOnboardingSnapshot = jest.fn();
const mockForgetCaptureQuestion = jest.fn();

const setSavedDreams = (value: { id: number }[]) =>
  mockGetSavedDreams.mockResolvedValue({ status: 'loaded', value: value as DreamAnalysis[] });

jest.mock('@/shared/auth/deviceFingerprint', () => ({
  clearAccountCreatedOnDeviceForQa: () => mockClearAccountCreated(),
}));
jest.mock('@/shared/auth/guestSession', () => ({
  invalidateGuestSession: () => mockInvalidateGuestSession(),
}));
jest.mock('@/apps/dreamer/features/onboarding/state', () => ({
  getDefaultOnboardingState: () => ({ status: 'not_started', schemaVersion: 1 }),
}));
jest.mock('@/apps/dreamer/features/quota/providers/GuestAnalysisCounter', () => ({
  resetGuestAnalysisQuotaForQa: () => mockResetAnalysisQuota(),
}));
jest.mock('@/apps/dreamer/features/quota/providers/GuestDreamCounter', () => ({
  resetGuestDreamRecordingCount: () => mockResetDreamQuota(),
}));
jest.mock('@/apps/dreamer/features/capture/conversation/questionStore', () => ({
  forgetCaptureQuestion: (...args: unknown[]) => mockForgetCaptureQuestion(...args),
}));
jest.mock('@/apps/dreamer/features/capture/draftStorage', () => ({
  clearSavedTranscript: () => mockClearTranscript(),
}));
jest.mock('@/apps/dreamer/features/journal/storage', () => ({
  getSavedDreams: () => mockGetSavedDreams(),
}));
jest.mock('@/shared/storage/preferences', () => ({
  saveOnboardingStateSnapshot: (...args: unknown[]) => mockSaveOnboardingSnapshot(...args),
}));

const {
  prepareGuestQaLocalState,
} = require('@/apps/dreamer/core/qa/guestQaLocalState') as typeof import('@/apps/dreamer/core/qa/guestQaLocalState');

describe('guest QA local preparation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setSavedDreams([]);
    mockClearAccountCreated.mockResolvedValue(undefined);
    mockInvalidateGuestSession.mockResolvedValue(undefined);
    mockResetAnalysisQuota.mockResolvedValue(undefined);
    mockResetDreamQuota.mockResolvedValue(undefined);
    mockClearTranscript.mockResolvedValue(undefined);
    mockSaveOnboardingSnapshot.mockResolvedValue(undefined);
    mockForgetCaptureQuestion.mockResolvedValue(undefined);
  });

  it('refuses to discard unsynchronized guest dreams', async () => {
    setSavedDreams([{ id: 1 }]);

    await expect(prepareGuestQaLocalState()).rejects.toEqual(
      expect.objectContaining<Partial<GuestQaLocalStateError>>({
        code: 'QA_LOCAL_DREAMS_PENDING',
        pendingDreamCount: 1,
      })
    );
    expect(mockClearAccountCreated).not.toHaveBeenCalled();
    expect(mockResetAnalysisQuota).not.toHaveBeenCalled();
  });

  it('resets only non-content guest state when local storage is safe', async () => {
    await prepareGuestQaLocalState();

    expect(mockClearAccountCreated).toHaveBeenCalledTimes(1);
    expect(mockInvalidateGuestSession).toHaveBeenCalledTimes(1);
    expect(mockResetAnalysisQuota).toHaveBeenCalledTimes(1);
    expect(mockResetDreamQuota).toHaveBeenCalledTimes(1);
    expect(mockClearTranscript).toHaveBeenCalledTimes(1);
    // A replayed scripted dream must reach the provider again, not reopen the last run's question.
    expect(mockForgetCaptureQuestion).toHaveBeenCalledWith('guest');
    expect(mockSaveOnboardingSnapshot).toHaveBeenCalledWith(
      'guest',
      JSON.stringify({ status: 'not_started', schemaVersion: 1 })
    );
  });
});
