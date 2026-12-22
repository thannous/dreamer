import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockLogger = {
  debug: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
};

const mockSupabaseAuth = {
  getSession: jest.fn(),
  getUser: jest.fn(),
  signInWithPassword: jest.fn(),
  signUp: jest.fn(),
  setSession: jest.fn(),
  resend: jest.fn(),
  resetPasswordForEmail: jest.fn(),
  updateUser: jest.fn(),
  signInWithIdToken: jest.fn(),
  signInAnonymously: jest.fn(),
  linkIdentity: jest.fn(),
  signInWithOAuth: jest.fn(),
  signOut: jest.fn(),
  onAuthStateChange: jest.fn(),
};

const mockSupabase = { auth: mockSupabaseAuth };
const mockReadStoredSession = jest.fn(async (): Promise<unknown> => null);
const mockRecoveryVerifyOtp = jest.fn();
const mockRecoveryUpdateUser = jest.fn();
const mockRecoveryCreateClient = jest.fn(() => ({
  auth: { verifyOtp: mockRecoveryVerifyOtp, updateUser: mockRecoveryUpdateUser },
}));

const mockMockAuth = {
  getAccessToken: jest.fn(),
  onAuthChange: jest.fn(),
  getCurrentUser: jest.fn(),
  signInWithEmailPassword: jest.fn(),
  signUpWithEmailPassword: jest.fn(),
  resendVerificationEmail: jest.fn(),
  requestPasswordReset: jest.fn(),
  updatePassword: jest.fn(),
  signInWithGoogle: jest.fn(),
  signInWithGoogleWeb: jest.fn(),
  signInWithApple: jest.fn(),
  signOut: jest.fn(),
  signInWithProfile: jest.fn(),
  updateUserTier: jest.fn(),
};

const mockSubscriptionService = {
  logOutSubscriptionUser: jest.fn(),
};

const mockFetchJSON = jest.fn();
const mockGetDeviceFingerprint = jest.fn(async () => 'device-1');
const mockGetGuestHeaders = jest.fn(async () => ({
  'x-guest-token': 'guest-token',
  'x-guest-fingerprint': 'device-1',
  'x-guest-platform': 'ios',
}));

const defaultAppleModule = {
  isAvailableAsync: jest.fn(),
  signInAsync: jest.fn(),
  AppleAuthenticationScope: {
    FULL_NAME: 0,
    EMAIL: 1,
  },
};

const defaultGoogleModule = {
  GoogleSignin: {
    configure: jest.fn(),
    hasPlayServices: jest.fn(),
    signIn: jest.fn(),
    signOut: jest.fn(),
  },
  statusCodes: {
    SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED',
    IN_PROGRESS: 'IN_PROGRESS',
    PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE',
  },
};

