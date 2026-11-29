import { getApiBaseUrl } from '@/shared/network/config';
import { isLocalDevelopmentBackend } from '@/apps/dreamer/core/qa/devLocalBackend';
import { assertGuestQaLocalStateReady, prepareGuestQaLocalState } from '@/apps/dreamer/core/qa/guestQaLocalState';
import { getGuestHeaders } from '@/shared/auth/guestSession';
import { fetchJSON } from '@/shared/network/http';
import { NETWORK_REQUEST_POLICIES } from '@/shared/network/networkPolicy';
import { quotaService } from '@/apps/dreamer/features/quota/service';

/**
 * « Nouvel invité » on the local development backend: the server forgets what
 * this guest device used (analyses, exchanges, illustrations, AI windows), then
 * the device clears its own guest counters, session and onboarding. The guest
 * journal must already be empty, so no dream is lost (the QA passport's rule).
 */
export async function startNewLocalGuest(): Promise<void> {
  if (!isLocalDevelopmentBackend()) {
    throw new Error('The guest reset exists only on the local development backend');
  }
  await assertGuestQaLocalStateReady();
  const headers = await getGuestHeaders({ requireSession: true });
  await fetchJSON(`${getApiBaseUrl()}/dev-local/guest-reset`, {
    method: 'POST',
    headers,
    body: {},
    ...NETWORK_REQUEST_POLICIES.guestQaCommand,
  });
  await prepareGuestQaLocalState();
  // Still a guest, so no sign-in change empties the quota caches: drop the spent status.
  quotaService.invalidateAll();
  // The new guest opens its session now, as a first launch does: until then its quota
  // would read as unavailable. Then every quota reader fetches the new guest's.
  await getGuestHeaders({ requireSession: true });
  quotaService.invalidate(null);
}
