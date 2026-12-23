import { createClient, type Session, type User } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { isPasswordResetPath } from '@/shared/auth/routes';
import { isSupabaseReturnPath } from '@/shared/auth/supabaseReturnPaths';
import { createSupabaseFetch } from '@/shared/network/supabaseFetch';
import { getQaStartupEnvironment } from '@/shared/platform/qaEnvironment';

type WebRecoveryLinkState = 'none' | 'checking' | 'pending' | 'invalid';
let webRecoveryTokenHash: string | null = null;
let webRecoveryLinkState: WebRecoveryLinkState = 'none';
let webAuthCode: string | null = null;
let webAuthCodeIsRecovery = false;
let webAuthFlowId: string | null = null;
// Match auth-js's public callback parameter and installed flow-id validator.
const WEB_PKCE_FLOW_ID_PARAMETER = 'sb_flow_id';
const WEB_PKCE_FLOW_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;

function pkceVerifierKey(storageKey: string, flowId: string | null): string {
  return flowId ? `${storageKey}-flow-${flowId}-code-verifier` : `${storageKey}-code-verifier`;
}

function readWebPkceVerifier(flowId: string | null): string | null {
  const stored = window.localStorage.getItem(pkceVerifierKey(WEB_AUTH_STORAGE_KEY, flowId));
  if (!stored) return null;
  // Older browsers stored a raw verifier; current auth-js serializes strings.
  // JSON objects, numbers and null must never become code verifiers.
  try {
    const decoded: unknown = JSON.parse(stored);
    return typeof decoded === 'string' ? decoded : null;
  } catch {
    return stored;
  }
}

function isRecoveryRedirectType(value: unknown): boolean {
  return value === 'recovery' || value === 'PASSWORD_RECOVERY';
}

function consumeWebRecoveryVerifier(flowId: string | null, verifier: string): void {
  window.localStorage.removeItem(pkceVerifierKey(WEB_AUTH_STORAGE_KEY, flowId));
  if (!flowId) return;
  // A newer flow may own the SDK's legacy mirror. Never consume that verifier.
  if (readWebPkceVerifier(null) === verifier) {
    window.localStorage.removeItem(pkceVerifierKey(WEB_AUTH_STORAGE_KEY, null));
  }
  const indexKey = `${WEB_AUTH_STORAGE_KEY}-flows-code-verifier`;
  const storedIndex = window.localStorage.getItem(indexKey);
  if (!storedIndex) return;
  let index: unknown;
  try { index = JSON.parse(storedIndex); } catch { return; }
  if (!Array.isArray(index) || !index.includes(flowId)) return;
  const remaining = index.filter(value => value !== flowId);
  if (remaining.length) window.localStorage.setItem(indexKey, JSON.stringify(remaining));
  else window.localStorage.removeItem(indexKey);
}

