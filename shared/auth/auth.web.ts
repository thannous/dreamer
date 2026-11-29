import { createClient, type AuthChangeEvent, type Session, type User } from '@supabase/supabase-js';

import { getAuthRedirectAddresses } from './authRedirectAddresses';
import * as mockAuth from './mockAuth';
import { PASSWORD_RESET_ROUTE } from './routes';
import { isMockModeEnabled } from '@/shared/platform/env';
import { createScopedLogger } from '@/shared/platform/logger';
import {
  clearPendingWebRecoveryTokenHash,
  getPendingWebRecoveryTokenHash,
  getSupabasePublicConfiguration,
  getWebRecoveryLinkState,
  hasPendingWebRecoveryPkce,
  supabase,
  updatePasswordFromPendingWebRecoveryPkce,
  webAuthCallbackPromise,
} from '@/shared/network/supabase';
import type { SubscriptionTier } from '@/shared/subscription/types';

export type { MockProfile } from './mockAuth';

const isMockMode = isMockModeEnabled();
const log = createScopedLogger('[Auth]');

async function ensureSessionPersistence(session: Session | null): Promise<void> {
  if (!session?.access_token || !session?.refresh_token) return;
  try {
    await supabase.auth.setSession({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
    });
  } catch (error) {
    if (__DEV__) {
      console.warn('[auth.web] failed to persist session', error);
    }
  }
}

async function markAccountCreatedOnDevice(): Promise<void> {
  if (isMockMode) {
    return mockAuth.markAccountCreatedOnDevice();
  }

  try {
    const { markAccountCreatedOnDevice: markDeviceAccountCreated } = await import('./deviceFingerprint');
    await markDeviceAccountCreated();
  } catch (error) {
    if (__DEV__) {
      console.warn('[auth.web] failed to mark account as created', error);
    }
  }
}

export async function wasAccountCreatedOnDevice(): Promise<boolean> {
  if (isMockMode) {
    return mockAuth.wasAccountCreatedOnDevice();
  }

  try {
    const { wasAccountCreatedOnDevice: deviceWasAccountCreatedOnDevice } = await import('./deviceFingerprint');
    return deviceWasAccountCreatedOnDevice();
  } catch (error) {
    if (__DEV__) {
      console.warn('[auth.web] failed to check account created status', error);
    }
    return false;
  }
}

const OAUTH_CALLBACK_PATH = '/auth-callback.html';
const OAUTH_POPUP_NAME = 'noctalia-google-oauth';
const OAUTH_POPUP_FEATURES = 'popup=yes,width=480,height=720';
const OAUTH_POPUP_TIMEOUT_MS = 120_000;
const OAUTH_POPUP_CLOSED_POLL_MS = 250;

function getWebRedirectTo(): string {
  const { webFallbackOrigin } = getAuthRedirectAddresses();
  try {
    const location = (
      globalThis as typeof globalThis & { location?: { origin?: string } }
    ).location;
    return location?.origin ?? webFallbackOrigin;
  } catch {
    return webFallbackOrigin;
  }
}

function getOAuthRedirectTo(): string {
  return `${getWebRedirectTo()}${OAUTH_CALLBACK_PATH}`;
}

function getBrowserWindow(): Window {
  const browserWindow = (globalThis as typeof globalThis & { window?: Window }).window;
  if (!browserWindow || typeof browserWindow.open !== 'function') {
    throw new Error('Google sign-in requires a browser window.');
  }
  return browserWindow;
}

function openEmptyOAuthPopup(browserWindow: Window): Window {
  const popup = browserWindow.open('about:blank', OAUTH_POPUP_NAME, OAUTH_POPUP_FEATURES);
  if (!popup) {
    throw new Error('Google sign-in popup was blocked.');
  }
  return popup;
}

function readOAuthParams(href: string): URLSearchParams {
  const url = new URL(href);
  const params = new URLSearchParams(url.searchParams);
  if (url.hash.startsWith('#')) {
    const hashParams = new URLSearchParams(url.hash.slice(1));
    hashParams.forEach((value, key) => {
      if (!params.has(key)) {
        params.set(key, value);
      }
    });
  }
  return params;
}

