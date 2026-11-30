import { beforeEach, describe, expect, it, jest } from '@jest/globals';

type Registry = typeof import('@/shared/auth/supabaseReturnPaths');

const mockExchangeCodeForSession = jest.fn(async () => ({ data: { session: null }, error: null }));
jest.mock('@supabase/supabase-js', () => ({
  createClient: jest.fn(() => ({ auth: { exchangeCodeForSession: mockExchangeCodeForSession } })),
}));
jest.mock('expo-secure-store', () => ({}));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { extra: {} } } }));
jest.mock('react-native', () => ({ Platform: { OS: 'web' } }));

const loadRegistry = (): Registry => require('@/shared/auth/supabaseReturnPaths') as Registry;

/** The predicate the shared client used before each app supplied its paths (supabase.ts:124). */
function acceptedBefore(pathname: string): boolean {
  const { isPasswordResetPath } = require('@/shared/auth/routes') as typeof import('@/shared/auth/routes');
  return pathname === '/recording' || isPasswordResetPath(pathname);
}

// The client tests `new URL(window.location.href).pathname`, so every row goes through URL
// parsing first: dot segments are resolved, percent-encodings and case are kept.
const ACCEPTED = [
  'https://dream.noctalia.app/recording',
  'https://dream.noctalia.app/recording?code=abc',
  'https://dream.noctalia.app/recording#code=abc',
  'https://dream.noctalia.app/recording?access_token=a&refresh_token=b',
  'https://dream.noctalia.app/recording/../recording',
  'https://dream.noctalia.app/./recording',
  'https://dream.noctalia.app/auth/reset-password',
  'https://dream.noctalia.app/auth/reset-password/',
  'https://dream.noctalia.app/auth/reset-password//',
  'https://dream.noctalia.app/auth/reset-password?code=abc',
  'https://dream.noctalia.app/auth/reset-password#token_hash=abc&type=recovery',
  'https://lucid.noctalia.app/recording?code=abc',
  'https://lucid.noctalia.app/auth/reset-password?code=abc',
];

const REJECTED = [
  'https://dream.noctalia.app/',
  'https://dream.noctalia.app/?code=abc',
  'https://dream.noctalia.app/#code=abc',
  'https://dream.noctalia.app/#access_token=a&refresh_token=b',
  'https://dream.noctalia.app/recordingX?code=abc',
  'https://dream.noctalia.app/recording/?code=abc',
  'https://dream.noctalia.app/recording//',
  'https://dream.noctalia.app/recording/x',
  'https://dream.noctalia.app/recording/../x?code=abc',
  'https://dream.noctalia.app//recording',
  'https://dream.noctalia.app/x/recording',
  'https://dream.noctalia.app/Recording',
  'https://dream.noctalia.app/RECORDING',
  'https://dream.noctalia.app/%72ecording',
  'https://dream.noctalia.app/recording%2F',
  'https://dream.noctalia.app/(tabs)/recording',
  'https://dream.noctalia.app/journal?code=abc',
  'https://dream.noctalia.app/settings?code=abc',
  'https://dream.noctalia.app/auth/callback?code=abc',
  'https://dream.noctalia.app/auth/callback/success?code=abc',
  'https://dream.noctalia.app/auth-callback.html?code=abc',
  'https://dream.noctalia.app/auth/reset-passwordX?code=abc',
  'https://dream.noctalia.app/auth/reset-password/x?code=abc',
  'https://dream.noctalia.app/auth/reset-password%2F',
  'https://dream.noctalia.app/x/auth/reset-password',
  'https://lucid.noctalia.app/lucid?code=abc',
  'https://lucid.noctalia.app/lucid/account?code=abc',
];

const pathOf = (href: string) => new URL(href).pathname;

