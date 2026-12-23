/* @jest-environment jsdom */
import React from 'react';
import { URL as NodeURL } from 'node:url';
import { act, cleanup, render, screen } from '@testing-library/react';
import { clearReturnToPaywallIntent, requestReturnToPaywallIntent } from '@/shared/auth/navigationIntents';
import { getNoctaliaPalette } from '@/shared/design/noctaliaPalette';

let mockPlatform = 'ios';
let mockMode: 'light' | 'dark' = 'dark';
const mockWindowBackground = jest.fn(async (_color: string) => {});
const mockStatusBar = jest.fn();
const mockNavigationBar = jest.fn();
const mockControllerStyle = jest.fn();
const mockTopInset = jest.fn();
const mockReportRuntimeIdentity = jest.fn();
let mockUser: { id: string } | null = null;
let mockPathname = '/recording';
let mockSearchParams: Record<string, string> = {};
let mockAuthReturn: { destination: string; createdAt: number } | null = null;
let mockOnboardingPersisting = false;
let mockOnboardingStatus = 'completed';
let mockOnboardingPath: string | null = null;
let mockPendingRecordingIntent: Record<string, unknown> | null = null;
let mockForeground: (() => void) | undefined;
const mockCompleteAuthReturn = jest.fn().mockResolvedValue(undefined);
// Real DreamsProvider calls this boundary; no Journal pipeline can mount without it.
// This isolates composition, not real network traffic or the hook's own behavior.
const mockJournal = jest.fn(() => ({ dreams: [], loaded: true, persistenceState: {}, activeAnalysis: null }));
const mockMigration = jest.fn().mockResolvedValue(undefined);
const mockDreamMigration = jest.fn().mockResolvedValue(undefined);
const mockMark = jest.fn();
const mockMarkStartupInteractive = jest.fn();
const mockLoadScreens = jest.fn((): (() => void) => () => undefined);
let mockSplashDone = false;
let mockFinishSplash: (() => void) | undefined;
let mockNotificationListener: ((response: any) => void) | undefined;
const mockCaptureDream = jest.fn().mockResolvedValue(true);
const mockReplace = jest.fn();
const mockGuestSession = jest.fn();
const mockNavigation = { isReady: () => true, addListener: () => () => undefined };
const mockChildren = ({ children }: React.PropsWithChildren) => <>{children}</>;
let mockAuthProviderProps: Record<string, unknown> = {};

