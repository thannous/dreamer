import * as AppIntegrity from '@expo/app-integrity';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { fetchJSON } from '@/shared/network/http';
import { getApiBaseUrl } from '@/shared/network/config';
import { getDeviceFingerprint, getExistingDeviceFingerprint } from '@/shared/auth/deviceFingerprint';
import { getAccessToken } from '@/shared/auth/auth';
import { GuestSessionError, GuestSessionErrorCode } from '@/shared/network/errors';
import { getExpoPublicEnvValue } from '@/shared/platform/env';
import { getTurnstileToken, isWebGuestSessionAvailable } from '@/shared/auth/turnstileWeb';
import { logger } from '@/shared/platform/logger';
import { NETWORK_REQUEST_POLICIES } from '@/shared/network/networkPolicy';

type GuestSessionResponse = {
  token: string;
  expiresAt: string;
};

type GuestSessionRecord = {
  token: string;
  expiresAt: number;
  fingerprint: string;
};

export type GuestBootstrapStatus = 'ready' | 'degraded' | 'disabled';

export type GuestBootstrapState = {
  status: GuestBootstrapStatus;
  reasonCode?: GuestSessionErrorCode;
  updatedAt: number;
};

// iOS v3 tokens bind the signed App ID as well as the attested key. Never load
// a cached v1/v2 token that the server no longer accepts for Dreamer routes.
const SESSION_STORAGE_BASE = Platform.OS === 'ios' ? 'guest-session-v3' : 'guest-session-v1';
const APP_ATTEST_KEY_STORAGE_BASE = 'guest-app-attest-key-v1';
const APP_ATTEST_RETRY_STORAGE_BASE = 'guest-app-attest-retry-v1';
const APP_ATTEST_PAUSE_STORAGE_BASE = 'guest-app-attest-pause-v1';

/**
 * A local development backend (plain HTTP, tools/dev-local) keeps its own
 * guest session, App Attest key and refusal pause. Switching between it and
 * production then carries neither server's key nor refusal to the other.
 * Production names are unchanged, so installed apps keep their stored session.
 */
export const backendStorageKey = (base: string, apiBaseUrl = getApiBaseUrl()): string => {
  if (!apiBaseUrl.startsWith('http://')) return base;
  let hash = 5381;
  for (const char of apiBaseUrl) hash = ((hash * 33) ^ char.charCodeAt(0)) >>> 0;
  return `${base}.local-${hash.toString(36)}`;
};
/**
 * The iOS Simulator has no App Attest. A development build on the local
 * backend (tools/dev-local, plain HTTP) asks that server for a Simulator guest
 * session instead. Only the never-deployed local server grants it: the hosted
 * API refuses an iOS session without an App Attest proof.
 */
const usesLocalSimulatorGuest = (): boolean =>
  Platform.OS === 'ios' && !AppIntegrity.isSupported &&
  typeof __DEV__ !== 'undefined' && __DEV__ &&
  getApiBaseUrl().startsWith('http://');
const APP_ATTEST_PAUSE_MIN_MS = 60 * 60_000;
const APP_ATTEST_PAUSE_MAX_MS = 24 * 60 * 60_000;
// The server accepts its signed challenge for three minutes. Leave time for
// the attestation and the final request to reach it before that deadline.
const APP_ATTEST_RETRY_MAX_AGE_MS = 2 * 60_000;
const APP_ATTEST_CHALLENGE_SAFETY_MS = 15_000;
const EXPIRY_SAFETY_MS = 30_000;

const createInitialGuestBootstrapState = (): GuestBootstrapState => {
  if (Platform.OS === 'web' && !isWebGuestSessionAvailable()) {
    return {
      status: 'degraded',
      reasonCode: GuestSessionErrorCode.PLATFORM_UNSUPPORTED,
      updatedAt: Date.now(),
    };
  }

  return {
    status: 'ready',
    updatedAt: Date.now(),
  };
};