const waitForAssertion = async (
  assertion: () => void,
  timeoutMs = 500,
  intervalMs = 10
) => {
  const start = Date.now();
  while (true) {
    try {
      assertion();
      return;
    } catch (error) {
      if (Date.now() - start >= timeoutMs) {
        throw error;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
};

const loadAuth = async (options?: {
  mockMode?: boolean;
  platformOS?: 'ios' | 'web';
  googleModule?: typeof defaultGoogleModule | null;
  lucidTrainer?: boolean;
}) => {
  const {
    mockMode = false,
    platformOS = 'ios',
    googleModule = defaultGoogleModule,
    lucidTrainer = false,
  } = options ?? {};

  jest.resetModules();

  jest.doMock('react-native', () => ({
    Platform: { OS: platformOS },
  }));

  jest.doMock('@/shared/platform/env', () => ({
    isMockModeEnabled: () => mockMode,
    getExpoPublicEnvValue: (key: string) => {
      const value = process.env[key];
      return typeof value === 'string' ? value : undefined;
    },
  }));

  jest.doMock('@/shared/platform/logger', () => ({
    createScopedLogger: () => mockLogger,
  }));

  jest.doMock('@/shared/platform/appVariant', () => ({ isLucidTrainer: lucidTrainer }));

  jest.doMock('@/shared/network/supabase', () => ({
    supabase: mockSupabase,
    readStoredSession: mockReadStoredSession,
    getSupabasePublicConfiguration: () => ({
      projectUrl: 'https://example.supabase.co', publicKey: 'public-key',
    }),
  }));

  jest.doMock('@supabase/supabase-js', () => ({ createClient: mockRecoveryCreateClient }));

  jest.doMock('../mockAuth', () => mockMockAuth);

  jest.doMock('../deviceFingerprint', () => ({
    getDeviceFingerprint: mockGetDeviceFingerprint,
  }));

  jest.doMock('@/shared/network/config', () => ({
    getApiBaseUrl: () => 'https://api.example.com',
  }));

  jest.doMock('@/shared/network/http', () => ({
    fetchJSON: mockFetchJSON,
  }));

  jest.doMock('../guestSession', () => ({
    getGuestHeaders: mockGetGuestHeaders,
  }));

  jest.doMock('@/shared/subscription/store', () => mockSubscriptionService);

  if (googleModule) {
    jest.doMock('@react-native-google-signin/google-signin', () => googleModule);
  }

  jest.doMock('expo-apple-authentication', () => defaultAppleModule);

  // The two registrations of the entry (index.ts), in its order: each registers only in its variant.
  require('@/apps/dreamer/core/authRedirectAddresses');
  require('@/apps/lucid/core/authRedirectAddresses');

  return require('../auth');
};

describe('auth helpers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRecoveryVerifyOtp.mockResolvedValue({
      data: {
        user: { id: 'recovery-user', email: 'user@example.com' },
        session: { user: { id: 'recovery-user' } },
      },
      error: null,
    });
    mockRecoveryUpdateUser.mockResolvedValue({
      data: { user: { id: 'recovery-user', email: 'user@example.com' } }, error: null,
    });
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = '';
    process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID = 'ios-client-id';

    const unsubscribe = jest.fn();
    mockSupabaseAuth.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe } },
    });

    mockSupabaseAuth.getSession.mockResolvedValue({
      data: { session: { access_token: 'access-token', user: { id: 'user-1' } } },
    });

    mockSupabaseAuth.getUser.mockResolvedValue({
      data: { user: { id: 'user-1' } },
      error: null,
    });

    mockSupabaseAuth.signInWithPassword.mockResolvedValue({
      data: { user: { id: 'user-1' } },
      error: null,
    });

    mockSupabaseAuth.signUp.mockResolvedValue({
      data: { user: { id: 'user-1' } },
      error: null,
    });

    mockSupabaseAuth.resend.mockResolvedValue({ error: null });
    mockSupabaseAuth.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null });
    mockSupabaseAuth.updateUser.mockResolvedValue({
      data: { user: { id: 'user-1' } },
      error: null,
    });

    mockSupabaseAuth.signInWithIdToken.mockResolvedValue({
      data: { user: { id: 'user-1', email: 'user@example.com' } },
      error: null,
    });

    mockSupabaseAuth.setSession.mockResolvedValue({
      data: { session: null },
      error: null,
    });

    mockSupabaseAuth.signOut.mockResolvedValue({ error: null });
    mockSupabaseAuth.signInWithOAuth.mockResolvedValue({ error: null });
    mockFetchJSON.mockResolvedValue({ ok: true });
    defaultAppleModule.isAvailableAsync.mockReset().mockResolvedValue(true);
    defaultAppleModule.signInAsync.mockReset();
  });

  it('initializes Google Sign-In when configured', async () => {
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'client-id';
    process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID = 'ios-client-id';
    const auth = await loadAuth();
    const { Platform } = require('react-native');
    expect(Platform.OS).toBe('ios');

    auth.initializeGoogleSignIn();
    await waitForAssertion(() => {
      expect(defaultGoogleModule.GoogleSignin.configure).toHaveBeenCalledWith(
        expect.objectContaining({
          webClientId: 'client-id',
          iosClientId: 'ios-client-id',
          scopes: ['openid', 'email', 'profile'],
          offlineAccess: false,
        })
      );
    });
  });

  it('reports native Google sign-in unavailable without companion client IDs', async () => {
    const auth = await loadAuth({ platformOS: 'ios' });

    expect(auth.isGoogleSignInAvailable()).toBe(false);
  });

  it('reports native Google sign-in available only with both required iOS client IDs', async () => {
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'web-client-id';
    process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID = 'ios-client-id';
    const auth = await loadAuth({ platformOS: 'ios' });

    expect(auth.isGoogleSignInAvailable()).toBe(true);
  });

  it('keeps Supabase web OAuth available without native client IDs', async () => {
    process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID = '';
    const auth = await loadAuth({ platformOS: 'web' });

    expect(auth.isGoogleSignInAvailable()).toBe(true);
  });

  it('warns when Google Sign-In client id is missing', async () => {
    const auth = await loadAuth();

    auth.initializeGoogleSignIn();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(mockLogger.warn).toHaveBeenCalledWith('Failed to initialize Google Sign-In', expect.any(Error));
    const error = mockLogger.warn.mock.calls[0]?.[1] as Error | undefined;
    expect(error?.message).toContain('EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID not configured');
  });

  it('warns when the iOS Google Sign-In client id is missing', async () => {
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'client-id';
    process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID = '';
    const auth = await loadAuth();

    auth.initializeGoogleSignIn();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(mockLogger.warn).toHaveBeenCalledWith('Failed to initialize Google Sign-In', expect.any(Error));
    const error = mockLogger.warn.mock.calls[0]?.[1] as Error | undefined;
    expect(error?.message).toContain('EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID not configured');
    expect(defaultGoogleModule.GoogleSignin.configure).not.toHaveBeenCalled();
  });

  it('returns access token when available', async () => {
    const auth = await loadAuth();
    await expect(auth.getAccessToken()).resolves.toBe('access-token');
  });

  it('returns null when access token cannot be loaded', async () => {
    mockSupabaseAuth.getSession.mockRejectedValueOnce(new Error('boom'));
    const auth = await loadAuth();

    await expect(auth.getAccessToken()).resolves.toBeNull();
  });

  it('never takes an account whose token cannot be renewed for a guest', async () => {
    const auth = await loadAuth();
    mockSupabaseAuth.getSession.mockResolvedValueOnce({
      data: { session: null }, error: { name: 'AuthRetryableFetchError', message: 'HTTP 503' },
    });
    await expect(auth.getAccessToken()).rejects.toThrow('Network request failed');

    // Nobody signed in, or a session the server refused.
    mockSupabaseAuth.getSession.mockResolvedValueOnce({ data: { session: null }, error: null });
    await expect(auth.getAccessToken()).resolves.toBeNull();
    mockSupabaseAuth.getSession.mockResolvedValueOnce({
      data: { session: null }, error: { name: 'AuthApiError', message: 'Invalid Refresh Token' },
    });
    await expect(auth.getAccessToken()).resolves.toBeNull();
  });

  it('signs in with email and surfaces errors', async () => {
    const auth = await loadAuth();
    const user = await auth.signInWithEmailPassword('user@example.com', 'pass');

    expect(user?.id).toBe('user-1');

    mockSupabaseAuth.signInWithPassword.mockResolvedValueOnce({
      data: { user: null },
      error: new Error('bad creds'),
    });

    await expect(auth.signInWithEmailPassword('user@example.com', 'pass')).rejects.toThrow('bad creds');
  });

  it('persists session after email sign-in when session is returned', async () => {
    mockSupabaseAuth.signInWithPassword.mockResolvedValueOnce({
      data: {
        user: { id: 'user-1' },
        session: { access_token: 'access-token', refresh_token: 'refresh-token' },
      },
      error: null,
    });
    const auth = await loadAuth();

    await auth.signInWithEmailPassword('user@example.com', 'pass');

    expect(mockSupabaseAuth.setSession).toHaveBeenCalledWith({
      access_token: 'access-token',
      refresh_token: 'refresh-token',
    });
  });

  it('falls back to session when getUser fails', async () => {
    mockSupabaseAuth.getUser.mockResolvedValueOnce({
      data: { user: null },
      error: { message: 'fail' },
    });
    mockSupabaseAuth.getSession.mockResolvedValueOnce({
      data: { session: { user: { id: 'user-2' } } },
    });

    const auth = await loadAuth();
    const user = await auth.getCurrentUser();

    expect(user?.id).toBe('user-2');
  });

  it('returns null when getUser throws', async () => {
    mockSupabaseAuth.getUser.mockRejectedValueOnce(new Error('boom'));
    const auth = await loadAuth();

    await expect(auth.getCurrentUser()).resolves.toBeNull();
  });

  it('marks fingerprint after signup', async () => {
    const auth = await loadAuth();

    await auth.signUpWithEmailPassword('user@example.com', 'pass', 'en');

    expect(mockSupabaseAuth.signUp).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'user@example.com',
        password: 'pass',
        options: expect.objectContaining({
          emailRedirectTo: expect.any(String),
          data: { lang: 'en' },
        }),
      })
    );

    expect(mockFetchJSON).toHaveBeenCalledWith(
      'https://api.example.com/auth/mark-upgrade',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer access-token',
          'x-guest-token': 'guest-token',
          'x-guest-fingerprint': 'device-1',
        }),
        body: { fingerprint: 'device-1' },
      })
    );
  });

  it('persists session after signup when session is returned', async () => {
    mockSupabaseAuth.signUp.mockResolvedValueOnce({
      data: {
        user: { id: 'user-1' },
        session: { access_token: 'access-token', refresh_token: 'refresh-token' },
      },
      error: null,
    });
    const auth = await loadAuth();

    await auth.signUpWithEmailPassword('user@example.com', 'pass', 'en');

    expect(mockSupabaseAuth.setSession).toHaveBeenCalledWith({
      access_token: 'access-token',
      refresh_token: 'refresh-token',
    });
  });

  it('uses the companion app link for Lucid Trainer email verification', async () => {
    const auth = await loadAuth({ lucidTrainer: true });

    await auth.signUpWithEmailPassword('user@example.com', 'password', 'fr');

    expect(mockSupabaseAuth.signUp).toHaveBeenCalledWith(expect.objectContaining({
      options: expect.objectContaining({
        emailRedirectTo: 'https://lucid.noctalia.app/lucid/account',
      }),
    }));
  });

  it('keeps the Noctalia email verification app link for the base app', async () => {
    const auth = await loadAuth({ lucidTrainer: false });

    await auth.resendVerificationEmail('user@example.com');

    expect(mockSupabaseAuth.resend).toHaveBeenCalledWith(expect.objectContaining({
      options: {
        emailRedirectTo: 'https://dream.noctalia.app/recording',
      },
    }));
  });

  it('waits briefly for access token before marking fingerprint', async () => {
    jest.useFakeTimers();
    try {
      mockSupabaseAuth.getSession
        .mockResolvedValueOnce({ data: { session: null } })
        .mockResolvedValueOnce({ data: { session: null } })
        .mockResolvedValueOnce({
          data: { session: { access_token: 'access-token', user: { id: 'user-1' } } },
        });

      const auth = await loadAuth();
      const signUpPromise = auth.signUpWithEmailPassword('user@example.com', 'pass', 'en');

      await jest.runAllTimersAsync();
      await signUpPromise;

      expect(mockFetchJSON).toHaveBeenCalledWith(
        'https://api.example.com/auth/mark-upgrade',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            Authorization: 'Bearer access-token',
            'x-guest-token': 'guest-token',
            'x-guest-fingerprint': 'device-1',
          }),
          body: { fingerprint: 'device-1' },
        })
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it('resends verification email and throws on failure', async () => {
    const auth = await loadAuth();

    await auth.resendVerificationEmail('user@example.com');
    expect(mockSupabaseAuth.resend).toHaveBeenCalled();

    mockSupabaseAuth.resend.mockResolvedValueOnce({ error: new Error('fail') });
    await expect(auth.resendVerificationEmail('user@example.com')).rejects.toThrow('fail');
  });

  it('requests a password reset with the app reset-password link', async () => {
    const auth = await loadAuth();

    await auth.requestPasswordReset('user@example.com');

    expect(mockSupabaseAuth.resetPasswordForEmail).toHaveBeenCalledWith('user@example.com', {
      redirectTo: 'https://dream.noctalia.app/auth/reset-password',
    });
  });

  it('routes Lucid Trainer password resets to its reset screen', async () => {
    const auth = await loadAuth({ lucidTrainer: true });

    await auth.requestPasswordReset('user@example.com');

    expect(mockSupabaseAuth.resetPasswordForEmail).toHaveBeenCalledWith('user@example.com', {
      redirectTo: 'https://lucid.noctalia.app/auth/reset-password',
    });
  });

  it.each([false, true])('redeems a native recovery hash in an isolated session for lucid=%s', async (lucidTrainer: boolean) => {
    const auth = await loadAuth({ lucidTrainer });

    await expect(auth.updatePasswordFromNativeRecovery('one-use-hash', 'other@example.com', 'new-secret'))
      .rejects.toThrow('recovery_email_mismatch');
    expect(mockRecoveryUpdateUser).not.toHaveBeenCalled();

    const user = await auth.updatePasswordFromNativeRecovery('one-use-hash', ' USER@EXAMPLE.COM ', 'new-secret');
    expect(user).toEqual({ id: 'recovery-user', email: 'user@example.com' });
    expect(mockRecoveryVerifyOtp).toHaveBeenCalledTimes(1);
    expect(mockRecoveryVerifyOtp).toHaveBeenCalledWith({ token_hash: 'one-use-hash', type: 'recovery' });
    expect(mockRecoveryCreateClient).toHaveBeenCalledWith('https://example.supabase.co', 'public-key', {
      auth: expect.objectContaining({
        persistSession: false, autoRefreshToken: false, detectSessionInUrl: false,
      }),
    });
    expect(mockRecoveryUpdateUser).toHaveBeenCalledWith({ password: 'new-secret' });
    expect(mockSupabaseAuth.setSession).not.toHaveBeenCalled();
    expect(mockSupabaseAuth.updateUser).not.toHaveBeenCalled();
  });

  it('rejects Lucid recovery when GoTrue returns no matching session', async () => {
    mockRecoveryVerifyOtp.mockResolvedValueOnce({
      data: { user: { id: 'recovery-user', email: 'user@example.com' }, session: { user: { id: 'other' } } },
      error: null,
    });
    const auth = await loadAuth({ lucidTrainer: true });
    await expect(auth.updatePasswordFromNativeRecovery('wrong-hash', 'user@example.com', 'new-secret'))
      .rejects.toThrow('Password recovery link is invalid.');
    expect(mockRecoveryUpdateUser).not.toHaveBeenCalled();
  });

  it('uses the current web origin for the reset-password link on web', async () => {
    Object.defineProperty(globalThis, 'location', {
      configurable: true,
      value: { origin: 'http://localhost:8081' },
    });
    try {
      const auth = await loadAuth({ platformOS: 'web' });

      await auth.requestPasswordReset('user@example.com');

      expect(mockSupabaseAuth.resetPasswordForEmail).toHaveBeenCalledWith('user@example.com', {
        redirectTo: 'http://localhost:8081/auth/reset-password',
      });
    } finally {
      delete (globalThis as { location?: unknown }).location;
    }
  });

  it('surfaces password reset request errors and delegates in mock mode', async () => {
    const auth = await loadAuth();
    mockSupabaseAuth.resetPasswordForEmail.mockResolvedValueOnce({
      data: null,
      error: new Error('rate limited'),
    });

    await expect(auth.requestPasswordReset('user@example.com')).rejects.toThrow('rate limited');

    const mockAuthModule = await loadAuth({ mockMode: true });
    await mockAuthModule.requestPasswordReset('user@example.com');

    expect(mockMockAuth.requestPasswordReset).toHaveBeenCalledWith('user@example.com');
    expect(mockSupabaseAuth.resetPasswordForEmail).toHaveBeenCalledTimes(1);
  });

  it('updates the password and re-persists the current session', async () => {
    mockSupabaseAuth.getSession.mockResolvedValueOnce({
      data: {
        session: {
          access_token: 'access-token',
          refresh_token: 'refresh-token',
          user: { id: 'user-1' },
        },
      },
    });
    const auth = await loadAuth();

    const user = await auth.updatePassword('new-secret');

    expect(mockSupabaseAuth.updateUser).toHaveBeenCalledWith({ password: 'new-secret' });
    expect(mockSupabaseAuth.setSession).toHaveBeenCalledWith({
      access_token: 'access-token',
      refresh_token: 'refresh-token',
    });
    expect(user?.id).toBe('user-1');
  });

  it('surfaces password update errors without touching the session', async () => {
    mockSupabaseAuth.updateUser.mockResolvedValueOnce({
      data: { user: null },
      error: new Error('same_password'),
    });
    const auth = await loadAuth();

    await expect(auth.updatePassword('new-secret')).rejects.toThrow('same_password');
    expect(mockSupabaseAuth.setSession).not.toHaveBeenCalled();
  });

  it('delegates password updates to mock auth in mock mode', async () => {
    mockMockAuth.updatePassword.mockResolvedValueOnce({ id: 'mock-user' });
    const auth = await loadAuth({ mockMode: true });

    const user = await auth.updatePassword('new-secret');

    expect(mockMockAuth.updatePassword).toHaveBeenCalledWith('new-secret');
    expect(user?.id).toBe('mock-user');
    expect(mockSupabaseAuth.updateUser).not.toHaveBeenCalled();
  });

  it('forwards PASSWORD_RECOVERY auth events to recovery listeners', async () => {
    const unsubscribe = jest.fn();
    mockSupabaseAuth.onAuthStateChange.mockReturnValueOnce({
      data: { subscription: { unsubscribe } },
    });
    const auth = await loadAuth();
    const callback = jest.fn();

    const stop = auth.onPasswordRecovery(callback);
    const listener = mockSupabaseAuth.onAuthStateChange.mock.calls[0][0] as (
      event: string,
      session: unknown
    ) => void;
    const session = { access_token: 'access-token', user: { id: 'user-1' } };
    listener('PASSWORD_RECOVERY', session);
    listener('SIGNED_OUT', null);
    stop();

    expect(callback).toHaveBeenNthCalledWith(1, 'PASSWORD_RECOVERY', session);
    expect(callback).toHaveBeenNthCalledWith(2, 'SIGNED_OUT', null);
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('maps mock auth changes to recovery events in mock mode', async () => {
    const unsubscribe = jest.fn();
    mockMockAuth.onAuthChange.mockReturnValueOnce(unsubscribe);
    const auth = await loadAuth({ mockMode: true });
    const callback = jest.fn();

    const stop = auth.onPasswordRecovery(callback);
    const listener = mockMockAuth.onAuthChange.mock.calls[0][0] as (
      user: unknown,
      session: unknown
    ) => void;
    listener({ id: 'mock-user' }, null);
    listener(null, null);

    expect(callback).toHaveBeenNthCalledWith(1, 'SIGNED_IN', null);
    expect(callback).toHaveBeenNthCalledWith(2, 'SIGNED_OUT', null);
    expect(stop).toBe(unsubscribe);
  });

  it('signs in with Google and returns user', async () => {
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'client-id';
    mockSupabaseAuth.signInWithIdToken.mockResolvedValueOnce({
      data: {
        user: { id: 'user-1', email: 'user@example.com' },
        session: { access_token: 'access-token', refresh_token: 'refresh-token' },
      },
      error: null,
    });
    defaultGoogleModule.GoogleSignin.signIn.mockResolvedValueOnce({ idToken: 'token-123' });
    const auth = await loadAuth();

    const user = await auth.signInWithGoogle();

    expect(defaultGoogleModule.GoogleSignin.hasPlayServices).toHaveBeenCalled();
    expect(mockSupabaseAuth.signInWithIdToken).toHaveBeenCalledWith({
      provider: 'google',
      token: 'token-123',
    });
    expect(mockSupabaseAuth.setSession).toHaveBeenCalledWith({
      access_token: 'access-token',
      refresh_token: 'refresh-token',
    });
    expect(user.id).toBe('user-1');
  });

  it('throws when Google sign-in is cancelled', async () => {
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'client-id';
    defaultGoogleModule.GoogleSignin.signIn.mockResolvedValueOnce({ type: 'cancelled' });
    const auth = await loadAuth();

    await expect(auth.signInWithGoogle()).rejects.toThrow('SIGN_IN_CANCELLED');
  });

  it('maps Google sign-in errors to friendly messages', async () => {
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'client-id';
    defaultGoogleModule.GoogleSignin.signIn.mockRejectedValueOnce({
      code: defaultGoogleModule.statusCodes.IN_PROGRESS,
      message: 'busy',
    });
    const auth = await loadAuth();

    await expect(auth.signInWithGoogle()).rejects.toThrow('Sign-in already in progress');
  });

  it('treats Google developer configuration errors as expected auth failures', async () => {
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'client-id';
    const developerError = Object.assign(new Error('DEVELOPER_ERROR'), {
      code: 'DEVELOPER_ERROR',
    });
    defaultGoogleModule.GoogleSignin.signIn.mockRejectedValueOnce(developerError);
    const auth = await loadAuth();

    let caughtError: Error & { code?: string } | undefined;
    try {
      await auth.signInWithGoogle();
    } catch (error) {
      caughtError = error as Error & { code?: string };
    }

    expect(caughtError?.message).toBe('Google Sign-In is unavailable');
    expect(caughtError?.code).toBe('DEVELOPER_ERROR');
    expect(mockLogger.warn).toHaveBeenCalledWith('Google Sign-In failed', developerError);
    expect(mockLogger.warn).toHaveBeenCalledWith('Google Sign-In configuration error', {
      errorCode: 'DEVELOPER_ERROR',
      errorMessage: 'DEVELOPER_ERROR',
    });
    expect(mockLogger.error).not.toHaveBeenCalled();
  });

  it('warns instead of erroring when Google returns no ID token', async () => {
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'client-id';
    defaultGoogleModule.GoogleSignin.signIn.mockResolvedValueOnce({});
    const auth = await loadAuth();

    await expect(auth.signInWithGoogle()).rejects.toThrow('No ID token received from Google');

    expect(mockLogger.warn).toHaveBeenCalledWith('No ID token found in response');
    expect(mockLogger.error).not.toHaveBeenCalled();
  });

  it('signs in with Apple and marks guest upgrade', async () => {
    defaultAppleModule.signInAsync.mockResolvedValueOnce({
      identityToken: 'apple-id-token',
      authorizationCode: 'apple-auth-code',
      user: 'apple-user',
    });
    mockSupabaseAuth.signInWithIdToken.mockResolvedValueOnce({
      data: {
        user: { id: 'user-1', email: 'user@example.com' },
        session: { access_token: 'access-token', refresh_token: 'refresh-token' },
      },
      error: null,
    });
    const auth = await loadAuth();

    const user = await auth.signInWithApple();

    expect(defaultAppleModule.signInAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        nonce: 'mock-hash-fingerprint',
      })
    );
    expect(mockSupabaseAuth.signInWithIdToken).toHaveBeenCalledWith({
      provider: 'apple',
      token: 'apple-id-token',
      nonce: 'mock-uuid-1234',
    });
    expect(mockSupabaseAuth.setSession).toHaveBeenCalledWith({
      access_token: 'access-token',
      refresh_token: 'refresh-token',
    });
    expect(mockFetchJSON).toHaveBeenCalledWith(
      'https://api.example.com/auth/mark-upgrade',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer access-token',
          'x-guest-token': 'guest-token',
          'x-guest-fingerprint': 'device-1',
        }),
        body: { fingerprint: 'device-1' },
      })
    );
    expect(user.id).toBe('user-1');
  });

  // App Review 5.1.1(v): a guest's confirmed purchase gets an account without an email.
  describe('silent account', () => {
    const silentSession = { data: { session: { access_token: 'access-token', user: { id: 'silent-1', is_anonymous: true } } } };

    it('is made without asking anything and leaves the device usable as a guest', async () => {
      mockSupabaseAuth.signInAnonymously.mockResolvedValueOnce({
        data: {
          user: { id: 'silent-1', is_anonymous: true },
          session: { access_token: 'access-token', refresh_token: 'refresh-token' },
        },
        error: null,
      });
      const auth = await loadAuth();

      const user = await auth.createSilentAccount();

      expect(user).toEqual({ id: 'silent-1', is_anonymous: true });
      expect(mockSupabaseAuth.signInAnonymously).toHaveBeenCalledWith();
      expect(mockSupabaseAuth.signUp).not.toHaveBeenCalled();
      // It has nothing to sign in with: a device marked as upgraded would be refused as a
      // guest ("sign in to continue") once this account is deleted.
      expect(mockFetchJSON).not.toHaveBeenCalled();
    });

    it('surfaces a server that cannot make it, so the purchase stays pending', async () => {
      mockSupabaseAuth.signInAnonymously.mockResolvedValueOnce({
        data: { user: null, session: null },
        error: Object.assign(new Error('Anonymous sign-ins are disabled'), { code: 'anonymous_provider_disabled' }),
      });
      const auth = await loadAuth();

      await expect(auth.createSilentAccount()).rejects.toThrow('Anonymous sign-ins are disabled');
    });

    it('takes Sign in with Apple in place: same account, same journal, same subscription', async () => {
      mockSupabaseAuth.getSession.mockResolvedValue(silentSession);
      defaultAppleModule.signInAsync.mockResolvedValueOnce({ identityToken: 'apple-id-token', user: 'apple-user' });
      mockSupabaseAuth.linkIdentity.mockResolvedValueOnce({
        data: { user: { id: 'silent-1', email: 'user@example.com', is_anonymous: false }, session: null },
        error: null,
      });
      const auth = await loadAuth();

      const user = await auth.signInWithApple();

      expect(mockSupabaseAuth.linkIdentity).toHaveBeenCalledWith({
        provider: 'apple', token: 'apple-id-token', nonce: 'mock-uuid-1234',
      });
      expect(mockSupabaseAuth.signInWithIdToken).not.toHaveBeenCalled();
      expect(user.id).toBe('silent-1');
    });

    it.each(['identity_already_exists', 'email_exists'])('asks before leaving it when the Apple ID already has an account (%s)', async (code: string) => {
      mockSupabaseAuth.getSession.mockResolvedValue(silentSession);
      defaultAppleModule.signInAsync.mockResolvedValueOnce({ identityToken: 'apple-id-token', user: 'apple-user' });
      mockSupabaseAuth.linkIdentity.mockResolvedValueOnce({
        data: { user: null, session: null },
        error: Object.assign(new Error('Identity is already linked to another user'), { code }),
      });
      mockSupabaseAuth.signInWithIdToken.mockResolvedValueOnce({
        data: { user: { id: 'user-1', email: 'user@example.com' }, session: null },
        error: null,
      });
      const auth = await loadAuth();

      // Leaving the silent account strands its journal: nothing switches until the person agrees.
      await expect(auth.signInWithApple()).rejects.toMatchObject({ code: auth.ACCOUNT_SWITCH_REQUIRED });
      expect(mockSupabaseAuth.signInWithIdToken).not.toHaveBeenCalled();

      const user = await auth.confirmAccountSwitch();

      expect(mockSupabaseAuth.signInWithIdToken).toHaveBeenCalledWith({
        provider: 'apple', token: 'apple-id-token', nonce: 'mock-uuid-1234',
      });
      expect(user.id).toBe('user-1');
      // One agreement, one switch.
      await expect(auth.confirmAccountSwitch()).rejects.toThrow('SIGN_IN_CANCELLED');
    });

    it('switches nothing when the person declines', async () => {
      mockSupabaseAuth.getSession.mockResolvedValue(silentSession);
      defaultAppleModule.signInAsync.mockResolvedValueOnce({ identityToken: 'apple-id-token', user: 'apple-user' });
      mockSupabaseAuth.linkIdentity.mockResolvedValueOnce({
        data: { user: null, session: null },
        error: Object.assign(new Error('Identity is already linked to another user'), { code: 'identity_already_exists' }),
      });
      const auth = await loadAuth();
      await expect(auth.signInWithApple()).rejects.toMatchObject({ code: auth.ACCOUNT_SWITCH_REQUIRED });

      auth.cancelAccountSwitch();

      await expect(auth.confirmAccountSwitch()).rejects.toThrow('SIGN_IN_CANCELLED');
      expect(mockSupabaseAuth.signInWithIdToken).not.toHaveBeenCalled();
    });

    it('does not switch account when attaching the identity fails for another reason', async () => {
      mockSupabaseAuth.getSession.mockResolvedValue(silentSession);
      defaultAppleModule.signInAsync.mockResolvedValueOnce({ identityToken: 'apple-id-token', user: 'apple-user' });
      mockSupabaseAuth.linkIdentity.mockResolvedValueOnce({
        data: { user: null, session: null },
        error: Object.assign(new Error('Network request failed'), { status: 0 }),
      });
      const auth = await loadAuth();

      await expect(auth.signInWithApple()).rejects.toThrow('Network request failed');
      expect(mockSupabaseAuth.signInWithIdToken).not.toHaveBeenCalled();
    });

    it('takes an email and a password in place instead of creating a second account', async () => {
      mockSupabaseAuth.getSession.mockResolvedValue(silentSession);
      mockSupabaseAuth.updateUser.mockResolvedValueOnce({
        data: { user: { id: 'silent-1', is_anonymous: true, new_email: 'user@example.com' } },
        error: null,
      });
      const auth = await loadAuth();

      const user = await auth.signUpWithEmailPassword('user@example.com', 'pass', 'en');

      expect(mockSupabaseAuth.updateUser).toHaveBeenCalledWith(
        { email: 'user@example.com', password: 'pass', data: { lang: 'en' } },
        { emailRedirectTo: expect.any(String) }
      );
      expect(mockSupabaseAuth.signUp).not.toHaveBeenCalled();
      expect(user?.id).toBe('silent-1');

      // The address is not the account's yet: asking for the change again is what resends.
      await auth.resendVerificationEmail('user@example.com', 'add_email');
      expect(mockSupabaseAuth.updateUser).toHaveBeenLastCalledWith(
        { email: 'user@example.com' },
        { emailRedirectTo: expect.any(String) }
      );
      expect(mockSupabaseAuth.resend).not.toHaveBeenCalled();
    });

    it('is still the account to keep while its token cannot be renewed', async () => {
      const unreachable = { name: 'AuthRetryableFetchError', message: 'Network request failed' };
      mockSupabaseAuth.getSession.mockResolvedValue({ data: { session: null }, error: unreachable });
      mockReadStoredSession.mockResolvedValue(silentSession.data.session);
      mockSupabaseAuth.updateUser.mockResolvedValueOnce({ data: { user: null }, error: unreachable });
      mockSupabaseAuth.linkIdentity.mockResolvedValueOnce({ data: { user: null, session: null }, error: unreachable });
      defaultAppleModule.signInAsync.mockResolvedValueOnce({ identityToken: 'apple-id-token', user: 'apple-user' });
      const auth = await loadAuth();

      try {
        await expect(auth.signUpWithEmailPassword('user@example.com', 'pass')).rejects.toBe(unreachable);
        await expect(auth.signInWithApple()).rejects.toBe(unreachable);
      } finally {
        mockReadStoredSession.mockResolvedValue(null);
      }

      expect(mockSupabaseAuth.signUp).not.toHaveBeenCalled();
      expect(mockSupabaseAuth.signInWithIdToken).not.toHaveBeenCalled();
    });
  });

  it('throws when Apple sign-in is cancelled', async () => {
    defaultAppleModule.signInAsync.mockRejectedValueOnce({ code: 'ERR_REQUEST_CANCELED' });
    const auth = await loadAuth();

    await expect(auth.signInWithApple()).rejects.toThrow('SIGN_IN_CANCELLED');
  });

  it('asks Apple again for a fresh authorization code, for account deletion, without a new session', async () => {
    defaultAppleModule.signInAsync.mockResolvedValueOnce({
      identityToken: 'apple-id-token',
      authorizationCode: 'fresh-code',
      user: 'apple-user',
    });
    const auth = await loadAuth();

    await expect(auth.requestAppleAuthorizationCode()).resolves.toBe('fresh-code');
    expect(mockSupabaseAuth.signInWithIdToken).not.toHaveBeenCalled();

    // Settings keeps the account quietly when the person closes Apple's sheet.
    defaultAppleModule.signInAsync.mockRejectedValueOnce({ code: 'ERR_REQUEST_CANCELED' });
    await expect(auth.requestAppleAuthorizationCode()).rejects.toEqual({ code: 'ERR_REQUEST_CANCELED' });
  });

  it('reports Apple sign-in available on iOS', async () => {
    const auth = await loadAuth({ platformOS: 'ios' });

    expect(auth.isAppleSignInAvailable()).toBe(true);
  });

  it('signs in with Google on web using OAuth', async () => {
    const auth = await loadAuth({ platformOS: 'web' });

    await auth.signInWithGoogleWeb();

    expect(mockSupabaseAuth.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: {
        scopes: 'openid email profile',
        redirectTo: globalThis.location?.origin ?? 'https://dream.noctalia.app',
      },
    });
  });

  it('signs out from Google and Supabase', async () => {
    const auth = await loadAuth();

    await auth.signOut();

    expect(mockSubscriptionService.logOutSubscriptionUser).toHaveBeenCalled();
    expect(defaultGoogleModule.GoogleSignin.signOut).toHaveBeenCalled();
    expect(mockSupabaseAuth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('still signs out from Supabase when Google logout fails', async () => {
    const googleError = new Error('Google Play Services unavailable');
    defaultGoogleModule.GoogleSignin.signOut.mockRejectedValueOnce(googleError);
    const auth = await loadAuth();

    await expect(auth.signOut()).resolves.toBeUndefined();

    expect(mockSubscriptionService.logOutSubscriptionUser).toHaveBeenCalled();
    expect(defaultGoogleModule.GoogleSignin.signOut).toHaveBeenCalled();
    expect(mockSupabaseAuth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(mockLogger.warn).toHaveBeenCalledWith('Google logout failed', googleError);
  });

  it('propagates a local sign-out error', async () => {
    mockSupabaseAuth.signOut.mockResolvedValueOnce({ error: new Error('local sign-out failed') });
    const auth = await loadAuth();

    await expect(auth.signOut()).rejects.toThrow('local sign-out failed');
    expect(mockSupabaseAuth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('signs out without the network, unless the account is still on the device', async () => {
    const unreachable = { name: 'AuthRetryableFetchError', message: 'Network request failed' };
    mockSupabaseAuth.signOut.mockResolvedValue({ error: unreachable });
    const auth = await loadAuth();

    await expect(auth.signOut()).resolves.toBeUndefined();

    mockReadStoredSession.mockResolvedValueOnce({ user: { id: 'user-1' } });
    await expect(auth.signOut()).rejects.toBe(unreachable);
  });

  it('returns mock access when mock mode is enabled', async () => {
    mockMockAuth.getAccessToken.mockResolvedValueOnce('mock-token');
    const auth = await loadAuth({ mockMode: true });

    await expect(auth.getAccessToken()).resolves.toBe('mock-token');
  });

  it('delegates to mock auth helpers in mock mode', async () => {
    const unsubscribe = jest.fn();
    mockMockAuth.onAuthChange.mockReturnValueOnce(unsubscribe);
    mockMockAuth.signInWithProfile.mockResolvedValueOnce({ id: 'mock-user' });
    mockMockAuth.updateUserTier.mockResolvedValueOnce({ id: 'mock-user' });

    const auth = await loadAuth({ mockMode: true });

    const unsubscriber = auth.onAuthChange(jest.fn());
    const mockUser = await auth.signInMock({ id: 'mock-user' } as any);
    const tierUser = await auth.updateUserTier('pro' as any);

    expect(unsubscriber).toBe(unsubscribe);
    expect(mockUser?.id).toBe('mock-user');
    expect(tierUser?.id).toBe('mock-user');
  });

  it('exposes auth change subscription in real mode', async () => {
    const unsubscribeSupabase = jest.fn();
    mockSupabaseAuth.onAuthStateChange.mockReturnValueOnce({
      data: { subscription: { unsubscribe: unsubscribeSupabase } },
    });
    const auth = await loadAuth();
    const callback = jest.fn();

    const unsubscribe = auth.onAuthChange(callback);
    const listener = mockSupabaseAuth.onAuthStateChange.mock.calls[0][0] as (
      event: string,
      session: unknown
    ) => void;
    const session = { access_token: 'access-token', user: { id: 'user-1' } };
    listener('SIGNED_IN', session);
    listener('SIGNED_OUT', null);

    expect(callback).toHaveBeenNthCalledWith(1, session.user, session);
    expect(callback).toHaveBeenNthCalledWith(2, null, null);
    expect(unsubscribeSupabase).not.toHaveBeenCalled();
    unsubscribe();
    expect(unsubscribeSupabase).toHaveBeenCalledTimes(1);
  });

  it('reports a first event without a session only when no account is left on the device', async () => {
    const auth = await loadAuth();
    const callback = jest.fn();
    const unsubscribe = auth.onAuthChange(callback);
    const listener = mockSupabaseAuth.onAuthStateChange.mock.calls[0][0] as (event: string, session: unknown) => void;
    const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

    mockReadStoredSession.mockResolvedValueOnce({ user: { id: 'user-1' } });
    listener('INITIAL_SESSION', null);
    await settle();
    expect(callback).not.toHaveBeenCalled();

    // A sign-in that arrives during the check wins over it.
    const session = { access_token: 'access-token', user: { id: 'user-1' } };
    listener('INITIAL_SESSION', null);
    listener('SIGNED_IN', session);
    await settle();
    expect(callback.mock.calls).toEqual([[session.user, session]]);

    listener('INITIAL_SESSION', null);
    await settle();
    expect(callback).toHaveBeenLastCalledWith(null, null);

    callback.mockClear();
    listener('INITIAL_SESSION', null);
    unsubscribe();
    await settle();
    expect(callback).not.toHaveBeenCalled();
  });

  it('blocks tier updates outside mock mode', async () => {
    const auth = await loadAuth();

    await expect(auth.updateUserTier('pro' as any)).rejects.toThrow('updateUserTier() is disabled');
  });
});
