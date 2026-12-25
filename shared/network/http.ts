import Constants from 'expo-constants';

import { getAccessToken } from '@/shared/auth/auth';
import { getQaStartupEnvironment } from '@/shared/platform/qaEnvironment';
import { classifyError, ErrorType } from './errors';
import { markHttpRequestDispatched } from './httpDispatch';
export { wasHttpRequestDispatched } from './httpDispatch';

/**
 * HTTP error thrown by `fetchJSON()` when a non-2xx response is returned.
 *
 * Security note: `Error.message` intentionally excludes the response body to avoid
 * accidentally leaking backend internals via logs or surfaced errors. Use `bodyText`
 * or `body` explicitly when you need the response payload.
 */
export class HttpError<TBody = unknown> extends Error {
  public readonly name = 'HttpError';
  public readonly status: number;
  public readonly statusText: string;
  public readonly url: string;
  public readonly bodyText: string;
  public readonly body?: TBody;
  public readonly retryAfterMs?: number;

  constructor(options: {
    status: number;
    statusText: string;
    url: string;
    bodyText: string;
    body?: TBody;
    retryAfterMs?: number;
  }) {
    // Security: avoid including response bodies in `Error.message` (often logged and shown to users),
    // since they can contain sensitive/internal details from the backend (e.g., stack traces).
    super(`HTTP ${options.status} ${options.statusText}`);
    this.status = options.status;
    this.statusText = options.statusText;
    this.url = options.url;
    this.bodyText = options.bodyText;
    this.body = options.body;
    this.retryAfterMs = options.retryAfterMs;
  }
}

export type HttpOptions = {
  /** Guest-only transport. Suppress account tokens and ambient credentials. */
  guestOnly?: boolean;
  /** Recheck a caller precondition after auth and before every network attempt. */
  beforeRequest?: () => Promise<void>;
  /** Optional validator for a successfully decoded JSON representation. */
  onETag?: (tag: string) => void;
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
  /** Pure read implemented with POST (for example a job status RPC). */
  readOnly?: boolean;
  /** Explicitly idempotent server mutation, never a generation or one-use auth code. */
  idempotent?: boolean;
  retries?: number; // Number of automatic retries (default: 0)
  retryDelay?: number; // Delay between retries in ms (default: 2000)
  signal?: AbortSignal;
};

const ABORT_ERROR_MESSAGE = 'The operation was aborted';

const createAbortError = (): Error => {
  const error = new Error(ABORT_ERROR_MESSAGE);
  error.name = 'AbortError';
  return error;
};

const createTimeoutError = (timeoutMs: number): Error => {
  const error = new Error(`Request timeout after ${timeoutMs}ms`);
  error.name = 'TimeoutError';
  return error;
};

type HeaderReader = {
  get?: (name: string) => string | null;
};

function getHeaderValue(response: Response, headerName: string): string | null {
  const headers = (response as unknown as { headers?: HeaderReader }).headers;
  if (!headers || typeof headers.get !== 'function') {
    return null;
  }
  try {
    const value = headers.get(headerName);
    return typeof value === 'string' ? value : null;
  } catch {
    return null;
  }
}

async function readResponseText(response: Response): Promise<string> {
  const candidate = response as unknown as {
    text?: () => Promise<string>;
    json?: () => Promise<unknown>;
  };

  if (typeof candidate.text === 'function') {
    return candidate.text();
  }

  if (typeof candidate.json === 'function') {
    const fallback = await candidate.json();
    return JSON.stringify(fallback);
  }

  return '';
}

function parseJsonSafely(bodyText: string): unknown | undefined {
  const trimmed = bodyText.trim();
  if (!trimmed) return undefined;
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
    return undefined;
  }
  try {
    return JSON.parse(trimmed);
  } catch {
    return undefined;
  }
}

/**
 * Sleep helper for retry delays (optional abort support)
 */
