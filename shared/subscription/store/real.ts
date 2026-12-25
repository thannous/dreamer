import Constants from 'expo-constants';
import { Linking, Platform } from 'react-native';
import Purchases, { CustomerInfo, LOG_LEVEL, PurchasesPackage } from 'react-native-purchases';

import {
  mapPackage as mapPackagePure,
  mapStatus as mapStatusPure,
  type CustomerInfoLike,
} from '@/shared/subscription/revenuecat';
import { getExpoPublicEnvValue } from '@/shared/platform/env';
import { createScopedLogger } from '@/shared/platform/logger';

import type { PurchasePackage, SubscriptionStatus } from '@/shared/subscription/types';

const log = createScopedLogger('[RevenueCat]');

type InternalPackage = {
  id: string;
  pkg: PurchasesPackage;
  mapped: PurchasePackage;
};

type SubscriptionStatusListener = (status: SubscriptionStatus) => void;

type GlobalPurchasesState = {
  configured: boolean;
  apiKey: string | null;
  userId: string | null;
};

const RC_GLOBAL_KEY = '__dreamerPurchases';
const globalAny = globalThis as typeof globalThis & { [RC_GLOBAL_KEY]?: GlobalPurchasesState };
if (!globalAny[RC_GLOBAL_KEY]) {
  // Persist across Fast Refresh to avoid duplicate configure warnings
  globalAny[RC_GLOBAL_KEY] = { configured: false, apiKey: null, userId: null };
}
const persistedState = globalAny[RC_GLOBAL_KEY]!;

let ensureConfiguredQueue: Promise<void> = Promise.resolve();
let cachedPackages: InternalPackage[] = [];
// Keep a live listener-driven cache up to date with RevenueCat (source of truth)
let customerInfoListener: ((info: CustomerInfo) => void) | null = null;

// The SDK logs a refresh that failed or timed out at error level even when it keeps its cached
// data (« … Keeping cached configuration. ») and tries again by itself. Only that refresh is a
// warning, so a development build on a slow connection raises no red box. A purchase, restore or
// uncached fetch that fails has nothing behind it: it stays an error, logged in production too.
const CACHE_BACKED_SDK_LOG = /keeping cached/i;

function forwardSdkLog(level: LOG_LEVEL, message: string): void {
  if (level === LOG_LEVEL.ERROR && !CACHE_BACKED_SDK_LOG.test(message)) log.error(message);
  else if (level === LOG_LEVEL.ERROR || level === LOG_LEVEL.WARN) log.warn(message);
  else log.debug(message);
}

function isAnonymousAppUserId(appUserId: string | null | undefined): boolean {
  return typeof appUserId === 'string' && appUserId.startsWith('$RCAnonymousID:');
}

function resetCachedState(): void {
  cachedPackages = [];
}

function resolveApiKey(): string | null {
  const extra = (Constants?.expoConfig as any)?.extra ?? {};

  if (Platform.OS === 'android') {
    const key = getExpoPublicEnvValue('EXPO_PUBLIC_REVENUECAT_ANDROID_KEY') ?? null;
    if (__DEV__) {
      // En dev on ne veut pas retomber sur la clé extra (qui est celle du Play Store) si l'env est chargé.
      const masked = key ? `${key.slice(0, 6)}…${key.slice(-4)}` : null;
      log.debug('env android key', masked);
      if (!key) {
        log.warn('No env android key found, fallback to extra');
        const extraKey = extra.revenuecatAndroidKey as string | undefined;
        const extraMasked = extraKey ? `${extraKey.slice(0, 6)}…${extraKey.slice(-4)}` : null;
        log.debug('extra android key', extraMasked);
      }
      return key ?? extra.revenuecatAndroidKey ?? null;
    }
    return key ?? extra.revenuecatAndroidKey ?? null;
  }
  if (Platform.OS === 'ios') {
    return getExpoPublicEnvValue('EXPO_PUBLIC_REVENUECAT_IOS_KEY') ?? extra.revenuecatIosKey ?? null;
  }
  return getExpoPublicEnvValue('EXPO_PUBLIC_REVENUECAT_WEB_KEY') ?? extra.revenuecatWebKey ?? null;
}

