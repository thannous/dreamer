import type { User } from '@supabase/supabase-js';

import { getCurrentUser } from '@/shared/auth/auth';
import { isMockModeEnabled } from '@/shared/platform/env';
import { normalizeSubscriptionTier } from '@/shared/subscription/tier';
import type { PurchasePackage, SubscriptionStatus, SubscriptionTier } from '@/shared/subscription/types';

type SubscriptionStatusListener = (status: SubscriptionStatus) => void;
export type MockSubscriptionScenario = 'free' | 'monthly' | 'annual' | 'cancelled' | 'expired' | 'restore_available';
export type MockPurchaseOutcome = 'success' | 'cancelled' | 'error';

let initialized = false;
let currentStatus: SubscriptionStatus | null = null;
let currentStatusUserId: string | null = null;
let hasExplicitStatus = false;
let nextPurchase: { userId: string; outcome: MockPurchaseOutcome } | null = null;
let syncFailures: { userId: string; remaining: number } | null = null;
let annualTrialDays: number | null = null;
const operationCounts = new Map<string, { purchases: number; restores: number }>();
// A simulated store receipt is separate from locally loaded access and scoped to its owner.
const receipts = new Map<string, SubscriptionStatus>();
const DEFAULT_PLUS_PRODUCT_ID = 'mock_plus';
// A guest buys on the store's anonymous customer; the receipt joins the account that signs in next.
const GUEST_RECEIPT_OWNER = 'guest-device';
export const getGuestStoreCustomerId = async (): Promise<string> => GUEST_RECEIPT_OWNER;
type MockStoreOperationOptions = { allowAnonymous?: boolean };
const listeners = new Set<SubscriptionStatusListener>();

// Development preview only. Production uses the localized price strings returned by each store.
const mockPackages: PurchasePackage[] = [
  {
    id: 'mock_monthly',
    interval: 'monthly',
    price: 4.99,
    priceFormatted: '4,99 €',
    currency: 'EUR',
    title: 'Monthly',
    description: 'Unlock Noctalia Plus dream analysis every month.',
  },
  {
    id: 'mock_annual',
    interval: 'annual',
    price: 29.99,
    priceFormatted: '29,99 €',
    currency: 'EUR',
    title: 'Annual',
    description: 'Best value for dedicated dreamers.',
  },
];

function getDefaultStatus(): SubscriptionStatus {
  return {
    tier: 'free',
    isActive: false,
    expiryDate: null,
    productId: null,
  };
}

function mapTierFromUser(user: User | null): SubscriptionTier {
  // user_metadata is writable by the signed-in client. Only the mock profile's own users carry
  // their tier there; a real account reaching this fallback is read from app_metadata alone.
  const clientWritableTier = isMockModeEnabled() ? user?.user_metadata?.tier : undefined;
  const tier = normalizeSubscriptionTier(user?.app_metadata?.tier ?? clientWritableTier, 'free');
  if (tier === 'plus' || tier === 'guest') return tier;
  return 'free';
}

function buildStatusFromTier(tier: SubscriptionTier): SubscriptionStatus {
  const isActive = tier === 'plus';
  return {
    tier,
    isActive,
    expiryDate: null,
    productId: isActive ? currentStatus?.productId ?? DEFAULT_PLUS_PRODUCT_ID : null,
  };
}

async function syncStatusWithCurrentUser(): Promise<SubscriptionStatus> {
  const user = await getCurrentUser();
  const userId = user?.id ?? null;

  if (currentStatusUserId !== userId) {
    currentStatus = null;
    currentStatusUserId = userId;
    hasExplicitStatus = false;
    if (nextPurchase?.userId !== (userId ?? GUEST_RECEIPT_OWNER)) nextPurchase = null;
  }

  // Refresh must preserve explicit expiry/free states as well as active purchases.
  if (currentStatus && hasExplicitStatus) {
    return currentStatus;
  }

  const tier = mapTierFromUser(user);
  const nextStatus = buildStatusFromTier(tier);

  if (!currentStatus || currentStatus.tier !== tier) {
    currentStatus = nextStatus;
  } else {
    currentStatus = { ...currentStatus, ...nextStatus };
  }

  return currentStatus;
}

