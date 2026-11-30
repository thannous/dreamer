import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import type { MockProfileDependencies } from '../mockAuth';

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

// A host app, as mockAuth calls it: the MockProfileDependencies a profile sign-in or sign-out
// uses on the host's data, here spies and no break-ui identity. Dreamer's real host
// (apps/dreamer/core/mockProfileHost.ts) runs through mockAuth in
// apps/dreamer/core/__tests__/mockProfileHost.test.ts.
const fakeHost: MockProfileDependencies = {
  clearMockDogfoodStorage: async () => undefined,
  preloadDreamsNow: mockPreloadDreamsNow,
  resetMockStorage: mockResetMockStorage,
  setPreloadDreamsEnabled: mockSetPreloadDreamsEnabled,
  resetGuestDreamRecordingCount: mockResetGuestDreamRecordingCount,
  resetMockQuotaEvents: mockResetMockQuotaEvents,
  quotaService: { invalidate: mockQuotaInvalidate },
  mockIdentity: () => null,
};
setMockProfileHost(() => fakeHost);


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
    it('given callback when registering auth change then returns an unsubscribe function for that callback only', async () => {
      const unsubscribed = jest.fn();
      const stillSubscribed = jest.fn();
      const unsubscribe = onAuthChange(unsubscribed);
      onAuthChange(stillSubscribed);

      unsubscribe();
      const user = await signInWithProfile('new');

      expect(unsubscribed).not.toHaveBeenCalled();
      expect(stillSubscribed).toHaveBeenCalledTimes(1);
      expect(stillSubscribed).toHaveBeenCalledWith(user, null);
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

  describe('without a host app (Lucid)', () => {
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