function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (!signal) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
  const abortSignal = signal;
  if (abortSignal.aborted) {
    return Promise.reject(createAbortError());
  }
  return new Promise((resolve, reject) => {
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    function onAbort() {
      if (timeoutId) clearTimeout(timeoutId);
      abortSignal.removeEventListener('abort', onAbort);
      reject(createAbortError());
    }
    timeoutId = setTimeout(() => {
      abortSignal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    abortSignal.addEventListener('abort', onAbort, { once: true });
  });
}

type ExpoExtra = {
  supabaseAnonKey?: string;
  supabaseUrl?: string;
  supabaseFunctionJwt?: string;
};

function getSupabaseUrl(): string | undefined {
  const envUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;

  const extra = (Constants?.expoConfig as { extra?: ExpoExtra } | undefined)?.extra;
  const extraUrl = extra?.supabaseUrl;

  return envUrl || extraUrl;
}

function getSupabaseAnonKey(): string | undefined {
  const envKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

  const extra = (Constants?.expoConfig as { extra?: ExpoExtra } | undefined)?.extra;
  const extraKey = extra?.supabaseAnonKey;

  return envKey || extraKey;
}

/**
 * Optional override for Edge Functions when using publishable keys.
 * Edge Functions still expect a JWT-style bearer token. If your project
 * only exposes `sb_publishable_` keys, set EXPO_PUBLIC_SUPABASE_FUNCTION_JWT
 * to the legacy anon JWT from the Supabase dashboard to avoid 401s.
 */
function getSupabaseFunctionJwt(): string | undefined {
  const envJwt = process.env.EXPO_PUBLIC_SUPABASE_FUNCTION_JWT;

  const extra = (Constants?.expoConfig as { extra?: ExpoExtra } | undefined)?.extra;
  const extraJwt = extra?.supabaseFunctionJwt;

  return envJwt || extraJwt || getSupabaseAnonKey();
}

const isLikelyJWT = (token?: string | null): token is string => {
  if (!token) return false;
  // Basic heuristic: JWTs have 3 dot-separated parts and often start with "ey"
  const parts = token.split('.');
  return parts.length === 3 && token.startsWith('ey');
};

const SUPABASE_HOSTS = (() => {
  const hosts = new Set<string>();
  const supabaseUrl = getSupabaseUrl();

  if (supabaseUrl) {
    try {
      const parsed = new URL(supabaseUrl);
      hosts.add(parsed.host);

      // Also allow the functions subdomain for the same project (e.g., xyz.functions.supabase.co)
      if (parsed.host.endsWith('.supabase.co')) {
        const fnHost = parsed.host.replace('.supabase.co', '.functions.supabase.co');
        hosts.add(fnHost);
      }
    } catch {
      // Ignore malformed Supabase URLs
    }
  }

  return hosts;
})();

function shouldAttachSupabaseAuth(targetUrl: string): boolean {
  try {
    const parsed = new URL(targetUrl, 'http://localhost');
    return SUPABASE_HOSTS.has(parsed.host);
  } catch {
    return false;
  }
}

const LOCAL_INSECURE_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '10.0.2.2']);
// A development build on a phone reaches the local backend (tools/dev-local) at
// this network's private address, or its Tailscale (100.64.0.0/10) address, the
// ranges that server accepts. A release build keeps cleartext tokens to loopback.
const PRIVATE_NETWORK_HOST = /^(?:10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])(?:\.\d{1,3}){2})$/;

function isSecureTransport(targetUrl: string): boolean {
  try {
    const parsed = new URL(targetUrl, 'http://localhost');
    if (parsed.protocol === 'https:') return true;
    if (parsed.protocol !== 'http:') return false;
    return LOCAL_INSECURE_HOSTS.has(parsed.hostname) || (__DEV__ && PRIVATE_NETWORK_HOST.test(parsed.hostname));
  } catch {
    return false;
  }
}

