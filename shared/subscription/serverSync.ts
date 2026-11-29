import { getApiBaseUrl } from '@/shared/network/config';
import { fetchJSON } from '@/shared/network/http';
import { NETWORK_REQUEST_POLICIES } from '@/shared/network/networkPolicy';

export type SubscriptionSyncResponse = {
  ok: boolean;
  tier: 'free' | 'plus';
  isActive: boolean;
  version: number;
  updated?: boolean;
  skipped?: boolean;
  changed: boolean;
  outcome?: string;
  sourceUpdatedAt?: string | null;
  requestedSource?: string;
};

export async function syncSubscriptionFromServer(source: string = 'app_launch'): Promise<SubscriptionSyncResponse> {
  const base = getApiBaseUrl();
  return fetchJSON<SubscriptionSyncResponse>(`${base}/subscription/refresh`, {
    method: 'POST',
    body: { source },
    ...NETWORK_REQUEST_POLICIES.subscriptionRefresh,
    idempotent: true, // Reconcile current server entitlement; never purchase.
  });
}
