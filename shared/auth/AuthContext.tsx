import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { router, type Href } from 'expo-router';

import { isMockModeEnabled } from '@/shared/platform/env';
import { getAuthReturnSnapshot } from '@/shared/auth/returnIntent';
import { getCurrentUser, onAuthChange } from '@/shared/auth/auth';
import { createCircuitBreaker } from '@/shared/network/circuitBreaker';
import { clearStayOnSettingsIntent, consumeStayOnSettingsDestination } from '@/shared/auth/navigationIntents';
import { normalizeSubscriptionTier } from '@/shared/subscription/tier';
import type { SubscriptionTier } from '@/shared/subscription/types';
import { isLucidTrainer } from '@/shared/platform/appVariant';
import { isSupabaseConfigured, readStoredSession, supabase } from '@/shared/network/supabase';
import { observeIosSessionRefresh } from '@/shared/auth/iosSessionRefresh';
import { observeSessionRecovery } from '@/shared/auth/sessionRecovery';

export type AuthContextValue = {
  user: User | null;
  sessionGeneration: number;
  isCurrentSession: (userId: string | null, generation: number) => boolean;
  loading: boolean;
  sessionReady: boolean;
  refreshUser: (options?: RefreshUserOptions) => Promise<User | null>;
  setUserTierLocally: (input: LocalSubscriptionCacheInput, scope?: AuthScope) => void;
};

type AuthScope = { userId: string | null; generation: number };

