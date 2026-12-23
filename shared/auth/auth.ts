import {
  createClient,
  type AuthChangeEvent,
  type AuthTokenResponse,
  type Session,
  type SignInWithIdTokenCredentials,
  type User,
} from '@supabase/supabase-js';
import { Platform } from 'react-native';

import { getSupabasePublicConfiguration, readStoredSession, supabase } from '@/shared/network/supabase';
import { createAccountUnreachableError, isAuthServerUnreachable } from '@/shared/network/supabaseFetch';
import * as mockAuth from './mockAuth';
import { getExpoPublicEnvValue, isMockModeEnabled } from '@/shared/platform/env';
import { createScopedLogger } from '@/shared/platform/logger';
import { NETWORK_REQUEST_POLICIES } from '@/shared/network/networkPolicy';
import { isSilentAccount } from '../subscription/silentAccount';
import type { SubscriptionTier } from '@/shared/subscription/types';
import { getAuthRedirectAddresses } from './authRedirectAddresses';

export type { MockProfile } from './mockAuth';

const isMockMode = isMockModeEnabled();
const log = createScopedLogger('[Auth]');
type GoogleSignInModule = typeof import('@react-native-google-signin/google-signin');
const ACCESS_TOKEN_WAIT_RETRIES = 2;
const ACCESS_TOKEN_WAIT_DELAY_MS = 150;
const GOOGLE_SIGN_IN_DEVELOPER_ERROR_CODE = 'DEVELOPER_ERROR';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function loadModule<T>(importer: () => Promise<T>): Promise<T> {
  return importer();
}

function shouldUseJestRequire(): boolean {
  return typeof process !== 'undefined' && typeof process.env?.JEST_WORKER_ID === 'string';
}

async function loadModuleWithJestRequire<T>(
  importer: () => Promise<T>,
  syncLoader: () => T
): Promise<T> {
  if (shouldUseJestRequire()) {
    return syncLoader();
  }
  return loadModule(importer);
}

let googleSignInModule: Promise<GoogleSignInModule> | null = null;
let googleSignInConfigurePromise: Promise<void> | null = null;
let googleSignInConfigured = false;

function getWebRedirectTo(): string {
  const { webFallbackOrigin } = getAuthRedirectAddresses();
  try {
    const location = (
      globalThis as typeof globalThis & { location?: { origin?: string } }
    ).location;
    if (!location?.origin) return webFallbackOrigin;
    return location.origin;
  } catch {
    return webFallbackOrigin;
  }
}

async function ensureSessionPersistence(session: Session | null, label: string): Promise<void> {
  if (!session?.access_token || !session?.refresh_token) return;
  try {
    await supabase.auth.setSession({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
    });
  } catch (error) {
    log.warn(`${label}: failed to persist session`, error);
  }
}

async function getGoogleSignInModule(): Promise<GoogleSignInModule> {
  if (Platform.OS === 'web') {
    throw new Error('Native Google Sign-In is not available on web platforms.');
  }

  if (!googleSignInModule) {
    googleSignInModule = loadModuleWithJestRequire(
      () => import('@react-native-google-signin/google-signin'),
      () => require('@react-native-google-signin/google-signin') as GoogleSignInModule
    );
  }

  return googleSignInModule;
}

function getGoogleWebClientId(): string | undefined {
  return getExpoPublicEnvValue('EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID');
}

function getGoogleIosClientId(): string | undefined {
  return getExpoPublicEnvValue('EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID');
}

/**
 * Whether the current binary has enough configuration to offer Google sign-in.
 * Web OAuth is configured in Supabase and does not use the native client IDs.
 */
export function isGoogleSignInAvailable(): boolean {
  if (Platform.OS === 'web') return true;
  if (!getGoogleWebClientId()) return false;
  return Platform.OS !== 'ios' || Boolean(getGoogleIosClientId());
}

export function isAppleSignInAvailable(): boolean {
  return Platform.OS === 'ios';
}

function getErrorCode(error: unknown): string | undefined {
  const code = (error as { code?: unknown })?.code;
  return typeof code === 'string' ? code : undefined;
}

function getErrorMessage(error: unknown): string | undefined {
  const message = (error as { message?: unknown })?.message;
  return typeof message === 'string' ? message : undefined;
}