function isSupabaseFunctionsUrl(targetUrl: string): boolean {
  try {
    const parsed = new URL(targetUrl, 'http://localhost');
    return parsed.host.endsWith('.functions.supabase.co');
  } catch {
    return false;
  }
}

/**
 * Performs a single HTTP request
 */
async function fetchJSONOnce<T = unknown>(url: string, options: HttpOptions = {}, onDispatch?: () => void): Promise<T> {
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? 30000;
  let didTimeout = false;
  const timeout = setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, timeoutMs);
  const externalSignal = options.signal;
  const handleExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', handleExternalAbort, { once: true });
    }
  }
  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    };

    const allowSupabaseAuth = shouldAttachSupabaseAuth(url);
    // Avoid sending Supabase auth headers over cleartext transport for non-local hosts.
    const canAttachSupabaseAuth = allowSupabaseAuth && isSecureTransport(url);
    const isFunctionRequest = canAttachSupabaseAuth && isSupabaseFunctionsUrl(url);

    if (allowSupabaseAuth && !canAttachSupabaseAuth && __DEV__) {
      console.warn('[HTTP] Skipping Supabase auth headers for insecure URL; use HTTPS in non-local environments.');
    }

    // Attach Supabase access token if present and not explicitly overridden. This rejects while
    // the token of a signed-in account cannot be renewed: its request never leaves without it.
    if (options.guestOnly) {
      for (const header of Object.keys(headers)) {
        if (['authorization', 'cookie', 'apikey'].includes(header.toLowerCase())) delete headers[header];
      }
    }
    if (canAttachSupabaseAuth && !options.guestOnly && !headers.Authorization) {
      const token = await getAccessToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    // Fallback to anon/legacy function key so public Supabase functions work for guests.
    // Do not synthesize Authorization for Supabase Auth/REST URLs: anon JWTs do not
    // identify a user and can trigger "missing sub claim" failures on /auth/v1/user.
    if (canAttachSupabaseAuth) {
      const anonKey = isFunctionRequest ? getSupabaseFunctionJwt() : getSupabaseAnonKey();
      if (anonKey) {
        // Edge Functions expect an Authorization header even for guests.
        if (!headers.Authorization && isFunctionRequest) {
          headers.Authorization = `Bearer ${anonKey}`;
          if (__DEV__ && isFunctionRequest && !isLikelyJWT(anonKey)) {
            console.warn(
              '[HTTP] Supabase functions are using a publishable key; set EXPO_PUBLIC_SUPABASE_FUNCTION_JWT to the legacy anon JWT to avoid 401 errors.'
            );
          }
        }
        if (!headers.apikey) headers.apikey = anonKey;
      }
    }

    try {
      if (options.beforeRequest) await options.beforeRequest();
      const request: RequestInit = {
        ...(options.guestOnly ? { credentials: 'omit' as const } : {}),
        method: options.method ?? 'GET',
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: controller.signal,
      };
      onDispatch?.();
      const res = await fetch(url, request);

      if (!res.ok) {
        const bodyText = await readResponseText(res).catch(() => '');
        const body = parseJsonSafely(bodyText);
        const retryAfter = getHeaderValue(res, 'retry-after')
          ?? (body && typeof body === 'object' && 'retryAfter' in body ? body.retryAfter : undefined);
        const retrySeconds = Number(retryAfter);
        const retryAfterMs = Number.isFinite(retrySeconds)
          ? retrySeconds * 1000
          : typeof retryAfter === 'string' ? Date.parse(retryAfter) - Date.now() : 0;
        throw new HttpError({
          ...(Number.isFinite(retryAfterMs) && retryAfterMs > 0 ? { retryAfterMs } : {}),
          status: res.status,
          statusText: res.statusText,
          url,
          bodyText,
          body,
        });
      }

      if (res.status === 204 || res.status === 205) {
        return undefined as T;
      }

      const contentLength = getHeaderValue(res, 'content-length');
      if (contentLength === '0') {
        return undefined as T;
      }

      const bodyText = await readResponseText(res).catch(() => '');
      if (!bodyText.trim()) {
        return undefined as T;
      }

      const body = parseJsonSafely(bodyText);
      if (body !== undefined) {
        if (options.onETag) {
          const tag = getHeaderValue(res, 'etag');
          if (tag) options.onETag(tag);
        }
        return body as T;
      }

      const contentType = getHeaderValue(res, 'content-type') ?? 'unknown';
      throw new Error(`Invalid JSON response from ${url} (content-type: ${contentType})`);
    } catch (error) {
      if (didTimeout) {
        throw createTimeoutError(timeoutMs);
      }
      throw error;
    }
  } finally {
    clearTimeout(timeout);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', handleExternalAbort);
    }
  }
}