let cached: GuestSessionRecord | null = null;
let preparePromise: Promise<boolean> | null = null;
let appAttestKeyPromise: Promise<string> | null = null;
let pendingAppAttestRetry: PendingAppAttestRetry | null = null;
let appAttestRetryLoaded = false;
let sessionPromise: Promise<GuestSessionRecord | null> | null = null;
let sessionEpoch = 0;
let guestBootstrapState: GuestBootstrapState = createInitialGuestBootstrapState();
const guestBootstrapListeners = new Set<() => void>();

const updateGuestBootstrapState = (
  status: GuestBootstrapStatus,
  reasonCode?: GuestSessionErrorCode
) => {
  const nextReason = status === 'ready' ? undefined : reasonCode;
  const previous = guestBootstrapState;
  if (previous.status === status && previous.reasonCode === nextReason) {
    return;
  }
  guestBootstrapState = {
    status,
    reasonCode: nextReason,
    updatedAt: Date.now(),
  };
  guestBootstrapListeners.forEach((listener) => {
    try {
      listener();
    } catch (error) {
      logger.warn('[guestSession] Failed to notify bootstrap listener', error);
    }
  });
};

export function getGuestBootstrapState(): GuestBootstrapState {
  return guestBootstrapState;
}

export function subscribeGuestBootstrapState(listener: () => void): () => void {
  guestBootstrapListeners.add(listener);
  return () => {
    guestBootstrapListeners.delete(listener);
  };
}

const decodeStored = (raw: string | null): GuestSessionRecord | null => {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as GuestSessionResponse & { fingerprint?: string };
    if (!parsed.token || !parsed.expiresAt || !parsed.fingerprint) return null;
    const expiresAt = Date.parse(parsed.expiresAt);
    if (!Number.isFinite(expiresAt)) return null;
    return { token: parsed.token, expiresAt, fingerprint: parsed.fingerprint };
  } catch {
    return null;
  }
};

const isSessionValid = (session: GuestSessionRecord | null): session is GuestSessionRecord => {
  if (!session) return false;
  return session.expiresAt - EXPIRY_SAFETY_MS > Date.now();
};

const isProviderInvalidError = (error: unknown): boolean => {
  const message = error instanceof Error ? error.message : String(error);
  return (
    message.includes('ERR_APP_INTEGRITY_PROVIDER_INVALID') ||
    message.includes('prepareIntegrityTokenProviderAsync')
  );
};

export async function initGuestSession(): Promise<boolean> {
  if (Platform.OS === 'ios') {
    if (!AppIntegrity.isSupported && !usesLocalSimulatorGuest()) {
      updateGuestBootstrapState('degraded', GuestSessionErrorCode.UNAVAILABLE);
      return false;
    }
    updateGuestBootstrapState('ready');
    return true;
  }
  if (Platform.OS !== 'android') {
    if (Platform.OS === 'web' && !isWebGuestSessionAvailable()) {
      updateGuestBootstrapState('degraded', GuestSessionErrorCode.PLATFORM_UNSUPPORTED);
    } else {
      updateGuestBootstrapState('ready');
    }
    return false;
  }
  if (preparePromise) return preparePromise;

  preparePromise = (async () => {
    const cloudProjectNumber = getExpoPublicEnvValue('EXPO_PUBLIC_PLAY_INTEGRITY_CLOUD_PROJECT_NUMBER');
    if (!cloudProjectNumber) {
      logger.warn('[guestSession] Missing EXPO_PUBLIC_PLAY_INTEGRITY_CLOUD_PROJECT_NUMBER');
      updateGuestBootstrapState('degraded', GuestSessionErrorCode.UNAVAILABLE);
      return false;
    }
    try {
      await AppIntegrity.prepareIntegrityTokenProviderAsync(cloudProjectNumber);
      logger.debug('[guestSession] Play Integrity provider ready');
      return true;
    } catch (error) {
      logger.warn('[guestSession] Failed to prepare Play Integrity provider', error);
      updateGuestBootstrapState('degraded', GuestSessionErrorCode.UNAVAILABLE);
      return false;
    }
  })();

  const prepared = await preparePromise;
  if (!prepared) {
    preparePromise = null;
  }
  return prepared;
}