function createGoogleSignInError(message: string, code?: string): Error {
  const nextError = new Error(message);
  if (code) {
    Object.assign(nextError, { code });
  }
  return nextError;
}

async function ensureGoogleSignInConfigured(): Promise<void> {
  if (isMockMode || Platform.OS === 'web') {
    return;
  }

  if (googleSignInConfigured) {
    return;
  }

  if (googleSignInConfigurePromise) {
    return googleSignInConfigurePromise;
  }

  const webClientId = getGoogleWebClientId();
  if (!webClientId) {
    throw new Error('EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID not configured. Google Sign-In cannot be initialized.');
  }

  const iosClientId = Platform.OS === 'ios' ? getGoogleIosClientId() : undefined;
  if (Platform.OS === 'ios' && !iosClientId) {
    throw new Error('EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID not configured. Google Sign-In cannot be initialized.');
  }

  googleSignInConfigurePromise = getGoogleSignInModule()
    .then(({ GoogleSignin }) =>
      GoogleSignin.configure({
        webClientId,
        ...(iosClientId ? { iosClientId } : {}),
        scopes: ['openid', 'email', 'profile'],
        offlineAccess: false,
      })
    )
    .then(() => {
      googleSignInConfigured = true;
    })
    .catch((error) => {
      googleSignInConfigurePromise = null;
      throw error;
    });

  return googleSignInConfigurePromise;
}

/**
 * Initialize Google Sign-In with web client ID
 * Should be called once at app startup
 */
export function initializeGoogleSignIn() {
  if (isMockMode || Platform.OS === 'web') {
    // No-op in mock mode or web (handled elsewhere)
    return;
  }

  // Lazy load module to avoid importing native-only code on web bundles
  ensureGoogleSignInConfigured().catch((error) => {
    log.warn('Failed to initialize Google Sign-In', error);
  });
}

/**
 * The token of the signed-in account, or null for a guest. Rejects like a lost connection
 * when an account is signed in but its token cannot be renewed yet: a caller that took null
 * for an answer would send the request as a guest.
 */
export async function getAccessToken(): Promise<string | null> {
  if (isMockMode) {
    return mockAuth.getAccessToken();
  }

  let unreachable = false;
  try {
    const { data, error } = await supabase.auth.getSession();
    if (data.session) return data.session.access_token;
    unreachable = isAuthServerUnreachable(error);
  } catch {
    return null;
  }
  if (unreachable) throw createAccountUnreachableError();
  return null;
}

async function waitForAccessToken(): Promise<string | null> {
  for (let attempt = 0; attempt <= ACCESS_TOKEN_WAIT_RETRIES; attempt += 1) {
    const token = await getAccessToken().catch(() => null);
    if (token) {
      return token;
    }
    if (attempt < ACCESS_TOKEN_WAIT_RETRIES) {
      await sleep(ACCESS_TOKEN_WAIT_DELAY_MS);
    }
  }
  return null;
}

/**
 * Mark that an account has been created on this device.
 * This blocks guest mode for returning users who logged out.
 */
async function markAccountCreated(): Promise<void> {
  if (isMockMode) {
    // In mock mode, use the mock implementation
    return mockAuth.markAccountCreatedOnDevice();
  }

  try {
    const { markAccountCreatedOnDevice } = await loadModuleWithJestRequire(
      () => import('./deviceFingerprint'),
      () => require('./deviceFingerprint') as typeof import('./deviceFingerprint')
    );
    await markAccountCreatedOnDevice();
    log.debug('Successfully marked account as created on device');
  } catch (error) {
    log.warn('Failed to mark account as created on device', error);
  }
}

/**
 * Check if an account was ever created on this device.
 * Used to block guest mode for returning users who logged out.
 */
export async function wasAccountCreatedOnDevice(): Promise<boolean> {
  if (isMockMode) {
    return mockAuth.wasAccountCreatedOnDevice();
  }

  try {
    const deviceFingerprint = await loadModuleWithJestRequire(
      () => import('./deviceFingerprint'),
      () => require('./deviceFingerprint') as typeof import('./deviceFingerprint')
    );
    return deviceFingerprint.wasAccountCreatedOnDevice();
  } catch (error) {
    log.warn('Failed to check if account was created on device', error);
    return false;
  }
}