describe('Supabase return paths', () => {
  beforeEach(() => {
    jest.resetModules();
    jest.dontMock('@/shared/auth/supabaseReturnPaths');
    jest.dontMock('@/shared/platform/appVariant');
    mockExchangeCodeForSession.mockClear();
  });

  it('accepts nothing until an app registers its paths', () => {
    const { isSupabaseReturnPath } = loadRegistry();
    for (const href of [...ACCEPTED, ...REJECTED]) {
      expect([href, isSupabaseReturnPath(pathOf(href))]).toEqual([href, false]);
    }
  });

  describe.each([
    ['Dreamer', () => (require('@/apps/dreamer/core/supabaseReturnPaths') as typeof import('@/apps/dreamer/core/supabaseReturnPaths')).DREAMER_SUPABASE_RETURN_PATHS],
    ['Lucid', () => (require('@/apps/lucid/core/supabaseReturnPaths') as typeof import('@/apps/lucid/core/supabaseReturnPaths')).LUCID_SUPABASE_RETURN_PATHS],
  ])('%s', (_app: string, appPaths: () => readonly string[]) => {
    it('registers the same paths the shared client accepted before', () => {
      // Any added or removed path is a change of the sign-in security surface.
      expect(appPaths()).toEqual(['/recording', '/auth/reset-password']);
    });

    it.each(ACCEPTED)('accepts %s', (href: string) => {
      const { isSupabaseReturnPath, registerSupabaseReturnPaths } = loadRegistry();
      registerSupabaseReturnPaths(appPaths());
      expect(isSupabaseReturnPath(pathOf(href))).toBe(true);
      expect(acceptedBefore(pathOf(href))).toBe(true);
    });

    it.each(REJECTED)('rejects %s', (href: string) => {
      const { isSupabaseReturnPath, registerSupabaseReturnPaths } = loadRegistry();
      registerSupabaseReturnPaths(appPaths());
      expect(isSupabaseReturnPath(pathOf(href))).toBe(false);
      expect(acceptedBefore(pathOf(href))).toBe(false);
    });
  });

  it('matches the reset route loosely only when an app registers it', () => {
    const { isSupabaseReturnPath, registerSupabaseReturnPaths } = loadRegistry();
    registerSupabaseReturnPaths(['/recording']);
    expect(isSupabaseReturnPath('/recording')).toBe(true);
    expect(isSupabaseReturnPath('/auth/reset-password')).toBe(false);
    expect(isSupabaseReturnPath('/auth/reset-password/')).toBe(false);
  });

  it.each([
    [false, '@/apps/dreamer/core/supabaseReturnPaths', 'DREAMER_SUPABASE_RETURN_PATHS'],
    [true, '@/apps/lucid/core/supabaseReturnPaths', 'LUCID_SUPABASE_RETURN_PATHS'],
  ])('registers exactly one app list from the entry when isLucidTrainer is %s', (isLucidTrainer: boolean, owner: string, name: string) => {
    const register = jest.fn();
    jest.doMock('@/shared/platform/appVariant', () => ({ isLucidTrainer }));
    jest.doMock('@/shared/auth/supabaseReturnPaths', () => ({ registerSupabaseReturnPaths: register }));
    // The two imports of index.ts, in its order.
    require('@/apps/dreamer/core/supabaseReturnPaths');
    require('@/apps/lucid/core/supabaseReturnPaths');
    expect(register).toHaveBeenCalledTimes(1);
    expect(register).toHaveBeenCalledWith((require(owner) as Record<string, unknown>)[name]);
  });

  it('is registered by the entry before the web client loads and reads the URL', () => {
    // The client quarantines the URL while its module is evaluated (index.ts imports it
    // through shared/auth/webAuthBootstrap.web.ts); a registration after that is too late.
    const fs = require('node:fs') as typeof import('node:fs');
    const path = require('node:path') as typeof import('node:path');
    const entry = fs.readFileSync(path.join(__dirname, '../../index.ts'), 'utf8');
    const at = (line: string) => {
      const index = entry.indexOf(`import '${line}';`);
      expect([line, index >= 0]).toEqual([line, true]);
      return index;
    };
    const bootstrap = at('./shared/auth/webAuthBootstrap');
    expect(at('./apps/dreamer/core/supabaseReturnPaths')).toBeLessThan(bootstrap);
    expect(at('./apps/lucid/core/supabaseReturnPaths')).toBeLessThan(bootstrap);
    expect(bootstrap).toBeLessThan(at('expo-router/entry'));
  });

  describe('through the web client', () => {
    const loadClientAt = (href: string) => {
      const replaceState = jest.fn();
      const stored = new Map([['sb-supabase-not-configured-auth-token-code-verifier', JSON.stringify('browser-verifier')]]);
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: {
          location: { href },
          history: { state: null, replaceState },
          localStorage: {
            getItem: (key: string) => stored.get(key) ?? null,
            setItem: (key: string, value: string) => { stored.set(key, value); },
            removeItem: (key: string) => { stored.delete(key); },
          },
        },
      });
      const client = require('@/shared/network/supabase') as typeof import('@/shared/network/supabase');
      return { client, replaceState };
    };

    it('leaves a sign-in code in place and unexchanged when no app registered', async () => {
      const { client, replaceState } = loadClientAt('https://dream.noctalia.app/recording?code=pkce-code');
      await client.webAuthCallbackPromise;
      expect(mockExchangeCodeForSession).not.toHaveBeenCalled();
      expect(replaceState).not.toHaveBeenCalled();
    });

    it.each([
      [false, '@/apps/dreamer/core/supabaseReturnPaths'],
      [true, '@/apps/lucid/core/supabaseReturnPaths'],
    ])('exchanges a /recording code once the app registered (isLucidTrainer %s)', async (isLucidTrainer: boolean, owner: string) => {
      jest.doMock('@/shared/platform/appVariant', () => ({ isLucidTrainer }));
      require(owner);
      const { client, replaceState } = loadClientAt('https://dream.noctalia.app/recording?code=pkce-code&lang=fr');
      await client.webAuthCallbackPromise;
      expect(mockExchangeCodeForSession).toHaveBeenCalledWith('pkce-code', undefined);
      expect(replaceState).toHaveBeenCalledWith(null, '', '/recording?lang=fr');
    });

    it('keeps an unregistered path\'s own code parameter', async () => {
      jest.doMock('@/shared/platform/appVariant', () => ({ isLucidTrainer: true }));
      require('@/apps/lucid/core/supabaseReturnPaths');
      const { client, replaceState } = loadClientAt('https://lucid.noctalia.app/lucid/account?code=lucid-code');
      await client.webAuthCallbackPromise;
      expect(mockExchangeCodeForSession).not.toHaveBeenCalled();
      expect(replaceState).not.toHaveBeenCalled();
    });
  });
});