function toError(error: unknown, fallback: string): Error {
  return error instanceof Error ? error : new Error(fallback);
}

// auth-js's reserved callback parameter naming the PKCE flow of a redirect.
const PKCE_FLOW_ID_PARAMETER = 'sb_flow_id';

async function establishGoogleOAuthSession(
  params: URLSearchParams, flowId: string | null,
): Promise<Session> {
  const oauthError = params.get('error_description') ?? params.get('error');
  if (oauthError) {
    throw new Error(oauthError);
  }

  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');
  if (accessToken || refreshToken) {
    throw new Error('Google sign-in callback must use a code.');
  }

  // The popup returns the flow id of the sign-in it completed. A callback
  // that names another flow must not consume this sign-in's verifier.
  const callbackFlowId = params.get(PKCE_FLOW_ID_PARAMETER);
  if (callbackFlowId !== null && callbackFlowId !== flowId) {
    throw new Error('Google sign-in callback belongs to another sign-in.');
  }

  const code = params.get('code');
  if (code) {
    // Without the flow id auth-js reads the verifier of the latest flow started
    // in this browser, which another tab or an email sign-in may have replaced.
    const { data, error } = flowId
      ? await supabase.auth.exchangeCodeForSession(code, { flowId })
      : await supabase.auth.exchangeCodeForSession(code);
    if (error) throw error;
    if (!data.session) {
      throw new Error('Google sign-in did not return a session.');
    }
    return data.session;
  }

  throw new Error('Google sign-in callback was missing credentials.');
}

type OAuthPopupWaiter = {
  abort: (error?: unknown) => void;
  promise: Promise<Session | null>;
};

function completeGoogleOAuthPopup(popup: Window, flowId: string | null): OAuthPopupWaiter {
  const browserWindow = getBrowserWindow();
  let abort: (error?: unknown) => void = () => {};

  const promise = new Promise<Session | null>((resolve, reject) => {
    let settled = false;
    let sessionStarted = false;

    const cleanup = () => {
      browserWindow.removeEventListener('message', onMessage);
      clearInterval(closedPoll);
      clearTimeout(timeoutId);
      try {
        if (!popup.closed) {
          popup.close();
        }
      } catch {
        // The opener must still settle even if the popup cannot be closed.
      }
    };

    const settleReject = (error: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(toError(error, 'Google sign-in failed.'));
    };

    const settleResolve = (session: Session | null) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(session);
    };

    abort = (error?: unknown) => {
      settleReject(error ?? new Error('Google sign-in failed.'));
    };

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== browserWindow.location.origin) return;
      if (event.source !== popup) return;
      if (typeof event.data !== 'string' || !event.data) return;
      if (settled || sessionStarted) return;

      let callbackUrl: URL;
      try {
        callbackUrl = new URL(event.data);
      } catch {
        return;
      }
      if (
        callbackUrl.origin !== browserWindow.location.origin ||
        callbackUrl.pathname !== OAUTH_CALLBACK_PATH
      ) {
        return;
      }

      sessionStarted = true;

      void (async () => {
        try {
          const session = await establishGoogleOAuthSession(readOAuthParams(event.data), flowId);
          settleResolve(session);
        } catch (error) {
          settleReject(error);
        }
      })();
    };

    browserWindow.addEventListener('message', onMessage);

    const closedPoll = setInterval(() => {
      if (popup.closed && !sessionStarted) {
        settleReject(new Error('Google sign-in popup was closed.'));
      }
    }, OAUTH_POPUP_CLOSED_POLL_MS);

    const timeoutId = setTimeout(() => {
      settleReject(new Error('Google sign-in timed out.'));
    }, OAUTH_POPUP_TIMEOUT_MS);
  });

  return { abort, promise };
}

/**
 * Initialize Google Sign-In with web client ID
 * Web uses Supabase OAuth popup, so nothing to configure here
 */
export function initializeGoogleSignIn() {
  // No-op on web
}

/**
 * Web Google sign-in uses Supabase OAuth, not native client IDs.
 * Keep this export aligned with shared/auth/auth.ts so web Lucid account can import it.
 */
