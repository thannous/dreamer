/* @jest-environment jsdom */
import React from 'react';
import { URL as NodeURL } from 'node:url';
import { act, cleanup, render, screen } from '@testing-library/react';

let mockLucid = true;
let mockPathname = '/lucid';
let mockPreferenceLoaded = true;
let mockAuthLoading = false;
const mockInitialUrl = jest.fn().mockResolvedValue(null);
let mockUser: { id: string } | null = null;
// Real DreamsProvider calls this boundary; no Journal pipeline can mount without it.
// This isolates composition, not real network traffic or the hook's own behavior.
const mockJournal = jest.fn(() => ({ dreams: [], loaded: true, persistenceState: {}, activeAnalysis: null }));
const mockMigration = jest.fn().mockResolvedValue(undefined);
const mockDreamMigration = jest.fn().mockResolvedValue(undefined);
const mockMark = jest.fn();
let mockNotificationListener: ((response: any) => void) | undefined;
const mockReplace = jest.fn();
const mockGuestSession = jest.fn();
const mockNavigation = { isReady: () => true, addListener: () => () => undefined };
const mockChildren = ({ children }: React.PropsWithChildren) => <>{children}</>;

jest.mock('@/global.css', () => ({}));
jest.mock('react-native', () => ({
  ...jest.requireActual('@/tests/react-native-stub'),
  StatusBar: () => null,
  Platform: { OS: 'ios' },
  LogBox: { ignoreLogs: jest.fn() },
  InteractionManager: { runAfterInteractions: (fn: () => void) => { fn(); return { cancel: jest.fn() }; } },
  Linking: { getInitialURL: () => mockInitialUrl(), addEventListener: () => ({ remove: jest.fn() }) },
}));
jest.mock('react-native-gesture-handler', () => ({ GestureHandlerRootView: ({ children }: React.PropsWithChildren) => <>{children}</> }));
jest.mock('@zoontek/react-native-navigation-bar', () => ({ NavigationBar: () => null }));
jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));
jest.mock('expo-localization', () => ({ useLocales: () => [{ languageCode: 'en' }] }));
jest.mock('expo-splash-screen', () => ({ preventAutoHideAsync: jest.fn().mockResolvedValue(undefined), hideAsync: jest.fn().mockResolvedValue(undefined) }));
jest.mock('expo-notifications', () => ({ setNotificationHandler: jest.fn(), getLastNotificationResponse: () => null, clearLastNotificationResponse: jest.fn(), addNotificationResponseReceivedListener: (listener: (response: any) => void) => { mockNotificationListener = listener; return { remove: jest.fn() }; } }));
jest.mock('expo-router/react-navigation', () => ({ ThemeProvider: ({ children }: React.PropsWithChildren) => <>{children}</>, DarkTheme: {}, DefaultTheme: {} }));
jest.mock('expo-router', () => {
  const Stack = Object.assign(({ children }: React.PropsWithChildren) => <>{children}</>, {
    Screen: ({ name }: { name: string }) => <div data-testid={`route:${name}`} />,
    Protected: ({ guard, children }: React.PropsWithChildren<{ guard: boolean }>) => guard ? <>{children}</> : null,
  });
  return { Stack, router: { replace: mockReplace, push: jest.fn() }, usePathname: () => mockPathname, useNavigationContainerRef: () => mockNavigation, useRootNavigationState: () => ({ key: 'root' }) };
});
jest.mock('@/shared/platform/appVariant', () => ({ get isLucidTrainer() { return mockLucid; } }));
jest.mock('@/shared/auth/AuthContext', () => ({ AuthProvider: (props: React.PropsWithChildren) => mockChildren(props), useAuth: () => ({ user: mockUser, loading: mockAuthLoading }) }));
// A sign-in dialog drawn anywhere under Lucid's providers, to see which sheet the shared code gets.
let mockSheetProbe = false;
jest.mock('@/apps/lucid/core/context/LucidTrainerContext', () => ({ LucidTrainerProvider: ({ children }: React.PropsWithChildren) => {
  const { AuthBottomSheet } = require('@/shared/auth/ui/AuthBottomSheet');
  return <>{children}{mockSheetProbe ? <AuthBottomSheet visible onClose={() => undefined} title="Sign in" actions={{ primaryLabel: 'Continue', onPrimary: () => undefined }} /> : null}</>;
} }));
jest.mock('@/apps/lucid/core/ui/LucidAuthBottomSheet', () => ({ __esModule: true, default: ({ title }: { title: string }) => <div data-testid="lucid-auth-sheet">{title}</div> }));
jest.mock('@/shared/ui/StandardBottomSheet', () => ({ StandardBottomSheet: () => <div data-testid="standard-auth-sheet" /> }));
jest.mock('@/apps/dreamer/features/onboarding/OnboardingContext', () => ({ OnboardingProvider: (props: React.PropsWithChildren) => mockChildren(props), useOnboarding: () => ({ loading: false, scope: mockUser ? `user:${mockUser.id}` : 'guest', state: { status: 'completed', pendingRecordingIntent: null } }) }));
jest.mock('@/shared/i18n/LanguageContext', () => ({ LanguageProvider: (props: React.PropsWithChildren) => mockChildren(props), useLanguage: () => ({ language: 'en', loaded: mockPreferenceLoaded }) }));
jest.mock('@/shared/design/ThemeContext', () => ({ ThemeProvider: (props: React.PropsWithChildren) => mockChildren(props), useTheme: () => ({ mode: 'dark' }) }));
jest.mock('@/shared/subscription/SubscriptionContext', () => ({ SubscriptionProvider: (props: React.PropsWithChildren) => mockChildren(props) }));
jest.mock('@/apps/dreamer/features/journal/useDreamJournal', () => ({ useDreamJournal: () => mockJournal() }));
jest.mock('@/shared/subscription/useSubscriptionInitialize', () => ({ useSubscriptionInitialize: jest.fn() }));
jest.mock('@/shared/platform/useAppState', () => ({ useAppState: jest.fn() }));
jest.mock('@/shared/design/usePrefersReducedMotion', () => ({ usePrefersReducedMotion: () => true }));
jest.mock('@/shared/platform/useSplashFailsafe', () => ({ useSplashFailsafe: () => false }));
jest.mock('@/shared/ui/StartupSplashScreen', () => ({ __esModule: true, default: () => null, STARTUP_SPLASH_MINIMUM_VISIBLE_MS: 0 }));
jest.mock('@/shared/ui/ErrorBoundary', () => ({ ErrorBoundary: (props: React.PropsWithChildren) => mockChildren(props) }));
jest.mock('@/apps/dreamer/features/analysis/AnalysisFlightIndicator', () => ({ AnalysisFlightIndicator: () => <div data-testid="analysis-host" /> }));
jest.mock('@/apps/dreamer/core/notifications/EngagementRemindersHost', () => ({ EngagementRemindersHost: () => <div data-testid="reminders-host" /> }));
jest.mock('@/apps/dreamer/core/ui/WhatsNewModal', () => ({ WhatsNewModalHost: () => null }));
jest.mock('@/apps/dreamer/core/web/VercelAnalytics', () => ({ VercelAnalytics: () => null }));
jest.mock('@/apps/dreamer/core/web/VercelSpeedInsights', () => ({ VercelSpeedInsights: () => null }));
jest.mock('@/shared/i18n/i18n', () => ({ loadTranslations: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/shared/analytics/analytics', () => ({ trackProductEvent: jest.fn() }));
jest.mock('@/shared/analytics/productAnalytics', () => ({ setProductAnalyticsLocale: jest.fn() }));
jest.mock('@/shared/platform/performanceTrace', () => ({ markPerformance: (...args: unknown[]) => mockMark(...args) }));
jest.mock('@/shared/auth/guestSession', () => ({ initGuestSession: () => mockGuestSession() }));
jest.mock('@/shared/auth/auth', () => ({ initializeGoogleSignIn: jest.fn() }));
jest.mock('@/apps/dreamer/features/quota/providers/GuestAnalysisCounter', () => ({ migrateExistingGuestQuota: () => mockMigration() }));
jest.mock('@/apps/dreamer/features/quota/providers/GuestDreamCounter', () => ({ migrateExistingGuestDreamRecording: () => mockDreamMigration() }));
jest.mock('@/apps/dreamer/core/notifications', () => ({ configureNotificationHandler: jest.fn() }));


// Root source is checked by typecheck:app (which includes generated CSS declarations).
const RootLayout: React.ComponentType = require('@/apps/lucid/core/ui/LucidRootLayout').default;

async function mountStartup() {
  const view = render(<RootLayout />);
  for (let index = 0; index < 8; index += 1) {
    await act(async () => { jest.advanceTimersByTime(100); await Promise.resolve(); });
  }
  return view;
}

describe('dedicated Lucid composition', () => {
  beforeEach(() => {
    global.URL = NodeURL as unknown as typeof URL;
    require('react-native').Platform.OS = 'ios';
    window.history.replaceState({}, '', '/');
    jest.useFakeTimers(); jest.clearAllMocks(); mockPathname = '/lucid';
    mockAuthLoading = false; mockPreferenceLoaded = true; mockInitialUrl.mockResolvedValue(null);
  });
  afterEach(() => { cleanup(); jest.useRealTimers(); });

  it.each([null, { id: 'account-with-journal' }])('mounts only Lucid and shared auth for %j', async (user) => {
    mockUser = user;
    await mountStartup();
    expect(screen.getByTestId('route:lucid')).toBeTruthy();
    expect(screen.getByTestId('route:auth/reset-password')).toBeTruthy();
    expect(screen.getByTestId('route:auth/callback')).toBeTruthy();
    expect(screen.queryByTestId('route:recording')).toBeNull();
    expect(mockJournal).not.toHaveBeenCalled();
    expect(mockGuestSession).not.toHaveBeenCalled();
    expect(mockMigration).not.toHaveBeenCalled();
    expect(mockDreamMigration).not.toHaveBeenCalled();
    expect(mockMark).toHaveBeenCalledWith('startup.route_committed');
  });

  it('preserves the browser launch URL without consulting the native linking API', async () => {
    require('react-native').Platform.OS = 'web';
    mockPathname = '/lucid/morning';
    window.history.replaceState({}, '', '/lucid/morning?source=notification#resume');
    await mountStartup();
    expect(mockInitialUrl).not.toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledWith('/lucid/morning?source=notification#resume');
  });

  it('does not wait indefinitely for preference storage', async () => {
    mockPreferenceLoaded = false;
    await mountStartup();
    expect(screen.getByTestId('route:lucid')).toBeTruthy();
  });

  it('rejects Journal notification targets and deduplicates Lucid response delivery', async () => {
    await mountStartup();
    const response = (url: string, identifier: string) => ({ notification: { request: { identifier, content: { data: { url } } } } });
    await act(async () => { mockNotificationListener?.(response('/recording', 'journal')); });
    expect(mockReplace).not.toHaveBeenCalled();
    await act(async () => { mockNotificationListener?.(response('/lucid/morning', 'morning')); });
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledWith('/lucid/morning');
    await act(async () => { mockNotificationListener?.(response('/lucid/morning', 'morning')); });
    expect(mockReplace).toHaveBeenCalledTimes(1);
  });

  it('retains notification intent until authentication and destination are ready', async () => {
    mockAuthLoading = true;
    const view = await mountStartup();
    const notifications = require('expo-notifications');
    await act(async () => { mockNotificationListener?.({ notification: { request: { identifier: 'pending', content: { data: { url: '/lucid/morning' } } } } }); });
    expect(mockReplace).not.toHaveBeenCalled();
    expect(notifications.clearLastNotificationResponse).not.toHaveBeenCalled();
    mockAuthLoading = false;
    await act(async () => { view.rerender(<RootLayout />); });
    expect(mockReplace).toHaveBeenCalledWith('/lucid/morning');
    mockPathname = '/lucid/morning';
    await act(async () => { view.rerender(<RootLayout />); });
    expect(notifications.clearLastNotificationResponse).toHaveBeenCalledTimes(1);
  });

  it('commits the protected onboarding destination', async () => {
    mockPathname = '/lucid/onboarding';
    await mountStartup();
    expect(mockMark).toHaveBeenCalledWith('startup.route_committed');
  });

  it("draws the shared sign-in dialogs with Lucid's sheet", async () => {
    mockSheetProbe = true;
    try {
      await mountStartup();
      expect(screen.getByTestId('lucid-auth-sheet').textContent).toBe('Sign in');
      expect(screen.queryByTestId('standard-auth-sheet')).toBeNull();
    } finally {
      mockSheetProbe = false;
    }
  });

  it('preserves cold auth callback parameters', async () => {
    mockPathname = '/auth/callback';
    mockInitialUrl.mockResolvedValue('noctalia-lucid://auth/callback?code=synthetic');
    await mountStartup();
    expect(mockReplace).toHaveBeenCalledWith('/auth/callback?code=synthetic');
    expect(mockReplace).not.toHaveBeenCalledWith('/lucid');
    expect(mockMark).toHaveBeenCalledWith('startup.route_committed');
  });
});