// The seed travels with the hash so the server can recompute it and tie the
// Play Integrity token to this fingerprint.
const createRequestHash = async (
  fingerprint: string
): Promise<{ requestHash: string; requestHashSeed: string }> => {
  const requestHashSeed = `${Date.now()}:${Crypto.randomUUID()}`;
  const requestHash = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `${fingerprint}:${requestHashSeed}`
  );
  return { requestHash, requestHashSeed };
};

const getAppAttestKeyId = async (): Promise<string> => {
  if (appAttestKeyPromise) return appAttestKeyPromise;
  const inFlight = (async () => {
    const stored = await SecureStore.getItemAsync(backendStorageKey(APP_ATTEST_KEY_STORAGE_BASE)).catch(() => null);
    if (stored) return stored;
    const keyId = await AppIntegrity.generateKeyAsync();
    // Apple's private key stays in the Secure Enclave. Without this identifier
    // the app cannot use it again after a restart.
    await SecureStore.setItemAsync(backendStorageKey(APP_ATTEST_KEY_STORAGE_BASE), keyId);
    return keyId;
  })();
  appAttestKeyPromise = inFlight;
  try { return await inFlight; } finally { appAttestKeyPromise = null; }
};

type AppAttestChallengeResponse = {
  challengeId: string;
  challenge: string;
  kind: 'attestation' | 'assertion';
  expiresAt: string;
};

type PendingAppAttestRetry = {
  fingerprint: string;
  keyId: string;
  challenge: AppAttestChallengeResponse;
  expiresAt: number;
  attestationObject?: string;
};

const clearAppAttestRetry = async (): Promise<void> => {
  pendingAppAttestRetry = null;
  await SecureStore.deleteItemAsync(backendStorageKey(APP_ATTEST_RETRY_STORAGE_BASE)).catch(() => {});
};

const readAppAttestRetry = async (): Promise<PendingAppAttestRetry | null> => {
  if (appAttestRetryLoaded) return pendingAppAttestRetry;
  appAttestRetryLoaded = true;
  try {
    const raw = await SecureStore.getItemAsync(backendStorageKey(APP_ATTEST_RETRY_STORAGE_BASE));
    if (!raw) return null;
    const stored = JSON.parse(raw) as PendingAppAttestRetry;
    if (typeof stored.fingerprint !== 'string' || typeof stored.keyId !== 'string' ||
        typeof stored.expiresAt !== 'number' || !Number.isFinite(stored.expiresAt) ||
        !stored.challenge || stored.challenge.kind !== 'attestation' ||
        typeof stored.challenge.challengeId !== 'string' ||
        typeof stored.challenge.challenge !== 'string' ||
        (stored.attestationObject != null && typeof stored.attestationObject !== 'string')) return null;
    pendingAppAttestRetry = stored;
  } catch { /* A missing or corrupt local retry record cannot authorize a session. */ }
  return pendingAppAttestRetry;
};

const saveAppAttestRetry = async (retry: PendingAppAttestRetry): Promise<boolean> => {
  pendingAppAttestRetry = retry;
  appAttestRetryLoaded = true;
  try {
    await SecureStore.setItemAsync(backendStorageKey(APP_ATTEST_RETRY_STORAGE_BASE), JSON.stringify(retry));
    return true;
  } catch {
    return false;
  }
};

const discardAppAttestKey = async (): Promise<void> => {
  await clearAppAttestRetry();
  await SecureStore.deleteItemAsync(backendStorageKey(APP_ATTEST_KEY_STORAGE_BASE)).catch(() => {});
};

type AppAttestPause = { until: number; delayMs: number };

const readAppAttestPause = async (): Promise<AppAttestPause | null> => {
  try {
    const raw = await SecureStore.getItemAsync(backendStorageKey(APP_ATTEST_PAUSE_STORAGE_BASE));
    if (!raw) return null;
    const stored = JSON.parse(raw) as AppAttestPause;
    if (typeof stored.until !== 'number' || !Number.isFinite(stored.until) ||
        typeof stored.delayMs !== 'number' || !Number.isFinite(stored.delayMs)) return null;
    return stored;
  } catch {
    return null;
  }
};

const isAppAttestPaused = (pause: AppAttestPause | null): boolean => {
  const remaining = pause ? pause.until - Date.now() : 0;
  // A clock moved backwards cannot stretch the pause past its longest step.
  return remaining > 0 && remaining <= APP_ATTEST_PAUSE_MAX_MS;
};