/**
 * Mark the device fingerprint as upgraded after successful signup
 * This prevents the device from getting fresh guest quotas after creating an account
 */
const captureGuestUpgradeProof = async (): Promise<Record<string, string>> => {
  try {
    const { getGuestHeaders } = await loadModuleWithJestRequire(
      () => import('./guestSession'),
      () => require('./guestSession') as typeof import('./guestSession')
    );
    return await getGuestHeaders();
  } catch {
    return {};
  }
};

async function markFingerprintUpgraded(
  guestHeaders: Record<string, string> = {}
): Promise<void> {
  if (isMockMode) {
    // No-op in mock mode
    return;
  }

  try {
    const { getDeviceFingerprint } = await loadModuleWithJestRequire(
      () => import('./deviceFingerprint'),
      () => require('./deviceFingerprint') as typeof import('./deviceFingerprint')
    );
    const { getApiBaseUrl } = await loadModuleWithJestRequire(
      () => import('@/shared/network/config'),
      () => require('@/shared/network/config') as typeof import('@/shared/network/config')
    );
    const { fetchJSON } = await loadModuleWithJestRequire(
      () => import('@/shared/network/http'),
      () => require('@/shared/network/http') as typeof import('@/shared/network/http')
    );
    const fingerprint = await getDeviceFingerprint();
    const token = await waitForAccessToken();

    if (!token) {
      log.warn('No access token available to mark fingerprint');
      return;
    }

    if (!guestHeaders['x-guest-token']) {
      log.debug('No signed guest proof available to mark fingerprint');
      return;
    }

    await fetchJSON(`${getApiBaseUrl()}/auth/mark-upgrade`, {
      method: 'POST',
      headers: {
        ...guestHeaders,
        'Authorization': `Bearer ${token}`,
      },
      body: { fingerprint },
      ...NETWORK_REQUEST_POLICIES.authMarkUpgrade,
      idempotent: true, // Same fingerprint is marked upgraded only once.
    });

    log.debug('Successfully marked fingerprint as upgraded');
  } catch {
    // Fail silently: the quota will still be enforced server-side
    log.warn('Failed to mark fingerprint as upgraded');
  }
}

async function isCurrentAccountSilent(): Promise<boolean> {
  try {
    const { data } = await supabase.auth.getSession();
    // Without its token the account is still the current one: a new one would strand its journal.
    return isSilentAccount((data?.session ?? await readStoredSession())?.user);
  } catch {
    return false;
  }
}

/** Thrown when a silent account would have to be left for another account: the UI asks first. */
export const ACCOUNT_SWITCH_REQUIRED = 'ACCOUNT_SWITCH_REQUIRED';
const ACCOUNT_SWITCH_TTL_MS = 5 * 60 * 1000;
let pendingAccountSwitch: { credentials: SignInWithIdTokenCredentials; until: number } | null = null;

/**
 * Exchanges a provider identity token. On a silent account the identity is attached to it,
 * so the journal and the subscription stay where they are. If that identity (or its email)
 * already has a Noctalia account, nothing is done yet: leaving the silent account strands
 * its journal, so the caller asks the person and then calls `confirmAccountSwitch`.
 */
async function exchangeIdentityToken(credentials: SignInWithIdTokenCredentials): Promise<AuthTokenResponse> {
  if (await isCurrentAccountSilent()) {
    const linked = await supabase.auth.linkIdentity(credentials);
    const code = linked.error?.code;
    if (code === 'identity_already_exists' || code === 'email_exists') {
      pendingAccountSwitch = { credentials, until: Date.now() + ACCOUNT_SWITCH_TTL_MS };
      throw Object.assign(new Error(ACCOUNT_SWITCH_REQUIRED), { code: ACCOUNT_SWITCH_REQUIRED });
    }
    return linked;
  }
  return supabase.auth.signInWithIdToken(credentials);
}

/** The person agreed to leave the silent account for the account that identity already has. */
export async function confirmAccountSwitch(): Promise<User> {
  const pending = pendingAccountSwitch;
  pendingAccountSwitch = null;
  if (!pending || Date.now() >= pending.until) throw new Error('SIGN_IN_CANCELLED');
  const { data, error } = await supabase.auth.signInWithIdToken(pending.credentials);
  if (error) throw error;
  if (!data.user) throw new Error('No user data received from Supabase');
  await ensureSessionPersistence(data.session ?? null, 'confirmAccountSwitch');
  return data.user;
}