/**
 * Fetches JSON with automatic retry logic
 */
export async function fetchJSON<T = unknown>(url: string, options: HttpOptions = {}): Promise<T> {
  if (getQaStartupEnvironment() === 'mock') {
    throw new Error('Backend requests are disabled in QA Mock mode');
  }
  const body = options.body && typeof options.body === 'object' ? options.body as Record<string, unknown> : {};
  const hasRequestKey = [body.clientRequestId, body.analysisRequestId,
    ...Object.entries(options.headers ?? {}).filter(([key]) => key.toLowerCase() === 'idempotency-key').map(([, value]) => value),
  ].some(value => typeof value === 'string' && value.trim().length > 0);
  const canReplay = (options.method ?? 'GET') === 'GET' || options.readOnly === true || options.idempotent === true || hasRequestKey;
  // Never manufacture a key here: retries must reuse the caller's admitted command.
  const retries = canReplay && Number.isFinite(options.retries)
    ? Math.max(0, Math.min(3, Math.trunc(options.retries ?? 0))) : 0;
  const retryDelay = options.retryDelay ?? 2000;
  const signal = options.signal;

  let lastError: Error | null = null;
  let dispatched = false;

  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal?.aborted) {
      throw createAbortError();
    }
    try {
      return await fetchJSONOnce<T>(url, options, () => { dispatched = true; });
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      if (dispatched) markHttpRequestDispatched(lastError);

      if (signal?.aborted) {
        if (lastError.name === 'AbortError') {
          throw lastError;
        }
        throw createAbortError();
      }

      // If we have more retries left, check if we should retry
      if (attempt < retries) {
        const classified = classifyError(lastError);
        const httpError = lastError instanceof HttpError ? lastError : undefined;
        const code = httpError?.body && typeof httpError.body === 'object' && 'code' in httpError.body
          ? httpError.body.code : undefined;
        const admissionRateLimit = httpError?.status === 429 && typeof code === 'string'
          && (/^AI_.*_RATE_LIMIT$/.test(code) || code === 'AI_ADMISSION_DENIED');
        // Preserve the real server deadline for the UI. Never shorten it into
        // a replay that is guaranteed to be refused again.
        if (admissionRateLimit || (httpError?.retryAfterMs ?? 0) > 30_000) throw lastError;

        // Unknown failures are transient too. Explicit request/permission failures,
        // quota denials and consent withdrawal remain terminal.
        if (classified.canRetry !== false && classified.type !== ErrorType.CLIENT) {
          // Exponential backoff with jitter to avoid thundering herd
          const jitter = 0.8 + Math.random() * 0.5; // 0.8-1.3 multiplier
          const delay = Math.min(30_000, Math.max(
            retryDelay * Math.pow(2, attempt) * jitter,
            (lastError as HttpError).retryAfterMs ?? 0,
          ));
          await sleep(delay, signal);
          continue;
        } else {
          // Explicit request failures must be corrected before another attempt
          throw lastError;
        }
      }
    }
  }

  // All retries exhausted, throw the last error
  throw lastError!;
}