// Apple asks apps to create keys only when needed: each one stays in the
// device's count for 30 days. After the server refuses an attestation, wait
// before attesting a new key, from one hour doubling up to a day.
const pauseAppAttestation = async (): Promise<void> => {
  const previous = await readAppAttestPause();
  const delayMs = previous
    ? Math.min(Math.max(previous.delayMs, APP_ATTEST_PAUSE_MIN_MS) * 2, APP_ATTEST_PAUSE_MAX_MS)
    : APP_ATTEST_PAUSE_MIN_MS;
  await SecureStore.setItemAsync(
    backendStorageKey(APP_ATTEST_PAUSE_STORAGE_BASE),
    JSON.stringify({ until: Date.now() + delayMs, delayMs })
  ).catch(() => {});
};

const clearAppAttestPause = async (): Promise<void> => {
  await SecureStore.deleteItemAsync(backendStorageKey(APP_ATTEST_PAUSE_STORAGE_BASE)).catch(() => {});
};

const isAppAttestError = (error: unknown, code: string): boolean => {
  const nativeCode = (error as { code?: unknown } | null)?.code;
  return nativeCode === code || (error instanceof Error && error.message.includes(code));
};

const mapGuestSessionFailure = (error: unknown): GuestSessionErrorCode => {
  const status = typeof (error as { status?: unknown })?.status === 'number'
    ? Number((error as { status: number }).status)
    : null;
  const body = (error as { body?: unknown })?.body;
  const bodyError = (() => {
    if (typeof body === 'object' && body !== null) {
      const topLevel = (body as { error?: unknown }).error;
      if (typeof topLevel === 'string') return topLevel.toLowerCase();
      if (typeof topLevel === 'object' && topLevel && typeof (topLevel as { message?: unknown }).message === 'string') {
        return ((topLevel as { message: string }).message).toLowerCase();
      }
    }
    return error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  })();

  if (
    status === 401 &&
    (bodyError.includes('disabled for this platform') || bodyError.includes('unsupported'))
  ) {
    return GuestSessionErrorCode.PLATFORM_UNSUPPORTED;
  }
  return GuestSessionErrorCode.UNAVAILABLE;
};

