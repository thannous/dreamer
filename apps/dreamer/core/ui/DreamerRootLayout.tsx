import { scheduleIdleTask } from '@/shared/platform/scheduleIdleTask';
import '@/global.css';
import 'react-native-reanimated';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { DarkTheme, DefaultTheme, ThemeProvider as NavigationThemeProvider } from 'expo-router/react-navigation';
import { useFonts } from 'expo-font';
import { APP_FONTS } from '@/shared/design/appFonts';
import { useLocales } from 'expo-localization';
import * as Notifications from 'expo-notifications';
import { Stack, router, useGlobalSearchParams, useNavigationContainerRef, usePathname, useRootNavigationState, type Href } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { setBackgroundColorAsync } from 'expo-system-ui';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Linking, LogBox, NativeModules, Platform, StatusBar } from 'react-native';
import { NavigationBar } from '@zoontek/react-native-navigation-bar';

import StartupSplashScreen from '@/shared/ui/StartupSplashScreen';
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary';
import { RouteScreenErrorFallback } from '@/apps/dreamer/core/ui/ScreenErrorBoundary';
import { DesktopShell } from '@/apps/dreamer/core/navigation/DesktopShell';
import { loadScreensWhenIdle } from '@/apps/dreamer/core/navigation/loadScreensWhenIdle';
import { AnalysisFlightIndicator } from '@/apps/dreamer/features/analysis/AnalysisFlightIndicator';
import { EngagementRemindersHost } from '@/apps/dreamer/core/notifications/EngagementRemindersHost';
import { BadgeLedgerHost } from '@/apps/dreamer/features/badges/BadgeLedgerHost';
import { GuideReadingHost } from '@/apps/dreamer/features/guides/GuideReadingHost';
import { HomeWidgetsHost } from '@/apps/dreamer/features/widgets/HomeWidgetsHost';
import { NotificationDreamImportHost } from '@/apps/dreamer/core/notifications/NotificationDreamImportHost';
import { AiConsentModalHost } from '@/apps/dreamer/core/ui/AiConsentModal';
import { OfflineModelPromptProvider } from '@/apps/dreamer/core/speech/ui/OfflineModelPromptProvider';
import { WhatsNewModalHost } from '@/apps/dreamer/core/ui/WhatsNewModal';
import { VercelAnalytics } from '@/apps/dreamer/core/web/VercelAnalytics';
import { MockDataToggle } from '@/apps/dreamer/core/qa/MockDataToggle';
import { isMockDataToggleRequested } from '@/apps/dreamer/core/mock-data/mockDataset';
import { isMockModeEnabled } from '@/shared/platform/env';
import { VercelSpeedInsights } from '@/apps/dreamer/core/web/VercelSpeedInsights';
import { AuthProvider, useAuth } from '@/shared/auth/AuthContext';
import { DreamsProvider } from '@/apps/dreamer/features/journal/DreamsContext';
import { LanguageProvider } from '@/shared/i18n/LanguageContext';
import { OnboardingProvider, useOnboarding } from '@/apps/dreamer/features/onboarding/OnboardingContext';
import { StartupRouteProvider } from '@/shared/platform/StartupRouteContext';
import { SubscriptionProvider } from '@/shared/subscription/SubscriptionContext';
import { ThemeProvider, useTheme } from '@/shared/design/ThemeContext';
import { getNoctaliaPalette } from '@/shared/design/noctaliaPalette';
import { useAppState } from '@/shared/platform/useAppState';
import { useAuthReturnIntent } from '@/shared/auth/useAuthReturnIntent';
import { useSplashFailsafe } from '@/shared/platform/useSplashFailsafe';
import { useSubscriptionInitialize } from '@/shared/subscription/useSubscriptionInitialize';
// useSubscriptionMonitor est maintenant intégré dans useSubscription
import { getPaywallTrigger, trackProductEvent } from '@/shared/analytics/analytics';
import { attempt } from '@/shared/platform/attempt';
import { clearReturnToPaywallIntent, peekReturnToPaywallTrigger } from '@/shared/auth/navigationIntents';
import { buildPaywallHref, getPaywallReturnHref } from '@/apps/dreamer/features/paywall/route';
import { installBrowserAlert } from '@/apps/dreamer/core/web/browserAlert';
import { isPasswordResetPath } from '@/shared/auth/routes';
import { authReturnHref, completeAuthReturn, isAuthReturnObserved, registerAuthReturnPaths, type AuthReturnIntent } from '@/shared/auth/returnIntent';
import { DREAMER_AUTH_RETURN_PATHS, DREAMER_AUTH_RETURN_SHAPE } from '@/apps/dreamer/core/authReturnRoutes';
import { loadTranslations } from '@/shared/i18n/i18n';
import { isSafeAppNotificationRoute } from '@/apps/dreamer/core/notifications/routes';
import { normalizeAppLanguage, resolveEffectiveLanguage } from '@/shared/i18n/language';
import { isDreamCaptureResponse } from '@/apps/dreamer/core/notifications/dreamCapture';
import { createNotificationResponseTracker } from '@/shared/platform/notificationResponse';
import { applyStabilityReportsPreference, markStartupInteractive, wrapObservedRoot } from '@/shared/platform/observe';
import {
  canReuseObservedStartupDestination,
  isOnboardingTerminal,
  isStartupDestinationObserved,
  consumeWebRouteRetry,
  resolveExplicitStartupDestination,
  resolveStartupDecision,
  type StartupDestinationDecision,
} from '@/apps/dreamer/features/onboarding/state';
import { markPerformance } from '@/shared/platform/performanceTrace';
import { pruneFirstWeek } from '@/shared/analytics/firstWeek';
import { setProductAnalyticsCohort, setProductAnalyticsLocale } from '@/shared/analytics/productAnalytics';
import { dreamSaveCohort } from '@/apps/dreamer/core/lib/dreamSaveMilestone';
import { setAppErrorClassifier } from '@/shared/network/errors';
import { dreamerErrorClassifier } from '@/apps/dreamer/core/errorClassifier';
import { scheduleAfterStartupPaint } from '@/shared/platform/startupPaint';
import { QuickSettingsProvider } from '@/apps/dreamer/features/settings/QuickSettingsProvider';
import type { LanguagePreference } from '@/shared/i18n/types';
import { scheduleProductBootstrap } from '@/apps/dreamer/core/lib/productBootstrap';
import { captureDreamFromNotificationResponse, clearDreamCaptureResponse } from '@/apps/dreamer/core/notifications/dreamInbox';
import { registerDreamCaptureBackgroundTask } from '@/apps/dreamer/core/notifications/dreamTask';
import { configureNotificationHandler } from '@/apps/dreamer/core/notifications';
import {
  clearPendingRecordingNotification,
  getPendingRecordingNotification,
  savePendingRecordingNotification,
} from '@/apps/dreamer/core/preferences';
import { clearRemoteDreamStorage } from '@/apps/dreamer/features/journal/storage';
import { clearUnsentDrafts } from '@/apps/dreamer/features/chat/unsentDrafts';
import { setDreamMediaScope } from '@/apps/dreamer/features/journal/media/dreamMediaService';
import { getLanguagePreference } from '@/shared/storage/preferences';
import { setMockProfileHost } from '@/shared/auth/auth';
import { quotaService } from '@/apps/dreamer/features/quota/service';
import type { User } from '@supabase/supabase-js';
import { loadJournalMockProfile } from '@/apps/dreamer/core/mockProfileHost';