export function isGoogleSignInAvailable(): boolean {
  return true;
}

export function isAppleSignInAvailable(): boolean {
  return false;
}

export async function getAccessToken(): Promise<string | null> {
  if (isMockMode) {
    return mockAuth.getAccessToken();
  }

  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

export function onAuthChange(cb: (user: User | null, session: Session | null) => void) {
  const handleAuthChange = (user: User | null, session: Session | null) => {
    if (user) {
      void markAccountCreatedOnDevice();
    }
    cb(user, session);
  };

  if (isMockMode) {
    return mockAuth.onAuthChange(handleAuthChange);
  }

  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    handleAuthChange(session?.user ?? null, session ?? null);
  });
  return () => data.subscription.unsubscribe();
}

export async function getCurrentUser(): Promise<User | null> {
  if (isMockMode) {
    return mockAuth.getCurrentUser();
  }

  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.user ?? null;
  } catch {
    return null;
  }
}

export async function signInWithEmailPassword(email: string, password: string) {
  if (isMockMode) {
    return mockAuth.signInWithEmailPassword(email);
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  await ensureSessionPersistence(data.session ?? null);
  return data.user;
}

/** Native identity sign-in asks before leaving a silent account; the web has no such exchange. */
export const ACCOUNT_SWITCH_REQUIRED = 'ACCOUNT_SWITCH_REQUIRED';
export async function confirmAccountSwitch(): Promise<User> {
  throw new Error('SIGN_IN_CANCELLED');
}
export function cancelAccountSwitch(): void {}

/**
 * Makes the account a guest's confirmed purchase is attached to: no email, no name, nothing
 * asked. The web build sells nothing today; this mirrors the native module for the day it does.
 */
export async function createSilentAccount(): Promise<User> {
  if (isMockMode) {
    return mockAuth.signInAnonymously();
  }

  const { data, error } = await supabase.auth.signInAnonymously();
  if (error) throw error;
  if (!data.user) throw new Error('No user data received from Supabase');
  await ensureSessionPersistence(data.session ?? null);
  return data.user;
}

export async function signUpWithEmailPassword(email: string, password: string, userLang?: string) {
  if (isMockMode) {
    return mockAuth.signUpWithEmailPassword(email, userLang);
  }

  const signUpOptions = {
    emailRedirectTo: getAuthRedirectAddresses().webEmailConfirmation,
    data: userLang ? { lang: userLang } : undefined,
  };
  const request = {
    email,
    password,
    options: signUpOptions,
  };
  let { data, error } = await supabase.auth.signUp(request);
  // Keep PKCE confirmation links where e-mail confirmation is enabled. Local
  // autoconfirm explicitly rejects PKCE, so retry only that known rejection
  // through a sessionless client for this user-initiated sign-up.
  if (error && /pkce flow cannot be used when autoconfirm is enabled/i.test(error.message)) {
    const configuration = getSupabasePublicConfiguration();
    if (!configuration) throw error;
    const signUpClient = createClient(configuration.projectUrl, configuration.publicKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
        flowType: 'implicit',
      },
    });
    ({ data, error } = await signUpClient.auth.signUp(request));
  }
  if (error) throw error;
  await ensureSessionPersistence(data.session ?? null);
  return data.user;
}

export async function resendVerificationEmail(email: string, _purpose: 'signup' | 'add_email' = 'signup') {
  if (isMockMode) {
    await mockAuth.resendVerificationEmail(email);
    return;
  }

  const { error } = await supabase.auth.resend({
    type: 'signup',
    email,
    options: {
      emailRedirectTo: getAuthRedirectAddresses().webEmailConfirmation,
    },
  });
  if (error) throw error;
}

// The recovery link lands on the reset-password screen of the current web origin
// (localhost while developing, the app's registered origin when the page has none).
export function getPasswordResetRedirect(): string {
  return `${getWebRedirectTo()}${PASSWORD_RESET_ROUTE}`;
}

/**
 * Send a password-recovery email. Resolves even when no account matches the
 * address (Supabase does not disclose that), so callers must show a neutral
 * confirmation and never infer account existence from the result.
 */
