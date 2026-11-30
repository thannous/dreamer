import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

// Dreamer's mock profile host (loadJournalMockProfile) run through the shared mockAuth
// (moved from shared/auth/__tests__/mockAuth.test.ts, same mocks).
// Use jest.hoisted to ensure mocks are created before module loading
const {
  mockPreloadDreamsNow,
  mockResetGuestDreamRecordingCount,
  mockResetMockQuotaEvents,
  mockResetMockStorage,
  mockQuotaInvalidate,
  mockSetPreloadDreamsEnabled,
} = ((factory: any) => factory())(() => ({
  mockResetGuestDreamRecordingCount: jest.fn().mockResolvedValue(undefined),
  mockResetMockQuotaEvents: jest.fn().mockResolvedValue(undefined),
  mockResetMockStorage: jest.fn(),
  mockQuotaInvalidate: jest.fn(),
  mockSetPreloadDreamsEnabled: jest.fn(),
  mockPreloadDreamsNow: jest.fn(),
}));

// Mock storage service and quota store BEFORE importing mockAuth
jest.mock('@/apps/dreamer/features/journal/storage/mock', () => ({
  resetMockStorage: mockResetMockStorage,
  setPreloadDreamsEnabled: mockSetPreloadDreamsEnabled,
  preloadDreamsNow: mockPreloadDreamsNow,
}));
jest.mock('@/apps/dreamer/features/quota/providers/MockQuotaEventStore', () => ({
  resetMockQuotaEvents: mockResetMockQuotaEvents,
}));
jest.mock('@/apps/dreamer/features/quota/providers/GuestDreamCounter', () => ({
  resetGuestDreamRecordingCount: mockResetGuestDreamRecordingCount,
}));
jest.mock('@/apps/dreamer/features/quota/service', () => ({
  quotaService: { invalidate: mockQuotaInvalidate },
}));

const {
  signInWithEmailPassword,
  signInWithProfile,
  signOut,
  setMockProfileHost,
} = require('@/shared/auth/mockAuth');

// Dreamer's host: what a profile does to the journal and its quotas (mocked above).
setMockProfileHost(require('@/apps/dreamer/core/mockProfileHost').loadJournalMockProfile);


describe('mockAuth', () => {
  beforeEach(async () => {
    await signOut();
  });

  describe('signInWithProfile', () => {
    it('given exhausted guest recordings when selecting a profile then resets the recording counter', async () => {
      mockResetGuestDreamRecordingCount.mockClear();

      await signInWithProfile('new');

      expect(mockResetGuestDreamRecordingCount).toHaveBeenCalledTimes(1);
    });

    it('given plus profile when signing in then returns plus user with verified email', async () => {
      const profile = 'plus';

      const user = await signInWithProfile(profile);

      expect(user.email).toBe('mock.plus@dreamer.app');
      expect(user.user_metadata?.profile).toBe('plus');
      expect(user.user_metadata?.tier).toBe('plus');
      expect(user.email_confirmed_at).toBeTruthy();
      expect(mockSetPreloadDreamsEnabled).toHaveBeenCalledWith(true);
      expect(mockPreloadDreamsNow).toHaveBeenCalled();
    });
  });

  describe('signOut', () => {
    it('given exhausted guest quotas when resetting the mock session then clears and refreshes quota state', async () => {
      mockResetGuestDreamRecordingCount.mockClear();
      mockResetMockQuotaEvents.mockClear();
      mockQuotaInvalidate.mockClear();

      await signOut();

      expect(mockResetGuestDreamRecordingCount).toHaveBeenCalledTimes(1);
      expect(mockResetMockQuotaEvents).toHaveBeenCalledTimes(1);
      expect(mockSetPreloadDreamsEnabled).toHaveBeenCalledWith(false);
      expect(mockQuotaInvalidate).toHaveBeenCalledWith(null);
      expect(mockSetPreloadDreamsEnabled.mock.invocationCallOrder.at(-1)).toBeLessThan(
        mockQuotaInvalidate.mock.invocationCallOrder.at(-1) ?? Number.MAX_SAFE_INTEGER
      );
    });
  });

  describe('break-ui dataset identity (Dreamer host)', () => {
    const { setMockDataset, WORST_CASE_IDENTITY } = require('@/apps/dreamer/core/mock-data/mockDataset');
    afterEach(() => setMockDataset('demo'));

    it('given a non-demo dataset when signing in then the worst-case identity replaces the profile, a typed email wins', async () => {
      setMockDataset('worst');

      const profileUser = await signInWithProfile('existing');
      const typedUser = await signInWithEmailPassword('typed@dreamer.test');

      expect(profileUser.email).toBe(WORST_CASE_IDENTITY.email);
      expect(profileUser.user_metadata?.full_name).toBe(WORST_CASE_IDENTITY.displayName);
      expect(typedUser.email).toBe('typed@dreamer.test');
      expect(typedUser.user_metadata?.full_name).toBe(WORST_CASE_IDENTITY.displayName);
    });

    it('given the demo dataset when signing in then the profile keeps its own identity', async () => {
      setMockDataset('demo');

      const user = await signInWithProfile('existing');

      expect(user.email).toBe('mock.existing@dreamer.app');
      expect(user.user_metadata?.full_name).toBe('Existing Dreamer');
    });
  });

  describe('without a host app (Lucid)', () => {
    it('given no registered host when a dataset is selected then the profile keeps its own identity', async () => {
      jest.resetModules();
      const fresh = require('@/shared/auth/mockAuth');
      require('@/apps/dreamer/core/mock-data/mockDataset').setMockDataset('worst');

      const user = await fresh.signInWithProfile('existing');

      expect(user.email).toBe('mock.existing@dreamer.app');
      expect(user.user_metadata?.full_name).toBe('Existing Dreamer');
    });
  });
});
