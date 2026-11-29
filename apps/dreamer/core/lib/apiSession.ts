import { getAccessToken } from '@/shared/auth/auth';
import {
  GuestSessionError,
  GuestSessionErrorCode,
  isGuestSessionError,
} from '@/shared/network/errors';
import { getGuestHeaders, invalidateGuestSession } from '@/shared/auth/guestSession';
import { fetchJSON, type HttpOptions } from '@/shared/network/http';

/**
 * Call an application API route as the current Supabase user, or with a
 * short-lived verified guest session when no user is signed in.
 */
/**
 * Resolve the auth headers fetchJSONWithSession would send: a user bearer
 * token when signed in, otherwise verified guest-session headers. For callers
 * that need a raw (e.g. streaming) fetch instead of fetchJSON.
 */
export async function getSessionAuthHeaders(): Promise<Record<string, string>> {
  const accessToken = await getAccessToken();
  if (accessToken) {
    return { Authorization: `Bearer ${accessToken}` };
  }
  return getGuestHeaders({ requireSession: true });
}

export async function fetchJSONWithSession<T>(
  url: string,
  options: HttpOptions & { signal?: AbortSignal },
  retryGuestSession = true
): Promise<T> {
  const accessToken = await getAccessToken();
  if (accessToken) {
    return fetchJSON<T>(url, {
      ...options,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...options.headers,
      },
    });
  }

  const requestWithHeaders = (headers: Record<string, string>) =>
    fetchJSON<T>(url, { ...options, headers: { ...headers, ...options.headers } });

  const headers = await getGuestHeaders({ requireSession: true });
  try {
    return await requestWithHeaders(headers);
  } catch (error) {
    if (retryGuestSession && error instanceof Error && isGuestSessionError(error)) {
      await invalidateGuestSession();
      const freshHeaders = await getGuestHeaders({ requireSession: true });
      try {
        return await requestWithHeaders(freshHeaders);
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