export async function initialize(_userId?: string | null): Promise<SubscriptionStatus> {
  initialized = true;
  if (!currentStatus) {
    currentStatus = getDefaultStatus();
  }
  const user = await getCurrentUser();
  const guestReceipt = receipts.get(GUEST_RECEIPT_OWNER);
  if (user && guestReceipt) {
    // Signing in after a guest purchase moves it onto the account, as the store's login does.
    receipts.delete(GUEST_RECEIPT_OWNER);
    receipts.set(user.id, guestReceipt);
    return setStatus(guestReceipt, user.id);
  }
  return syncStatusWithCurrentUser();
}

export function isInitialized(): boolean {
  return initialized;
}

export function getStoreMode(): string {
  return 'Mock services';
}

export async function getStatus(): Promise<SubscriptionStatus | null> {
  if (!initialized) {
    return null;
  }
  return syncStatusWithCurrentUser();
}

export async function loadOfferings(): Promise<PurchasePackage[]> {
  if (!initialized) {
    return [];
  }
  const trialDays = annualTrialDays;
  return trialDays
    ? mockPackages.map((pkg) => (pkg.interval === 'annual' ? { ...pkg, freeTrialDays: trialDays } : pkg))
    : mockPackages;
}

/** The annual offer starts with a free trial, as a store's introductory offer would, until the page reloads. */
export function offerMockFreeTrial(days = 7): void {
  annualTrialDays = days;
}

function setStatus(status: SubscriptionStatus, userId: string | null): SubscriptionStatus {
  currentStatus = status;
  currentStatusUserId = userId;
  hasExplicitStatus = true;
  emitStatus(status);
  return status;
}

function emitStatus(status: SubscriptionStatus): void {
  listeners.forEach((listener) => {
    try {
      listener(status);
    } catch {
      // Keep one QA listener from breaking the mock service.
    }
  });
}

function buildMockScenarioStatus(scenario: MockSubscriptionScenario): SubscriptionStatus {
  const now = Date.now();
  if (scenario === 'monthly') {
    return {
      tier: 'plus',
      isActive: true,
      expiryDate: new Date(now + 30 * 24 * 60 * 60 * 1000).toISOString(),
      productId: 'mock_monthly',
      willRenew: true,
    };
  }
  if (scenario === 'annual') {
    return {
      tier: 'plus',
      isActive: true,
      expiryDate: new Date(now + 365 * 24 * 60 * 60 * 1000).toISOString(),
      productId: 'mock_annual',
      willRenew: true,
    };
  }
  if (scenario === 'cancelled') {
    return {
      tier: 'plus',
      isActive: true,
      expiryDate: new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString(),
      productId: 'mock_monthly',
      willRenew: false,
    };
  }
  if (scenario === 'expired') {
    return {
      tier: 'free',
      isActive: false,
      expiryDate: new Date(now - 24 * 60 * 60 * 1000).toISOString(),
      productId: 'mock_monthly',
      willRenew: false,
    };
  }
  return getDefaultStatus();
}

export async function applyMockScenario(scenario: MockSubscriptionScenario): Promise<SubscriptionStatus> {
  const user = await getCurrentUser();
  if (!user && scenario === 'restore_available') {
    // A guest whose store account already holds a subscription (bought before a reinstall).
    initialized = true;
    receipts.set(GUEST_RECEIPT_OWNER, buildMockScenarioStatus('monthly'));
    return setStatus(buildMockScenarioStatus(scenario), null);
  }
  if (!user) throw new Error('auth_required');
  initialized = true;
  const status = buildMockScenarioStatus(scenario);
  if (scenario === 'free') receipts.delete(user.id);
  else receipts.set(user.id, scenario === 'restore_available' ? buildMockScenarioStatus('monthly') : status);
  return setStatus(status, user.id);
}

