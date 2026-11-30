import type { Session, User } from '@supabase/supabase-js';
import { AuthApiError } from '@supabase/supabase-js';

import type { SubscriptionTier as UserTier } from '@/shared/subscription/types';

export type MockProfile = 'new' | 'existing' | 'plus';

type ProfileConfig = {
  email: string;
  displayName: string;
  preloadDreams: boolean;
  tier: UserTier;
  emailConfirmed: boolean;
};

const PROFILE_CONFIG: Record<MockProfile, ProfileConfig> = {
  new: {
    email: 'mock.new@dreamer.app',
    displayName: 'New Dreamer',
    preloadDreams: false,
    tier: 'free',
    emailConfirmed: false,
  },
  existing: {
    email: 'mock.existing@dreamer.app',
    displayName: 'Existing Dreamer',
    preloadDreams: true,
    tier: 'free',
    emailConfirmed: true,
  },
  plus: {
    email: 'mock.plus@dreamer.app',
    displayName: 'Plus Dreamer',
    preloadDreams: true,
    tier: 'plus',
    emailConfirmed: true,
  },
};

let currentUser: User | null = null;
let accountCreatedOnDevice = false;
// The mock has no mailbox. An address carrying this tag signs up as production does with
// confirmation on: no session until the address is confirmed, which resending the email simulates.
const UNCONFIRMED_SIGNUP_TAG = '+verify';
const unconfirmedSignups = new Set<string>();
const signupKey = (email: string) => email.trim().toLowerCase();
const listeners = new Set<(user: User | null, session: Session | null) => void>();

/** What a mock profile does to the data of the app it signs in to. */
export type MockProfileDependencies = {
  clearMockDogfoodStorage(): Promise<void>;
  preloadDreamsNow(): void;
  resetMockStorage(): void;
  setPreloadDreamsEnabled(enabled: boolean): void;
  resetGuestDreamRecordingCount(): Promise<void>;
  resetMockQuotaEvents(): Promise<void>;
  quotaService: { invalidate(user: User | null): void };
  /** Read at each profile sign-in: replaces the profile's email (unless one is typed) and name. */
  mockIdentity(): { email: string; displayName: string } | null;
};

let mockProfileHost: (() => MockProfileDependencies) | null = null;
let mockProfileDependencies: Promise<MockProfileDependencies> | null = null;

/**
 * The host app supplies what its mock profiles do to its own data: Dreamer preloads the
 * journal and resets its quotas (apps/dreamer/core/mockProfileHost.ts), and gives the
 * worst-case identity for its break-ui datasets. Without a host (Lucid), a profile only
 * resets the shared mock device store and keeps its own email and name.
 */
export function setMockProfileHost(loader: () => MockProfileDependencies): void {
  mockProfileHost = loader;
  mockProfileDependencies = null;
}

function loadSharedMockProfileDependencies(): MockProfileDependencies {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const store = require('@/shared/storage/mockDeviceStore') as typeof import('@/shared/storage/mockDeviceStore');
  return {
    clearMockDogfoodStorage: store.clearMockDogfoodStorage,
    preloadDreamsNow: () => {},
    resetMockStorage: store.resetMockDeviceStore,
    setPreloadDreamsEnabled: () => {},
    resetGuestDreamRecordingCount: async () => {},
    resetMockQuotaEvents: async () => {},
    quotaService: { invalidate: () => {} },
    mockIdentity: () => null,
  };
}

function loadMockProfileDependencies(): Promise<MockProfileDependencies> {
  if (!mockProfileDependencies) {
    // Deferred until a mock profile is actually used: the host's loader requires its
    // modules lazily, which keeps the auth -> mockAuth -> quota -> guest/http -> auth
    // startup cycle broken without relying on VM dynamic-import support in Jest.
    mockProfileDependencies = Promise.resolve().then(mockProfileHost ?? loadSharedMockProfileDependencies);
  }
  return mockProfileDependencies;
}

function emitAuthChange(): void {
  listeners.forEach((listener) => {
    listener(currentUser, null);
  });
}

function buildMockUser(params: {
  email: string;
  displayName: string;
  tier: UserTier;
  profile: MockProfile;
  emailConfirmed: boolean;
}): User {
  const timestamp = new Date().toISOString();

  return {
    id: `mock-${params.profile}-${Math.random().toString(36).slice(2)}`,
    app_metadata: { provider: 'mock', providers: ['mock'] },
    user_metadata: {
      tier: params.tier,
      full_name: params.displayName,
      profile: params.profile,
    },
    aud: 'authenticated',
    email: params.email,
    created_at: timestamp,
    last_sign_in_at: timestamp,
    email_confirmed_at: params.emailConfirmed ? timestamp : null,
    role: 'authenticated',
    identities: [],
  } as User;
}

type ApplyProfileOptions = {
  preserveStorage?: boolean;
};

