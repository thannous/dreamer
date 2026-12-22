import { getAccessToken } from '@/shared/auth/auth';
import {
  GuestSessionError,
  GuestSessionErrorCode,
  isGuestSessionError,
} from '@/shared/network/errors';
import { getGuestHeaders, invalidateGuestSession } from '@/shared/auth/guestSession';
import { fetchJSON, type HttpOptions } from '@/shared/network/http';

/**
 * Send a request with the auth headers of the current session: a user bearer token when
 * signed in, otherwise a short-lived verified guest session, renewed once when the server
 * refuses it. For callers that need a raw (e.g. streaming) fetch instead of fetchJSON.
 */
export async function withSessionHeaders<T>(
  request: (headers: Record<string, string>) => Promise<T>,
  retryGuestSession = true
): Promise<T> {
  const accessToken = await getAccessToken();
  if (accessToken) {
    return request({ Authorization: `Bearer ${accessToken}` });
  }

  const headers = await getGuestHeaders({ requireSession: true });
  try {
    return await request(headers);
  } catch (error) {
    if (retryGuestSession && error instanceof Error && isGuestSessionError(error)) {
      await invalidateGuestSession();
      const freshHeaders = await getGuestHeaders({ requireSession: true });
      try {
        return await request(freshHeaders);
      } catch (retryError) {
        if (retryError instanceof Error && isGuestSessionError(retryError)) {
          throw new GuestSessionError(
            GuestSessionErrorCode.EXPIRED,
            'guest_session_expired'
          );
        }
        throw retryError;
      }
    }
    throw error;
  }
}

/**
 * Call an application API route as the current Supabase user, or with a
 * short-lived verified guest session when no user is signed in.
 */
export async function fetchJSONWithSession<T>(
  url: string,
  options: HttpOptions & { signal?: AbortSignal },
  retryGuestSession = true
): Promise<T> {
  return withSessionHeaders(
    (headers) => fetchJSON<T>(url, { ...options, headers: { ...headers, ...options.headers } }),
    retryGuestSession
  );
}