/**
 * Dream pages that arrived from the capture seal. The page clears its `saved` param as soon
 * as it mounts, which recomputes its options mid-transition; remembering the arrival keeps
 * the instant handoff instead of falling back to a slide.
 */
const sealArrivals = new Set<string>();
const arrivesFromSeal = (route: { key?: string; params?: unknown }) => {
  const saved = (route.params as { saved?: string } | undefined)?.saved === '1';
  if (!route.key) return saved;
  if (saved) sealArrivals.add(route.key);
  return sealArrivals.has(route.key);
};

// Expo devtools keeps the screen awake in development, which can throw when the native activity
// isn't ready (seen as "Unable to activate keep awake"). Swallow the failure to avoid red screens
// while keeping production behavior unchanged.
if (__DEV__) {
  void (async () => {
    try {
      const { requireOptionalNativeModule } = await import('expo');
      const nativeKeepAwake = requireOptionalNativeModule<{
        activate?: (...args: unknown[]) => Promise<void>;
      }>('ExpoKeepAwake');

      const originalActivate = nativeKeepAwake?.activate;

      if (nativeKeepAwake && typeof originalActivate === 'function') {
        nativeKeepAwake.activate = async (...args: Parameters<typeof originalActivate>) => {
          try {
            await originalActivate(...args);
          } catch (error) {
            console.warn('[dev] keep-awake activation failed, continuing without it', error);
          }
        };
      }
    } catch {
      // Optional module; ignore if missing in this build.
    }
  })();
}

// In a browser, the app's alerts speak through the browser's own dialogs.
installBrowserAlert();

// Prevent the splash screen from auto-hiding before fonts are loaded.
void SplashScreen.preventAutoHideAsync().catch((error) => {
  if (__DEV__) {
    console.warn('[RootLayout] Unable to keep the native splash visible', error);
  }
});

const ROOT_VIEW_STYLE = { flex: 1 } as const;
// Outside the component: React Compiler does not compile a function that holds an `import()`.
const loadRuntimeIdentity = () => import('@/apps/dreamer/core/lib/runtimeIdentity');

/**
 * Runs when the signed-in account changes. Called without an account on purpose: this only
 * removes the journal cache and queue written before they were stored per account, which
 * no account can safely claim. Each account's own cache and unsent changes stay on the
 * device, so signing back in loses nothing. A leftover legacy blob is never read.
 */
const clearUnscopedJournalCache = () => clearRemoteDreamStorage();

/**
 * `AuthProvider`'s `onAccountSwitch`: runs when the signed-in user id changes, sign-out
 * included. Text typed in a dream conversation stays with the account that typed it, so the
 * unsent drafts go first, synchronously, then the journal cleanup's promise is returned as is.
 */
const clearPreviousAccountState = () => {
  clearUnsentDrafts();
  return clearUnscopedJournalCache();
};

/** A confirmed change of plan changes what the journal may still analyse or illustrate. */
const invalidateDreamQuotas = (user: User | null) => quotaService.invalidate(user);

// Mock mode only: what a mock profile does to the journal and its quotas.
setMockProfileHost(loadJournalMockProfile);
// Where a sign-in may return: these paths, a dream, the tab group. Registered at module load,
// before any screen or effect of this root can request or restore a return.
registerAuthReturnPaths(DREAMER_AUTH_RETURN_PATHS, DREAMER_AUTH_RETURN_SHAPE);

// Product analytics prunes and purges the dream-save cohort state; registered before any
// analytics call, which all run from effects and handlers.
setProductAnalyticsCohort(dreamSaveCohort);

// Image-job failures and the Plus daily ceiling in error messages; registered before any
// request can fail (no request or classification runs at module evaluation).
setAppErrorClassifier(dreamerErrorClassifier);

function resolveAppStartupDecision(
  input: Parameters<typeof resolveStartupDecision>[0]
): StartupDestinationDecision {
  // Account scope changes restart navigation after onboarding has loaded.
  // Honour the same offer intent as AuthContext instead of opening Capture.
  const paywallTrigger = input.hasUser ? peekReturnToPaywallTrigger() : null;
  return resolveStartupDecision({
    ...input,
    pendingPaywallDestination: paywallTrigger ? buildPaywallHref(getPaywallTrigger(paywallTrigger)) : null,
  });
}

function runAfterNavigationMount(callback: () => void) {
  const timeout = setTimeout(callback, 0);

  return () => {
    clearTimeout(timeout);
  };
}

