import * as AppIntegrity from '@expo/app-integrity';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { getAccessToken } from '@/shared/auth/auth';
import { getApiBaseUrl } from '@/shared/network/config';
import { getGuestHeaders } from '@/shared/auth/guestSession';
import { fetchJSON, HttpError, type HttpOptions } from '@/shared/network/http';
import { createScopedLogger } from '@/shared/platform/logger';

const log = createScopedLogger('[ProductAnalyticsSession]');
const storageKey = () => Platform.OS === 'ios'
  ? 'product-analytics-guest-session-v2'
  : 'product-analytics-guest-session-v1';
const EXPIRY_SAFETY_MS = 30_000;

type AnalyticsGuestSessionResponse = {
  token: string;
  expiresAt: string;
};

type AnalyticsGuestSessionRecord = {
  token: string;
  expiresAt: number;
};

let cached: AnalyticsGuestSessionRecord | null = null;
let preparePromise: Promise<boolean> | null = null;
let sessionPromise: Promise<AnalyticsGuestSessionRecord> | null = null;

function decodeStored(raw: string | null): AnalyticsGuestSessionRecord | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<AnalyticsGuestSessionResponse>;
    if (typeof parsed.token !== 'string' || typeof parsed.expiresAt !== 'string') return null;
    const expiresAt = Date.parse(parsed.expiresAt);
    if (!Number.isFinite(expiresAt)) return null;
    return { token: parsed.token, expiresAt };
  } catch {
    return null;
  }
}

function isValid(record: AnalyticsGuestSessionRecord | null): record is AnalyticsGuestSessionRecord {
  return !!record && record.expiresAt - EXPIRY_SAFETY_MS > Date.now();
}

async function prepareIntegrity(): Promise<boolean> {
  if (preparePromise) return preparePromise;
  preparePromise = (async () => {
    if (Platform.OS !== 'android') return false;
    const cloudProjectNumber = process.env.EXPO_PUBLIC_PLAY_INTEGRITY_CLOUD_PROJECT_NUMBER;
    if (!cloudProjectNumber) return false;
    try {
      await AppIntegrity.prepareIntegrityTokenProviderAsync(cloudProjectNumber);
      return true;
    } catch (error) {
      log.warn('Play Integrity preparation failed', error);
      return false;
    }
  })();
  const prepared = await preparePromise;
  if (!prepared) preparePromise = null;
  return prepared;
}

async function createAnalyticsGuestSession(): Promise<AnalyticsGuestSessionRecord> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
    throw new Error('Product analytics guest session unavailable');
  }

  let body: {
    platform: 'android' | 'ios';
    requestHash?: string;
    integrityToken?: string;
  };
  let headers: Record<string, string> | undefined;

  if (Platform.OS === 'ios') {
    // The quota guest session is App Attest-backed on iOS. Exchange it for a
    // separate analytics token; neither its fingerprint nor token is stored in
    // analytics events or in the analytics token.
    const guestHeaders = await getGuestHeaders({ requireSession: true });
    const guestToken = guestHeaders['x-guest-token'];
    const fingerprint = guestHeaders['x-guest-fingerprint'];
    if (!guestToken || !fingerprint) {
      throw new Error('Product analytics guest session unavailable');
    }
    body = { platform: 'ios' };
    headers = { 'x-guest-token': guestToken, 'x-guest-fingerprint': fingerprint };
  } else {
    if (!(await prepareIntegrity())) {
      throw new Error('Product analytics guest session unavailable');
    }

    const requestHash = await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      `${Date.now()}:${Crypto.randomUUID()}`
    );
    body = {
      requestHash,
      integrityToken: await AppIntegrity.requestIntegrityCheckAsync(requestHash),
      platform: 'android',
    };
  }

  const response = await fetchJSON<AnalyticsGuestSessionResponse>(
    `${getApiBaseUrl()}/analytics/session`,
    {
      method: 'POST',
      guestOnly: true,
      body,
      headers,
      timeoutMs: 10_000,
    }
  );
  const expiresAt = Date.parse(response.expiresAt);
  if (!response.token || !Number.isFinite(expiresAt)) {
    throw new Error('Invalid product analytics guest session');
  }
  const record = { token: response.token, expiresAt };
  cached = record;
  try {
    await SecureStore.setItemAsync(
      storageKey(),
      JSON.stringify({ token: record.token, expiresAt: response.expiresAt })
    );
  } catch {
    // The in-memory token remains usable for this process.
  }
  return record;
}