export async function setNextMockPurchaseOutcome(outcome: MockPurchaseOutcome): Promise<void> {
  const user = await getCurrentUser();
  nextPurchase = { userId: user?.id ?? GUEST_RECEIPT_OWNER, outcome };
}

/** Fail convergence and its automatic retry, then allow the explicit retry. */
export async function delayMockSubscriptionActivation(): Promise<void> {
  const user = await getCurrentUser();
  if (!user) throw new Error('auth_required');
  syncFailures = { userId: user.id, remaining: 2 };
}

export function simulateMockSubscriptionSync(source: string, userId?: string): void {
  if (!['purchase', 'restore', 'manual_refresh'].includes(source)) return;
  if (!syncFailures || syncFailures.userId !== userId || syncFailures.remaining === 0) return;
  syncFailures.remaining -= 1;
  throw new Error('NETWORK_ERROR');
}

export function getMockBillingOperationCounts(userId?: string) {
  return (userId && operationCounts.get(userId)) || { purchases: 0, restores: 0 };
}

export async function purchasePackage(id: string, options?: MockStoreOperationOptions): Promise<SubscriptionStatus> {
  if (!initialized) {
    throw new Error('Purchases not initialized');
  }
  const pkg = mockPackages.find((item) => item.id === id);
  if (!pkg) throw new Error('ITEM_UNAVAILABLE');
  const user = await getCurrentUser();
  if (!user && !options?.allowAnonymous) throw new Error('auth_required');
  const owner = user?.id ?? GUEST_RECEIPT_OWNER;
  const counts = getMockBillingOperationCounts(owner);
  operationCounts.set(owner, { ...counts, purchases: counts.purchases + 1 });
  const outcome = nextPurchase?.userId === owner ? nextPurchase.outcome : 'success';
  nextPurchase = null;
  if (outcome === 'cancelled') {
    throw Object.assign(new Error('Purchase cancelled'), { userCancelled: true });
  }
  if (outcome === 'error') throw new Error('NETWORK_ERROR');
  const status = buildMockScenarioStatus(pkg.interval === 'annual' ? 'annual' : 'monthly');
  receipts.set(owner, status);
  return setStatus(status, user?.id ?? null);
}

export async function restorePurchases(options?: MockStoreOperationOptions): Promise<SubscriptionStatus> {
  if (!initialized) {
    throw new Error('Purchases not initialized');
  }
  const user = await getCurrentUser();
  if (!user && !options?.allowAnonymous) throw new Error('auth_required');
  const owner = user?.id ?? GUEST_RECEIPT_OWNER;
  const counts = getMockBillingOperationCounts(owner);
  operationCounts.set(owner, { ...counts, restores: counts.restores + 1 });
  const receipt = receipts.get(owner);
  return receipt ? setStatus(receipt, user?.id ?? null) : syncStatusWithCurrentUser();
}

export async function refreshStatus(): Promise<SubscriptionStatus> {
  if (!initialized) {
    throw new Error('Purchases not initialized');
  }
  return syncStatusWithCurrentUser();
}

export async function openManagement(userId?: string | null): Promise<SubscriptionStatus> {
  return initialized ? syncStatusWithCurrentUser() : initialize(userId);
}

export async function syncPurchases(): Promise<void> {
  return;
}

export function addStatusUpdateListener(_listener: SubscriptionStatusListener): () => void {
  listeners.add(_listener);
  return () => {
    listeners.delete(_listener);
  };
}

export async function logOutUser(): Promise<void> {
  initialized = false;
  currentStatus = null;
  currentStatusUserId = null;
  hasExplicitStatus = false;
  nextPurchase = null;
  syncFailures = null;
  listeners.clear();
}
