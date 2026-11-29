import { useEffect, useRef, useState } from 'react';

import { useAuth } from '@/shared/auth/AuthContext';
import { createScopedLogger } from '@/shared/platform/logger';
import { initializeSubscription, isSubscriptionInitialized } from '@/shared/subscription/store';

const log = createScopedLogger('[useSubscriptionInitialize]');

type UseSubscriptionInitializeOptions = {
  enabled?: boolean;
};

export function useSubscriptionInitialize(
  { enabled = true }: UseSubscriptionInitializeOptions = {}
) {
  const { user, sessionGeneration, isCurrentSession, refreshUser } = useAuth();
  const [initialized, setInitialized] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  // ✅ FIX: Store refreshUser in a ref to break the circular dependency
  // Prevents re-triggering when refreshUser callback is recreated
  const refreshUserRef = useRef(refreshUser);
  useEffect(() => {
    refreshUserRef.current = refreshUser;
  }, [refreshUser]);

  // ✅ FIX: Track if initialization has completed for this user
  // Prevents redundant initialization calls
  const initializedSessionRef = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled) return;

    let mounted = true;
    const nextUserId = user?.id ?? null;
    const current = () => mounted && isCurrentSession(nextUserId, sessionGeneration);

    const run = async () => {
      try {
        if (!current()) return;

        // ✅ Avoid re-initialization for the same user
        // We still call initializeSubscription when user changes to ensure Purchases.logIn/logOut
        // keeps RevenueCat aligned with the current Supabase user.
        if (initializedSessionRef.current === sessionGeneration && isSubscriptionInitialized()) {
          if (current()) {
            setInitialized(true);
            setError(null);
          }
          log.debug('Already initialized for user', { userId: nextUserId });
          return;
        }

        log.debug('Initializing subscription for user', { userId: nextUserId });

        // Always call initializeSubscription to ensure correct Purchases user linking on auth changes.
        await initializeSubscription(nextUserId);
        if (!current()) return;
        log.debug('Subscription SDK initialized', { userId: nextUserId });

        // The server reconciliation is the subscription provider's job: it
        // sends one as soon as the store status is known and applies the
        // answer. A second request from here made the server query RevenueCat
        // twice on every launch and sign-in, and its answer was discarded.

        if (!current()) return;
        if (nextUserId) {
          // Refresh user to ensure app_metadata.tier is synced from server after RevenueCat init.
          // This fixes the race condition where subscription tier from RevenueCat differs from
          // the stale app_metadata in the restored session.
          // ✅ FIX: Use ref instead of direct dependency to avoid circular dependency
          await refreshUserRef.current();
          log.debug('User refreshed after subscription init', { userId: nextUserId });
        }
        if (!current()) return;
        initializedSessionRef.current = sessionGeneration;

        if (current()) {
          setInitialized(true);
          setError(null);
        }
        log.debug('Subscription initialization completed', { userId: nextUserId });
      } catch (e) {
        log.error('Subscription initialization failed', { userId: user?.id ?? null }, e);
        if (current()) {
          setError(e as Error);
          setInitialized(false);
        }
      }
    };

    run();

    return () => {
      mounted = false;
    };
  }, [enabled, user?.id, sessionGeneration, isCurrentSession]);

  return { initialized, error };
}
