import type {
  RevenueCatEntitlementLookupById,
  RevenueCatV2CustomerResponse,
} from '../api/lib/revenuecatSubscriber.ts';
import { buildSubscriptionSnapshotFromCustomer, type SubscriptionSnapshot } from '../api/lib/subscriptionState.ts';
import { RevenueCatHttpError } from '../api/services/revenuecat.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isTransferEvent = (event: unknown): event is Record<string, unknown> =>
  (event as { type?: unknown } | null | undefined)?.type === 'TRANSFER';

const accountIds = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value])
    .filter((id): id is string => typeof id === 'string')
    .map((id) => id.trim())
    .filter((id) => UUID.test(id));

/** The accounts a transfer names, the ones that give the purchase away first. */
export function transferredAccounts(event: Record<string, unknown>): { userId: string; receives: boolean }[] {
  const to = new Set([...accountIds(event.transferred_to), ...accountIds(event.transferred_to_app_user_id)]);
  const from = new Set([...accountIds(event.transferred_from), ...accountIds(event.transferred_from_app_user_id)]);
  return [
    ...[...from].filter((id) => !to.has(id)).map((userId) => ({ userId, receives: false })),
    ...[...to].map((userId) => ({ userId, receives: true })),
  ];
}

type TransferDependencies = {
  accountExists: (userId: string) => Promise<boolean>;
  fetchCustomer: (appUserId: string) => Promise<RevenueCatV2CustomerResponse>;
  entitlementLookup: RevenueCatEntitlementLookupById | null;
  apply: (userId: string, snapshot: SubscriptionSnapshot) => Promise<unknown>;
  nowMs: number;
};

/**
 * A transfer moves a purchase from one customer to another. Unlike any other event
 * it names two customers, so each account gets the state of its own: the state of
 * the customer that gave the purchase away must never reach the one that received it.
 *
 * Accounts that no longer exist are passed over. `complete` is false when an account
 * could not be checked: the others are still up to date, and the event must come again.
 */
export async function applyTransfer(
  event: Record<string, unknown>,
  deps: TransferDependencies,
): Promise<{ complete: boolean; applied: number }> {
  let complete = true;
  let applied = 0;
  for (const { userId, receives } of transferredAccounts(event)) {
    try {
      if (!await deps.accountExists(userId)) continue;
      const customer = await deps.fetchCustomer(userId).catch((error) => {
        // A customer that gave everything away can be gone. One that has just received a
        // purchase cannot: RevenueCat is not up to date yet.
        if (!receives && error instanceof RevenueCatHttpError && error.status === 404) return null;
        throw error;
      });
      const snapshot = buildSubscriptionSnapshotFromCustomer(customer, deps.nowMs, deps.entitlementLookup ?? undefined);
      if (snapshot) {
        await deps.apply(userId, snapshot);
        applied += 1;
      } else if (!deps.entitlementLookup) {
        // Something is active, but its name could not be read.
        complete = false;
      }
    } catch (error) {
      console.warn('[revenuecat-webhook] Transferred account could not be updated', {
        userId, receives, message: (error as Error)?.message ?? String(error),
      });
      complete = false;
    }
  }
  return { complete, applied };
}
