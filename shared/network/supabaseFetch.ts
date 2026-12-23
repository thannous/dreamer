import { withAbortTimeout } from '@/shared/network/networkPolicy';

// The auth library starts a new attempt until 30 s have passed since the first one: two
// attempts of 15 s fill that time, and leave a slow connection the time to answer.
const REFRESH_TIMEOUT_MS = 15_000;
const REFRESH_PAUSE_MS = 30_000;

/** What a request in the name of a known account ends with while its token cannot be renewed. */
export function createAccountUnreachableError(): Error {
  return new Error('Network request failed');
}

/** The auth library did not reach the server: the session it could not renew is still good. */
export function isAuthServerUnreachable(error: { name?: string } | null | undefined): boolean {
  return error?.name === 'AuthRetryableFetchError';
}

function isJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * The fetch of the native Supabase client.
 *
 * Renewing the token: the auth library deletes the session on any refusal it does not know
 * as temporary, a 429 or the page of a hotel network included. Only a real answer of the
 * auth server gets through; everything else fails like a lost connection, which keeps it.
 *
 * Every other request: without a token the client sends the project key instead, so a write
 * of a known account would leave as nobody's. It fails here and is retried by its caller.
 */
export function createSupabaseFetch({ publicKey, hasStoredSession }: {
  publicKey: string;
  hasStoredSession: () => Promise<boolean>;
}): typeof fetch {
  let refreshPausedUntil = 0;

  const refreshToken: typeof fetch = async (input, init) => {
    if (Date.now() < refreshPausedUntil) throw createAccountUnreachableError();
    // Bound the body too: an answer can stall after its headers.
    const { status, statusText, headers, body } = await withAbortTimeout(REFRESH_TIMEOUT_MS, async signal => {
      const response = await fetch(input, { ...init, signal });
      return { status: response.status, statusText: response.statusText, headers: response.headers, body: await response.text() };
    });
    if (status === 429) refreshPausedUntil = Date.now() + REFRESH_PAUSE_MS;
    if (status === 408 || status === 429 || status >= 500 || !isJson(body)) throw createAccountUnreachableError();
    return new Response(body, { status, statusText, headers });
  };

  return async (input, init) => {
    const { pathname, searchParams } = new URL(typeof input === 'object' && 'url' in input ? input.url : input);
    if (pathname.includes('/auth/v1/')) {
      return pathname.endsWith('/token') && searchParams.get('grant_type') === 'refresh_token'
        ? refreshToken(input, init) : fetch(input, init);
    }
    const authorization = new Headers(init?.headers).get('Authorization');
    if ((!authorization || authorization === `Bearer ${publicKey}`) && await hasStoredSession()) {
      throw createAccountUnreachableError();
    }
    return fetch(input, init);
  };
}
