import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { User } from '@supabase/supabase-js';
import { useAuth } from '@/shared/auth/AuthContext';
import { useAppState } from '@/shared/platform/useAppState';
import { createSilentAccount } from '@/shared/auth/auth';
import {
  carryGuestOnboardingToNextAccount,
  clearGuestPurchaseAttempt,
  clearGuestPurchasePending,
  handGuestPurchaseOutcomeToPaywall,
  isGuestPurchaseEnabled,
  isSilentAccountAvailable,
  markGuestPurchasePending,
  readGuestPurchaseAttempt,
  readGuestPurchasePending,
  readSilentPlusHandover,
  saveGuestPurchaseAttempt,
  setSilentPlusHandover,
  takeGuestPurchaseOutcome,
  type GuestPurchaseKind,
} from '@/shared/subscription/guestPurchase';
import { isSilentAccount } from '@/shared/subscription/silentAccount';
import { normalizeSubscriptionTier } from '@/shared/subscription/tier';
import { isEntitlementExpired } from '@/shared/subscription/revenuecat';
import { isUserCancelledError as isSharedUserCancelledError, type RevenueCatLikeError } from '@/shared/subscription/errors';
import type { PurchasePackage, SubscriptionStatus } from '@/shared/subscription/types';
import { adoptSilentAccountGuestImages } from '@/shared/subscription/silentAccountMedia';
import {
  getGuestStoreCustomerId,
  initializeSubscription,
  isMockSubscriptionService,
  isSubscriptionInitialized,
  isSubscriptionStoreUnavailable,
  loadSubscriptionPackages,
  purchaseSubscriptionPackage,
  refreshSubscriptionStatus,
  restoreSubscriptionPurchases,
  syncSubscriptionPurchases,
} from '@/shared/subscription/store';
import { syncSubscriptionFromServer, type SubscriptionSyncResponse } from '@/shared/subscription/serverSync';
import { simulateMockSubscriptionSync } from '@/shared/subscription/store/mock';
import { useSubscriptionCustomerInfoListener } from './useSubscriptionCustomerInfoListener';
import { useSubscriptionExpiryTimer } from './useSubscriptionExpiryTimer';
import { useSubscriptionMonitor } from './useSubscriptionMonitor';

type RevenueCatError = RevenueCatLikeError;

/**
 * How long to wait before each automatic attempt to confirm a paid receipt the
 * server has not acknowledged yet. About nine minutes in all; after that the
 * next foreground, the paywall's retry button or a restart takes over.
 */
export const ACTIVATION_RETRY_DELAYS_MS = [5_000, 15_000, 30_000, 60_000, 120_000, 300_000] as const;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isUserCancelledError(e: unknown): boolean {
  if (__DEV__ && typeof e === 'object' && e !== null) {
    const error = e as RevenueCatError;
    console.log('[useSubscription] isUserCancelledError checking:', {
      userCancelled: error.userCancelled,
      code: error.code,
      message: error.message?.substring(0, 100),
    });
  }
  return isSharedUserCancelledError(e);
}

function formatError(e: unknown): Error {
  if (e instanceof Error) {
    const msg = e.message.toLowerCase();
    const error = e as RevenueCatError;

    // Network error
    if (msg.includes('network_error') || msg.includes('networkerror')) {
      return new Error('subscription.error.network');
    }

    // Product not available (ITEM_UNAVAILABLE) - Play Store error
    if (msg.includes('item_unavailable') ||
        msg.includes('productnotavailableforpurchase')) {
      return new Error('subscription.error.item_unavailable');
    }

    // Store/billing not available
    if (msg.includes('billing_unavailable') ||
        msg.includes('service_unavailable')) {
      return new Error('subscription.error.store_unavailable');
    }

    if (
      error.code === 'RECEIPT_ALREADY_IN_USE' ||
      error.code === 'ReceiptAlreadyInUseError' ||
      error.code === 'RECEIPT_IN_USE' ||
      msg.includes('receipt_already_in_use') ||
      msg.includes('receipt already in use')
    ) {
      return new Error('subscription.error.receipt_already_in_use');
    }

    // Generic purchase error
    if (msg.includes('purchaseerror') && !msg.includes('cancelled')) {
      return new Error('subscription.error.purchase_failed');
    }

    // SDK not initialized
    if (msg.includes('purchases not initialized')) {
      return new Error('subscription.error.not_initialized');
    }

    // The store took the payment; the account it belongs to could not be made yet.
    if (msg.includes('silent_account_failed')) {
      return new Error('subscription.error.account_setup');
    }

    if (msg.includes('user not identified') || msg.includes('not logged in')) {
      return new Error('subscription.error.not_logged_in');
    }

    return e;
  }
  return new Error('subscription.error.unknown');
}