export function cancelAccountSwitch(): void {
  pendingAccountSwitch = null;
}

/**
 * Makes the account a guest's confirmed purchase is attached to: no email, no name, nothing
 * asked. Call it only after the store confirmed a purchase or a restore.
 */
export async function createSilentAccount(): Promise<User> {
  if (isMockMode) {
    return mockAuth.signInAnonymously();
  }

  const { data, error } = await supabase.auth.signInAnonymously();
  if (error) throw error;
  if (!data.user) throw new Error('No user data received from Supabase');
  await ensureSessionPersistence(data.session ?? null, 'createSilentAccount');
  // The device is not marked as upgraded: this account has nothing to sign in with, and a
  // device marked that way is refused as a guest ("sign in to continue") if it is ever deleted.
  return data.user;
}

export function onAuthChange(cb: (user: User | null, session: Session | null) => void) {
  const handleAuthChange = (user: User | null, session: Session | null) => {
    if (user) {
      void markAccountCreated().catch(() => {
        // Fail silently if marking fails
      });
    }
    cb(user, session);
  };

  if (isMockMode) {
    return mockAuth.onAuthChange(handleAuthChange);
  }

  let latest = 0;
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    const current = ++latest;
    if (session || event !== 'INITIAL_SESSION') {
      handleAuthChange(session?.user ?? null, session ?? null);
      return;
    }
    // The first event has no session either when the token could not be renewed. Only an
    // account that is no longer on the device is signed out.
    void readStoredSession().then(stored => {
      if (!stored && current === latest) handleAuthChange(null, null);
    });
  });
  return () => {
    latest += 1;
    data.subscription.unsubscribe();
  };
}

export async function getCurrentUser(): Promise<User | null> {
  if (isMockMode) {
    return mockAuth.getCurrentUser();
  }

  try {
    // getSession() is usually cached locally and might not reflect server-side updates
    // to app_metadata (e.g. tier updates from RevenueCat webhook). Prefer getUser().
    const { data, error } = await supabase.auth.getUser();
    if (!error) {
      return data.user ?? null;
    }

    const session = await supabase.auth.getSession();
    return session.data.session?.user ?? null;
  } catch {
    return null;
  }
}

export async function signInWithEmailPassword(email: string, password: string) {
  if (isMockMode) {
    return mockAuth.signInWithEmailPassword(email);
  }

  const guestUpgradeProof = await captureGuestUpgradeProof();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  await ensureSessionPersistence(data.session ?? null, 'signInWithEmailPassword');
  await markFingerprintUpgraded(guestUpgradeProof).catch(() => {
    // Fail silently if marking fails
  });

  return data.user;
}

// Use an https redirect so the same confirmation link works on desktop (web) and on mobile
// (via Universal Links / Android App Links), avoiding OS prompts like "xdg-open" on Linux.
// The app registers the address (getAuthRedirectAddresses throws if none was registered).
export function getNativeEmailRedirect(): string {
  return getAuthRedirectAddresses().nativeEmailConfirmation;
}

// Both web and native builds have a reset-password route. Its token hash is
// redeemed by an isolated client, leaving any existing account untouched.
export function getPasswordResetRedirect(): string {
  const { nativePasswordReset } = getAuthRedirectAddresses();
  return nativePasswordReset(Platform.OS === 'web' ? getWebRedirectTo() : null);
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
  await ensureSessionPersistence(sessionData.session ?? null, 'updatePassword');
  return data.user ?? null;
}

/** Native recovery continues through its regular authenticated session. */
export { webAuthCallbackPromise } from '@/shared/network/supabase';

export function getWebRecoveryLinkState(): 'none' | 'checking' | 'pending' | 'invalid' {
  return 'none';
}

export async function updatePasswordFromWebRecovery(_email: string, _newPassword: string): Promise<User | null> {
  throw new Error('Web password recovery is unavailable on this platform.');
}

let nativeRecovery: {
  tokenHash: string;
  auth: typeof supabase.auth;
  user: User;
} | null = null;