if (__DEV__) {
  // Expo Router can emit this React 19 development warning while resolving the
  // async initial URL before the navigation container finishes mounting.
  // Supabase also logs a revoked persisted refresh token once before removing
  // that stale local session. RevenueCat logs a user-cancelled purchase at
  // ERROR level, which its default handler turns into console.error. All are
  // expected paths; keep every other warning and auth error visible.
  LogBox.ignoreLogs([
    "Can't perform a React state update on a component that hasn't mounted yet",
    'Invalid Refresh Token: Refresh Token Not Found',
    /^\[RevenueCat\] .*Purchase was cancelled/,
  ]);
}

// The package index re-exports every keyboard component; require only the
// provider (deep path checked by lib/__tests__/keyboardControllerPaths.test.ts).
const KeyboardProviderComponent: React.ComponentType<React.PropsWithChildren<{ statusBarTranslucent?: boolean }>> =
  Platform.OS !== 'web' && NativeModules?.KeyboardController
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('react-native-keyboard-controller/src/animated').KeyboardProvider
    : ({ children }) => <>{children}</>;

/**
 * Returns `true` once the root navigation container is fully ready.
 *
 * This is used to avoid redirects and side-effects before navigation is mounted.
 */
function useNavigationIsReady(): boolean {
  const navigationRef = useNavigationContainerRef();
  const rootNavigationState = useRootNavigationState();
  const subscribe = useCallback((onChange: () => void) => {
    const unsubscribeState = navigationRef.addListener('state', onChange);
    return () => {
      unsubscribeState();
    };
  }, [navigationRef]);
  const getSnapshot = useCallback(() => navigationRef.isReady(), [navigationRef]);
  const navigationReady = useSyncExternalStore(subscribe, getSnapshot, () => false);
  return navigationReady && !!rootNavigationState?.key;
}

/**
 * Navigation wrapper that applies route guards and initial redirects.
 *
 * - Redirects returning guests to settings when blocked
 * - Redirects to `/recording` on initial launch and on foreground
 * - Handles notification deep links (native only)
 */
