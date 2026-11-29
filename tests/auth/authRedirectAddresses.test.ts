import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';

// Every auth call that sends a redirect address, per app and per platform sibling, with the
// exact address each sent before the apps supplied them (shared/auth/auth.ts and auth.web.ts
// chose them with isLucidTrainer and named the hosts themselves).

type App = 'Dreamer' | 'Lucid';
type Flow = 'signUp' | 'silentUpgrade' | 'resendSignup' | 'resendAddEmail' | 'passwordReset';

const mockAuthApi = {
  getSession: jest.fn(),
  signUp: jest.fn(),
  updateUser: jest.fn(),
  resend: jest.fn(),
  resetPasswordForEmail: jest.fn(),
  signInWithOAuth: jest.fn(),
};
const mockImplicitSignUp = jest.fn();

const DREAMER_EMAIL = 'https://dream.noctalia.app/recording';
const DREAMER_RESET = 'https://dream.noctalia.app/auth/reset-password';
const LUCID_EMAIL = 'https://lucid.noctalia.app/lucid/account';
const LUCID_RESET = 'https://lucid.noctalia.app/auth/reset-password';
const DEV_ORIGIN = 'http://localhost:8081';

// Native: auth.ts on iOS and Android.
const NATIVE: Record<App, Record<Flow, string>> = {
  Dreamer: { signUp: DREAMER_EMAIL, silentUpgrade: DREAMER_EMAIL, resendSignup: DREAMER_EMAIL, resendAddEmail: DREAMER_EMAIL, passwordReset: DREAMER_RESET },
  Lucid: { signUp: LUCID_EMAIL, silentUpgrade: LUCID_EMAIL, resendSignup: LUCID_EMAIL, resendAddEmail: LUCID_EMAIL, passwordReset: LUCID_RESET },
};

// Web: auth.web.ts. Lucid is not published on the web; it keeps Dreamer's addresses there,
// as before. The web module has no silent upgrade: add_email resends like a sign-up.
const WEB: Record<App, Record<Exclude<Flow, 'silentUpgrade'>, string> & { passwordResetWithoutOrigin: string }> = {
  Dreamer: { signUp: DREAMER_EMAIL, resendSignup: DREAMER_EMAIL, resendAddEmail: DREAMER_EMAIL, passwordReset: `${DEV_ORIGIN}/auth/reset-password`, passwordResetWithoutOrigin: DREAMER_RESET },
  Lucid: { signUp: DREAMER_EMAIL, resendSignup: DREAMER_EMAIL, resendAddEmail: DREAMER_EMAIL, passwordReset: `${DEV_ORIGIN}/auth/reset-password`, passwordResetWithoutOrigin: DREAMER_RESET },
};

// auth.ts loaded with Platform.OS 'web': no build does (Metro serves auth.web.ts on the web),
// but its web branches keep their addresses too.
const NATIVE_MODULE_ON_WEB: Record<App, { passwordReset: string; passwordResetWithoutOrigin: string; googleOAuth: string; googleOAuthWithoutOrigin: string }> = {
  Dreamer: { passwordReset: `${DEV_ORIGIN}/auth/reset-password`, passwordResetWithoutOrigin: DREAMER_RESET, googleOAuth: DEV_ORIGIN, googleOAuthWithoutOrigin: 'https://dream.noctalia.app' },
  Lucid: { passwordReset: LUCID_RESET, passwordResetWithoutOrigin: LUCID_RESET, googleOAuth: DEV_ORIGIN, googleOAuthWithoutOrigin: 'https://dream.noctalia.app' },
};

const APPS: App[] = ['Dreamer', 'Lucid'];
const ORDINARY_SESSION = { data: { session: { access_token: 'access', user: { id: 'user-1', is_anonymous: false } } } };
const SILENT_SESSION = { data: { session: { access_token: 'access', user: { id: 'silent-1', is_anonymous: true } } } };

function setOrigin(origin: string | undefined): void {
  Object.defineProperty(globalThis, 'location', { configurable: true, value: origin ? { origin } : undefined });
}

type Registration = 'entry' | 'none';