/** Redeem only a GoTrue recovery proof without replacing the app's current session. */
export async function updatePasswordFromNativeRecovery(
  tokenHash: string,
  email: string,
  newPassword: string
): Promise<User | null> {
  const configuration = getSupabasePublicConfiguration();
  if (Platform.OS === 'web' || !tokenHash || !configuration) {
    throw new Error('Password recovery link is unavailable.');
  }

  if (!nativeRecovery || nativeRecovery.tokenHash !== tokenHash) {
    const client = createClient(configuration.projectUrl, configuration.publicKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        flowType: 'implicit',
      },
    });
    const { data, error } = await client.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' });
    if (error) throw error;
    if (!data.user?.email || !data.session || data.session.user.id !== data.user.id) {
      throw new Error('Password recovery link is invalid.');
    }
    nativeRecovery = { tokenHash, auth: client.auth, user: data.user };
  }

  const recovery = nativeRecovery;
  if (!recovery) throw new Error('Password recovery link is invalid.');
  const { auth, user } = recovery;
  if (user.email!.trim().toLowerCase() !== email.trim().toLowerCase()) {
    throw new Error('recovery_email_mismatch');
  }
  const { data, error } = await auth.updateUser({ password: newPassword });
  if (error) throw error;
  if (data.user?.id !== user.id) throw new Error('Password recovery account changed.');
  nativeRecovery = null;
  return data.user;
}

/**
 * Observe auth events relevant to password recovery. supabase-js emits
 * `PASSWORD_RECOVERY` when the app is opened from a recovery link; a session
 * restored later still arrives as `INITIAL_SESSION`/`SIGNED_IN`, so callers
 * can treat any event carrying a session as "allowed to set a new password".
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

export async function signUpWithEmailPassword(email: string, password: string, userLang?: string) {
  if (isMockMode) {
    return mockAuth.signUpWithEmailPassword(email, userLang);
  }

  if (await isCurrentAccountSilent()) {
    // The silent account takes the email and password: same journal, same subscription.
    // The address is confirmed from the email Supabase sends, as for any new account.
    const { data: updated, error: updateError } = await supabase.auth.updateUser(
      { email, password, ...(userLang ? { data: { lang: userLang } } : {}) },
      { emailRedirectTo: getNativeEmailRedirect() }
    );
    if (updateError) throw updateError;
    return updated.user;
  }

  const guestUpgradeProof = await captureGuestUpgradeProof();
  const signUpOptions = {
    emailRedirectTo: getNativeEmailRedirect(),
    data: userLang ? { lang: userLang } : undefined,
  };
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: signUpOptions,
  });
  if (error) throw error;
  await ensureSessionPersistence(data.session ?? null, 'signUpWithEmailPassword');
  if (data.user) {
    await markAccountCreated();
  }

  // Mark fingerprint as upgraded to prevent quota bypass
  await markFingerprintUpgraded(guestUpgradeProof).catch(() => {
    // Fail silently if marking fails
  });

  return data.user;
}

export async function resendVerificationEmail(email: string, purpose: 'signup' | 'add_email' = 'signup') {
  if (isMockMode) {
    await mockAuth.resendVerificationEmail(email);
    return;
  }

  if (purpose === 'add_email' && await isCurrentAccountSilent()) {
    // The address is not the account's yet, so the server's "resend" finds no one to write
    // to. Asking for the change again is what sends the confirmation email again.
    const { error: updateError } = await supabase.auth.updateUser({ email }, { emailRedirectTo: getNativeEmailRedirect() });
    if (updateError) throw updateError;
    return;
  }

  const { error } = await supabase.auth.resend({
    type: 'signup',
    email,
    options: {
      emailRedirectTo: getNativeEmailRedirect(),
    },
  });
  if (error) throw error;
}

/**
 * Sign in with Google using native Google Sign-In
 * Returns the authenticated user from Supabase
 */