function RootLayoutNav({
  nonCriticalStartupEnabled,
  onStartupCommitted,
}: {
  nonCriticalStartupEnabled: boolean;
  onStartupCommitted: () => void;
}) {
  const { mode } = useTheme();
  const { user, loading: authLoading } = useAuth();
  const {
    state: onboardingState,
    loading: onboardingLoading,
    persisting: onboardingPersisting,
    scope: onboardingScope,
  } = useOnboarding();
  const pathname = usePathname();
  const searchParams = useGlobalSearchParams();
  const { intent: authReturnIntent, ready: authReturnReady } = useAuthReturnIntent();
  const pendingAuthDestination = authReturnIntent ? authReturnHref(authReturnIntent) : null;
  const authReturnClaimed = useRef<AuthReturnIntent | null>(null);
  const authReturnSettingsObserved = useRef<AuthReturnIntent | null>(null);
  const authReturnOnboardingOwned = useRef<AuthReturnIntent | null>(null);
  const [authReturnEngaged, setAuthReturnEngaged] = useState<AuthReturnIntent | null>(null);
  const [paywallReturnEngaged, setPaywallReturnEngaged] = useState<Href | null>(null);
  const paywallReturnAcknowledged = useRef<Href | null>(null);
  const initialLaunchConsumed = useRef(false);
  const pathnameRef = useRef(pathname);
  const hasInitialNavigated = useRef(false);
  const hasTrackedColdStart = useRef(false);
  const previousOnboardingScope = useRef(onboardingScope);
  const notificationMutationVersion = useRef(0);
  const notificationNavigationClaimed = useRef(false);
  const notificationResponseTracker = useMemo(
    () => createNotificationResponseTracker(),
    []
  );
  const [pendingNotificationUrl, setPendingNotificationUrl] = useState<'/recording' | null>(null);
  const [pendingRouteNotificationUrl, setPendingRouteNotificationUrl] = useState<Href | null>(null);
  const [notificationQueueLoaded, setNotificationQueueLoaded] = useState(false);
  const [initialLaunchUrl, setInitialLaunchUrl] = useState<string | null | undefined>(
    Platform.OS === 'web' ? null : undefined
  );
  const [startupDestination, setStartupDestination] = useState<Href | null>(null);
  const [startupDestinationEngaged, setStartupDestinationEngaged] = useState(false);
  const [notificationWinningDestination, setNotificationWinningDestination] =
    useState<Href | null>(null);
  const [notificationWinningEngaged, setNotificationWinningEngaged] = useState(false);
  const isNavigationReady = useNavigationIsReady();
  const startupReady =
    !authLoading &&
    !onboardingLoading &&
    !onboardingPersisting &&
    notificationQueueLoaded &&
    authReturnReady &&
    initialLaunchUrl !== undefined;

  useSubscriptionInitialize({ enabled: nonCriticalStartupEnabled });
  useEffect(() => {
    if (nonCriticalStartupEnabled) void pruneFirstWeek();
  }, [nonCriticalStartupEnabled]);
  // Note: useSubscriptionMonitor est maintenant intégré dans useSubscription

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    if (Platform.OS === 'web') return;

    let active = true;
    void Linking.getInitialURL()
      .then((url) => {
        if (active) setInitialLaunchUrl(url);
      })
      .catch((error) => {
        if (__DEV__) {
          console.warn('[RootLayoutNav] Unable to read initial launch URL', error);
        }
        if (active) setInitialLaunchUrl(null);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (previousOnboardingScope.current === onboardingScope) return;
    previousOnboardingScope.current = onboardingScope;
    hasInitialNavigated.current = false;
    setStartupDestination(null);
    setStartupDestinationEngaged(false);
    setPaywallReturnEngaged(null);
  }, [onboardingScope]);

  const enqueueNotification = useCallback(async (notification: Notifications.Notification) => {
    const notificationUrl = notification.request.content.data?.url;
    // Lucid screens live in the Lucid app only; a reminder scheduled by the
    // former in-app trainer must not open a route Dreamer no longer has.
    if (notificationUrl !== '/recording' && !isSafeAppNotificationRoute(notificationUrl)) {
      return;
    }

    const responseIdentifier = notification.request.identifier;
    if (!notificationResponseTracker.claim(responseIdentifier)) {
      markPerformance('startup.notification_response_coalesced');
      try {
        Notifications.clearLastNotificationResponse();
      } catch (error) {
        if (__DEV__) {
          console.warn('[RootLayoutNav] Unable to clear duplicate notification response', error);
        }
      }
      return;
    }

    if (isSafeAppNotificationRoute(notificationUrl)) {
      // In-memory pending route (the weekly recap): no persisted intent, the
      // destination is consumed once navigation is ready.
      setPendingRouteNotificationUrl(notificationUrl as Href);
      try {
        Notifications.clearLastNotificationResponse();
      } catch (error) {
        if (__DEV__) console.warn('[RootLayoutNav] Unable to clear the route notification response', error);
      }
      return;
    }

    const mutationVersion = notificationMutationVersion.current + 1;
    notificationMutationVersion.current = mutationVersion;
    try {
      await savePendingRecordingNotification('/recording');
      if (notificationMutationVersion.current === mutationVersion) {
        setPendingNotificationUrl('/recording');
      }
      try {
        Notifications.clearLastNotificationResponse();
      } catch (error) {
        if (__DEV__) {
          console.warn('[RootLayoutNav] Unable to clear notification response', error);
        }
      }
    } catch (error) {
      notificationResponseTracker.release(responseIdentifier);
      if (__DEV__) {
        console.warn('[RootLayoutNav] Unable to persist notification intent', error);
      }
    }
  }, [notificationResponseTracker]);

  useEffect(() => {
    let active = true;
    const restore = async () => {
      const versionAtStart = notificationMutationVersion.current;
      await attempt(async () => {
        const storedUrl = await getPendingRecordingNotification();
        if (active && notificationMutationVersion.current === versionAtStart) {
          setPendingNotificationUrl(storedUrl);
        }

        if (Platform.OS !== 'web') {
          const response = Notifications.getLastNotificationResponse();
          if (isDreamCaptureResponse(response)) {
            // A dream dictated from a reminder reply is saved, not opened.
            // Clear the replayable response only once the words are kept.
            await captureDreamFromNotificationResponse(response);
            clearDreamCaptureResponse(response);
          } else if (response?.notification) {
            await enqueueNotification(response.notification);
          }
        }
      }, {
        catch: (error) => {
          if (__DEV__) {
            console.warn('[RootLayoutNav] Unable to restore notification intent', error);
          }
        },
        finally: () => { if (active) setNotificationQueueLoaded(true); },
      });
    };
    void restore();

    return () => {
      active = false;
    };
  }, [enqueueNotification]);

  const consumeWinningNotification = useCallback(() => {
    const mutationVersion = notificationMutationVersion.current + 1;
    notificationMutationVersion.current = mutationVersion;
    return clearPendingRecordingNotification().then(() => {
      if (notificationMutationVersion.current === mutationVersion) {
        notificationNavigationClaimed.current = false;
        setPendingNotificationUrl(null);
        setPendingRouteNotificationUrl(null);
        setNotificationWinningDestination(null);
        setNotificationWinningEngaged(false);
      }
    }).catch(error => {
      if (__DEV__) {
        console.warn('[RootLayoutNav] Unable to consume notification intent', error);
      }
    });
  }, []);

  const engageDecision = useCallback(
    (decision: StartupDestinationDecision, options?: { startup?: boolean }) => {
      const isStartup = options?.startup === true;
      if (decision.reason === 'auth_return') {
        if (!authReturnIntent || authReturnClaimed.current === authReturnIntent) return;
        authReturnClaimed.current = authReturnIntent;
      }
      if (decision.reason === 'notification') {
        if (notificationNavigationClaimed.current) {
          markPerformance('startup.notification_navigation_coalesced');
          return;
        }
        notificationNavigationClaimed.current = true;
      }
      runAfterNavigationMount(() => {
        // Publish the destination with the navigation operation, once the
        // container can accept it; there is no intermediate UI state to render.
        if (isStartup) setStartupDestination(decision.destination);
        if (decision.reason === 'notification') setNotificationWinningDestination(decision.destination);
        const reuseObservedRoute = canReuseObservedStartupDestination(
          decision.destination,
          pathnameRef.current
        );
        if (reuseObservedRoute) {
          markPerformance('startup.navigation_reused', { reason: decision.reason });
        } else {
          markPerformance('startup.navigation_replace', { reason: decision.reason });
          router.replace(decision.destination);
        }
        if (isStartup) setStartupDestinationEngaged(true);
        if (decision.reason === 'notification') setNotificationWinningEngaged(true);
        if (decision.reason === 'auth_return') setAuthReturnEngaged(authReturnIntent);
        if (peekReturnToPaywallTrigger()
          && decision.reason !== 'onboarding') {
          paywallReturnAcknowledged.current = null;
          setPaywallReturnEngaged(decision.destination);
        }
      });
    },
    [authReturnIntent]
  );

  useEffect(() => {
    if (!startupReady || !user || !paywallReturnEngaged
      || paywallReturnAcknowledged.current === paywallReturnEngaged
      || !isStartupDestinationObserved(paywallReturnEngaged, pathname)) return;
    // Acknowledge only after the account's gates and destination are observed.
    // Native Back/swipes need no close handler to prevent replay; a higher-priority
    // dream return also satisfies this generic authentication continuation.
    clearReturnToPaywallIntent();
    paywallReturnAcknowledged.current = paywallReturnEngaged;
  }, [pathname, paywallReturnEngaged, startupReady, user]);

  useEffect(() => {
    if (!authReturnEngaged || !user || !isAuthReturnObserved(authReturnEngaged, pathname, searchParams)) return;
    authReturnOnboardingOwned.current = null;
    void completeAuthReturn(authReturnEngaged).catch(() => {
      console.warn('[AuthReturn] Unable to acknowledge navigation intent');
    });
  }, [authReturnEngaged, pathname, searchParams, user]);

  useEffect(() => {
    if (authReturnIntent && pathname === '/onboarding') authReturnOnboardingOwned.current = authReturnIntent;
  }, [authReturnIntent, pathname]);

  useEffect(() => {
    if (!authReturnIntent || authLoading || user) return;
    if (pathname === '/onboarding') return;
    if (pathname === '/settings' || pathname.startsWith('/auth/')) {
      authReturnSettingsObserved.current = authReturnIntent;
    } else if (authReturnSettingsObserved.current === authReturnIntent) {
      authReturnOnboardingOwned.current = null;
      // Leaving sign-in deliberately cancels the return; a later unrelated
      // login must not reopen the old dream.
      void completeAuthReturn(authReturnIntent).catch(() => {
        console.warn('[AuthReturn] Unable to cancel navigation intent');
      });
    }
  }, [authLoading, authReturnIntent, pathname, user]);

  useEffect(() => {
    if (
      !startupDestinationEngaged ||
      hasTrackedColdStart.current ||
      !isStartupDestinationObserved(startupDestination, pathname)
    ) {
      return;
    }

    onStartupCommitted();
    if (!hasTrackedColdStart.current) {
      hasTrackedColdStart.current = true;
      scheduleIdleTask(() => {
        void trackProductEvent('app_session_started', { source: 'cold_start' });
      });
    }
  }, [onStartupCommitted, pathname, startupDestination, startupDestinationEngaged]);

  useEffect(() => {
    if (
      !notificationWinningEngaged ||
      !isStartupDestinationObserved(notificationWinningDestination, pathname)
    ) {
      return;
    }
    void consumeWinningNotification();
  }, [
    consumeWinningNotification,
    notificationWinningDestination,
    notificationWinningEngaged,
    pathname,
  ]);

  const navigateForForeground = useCallback(
    () => {
      if (!isNavigationReady || !startupReady) {
        return;
      }

      const decision = pendingRouteNotificationUrl && !(user && pendingAuthDestination)
        ? { destination: pendingRouteNotificationUrl, reason: 'notification' as const }
        : resolveAppStartupDecision({
        hasUser: Boolean(user),
        onboardingState,
        pendingNotificationUrl,
        pendingAuthDestination,
        });
      const currentPath = pathnameRef.current ?? pathname;
      // A guest may return from email before finishing the welcome screen.
      // Let the recovery route validate the link even when the OS resumes the app.
      const isInPasswordReset = isPasswordResetPath(currentPath);
      if (decision.reason === 'onboarding' && !user) {
        if (isInPasswordReset) return;
        if (currentPath === '/settings' && searchParams.section === 'account' && searchParams.auth === 'signin') return;
      }
      // Permission dialogs, store sheets and email verification background the app.
      // The mounted capture, offer, detail or account settings owns the intent;
      // replacing it would unmount an editor or verification dialog in progress.
      const pendingIntent = onboardingState.pendingRecordingIntent;
      const savedDreamId = pendingIntent?.savedDreamId;
      const ownsSavedDream = pendingIntent && savedDreamId !== undefined
        && (pendingIntent.phase === 'analysis_confirmation' || pendingIntent.phase === 'analysis_requested')
        && (currentPath === `/journal/${savedDreamId}`
          || (currentPath === '/paywall' && searchParams.dreamId === String(savedDreamId)));
      if (decision.reason === 'pending_intent'
        && (currentPath === '/recording' || currentPath?.startsWith('/settings') || ownsSavedDream)) return;
      if (decision.reason !== 'default') {
        engageDecision(decision);
        return;
      }

      const isInSettings =
        currentPath?.includes('/settings') ||
        currentPath?.startsWith('/settings') ||
        pathname?.startsWith('/settings');
      const isInPaywall = currentPath === '/paywall';
      const isInJournalList =
        currentPath === '/journal' ||
        currentPath === '/(tabs)/journal';
      const isInStatistics =
        currentPath === '/statistics' ||
        currentPath === '/(tabs)/statistics';
      const isInExplore =
        currentPath === '/explore' ||
        currentPath === '/(tabs)/explore';
      const isInOnboarding = currentPath === '/onboarding';
      const isInJournalDetail =
        currentPath?.startsWith('/journal/') ||
        currentPath?.startsWith('/dream-chat/') ||
        currentPath?.startsWith('/dream-categories/') ||
        currentPath?.startsWith('/symbol-dictionary') ||
        currentPath?.startsWith('/symbol-detail/') ||
        currentPath?.startsWith('/dream-guides') ||
        currentPath?.startsWith('/dream-guide/') ||
        currentPath?.startsWith('/ritual/') ||
        currentPath?.startsWith('/sleep-sounds') ||
        currentPath?.startsWith('/weekly-recap') ||
        currentPath?.startsWith('/moon-letter') ||
        currentPath?.startsWith('/constellations') ||
        currentPath?.startsWith('/constellation/') ||
        currentPath?.startsWith('/collection');

      if (__DEV__) {
        console.log('[RootLayoutNav] navigateForForeground', {
          currentPath,
        });
      }

      if (isInSettings) {
        if (__DEV__) {
          console.log('[RootLayoutNav] stay on settings, skip redirect');
        }
        return;
      }

      if (isInPasswordReset) return;

      if (isInPaywall) {
        if (__DEV__) {
          console.log('[RootLayoutNav] stay on paywall, skip redirect');
        }
        return;
      }

      if (isInJournalList) {
        if (__DEV__) {
          console.log('[RootLayoutNav] stay on journal, skip redirect');
        }
        return;
      }

      if (isInStatistics) {
        if (__DEV__) {
          console.log('[RootLayoutNav] stay on statistics, skip redirect');
        }
        return;
      }

      if (isInExplore) {
        if (__DEV__) {
          console.log('[RootLayoutNav] stay on explore, skip redirect');
        }
        return;
      }

      if (isInOnboarding) {
        if (__DEV__) {
          console.log('[RootLayoutNav] stay on onboarding, skip redirect');
        }
        return;
      }

      if (isInJournalDetail) {
        if (__DEV__) {
          console.log('[RootLayoutNav] stay on journal detail, skip redirect');
        }
        return;
      }

      if (currentPath !== '/recording') {
        engageDecision(decision);
      }
    },
    [
      engageDecision,
      isNavigationReady,
      onboardingState,
      pathname,
      pendingNotificationUrl,
      pendingAuthDestination,
      pendingRouteNotificationUrl,
      searchParams.auth,
      searchParams.dreamId,
      searchParams.section,
      startupReady,
      user,
    ]
  );

  const handleForeground = useCallback(() => {
    if (!isNavigationReady) {
      return;
    }

    void trackProductEvent('app_session_started', { source: 'foreground' });

    if (__DEV__) {
      console.log('[RootLayoutNav] App returned to foreground, checking recording redirect', {
        currentPath: pathnameRef.current,
      });
    }
    navigateForForeground();
  }, [isNavigationReady, navigateForForeground]);

  useAppState(handleForeground);

  useEffect(() => {
    if (!isNavigationReady || !startupReady || hasInitialNavigated.current) {
      return;
    }

    hasInitialNavigated.current = true;
    if (isPasswordResetPath(pathnameRef.current ?? pathname)) {
      // The password-recovery link must land on its own screen (web opens it
      // directly, native via app link); that screen decides where to go next.
      markPerformance('startup.navigation_reused', { reason: 'password_reset' });
      onStartupCommitted();
      return;
    }
    const retryUrl = Platform.OS === 'web' ? consumeWebRouteRetry() : null;
    const explicitDestination = resolveExplicitStartupDestination(
      initialLaunchConsumed.current ? null : retryUrl ?? initialLaunchUrl,
      pathnameRef.current
    );
    initialLaunchConsumed.current = true;
    const decision = pendingRouteNotificationUrl && !(user && pendingAuthDestination)
      ? { destination: pendingRouteNotificationUrl, reason: 'notification' as const }
      : resolveAppStartupDecision({
      hasUser: Boolean(user),
      onboardingState,
      pendingNotificationUrl,
      pendingAuthDestination,
      defaultDestination: explicitDestination,
    });
    engageDecision(decision, { startup: true });
  }, [
    engageDecision,
    isNavigationReady,
    initialLaunchUrl,
    onboardingState,
    onStartupCommitted,
    pathname,
    pendingNotificationUrl,
    pendingAuthDestination,
    pendingRouteNotificationUrl,
    startupReady,
    user,
  ]);

  useEffect(() => {
    if (!isNavigationReady || !startupReady || !hasInitialNavigated.current) return;
    if (!pendingAuthDestination) {
      if (authReturnOnboardingOwned.current && pathname === '/onboarding' && isOnboardingTerminal(onboardingState)) {
        // The intent can expire while an onboarding write is in flight. Its
        // screen has delegated navigation to us; still finish the chosen path.
        authReturnOnboardingOwned.current = null;
        const fallback = resolveAppStartupDecision({
          hasUser: Boolean(user),
          onboardingState,
          defaultDestination: onboardingState.status === 'completed' && onboardingState.selectedPath === 'dictionary'
            ? { pathname: '/symbol-dictionary', params: { source: 'onboarding' } }
            : '/recording',
        });
        return runAfterNavigationMount(() => engageDecision(fallback));
      }
      return;
    }
    const decision = resolveAppStartupDecision({
      hasUser: Boolean(user),
      onboardingState,
      pendingAuthDestination,
    });
    if (decision.reason === 'auth_return') return runAfterNavigationMount(() => engageDecision(decision));
    else if (decision.reason === 'default' && (pathname === '/onboarding' || pathname.startsWith('/auth/callback'))) {
      return runAfterNavigationMount(() => engageDecision(decision));
    }
  }, [engageDecision, isNavigationReady, onboardingState, pathname, pendingAuthDestination, startupReady, user]);

  useEffect(() => {
    if (Platform.OS !== 'web') {
      const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
        if (isDreamCaptureResponse(response)) {
          // Clear the replayable response only once the words are kept, so a
          // failed write is retried from the last response at next launch.
          void captureDreamFromNotificationResponse(response)
            .then(() => clearDreamCaptureResponse(response))
            .catch((error) => {
              if (__DEV__) console.warn('[RootLayoutNav] Unable to keep a dictated dream', error);
            });
          return;
        }
        void enqueueNotification(response.notification);
      });

      return () => {
        subscription.remove();
      };
    }
  }, [enqueueNotification]);

  useEffect(() => {
    if (
      (!pendingNotificationUrl && !pendingRouteNotificationUrl) ||
      !isNavigationReady ||
      !startupReady ||
      !hasInitialNavigated.current ||
      notificationWinningDestination
    ) {
      return;
    }

    const decision = pendingRouteNotificationUrl && !(user && pendingAuthDestination)
      ? { destination: pendingRouteNotificationUrl, reason: 'notification' as const }
      : resolveAppStartupDecision({
      hasUser: Boolean(user),
      onboardingState,
      pendingNotificationUrl,
      pendingAuthDestination,
        });
    if (decision.reason === 'notification') {
      engageDecision(decision);
    }
  }, [
    engageDecision,
    isNavigationReady,
    notificationWinningDestination,
    onboardingState,
    pendingNotificationUrl,
    pendingAuthDestination,
    pendingRouteNotificationUrl,
    startupReady,
    user,
  ]);

  // Keep the system bars legible over fixed night artwork, including the Android gesture area.
  const nightScene = pathname === '/onboarding' || pathname === '/sleep-sounds' || pathname.startsWith('/symbol-detail/');
  const windowMode = Platform.OS !== 'web' && nightScene ? 'dark' : mode;
  return <RootNavigator mode={windowMode} nonCriticalStartupEnabled={nonCriticalStartupEnabled} />;
}

