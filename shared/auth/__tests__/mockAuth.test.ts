import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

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
  getAccessToken,
  getCurrentUser,
  onAuthChange,
  resendVerificationEmail,
  signInWithEmailPassword,
  signInWithApple,
  signInWithGoogle,
  signInWithGoogleWeb,
  signInWithProfile,
  signOut,
  signUpWithEmailPassword,
  setMockProfileHost,
  updateUserTier,
} = require('../mockAuth');

// Dreamer's host: what a profile does to the journal and its quotas (mocked above).
setMockProfileHost(require('@/apps/dreamer/core/mockProfileHost').loadJournalMockProfile);


describe('mockAuth', () => {
  const email = 'mock.verify@dreamer.test';

  beforeEach(async () => {
    await signOut();
  });

  describe('email verification', () => {
    it('given new sign up when signing up then initializes as unverified', async () => {
      const email = 'mock.verify@dreamer.test';

      const user = await signUpWithEmailPassword(email);

      expect(user.email_confirmed_at).toBeNull();
    });

    it('given an address tagged +verify when signing up then no session opens until the email is sent again', async () => {
      const pending = 'mock.pending+verify@dreamer.test';

      const user = await signUpWithEmailPassword(pending);

      expect(user.email_confirmed_at).toBeNull();
      expect(await getCurrentUser()).toBeNull();
      await expect(signInWithEmailPassword(pending)).rejects.toMatchObject({ code: 'email_not_confirmed' });

      await resendVerificationEmail(pending);

      expect((await signInWithEmailPassword(pending)).email).toBe(pending);
    });

    it('given unverified user when resending verification then marks as verified', async () => {
      await signUpWithEmailPassword(email);

      await resendVerificationEmail(email);

      const user = await getCurrentUser();
      expect(user?.email_confirmed_at).toBeTruthy();
    });
  });

  describe('signInWithProfile', () => {
    it('given exhausted guest recordings when selecting a profile then resets the recording counter', async () => {
      mockResetGuestDreamRecordingCount.mockClear();

      await signInWithProfile('new');

      expect(mockResetGuestDreamRecordingCount).toHaveBeenCalledTimes(1);
    });

    it('given new profile when signing in then returns new user with unverified email', async () => {
      const profile = 'new';

      const user = await signInWithProfile(profile);

      expect(user.email).toBe('mock.new@dreamer.app');
      expect(user.user_metadata?.profile).toBe('new');
      expect(user.user_metadata?.tier).toBe('free');
      expect(user.email_confirmed_at).toBeNull();
    });

    it('given existing profile when signing in then returns existing user with verified email', async () => {
      const profile = 'existing';

      const user = await signInWithProfile(profile);

      expect(user.email).toBe('mock.existing@dreamer.app');
      expect(user.user_metadata?.profile).toBe('existing');
      expect(user.user_metadata?.tier).toBe('free');
      expect(user.email_confirmed_at).toBeTruthy();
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

  describe('signInWithEmailPassword', () => {
    it('given email when signing in then returns existing user with that email', async () => {
      const email = 'custom@example.com';

      const user = await signInWithEmailPassword(email);

      expect(user.email).toBe(email);
      expect(user.user_metadata?.profile).toBe('existing');
      expect(user.email_confirmed_at).toBeTruthy();
    });
  });

  describe('signInWithGoogle', () => {
    it('given Google sign in when signing in then returns existing user', async () => {
      // No parameters needed for Google sign in

      const user = await signInWithGoogle();

      expect(user.email).toBe('mock.existing@dreamer.app');
      expect(user.user_metadata?.profile).toBe('existing');
      expect(user.email_confirmed_at).toBeTruthy();
    });
  });

  describe('signInWithApple', () => {
    it('given Apple sign in when signing in then returns existing user', async () => {
      const user = await signInWithApple();

      expect(user.email).toBe('mock.existing@dreamer.app');
      expect(user.user_metadata?.profile).toBe('existing');
      expect(user.email_confirmed_at).toBeTruthy();
    });
  });

  describe('signInWithGoogleWeb', () => {
    it('given Google web sign in when signing in then returns existing user', async () => {
      // No parameters needed for Google web sign in

      const user = await signInWithGoogleWeb();

      expect(user.email).toBe('mock.existing@dreamer.app');
      expect(user.user_metadata?.profile).toBe('existing');
      expect(user.email_confirmed_at).toBeTruthy();
    });
  });

  describe('onAuthChange', () => {
    it('given callback when registering auth change then returns unsubscribe function', () => {
      const callback = jest.fn();

      const unsubscribe = onAuthChange(callback);

      expect(typeof unsubscribe).toBe('function');
      expect(callback).not.toHaveBeenCalled(); // No immediate call
    });

    it('given registered callback when unsubscribing then stops receiving auth changes', async () => {
      const callback = jest.fn();
      const unsubscribe = onAuthChange(callback);

      unsubscribe();
      await signInWithProfile('new');

      expect(callback).toHaveBeenCalledTimes(0); // Never called since unsubscribed
    });

    it('given multiple callbacks when auth changes then all callbacks are notified', async () => {
      const callback1 = jest.fn();
      const callback2 = jest.fn();
      onAuthChange(callback1);
      onAuthChange(callback2);

      await signInWithProfile('new');

      expect(callback1).toHaveBeenCalledTimes(1); // Called after sign in
      expect(callback2).toHaveBeenCalledTimes(1); // Called after sign in
      expect(callback1).toHaveBeenCalledWith(expect.any(Object), null); // Called with user object
      expect(callback2).toHaveBeenCalledWith(expect.any(Object), null); // Called with user object
    });
  });

  describe('getAccessToken', () => {
    it('given signed in user when getting access token then returns mock token', async () => {
      await signInWithProfile('new');

      const token = await getAccessToken();

      expect(token).toBe('mock-access-token');
    });

    it('given signed out user when getting access token then returns null', async () => {
      await signOut();

      const token = await getAccessToken();

      expect(token).toBeNull();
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

  describe('updateUserTier', () => {
    it('given signed in user when updating tier then returns user with new tier', async () => {
      await signInWithProfile('new');
      const newTier = 'plus';

      const user = await updateUserTier(newTier);

      expect(user).toBeTruthy();
      expect(user?.user_metadata?.tier).toBe(newTier);
    });

    it('given signed out user when updating tier then returns null', async () => {
      await signOut();
      const newTier = 'plus';

      const user = await updateUserTier(newTier);

      expect(user).toBeNull();
    });

    it('given user with existing metadata when updating tier then preserves other metadata', async () => {
      await signInWithProfile('existing');
      const newTier = 'plus';

      const user = await updateUserTier(newTier);

      expect(user?.user_metadata?.tier).toBe(newTier);
      expect(user?.user_metadata?.full_name).toBe('Existing Dreamer');
      expect(user?.user_metadata?.profile).toBe('existing');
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
      const fresh = require('../mockAuth');
      require('@/apps/dreamer/core/mock-data/mockDataset').setMockDataset('worst');

      const user = await fresh.signInWithProfile('existing');

      expect(user.email).toBe('mock.existing@dreamer.app');
      expect(user.user_metadata?.full_name).toBe('Existing Dreamer');
    });

    it('given no registered host when signing in and out then only the shared mock store is reset', async () => {
      jest.resetModules();
      const fresh = require('../mockAuth');
      const freshStore = require('@/shared/storage/mockDeviceStore');
      freshStore.mockStorage.leftover = 'value';
      jest.clearAllMocks();

      const user = await fresh.signInWithProfile('plus');
      await fresh.signOut();

      expect(user.user_metadata?.tier).toBe('plus');
      expect(freshStore.mockStorage).toEqual({});
      expect(mockSetPreloadDreamsEnabled).not.toHaveBeenCalled();
      expect(mockResetGuestDreamRecordingCount).not.toHaveBeenCalled();
      expect(mockQuotaInvalidate).not.toHaveBeenCalled();
    });
  });
});