function mockCommon(platformOS: string, app: App): void {
  jest.doMock('react-native', () => ({ Platform: { OS: platformOS } }));
  jest.doMock('@/shared/platform/appVariant', () => ({ isLucidTrainer: app === 'Lucid' }));
  jest.doMock('@/shared/platform/env', () => ({ isMockModeEnabled: () => false, getExpoPublicEnvValue: () => undefined }));
  jest.doMock('@/shared/platform/logger', () => ({ createScopedLogger: () => ({ debug: jest.fn(), warn: jest.fn(), error: jest.fn() }) }));
  jest.doMock('@/shared/network/supabase', () => ({
    supabase: { auth: mockAuthApi },
    getSupabasePublicConfiguration: () => ({ projectUrl: 'https://example.supabase.co', publicKey: 'public-key' }),
    webAuthCallbackPromise: Promise.resolve(),
  }));
  jest.doMock('@supabase/supabase-js', () => ({ createClient: () => ({ auth: { signUp: mockImplicitSignUp } }) }));
  jest.doMock('@/shared/auth/mockAuth', () => ({}));
  jest.doMock('@/shared/auth/deviceFingerprint', () => ({ getDeviceFingerprint: async () => 'device-1', markAccountCreatedOnDevice: async () => {} }));
  jest.doMock('@/shared/auth/guestSession', () => ({ getGuestHeaders: async () => ({}) }));
  jest.doMock('@/shared/network/config', () => ({ getApiBaseUrl: () => 'https://api.example.com' }));
  jest.doMock('@/shared/network/http', () => ({ fetchJSON: async () => ({}) }));
  jest.doMock('@/shared/subscription/store', () => ({ logOutSubscriptionUser: jest.fn() }));
  jest.doMock('@react-native-google-signin/google-signin', () => ({ GoogleSignin: { configure: jest.fn() }, statusCodes: {} }));
  jest.doMock('expo-apple-authentication', () => ({}));
}

/** Loads one auth sibling for one app, after the entry's two registrations (index.ts order). */
function loadAuth(module: 'auth' | 'auth.web', platformOS: string, app: App, registration: Registration = 'entry') {
  jest.resetModules();
  mockCommon(platformOS, app);
  if (registration === 'entry') {
    require('@/apps/dreamer/core/authRedirectAddresses');
    require('@/apps/lucid/core/authRedirectAddresses');
  }
  return require(`@/shared/auth/${module}`) as typeof import('@/shared/auth/auth');
}

/** Runs one flow and returns the redirect address Supabase was asked to put in the email. */
async function sentAddress(auth: typeof import('@/shared/auth/auth'), flow: Flow): Promise<string | undefined> {
  switch (flow) {
    case 'signUp':
      await auth.signUpWithEmailPassword('user@example.com', 'secret', 'fr');
      return (mockAuthApi.signUp.mock.calls[0]?.[0] as { options: { emailRedirectTo: string } }).options.emailRedirectTo;
    case 'silentUpgrade':
      await auth.signUpWithEmailPassword('user@example.com', 'secret', 'fr');
      return (mockAuthApi.updateUser.mock.calls[0]?.[1] as { emailRedirectTo: string }).emailRedirectTo;
    case 'resendSignup':
      await auth.resendVerificationEmail('user@example.com', 'signup');
      return (mockAuthApi.resend.mock.calls[0]?.[0] as { options: { emailRedirectTo: string } }).options.emailRedirectTo;
    case 'resendAddEmail':
      await auth.resendVerificationEmail('user@example.com', 'add_email');
      return ((mockAuthApi.updateUser.mock.calls[0]?.[1] ?? (mockAuthApi.resend.mock.calls[0]?.[0] as { options: unknown })?.options) as { emailRedirectTo: string }).emailRedirectTo;
    case 'passwordReset':
      await auth.requestPasswordReset('user@example.com');
      return (mockAuthApi.resetPasswordForEmail.mock.calls[0]?.[1] as { redirectTo: string }).redirectTo;
  }
}

function sessionFor(flow: Flow, module: 'auth' | 'auth.web') {
  // On native, add_email on a silent account and the upgrade go through updateUser.
  return module === 'auth' && (flow === 'silentUpgrade' || flow === 'resendAddEmail') ? SILENT_SESSION : ORDINARY_SESSION;
}