async function applyProfile(profile: MockProfile, emailOverride?: string, options?: ApplyProfileOptions): Promise<User> {
  const config = PROFILE_CONFIG[profile];
  const shouldResetState = !options?.preserveStorage;
  const {
    mockIdentity,
    preloadDreamsNow,
    quotaService,
    resetGuestDreamRecordingCount,
    resetMockQuotaEvents,
    resetMockStorage,
    setPreloadDreamsEnabled,
  } = await loadMockProfileDependencies();

  if (shouldResetState) {
    // Disable the previous profile before clearing storage so an eager quota
    // refresh cannot repopulate its predefined dreams during the reset.
    setPreloadDreamsEnabled(false);
    resetMockStorage();
    await Promise.all([
      resetMockQuotaEvents(),
      resetGuestDreamRecordingCount(),
    ]);
  }

  setPreloadDreamsEnabled(config.preloadDreams);
  if (config.preloadDreams) {
    preloadDreamsNow();
  }

  const silentAccountId = options?.preserveStorage && currentUser?.is_anonymous ? currentUser.id : null;
  const identity = mockIdentity();
  currentUser = buildMockUser({
    email: emailOverride ?? identity?.email ?? config.email,
    displayName: identity?.displayName ?? config.displayName,
    tier: config.tier,
    profile,
    emailConfirmed: config.emailConfirmed,
  });
  // Registering from the silent account keeps that account, as attaching an identity does.
  if (silentAccountId) currentUser = { ...currentUser, id: silentAccountId };

  if (shouldResetState) {
    quotaService.invalidate(null);
  }
  emitAuthChange();
  return currentUser;
}

export async function signInWithProfile(profile: MockProfile): Promise<User> {
  return applyProfile(profile);
}

export async function signInWithEmailPassword(email: string, _lang?: string): Promise<User> {
  if (unconfirmedSignups.has(signupKey(email))) throw new AuthApiError('Email not confirmed', 400, 'email_not_confirmed');
  return applyProfile('existing', email);
}

export async function signUpWithEmailPassword(email: string, _lang?: string): Promise<User> {
  if (email.includes(UNCONFIRMED_SIGNUP_TAG)) {
    unconfirmedSignups.add(signupKey(email));
    const config = PROFILE_CONFIG.new;
    return buildMockUser({ email, displayName: config.displayName, tier: config.tier, profile: 'new', emailConfirmed: false });
  }
  return applyProfile('new', email, { preserveStorage: true });
}

/**
 * The silent account made after a guest's purchase: no email, and the guest's dreams stay.
 * Its Plus comes from the simulated store receipt, not from the profile.
 */
export async function signInAnonymously(): Promise<User> {
  const timestamp = new Date().toISOString();
  currentUser = {
    id: `mock-silent-${Math.random().toString(36).slice(2)}`,
    app_metadata: { provider: 'anonymous', providers: ['anonymous'] },
    user_metadata: { tier: 'free' },
    aud: 'authenticated',
    is_anonymous: true,
    created_at: timestamp,
    last_sign_in_at: timestamp,
    role: 'authenticated',
    identities: [],
  } as User;
  accountCreatedOnDevice = true;
  emitAuthChange();
  return currentUser;
}

export async function signInWithGoogle(): Promise<User> {
  return applyProfile('existing');
}

export async function signInWithGoogleWeb(): Promise<User> {
  return applyProfile('existing');
}

export async function signInWithApple(): Promise<User> {
  return applyProfile('existing');
}

export async function signOut(): Promise<void> {
  const {
    quotaService,
    resetGuestDreamRecordingCount,
    resetMockQuotaEvents,
    resetMockStorage,
    setPreloadDreamsEnabled,
  } = await loadMockProfileDependencies();
  currentUser = null;
  setPreloadDreamsEnabled(false);
  resetMockStorage();
  await Promise.all([
    resetMockQuotaEvents(),
    resetGuestDreamRecordingCount(),
  ]);
  quotaService.invalidate(null);
  emitAuthChange();
}

/** Explicit test reset, separate from ordinary profile switching and sign-out. */
export async function resetTestState(): Promise<void> {
  const { clearMockDogfoodStorage } = await loadMockProfileDependencies();
  await clearMockDogfoodStorage();
  await signOut();
  unconfirmedSignups.clear();
  resetAccountCreatedFlag();
}

// Simulate verification after resending so automated tests can cover both states.
export async function resendVerificationEmail(email?: string): Promise<void> {
  if (email) unconfirmedSignups.delete(signupKey(email));
  if (!currentUser) {
    return;
  }
  currentUser = {
    ...currentUser,
    email_confirmed_at: new Date().toISOString(),
  } as User;
  emitAuthChange();
}

export async function requestPasswordReset(_email: string): Promise<void> {
  // Mock mode has no mailbox: resolve so the UI shows its neutral confirmation.
}

export async function updatePassword(_newPassword: string): Promise<User | null> {
  return currentUser;
}

export function onAuthChange(callback: (user: User | null, session: Session | null) => void): () => void {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

export async function getCurrentUser(): Promise<User | null> {
  return currentUser;
}

export async function getAccessToken(): Promise<string | null> {
  return currentUser ? 'mock-access-token' : null;
}

export async function updateUserTier(tier: UserTier): Promise<User | null> {
  if (!currentUser) {
    return null;
  }
  currentUser = {
    ...currentUser,
    user_metadata: {
      ...(currentUser.user_metadata ?? {}),
      tier,
    },
  } as User;
  emitAuthChange();
  return currentUser;
}

/**
 * Mark that an account has been created on this device (mock implementation).
 */
export async function markAccountCreatedOnDevice(): Promise<void> {
  accountCreatedOnDevice = true;
}

/**
 * Check if an account was ever created on this device (mock implementation).
 */
export async function wasAccountCreatedOnDevice(): Promise<boolean> {
  return accountCreatedOnDevice;
}

/**
 * Reset the account created flag (for testing purposes).
 */
export function resetAccountCreatedFlag(): void {
  accountCreatedOnDevice = false;
}