export function getStoreMode(): string {
  const apiKey = resolveApiKey();
  if (!apiKey) return 'No store key';
  if (apiKey.startsWith('test_')) return 'RevenueCat Test Store';
  if (apiKey.startsWith('goog_')) return 'Google Play';
  if (apiKey.startsWith('appl_')) return 'Apple App Store';
  if (apiKey.startsWith('rcb_')) return 'RevenueCat Web Billing';
  return 'Custom store';
}

async function ensureConfigured(userId?: string | null): Promise<void> {
  const normalizedUserId = userId ?? null;
  const run = ensureConfiguredQueue.then(() => ensureConfiguredImpl(normalizedUserId));
  ensureConfiguredQueue = run.catch(() => {});
  return run;
}

async function ensureConfiguredImpl(normalizedUserId: string | null): Promise<void> {
  const apiKey = resolveApiKey();
  if (!apiKey) {
    log.error('Missing API key for platform', Platform.OS);
    throw new Error('Missing RevenueCat API key');
  }

  const sameConfig = persistedState.configured && persistedState.apiKey === apiKey;

  // Best practice: start anonymous, then link authenticated users via logIn/logOut.
  // This prevents orphaning purchases that happened before sign-in and makes webhook `app_user_id` mapping reliable.
  if (!sameConfig) {
    // Set first: configure installs the SDK's own handler only when none is set.
    Purchases.setLogHandler(forwardSdkLog);
    Purchases.configure({ apiKey });

    // Subscribe once to live customer info updates so the app UI reflects
    // RevenueCat changes immediately (e.g., purchases on another device).
    if (!customerInfoListener) {
      customerInfoListener = (info: CustomerInfo) => {
        void mapStatus(info);
      };
      Purchases.addCustomerInfoUpdateListener(customerInfoListener);
    }

    persistedState.configured = true;
    persistedState.apiKey = apiKey;
    persistedState.userId = null;
    resetCachedState();
  }

  if (normalizedUserId) {
    if (persistedState.userId !== normalizedUserId) {
      await Purchases.logIn(normalizedUserId);
      persistedState.userId = normalizedUserId;
      resetCachedState();
      if (__DEV__) {
        try {
          const appUserId = await Purchases.getAppUserID();
          const isAnonymous = await Purchases.isAnonymous();
          const customerInfo = await Purchases.getCustomerInfo();
          const status = mapStatus(customerInfo);
          log.debug('Logged in', {
            userId: normalizedUserId,
            platform: Platform.OS,
            appUserId,
            isAnonymous,
            subscription: {
              tier: status.tier,
              isActive: status.isActive,
              expiryDate: status.expiryDate,
              productId: status.productId,
            },
          });
        } catch {
          // ignore
        }
      }
    }
    return;
  }

  if (persistedState.userId !== null) {
    await Purchases.logOut();
    persistedState.userId = null;
    resetCachedState();
    if (__DEV__) {
      try {
        const appUserId = await Purchases.getAppUserID();
        const isAnonymous = await Purchases.isAnonymous();
        const customerInfo = await Purchases.getCustomerInfo();
        const status = mapStatus(customerInfo);
        log.debug('Logged out', {
          platform: Platform.OS,
          appUserId,
          isAnonymous,
          subscription: {
            tier: status.tier,
            isActive: status.isActive,
            expiryDate: status.expiryDate,
            productId: status.productId,
          },
        });
      } catch {
        // ignore
      }
    }
  }
}

/**
 * A guest buys and restores on the store's anonymous customer: App Review 5.1.1(v) does not
 * allow asking for an account first. The account without an email is made after the store
 * confirms, and signing it in moves the purchase onto it (see `ensureConfiguredImpl`).
 */
