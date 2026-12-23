import { scheduleIdleTask } from '@/shared/platform/scheduleIdleTask';
import '@/global.css';
import 'react-native-reanimated';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { DarkTheme, DefaultTheme, ThemeProvider as NavigationThemeProvider } from 'expo-router/react-navigation';
import { useFonts } from 'expo-font';
import { APP_FONTS } from '@/shared/design/appFonts';
import * as Notifications from 'expo-notifications';
import { Stack, router, usePathname, useRootNavigationState, type Href } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Linking, NativeModules, Platform, StatusBar } from 'react-native';
import { NavigationBar } from '@zoontek/react-native-navigation-bar';
import StartupSplashScreen, {
  STARTUP_SPLASH_MINIMUM_VISIBLE_MS,
} from '@/shared/ui/StartupSplashScreen';
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary';
import { AuthProvider, useAuth } from '@/shared/auth/AuthContext';
import { AuthBottomSheetProvider } from '@/shared/auth/ui/AuthBottomSheet';
import LucidAuthBottomSheet from '@/apps/lucid/core/ui/LucidAuthBottomSheet';
import { LanguageProvider, useLanguage } from '@/shared/i18n/LanguageContext';
import { LucidTrainerProvider } from '@/apps/lucid/core/context/LucidTrainerContext';
import { StartupRouteProvider } from '@/shared/platform/StartupRouteContext';
import { SubscriptionProvider } from '@/shared/subscription/SubscriptionContext';
import { ThemeProvider, useTheme } from '@/shared/design/ThemeContext';
import { usePrefersReducedMotion } from '@/shared/design/usePrefersReducedMotion';
import { useSplashFailsafe } from '@/shared/platform/useSplashFailsafe';
import { useSubscriptionInitialize } from '@/shared/subscription/useSubscriptionInitialize';
import { initializeGoogleSignIn } from '@/shared/auth/auth';
import { isMockModeEnabled } from '@/shared/platform/env';
import { loadTranslations } from '@/shared/i18n/i18n';
import { isSafeLucidNotificationRoute } from '@/apps/lucid/core/lib/routes';
import { createNotificationResponseTracker } from '@/shared/platform/notificationResponse';
import { markPerformance } from '@/shared/platform/performanceTrace';
import { scheduleAfterStartupPaint } from '@/shared/platform/startupPaint';
import { lucidStartupDestination, normalizedLucidDestination } from './rootNavigation';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

// Lucid's expo-splash-screen config in app.config.ts (imageWidth 220 on both platforms).
const LUCID_NATIVE_SPLASH = { logoSize: 220, backgroundColor: '#201131' };
const ROOT_VIEW_STYLE = { flex: 1 } as const;
const KeyboardProviderComponent: React.ComponentType<React.PropsWithChildren> =
  Platform.OS !== 'web' && NativeModules?.KeyboardController
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    ? require('react-native-keyboard-controller/src/animated').KeyboardProvider
    : ({ children }) => <>{children}</>;

// Expo notifications are an external source. Subscribe before restoring the
// last response, so a tap arriving during mount cannot fall between the two.
function createNotificationSource() {
  let snapshot: { id: string; url: Href } | null = null;
  return {
    getSnapshot: () => snapshot,
    subscribe: (onChange: () => void) => {
      if (Platform.OS === 'web') return () => undefined;
      const receive = (response: Notifications.NotificationResponse | null) => {
        const request = response?.notification.request;
        const url = request?.content.data?.url;
        if (!request || !isSafeLucidNotificationRoute(url) || snapshot?.id === request.identifier) return;
        snapshot = { id: request.identifier, url };
        onChange();
      };
      const subscription = Notifications.addNotificationResponseReceivedListener(receive);
      try { receive(Notifications.getLastNotificationResponse()); }
      catch (error) {
        if (__DEV__) console.warn('[LucidRootLayout] Notification restoration failed', error);
      }
      return () => subscription.remove();
    },
  };
}