jest.mock('@/global.css', () => ({}));
jest.mock('react-native-keyboard-controller/src/animated', () => ({
  KeyboardProvider: ({ children, statusBarTranslucent }: React.PropsWithChildren<{ statusBarTranslucent?: boolean }>) => {
    mockTopInset(statusBarTranslucent);
    return <>{children}</>;
  },
}));
jest.mock('expo-system-ui', () => ({ setBackgroundColorAsync: (color: string) => mockWindowBackground(color) }));
jest.mock('@/apps/dreamer/core/lib/runtimeIdentity', () => ({ reportRuntimeIdentity: mockReportRuntimeIdentity }));
jest.mock('react-native', () => ({
  ...jest.requireActual('@/tests/react-native-stub'),
  NativeModules: { KeyboardController: {} },
  StatusBar: ({ barStyle }: { barStyle: string }) => { mockStatusBar(barStyle); return null; },
  Platform: { get OS() { return mockPlatform; } },
  LogBox: { ignoreLogs: jest.fn() },
  InteractionManager: { runAfterInteractions: (fn: () => void) => { fn(); return { cancel: jest.fn() }; } },
  Linking: { getInitialURL: jest.fn().mockResolvedValue(null), addEventListener: () => ({ remove: jest.fn() }) },
}));
jest.mock('react-native-gesture-handler', () => ({ GestureHandlerRootView: ({ children }: React.PropsWithChildren) => <>{children}</> }));
jest.mock('@zoontek/react-native-navigation-bar', () => ({ NavigationBar: ({ barStyle }: { barStyle: string }) => { mockNavigationBar(barStyle); return null; } }));
jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));
jest.mock('expo-localization', () => ({ useLocales: () => [{ languageCode: 'en' }] }));
jest.mock('expo-splash-screen', () => ({ preventAutoHideAsync: jest.fn().mockResolvedValue(undefined), hideAsync: jest.fn().mockResolvedValue(undefined) }));
const mockGetScheduled = jest.fn();
const mockCancelScheduled = jest.fn();
jest.mock('expo-notifications', () => ({ getAllScheduledNotificationsAsync: () => mockGetScheduled(), cancelScheduledNotificationAsync: (id: string) => mockCancelScheduled(id), getLastNotificationResponse: () => null, clearLastNotificationResponse: jest.fn(), addNotificationResponseReceivedListener: (listener: (response: any) => void) => { mockNotificationListener = listener; return { remove: jest.fn() }; } }));
jest.mock('expo-router/react-navigation', () => ({ ThemeProvider: ({ children }: React.PropsWithChildren) => <>{children}</>, DarkTheme: {}, DefaultTheme: {} }));
jest.mock('expo-router', () => {
  const Stack = Object.assign(({ children, screenOptions }: React.PropsWithChildren<{ screenOptions: { statusBarStyle?: string } }>) => {
    mockControllerStyle(screenOptions.statusBarStyle);
    return <>{children}</>;
  }, {
    Screen: ({ name }: { name: string }) => <div data-testid={`route:${name}`} />,
    Protected: ({ guard, children }: React.PropsWithChildren<{ guard: boolean }>) => guard ? <>{children}</> : null,
  });
  return { Stack, router: { replace: mockReplace, push: jest.fn() }, usePathname: () => mockPathname, useGlobalSearchParams: () => mockSearchParams, useNavigationContainerRef: () => mockNavigation, useRootNavigationState: () => ({ key: 'root' }) };
});
jest.mock('@/shared/auth/useAuthReturnIntent', () => ({ useAuthReturnIntent: () => ({ intent: mockAuthReturn, ready: true }) }));
jest.mock('@/shared/auth/returnIntent', () => ({ ...jest.requireActual('@/shared/auth/returnIntent'), completeAuthReturn: (...args: unknown[]) => mockCompleteAuthReturn(...args) }));
jest.mock('@/shared/platform/appVariant', () => ({ isLucidTrainer: false }));
jest.mock('@/shared/auth/AuthContext', () => ({ AuthProvider: (props: React.PropsWithChildren) => { mockAuthProviderProps = props; return mockChildren(props); }, useAuth: () => ({ user: mockUser, loading: false }) }));
jest.mock('@/apps/dreamer/features/onboarding/OnboardingContext', () => ({ OnboardingProvider: (props: React.PropsWithChildren) => mockChildren(props), useOnboarding: () => ({ loading: false, persisting: mockOnboardingPersisting, scope: mockUser ? `user:${mockUser.id}` : 'guest', state: { status: mockOnboardingStatus, selectedPath: mockOnboardingPath, pendingRecordingIntent: mockPendingRecordingIntent } }) }));
jest.mock('@/shared/i18n/LanguageContext', () => ({ LanguageProvider: (props: React.PropsWithChildren) => mockChildren(props) }));
jest.mock('@/shared/design/ThemeContext', () => ({ ThemeProvider: (props: React.PropsWithChildren) => mockChildren(props), useTheme: () => ({ mode: mockMode }) }));
jest.mock('@/shared/subscription/SubscriptionContext', () => ({ SubscriptionProvider: (props: React.PropsWithChildren) => mockChildren(props) }));
jest.mock('@/apps/dreamer/features/journal/useDreamJournal', () => ({ useDreamJournal: () => mockJournal() }));
jest.mock('@/shared/subscription/useSubscriptionInitialize', () => ({ useSubscriptionInitialize: jest.fn() }));
jest.mock('@/shared/platform/useAppState', () => ({ useAppState: (callback: () => void) => { mockForeground = callback; } }));
jest.mock('@/shared/design/usePrefersReducedMotion', () => ({ usePrefersReducedMotion: () => true }));
jest.mock('@/shared/platform/useSplashFailsafe', () => ({ useSplashFailsafe: () => false }));
jest.mock('@/shared/ui/StartupSplashScreen', () => ({
  __esModule: true,
  default: ({ done, onDone }: { done?: boolean; onDone?: () => void }) => {
    mockSplashDone = Boolean(done);
    mockFinishSplash = onDone;
    return <div data-testid="startup-splash" />;
  },
}));
jest.mock('@/shared/ui/ErrorBoundary', () => ({ ErrorBoundary: (props: React.PropsWithChildren) => mockChildren(props) }));
jest.mock('@/apps/dreamer/core/ui/ScreenErrorBoundary', () => ({ RouteScreenErrorFallback: () => null }));
jest.mock('@/shared/platform/observe', () => ({
  applyStabilityReportsPreference: jest.fn(async () => undefined),
  markStartupInteractive: () => mockMarkStartupInteractive(),
  wrapObservedRoot: <P,>(Component: P) => Component,
}));
jest.mock('@/apps/dreamer/core/navigation/loadScreensWhenIdle', () => ({ loadScreensWhenIdle: () => mockLoadScreens() }));
jest.mock('@/apps/dreamer/core/navigation/DesktopShell', () => ({ DesktopShell: (props: React.PropsWithChildren) => mockChildren(props) }));
jest.mock('@/apps/dreamer/features/analysis/AnalysisFlightIndicator', () => ({ AnalysisFlightIndicator: () => <div data-testid="analysis-host" /> }));
jest.mock('@/apps/dreamer/core/notifications/EngagementRemindersHost', () => ({ EngagementRemindersHost: () => <div data-testid="reminders-host" /> }));
jest.mock('@/apps/dreamer/core/notifications/NotificationDreamImportHost', () => ({ NotificationDreamImportHost: () => <div data-testid="dream-reply-host" /> }));
jest.mock('@/apps/dreamer/features/widgets/HomeWidgetsHost', () => ({ HomeWidgetsHost: () => <div data-testid="widgets-host" /> }));
jest.mock('@/apps/dreamer/core/notifications/dreamInbox', () => ({ captureDreamFromNotificationResponse: (...args: unknown[]) => mockCaptureDream(...args), clearDreamCaptureResponse: jest.fn() }));
jest.mock('@/apps/dreamer/core/notifications/dreamTask', () => ({ registerDreamCaptureBackgroundTask: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/apps/dreamer/core/speech/ui/OfflineModelPromptProvider', () => ({ OfflineModelPromptProvider: ({ children }: React.PropsWithChildren) => <div data-testid="speech-host">{children}</div> }));
jest.mock('@/apps/dreamer/core/ui/WhatsNewModal', () => ({ WhatsNewModalHost: () => null }));
jest.mock('@/apps/dreamer/features/settings/QuickSettingsProvider', () => ({ QuickSettingsProvider: (props: React.PropsWithChildren) => mockChildren(props) }));
jest.mock('@/apps/dreamer/core/web/VercelAnalytics', () => ({ VercelAnalytics: () => null }));
jest.mock('@/apps/dreamer/core/web/VercelSpeedInsights', () => ({ VercelSpeedInsights: () => null }));
// The consent modal draws native SF Symbols; this suite checks which hosts start, not its look.
jest.mock('@/apps/dreamer/core/ui/AiConsentModal', () => ({ AiConsentModalHost: () => null }));
jest.mock('@/shared/i18n/i18n', () => ({ loadTranslations: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/shared/analytics/analytics', () => ({ trackProductEvent: jest.fn(), getPaywallTrigger: jest.fn(() => 'settings') }));
jest.mock('@/shared/analytics/productAnalytics', () => ({ setProductAnalyticsLocale: jest.fn(), setProductAnalyticsCohort: jest.fn() }));
jest.mock('@/shared/platform/performanceTrace', () => ({ markPerformance: (...args: unknown[]) => mockMark(...args) }));
jest.mock('@/shared/auth/guestSession', () => ({ initGuestSession: () => mockGuestSession() }));
jest.mock('@/shared/auth/auth', () => ({ initializeGoogleSignIn: jest.fn(), setMockProfileHost: jest.fn() }));
jest.mock('@/apps/dreamer/features/quota/service', () => ({ quotaService: { invalidate: jest.fn() } }));
jest.mock('@/apps/dreamer/features/quota/providers/GuestAnalysisCounter', () => ({ migrateExistingGuestQuota: () => mockMigration() }));
jest.mock('@/apps/dreamer/features/quota/providers/GuestDreamCounter', () => ({ migrateExistingGuestDreamRecording: () => mockDreamMigration() }));
jest.mock('@/apps/dreamer/core/notifications', () => ({ configureNotificationHandler: jest.fn() }));
// The other shared preferences stay real, as they were: shared/auth/returnIntent is required for real above.
jest.mock('@/shared/storage/preferences', () => ({
  ...jest.requireActual('@/shared/storage/preferences'),
  getLanguagePreference: jest.fn().mockResolvedValue('en'),
}));
// The layout only hands this to AuthProvider (mocked here); the real module would load the mock journal.
jest.mock('@/apps/dreamer/features/journal/storage', () => ({ clearRemoteDreamStorage: jest.fn() }));
jest.mock('@/apps/dreamer/core/preferences', () => ({
  getPendingRecordingNotification: jest.fn().mockResolvedValue(null),
  clearPendingRecordingNotification: jest.fn().mockResolvedValue(undefined),
  savePendingRecordingNotification: jest.fn().mockResolvedValue(undefined),
}));


// Root source is checked by typecheck:app (which includes generated CSS declarations).
const RootLayout: React.ComponentType = require('@/app/_layout').default;
// Registered while the root module evaluates, before any render (beforeEach clears mock calls).
const cohortRegistrations = [...require('@/shared/analytics/productAnalytics').setProductAnalyticsCohort.mock.calls];

async function mountStartup() {
  const view = render(<RootLayout />);
  for (let index = 0; index < 8; index += 1) {
    await act(async () => { jest.advanceTimersByTime(100); await Promise.resolve(); });
  }
  return view;
}

describe('root product composition (real root and DreamsProvider)', () => {
  beforeEach(() => {
    jest.useFakeTimers(); jest.clearAllMocks();
    mockSplashDone = false; mockFinishSplash = undefined;
    mockPlatform = 'ios';
    mockMode = 'dark';
    mockReportRuntimeIdentity.mockReset();
    mockGetScheduled.mockResolvedValue([]);
    mockPathname = '/recording'; mockSearchParams = {}; mockAuthReturn = null;
    mockOnboardingPersisting = false; mockOnboardingStatus = 'completed';
    mockOnboardingPath = null; mockPendingRecordingIntent = null; mockForeground = undefined;
    clearReturnToPaywallIntent();
    Object.defineProperty(globalThis, 'URL', { configurable: true, writable: true, value: NodeURL });
    require('react-native').Linking.getInitialURL.mockResolvedValue(null);
  });
  afterEach(() => { cleanup(); jest.useRealTimers(); });

  // Web screenshots do not include Android's window behind the clock and battery.
  it('keeps the Android status bar transparent and the icons readable through theme changes and night scenes', async () => {
    mockPlatform = 'android';
    mockUser = null;
    const view = await mountStartup();
    const expectBars = (mode: 'light' | 'dark') => {
      expect(mockTopInset).toHaveBeenLastCalledWith(true);
      expect(mockWindowBackground).toHaveBeenLastCalledWith(getNoctaliaPalette(mode).background);
      expect(mockStatusBar).toHaveBeenLastCalledWith(mode === 'dark' ? 'light-content' : 'dark-content');
      expect(mockNavigationBar).toHaveBeenLastCalledWith(mode === 'dark' ? 'light-content' : 'dark-content');
    };
    expectBars('dark');
    mockMode = 'light';
    view.rerender(<RootLayout />);
    expectBars('light');
    for (const path of ['/sleep-sounds', '/onboarding', '/symbol-detail/water']) {
      mockPathname = path;
      view.rerender(<RootLayout />);
      expectBars('dark');
      mockPathname = '/recording';
      view.rerender(<RootLayout />);
      expectBars('light');
    }
    mockMode = 'dark';
    view.rerender(<RootLayout />);
    expectBars('dark');
  });

  it('updates the iOS view controller for the app theme, night scenes and direct links away from them', async () => {
    mockUser = null;
    const view = await mountStartup();
    expect(mockControllerStyle).toHaveBeenLastCalledWith('light');
    mockMode = 'light';
    for (const [path, style] of [
      ['/dream-guides', 'dark'], ['/sleep-sounds', 'light'], ['/weekly-recap', 'dark'],
      ['/symbol-detail/water', 'light'], ['/auth/reset-password', 'dark'],
      ['/onboarding', 'light'], ['/recording', 'dark'],
    ]) {
      mockPathname = path;
      view.rerender(<RootLayout />);
      expect(mockControllerStyle).toHaveBeenLastCalledWith(style);
      expect(mockStatusBar).toHaveBeenLastCalledWith(style + '-content');
    }
    mockMode = 'dark';
    view.rerender(<RootLayout />);
    expect(mockControllerStyle).toHaveBeenLastCalledWith('light');
  });

  it.each(['ios', 'web'])('leaves the native window background alone on %s', async (platform) => {
    mockPlatform = platform;
    mockUser = null;
    await mountStartup();
    expect(mockWindowBackground).not.toHaveBeenCalled();
    expect(mockTopInset).toHaveBeenLastCalledWith(undefined);
  });

  // A visual E2E cannot inspect the native Observe call or hold the splash after
  // route readiness. Keep that counterexample here using the real root lifecycle.
  it('keeps the launch image until the cover that looks like it has painted', async () => {
    const { hideAsync } = require('expo-splash-screen');
    render(<RootLayout />);
    await act(async () => { jest.advanceTimersByTime(16); });
    expect(hideAsync).not.toHaveBeenCalled();
    await act(async () => { jest.advanceTimersByTime(16); });
    expect(hideAsync).toHaveBeenCalledTimes(1);
  });

  it('marks interactive once, after the startup cover is removed and a frame has painted', async () => {
    mockUser = null;
    const view = await mountStartup();
    expect(mockSplashDone).toBe(true);
    expect(screen.getByTestId('startup-splash')).toBeTruthy();
    expect(mockMarkStartupInteractive).not.toHaveBeenCalled();

    act(() => { mockFinishSplash?.(); });
    expect(screen.queryByTestId('startup-splash')).toBeNull();
    expect(mockMarkStartupInteractive).not.toHaveBeenCalled();
    act(() => { jest.advanceTimersByTime(16); });
    expect(mockMarkStartupInteractive).not.toHaveBeenCalled();
    act(() => { jest.advanceTimersByTime(16); });
    expect(mockMarkStartupInteractive).toHaveBeenCalledTimes(1);
    expect(mockMark).toHaveBeenCalledWith('startup.interactive');

    view.rerender(<RootLayout />);
    act(() => { jest.advanceTimersByTime(100); });
    expect(mockMarkStartupInteractive).toHaveBeenCalledTimes(1);
  });

  it('prepares the other screens once, after the startup cover is removed', async () => {
    mockUser = null;
    const cancel = jest.fn();
    mockLoadScreens.mockReturnValueOnce(cancel);
    const view = await mountStartup();
    expect(mockLoadScreens).not.toHaveBeenCalled();
    act(() => { mockFinishSplash?.(); });
    view.rerender(<RootLayout />);
    expect(mockLoadScreens).toHaveBeenCalledTimes(1);
    expect(cancel).not.toHaveBeenCalled();
    view.unmount();
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  // Browser E2E cannot deliver native Back/swipe events. Bypass handleClose and
  // exercise the real root's native foreground callback after the return is observed.
  it.each(['android', 'ios'])('does not replay a completed paywall return after a system exit on %s', async (platform) => {
    mockPlatform = platform; mockUser = { id: 'user-1' };
    mockPathname = '/paywall'; mockSearchParams = { trigger: 'settings' };
    requestReturnToPaywallIntent('settings', { persist: true });
    const view = await mountStartup();
    mockPathname = '/journal'; mockSearchParams = {};
    await act(async () => { view.rerender(<RootLayout />); });
    mockReplace.mockClear();
    await act(async () => { mockForeground?.(); jest.advanceTimersByTime(100); });
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it.each([
    ['android', 1],
    ['ios', 0],
    ['web', 0],
  ] as const)('scopes runtime diagnostics to Android (%s)', async (platform, calls) => {
    mockPlatform = platform;
    mockUser = null;
    await mountStartup();
    expect(mockReportRuntimeIdentity).toHaveBeenCalledTimes(calls);
    expect(mockMark).toHaveBeenCalledWith('startup.route_committed');
  });

  // Lucid moved to its own app; reminders the in-app trainer scheduled would
  // otherwise keep firing into a route Dreamer no longer has.
  it.each([
    ['android', ['lucid-reminder', 'lucid-cue']],
    ['ios', ['lucid-reminder', 'lucid-cue']],
    ['web', []],
  ] as const)('clears notifications left by the former in-app Lucid trainer (%s)', async (platform, cancelled) => {
    mockPlatform = platform;
    mockUser = null;
    mockGetScheduled.mockResolvedValue([
      { identifier: 'lucid-reminder', content: { data: { noctaliaNotificationOwner: 'lucid-trainer', lucidNotificationKind: 'reminder' } } },
      { identifier: 'lucid-cue', content: { data: { noctaliaNotificationOwner: 'lucid-trainer', lucidNotificationKind: 'night_cue' } } },
      { identifier: 'dreamer-reminder', content: { data: { url: '/recording' } } },
    ]);
    await mountStartup();
    expect(mockCancelScheduled.mock.calls.map(([id]) => id)).toEqual(cancelled);
  });

  it('continues Android navigation when the optional diagnostic fails', async () => {
    mockPlatform = 'android';
    mockUser = null;
    mockReportRuntimeIdentity.mockImplementation(() => { throw new Error('native diagnostic unavailable'); });
    await mountStartup();
    expect(mockReportRuntimeIdentity).toHaveBeenCalledTimes(1);
    expect(mockMark).toHaveBeenCalledWith('startup.route_committed');
  });

  it.each(['/paywall', '/journal/42', '/settings'])('keeps the saved dream journey on %s after returning from the store', async (path) => {
    mockUser = { id: 'user-1' };
    const view = await mountStartup();
    mockPathname = path;
    mockSearchParams = path === '/paywall' ? { dreamId: '42' } : {};
    mockPendingRecordingIntent = { entryId: 'saved-entry', intent: 'record_dream', source: 'onboarding', postSave: 'confirm_analysis', phase: 'analysis_confirmation', savedDreamId: 42 };
    await act(async () => { view.rerender(<RootLayout />); });
    mockReplace.mockClear();
    await act(async () => { mockForeground?.(); });
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it.each([
    ['/paywall', '99', 'analysis_confirmation', 42],
    ['/journal/41', '', 'analysis_confirmation', 42],
    ['/paywall', '42', 'capture', 42],
  ] as const)('resumes an unrelated pending intent from %s', async (path, dreamId, phase, savedDreamId) => {
    mockUser = { id: 'user-1' };
    const view = await mountStartup();
    mockPathname = path;
    mockSearchParams = dreamId ? { dreamId } : {};
    mockPendingRecordingIntent = {
      entryId: 'other-entry', intent: 'record_dream', source: 'onboarding',
      postSave: 'confirm_analysis', phase, savedDreamId,
    };
    await act(async () => { view.rerender(<RootLayout />); });
    mockReplace.mockClear();

    await act(async () => { mockForeground?.(); jest.advanceTimersByTime(100); });

    expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/recording',
      params: { entryId: 'other-entry', intent: 'record_dream', source: 'onboarding', postSave: 'analyze' },
    });
  });

  it('keeps the first dream capture mounted when microphone permission returns to the foreground', async () => {
    mockPlatform = 'android';
    mockUser = null;
    mockPendingRecordingIntent = {
      entryId: 'first-dream', intent: 'record_dream', source: 'onboarding',
      postSave: 'confirm_analysis', phase: 'capture',
    };
    await mountStartup();
    // Capture consumes its route params, but keeps the durable intent until save.
    expect(mockSearchParams).toEqual({});
    mockReplace.mockClear();

    await act(async () => { mockForeground?.(); jest.advanceTimersByTime(100); });
    await act(async () => { mockForeground?.(); jest.advanceTimersByTime(100); });

    expect(mockReplace).not.toHaveBeenCalled();
  });

  it.each(['ios', 'android'])('keeps the recovery route open on foreground before onboarding ends on %s', async (platform) => {
    mockPlatform = platform;
    mockUser = null;
    mockOnboardingStatus = 'in_progress';
    mockPathname = '/onboarding';
    const view = await mountStartup();
    mockPathname = '/auth/reset-password';
    await act(async () => { view.rerender(<RootLayout />); });
    mockReplace.mockClear();
    await act(async () => { mockForeground?.(); jest.advanceTimersByTime(100); });
    expect(mockReplace).not.toHaveBeenCalled();

    mockPathname = '/journal';
    await act(async () => { view.rerender(<RootLayout />); });
    await act(async () => { mockForeground?.(); jest.advanceTimersByTime(100); });
    expect(mockReplace).toHaveBeenCalledWith('/onboarding');
  });

  it('keeps the welcome sign-in form open on return from email without skipping onboarding elsewhere', async () => {
    mockUser = null;
    mockOnboardingStatus = 'in_progress';
    mockPathname = '/onboarding';
    const view = await mountStartup();
    mockPathname = '/settings';
    mockSearchParams = { section: 'account', auth: 'signin' };
    await act(async () => { view.rerender(<RootLayout />); });
    mockReplace.mockClear();
    await act(async () => { mockForeground?.(); jest.advanceTimersByTime(100); });
    expect(mockReplace).not.toHaveBeenCalled();

    mockSearchParams = {};
    await act(async () => { view.rerender(<RootLayout />); });
    await act(async () => { mockForeground?.(); jest.advanceTimersByTime(100); });
    expect(mockReplace).toHaveBeenCalledWith('/onboarding');
  });

  it('keeps guest account settings mounted while a capture is pending across foreground returns', async () => {
    mockUser = null;
    const view = await mountStartup();
    mockPathname = '/settings';
    mockPendingRecordingIntent = {
      entryId: 'first-dream', intent: 'record_dream', source: 'onboarding',
      postSave: 'confirm_analysis', phase: 'capture',
    };
    await act(async () => { view.rerender(<RootLayout />); });
    mockReplace.mockClear();

    await act(async () => { mockForeground?.(); jest.advanceTimersByTime(100); });
    await act(async () => { mockForeground?.(); jest.advanceTimersByTime(100); });

    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('still resumes the pending first dream when returning from another screen', async () => {
    mockUser = null;
    const view = await mountStartup();
    mockPathname = '/explore';
    mockPendingRecordingIntent = {
      entryId: 'first-dream', intent: 'record_dream', source: 'onboarding',
      postSave: 'confirm_analysis', phase: 'capture',
    };
    await act(async () => { view.rerender(<RootLayout />); });
    mockReplace.mockClear();

    await act(async () => { mockForeground?.(); jest.advanceTimersByTime(100); });

    expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/recording',
      params: { entryId: 'first-dream', intent: 'record_dream', source: 'onboarding', postSave: 'analyze' },
    });
  });

  it.each(['/weekly-recap', '/journal/42'])('retains Journal notification routing for %s', async (url) => {
    mockUser = null;
    await mountStartup();
    mockReplace.mockClear();
    await act(async () => {
      mockNotificationListener?.({ notification: { request: { identifier: 'journal-response', content: { data: { url } } } } });
      await Promise.resolve();
    });
    await act(async () => { jest.advanceTimersByTime(100); await Promise.resolve(); });
    expect(mockReplace).toHaveBeenCalledWith(url);
  });

  // The reply was dictated on a watch or a lock screen: opening capture on the
  // phone would be a surprise, and the words must reach the journal inbox.
  it('saves a dream dictated in a reminder reply without opening capture', async () => {
    mockUser = null;
    await mountStartup();
    mockReplace.mockClear();
    const response = {
      actionIdentifier: 'dictateDream',
      userText: 'A train made of glass',
      notification: { date: 1, request: { identifier: 'morning', content: { data: { url: '/recording' } } } },
    };
    await act(async () => {
      mockNotificationListener?.(response);
      await Promise.resolve();
    });
    await act(async () => { jest.advanceTimersByTime(100); await Promise.resolve(); });
    expect(mockCaptureDream).toHaveBeenCalledWith(response);
    expect(mockReplace).not.toHaveBeenCalled();
    expect(require('@/apps/dreamer/core/preferences').savePendingRecordingNotification).not.toHaveBeenCalled();
  });

  it.each([null, { id: 'journal-account' }])('retains Journal provider, routes and hosts for user %j', async (user) => {
    mockUser = user;
    await mountStartup();
    expect(screen.getByTestId('route:recording')).toBeTruthy();
    expect(screen.getByTestId('route:journal/[id]')).toBeTruthy();
    expect(screen.getByTestId('analysis-host')).toBeTruthy();
    expect(screen.getByTestId('reminders-host')).toBeTruthy();
    expect(screen.getByTestId('widgets-host')).toBeTruthy();
    expect(screen.getByTestId('speech-host')).toBeTruthy();
    expect(mockJournal).toHaveBeenCalled();
    expect(mockMark).toHaveBeenCalledWith('startup.route_committed');
    expect(mockGuestSession).toHaveBeenCalledTimes(1);
    expect(mockMigration).toHaveBeenCalledTimes(1);
    expect(mockDreamMigration).toHaveBeenCalledTimes(1);
  });

  it('resumes a requested dream once after login and acknowledges its full identity', async () => {
    mockUser = null;
    const view = await mountStartup();
    mockAuthReturn = { destination: '/journal/1700000000000?remoteId=42', createdAt: Date.now() };
    mockPathname = '/settings';
    await act(async () => { view.rerender(<RootLayout />); });
    mockReplace.mockClear();
    expect(mockCompleteAuthReturn).not.toHaveBeenCalled();
    mockUser = { id: 'owner' };
    await act(async () => { view.rerender(<RootLayout />); });
    await act(async () => { jest.advanceTimersByTime(100); });
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledWith(mockAuthReturn.destination);
    mockPathname = '/journal/1700000000000';
    mockSearchParams = { remoteId: '43' };
    await act(async () => { view.rerender(<RootLayout />); });
    expect(mockCompleteAuthReturn).not.toHaveBeenCalled();
    mockSearchParams = { remoteId: '42' };
    await act(async () => { view.rerender(<RootLayout />); });
    expect(mockCompleteAuthReturn).toHaveBeenCalledWith(mockAuthReturn);
    mockAuthReturn = null;
    mockPathname = '/recording';
    await act(async () => { view.rerender(<RootLayout />); jest.advanceTimersByTime(100); });
    expect(mockReplace).toHaveBeenCalledTimes(1);
  });

  it('lets an explicit exit from sign-in cancel the pending destination', async () => {
    mockUser = null;
    const view = await mountStartup();
    mockAuthReturn = { destination: '/dream-chat/42?mode=free', createdAt: Date.now() };
    mockPathname = '/settings';
    await act(async () => { view.rerender(<RootLayout />); });
    mockPathname = '/journal';
    await act(async () => { view.rerender(<RootLayout />); });
    expect(mockCompleteAuthReturn).toHaveBeenCalledTimes(1);
    expect(mockCompleteAuthReturn).toHaveBeenCalledWith(mockAuthReturn);
  });

  it('does not replay an already consumed cold-start link on a later login', async () => {
    mockUser = null;
    require('react-native').Linking.getInitialURL.mockResolvedValue('noctalia://journal/42');
    const view = await mountStartup();
    expect(mockReplace).toHaveBeenCalledWith('/journal/42');
    mockPathname = '/settings';
    mockReplace.mockClear();
    mockUser = { id: 'new-session' };
    await act(async () => { view.rerender(<RootLayout />); });
    await act(async () => { jest.advanceTimersByTime(100); });
    expect(mockReplace).not.toHaveBeenCalledWith('/journal/42');
  });

  it('waits for confirmed onboarding before resuming, including after a failed write', async () => {
    mockUser = { id: 'new-owner' };
    mockAuthReturn = { destination: '/journal/42', createdAt: Date.now() };
    mockOnboardingStatus = 'in_progress';
    mockPathname = '/onboarding';
    const view = await mountStartup();
    mockReplace.mockClear();
    mockOnboardingStatus = 'completed'; // optimistic state before the write
    mockOnboardingPersisting = true;
    await act(async () => { view.rerender(<RootLayout />); jest.advanceTimersByTime(100); });
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockCompleteAuthReturn).not.toHaveBeenCalled();
    mockOnboardingStatus = 'in_progress'; // failed write rolled back
    mockOnboardingPersisting = false;
    await act(async () => { view.rerender(<RootLayout />); jest.advanceTimersByTime(100); });
    expect(mockReplace).not.toHaveBeenCalledWith('/journal/42');
    mockOnboardingStatus = 'completed';
    await act(async () => { view.rerender(<RootLayout />); });
    await act(async () => { jest.advanceTimersByTime(100); });
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledWith('/journal/42');
  });

  it.each(['completed', 'skipped'])('finishes %s onboarding normally if its delegated auth return expires during persistence', async (status: string) => {
    mockUser = { id: 'new-owner' };
    mockAuthReturn = { destination: '/journal/42', createdAt: Date.now() };
    mockOnboardingStatus = 'in_progress';
    mockOnboardingPath = 'dictionary';
    mockPathname = '/onboarding';
    const view = await mountStartup();
    mockReplace.mockClear();
    mockOnboardingStatus = status;
    mockOnboardingPersisting = true;
    await act(async () => { view.rerender(<RootLayout />); });
    mockAuthReturn = null; // expires while the optimistic completion is saving
    await act(async () => { view.rerender(<RootLayout />); jest.advanceTimersByTime(100); });
    expect(mockReplace).not.toHaveBeenCalled();
    mockOnboardingPersisting = false;
    await act(async () => { view.rerender(<RootLayout />); });
    await act(async () => { jest.advanceTimersByTime(100); });
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledWith(status === 'completed'
      ? { pathname: '/symbol-dictionary', params: { source: 'onboarding' } }
      : '/recording');
  });

  // AuthProvider is mocked here, so this checks the account-switch host Dreamer hands it.
  it('clears unsent chat drafts, then the unscoped journal cache, when the account switches', async () => {
    const { getUnsentDraft, setUnsentDraft } = require('@/apps/dreamer/features/chat/unsentDrafts');
    const { clearRemoteDreamStorage } = require('@/apps/dreamer/features/journal/storage');
    const journalCleared = Promise.resolve();
    clearRemoteDreamStorage.mockImplementationOnce(() => {
      expect(getUnsentDraft('user-1:client:dream-a')).toBeUndefined();
      return journalCleared;
    });
    mockUser = null;
    await mountStartup();
    setUnsentDraft('user-1:client:dream-a', 'Pourquoi cette porte bleue ?');
    const onAccountSwitch = mockAuthProviderProps.onAccountSwitch as () => Promise<void>;
    expect(onAccountSwitch()).toBe(journalCleared);
    expect(clearRemoteDreamStorage).toHaveBeenCalledWith();
  });

  it('hands AuthProvider the journal media scope as its user scope', async () => {
    const { setDreamMediaScope } = require('@/apps/dreamer/features/journal/media/dreamMediaService');
    mockUser = null;
    await mountStartup();
    expect(mockAuthProviderProps.onUserScope).toBe(setDreamMediaScope);
  });

  it('registers the dream-save cohort with product analytics once, when the root module loads', () => {
    const { dreamSaveCohort } = require('@/apps/dreamer/core/lib/dreamSaveMilestone');
    expect(cohortRegistrations).toEqual([[dreamSaveCohort]]);
    expect(dreamSaveCohort.storageKey).toBe('product-analytics-dream-save-cohort-v1');
  });

  it("registers Dreamer's error classifier when the root module loads: an image-job failure is terminal", () => {
    const { classifyError, ErrorType } = require('@/shared/network/errors');
    const failure = Object.assign(new Error('HTTP 403'), { status: 403, body: { code: 'HD_IMAGE_PLUS_REQUIRED' } });
    expect(classifyError(failure)).toEqual(expect.objectContaining({ type: ErrorType.IMAGE_AUTHORIZATION, canRetry: false }));
  });
});