export type StoreOperationOptions = { allowAnonymous?: boolean };

async function assertIdentifiedUser(options?: StoreOperationOptions): Promise<void> {
  if (!persistedState.configured) {
    throw new Error('Purchases not initialized');
  }
  if (options?.allowAnonymous && persistedState.userId === null) {
    // A lost session can leave the SDK on the account it last knew: a guest never buys on it.
    if (!(await Purchases.isAnonymous())) {
      await Purchases.logOut();
      resetCachedState();
    }
    return;
  }
  if (!persistedState.userId) {
    throw new Error('Purchases user not identified');
  }
  const appUserId = await Purchases.getAppUserID();
  const isAnonymous = await Purchases.isAnonymous();
  if (isAnonymous || isAnonymousAppUserId(appUserId)) {
    throw new Error('Purchases user not identified');
  }
}

// Use pure functions from ../revenuecat.ts for mapping
function mapStatus(info: CustomerInfo | null): SubscriptionStatus {
  const status = mapStatusPure(info as CustomerInfoLike);
  const deviceStore = Platform.OS === 'ios' ? 'APP_STORE' : Platform.OS === 'android' ? 'PLAY_STORE' : 'RC_BILLING';
  const testStore = getStoreMode() === 'RevenueCat Test Store';
  const receiptKeys = Object.values(info?.subscriptionsByProductIdentifier ?? {}).flatMap(subscription => {
    if (!subscription.isActive || (subscription.store !== deviceStore && !testStore)) return [];
    const identity = subscription.originalPurchaseDate
      ? [subscription.productIdentifier, subscription.originalPurchaseDate]
      : subscription.storeTransactionId;
    return identity ? [JSON.stringify([subscription.store, subscription.isSandbox, identity])] : [];
  });
  return receiptKeys.length ? { ...status, deviceStoreReceipts: receiptKeys } : status;
}

export async function getGuestStoreCustomerId(): Promise<string> {
  await assertIdentifiedUser({ allowAnonymous: true });
  return Purchases.getAppUserID();
}

function mapPackage(pkg: PurchasesPackage): InternalPackage {
  const mapped = mapPackagePure({
    identifier: pkg.identifier,
    packageType: pkg.packageType,
    product: pkg.product,
  });
  return { id: pkg.identifier, pkg, mapped };
}

async function fetchStatus(): Promise<SubscriptionStatus> {
  const info = await Purchases.getCustomerInfo();
  const status = mapStatus(info);
  return status;
}

async function fetchPackages(): Promise<InternalPackage[]> {
  const offerings = await Purchases.getOfferings();
  const current = offerings.current;
  if (!current || !current.availablePackages?.length) {
    cachedPackages = [];
    return cachedPackages;
  }
  cachedPackages = current.availablePackages.map(mapPackage);
  return cachedPackages;
}

export async function initialize(userId?: string | null): Promise<SubscriptionStatus> {
  await ensureConfigured(userId);
  return fetchStatus();
}

export function isInitialized(): boolean {
  return persistedState.configured;
}

export async function refreshStatus(): Promise<SubscriptionStatus> {
  if (!persistedState.configured) {
    throw new Error('Purchases not initialized');
  }
  Purchases.invalidateCustomerInfoCache();
  return fetchStatus();
}

export async function getStatus(): Promise<SubscriptionStatus | null> {
  if (!persistedState.configured) {
    return null;
  }

  // Always fetch from RevenueCat (source of truth) to avoid stale states.
  return fetchStatus();
}

export async function loadOfferings(): Promise<PurchasePackage[]> {
  if (!persistedState.configured) {
    return [];
  }
  if (!cachedPackages.length) {
    await fetchPackages();
  }
  return cachedPackages.map((item) => item.mapped);
}