function LucidRootNavigation({ nonCriticalStartupEnabled, onStartupCommitted }: {
  nonCriticalStartupEnabled: boolean; onStartupCommitted: () => void;
}) {
  const { mode } = useTheme();
  const { loading } = useAuth();
  const pathname = usePathname();
  const navigation = useRootNavigationState();
  const tracker = useRef(createNotificationResponseTracker());
  const started = useRef(false);
  const [launchUrl, setLaunchUrl] = useState<string | null | undefined>(() =>
    Platform.OS === 'web' ? (typeof window === 'undefined' ? null : window.location.href) : undefined
  );
  const [notificationSource] = useState(createNotificationSource);
  const pending = useSyncExternalStore(notificationSource.subscribe, notificationSource.getSnapshot, () => null);
  const navigationIntent = useRef<{ destination: Href; notificationId: string | null; engaged: boolean } | null>(null);
  useSubscriptionInitialize({ enabled: nonCriticalStartupEnabled });

  useEffect(() => {
    let active = true;
    if (Platform.OS === 'web') return;
    void Linking.getInitialURL().then(
      (url) => { if (active) setLaunchUrl(url); },
      () => { if (active) setLaunchUrl(null); }
    );
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!navigation?.key || loading || launchUrl === undefined) return;
    // The notification subscription runs before this effect, including its
    // synchronous restoration; read that external snapshot for the first route.
    const notification = notificationSource.getSnapshot();
    if (notification && tracker.current.claim(notification.id)) {
      navigationIntent.current = { destination: notification.url, notificationId: notification.id, engaged: false };
    } else if (!started.current) {
      navigationIntent.current = {
        destination: lucidStartupDestination(launchUrl, pathname, Platform.OS === 'web'),
        notificationId: null, engaged: false,
      };
    }
    started.current = true;
    const intent = navigationIntent.current;
    if (!intent) return;
    const { destination } = intent;
    if (!intent.engaged) {
      intent.engaged = true;
      if (String(destination).includes('?') || String(destination).includes('#') ||
          normalizedLucidDestination(destination) !== normalizedLucidDestination(pathname)) {
        router.replace(destination);
      }
    }
    if (normalizedLucidDestination(destination) === normalizedLucidDestination(pathname) ||
        (String(destination).startsWith('/lucid') && pathname === '/lucid/onboarding') ||
        (String(destination).startsWith('/auth/callback') && pathname.startsWith('/lucid'))) {
      if (intent.notificationId && Platform.OS !== 'web') {
        try { Notifications.clearLastNotificationResponse(); } catch { /* The response tracker prevents replay. */ }
      }
      navigationIntent.current = null;
      onStartupCommitted();
    }
  }, [launchUrl, loading, navigation?.key, notificationSource, onStartupCommitted, pathname, pending]);

  return <NavigationThemeProvider value={mode === 'dark' ? DarkTheme : DefaultTheme}>
    <KeyboardProviderComponent>
      <Stack
        screenOptions={{
          animation: nonCriticalStartupEnabled ? 'default' : 'none',
          ...(Platform.OS === 'ios'
            ? { statusBarStyle: mode === 'dark' ? 'light' : 'dark' }
            : {}),
        }}
      >
        <Stack.Screen name="lucid" options={{ headerShown: false }} />
        <Stack.Screen name="auth/reset-password" options={{ headerShown: false }} />
        <Stack.Screen name="auth/callback" options={{ headerShown: false }} />
        <Stack.Screen name="auth/callback/success" options={{ headerShown: false }} />
      </Stack>
      <StatusBar barStyle={mode === 'dark' ? 'light-content' : 'dark-content'} animated />
      {Platform.OS === 'android' ? <NavigationBar barStyle={mode === 'dark' ? 'light-content' : 'dark-content'} /> : null}
    </KeyboardProviderComponent>
  </NavigationThemeProvider>;
}

export default function LucidRootLayout() {
  return <LanguageProvider><LucidRootContent /></LanguageProvider>;
}