/**
 * The providers and navigators under the root. Kept apart from RootLayoutNav, which
 * re-renders on every route change (pathname and search params) and cannot be compiled
 * by React Compiler: inline there, this tree was rebuilt on each navigation and every
 * mounted tab, header and provider below it rendered again. It depends on two values.
 */
const RootNavigator = memo(function RootNavigator({
  mode,
  nonCriticalStartupEnabled,
}: {
  mode: ReturnType<typeof useTheme>['mode'];
  nonCriticalStartupEnabled: boolean;
}) {
  // The gesture area can still expose the window below the React surface.
  useEffect(() => {
    if (Platform.OS === 'android') {
      void setBackgroundColorAsync(getNoctaliaPalette(mode).background).catch(() => {});
    }
  }, [mode]);

  return (
    <NavigationThemeProvider value={mode === 'dark' ? DarkTheme : DefaultTheme}>
      {/* Let the artwork reach the clock. Screens already inset their controls. */}
      <KeyboardProviderComponent statusBarTranslucent={Platform.OS === 'android' ? true : undefined}>
        <JournalRuntime>
          {/* Startup redirects happen behind the custom splash. Disabling that
              one native transition avoids scheduling transition work for a
              surface that is immediately detached; later navigation keeps the
              normal platform animation. */}
          <OfflineModelPromptProvider>
          <QuickSettingsProvider>
          <DesktopShell>
          <Stack
            screenOptions={{
              animation: nonCriticalStartupEnabled ? 'default' : 'none',
              // iOS asks the visible native screen for its preferred style. The
              // React Native status bar alone cannot override that controller.
              statusBarStyle: Platform.OS === 'ios' ? (mode === 'dark' ? 'light' : 'dark') : undefined,
            }}
            unstable_screenErrorBoundary={RouteScreenErrorFallback}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="settings" options={{ headerShown: false }} />
            <Stack.Screen name="onboarding" options={{ headerShown: false }} />
            {/* Capture is a peer in the bottom navigation even though its route
                sits above the tabs. It follows the same instant tab switch. */}
            <Stack.Screen name="recording" options={{ headerShown: false, animation: 'none' }} />
            {/* Repeated Android detail transitions redraw the retained journal;
                measured draw stalls exceed a frame. Keep this frequent route instant.
                The capture seal already animates the saved dream's arrival. A second
                native fade blocks the first touch while its buttons are already visible. */}
            <Stack.Screen name="journal/[id]" options={({ route }) => ({
              headerShown: false,
              scrollEdgeEffects: { top: 'hidden' },
              ...(Platform.OS === 'android'
                ? { animation: 'none' as const }
                : arrivesFromSeal(route)
                  ? { animation: 'none' as const }
                  : {}),
            })} />
            <Stack.Screen name="dream-chat/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="dream-categories/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="symbol-dictionary" options={{ headerShown: false }} />
            <Stack.Screen name="symbol-detail/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="dream-guides" options={{ headerShown: false }} />
            <Stack.Screen name="dream-guide/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="ritual/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="sleep-sounds" options={{ headerShown: false }} />
            <Stack.Screen name="paywall" options={{ headerShown: false }} />
            <Stack.Screen name="weekly-recap" options={{ headerShown: false }} />
            <Stack.Screen name="moon-letter" options={{ headerShown: false }} />
            <Stack.Screen name="constellations" options={{ headerShown: false }} />
            <Stack.Screen name="constellation/[key]" options={{ headerShown: false }} />
            <Stack.Screen name="collection" options={{ headerShown: false }} />
            {/* Lucid screens live under apps/lucid/app only (Lucid's own router root). */}
            <Stack.Screen name="auth/reset-password" options={{ headerShown: false }} />
          </Stack>
          </DesktopShell>
          </QuickSettingsProvider>
          </OfflineModelPromptProvider>
          <AiConsentModalHost /><EngagementRemindersHost /><HomeWidgetsHost /><NotificationDreamImportHost /><BadgeLedgerHost /><GuideReadingHost /><AnalysisFlightIndicator />
          {__DEV__ && isMockModeEnabled() && isMockDataToggleRequested() ? <MockDataToggle /> : null}
          <VercelAnalytics />
          <VercelSpeedInsights />
        </JournalRuntime>
        {/* One owner across retained routes. Also supplies the initial style for native modals. */}
        <StatusBar barStyle={mode === 'dark' ? 'light-content' : 'dark-content'} animated />
        {Platform.OS === 'android' ? <NavigationBar barStyle={mode === 'dark' ? 'light-content' : 'dark-content'} /> : null}
      </KeyboardProviderComponent>
    </NavigationThemeProvider>
  );
});