export async function signInWithGoogle(): Promise<User> {
  if (isMockMode) {
    return mockAuth.signInWithGoogle();
  }

  if (Platform.OS === 'web') {
    throw new Error('Google Sign-In on web should use the web-specific implementation');
  }

  const guestUpgradeProof = await captureGuestUpgradeProof();

  const { GoogleSignin, statusCodes } = await getGoogleSignInModule();

  try {
    log.debug('Starting Google Sign-In process');

    // Ensure Google Sign-In is configured even if init hasn't completed yet
    await ensureGoogleSignInConfigured();

    // Check for Play Services availability (Android)
    log.debug('Checking Google Play Services availability');
    await GoogleSignin.hasPlayServices();
    log.debug('Play Services available');

    // Sign in with Google; library throws on cancellation
    log.debug('Showing Google Sign-In dialog');
    const signInResponse = await GoogleSignin.signIn();
    log.debug('Google Sign-In dialog closed');

    if ((signInResponse as any)?.type === 'cancelled') {
      log.debug('User cancelled Google Sign-In');
      throw new Error('SIGN_IN_CANCELLED');
    }

    // Support both current library shape (idToken top-level) and legacy nested shape
    log.debug('Extracting ID token from response');
    const idToken = (signInResponse as any).idToken ?? (signInResponse as any)?.data?.idToken;
    if (!idToken) {
      log.warn('No ID token found in response');
      log.debug('Google Sign-In response keys', Object.keys((signInResponse as object) ?? {}));
      throw new Error('No ID token received from Google');
    }
    log.debug('ID token extracted successfully');

    // Sign in to Supabase with the Google ID token
    log.debug('Exchanging ID token with Supabase');
    const { data, error } = await exchangeIdentityToken({
      provider: 'google',
      token: idToken,
    });

    if (error) {
      log.warn('Supabase signInWithIdToken failed', {
        code: error.code,
        status: error.status,
        message: error.message,
      });
      throw error;
    }

    if (!data.user) {
      log.warn('No user data received from Supabase');
      throw new Error('No user data received from Supabase');
    }

    await ensureSessionPersistence(data.session ?? null, 'signInWithGoogle');

    log.debug('Successfully signed in with Google', {
      hasEmail: Boolean(data.user.email),
      hasId: Boolean(data.user.id),
      emailDomain: data.user.email?.split('@')[1] ?? 'unknown',
    });

    // Mark fingerprint as upgraded to prevent quota bypass
    await markFingerprintUpgraded(guestUpgradeProof).catch(() => {
      // Fail silently if marking fails
    });

    return data.user;
  } catch (error: unknown) {
    log.warn('Google Sign-In failed', error);

    // Re-throw with more context for specific error codes
    const errorCode = getErrorCode(error);
    const errorMessage = getErrorMessage(error);

    log.debug('Error details', { errorCode, errorMessage });

    if (errorCode === statusCodes.SIGN_IN_CANCELLED) {
      log.debug('User cancelled');
      throw new Error('SIGN_IN_CANCELLED');
    } else if (errorCode === statusCodes.IN_PROGRESS) {
      log.debug('Sign-in already in progress');
      throw new Error('Sign-in already in progress');
    } else if (errorCode === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
      log.debug('Play Services not available');
      throw new Error('Google Play Services not available or outdated');
    } else if (errorCode === GOOGLE_SIGN_IN_DEVELOPER_ERROR_CODE) {
      log.warn('Google Sign-In configuration error', { errorCode, errorMessage });
      throw createGoogleSignInError('Google Sign-In is unavailable', errorCode);
    }
    throw error;
  }
}

/**
 * Sign in with Apple using the native iOS credential.
 * Returns the authenticated user from Supabase.
 */