function getSessionId(token?: string): string | undefined {
  // This claim distinguishes two logins for the same account across token refreshes.
  // It scopes client work only and is never used to authorize a request.
  try {
    const payload = token?.split('.')[1];
    if (!payload) return undefined;
    const { session_id: id } = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof id === 'string' ? id : undefined;
  } catch {
    return undefined;
  }
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export type RefreshUserOptions = {
  bypassCircuitBreaker?: boolean;
  skipJwtRefresh?: boolean;
  jwtRefreshTimeoutMs?: number;
};

export type LocalSubscriptionCacheInput =
  | SubscriptionTier
  | {
      tier: SubscriptionTier;
      version?: number | null;
      isActive?: boolean;
      productId?: string | null;
      entitlementId?: string | null;
      source?: string | null;
      sourceUpdatedAt?: string | null;
    };

const isMockMode = isMockModeEnabled();
const SESSION_READY_RETRIES = 4;
const SESSION_READY_DELAY_MS = 150;
// From this long before its expiry, the auth library renews a token before returning it.
const TOKEN_RENEWAL_MARGIN_MS = 90_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function waitForSessionReady(): Promise<boolean> {
  for (let attempt = 0; attempt <= SESSION_READY_RETRIES; attempt += 1) {
    try {
      const { data } = await supabase.auth.getSession();
      if (data.session?.access_token) {
        return true;
      }
    } catch {
      // Ignore transient session fetch errors and retry.
    }
    if (attempt < SESSION_READY_RETRIES) {
      await sleep(SESSION_READY_DELAY_MS);
    }
  }
  return false;
}

type AuthProviderProps = React.PropsWithChildren<{
  /**
   * What the host app does when the signed-in account changes (sign-out included), before
   * the new user is published. Dreamer clears its unsent chat drafts and legacy journal
   * cache; Lucid passes nothing. Pass a stable function: a new one re-subscribes to auth
   * changes.
   */
  onAccountSwitch?: () => Promise<void>;
  /**
   * Where the host app sends a user who has just signed in, or null to fall through to
   * the settings destination. Called synchronously each time a signed-in user is
   * published, after a pending dream return; a non-null answer clears the
   * stay-on-settings intent and replaces the route. Dreamer returns to the screen the
   * sign-in started from. Pass a stable function: a new one re-subscribes to auth changes.
   */
  getSignedInReturnHref?: () => Href | null;
  /**
   * Called synchronously with the id of the user about to be published (null when signed
   * out, and on unmount), before React state or the user ref sees it, so that screens
   * rendering for that user already find the host's per-user state scoped to it. Dreamer
   * scopes its journal media cache; Lucid passes nothing. Pass a stable function: a new one
   * re-subscribes to auth changes.
   */
  onUserScope?: (userId: string | null) => void;
}>;

export const AuthProvider: React.FC<AuthProviderProps> = ({ children, onAccountSwitch, getSignedInReturnHref, onUserScope }) => {
  const [user, setUser] = useState<User | null>(null);
  const [sessionGeneration, setSessionGeneration] = useState(0);
  const [loading, setLoading] = useState(true);
  const [sessionReady, setSessionReady] = useState(false);
  const userRef = useRef<User | null>(null);
  const sessionReadyRef = useRef(false);
  const authScope = useRef<AuthScope & { sessionId?: string }>({ userId: null, generation: 0 });
  const isCurrentSession = useCallback((userId: string | null, generation: number) =>
    authScope.current.userId === userId && authScope.current.generation === generation, []);

  // Circuit breaker for refresh cascades
  const refreshCircuitBreakerRef = useRef(createCircuitBreaker({ maxAttempts: 3, windowMs: 10000 }));

  useEffect(() => {
    if (isMockMode || !isSupabaseConfigured) return;
    return observeIosSessionRefresh(supabase.auth);
  }, []);

  useEffect(() => {
    if (isMockMode || !isSupabaseConfigured) return;
    return observeSessionRecovery(supabase.auth);
  }, []);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    sessionReadyRef.current = sessionReady;
  }, [sessionReady]);

  const ensureSettingsTab = useCallback((nextUser: User | null) => {
    if (!nextUser) {
      if (__DEV__) {
        console.log('[AuthContext] ensureSettingsTab: no user, skipping');
      }
      return;
    }
    if (!isLucidTrainer && getAuthReturnSnapshot().intent) {
      clearStayOnSettingsIntent();
      return; // Root navigation resumes the requested dream after its gates.
    }
    const returnHref = getSignedInReturnHref?.() ?? null;
    if (returnHref) {
      // The host brings the user straight back to where the sign-in started. Any
      // intent behind it stays the host's to clear, so if a route gate (e.g.
      // onboarding for a fresh user scope) replaces this navigation, the gate's
      // exit can still honour it.
      clearStayOnSettingsIntent();
      router.replace(returnHref);
      return;
    }
    const settingsDestination = consumeStayOnSettingsDestination();
    if (__DEV__) {
      console.log('[AuthContext] ensureSettingsTab', {
        hasUser: true,
        settingsDestination,
      });
    }
    if (settingsDestination) {
      router.replace(settingsDestination);
    }
  }, [getSignedInReturnHref]);

  useEffect(() => {
    let mounted = true;
    let authEvent = 0;
    const advanceSession = (nextUser: User | null, accessToken?: string) => {
      const current = authScope.current;
      const userId = nextUser?.id ?? null;
      const sessionId = getSessionId(accessToken);
      if (current.userId !== userId || (sessionId && current.sessionId && current.sessionId !== sessionId)) {
        authScope.current = { userId, sessionId, generation: current.generation + 1 };
        refreshCircuitBreakerRef.current = createCircuitBreaker({ maxAttempts: 3, windowMs: 10000 });
      } else if (sessionId) {
        authScope.current = { ...current, sessionId };
      }
      return authScope.current;
    };
    const publishUser = (nextUser: User | null, scope: AuthScope) => {
      userRef.current = nextUser;
      setUser(nextUser);
      setSessionGeneration(scope.generation);
    };
    const publishSession = (session: Session | null, ready: boolean) => {
      const sessionUser = session?.user ?? null;
      const scope = advanceSession(sessionUser, session?.access_token);
      if (__DEV__) {
        console.log('[AuthContext] bootstrap user', {
          hasUser: !!sessionUser,
          email: sessionUser?.email,
          tier: sessionUser?.app_metadata?.tier ?? sessionUser?.user_metadata?.tier,
        });
      }
      onUserScope?.(sessionUser?.id ?? null);
      publishUser(sessionUser, scope);
      setSessionReady(ready);

      setLoading(false);
      ensureSettingsTab(sessionUser);
      return scope;
    };
    // Renewing an expired token takes the network. The account is already known on the
    // device: show it now, and let sessionReady say when requests can be made in its name.
    const publishStoredAccount = async () => {
      const stored = await readStoredSession();
      if (!stored?.expires_at || stored.expires_at * 1000 - Date.now() >= TOKEN_RENEWAL_MARGIN_MS) return false;
      if (mounted && authEvent === 0) publishSession(stored, false);
      return true;
    };

    const bootstrap = async () => {
      try {
        if (isMockMode) {
          const mockUser = await getCurrentUser();
          if (mounted && authEvent === 0) {
            if (__DEV__) {
              console.log('[AuthContext] bootstrap (mock mode)', {
                hasUser: !!mockUser,
                email: mockUser?.email,
                tier: mockUser?.app_metadata?.tier ?? mockUser?.user_metadata?.tier,
              });
            }
            onUserScope?.(mockUser?.id ?? null);
            publishUser(mockUser, advanceSession(mockUser));
            setSessionReady(Boolean(mockUser));

            setLoading(false);
            ensureSettingsTab(mockUser);
          }
          return;
        }

        // Keep startup responsive: restore local session first, then let onAuthChange/getCurrentUser
        // reconcile server-side app_metadata in the background.
        const storedAccount = publishStoredAccount();
        const { data } = await supabase.auth.getSession();
        const awaitingToken = await storedAccount;
        // Without a session here, the account is refused or out of reach: the auth event tells.
        if (!mounted || authEvent !== 0 || (awaitingToken && !data.session)) return;
        const sessionUser = data.session?.user ?? null;
        const scope = publishSession(data.session, Boolean(data.session?.access_token));

        // Best-effort reconciliation: fetch the authoritative user (server-side) so app_metadata
        // updates are reflected even if there is no auth state change event.
        if (sessionUser) {
          getCurrentUser()
            .then((current) => {
              if (mounted && current?.id === scope.userId) {
                setUser((previous) => isCurrentSession(scope.userId, scope.generation) ? current : previous);
              }
            })
            .catch(() => {
              // ignore
            });
        }
      } catch (error) {
        if (__DEV__) {
          console.warn('Failed to fetch initial session', error);
        }
        if (mounted) {
          setLoading(false);
        }
      }
    };

    bootstrap();

    const unsubscribe = onAuthChange(async (nextUser, session) => {
      const event = ++authEvent;
      const previousUserId = authScope.current.userId;
      const scope = advanceSession(nextUser, session?.access_token);
      if (__DEV__) {
        console.log('[AuthContext] onAuthChange', {
          hasUser: !!nextUser,
          email: nextUser?.email,
          tier: nextUser?.app_metadata?.tier ?? nextUser?.user_metadata?.tier,
        });
      }
      onUserScope?.(nextUser?.id ?? null);
      const nextUserId = nextUser?.id ?? null;
      if (onAccountSwitch && previousUserId !== nextUserId) {
        try {
          await onAccountSwitch();
        } catch {
          // Best-effort: the host's cleanup never blocks the account change.
        }
      }
      if (!mounted || event !== authEvent) return;
      publishUser(nextUser, scope);
      if (isMockMode) {
        setSessionReady(Boolean(nextUser));
      } else if (!nextUser) {
        setSessionReady(false);
      } else if (session?.access_token) {
        setSessionReady(true);
      } else {
        const ready = await waitForSessionReady();
        if (mounted && event === authEvent) {
          setSessionReady(ready);
        }
      }

      if (!mounted || event !== authEvent) return;
      setLoading(false);
      ensureSettingsTab(nextUser);
    });

    return () => {
      mounted = false;
      authScope.current = { userId: null, generation: authScope.current.generation + 1 };
      onUserScope?.(null);
      unsubscribe();
    };
  }, [isCurrentSession, onAccountSwitch, onUserScope, ensureSettingsTab]);

  const refreshUser = useCallback(async (options?: RefreshUserOptions) => {
    const scope = authScope.current;
    const isCurrent = () => isCurrentSession(scope.userId, scope.generation);
    try {
      const bypassCircuitBreaker = options?.bypassCircuitBreaker === true;
      const skipJwtRefresh = options?.skipJwtRefresh === true;
      const jwtRefreshTimeoutMs = options?.jwtRefreshTimeoutMs ?? 5000;
      const existingUser = userRef.current;

      if (!bypassCircuitBreaker) {
        const breaker = refreshCircuitBreakerRef.current;
        if (breaker.shouldBlock()) {
          if (__DEV__) {
            console.warn('[AuthContext] Circuit breaker: skipping refresh.');
          }
          return await new Promise<User | null>((resolve) => {
            setUser((currentUser) => {
              resolve(isCurrent() ? currentUser : null);
              return currentUser;
            });
          });
        }
        breaker.record();
      }

      // Refresh the JWT so DB-side auth.jwt() (used by quota triggers) reflects updated app_metadata.
      // This is especially important after server-side app_metadata updates (RevenueCat webhook).
      if (!isMockMode && !skipJwtRefresh) {
        await Promise.race([
          supabase.auth.refreshSession(),
          new Promise((resolve) => setTimeout(resolve, jwtRefreshTimeoutMs)),
        ]).catch(() => {
          // Best-effort: if refresh fails, fall back to getUser() which may still succeed.
        });
      }

      if (!isCurrent()) return null;
      if (existingUser && !sessionReadyRef.current) {
        const ready = await waitForSessionReady();
        if (!isCurrent()) return null;
        if (ready) {
          setSessionReady(true);
        }
      }

      const current = await getCurrentUser();
      if (!isCurrent() || (current && current.id !== scope.userId)) return null;
      if (!current && existingUser) {
        if (__DEV__) {
          console.warn('[AuthContext] refreshUser returned null, keeping existing user');
        }
        setLoading(false);
        return existingUser;
      }

      setUser(previous => isCurrent() ? current : previous);
      setSessionReady(Boolean(current));
      setLoading(false);
      return current;
    } catch (err) {
      if (__DEV__) {
        console.warn('Failed to refresh user', err);
      }
      return null;
    }
  }, [isCurrentSession]);

  const setUserTierLocally = useCallback((input: LocalSubscriptionCacheInput, scope = authScope.current) => {
    const cache = typeof input === 'string' ? { tier: input } : input;
    const tier = normalizeSubscriptionTier(cache.tier, 'free');

    setUser((prev) => {
      if (!prev || prev.id !== scope.userId || !isCurrentSession(scope.userId, scope.generation)) return prev;
      // Mirror tier into app_metadata (source of truth for quota) and keep user_metadata for backward UI paths.
      return {
        ...prev,
        app_metadata: {
          ...(prev.app_metadata ?? {}),
          tier,
          ...(cache.version !== undefined && { subscription_version: cache.version }),
          ...(cache.isActive !== undefined && { subscription_is_active: cache.isActive }),
          ...(cache.productId !== undefined && { subscription_product_id: cache.productId }),
          ...(cache.entitlementId !== undefined && { subscription_entitlement_id: cache.entitlementId }),
          ...(cache.source !== undefined && { subscription_source: cache.source }),
          ...(cache.sourceUpdatedAt !== undefined && { subscription_source_updated_at: cache.sourceUpdatedAt }),
        },
        user_metadata: {
          ...(prev.user_metadata ?? {}),
          tier,
        },
      } as User;
    });
  }, [isCurrentSession]);

  const value = useMemo(
    () => ({ user, sessionGeneration, isCurrentSession, loading, sessionReady, refreshUser, setUserTierLocally }),
    [user, sessionGeneration, isCurrentSession, loading, sessionReady, refreshUser, setUserTierLocally]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = (): AuthContextValue => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
};