async function ensureAnalyticsGuestSession(): Promise<AnalyticsGuestSessionRecord> {
  if (isValid(cached)) return cached;
  if (sessionPromise) return sessionPromise;

  sessionPromise = (async () => {
    let stored: AnalyticsGuestSessionRecord | null = null;
    try {
      stored = decodeStored(await SecureStore.getItemAsync(storageKey()));
    } catch {
      stored = null;
    }
    if (isValid(stored)) {
      cached = stored;
      return stored;
    }
    return createAnalyticsGuestSession();
  })();

  try {
    return await sessionPromise;
  } finally {
    sessionPromise = null;
  }
}

export async function invalidateProductAnalyticsGuestSession(): Promise<void> {
  cached = null;
  sessionPromise = null;
  try {
    await SecureStore.deleteItemAsync(storageKey());
  } catch {
    // The session is still invalidated in memory.
  }
}

/** Even for a signed-in reader, aggregate counters use only the integrity-backed
 * guest capability. Never fall back to the reader's account on failure. */
export async function sendFirstWeekCounter(
  week: string, step: string, stillAllowed: () => boolean
): Promise<void> {
  const session = await ensureAnalyticsGuestSession();
  if (!stillAllowed()) return;
  await fetchJSON(getApiBaseUrl() + '/analytics/events', {
    method: 'POST',
    guestOnly: true,
    beforeRequest: async () => {
      if (!stillAllowed()) throw new Error('Measurement stopped');
    },
    headers: { 'x-analytics-guest-token': session.token },
    body: { counter: { version: '4.3.0', channel: 'production', week, step } },
    timeoutMs: 10000,
  });
}

export async function getProductAnalyticsAuthHeaders(): Promise<Record<string, string>> {
  const accessToken = await getAccessToken();
  if (accessToken) return { Authorization: `Bearer ${accessToken}` };
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
    throw new Error('Product analytics guest sessions are unavailable on this platform');
  }
  const session = await ensureAnalyticsGuestSession();
  return { 'x-analytics-guest-token': session.token };
}

export async function canDeliverProductAnalytics(): Promise<boolean> {
  try {
    if (await getAccessToken()) return true;
  } catch {
    // The token of the signed-in account cannot be renewed yet: keep the events for later.
    return false;
  }
  return Platform.OS === 'android' || Platform.OS === 'ios';
}

export async function fetchProductAnalyticsJSON<T>(
  url: string,
  options: HttpOptions,
  retryGuestSession = true
): Promise<T> {
  const accessToken = await getAccessToken();
  if (accessToken) {
    return fetchJSON<T>(url, {
      ...options,
      headers: { Authorization: `Bearer ${accessToken}`, ...options.headers },
    });
  }

  const headers = await getProductAnalyticsAuthHeaders();
  try {
    return await fetchJSON<T>(url, { ...options, headers: { ...headers, ...options.headers } });
  } catch (error) {
    if (retryGuestSession && error instanceof HttpError && error.status === 401) {
      await invalidateProductAnalyticsGuestSession();
      return fetchProductAnalyticsJSON<T>(url, options, false);
    }
    throw error;
  }
}

export async function resetProductAnalyticsGuestSessionForTesting(): Promise<void> {
  cached = null;
  preparePromise = null;
  sessionPromise = null;
}