const fetchGuestSession = async (
  fingerprint: string,
  afterInvalidKey = false
): Promise<GuestSessionRecord | null> => {
  const base = getApiBaseUrl();
  const body: {
    fingerprint: string;
    platform: string;
    requestHash?: string;
    requestHashSeed?: string;
    integrityToken?: string;
    turnstileToken?: string;
    keyId?: string;
    challengeId?: string;
    attestationObject?: string;
    assertionObject?: string;
    localSimulator?: true;
  } = {
    fingerprint,
    platform: Platform.OS,
  };

  if (Platform.OS === 'web') {
    // Web guests are gated by a Cloudflare Turnstile challenge instead of a
    // device attestation. Without a token the API refuses the session.
    const turnstileToken = await getTurnstileToken();
    if (!turnstileToken) {
      logger.warn('[guestSession] Turnstile token unavailable');
      updateGuestBootstrapState('degraded', GuestSessionErrorCode.UNAVAILABLE);
      return null;
    }
    body.turnstileToken = turnstileToken;
  }

  if (Platform.OS === 'android') {
    const { requestHash, requestHashSeed } = await createRequestHash(fingerprint);
    const prepared = await initGuestSession();
    if (!prepared) {
      logger.warn('[guestSession] Play Integrity provider not ready');
      updateGuestBootstrapState('degraded', GuestSessionErrorCode.UNAVAILABLE);
      return null;
    }
    try {
      body.integrityToken = await AppIntegrity.requestIntegrityCheckAsync(requestHash);
      body.requestHash = requestHash;
      body.requestHashSeed = requestHashSeed;
    } catch (error) {
      if (isProviderInvalidError(error)) {
        preparePromise = null;
        const retried = await initGuestSession();
        if (!retried) {
          logger.warn('[guestSession] Play Integrity provider unavailable after retry', error);
          updateGuestBootstrapState('degraded', GuestSessionErrorCode.UNAVAILABLE);
          return null;
        }
        try {
          body.integrityToken = await AppIntegrity.requestIntegrityCheckAsync(requestHash);
          body.requestHash = requestHash;
          body.requestHashSeed = requestHashSeed;
        } catch (retryError) {
          logger.warn('[guestSession] Play Integrity request failed after retry', retryError);
          updateGuestBootstrapState('degraded', GuestSessionErrorCode.UNAVAILABLE);
          return null;
        }
      } else {
        logger.warn('[guestSession] Play Integrity request failed', error);
        updateGuestBootstrapState('degraded', GuestSessionErrorCode.UNAVAILABLE);
        return null;
      }
    }
  }

  if (usesLocalSimulatorGuest()) {
    body.localSimulator = true;
  } else if (Platform.OS === 'ios') {
    if (!AppIntegrity.isSupported) {
      updateGuestBootstrapState('degraded', GuestSessionErrorCode.UNAVAILABLE);
      return null;
    }
    const storedKeyId = await SecureStore.getItemAsync(backendStorageKey(APP_ATTEST_KEY_STORAGE_BASE)).catch(() => null);
    if (!storedKeyId && isAppAttestPaused(await readAppAttestPause())) {
      logger.warn('[guestSession] App Attest paused after a server refusal');
      updateGuestBootstrapState('degraded', GuestSessionErrorCode.UNAVAILABLE);
      return null;
    }
    try {
      let keyId = await getAppAttestKeyId();
      const pending = await readAppAttestRetry();
      const pendingExpired = pending !== null &&
        pending.expiresAt <= Date.now() + APP_ATTEST_CHALLENGE_SAFETY_MS;
      if (pending && (pendingExpired || pending.keyId !== keyId || pending.fingerprint !== fingerprint)) {
        // After the signed challenge expires, the old clientDataHash cannot be
        // submitted. Start a new key instead of silently retrying that key
        // with a different hash after Apple's serverUnavailable response.
        if (pending.keyId === keyId && (pendingExpired || pending.fingerprint !== fingerprint)) {
          await discardAppAttestKey();
          keyId = await getAppAttestKeyId();
        } else {
          await clearAppAttestRetry();
        }
      }
      const retry = !pendingExpired && pending?.keyId === keyId &&
        pending.fingerprint === fingerprint ? pending : null;
      const challenge = retry?.challenge ?? await fetchJSON<AppAttestChallengeResponse>(
        `${base}/guest/session/challenge`,
        {
          method: 'POST',
          body: { fingerprint, keyId },
          ...NETWORK_REQUEST_POLICIES.guestSessionCreate,
        }
      );
      if (!challenge.challengeId || !challenge.challenge ||
          (challenge.kind !== 'attestation' && challenge.kind !== 'assertion')) {
        throw new Error('Invalid App Attest challenge');
      }
      const now = Date.now();
      const serverExpiry = Date.parse(challenge.expiresAt);
      const expiresAt = retry?.expiresAt ?? Math.min(
        serverExpiry, now + APP_ATTEST_RETRY_MAX_AGE_MS
      );
      if (!Number.isFinite(expiresAt) ||
          expiresAt <= now + APP_ATTEST_CHALLENGE_SAFETY_MS) {
        if (retry) await discardAppAttestKey();
        throw new Error('App Attest challenge expired before attestation');
      }
      body.keyId = keyId;
      body.challengeId = challenge.challengeId;
      if (challenge.kind === 'attestation') {
        if (retry?.attestationObject) {
          body.attestationObject = retry.attestationObject;
        } else {
          try {
            body.attestationObject = await AppIntegrity.attestKeyAsync(keyId, challenge.challenge);
          } catch (error) {
            if (isAppAttestError(error, 'ERR_APP_INTEGRITY_SERVER_UNAVAILABLE') &&
                expiresAt > Date.now() + APP_ATTEST_CHALLENGE_SAFETY_MS) {
              // Apple requires the same key and clientDataHash after this error.
              const saved = await saveAppAttestRetry({ fingerprint, keyId, challenge, expiresAt });
              if (!saved) await discardAppAttestKey();
            } else {
              await discardAppAttestKey();
            }
            throw error;
          }
          // A lost HTTP response is ambiguous: the server may have accepted
          // the proof. Keep this exact object until it acknowledges the session.
          const saved = await saveAppAttestRetry({
            fingerprint, keyId, challenge, expiresAt,
            attestationObject: body.attestationObject,
          });
          if (!saved) {
            // The proof can still be sent, but a later retry must use a new key.
            await discardAppAttestKey();
          }
        }
      } else {
        body.assertionObject = await AppIntegrity.generateAssertionAsync(keyId, challenge.challenge);
      }
      if (expiresAt <= Date.now() + APP_ATTEST_CHALLENGE_SAFETY_MS) {
        if (challenge.kind === 'attestation') await discardAppAttestKey();
        throw new Error('App Attest challenge expired before submission');
      }
    } catch (error) {
      // An attested key is lost after reinstalling the app, restoring a backup
      // or moving to a new iPhone, while its identifier survives in the
      // keychain. Apple asks to start over with a new key: do it once now
      // instead of leaving guest AI off until the next launch. A new key still
      // goes through a full attestation.
      if (isAppAttestError(error, 'ERR_APP_INTEGRITY_INVALID_KEY')) {
        await discardAppAttestKey();
        if (!afterInvalidKey) return fetchGuestSession(fingerprint, true);
      }
      logger.warn('[guestSession] App Attest unavailable', error);
      updateGuestBootstrapState('degraded', GuestSessionErrorCode.UNAVAILABLE);
      return null;
    }
  }

  let response: GuestSessionResponse;
  try {
    response = await fetchJSON<GuestSessionResponse>(`${base}/guest/session`, {
      method: 'POST',
      body,
      ...NETWORK_REQUEST_POLICIES.guestSessionCreate,
      ...(Platform.OS === 'ios' ? { retries: 0 } : {}),
    });
    if (Platform.OS === 'ios' && body.attestationObject) {
      await clearAppAttestRetry();
      await clearAppAttestPause();
    }
  } catch (error) {
    const status = (error as { status?: unknown } | null)?.status;
    if (Platform.OS === 'ios' && body.attestationObject &&
        (status === 400 || status === 401 || status === 403 || status === 422)) {
      // A definitive rejection means this key cannot be trusted for another
      // attestation attempt. An ambiguous transport failure keeps the proof.
      await discardAppAttestKey();
      await pauseAppAttestation();
    }
    updateGuestBootstrapState('degraded', mapGuestSessionFailure(error));
    throw error;
  }

  const expiresAt = Date.parse(response.expiresAt);
  if (!Number.isFinite(expiresAt)) {
    updateGuestBootstrapState('degraded', GuestSessionErrorCode.UNAVAILABLE);
    return null;
  }

  updateGuestBootstrapState('ready');
  return {
    token: response.token,
    expiresAt,
    fingerprint,
  };
};