function JournalRuntime({ children }: React.PropsWithChildren) {
  return <DreamsProvider>{children}</DreamsProvider>;
}

/**
 * App root layout.
 *
 * Bootstraps fonts and language preference, mounts providers, and renders the
 * navigation tree (plus the still startup splash).
 */
function RootLayout() {
  const [fontsStartedAt] = useState(() => globalThis.performance?.now?.() ?? Date.now());
  const [fontsLoaded, fontError] = useFonts(APP_FONTS);
  const [showCustomSplash, setShowCustomSplash] = useState(true);
  const [languageBootstrapped, setLanguageBootstrapped] = useState(false);
  const [startupDestinationCommitted, setStartupDestinationCommitted] = useState(false);
  // Every platform waits for the first screen's first frame: the still splash leaves
  // without a fade, so it must not uncover a screen that has not drawn yet.
  const [startupDestinationPainted, setStartupDestinationPainted] = useState(false);
  const [initialLanguagePreference, setInitialLanguagePreference] = useState<LanguagePreference>('auto');
  const splashTimedOut = useSplashFailsafe(showCustomSplash);
  const shouldShowCustomSplash = showCustomSplash;
  const fontsSettled = fontsLoaded || Boolean(fontError) || splashTimedOut;
  const startupSplashPrerequisitesReady =
    languageBootstrapped && startupDestinationCommitted;
  const shouldFadeSplash =
    startupSplashPrerequisitesReady && startupDestinationPainted;
  const locales = useLocales();
  const primaryLocale = locales[0];
  const hasBootstrappedLanguage = useRef(false);

  const systemLanguage = useMemo(
    () => normalizeAppLanguage(primaryLocale?.languageCode),
    [primaryLocale?.languageCode]
  );

  useEffect(() => {
    markPerformance('startup.root_mounted');
    void applyStabilityReportsPreference();
  }, []);

  useEffect(() => {
    if (fontsLoaded || fontError) markPerformance('startup.fonts_settled', {
      success: fontsLoaded,
      duration_ms: Math.round((globalThis.performance?.now?.() ?? Date.now()) - fontsStartedAt),
    });
  }, [fontsLoaded, fontError, fontsStartedAt]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    // Lazy and best-effort: release diagnostics must not hold up navigation.
    void loadRuntimeIdentity()
      .then(({ reportRuntimeIdentity }) => reportRuntimeIdentity())
      .catch(() => { /* Optional diagnostic unavailable; never log a raw native error. */ });
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web' || !startupDestinationCommitted) return;
    // Lucid moved to its own app: clear notifications the former in-app trainer
    // scheduled, so they stop firing into a route Dreamer no longer has.
    // Owner marker of apps/lucid/core/services/notifications (reminders and night cues);
    // inlined so Dreamer does not bundle the Lucid domain model for this cleanup.
    // It reads every scheduled notification, so it waits until the first screen is
    // shown and the JS thread is idle instead of running during startup.
    const task = scheduleIdleTask(() => {
      void Promise.resolve()
        .then(() => Notifications.getAllScheduledNotificationsAsync())
        .then((scheduled) => Promise.all(scheduled
          .filter((request) => request.content.data?.noctaliaNotificationOwner === 'lucid-trainer')
          .map((request) => Notifications.cancelScheduledNotificationAsync(request.identifier))))
        .catch(() => { /* Best effort; a remaining reminder only opens the app. */ });
    });
    return () => task.cancel();
  }, [startupDestinationCommitted]);

  useEffect(() => {
    if (hasBootstrappedLanguage.current) {
      return;
    }

    hasBootstrappedLanguage.current = true;
    let active = true;

    const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

    void attempt(async () => {
      const preference = await Promise.race([
        getLanguagePreference(),
        sleep(750).then(() => 'auto' as LanguagePreference),
      ]);
      if (!active) {
        return;
      }
      setInitialLanguagePreference(preference);

      const effectiveLanguage = resolveEffectiveLanguage(preference, systemLanguage);
      setProductAnalyticsLocale(effectiveLanguage);

      await Promise.race([loadTranslations(effectiveLanguage).then(() => undefined), sleep(1500)]);
    }, {
      catch: (error) => {
        if (__DEV__) {
          console.warn('[RootLayout] Failed to bootstrap language preference', error);
        }
      },
      finally: () => {
        if (active) {
          markPerformance('startup.language_ready');
          setLanguageBootstrapped(true);
        }
      },
    });

    return () => {
      active = false;
    };
  }, [systemLanguage]);

  useEffect(() => {
    if (!fontsSettled) {
      return;
    }

    const hideAsync = async () => {
      try {
        await SplashScreen.hideAsync();
        markPerformance('startup.native_splash_hidden');
      } catch (error) {
        console.warn('Unable to hide native splash screen', error);
      }
    };

    // Taken away as the app is about to draw, it would leave the bare window in sight, white or
    // black: it stays until the app's own cover, which looks the same, is on screen.
    return scheduleAfterStartupPaint(() => void hideAsync());
  }, [fontsSettled]);

  useEffect(() => {
    if (!startupSplashPrerequisitesReady || startupDestinationPainted) {
      return;
    }

    return scheduleAfterStartupPaint(() => {
      markPerformance('startup.destination_painted');
      setStartupDestinationPainted(true);
    });
  }, [startupDestinationPainted, startupSplashPrerequisitesReady]);

  // Measure the visible destination, after the cover has actually unmounted and
  // its replacement has painted. Route readiness alone can still be hidden.
  const startupInteractiveMarked = useRef(false);
  useEffect(() => {
    if (showCustomSplash || startupInteractiveMarked.current) return;
    return scheduleAfterStartupPaint(() => {
      if (startupInteractiveMarked.current) return;
      startupInteractiveMarked.current = true;
      markPerformance('startup.interactive');
      markStartupInteractive();
    });
  }, [showCustomSplash]);

  useEffect(() => {
    if (showCustomSplash) return;
    return loadScreensWhenIdle();
  }, [showCustomSplash]);

  useEffect(() => {
    if (!shouldFadeSplash) return;
    markPerformance('startup.custom_splash_outro_started');
  }, [shouldFadeSplash]);

  useEffect(() => {
    configureNotificationHandler();
    void registerDreamCaptureBackgroundTask();
  }, []);

  useEffect(() => {
    if (!startupDestinationCommitted) return;

    return scheduleProductBootstrap(
      'journal',
      (callback) => scheduleIdleTask(callback),
      (action, error) => {
        if (__DEV__) console.warn(`[RootLayout] ${action} failed:`, error);
      }
    );
  }, [startupDestinationCommitted]);

  const handleSplashFinished = useCallback(() => {
    setShowCustomSplash(false);
  }, []);

  const handleStartupCommitted = useCallback(() => {
    markPerformance('startup.route_committed');
    setStartupDestinationCommitted(true);
  }, []);

  if (!fontsSettled) {
    return null;
  }

  return (
    <GestureHandlerRootView style={ROOT_VIEW_STYLE}>
      <ErrorBoundary>
        {languageBootstrapped ? (
          <LanguageProvider initialPreference={initialLanguagePreference}>
            <ThemeProvider>
              <AuthProvider onAccountSwitch={clearPreviousAccountState} getSignedInReturnHref={getPaywallReturnHref} onUserScope={setDreamMediaScope}>
                <OnboardingProvider>
                  <SubscriptionProvider onAccessConfirmed={invalidateDreamQuotas}>
                    <StartupRouteProvider routeCommitted={startupDestinationCommitted}>
                      <RootLayoutNav
                        nonCriticalStartupEnabled={startupDestinationCommitted}
                        onStartupCommitted={handleStartupCommitted}
                      />
                    </StartupRouteProvider>
                    <WhatsNewModalHost ready={!shouldShowCustomSplash} />
                  </SubscriptionProvider>
                </OnboardingProvider>
              </AuthProvider>
            </ThemeProvider>
          </LanguageProvider>
        ) : null}
      </ErrorBoundary>
      {shouldShowCustomSplash && (
        <StartupSplashScreen done={shouldFadeSplash} onDone={handleSplashFinished} />
      )}
    </GestureHandlerRootView>
  );
}

// EAS Observe records production startup times, unhandled errors and native crashes
// (Android and iOS; a no-op on web and in Expo Go). It marks the first render here.
export default wrapObservedRoot(RootLayout);