export async function requestPasswordReset(email: string): Promise<void> {
  if (isMockMode) {
    await mockAuth.requestPasswordReset(email);
    return;
  }

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: getPasswordResetRedirect(),
  });
  if (error) throw error;
}

/**
 * Set a new password for the current (recovery or regular) session.
 */
export async function updatePassword(newPassword: string): Promise<User | null> {
  if (isMockMode) {
    return mockAuth.updatePassword(newPassword);
  }

  const { data, error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
  const { data: sessionData } = await supabase.auth.getSession();
  await ensureSessionPersistence(sessionData.session ?? null);
  return data.user ?? null;
}

export { getWebRecoveryLinkState, webAuthCallbackPromise };

function createIsolatedRecoveryClient(projectUrl: string, publicKey: string) {
  return createClient(projectUrl, publicKey, {
    auth: {
      storageKey: 'noctalia-recovery-isolated',
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      flowType: 'implicit',
    },
  });
}

/**
 * Complete a recovery token hash through GoTrue without replacing the app's
 * session. This also supports a link opened in a browser without the PKCE
 * verifier, once the hosted recovery email template emits a token hash.
 */
let verifiedRecovery: {
  tokenHash: string;
  client: ReturnType<typeof createIsolatedRecoveryClient>;
  user: User;
} | null = null;

export async function updatePasswordFromWebRecovery(email: string, newPassword: string): Promise<User | null> {
  if (hasPendingWebRecoveryPkce()) {
    return updatePasswordFromPendingWebRecoveryPkce(email, newPassword);
  }
  const pending = getPendingWebRecoveryTokenHash();
  const configuration = getSupabasePublicConfiguration();
  if (!pending || !configuration) {
    throw new Error('Password recovery link is unavailable.');
  }

  // Keep the verified session only in this client's memory. A mismatched email
  // can be retried without redeeming the single-use recovery hash again.
  if (!verifiedRecovery || verifiedRecovery.tokenHash !== pending) {
    const client = createIsolatedRecoveryClient(configuration.projectUrl, configuration.publicKey);
    const { data, error } = await client.auth.verifyOtp({ token_hash: pending, type: 'recovery' });
    if (error) throw error;
    if (!data.user?.email || !data.session || data.session.user.id !== data.user.id) {
      throw new Error('Password recovery link is invalid.');
    }
    verifiedRecovery = { tokenHash: pending, client, user: data.user };
  }

  const recovery = verifiedRecovery;
  if (!recovery) throw new Error('Password recovery link is invalid.');
  const { client, user } = recovery;
  if (user.email!.trim().toLowerCase() !== email.trim().toLowerCase()) {
    throw new Error('recovery_email_mismatch');
  }

  const { data: updatedData, error: updateError } = await client.auth.updateUser({ password: newPassword });
  if (updateError) throw updateError;
  if (updatedData.user?.id !== user.id) {
    throw new Error('Password recovery account changed.');
  }

  verifiedRecovery = null;
  clearPendingWebRecoveryTokenHash();
  return updatedData.user;
}

/**
 * Observe auth events relevant to password recovery. When the browser opens a
 * recovery link, PKCE and token-hash exchanges stay in isolated clients.
 * The reset page also permits an already authenticated account to update its
 * own password through the app session.
 */
export function onPasswordRecovery(
  cb: (event: AuthChangeEvent, session: Session | null) => void
): () => void {
  if (isMockMode) {
    return mockAuth.onAuthChange((user, session) => {
      cb(user ? 'SIGNED_IN' : 'SIGNED_OUT', session);
    });
  }

  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    cb(event, session ?? null);
  });
  return () => data.subscription.unsubscribe();
}

/**
 * Sign in with Google using a same-origin OAuth popup.
 * The empty popup is opened synchronously to avoid the Chrome blocker. The
 * opener exchanges the PKCE code from the callback without navigating the app tab.
 */