const ensureGuestSession = async (forImageAdoption = false): Promise<GuestSessionRecord | null> => {
  if (cached && isSessionValid(cached)) {
    updateGuestBootstrapState('ready');
    return cached;
  }

  if (Platform.OS === 'web' && !isWebGuestSessionAvailable()) {
    updateGuestBootstrapState('degraded', GuestSessionErrorCode.PLATFORM_UNSUPPORTED);
    return null;
  }

  if (!forImageAdoption && await getAccessToken()) {
    return null;
  }

  if (sessionPromise) {
    return sessionPromise;
  }

  const startEpoch = sessionEpoch;
  const inFlight = (async () => {
    let stored: GuestSessionRecord | null = null;
    try {
      stored = decodeStored(await SecureStore.getItemAsync(backendStorageKey(SESSION_STORAGE_BASE)));
    } catch {
      stored = null;
    }
    if (stored && isSessionValid(stored)) {
      if (sessionEpoch !== startEpoch) return null;
      cached = stored;
      updateGuestBootstrapState('ready');
      return stored;
    }

    const fingerprint = forImageAdoption ? await getExistingDeviceFingerprint() : await getDeviceFingerprint();
    if (!fingerprint) return null;
    const fresh = await fetchGuestSession(fingerprint);
    if (!fresh) {
      updateGuestBootstrapState('degraded', GuestSessionErrorCode.UNAVAILABLE);
      return null;
    }
    if (sessionEpoch !== startEpoch) return null;

    cached = fresh;
    try {
      await SecureStore.setItemAsync(
        backendStorageKey(SESSION_STORAGE_BASE),
        JSON.stringify({ token: fresh.token, expiresAt: new Date(fresh.expiresAt).toISOString(), fingerprint })
      );
    } catch {
      // Ignore storage failures; session will remain in memory.
    }
    return fresh;
  })();
  sessionPromise = inFlight;

  try {
    return await inFlight;
  } finally {
    if (sessionPromise === inFlight) {
      // Ensure stale inflight sessions don't get reused after invalidation.
      sessionPromise = null;
    }
  }
};