function createIsolatedPkceRecoveryClient(
  projectUrl: string, publicKey: string, verifier: string, flowId: string | null,
) {
  // A distinct key also prevents auth-js BroadcastChannel notifications from
  // reaching another recovery tab or the app's primary auth client.
  const storageKey = `noctalia-recovery-pkce-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const values = new Map<string, string>([[pkceVerifierKey(storageKey, flowId), JSON.stringify(verifier)]]);
  const client = createClient(projectUrl, publicKey, {
    auth: {
      storageKey,
      storage: {
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => { values.set(key, value); },
        removeItem: (key) => { values.delete(key); },
      },
      // auth-js needs persistSession to use the supplied storage. This adapter
      // is private to the client and never writes a browser or native store.
      persistSession: true,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  });
  return { client, clear: () => values.clear() };
}

let webRecoveryPkce: {
  client: ReturnType<typeof createIsolatedPkceRecoveryClient>['client'];
  clear: () => void;
  user: User;
} | null = null;

const URL_AUTH_PARAMETERS = [
  'access_token', 'refresh_token', 'provider_token', 'provider_refresh_token',
  'expires_in', 'expires_at', 'token_type', 'type', 'token_hash',
];

/**
 * A hosted recovery template that links to `{{ .RedirectTo }}?token_hash=…`
 * glues its own query onto a redirect that already ends with the flow id:
 * `?sb_flow_id=<id>?token_hash=<hash>&type=recovery`. Read the token hash back
 * out of the flow-id value so such a link keeps working.
 */
function repairTokenHashAfterFlowId(pathname: string, query: URLSearchParams): void {
  if (!isPasswordResetPath(pathname) || query.has('token_hash')) return;
  const flowIds = query.getAll(WEB_PKCE_FLOW_ID_PARAMETER);
  if (flowIds.length !== 1) return;
  const glued = /^([a-zA-Z0-9_-]{8,64})\?token_hash=(.+)$/.exec(flowIds[0]);
  if (!glued) return;
  query.set(WEB_PKCE_FLOW_ID_PARAMETER, glued[1]);
  query.set('token_hash', glued[2]);
}

/** Keep URL credentials out of auth-js and the browser address bar. */
function quarantineWebAuthCallback(): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;

  const url = new URL(window.location.href);
  const hash = url.hash.startsWith('#') ? new URLSearchParams(url.hash.slice(1)) : new URLSearchParams();
  const query = url.searchParams;
  repairTokenHashAfterFlowId(url.pathname, query);
  const hasBearerToken = ['access_token', 'refresh_token', 'provider_token', 'provider_refresh_token']
    .some((key) => query.has(key) || hash.has(key));
  const hasCode = query.has('code') || hash.has('code');
  const hasTokenHash = query.has('token_hash') || hash.has('token_hash');
  if (!hasBearerToken && !hasCode && !hasTokenHash) return;
  // Other product routes can use their own `code` parameter (for example
  // Lucid's callback). Only the app's registered return paths own a PKCE code.
  const isSupabaseReturn = isSupabaseReturnPath(url.pathname);

  if (!hasBearerToken && !hasTokenHash && hasCode && isSupabaseReturn) {
    // exchangeCodeForSession enforces the browser's stored PKCE verifier, but
    // unlike SDK auto-detection it does not sign out an existing user when a
    // malicious or expired code fails exchange.
    const source = query.has('code') ? query : hash;
    const other = source === query ? hash : query;
    const flowIds = source.getAll(WEB_PKCE_FLOW_ID_PARAMETER);
    const validFlowId = !other.has(WEB_PKCE_FLOW_ID_PARAMETER) &&
      (flowIds.length === 0 || (flowIds.length === 1 && WEB_PKCE_FLOW_ID_PATTERN.test(flowIds[0])));
    if (source.getAll('code').length === 1 && !other.has('code') && validFlowId) {
      webAuthCode = source.get('code');
      webAuthCodeIsRecovery = isPasswordResetPath(url.pathname);
      webAuthFlowId = flowIds[0] ?? null;
    }
    if (isPasswordResetPath(url.pathname)) {
      webRecoveryLinkState = webAuthCode ? 'checking' : 'invalid';
    }
    query.delete('code');
    hash.delete('code');
    query.delete(WEB_PKCE_FLOW_ID_PARAMETER);
    hash.delete(WEB_PKCE_FLOW_ID_PARAMETER);
    url.hash = hash.toString();
    try {
      window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // URL detection remains disabled below, so the SDK cannot use the code.
    }
    return;
  }
  if (!hasBearerToken && !hasTokenHash) return;

  if (isPasswordResetPath(url.pathname)) {
    webRecoveryLinkState = 'invalid';
  }

  // A recovery token hash must come from one URL component together with its
  // GoTrue type. Access/refresh pairs are ordinary login sessions, even when
  // an attacker appends `type=recovery`; they cannot prove a reset request.
  const source = query.has('token_hash') ? query : hash;
  const other = source === query ? hash : query;
  if (isPasswordResetPath(url.pathname) && hasTokenHash && !hasBearerToken && !hasCode &&
    source.getAll('token_hash').length === 1 && source.getAll('type').length === 1 &&
    source.get('type') === 'recovery' && !other.has('token_hash') && !other.has('type') &&
    source.get('token_hash')) {
    webRecoveryTokenHash = source.get('token_hash');
    webRecoveryLinkState = 'pending';
  }

  for (const key of URL_AUTH_PARAMETERS) {
    query.delete(key);
    hash.delete(key);
  }
  // A mixed code/bearer URL cannot be a Supabase PKCE callback. Preserve
  // unrelated product routes' own code parameters.
  if (isSupabaseReturn) {
    query.delete('code');
    hash.delete('code');
    query.delete(WEB_PKCE_FLOW_ID_PARAMETER);
    hash.delete(WEB_PKCE_FLOW_ID_PARAMETER);
  }
  url.hash = hash.toString();
  try {
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // The SDK still rejects the URL tokens if history is unavailable.
  }
}

export function getWebRecoveryLinkState(): WebRecoveryLinkState {
  return webRecoveryLinkState;
}

export function getPendingWebRecoveryTokenHash(): string | null {
  return webRecoveryTokenHash;
}

export function clearPendingWebRecoveryTokenHash(): void {
  webRecoveryTokenHash = null;
  webRecoveryLinkState = 'none';
}

export function hasPendingWebRecoveryPkce(): boolean {
  return webRecoveryPkce !== null;
}

export async function updatePasswordFromPendingWebRecoveryPkce(email: string, newPassword: string): Promise<User> {
  const recovery = webRecoveryPkce;
  if (!recovery) throw new Error('Password recovery link is unavailable.');
  if (!recovery.user.email || recovery.user.email.trim().toLowerCase() !== email.trim().toLowerCase()) {
    throw new Error('recovery_email_mismatch');
  }
  const { data, error } = await recovery.client.auth.updateUser({ password: newPassword });
  if (error) throw error;
  if (!data.user || data.user.id !== recovery.user.id) {
    recovery.clear();
    webRecoveryPkce = null;
    webRecoveryLinkState = 'invalid';
    throw new Error('Password recovery account changed.');
  }
  recovery.clear();
  webRecoveryPkce = null;
  webRecoveryLinkState = 'none';
  return data.user;
}

// Secure storage adapter for native platforms (iOS/Android)
// Stay comfortably under the ~2KB native limit (and leave room for any platform overhead).
const SECURESTORE_SAFE_CHUNK_SIZE = 1800;
const SECURESTORE_CHUNKED_PREFIX = '__dreamer_chunked_v1__:';

type SecureStoreChunkHeader = {
  id: string;
  count: number;
};

function formatChunkHeader(header: SecureStoreChunkHeader): string {
  return `${SECURESTORE_CHUNKED_PREFIX}${header.id}:${header.count}`;
}

function parseChunkHeader(value: string | null): SecureStoreChunkHeader | null {
  if (!value?.startsWith(SECURESTORE_CHUNKED_PREFIX)) {
    return null;
  }

  const payload = value.slice(SECURESTORE_CHUNKED_PREFIX.length);
  const [id, countStr] = payload.split(':');
  const count = Number.parseInt(countStr ?? '', 10);
  if (!id || !Number.isFinite(count) || count <= 0) {
    return null;
  }
  return { id, count };
}

function createChunkId(): string {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function chunkKey(baseKey: string, header: SecureStoreChunkHeader, index: number): string {
  return `${baseKey}.__chunk_${header.id}_${index}`;
}

async function cleanupChunkedValue(baseKey: string, header: SecureStoreChunkHeader | null): Promise<void> {
  if (!header) {
    return;
  }

  await Promise.all(
    Array.from({ length: header.count }, (_, idx) =>
      SecureStore.deleteItemAsync(chunkKey(baseKey, header, idx))
    )
  );
}

async function readChunkedValue(baseKey: string, header: SecureStoreChunkHeader): Promise<string | null> {
  const parts = await Promise.all(
    Array.from({ length: header.count }, (_, idx) => SecureStore.getItemAsync(chunkKey(baseKey, header, idx)))
  );
  if (parts.some((part) => typeof part !== 'string')) {
    return null;
  }
  return parts.join('');
}

const ExpoSecureStoreAdapter = {
  getItem: async (key: string) => {
    const value = await SecureStore.getItemAsync(key);
    if (!value) {
      return value;
    }
    const header = parseChunkHeader(value);
    if (!header) {
      return value;
    }
    return readChunkedValue(key, header);
  },
  setItem: async (key: string, value: string) => {
    const existingHeader = parseChunkHeader(await SecureStore.getItemAsync(key));

    // Most values are small enough to store directly.
    if (value.length <= SECURESTORE_SAFE_CHUNK_SIZE) {
      await SecureStore.setItemAsync(key, value);
      return cleanupChunkedValue(key, existingHeader);
    }

    // Chunk large values to avoid SecureStore's ~2KB limit (warns today, may throw in future SDKs).
    // We store a small header in the base key and the content across numbered chunk keys.
    const chunkSize = SECURESTORE_SAFE_CHUNK_SIZE;
    const chunks: string[] = [];
    for (let i = 0; i < value.length; i += chunkSize) {
      chunks.push(value.slice(i, i + chunkSize));
    }

    const nextHeader: SecureStoreChunkHeader = { id: createChunkId(), count: chunks.length };
    await Promise.all(chunks.map((chunk, idx) => SecureStore.setItemAsync(chunkKey(key, nextHeader, idx), chunk)));
    await SecureStore.setItemAsync(key, formatChunkHeader(nextHeader));
    await cleanupChunkedValue(key, existingHeader);
  },
  removeItem: async (key: string) => {
    const previous = parseChunkHeader(await SecureStore.getItemAsync(key));
    await SecureStore.deleteItemAsync(key);
    await cleanupChunkedValue(key, previous);
  },
};

// Expo replaces direct property accesses when bundling a native Release.
// Optional chaining or an alias of process.env silently keeps the fallback.
const envUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const envAnon = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const extra = (Constants?.expoConfig as any)?.extra ?? {};
const extraUrl = (extra?.supabaseUrl as string | undefined) ?? undefined;
const extraAnon = (extra?.supabaseAnonKey as string | undefined) ?? undefined;

const qaMock = getQaStartupEnvironment() === 'mock';
const SUPABASE_URL = qaMock ? undefined : envUrl || extraUrl;
const SUPABASE_ANON_KEY = qaMock ? undefined : envAnon || extraAnon;

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

/** Public project configuration only; never returns a session or privileged key. */
export function getSupabasePublicConfiguration(): { projectUrl: string; publicKey: string } | null {
  return SUPABASE_URL && SUPABASE_ANON_KEY ? { projectUrl: SUPABASE_URL, publicKey: SUPABASE_ANON_KEY } : null;
}

if (!isSupabaseConfigured && !qaMock) {
  console.warn(
    'Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY. Auth will be disabled until configured.'
  );
}

// Unconfigured builds get an unresolvable placeholder (RFC 2606 .invalid), never a local
// port: local Supabase ports are assigned per project, and a guessed one could reach another project.
export const UNCONFIGURED_SUPABASE_URL = 'http://supabase-not-configured.invalid';
// Match the installed supabase-js default key so existing browser sessions and
// its password-recovery PKCE verifier remain readable across this update.
const WEB_AUTH_STORAGE_KEY = `sb-${new URL(SUPABASE_URL ?? UNCONFIGURED_SUPABASE_URL).hostname.split('.')[0]}-auth-token`;

quarantineWebAuthCallback();

/**
 * The session kept on this device, expired token or not, read without the network. Null
 * when nobody is signed in, and on web, where the client restores the session itself.
 */
export async function readStoredSession(): Promise<Session | null> {
  if (Platform.OS === 'web' || qaMock) return null;
  try {
    const session = JSON.parse(await ExpoSecureStoreAdapter.getItem(WEB_AUTH_STORAGE_KEY) ?? 'null') as Session | null;
    return session?.access_token && session.refresh_token && session.expires_at && session.user?.id ? session : null;
  } catch {
    return null;
  }
}

const nativeFetch = qaMock || Platform.OS === 'web' ? undefined : createSupabaseFetch({
  publicKey: SUPABASE_ANON_KEY ?? 'anon-key-not-set',
  hasStoredSession: async () => await readStoredSession() !== null,
});

export const supabase = createClient(
  SUPABASE_URL ?? UNCONFIGURED_SUPABASE_URL,
  SUPABASE_ANON_KEY ?? 'anon-key-not-set',
  {
    ...(qaMock ? { global: { fetch: async () => { throw new Error('Supabase is disabled in QA Mock mode'); } } } : {}),
    ...(nativeFetch ? { global: { fetch: nativeFetch } } : {}),
    auth: {
      // Use secure storage on native platforms, localStorage on web
      storage: Platform.OS === 'web' ? undefined : ExpoSecureStoreAdapter,
      storageKey: WEB_AUTH_STORAGE_KEY,
      autoRefreshToken: !qaMock,
      persistSession: !qaMock,
      // URL callbacks are quarantined above; PKCE codes are exchanged below.
      // The SDK's auto callback path removes an existing session on a failed
      // code exchange, so do not let it process URL credentials directly.
      detectSessionInUrl: false,
      flowType: Platform.OS === 'web' ? 'pkce' : 'implicit',
      // Each web redirect names its own PKCE flow (`sb_flow_id`), so a link is
      // exchanged with the verifier of the sign-in that requested it even when
      // another sign-in started since. Native uses no PKCE verifier.
      experimental: Platform.OS === 'web' ? { appendPkceFlowIdToRedirects: true } : undefined,
    },
  }
);

export const webAuthCallbackPromise: Promise<void> = webAuthCode
  ? (async () => {
    if (webAuthCodeIsRecovery) {
      // Validate the selected flow before an exchange can install a session.
      // Current auth-js writes /recovery; old reset requests used /PASSWORD_RECOVERY.
      let verifier: string | null = null;
      const configuration = getSupabasePublicConfiguration();
      try {
        verifier = readWebPkceVerifier(webAuthFlowId);
      } catch {
        // A missing/unreadable verifier cannot prove the browser requested reset.
      }
      const verifierParts = verifier?.split('/') ?? [];
      if (!configuration || !verifier || verifierParts.length !== 2 || !verifierParts[0] ||
        !isRecoveryRedirectType(verifierParts[1])) {
        webRecoveryLinkState = 'invalid';
        return;
      }

      // The marker and its verifier are transferred only to a distinct
      // memory-backed client. A recovery code never reaches the app client.
      let isolated: ReturnType<typeof createIsolatedPkceRecoveryClient> | null = null;
      try {
        consumeWebRecoveryVerifier(webAuthFlowId, verifier);
        isolated = createIsolatedPkceRecoveryClient(
          configuration.projectUrl, configuration.publicKey, verifier, webAuthFlowId
        );
        const { data, error } = await isolated.client.auth.exchangeCodeForSession(
          webAuthCode!, webAuthFlowId ? { flowId: webAuthFlowId } : undefined
        );
        if (error || !('redirectType' in data) || !isRecoveryRedirectType(data.redirectType) ||
          !data.user?.email || !data.session || data.session.user.id !== data.user.id) {
          isolated.clear();
          webRecoveryLinkState = 'invalid';
          return;
        }
        webRecoveryPkce = { client: isolated.client, clear: isolated.clear, user: data.user };
        webRecoveryLinkState = 'pending';
      } catch {
        isolated?.clear();
        webRecoveryLinkState = 'invalid';
      }
      return;
    }

    try {
      const verifier = readWebPkceVerifier(webAuthFlowId);
      // Recovery sessions belong only to the isolated reset-password client.
      if (!verifier || isRecoveryRedirectType(verifier.split('/')[1])) return;
      // Normalize only the selected legacy value for the SDK's JSON storage API.
      window.localStorage.setItem(pkceVerifierKey(WEB_AUTH_STORAGE_KEY, webAuthFlowId), JSON.stringify(verifier));
      await supabase.auth.exchangeCodeForSession(
        webAuthCode!, webAuthFlowId ? { flowId: webAuthFlowId } : undefined
      );
    } catch {
      // A failed sign-in code leaves any existing app session unchanged.
    }
  })()
  : Promise.resolve();