function LucidRootContent() {
  const [fontsLoaded, fontError] = useFonts(APP_FONTS);
  const [showCustomSplash, setShowCustomSplash] = useState(true);
  const [splashDelayElapsed, setSplashDelayElapsed] = useState(false);
  const [languageBootstrapped, setLanguageBootstrapped] = useState(false);
  const [startupDestinationCommitted, setStartupDestinationCommitted] = useState(false);
  // Every platform waits for the first screen's first frame: the still splash leaves
  // without a fade, so it must not uncover a screen that has not drawn yet.
  const [startupDestinationPainted, setStartupDestinationPainted] = useState(false);
  const { language, loaded: preferenceLoaded } = useLanguage();
  const [preferenceTimedOut, setPreferenceTimedOut] = useState(false);
  useEffect(() => {
    const timeout = setTimeout(() => setPreferenceTimedOut(true), 750);
    return () => clearTimeout(timeout);
  }, []);
  const splashTimedOut = useSplashFailsafe(showCustomSplash);
  const shouldShowCustomSplash = showCustomSplash;
  const fontsSettled = fontsLoaded || Boolean(fontError) || splashTimedOut;
  const prefersReducedMotion = usePrefersReducedMotion();
  const minimumSplashElapsed =
    prefersReducedMotion || splashTimedOut || splashDelayElapsed;
  const startupSplashPrerequisitesReady =
    minimumSplashElapsed && languageBootstrapped && startupDestinationCommitted;
  const shouldFadeSplash =
    startupSplashPrerequisitesReady && startupDestinationPainted;
  useEffect(() => {
    markPerformance('startup.root_mounted');
  }, []);

  useEffect(() => {
    if (!preferenceLoaded && !preferenceTimedOut) return;
    let active = true;

    const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

    (async () => {
      try {
        await Promise.race([loadTranslations(language).then(() => undefined), sleep(1500)]);
      } catch (error) {
        if (__DEV__) {
          console.warn('[RootLayout] Failed to bootstrap language preference', error);
        }
      } finally {
        if (active) {
          markPerformance('startup.language_ready');
          setLanguageBootstrapped(true);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [language, preferenceLoaded, preferenceTimedOut]);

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
    if (!fontsSettled) return;
    if (prefersReducedMotion || splashTimedOut) return;

    const timer = setTimeout(
      () => setSplashDelayElapsed(true),
      STARTUP_SPLASH_MINIMUM_VISIBLE_MS
    );
    return () => clearTimeout(timer);
  }, [fontsSettled, prefersReducedMotion, splashTimedOut]);

  useEffect(() => {
    if (!startupSplashPrerequisitesReady || startupDestinationPainted) {
      return;
    }

    return scheduleAfterStartupPaint(() => {
      markPerformance('startup.destination_painted');
      setStartupDestinationPainted(true);
    });
  }, [startupDestinationPainted, startupSplashPrerequisitesReady]);

  useEffect(() => {
    if (!shouldFadeSplash) return;
    markPerformance('startup.custom_splash_outro_started');
  }, [shouldFadeSplash]);

  useEffect(() => {
    if (Platform.OS === 'web' || isMockModeEnabled()) return;
    Notifications.setNotificationHandler({ handleNotification: async () => ({
      shouldShowAlert: true, shouldPlaySound: true, shouldSetBadge: false,
      shouldShowBanner: true, shouldShowList: true,
    }) });
  }, []);

  useEffect(() => {
    if (!startupDestinationCommitted) return;

    const task = scheduleIdleTask(() => {
      try { initializeGoogleSignIn(); } catch (error) {
        if (__DEV__) console.warn('[LucidRootLayout] Google initialization failed', error);
      }
    });
    return () => task.cancel();
  }, [startupDestinationCommitted]);

  const handleSplashFinished = useCallback(() => {
    markPerformance('startup.interactive');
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
    // The shared sign-in dialogs draw Lucid's sheet; the provider renders nothing itself.
    <AuthBottomSheetProvider value={LucidAuthBottomSheet}>
    <GestureHandlerRootView style={ROOT_VIEW_STYLE}>
      <ErrorBoundary>
        {languageBootstrapped ? (
          <>
            <ThemeProvider>
              <AuthProvider>

                  <SubscriptionProvider>
                    <LucidTrainerProvider>
                      <StartupRouteProvider routeCommitted={startupDestinationCommitted}>
                        <LucidRootNavigation
                          nonCriticalStartupEnabled={startupDestinationCommitted}
                          onStartupCommitted={handleStartupCommitted}
                        />
                      </StartupRouteProvider>
                    </LucidTrainerProvider>
                  </SubscriptionProvider>

              </AuthProvider>
            </ThemeProvider>
          </>
        ) : null}
      </ErrorBoundary>
      {shouldShowCustomSplash && (
        <StartupSplashScreen
          done={shouldFadeSplash}
          nativeSplash={LUCID_NATIVE_SPLASH}
          onDone={handleSplashFinished}
        />
      )}
    </GestureHandlerRootView>
    </AuthBottomSheetProvider>
  );
}