function findInternalPackage(id: string): InternalPackage | undefined {
  return cachedPackages.find((item) => item.id === id);
}

export async function syncPurchases(): Promise<void> {
  if (!persistedState.configured) {
    throw new Error('Purchases not initialized');
  }
  await Purchases.syncPurchases();
  Purchases.invalidateCustomerInfoCache();
}

export function addStatusUpdateListener(listener: SubscriptionStatusListener): () => void {
  if (!persistedState.configured) {
    return () => {};
  }

  const customerInfoListener = (info: CustomerInfo) => {
    listener(mapStatus(info));
  };

  try {
    Purchases.addCustomerInfoUpdateListener(customerInfoListener);
  } catch (err) {
    if (__DEV__) {
      log.warn('Failed to attach customer info listener', err);
    }
    return () => {};
  }

  return () => {
    try {
      Purchases.removeCustomerInfoUpdateListener(customerInfoListener);
    } catch (err) {
      if (__DEV__) {
        log.warn('Failed to remove customer info listener', err);
      }
    }
  };
}

export async function purchasePackage(id: string, options?: StoreOperationOptions): Promise<SubscriptionStatus> {
  if (!persistedState.configured) {
    throw new Error('Purchases not initialized');
  }
  await assertIdentifiedUser(options);
  let internal = findInternalPackage(id);
  if (!internal) {
    await fetchPackages();
    internal = findInternalPackage(id);
  }
  if (!internal) {
    throw new Error('Package not found');
  }
  const { customerInfo, productIdentifier } = await Purchases.purchasePackage(internal.pkg);
  const status = mapStatus(customerInfo);
  // Only an actual purchase returning a live entitlement counts. This path is
  // never taken on restore, a cancelled purchase or an existing session refresh.
  const transaction = customerInfo?.subscriptionsByProductIdentifier?.[productIdentifier];
  const store = Platform.OS === 'ios' ? 'APP_STORE' : 'PLAY_STORE';
  if (process.env.EXPO_PUBLIC_FIRST_WEEK_ENABLED === 'true' && status.isActive && status.tier === 'plus' &&
      transaction?.isActive && transaction.isSandbox === false && transaction.store === store &&
      getStoreMode() !== 'RevenueCat Test Store') {
    void import('@/shared/analytics/firstWeek').then(({ countFirstWeek }) => countFirstWeek('plus')).catch(() => undefined);
  }
  return status;
}

export async function restorePurchases(options?: StoreOperationOptions): Promise<SubscriptionStatus> {
  if (!persistedState.configured) {
    throw new Error('Purchases not initialized');
  }
  await assertIdentifiedUser(options);
  const info = await Purchases.restorePurchases();
  const status = mapStatus(info);
  return status;
}

// Google Play lists the signed-in account's subscriptions here when RevenueCat has no management URL.
const PLAY_SUBSCRIPTIONS_URL = 'https://play.google.com/store/account/subscriptions';

/**
 * Opens subscription management in the store that owns the subscription. RevenueCat's
 * management URL names that store (App Store, Google Play or web billing); App Store
 * subscriptions on iOS get the in-app sheet instead.
 */
export async function openManagement(userId?: string | null): Promise<SubscriptionStatus> {
  if (!persistedState.configured) {
    await ensureConfigured(userId);
  }
  const { managementURL } = await Purchases.getCustomerInfo();
  const isAppStoreUrl = !managementURL || managementURL.startsWith('https://apps.apple.com/');
  if (Platform.OS === 'ios' && isAppStoreUrl) {
    await Purchases.showManageSubscriptions();
  } else {
    await Linking.openURL(managementURL ?? PLAY_SUBSCRIPTIONS_URL);
  }
  return refreshStatus();
}

export async function logOutUser(): Promise<void> {
  if (!persistedState.configured) {
    persistedState.userId = null;
    resetCachedState();
    return;
  }
  await Purchases.logOut();
  persistedState.userId = null;
  resetCachedState();
}