export type UseSubscriptionOptions = {
  loadPackages?: boolean;
  /**
   * Called once the server has confirmed a change of access, with the refreshed user.
   * Dreamer invalidates its dream quotas there; pass a stable function.
   */
  onAccessConfirmed?: (user: User | null) => void;
};

type SubscriptionOperationResult = SubscriptionStatus & { serverConfirmed: boolean; storeActive: boolean };

function isConfirmed(result: SubscriptionSyncResponse | null): result is SubscriptionSyncResponse {
  return result?.ok === true && result.outcome !== 'unknown_entitlement' && result.outcome !== 'stale'
    && ((result.tier === 'plus' && result.isActive === true) || (result.tier === 'free' && result.isActive === false));
}

function getSubscriptionVersion(user: User | null): number | null {
  const raw = user?.app_metadata?.subscription_version;
  if (typeof raw !== 'number' && (typeof raw !== 'string' || !raw.trim())) return null;
  const version = Number(raw);
  return Number.isFinite(version) ? version : null;
}

export function useSubscriptionInternal(options?: UseSubscriptionOptions) {
  const { user, sessionReady, sessionGeneration, isCurrentSession, refreshUser, setUserTierLocally } = useAuth();
  const userId = user?.id ?? null;
  const sessionKey = `${sessionGeneration}:${userId ?? ''}`;
  const [stateSession, setStateSession] = useState(sessionKey);
  const [status, setStatus] = useState<SubscriptionStatus | null>(null);
  const [packages, setPackages] = useState<PurchasePackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [activationPending, setActivationPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  // Whether a guest can buy here: the server must be able to make the silent account first.
  const [guestStoreReady, setGuestStoreReady] = useState(false);
  const silentAccount = isSilentAccount(user);
  const shouldLoadPackages = options?.loadPackages === true;
  const onAccessConfirmed = options?.onAccessConfirmed;
  const isMockMode = isMockSubscriptionService;
  const appMetadataTier = normalizeSubscriptionTier(user?.app_metadata?.tier, 'free');

  // Discard the old view before a consumer renders under the next account.
  if (stateSession !== sessionKey) {
    setStateSession(sessionKey);
    setStatus(null);
    setPackages([]);
    setLoading(true);
    setProcessing(false);
    setRefreshing(false);
    setActivationPending(false);
    setError(null);
    setGuestStoreReady(false);
  }

  const mounted = useRef(false);
  const initializing = useRef(true);
  const storeLoginReady = useRef(false);
  const lastSyncAttempt = useRef<{ at: number } | null>(null);
  const expiredExpiryKey = useRef<string | null>(null);
  const storeOperation = useRef({ running: false, pending: false, refreshes: 0, observationVersion: 0 });
  const customerInfoRead = useRef<Promise<SubscriptionStatus | null> | null>(null);

  useLayoutEffect(() => {
    mounted.current = true;
    initializing.current = true;
    storeLoginReady.current = false;
    lastSyncAttempt.current = null;
    expiredExpiryKey.current = null;
    storeOperation.current = { running: false, pending: false, refreshes: 0, observationVersion: 0 };
    customerInfoRead.current = null;
    return () => { mounted.current = false; };
  }, [sessionKey]);

  const isSessionCurrent = useCallback(() => mounted.current && isCurrentSession(userId, sessionGeneration),
    [isCurrentSession, sessionGeneration, userId]);
  const canObserveStore = useCallback(() => {
    const { running, pending, refreshes } = storeOperation.current;
    return isSessionCurrent() && !running && !pending && refreshes === 0;
  }, [isSessionCurrent]);
  const captureStoreRead = useCallback(() => {
    const { observationVersion } = storeOperation.current;
    return () => canObserveStore() && storeOperation.current.observationVersion === observationVersion;
  }, [canObserveStore]);
  const invalidateStoreReads = useCallback(() => {
    storeOperation.current.observationVersion++;
    customerInfoRead.current = null;
  }, []);
  const assertSession = useCallback(() => {
    if (!isSessionCurrent()) throw new Error('subscription_session_changed');
  }, [isSessionCurrent]);
  const clearError = useCallback(() => { if (isSessionCurrent()) setError(null); }, [isSessionCurrent]);

  const setPending = useCallback((pending: boolean) => {
    if (!isSessionCurrent()) return;
    storeOperation.current.pending = pending;
    setActivationPending(pending);
  }, [isSessionCurrent]);

  const applyCache = useCallback((next: SubscriptionStatus, version?: number | null) => {
    if (!isSessionCurrent()) return;
    setUserTierLocally({
      tier: next.tier,
      version,
      isActive: next.isActive,
      productId: next.productId ?? null,
      source: 'subscription_refresh',
    }, { userId, generation: sessionGeneration });
  }, [isSessionCurrent, sessionGeneration, setUserTierLocally, userId]);

  const waitForVersion = useCallback(async (targetVersion: number) => {
    const currentVersion = getSubscriptionVersion(user);
    if (currentVersion !== null && currentVersion >= targetVersion) return user;

    const until = Date.now() + 10000;
    while (isSessionCurrent() && Date.now() < until) {
      const refreshed = await refreshUser({ bypassCircuitBreaker: true, skipJwtRefresh: false });
      if (!isSessionCurrent()) return null;
      const version = getSubscriptionVersion(refreshed);
      if (version !== null && version >= targetVersion) return refreshed;
      await sleep(1000);
    }
    return null;
  }, [isSessionCurrent, refreshUser, user]);

  const syncInBackground = useCallback((source: string, storeStatus?: SubscriptionStatus) => {
    const isCurrentRead = captureStoreRead();
    // Without the account's token the request fails and holds back the next one for a minute.
    if (!userId || !sessionReady || isMockMode || !isCurrentRead()) return;
    const now = Date.now();
    if (lastSyncAttempt.current && now - lastSyncAttempt.current.at < 60000) return;
    const request = { at: now };
    lastSyncAttempt.current = request;

    void syncSubscriptionFromServer(source).then(result => {
      if (!isCurrentRead() || lastSyncAttempt.current !== request || !isConfirmed(result)) return;

      const observed = storeStatus?.tier === result.tier && storeStatus.isActive === result.isActive
        ? storeStatus
        : undefined;
      const confirmed = { ...observed, tier: result.tier, isActive: result.isActive };
      setStatus(previous => {
        if (previous?.tier !== confirmed.tier || previous.isActive !== confirmed.isActive) return confirmed;
        return observed ? { ...previous, ...confirmed } : previous;
      });
      applyCache(confirmed, result.version);
    }).catch((err: unknown) => {
      if (__DEV__ && isSessionCurrent()) {
        const status = (err as { status?: unknown } | null)?.status;
        console.warn('[useSubscription] Background sync failed', { source, status: typeof status === 'number' ? status : undefined });
      }
    });
  }, [applyCache, captureStoreRead, isMockMode, isSessionCurrent, sessionReady, userId]);

  const converge = useCallback(async (source: 'purchase' | 'restore' | 'manual_refresh', observed: SubscriptionStatus) => {
    assertSession();
    const unresolved: SubscriptionOperationResult = {
      tier: status?.tier ?? appMetadataTier,
      isActive: status?.isActive ?? (appMetadataTier === 'plus'),
      serverConfirmed: false,
      storeActive: observed.isActive,
    };
    try {
      const request = { at: Date.now() };
      lastSyncAttempt.current = request;
      let result: SubscriptionSyncResponse | null = null;
      if (isMockMode) simulateMockSubscriptionSync(source, userId ?? undefined);
      else result = await syncSubscriptionFromServer(source);
      assertSession();
      if (lastSyncAttempt.current !== request) return unresolved;

      // A webhook may have committed between the refresh's read and write. The
      // skipped response is not a grant. Recheck once, without touching the store.
      if (source !== 'manual_refresh' && observed.isActive && observed.tier === 'plus'
        && result?.ok && result.outcome === 'stale') {
        result = await syncSubscriptionFromServer('manual_refresh');
        assertSession();
        if (lastSyncAttempt.current !== request) return unresolved;
      }

      if (result) {
        console.log('[useSubscription] Subscription convergence completed', {
          userId, source, syncedTier: result.tier, isActive: result.isActive,
          version: result.version, changed: result.changed, outcome: result.outcome ?? null,
        });
      }
      if (!isMockMode && !isConfirmed(result)) return unresolved;
      const confirmed: SubscriptionOperationResult = {
        ...observed,
        tier: result?.tier ?? observed.tier,
        isActive: result?.isActive ?? observed.isActive,
        serverConfirmed: true,
        storeActive: observed.isActive,
      };
      // A recognized receipt can precede the backend grant. Keep the last
      // confirmed access until the grant arrives or both sources report Free.
      if (storeOperation.current.pending && !confirmed.isActive && observed.isActive) return confirmed;
      setStatus(confirmed);
      applyCache(confirmed, result?.version);
      setPending(false);
      if (typeof result?.version === 'number') {
        const refreshed = await waitForVersion(result.version);
        assertSession();
        onAccessConfirmed?.(refreshed ?? user);
      }
      return confirmed;
    } catch (err) {
      assertSession();
      if (source === 'manual_refresh') throw err;
      return unresolved;
    }
  }, [appMetadataTier, applyCache, assertSession, isMockMode, onAccessConfirmed, setPending, status, user, userId, waitForVersion]);

  const applyStoreObservation = useCallback((source: string, next: SubscriptionStatus) => {
    if (!canObserveStore()) return;
    // A restart can lose the pending UI while the store still has the receipt.
    // Block a second sale and reuse the normal activation retries for this account.
    if (!isMockMode && next.tier === 'plus' && next.isActive && appMetadataTier !== 'plus') {
      if (userId) {
        setPending(true);
        void converge('manual_refresh', next).catch(() => {
          // A failed check stays pending for the scheduled retry.
        });
      }
      return;
    }
    // A foreground read can briefly be empty while the SDK reconnects.
    // Preserve only a still-valid confirmed period until the server answers.
    if (source === 'resume' && !isMockMode && !next.isActive
      && status?.tier === 'plus' && status.isActive && status.expiryDate
      && Date.parse(status.expiryDate) > Date.now()) return;
    setStatus(next);
  }, [appMetadataTier, canObserveStore, converge, isMockMode, setPending, status, userId]);

  const applyStoreObservationRef = useRef(applyStoreObservation);
  useLayoutEffect(() => { applyStoreObservationRef.current = applyStoreObservation; }, [applyStoreObservation]);
  const convergeRef = useRef(converge);
  useLayoutEffect(() => { convergeRef.current = converge; }, [converge]);

  // A guest's purchase is confirmed by the store: make the account it belongs to. Signing
  // that account in rebuilds this hook, which then confirms Plus with the server.
  const attachToSilentAccount = useCallback(async (
    kind: GuestPurchaseKind,
    observed: SubscriptionStatus,
    options?: { quiet?: boolean },
  ) => {
    await markGuestPurchasePending(kind);
    setPending(true);
    // Only a purchase made in front of the paywall is announced there.
    if (!options?.quiet) handGuestPurchaseOutcomeToPaywall(kind);
    carryGuestOnboardingToNextAccount();
    try {
      await createSilentAccount();
    } catch {
      takeGuestPurchaseOutcome();
      throw new Error('silent_account_failed');
    }
    return { ...observed, serverConfirmed: false, storeActive: true } satisfies SubscriptionOperationResult;
  }, [setPending]);

  // The payment went through earlier and its account was not made (no network, app closed).
  const resumeGuestPurchase = useCallback(async (options?: { quiet?: boolean }): Promise<SubscriptionOperationResult> => {
    assertSession();
    const state = storeOperation.current;
    if (state.running) throw new Error('subscription_operation_pending');
    state.running = true;
    invalidateStoreReads();
    if (!options?.quiet) {
      setRefreshing(true);
      setError(null);
    }
    try {
      // Only a purchase or a restore this guest made here gets an account: an active store
      // customer alone (an account's, left by a lost session) never does.
      const [confirmed, attempt] = await Promise.all([readGuestPurchasePending(), readGuestPurchaseAttempt()]);
      assertSession();
      const kind = confirmed ?? attempt?.kind;
      if (kind) {
        await initializeSubscription(null);
        assertSession();
        const customerId = await getGuestStoreCustomerId();
        assertSession();
        if (!attempt || attempt.customerId === customerId) {
          const observed = await refreshSubscriptionStatus();
          assertSession();
          if (observed?.isActive && (confirmed || !attempt?.activeBefore)) {
            return await attachToSilentAccount(kind, observed, options);
          }
          // An empty read can precede store reconciliation. Keep the attempt for the next
          // foreground and continue to block a second sale if the checkout already confirmed.
          setPending(Boolean(confirmed));
          return { tier: 'free', isActive: false, serverConfirmed: !confirmed, storeActive: Boolean(confirmed) };
        } else {
          await clearGuestPurchasePending();
        }
      }
      setPending(false);
      return { tier: 'free', isActive: false, serverConfirmed: true, storeActive: false };
    } catch (err) {
      if (isSessionCurrent() && !options?.quiet) setError(formatError(err));
      throw err;
    } finally {
      if (isSessionCurrent()) {
        state.running = false;
        if (!options?.quiet) setRefreshing(false);
      }
    }
  }, [assertSession, attachToSilentAccount, invalidateStoreReads, isSessionCurrent, setPending]);
  // Asked again whenever it matters (the offer opens, the app returns, a retry): one failed
  // request must not leave a guest on the sign-in-first offer for the whole session.
  const ensureGuestStore = useCallback(async (): Promise<boolean> => {
    if (userId || !isGuestPurchaseEnabled) return false;
    const available = await isSilentAccountAvailable();
    if (isSessionCurrent()) setGuestStoreReady(available);
    return available;
  }, [isSessionCurrent, userId]);

  const resumeGuestPurchaseRef = useRef(resumeGuestPurchase);
  useLayoutEffect(() => { resumeGuestPurchaseRef.current = resumeGuestPurchase; }, [resumeGuestPurchase]);

  useEffect(() => {
    let active = true;
    const current = () => active && isSessionCurrent();
    const run = async () => {
      if (!current()) return;
      setLoading(true);
      setError(null);
      try {
        const awaitingAccount = isGuestPurchaseEnabled ? await readGuestPurchasePending() : null;
        const guestAttempt = !userId && isGuestPurchaseEnabled ? await readGuestPurchaseAttempt() : null;
        if (!current()) return;
        if (!userId && !shouldLoadPackages && !awaitingAccount && !guestAttempt) return;
        const guestCanBuy = !userId && isGuestPurchaseEnabled && await isSilentAccountAvailable();
        if (!current()) return;
        if (!userId) setGuestStoreReady(guestCanBuy);
        if (awaitingAccount) setPending(true);
        let observed = await initializeSubscription(userId);
        if (!current()) return;
        if (userId) {
          storeLoginReady.current = true;
          // A purchase made on this device before this account existed, or held by the
          // silent account this one replaces, belongs to it now: the store moves it here.
          let handover = !silentAccount && isGuestPurchaseEnabled ? await readSilentPlusHandover() : null;
          if (!current()) return;
          if (handover?.sourceUserId === userId) {
            // Linking a login in place leaves the store on the same account.
            await setSilentPlusHandover(null);
            handover = null;
          } else if (handover && handover.targetUserId && handover.targetUserId !== userId) {
            handover = null;
          } else if (handover && !handover.targetUserId) {
            handover = { ...handover, targetUserId: userId };
            // A retry belongs to this destination even if the user later signs in elsewhere.
            await setSilentPlusHandover(handover);
          }
          if (!current()) return;
          const beforeSync = observed;
          const hasTransferredReceipt = (status: SubscriptionStatus) => !!handover?.receipts.length &&
            handover.receipts.every(key => status.deviceStoreReceipts?.includes(key));
          let storeAnswered = true;
          if ((handover && !hasTransferredReceipt(observed)) || (awaitingAccount && !observed.isActive)) {
            try {
              await syncSubscriptionPurchases();
              observed = await refreshSubscriptionStatus();
            } catch {
              // Asked again at the next launch; Restore purchases does the same on demand.
              storeAnswered = false;
            }
            if (!current()) return;
          }
          // Legacy markers lack a receipt identity. A new active receipt on this device is
          // required before we can retire one; a destination that already had Plus is ambiguous.
          const legacyReceiptArrived = handover?.sourceUserId === null && !beforeSync.isActive &&
            Boolean(observed.deviceStoreReceipts?.length);
          const transferred = storeAnswered && (hasTransferredReceipt(observed) || legacyReceiptArrived);
          if (transferred) await setSilentPlusHandover(null);
          if (!current()) return;
          if ((awaitingAccount || transferred) && observed.isActive) {
            setPending(true);
            await convergeRef.current(awaitingAccount ?? 'restore', observed).catch(() => {});
            if (!current()) return;
          } else {
            applyStoreObservationRef.current('status_change', observed);
          }
        } else if (awaitingAccount || guestAttempt) {
          if (guestCanBuy) await resumeGuestPurchaseRef.current({ quiet: true }).catch(() => {});
          if (!current()) return;
        }
        if (shouldLoadPackages) {
          const offerings = await loadSubscriptionPackages();
          if (current()) setPackages(offerings);
        }
      } catch (err) {
        if (current()) setError(formatError(err));
      } finally {
        if (current()) {
          initializing.current = false;
          setLoading(false);
        }
      }
    };
    void run();
    return () => { active = false; };
  }, [isSessionCurrent, setPending, shouldLoadPackages, silentAccount, userId]);

  useEffect(() => {
    if (userId && status) syncInBackground('status_change');
  }, [status, syncInBackground, userId]);

  // Server-confirmed Plus: the guest purchase has its account. While that account is still
  // silent, the next account signed in on this device takes the subscription over.
  useEffect(() => {
    if (!userId || !status || activationPending || !isGuestPurchaseEnabled) return;
    const plus = status.tier === 'plus' && status.isActive;
    if (plus) void clearGuestPurchasePending();
    if (silentAccount && (!plus || status.deviceStoreReceipts?.length)) {
      void setSilentPlusHandover(plus && status.deviceStoreReceipts
        ? { sourceUserId: userId, receipts: status.deviceStoreReceipts }
        : null).catch(() => {});
    }
  }, [activationPending, silentAccount, status, userId]);

  useEffect(() => {
    if (!userId || !status || !isSessionCurrent() || storeOperation.current.pending) return;
    if (status.tier !== appMetadataTier) applyCache(status, getSubscriptionVersion(user));
  }, [appMetadataTier, applyCache, isSessionCurrent, status, user, userId]);

  useEffect(() => {
    if (!status?.expiryDate || !isEntitlementExpired(status.expiryDate)) {
      expiredExpiryKey.current = null;
      return;
    }
    if (!userId || expiredExpiryKey.current === status.expiryDate) return;
    expiredExpiryKey.current = status.expiryDate;
    let active = true;
    void initializeSubscription(userId).then(next => {
      if (active && isSessionCurrent() && !initializing.current) applyStoreObservationRef.current('expiry', next);
    }).catch(() => {});
    return () => { active = false; };
  }, [isSessionCurrent, status, userId]);

  const runStoreOperation = useCallback(async (
    source: 'purchase' | 'restore',
    operation: (options?: { allowAnonymous?: boolean }) => Promise<SubscriptionStatus>,
  ): Promise<SubscriptionOperationResult> => {
    if (!userId && !guestStoreReady) throw new Error('auth_required');
    assertSession();
    const state = storeOperation.current;
    if (state.running || state.pending) throw new Error('subscription_operation_pending');
    state.running = true;
    invalidateStoreReads();
    setProcessing(true);
    setError(null);
    let guestAttemptSaved = false;
    try {
      await initializeSubscription(userId);
      assertSession();
      if (userId) storeLoginReady.current = true;
      if (!userId) {
        const customerId = await getGuestStoreCustomerId();
        const before = await refreshSubscriptionStatus();
        if (!await ensureGuestStore()) throw new Error('auth_required');
        assertSession();
        await saveGuestPurchaseAttempt({ kind: source, customerId, activeBefore: before?.isActive ?? false, startedAt: Date.now() });
        guestAttemptSaved = true;
        assertSession();
      }
      const observed = await operation(userId ? undefined : { allowAnonymous: true });
      assertSession();
      if (!userId) {
        // Nothing asked of a guest before the store: the account comes after the payment.
        if (!observed.isActive) {
          if (source === 'restore') await clearGuestPurchaseAttempt();
          return { tier: 'free', isActive: false, serverConfirmed: true, storeActive: false };
        }
        return await attachToSilentAccount(source, observed);
      }
      // A purchase or an active restored receipt can still need activation.
      // An empty restore reconciles without blocking a new purchase.
      if (source === 'purchase' || observed.isActive) setPending(true);
      return await converge(source, observed);
    } catch (err) {
      const cancelled = isUserCancelledError(err);
      if (guestAttemptSaved && cancelled) await clearGuestPurchaseAttempt();
      if (isSessionCurrent() && !cancelled) setError(formatError(err));
      throw err;
    } finally {
      if (isSessionCurrent()) {
        state.running = false;
        setProcessing(false);
      }
    }
  }, [assertSession, attachToSilentAccount, converge, ensureGuestStore, guestStoreReady, invalidateStoreReads, isSessionCurrent, setPending, userId]);

  const purchase = useCallback((id: string) => runStoreOperation('purchase', (options) => purchaseSubscriptionPackage(id, options)), [runStoreOperation]);
  const restore = useCallback(() => runStoreOperation('restore', restoreSubscriptionPurchases), [runStoreOperation]);
  const observeActivation = useCallback(async () => {
    let observed = await refreshSubscriptionStatus();
    assertSession();
    const awaitingAccount = !observed?.isActive && storeOperation.current.pending && isGuestPurchaseEnabled
      ? await readGuestPurchasePending()
      : null;
    assertSession();
    if (awaitingAccount) {
      await syncSubscriptionPurchases();
      assertSession();
      observed = await refreshSubscriptionStatus();
      assertSession();
      if (!observed?.isActive) return undefined;
    }
    return observed;
  }, [assertSession]);

  const refreshSubscription = useCallback(async (): Promise<SubscriptionOperationResult> => {
    if (!userId) {
      // A guest has nothing to refresh, except a paid purchase still waiting for its account.
      if (!storeOperation.current.pending || !await ensureGuestStore()) throw new Error('auth_required');
      return resumeGuestPurchase();
    }
    assertSession();
    const state = storeOperation.current;
    state.refreshes++;
    invalidateStoreReads();
    setRefreshing(true);
    setError(null);
    try {
      if (initializing.current || !storeLoginReady.current) {
        await initializeSubscription(userId);
        assertSession();
        storeLoginReady.current = true;
      }
      const observed = await observeActivation();
      if (observed === undefined) {
        return { tier: appMetadataTier, isActive: appMetadataTier === 'plus', serverConfirmed: false, storeActive: true };
      }
      if (!observed) throw new Error('Purchases not initialized');
      return await converge('manual_refresh', observed);
    } catch (err) {
      if (isSessionCurrent()) setError(formatError(err));
      throw err;
    } finally {
      state.refreshes--;
      if (isSessionCurrent()) setRefreshing(state.refreshes > 0);
    }
  }, [appMetadataTier, assertSession, converge, ensureGuestStore, invalidateStoreReads, isSessionCurrent, observeActivation, resumeGuestPurchase, userId]);

  // A store-confirmed purchase whose server confirmation failed keeps every
  // store observation paused (see canObserveStore), so nothing else would ever
  // reconcile it: the payer stayed on Free until they found the retry button.
  // These attempts are silent; the paywall keeps its own visible retry.
  const retryPendingActivation = useCallback(async () => {
    const state = storeOperation.current;
    if (!userId) {
      // A guest's paid purchase still waits for its account: try again without a word.
      if (!state.running && isSessionCurrent() &&
          (state.pending || await readGuestPurchaseAttempt()) && await ensureGuestStore()) {
        await resumeGuestPurchase({ quiet: true }).catch(() => {});
      }
      return;
    }
    if (!state.pending || state.running || state.refreshes > 0 || initializing.current || !isSessionCurrent()) return;
    state.refreshes++;
    invalidateStoreReads();
    try {
      if (!storeLoginReady.current) {
        await initializeSubscription(userId);
        assertSession();
        storeLoginReady.current = true;
      }
      const observed = await observeActivation();
      if (observed) await converge('manual_refresh', observed);
    } catch {
      // Still pending: the next attempt, or the user's own retry, tries again.
    } finally {
      state.refreshes--;
      if (isSessionCurrent()) setRefreshing(state.refreshes > 0);
    }
  }, [assertSession, converge, ensureGuestStore, invalidateStoreReads, isSessionCurrent, observeActivation, resumeGuestPurchase, userId]);
  const retryPendingActivationRef = useRef(retryPendingActivation);
  useLayoutEffect(() => { retryPendingActivationRef.current = retryPendingActivation; }, [retryPendingActivation]);

  useEffect(() => {
    // A guest's paid purchase waits for its account on the same schedule.
    if (!activationPending || (!userId && !isGuestPurchaseEnabled)) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = (attempt: number) => {
      if (attempt >= ACTIVATION_RETRY_DELAYS_MS.length) return;
      timer = setTimeout(() => {
        void retryPendingActivationRef.current().then(() => {
          if (active && storeOperation.current.pending) schedule(attempt + 1);
        });
      }, ACTIVATION_RETRY_DELAYS_MS[attempt]);
    };
    schedule(0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [activationPending, sessionKey, userId]);

  const recoverGuestImages = useCallback(() => {
    if (isGuestPurchaseEnabled && userId && !isMockMode && isSessionCurrent()) {
      void adoptSilentAccountGuestImages(userId, silentAccount, isSessionCurrent).catch(() => {});
    }
  }, [isMockMode, isSessionCurrent, silentAccount, userId]);
  useEffect(recoverGuestImages, [recoverGuestImages]);

  useAppState(() => {
    recoverGuestImages();
    void ensureGuestStore().catch(() => {});
    void retryPendingActivationRef.current();
  });

  const onResume = useCallback((next: SubscriptionStatus) => {
    if (!isSessionCurrent() || initializing.current) return;
    applyStoreObservationRef.current('resume', next);
    syncInBackground('resume');
  }, [isSessionCurrent, syncInBackground]);

  const onCustomerInfo = useCallback((next: SubscriptionStatus) => {
    const isCurrentRead = captureStoreRead();
    if (!isCurrentRead() || initializing.current) return;
    if (isMockMode) {
      applyStoreObservation('customer_info', next);
      return;
    }
    if (customerInfoRead.current) return;

    // Native broadcasts lack a session generation. Read the current SDK
    // account's details once, including when server reconciliation is throttled.
    const read = refreshSubscriptionStatus();
    customerInfoRead.current = read;
    void read.then(observed => {
      if (!isCurrentRead() || customerInfoRead.current !== read) return;
      const source = observed?.isActive ? 'customer_info' : 'customer_info_free';
      if (observed?.tier === 'plus' && observed.isActive && appMetadataTier === 'plus') {
        setStatus(observed);
        syncInBackground(source);
      } else {
        syncInBackground(source, observed?.isActive ? observed : undefined);
      }
    }).catch(() => {
      if (isCurrentRead() && customerInfoRead.current === read) syncInBackground('customer_info');
    }).finally(() => {
      if (customerInfoRead.current === read) customerInfoRead.current = null;
    });
  }, [appMetadataTier, applyStoreObservation, captureStoreRead, isMockMode, syncInBackground]);

  const onExpiry = useCallback((next: SubscriptionStatus) => {
    if (isSessionCurrent() && !initializing.current) applyStoreObservation('expiry_timer', next);
  }, [applyStoreObservation, isSessionCurrent]);

  const effectiveStatus = status ?? (userId && appMetadataTier === 'plus'
    ? { tier: 'plus' as const, isActive: true }
    : null);

  useSubscriptionMonitor(onResume, !!userId && !loading, captureStoreRead);
  useSubscriptionCustomerInfoListener(onCustomerInfo, !!userId && isSubscriptionInitialized());
  useSubscriptionExpiryTimer({
    status: effectiveStatus,
    userId,
    sessionKey,
    isCurrentSession: isSessionCurrent,
    enabled: !!userId && !loading,
    onStatusChange: onExpiry,
  });

  return {
    status: effectiveStatus,
    isActive: effectiveStatus?.isActive ?? false,
    loading,
    processing,
    refreshing,
    activationPending,
    error,
    clearError,
    packages,
    // A guest buys without registering wherever the silent account can be made (App Review
    // 5.1.1(v)); elsewhere, and in Lucid, signing in still comes first.
    requiresAuth: !userId && (!isGuestPurchaseEnabled || (!loading && !guestStoreReady)),
    /** No store is reachable from this build: status is shown, nothing is sold. */
    storeUnavailable: isSubscriptionStoreUnavailable === true,
    purchase,
    restore,
    refreshSubscription,
    /** Asks again whether a guest can buy here; the offer calls it each time it opens. */
    ensureGuestStore,
  };
}

export type UseSubscriptionResult = ReturnType<typeof useSubscriptionInternal>;