export async function signInWithGoogleWeb(): Promise<void> {
  if (isMockMode) {
    await mockAuth.signInWithGoogleWeb();
    return;
  }

  const browserWindow = getBrowserWindow();
  const popup = openEmptyOAuthPopup(browserWindow);
  let waiter: OAuthPopupWaiter | undefined;

  try {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        scopes: 'openid email profile',
        redirectTo: getOAuthRedirectTo(),
        skipBrowserRedirect: true,
        queryParams: { prompt: 'select_account' },
      },
    });
    if (error) throw error;
    if (!data?.url) {
      throw new Error('Google sign-in failed.');
    }
    waiter = completeGoogleOAuthPopup(popup, data.flowId ?? null);
    popup.location.href = data.url;
    await waiter.promise;
  } catch (error) {
    waiter?.abort(error);
    try {
      if (!popup.closed) {
        popup.close();
      }
    } catch {
      // Ignore a second close after the waiter already cleaned up.
    }
    if (waiter) {
      await waiter.promise.catch(() => undefined);
    }
    throw toError(error, 'Google sign-in failed.');
  }
}

/**
 * Native Google Sign-In should not be used on web
 */
export async function signInWithGoogle(): Promise<User> {
  if (isMockMode) {
    return mockAuth.signInWithGoogle();
  }

  throw new Error('Google Sign-In on web should use the web-specific implementation');
}

export async function signInWithApple(): Promise<User> {
  if (isMockMode) {
    return mockAuth.signInWithApple();
  }

  throw new Error('Sign in with Apple is only available on iOS.');
}

/**
 * Complete sign out from both Google (mock) and Supabase
 */
/** Clear mock dogfood persistence and sign out only for the explicit test reset. */
/**
 * Native-only in shared/auth/auth.ts. The web bundle resolves this file instead, so the
 * same names must exist here: a caller then gets an error it can show rather
 * than "is not a function".
 */
export async function requestAppleAuthorizationCode(): Promise<string | undefined> {
  throw new Error('Sign in with Apple is only available in the iOS app.');
}

export async function updatePasswordFromNativeRecovery(
  _tokenHash: string,
  _email: string,
  _newPassword: string
): Promise<User | null> {
  throw new Error('Password recovery link is unavailable.');
}

export async function resetMockTestState(): Promise<void> {
  if (!isMockMode) {
    throw new Error('Mock test state reset requires mock mode');
  }
  await mockAuth.resetTestState();
}

export async function signOut() {
  if (isMockMode) {
    await mockAuth.signOut();
    return;
  }

  try {
    const subscriptionService = await import('@/shared/subscription/store');
    const logOut =
      subscriptionService.logOutSubscriptionUser ??
      (subscriptionService as { default?: { logOutSubscriptionUser?: () => Promise<void> } }).default
        ?.logOutSubscriptionUser;
    if (logOut) {
      await logOut();
    }
  } catch (error) {
    log.warn('RevenueCat logout failed', error);
  }

  // A normal app logout is browser-local. Supabase defaults to `global`,
  // which would revoke refresh tokens in the user's other sessions.
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) throw error;
}

/**
 * Mock mode only: the host app says what its mock profiles do to its own data.
 * Dreamer registers its journal and quota resets; Lucid registers nothing.
 */
export function setMockProfileHost(loader: () => mockAuth.MockProfileDependencies): void {
  if (isMockMode) mockAuth.setMockProfileHost(loader);
}

export async function signInMock(profile: mockAuth.MockProfile): Promise<User> {
  if (!isMockMode) {
    throw new Error('Mock sign-in is only available while running in mock mode.');
  }
  return mockAuth.signInWithProfile(profile);
}

/**
 * ✅ CRITICAL SECURITY FIX: Tier can only be updated via RevenueCat webhook (admin-only)
 * This function is DISABLED in production to prevent users from modifying their own tier.
 *
 * In mock mode, it still works for testing purposes.
 * In production, tier is set ONLY via the RevenueCat webhook, which writes to app_metadata.
 */
export async function updateUserTier(tier: SubscriptionTier): Promise<User | null> {
  if (isMockMode) {
    return mockAuth.updateUserTier(tier);
  }

  // ✅ BLOCKED: Tier must be updated via RevenueCat webhook (writes to admin-only app_metadata)
  throw new Error(
    'updateUserTier() is disabled. User tier can only be modified via RevenueCat webhook after subscription purchase.'
  );
}