export async function signInWithApple(): Promise<User> {
  if (isMockMode) {
    return mockAuth.signInWithApple();
  }

  if (Platform.OS !== 'ios') {
    throw new Error('Sign in with Apple is only available on iOS.');
  }

  const guestUpgradeProof = await captureGuestUpgradeProof();
  const { requestAppleIdentityCredential } = await loadModuleWithJestRequire(
    () => import('./appleAuth'),
    () => require('./appleAuth') as typeof import('./appleAuth')
  );

  try {
    log.debug('Starting Apple Sign-In process');
    const credential = await requestAppleIdentityCredential();
    log.debug('Exchanging Apple identity token with Supabase');
    const { data, error } = await exchangeIdentityToken({
      provider: 'apple',
      token: credential.identityToken,
      nonce: credential.nonce,
    });

    if (error) {
      log.warn('Supabase signInWithIdToken (apple) failed', {
        code: error.code,
        status: error.status,
        message: error.message,
      });
      throw error;
    }

    if (!data.user) {
      log.warn('No user data received from Supabase');
      throw new Error('No user data received from Supabase');
    }

    await ensureSessionPersistence(data.session ?? null, 'signInWithApple');

    await markFingerprintUpgraded(guestUpgradeProof).catch(() => {
      // Fail silently if marking fails
    });

    if (credential.authorizationCode) {
      await storeAppleAuthorizationCode(credential.authorizationCode).catch((storeError) => {
        log.warn('Failed to store Apple authorization for later revocation', storeError);
      });
    }

    return data.user;
  } catch (error: unknown) {
    log.warn('Apple Sign-In failed', error);
    const errorCode = getErrorCode(error);
    if (errorCode === 'ERR_REQUEST_CANCELED' || getErrorMessage(error) === 'SIGN_IN_CANCELLED') {
      throw new Error('SIGN_IN_CANCELLED');
    }
    throw error;
  }
}

/**
 * Asks Apple once more for the signed-in Apple account (iOS only). Account deletion
 * sends this code when the server kept no token to revoke.
 */
export async function requestAppleAuthorizationCode(): Promise<string | undefined> {
  const { requestAppleIdentityCredential } = await loadModuleWithJestRequire(
    () => import('./appleAuth'),
    () => require('./appleAuth') as typeof import('./appleAuth')
  );
  return (await requestAppleIdentityCredential()).authorizationCode;
}

async function storeAppleAuthorizationCode(authorizationCode: string): Promise<void> {
  const { getApiBaseUrl } = await loadModuleWithJestRequire(
    () => import('@/shared/network/config'),
    () => require('@/shared/network/config') as typeof import('@/shared/network/config')
  );
  const { fetchJSON } = await loadModuleWithJestRequire(
    () => import('@/shared/network/http'),
    () => require('@/shared/network/http') as typeof import('@/shared/network/http')
  );
  const token = await waitForAccessToken();
  if (!token) {
    log.warn('No access token available to store Apple authorization');
    return;
  }
  await fetchJSON(`${getApiBaseUrl()}/auth/apple-token`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: { authorizationCode },
    ...NETWORK_REQUEST_POLICIES.authMarkUpgrade,
    retries: 0, // Apple authorizationCode is single-use; an ambiguous exchange cannot be replayed.
  });
}

/**
 * Web-only Google Sign-In using Supabase OAuth popup
 */
export async function signInWithGoogleWeb(): Promise<void> {
  if (isMockMode) {
    await mockAuth.signInWithGoogleWeb();
    return;
  }

  if (Platform.OS !== 'web') return;
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      scopes: 'openid email profile',
      redirectTo: getWebRedirectTo(),
    },
  });
  if (error) throw error;
}

/** Clear mock dogfood persistence and sign out only for the explicit test reset. */
export async function resetMockTestState(): Promise<void> {
  if (!isMockMode) {
    throw new Error('Mock test state reset requires mock mode');
  }
  await mockAuth.resetTestState();
}

/**
 * Complete sign out from both Google and Supabase
 */
export async function signOut() {
  if (isMockMode) {
    await mockAuth.signOut();
    return;
  }

  try {
    try {
      const subscriptionService = await loadModuleWithJestRequire(
        () => import('@/shared/subscription/store'),
        () => require('@/shared/subscription/store') as typeof import('@/shared/subscription/store')
      );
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

    // Sign out from Google if signed in
    if (Platform.OS !== 'web') {
      try {
        const { GoogleSignin } = await getGoogleSignInModule();
        await GoogleSignin.signOut();
      } catch (error) {
        // Supabase owns the app session. A Google/Play Services failure must not
        // prevent the local session from being invalidated.
        log.warn('Google logout failed', error);
      }
    }

    // A normal app logout is device-local. Supabase defaults to `global`,
    // which would revoke refresh tokens on the user's other devices.
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    // Without the network the account still leaves this device, and only the server is not told.
    if (error && (!isAuthServerUnreachable(error) || await readStoredSession())) throw error;
  } catch (error) {
    log.error('Error during sign out', error);
    throw error;
  }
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
