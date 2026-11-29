import { requestAppleAuthorizationCode, signOut } from '@/shared/auth/auth';
import { getApiBaseUrl } from '@/shared/network/config';
import { fetchJSON } from '@/shared/network/http';
import { NETWORK_REQUEST_POLICIES } from '@/shared/network/networkPolicy';

export type AccountDeletionResponse = {
  deleted: boolean;
};

/** The server's answer for an Apple account whose sign-in token was never kept. */
const APPLE_AUTHORIZATION_REQUIRED = 'apple_authorization_required';

function deleteAccount(body?: { appleAuthorizationCode: string }): Promise<AccountDeletionResponse> {
  return fetchJSON<AccountDeletionResponse>(`${getApiBaseUrl()}/account`, {
    method: 'DELETE',
    ...(body ? { body } : {}),
    ...NETWORK_REQUEST_POLICIES.accountDeletion,
  });
}

/**
 * Asks the backend to permanently delete the authenticated account and all
 * associated personal data (dreams, chat history, quota usage, generated
 * images, subscription state). fetchJSON attaches the current session token;
 * the backend identifies the user from the JWT only.
 *
 * Apple requires the account's Sign in with Apple token to be revoked. When the
 * server kept none at sign-in, Apple is asked once more on this iPhone and the
 * server revokes the token from that fresh authorization before deleting.
 */
export async function requestAccountDeletion(): Promise<AccountDeletionResponse> {
  try {
    return await deleteAccount();
  } catch (error) {
    // fetchJSON's HttpError keeps the parsed answer in `body`.
    if ((error as { body?: { code?: unknown } } | null)?.body?.code !== APPLE_AUTHORIZATION_REQUIRED) throw error;
    const authorizationCode = await requestAppleAuthorizationCode();
    if (!authorizationCode) throw error;
    return deleteAccount({ appleAuthorizationCode: authorizationCode });
  }
}

/**
 * Local end of a confirmed server-side deletion: lets the app drop what it keeps on the
 * device for that account, then signs the device out (AuthContext then routes back to
 * the auth screen). Dreamer passes its Journal cleanup (apps/dreamer/features/journal/accountCleanup.ts).
 * The cleanup is best-effort; sign-out failures still surface.
 */
export async function finalizeAccountDeletion(
  deletedUserId: string,
  forgetLocalData?: (deletedUserId: string) => Promise<void>,
): Promise<void> {
  try {
    // Auth may already be invalidated by the server-side deletion: the cleanup gets the
    // identity the caller captured before it submitted the request.
    await forgetLocalData?.(deletedUserId);
  } catch {
    // The account is already deleted; what stays is scoped to it and never transferred.
  }
  await signOut();
}