describe('auth redirect addresses', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthApi.signUp.mockResolvedValue({ data: { user: { id: 'user-1' }, session: null }, error: null });
    mockAuthApi.updateUser.mockResolvedValue({ data: { user: { id: 'silent-1' } }, error: null });
    mockAuthApi.resend.mockResolvedValue({ error: null });
    mockAuthApi.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null });
    mockAuthApi.signInWithOAuth.mockResolvedValue({ data: {}, error: null });
    setOrigin(undefined);
  });

  describe.each(['ios', 'android'])('native (auth.ts on %s)', (platformOS: string) => {
    describe.each(APPS)('%s', (app: App) => {
      it.each(Object.keys(NATIVE[app]) as Flow[])('%s', async (flow: Flow) => {
        // A global location, if a native runtime ever had one, never changes a native address.
        setOrigin(DEV_ORIGIN);
        mockAuthApi.getSession.mockResolvedValue(sessionFor(flow, 'auth'));
        const auth = loadAuth('auth', platformOS, app);
        expect(await sentAddress(auth, flow)).toBe(NATIVE[app][flow]);
      });
    });
  });

  describe.each(APPS)('web (auth.web.ts) for %s', (app: App) => {
    it.each(['signUp', 'resendSignup', 'resendAddEmail', 'passwordReset'] as const)('%s', async (flow: Exclude<Flow, 'silentUpgrade'>) => {
      setOrigin(DEV_ORIGIN);
      mockAuthApi.getSession.mockResolvedValue(sessionFor(flow, 'auth.web'));
      const auth = loadAuth('auth.web', 'web', app);
      expect(await sentAddress(auth, flow)).toBe(WEB[app][flow]);
    });

    it('passwordReset when the page has no origin', async () => {
      const auth = loadAuth('auth.web', 'web', app);
      expect(await sentAddress(auth, 'passwordReset')).toBe(WEB[app].passwordResetWithoutOrigin);
    });
  });

  describe.each(APPS)('auth.ts with Platform.OS web (no build) for %s', (app: App) => {
    it.each([[DEV_ORIGIN, 'passwordReset'], [undefined, 'passwordResetWithoutOrigin']] as const)('reset with origin %s', async (origin: string | undefined, key: 'passwordReset' | 'passwordResetWithoutOrigin') => {
      setOrigin(origin);
      const auth = loadAuth('auth', 'web', app);
      expect(await sentAddress(auth, 'passwordReset')).toBe(NATIVE_MODULE_ON_WEB[app][key]);
    });

    it.each([[DEV_ORIGIN, 'googleOAuth'], [undefined, 'googleOAuthWithoutOrigin']] as const)('Google OAuth with origin %s', async (origin: string | undefined, key: 'googleOAuth' | 'googleOAuthWithoutOrigin') => {
      setOrigin(origin);
      const auth = loadAuth('auth', 'web', app);
      await auth.signInWithGoogleWeb();
      expect((mockAuthApi.signInWithOAuth.mock.calls[0]?.[0] as { options: { redirectTo: string } }).options.redirectTo)
        .toBe(NATIVE_MODULE_ON_WEB[app][key]);
    });
  });

  describe('with nothing registered', () => {
    const NOT_REGISTERED = /No auth redirect addresses registered/;

    it.each([
      ...(['signUp', 'silentUpgrade', 'resendSignup', 'resendAddEmail', 'passwordReset'] as Flow[]).map((flow) => ['auth', 'ios', flow] as const),
      ...(['signUp', 'resendSignup', 'resendAddEmail', 'passwordReset'] as Flow[]).map((flow) => ['auth.web', 'web', flow] as const),
    ])('%s on %s: %s throws before Supabase sends anything', async (module: 'auth' | 'auth.web', platformOS: string, flow: Flow) => {
      setOrigin(DEV_ORIGIN);
      mockAuthApi.getSession.mockResolvedValue(sessionFor(flow, module));
      const auth = loadAuth(module, platformOS, 'Dreamer', 'none');
      await expect(sentAddress(auth, flow)).rejects.toThrow(NOT_REGISTERED);
      for (const call of [mockAuthApi.signUp, mockAuthApi.updateUser, mockAuthApi.resend, mockAuthApi.resetPasswordForEmail, mockImplicitSignUp]) {
        expect(call).not.toHaveBeenCalled();
      }
    });

    it('auth.web.ts Google popup throws too and closes its empty popup', async () => {
      setOrigin(DEV_ORIGIN);
      const popup = { closed: false, location: { href: 'about:blank' }, close: jest.fn() };
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: { location: { origin: DEV_ORIGIN }, open: () => popup, addEventListener: jest.fn(), removeEventListener: jest.fn() },
      });
      try {
        const auth = loadAuth('auth.web', 'web', 'Dreamer', 'none');
        await expect(auth.signInWithGoogleWeb()).rejects.toThrow(NOT_REGISTERED);
        expect(mockAuthApi.signInWithOAuth).not.toHaveBeenCalled();
        expect(popup.close).toHaveBeenCalled();
      } finally {
        Reflect.deleteProperty(globalThis, 'window');
      }
    });

    it('auth.ts Google OAuth on the web throws too', async () => {
      setOrigin(DEV_ORIGIN);
      const auth = loadAuth('auth', 'web', 'Dreamer', 'none');
      await expect(auth.signInWithGoogleWeb()).rejects.toThrow(NOT_REGISTERED);
      expect(mockAuthApi.signInWithOAuth).not.toHaveBeenCalled();
    });
  });

  it.each([
    [false, '@/apps/dreamer/core/authRedirectAddresses', 'DREAMER_AUTH_REDIRECT_ADDRESSES'],
    [true, '@/apps/lucid/core/authRedirectAddresses', 'LUCID_AUTH_REDIRECT_ADDRESSES'],
  ])('registers exactly one app from the entry when isLucidTrainer is %s', (isLucidTrainer: boolean, owner: string, name: string) => {
    jest.resetModules();
    const register = jest.fn();
    jest.doMock('@/shared/platform/appVariant', () => ({ isLucidTrainer }));
    jest.doMock('@/shared/auth/authRedirectAddresses', () => ({ registerAuthRedirectAddresses: register }));
    // The two imports of index.ts, in its order.
    require('@/apps/dreamer/core/authRedirectAddresses');
    require('@/apps/lucid/core/authRedirectAddresses');
    expect(register).toHaveBeenCalledTimes(1);
    expect(register).toHaveBeenCalledWith((require(owner) as Record<string, unknown>)[name]);
  });

  it('is registered by the entry before the router mounts', () => {
    const entry = fs.readFileSync(path.join(__dirname, '../../index.ts'), 'utf8');
    const at = (line: string) => {
      const index = entry.indexOf(`import '${line}';`);
      expect([line, index >= 0]).toEqual([line, true]);
      return index;
    };
    const router = at('expo-router/entry');
    expect(at('./apps/dreamer/core/authRedirectAddresses')).toBeLessThan(router);
    expect(at('./apps/lucid/core/authRedirectAddresses')).toBeLessThan(router);
  });

  it.each([
    ['Dreamer', '@/apps/dreamer/core/authRedirectAddresses', 'DREAMER_AUTH_REDIRECT_ADDRESSES', '@/apps/dreamer/core/supabaseReturnPaths', 'DREAMER_SUPABASE_RETURN_PATHS'],
    ['Lucid', '@/apps/lucid/core/authRedirectAddresses', 'LUCID_AUTH_REDIRECT_ADDRESSES', '@/apps/lucid/core/supabaseReturnPaths', 'LUCID_SUPABASE_RETURN_PATHS'],
  ])('%s: the web email confirmation lands on one of its Supabase return paths', (_app: string, addresses: string, name: string, returns: string, returnName: string) => {
    jest.resetModules();
    jest.doMock('@/shared/platform/appVariant', () => ({ isLucidTrainer: false }));
    const { webEmailConfirmation } = (require(addresses) as Record<string, { webEmailConfirmation: string }>)[name];
    const paths = (require(returns) as Record<string, readonly string[]>)[returnName];
    // Otherwise the web client would not exchange the PKCE code the link carries.
    expect(paths).toContain(new URL(webEmailConfirmation).pathname);
  });
});