const toGuestSessionError = (state: GuestBootstrapState): GuestSessionError => {
  switch (state.reasonCode) {
    case GuestSessionErrorCode.PLATFORM_UNSUPPORTED:
      return new GuestSessionError(
        GuestSessionErrorCode.PLATFORM_UNSUPPORTED,
        'guest_platform_unsupported'
      );
    case GuestSessionErrorCode.EXPIRED:
      return new GuestSessionError(
        GuestSessionErrorCode.EXPIRED,
        'guest_session_expired'
      );
    case GuestSessionErrorCode.QUOTA_UNAVAILABLE:
      return new GuestSessionError(
        GuestSessionErrorCode.QUOTA_UNAVAILABLE,
        'guest_quota_unavailable'
      );
    case GuestSessionErrorCode.UNAVAILABLE:
    default:
      return new GuestSessionError(
        GuestSessionErrorCode.UNAVAILABLE,
        'guest_session_unavailable'
      );
  }
};

/** Local ownership only: media reads must not bootstrap a session or spend a guest call. */
export async function getGuestMediaOwner(): Promise<string | null> {
  try {
    const fingerprint = await getExistingDeviceFingerprint();
    if (!fingerprint) return null;
    let session = cached;
    if (!session) {
      try { session = decodeStored(await SecureStore.getItemAsync(backendStorageKey(SESSION_STORAGE_BASE))); } catch { /* SecureStore is unavailable on web. */ }
    }
    if (session?.fingerprint === fingerprint) {
      // This claim selects local ownership, not authorization. Storage still verifies its signed URL.
      const encoded = session.token.split('.')[1];
      try {
        const payload = JSON.parse(atob(encoded.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(encoded.length / 4) * 4, '=')));
        if (typeof payload.quotaSubject === 'string' && /^qa:[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(payload.quotaSubject)) {
          return `guest_${payload.quotaSubject}`;
        }
      } catch { /* A normal guest can still use their device-owned media. */ }
    }
    return `guest_${fingerprint}`;
  } catch { return null; }
}

export async function getGuestHeaders(
  options?: { requireSession?: boolean; forImageAdoption?: boolean }
): Promise<Record<string, string>> {
  try {
    const session = await ensureGuestSession(options?.forImageAdoption);
    if (!session) {
      if (options?.requireSession) {
        throw toGuestSessionError(getGuestBootstrapState());
      }
      return {};
    }
    return {
      'x-guest-token': session.token,
      'x-guest-fingerprint': session.fingerprint,
      'x-guest-platform': Platform.OS,
    };
  } catch (error) {
    logger.warn('[guestSession] Failed to resolve guest session', error);
    if (options?.requireSession) {
      if (error instanceof GuestSessionError) {
        throw error;
      }
      throw toGuestSessionError(getGuestBootstrapState());
    }
    return {};
  }
}

export async function invalidateGuestSession(): Promise<void> {
  sessionEpoch += 1;
  cached = null;
  preparePromise = null;
  sessionPromise = null;
  updateGuestBootstrapState('degraded', GuestSessionErrorCode.EXPIRED);
  try {
    await SecureStore.deleteItemAsync(backendStorageKey(SESSION_STORAGE_BASE));
  } catch {
    // Ignore storage failures; session will remain cleared in memory.
  }
}
