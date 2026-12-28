/* @jest-environment jsdom */

import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

jest.mock('@/apps/dreamer/core/lib/storeReview', () => ({
  canOpenStoreReviewPage: () => false,
  markStoreReviewPaywallSeen: jest.fn(),
  openStoreReviewPage: jest.fn(),
  recordStoreReviewAnalysisRead: jest.fn(async () => undefined),
  requestStoreReviewIfDue: jest.fn(async () => false),
}));
jest.mock('@/shared/ui/DreamerBackground', () => ({ DreamerArtworkWindow: () => null, DreamerBackground: () => null }));

afterEach(() => {
  cleanup();
  jest.clearAllMocks();
  mockParams = {};
});

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockReplace = jest.fn();
let mockCanGoBack = true;
const mockUseAuth = jest.fn();
const mockUseSubscription = jest.fn();
const mockResetGuestRecordingAllowance = jest.fn(async () => 1);
let mockLocalBackend = false;
const calls: string[] = [];
const mockStartNewLocalGuest = jest.fn(async () => { calls.push('new guest'); });
const mockReloadOnboarding = jest.fn(async () => { calls.push('onboarding reloaded'); });
let mockWindowWidth = 390;
let mockPlatformOS = 'web';

let capturedSettingsProps: any = null;
let mockParams: { auth?: string; section?: string } = {};
let mockInitialAccountSheetOpen = false;
let mockReturnTo: unknown;
let mockMockReset: { reloadGuest: () => Promise<unknown>; destination: string } | undefined;

jest.doMock('expo-router', () => ({
  router: { push: mockPush, back: mockBack, replace: mockReplace, canGoBack: () => mockCanGoBack },
  useFocusEffect: () => {},
  useLocalSearchParams: () => mockParams,
}));

jest.doMock('react-native', () => {
  const React = require('react');
  const toDomProps = (props: Record<string, any>) => {
    const {
      testID,
      onPress,
      accessibilityRole,
      accessibilityLabel,
      onScrollBeginDrag,
      onScrollEndDrag,
      onMomentumScrollBegin,
      onMomentumScrollEnd,
      contentContainerStyle,
      keyboardShouldPersistTaps,
      showsVerticalScrollIndicator,
      contentInsetAdjustmentBehavior,
      style,
      ...rest
    } = props;
    const normalizedStyle = Object.assign(
      {},
      ...(Array.isArray(style) ? style : [style]).filter(
        (entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object'
      )
    );
    return {
      ...rest,
      ...(style ? { style: normalizedStyle } : {}),
      ...(testID ? { 'data-testid': testID } : {}),
      ...(onPress ? { onClick: onPress } : {}),
      ...(accessibilityRole ? { role: accessibilityRole } : {}),
      ...(accessibilityLabel ? { 'aria-label': accessibilityLabel } : {}),
    };
  };
  const createElement = (tag: string) => {
    const MockNativeElement = ({
      children,
      ...props
    }: {
      children?: React.ReactNode;
      [key: string]: any;
    }) => React.createElement(tag, toDomProps(props), children);
    MockNativeElement.displayName = `MockNative${tag}`;
    return MockNativeElement;
  };

  return {
    __esModule: true,
    InteractionManager: {
      runAfterInteractions: (callback: () => void) => {
        callback();
        return { cancel: jest.fn() };
      },
    },
    KeyboardAvoidingView: createElement('div'),
    ActivityIndicator: createElement('div'),
    ScrollView: createElement('div'),
    Pressable: createElement('button'),
    Text: createElement('span'),
    View: createElement('div'),
    Platform: {
      get OS() {
        return mockPlatformOS;
      },
      select: (values: Record<string, any>) => values?.web ?? values?.default,
    },
    StyleSheet: {
      create: <T extends Record<string, any>>(styles: T) => styles,
      absoluteFill: {},
      absoluteFillObject: {},
      hairlineWidth: 1,
    },
    useWindowDimensions: () => ({
      width: mockWindowWidth,
      height: 844,
      scale: 1,
      fontScale: 1,
    }),
  };
});

jest.doMock('expo-router/js-tabs', () => ({
  useBottomTabBarHeight: () => 0,
}));

jest.doMock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));

jest.doMock('@/apps/dreamer/core/hooks/useClearWebFocus', () => ({
  useClearWebFocus: () => {},
}));

jest.doMock('@/apps/dreamer/core/hooks/useLocaleFormatting', () => ({
  useLocaleFormatting: () => ({
    formatDate: () => '1 janvier 2026',
    formatTime: () => '10:30',
  }),
}));

jest.doMock('@/shared/i18n/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string, replacements?: Record<string, string>) =>
      key === 'settings.app_version'
        ? `Version ${replacements?.version}`
        : key,
  }),
}));

jest.doMock('@/shared/design/theme', () => ({
  Fonts: {
    fraunces: { semiBold: 'Fraunces-SemiBold', medium: 'Fraunces-Medium' },
    outfit: {
      regular: 'Outfit-Regular',
      medium: 'Outfit-Medium',
      bold: 'Outfit-Bold',
    },
  },
}));

jest.doMock('@/shared/platform/appVersion', () => ({
  getAppVersionString: () => '3.0.1 (42)',
}));

jest.doMock('@/apps/dreamer/core/ui/moti', () => ({
  MotiView: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  MotiText: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
}));

jest.doMock('@/shared/ui/AtmosphericBackground', () => ({
  AtmosphericBackground: () => <div data-testid="atmospheric-background" />,
}));

jest.doMock('@/apps/dreamer/core/ui/PageHeader', () => ({
  PageHeader: ({ titleKey }: { titleKey: string }) => <div>{titleKey}</div>,
}));

jest.doMock('@/apps/dreamer/core/ui/NoctaliaScreenHeader', () => ({
  NoctaliaScreenHeader: ({ titleKey, contentMaxWidth, actions = [] }: any) => <div data-testid="header" data-max-width={contentMaxWidth}>{titleKey}{actions.map((action: any) => <button key={action.testID} data-testid={action.testID} onClick={action.onPress} />)}</div>,
}));

jest.doMock('@/apps/dreamer/core/ui/GlassCard', () => ({
  FlatGlassCard: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  StaticFlatGlassCard: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));

jest.doMock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({
    mode: 'light',
    colors: {
      accent: '#6f62b5',
      accentText: '#55479c',
      accentDark: '#55479c',
      accentLight: '#988de0',
      backgroundCard: '#221b3b',
      backgroundSecondary: '#2f274f',
      backgroundDark: '#0b0a12',
      divider: '#3a3357',
      overlay: 'rgba(0,0,0,.4)',
      textPrimary: '#fff',
      textSecondary: '#c7c2d7',
      textTertiary: '#9a93b4',
      textOnAccentSurface: '#fff',
    },
  }),
}));

jest.doMock('@/shared/auth/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

jest.doMock('@/shared/subscription/useSubscription', () => ({
  useSubscription: () => mockUseSubscription(),
}));

jest.doMock('@/shared/ui/ScreenContainer', () => ({
  ScreenContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

jest.doMock('@/apps/dreamer/core/ui/ScrollPerfContext', () => ({
  ScrollPerfProvider: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));

jest.doMock('@/apps/dreamer/core/ui/useScrollIdle', () => ({
  useScrollIdle: () => ({
    isScrolling: false,
    onScrollBeginDrag: jest.fn(),
    onScrollEndDrag: jest.fn(),
    onMomentumScrollBegin: jest.fn(),
    onMomentumScrollEnd: jest.fn(),
  }),
}));

// This route fixture isolates leaf components; real sign-out is covered by web E2E.
jest.doMock('@/apps/dreamer/features/settings/SettingsSignOutAction', () => ({
  SettingsSignOutAction: () => null,
}));

jest.doMock('@/shared/auth/ui/EmailAuthCard', () => ({
  EmailAuthCard: ({ initialAccountSheetOpen, presentation, returnTo, mockReset }: any) => { mockInitialAccountSheetOpen = initialAccountSheetOpen; mockReturnTo = returnTo; mockMockReset = mockReset; return <div data-testid="email-auth-card" data-presentation={presentation} />; },
}));

jest.doMock('@/apps/dreamer/features/quota/QuotaStatusCard', () => ({
  QuotaStatusCard: ({ onUpgradePress }: { onUpgradePress?: () => void }) =>
    <button data-testid="quota-status-card" onClick={onUpgradePress}>subscription-options</button>,
}));

// Billing behavior is exercised by tools/e2e/tests/dreamer-billing.web.e2e.ts; this suite isolates the settings host.
jest.doMock('@/apps/dreamer/features/paywall/SubscriptionQALab', () => ({
  SubscriptionQALab: () => null,
}));

jest.doMock('@/apps/dreamer/features/settings/LegalSection', () => ({
  LegalSection: () => <div data-testid="legal-section" />,
}));

jest.doMock('@/apps/dreamer/features/settings/SettingsFieldGroup', () => ({
  SettingsFieldGroup: function MockSettingsFieldGroup(props: any) {
    capturedSettingsProps = props;
    return (
      <div data-testid="settings-field-group">
        {props.account}
        {props.quota}
        <button data-testid="settings-plus-card" onClick={props.onOpenSubscription}>
          {props.subscriptionTitle}
        </button>
      </div>
    );
  },
}));

jest.doMock('@/shared/ui/icon-symbol', () => ({
  IconSymbol: () => <span data-testid="icon-symbol" />,
}));

jest.doMock('@/apps/dreamer/core/qa/devLocalBackend', () => ({
  isLocalDevelopmentBackend: () => mockLocalBackend,
}));
jest.doMock('@/apps/dreamer/features/onboarding/OnboardingContext', () => ({
  useOptionalOnboarding: () => ({ reload: mockReloadOnboarding }),
}));
jest.doMock('@/apps/dreamer/core/qa/devLocalGuestReset', () => ({
  startNewLocalGuest: () => mockStartNewLocalGuest(),
}));

jest.doMock('@/apps/dreamer/features/quota/providers/GuestDreamCounter', () => ({
  resetGuestDreamRecordingAllowanceForDev: () => mockResetGuestRecordingAllowance(),
}));

jest.doMock('react-native-reanimated', () => {
  const View = ({ children, ...props }: { children?: React.ReactNode; [key: string]: any }) => (
    <div {...props}>{children}</div>
  );
  const createAnimatedComponent = (Component: any) => {
    const AnimatedComponent = ({ children, ...props }: any) => (
      <Component {...props}>{children}</Component>
    );
    AnimatedComponent.displayName = 'ReanimatedAnimatedComponent';
    return AnimatedComponent;
  };
  return {
    default: {
      View,
      createAnimatedComponent,
    },
    useAnimatedStyle: () => ({}),
    useSharedValue: (val: any) => ({ value: val }),
    withTiming: (val: any) => val,
    withSpring: (val: any) => val,
    withDelay: (_d: number, val: any) => val,
    interpolate: () => 1,
    Extrapolation: { CLAMP: 'clamp' },
    runOnJS: (fn: any) => fn,
    cancelAnimation: () => {},
    Easing: { out: () => {}, in: () => {}, cubic: {} },
  };
});

const { default: SettingsScreen } = require('@/app/settings');
const { withDevFlag } = require('@/tests/setDevFlag');

describe('Settings screen', () => {
  let restoreDevFlag: (() => void) | undefined;

  beforeEach(() => {
    restoreDevFlag = withDevFlag(false);
  });

  afterEach(() => {
    restoreDevFlag?.();
    mockWindowWidth = 390;
    mockPlatformOS = 'web';
  });

  it('offers a guest-only dev reset that reports the preserved dream count', async () => {
    restoreDevFlag?.();
    restoreDevFlag = withDevFlag(true);
    mockUseAuth.mockReturnValue({ user: null });
    mockUseSubscription.mockReturnValue({ isActive: false, loading: false, status: null });

    render(<SettingsScreen />);
    fireEvent.click(screen.getByTestId('guest-recording-qa-reset-button'));

    await waitFor(() => expect(mockResetGuestRecordingAllowance).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId('guest-recording-qa-reset-result').textContent).toContain('4 rêves'));
  });

  it('offers a new guest on the local backend and reopens the welcome', async () => {
    restoreDevFlag?.();
    restoreDevFlag = withDevFlag(true);
    mockLocalBackend = true;
    mockUseAuth.mockReturnValue({ user: null });
    mockUseSubscription.mockReturnValue({ isActive: false, loading: false, status: null });

    try {
      calls.length = 0;
      mockReplace.mockImplementation(() => { calls.push('welcome'); });
      render(<SettingsScreen />);
      fireEvent.click(screen.getByTestId('guest-local-new-guest-button'));
      await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/onboarding'));
      // The welcome starts from the reset onboarding, not the previous guest's.
      expect(calls).toEqual(['new guest', 'onboarding reloaded', 'welcome']);
    } finally {
      mockLocalBackend = false;
    }
  });

  it('keeps the new guest button off the hosted backend', () => {
    restoreDevFlag?.();
    restoreDevFlag = withDevFlag(true);
    mockUseAuth.mockReturnValue({ user: null });
    mockUseSubscription.mockReturnValue({ isActive: false, loading: false, status: null });

    render(<SettingsScreen />);
    expect(screen.getByTestId('guest-recording-qa-reset')).toBeTruthy();
    expect(screen.queryByTestId('guest-local-new-guest-button')).toBeNull();
  });

  it('does not offer the guest reset to a signed-in developer', () => {
    restoreDevFlag?.();
    restoreDevFlag = withDevFlag(true);
    mockUseAuth.mockReturnValue({ user: { id: 'user-1' } });
    mockUseSubscription.mockReturnValue({ isActive: false, loading: false, status: null });

    render(<SettingsScreen />);
    expect(screen.queryByTestId('guest-recording-qa-reset')).toBeNull();
  });

  it('[B] Given a free user When rendering Then the compact Plus card opens the paywall', () => {
    capturedSettingsProps = null;
    mockUseAuth.mockReturnValue({ user: null });
    mockUseSubscription.mockReturnValue({
      isActive: false,
      loading: false,
      status: null,
    });

    render(<SettingsScreen />);

    expect(screen.getByTestId('settings-plus-card')).toBeTruthy();
    expect(capturedSettingsProps).toMatchObject({
      subscriptionTitle: 'subscription.settings.title.plus',
      subscriptionSubtitle: 'settings.plus.subtitle',
    });
    screen.getByTestId('settings-plus-card').click();
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/paywall', params: { trigger: 'settings' } });
  });
});

it.each([true, false])('returns to the calling screen with a safe direct-link fallback (history=%s)', (hasHistory: boolean) => {
  mockCanGoBack = hasHistory;
  mockUseAuth.mockReturnValue({ user: null });
  render(<SettingsScreen />);
  fireEvent.click(screen.getByTestId('settings.back'));
  if (hasHistory) expect(mockBack).toHaveBeenCalledTimes(1);
  else expect(mockReplace).toHaveBeenCalledWith('/');
});

it('opens the account form for the drawer sign-in entry', () => {
  mockParams = { auth: 'signin' };
  mockUseAuth.mockReturnValue({ user: null });
  render(<SettingsScreen />);
  expect(mockInitialAccountSheetOpen).toBe(true);
});

it.each([{}, { section: 'account', auth: 'signin' }])('returns a sign-in from settings to settings (%j)', (params: Record<string, string>) => {
  mockParams = params;
  mockReturnTo = undefined;
  mockUseAuth.mockReturnValue({ user: null });
  render(<SettingsScreen />);
  expect(mockReturnTo).toBe('/settings');
});

it.each([{}, { section: 'account', auth: 'signin' }])("resets the mock account into Dreamer's guest onboarding (%j)", async (params: Record<string, string>) => {
  mockParams = params;
  mockUseAuth.mockReturnValue({ user: null });
  render(<SettingsScreen />);
  expect(mockMockReset?.destination).toBe('/onboarding');
  mockReloadOnboarding.mockClear();
  await act(async () => { await mockMockReset?.reloadGuest(); });
  expect(mockReloadOnboarding).toHaveBeenCalledTimes(1);
});

it.each([
  [{}, 760],
  [{ section: 'account' }, 760],
  [{ section: 'account', auth: 'signin' }, 528],
])('lines the header up with the column of its page (%j)', (params: Record<string, string>, column: number) => {
  mockParams = params;
  mockUseAuth.mockReturnValue({ user: null });
  const { container } = render(<SettingsScreen />);
  expect(screen.getByTestId('header').getAttribute('data-max-width')).toBe(String(column));
  expect(container.querySelector('[class*="max-w-"]')?.className).toContain(`max-w-[${column}px]`);
});

it('includes subscription access in the account without general preferences', () => {
  mockParams = { section: 'account' };
  mockUseAuth.mockReturnValue({ user: null });
  render(<SettingsScreen />);
  expect(screen.getByTestId('settings-account-only')).toBeTruthy();
  expect(screen.getByTestId('email-auth-card')).toBeTruthy();
  expect(screen.queryByTestId('settings-field-group')).toBeNull();
  expect(screen.getByTestId('settings-quota-rn-content')).toBeTruthy();
  fireEvent.click(screen.getByTestId('quota-status-card'));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/paywall', params: { trigger: 'settings' } });
  expect(mockInitialAccountSheetOpen).toBeFalsy();
});

it.each(['signup', 'signin'])('opens the requested %s form directly without a second account action or sheet', (auth: string) => {
  mockCanGoBack = true;
  mockBack.mockClear();
  mockParams = { section: 'account', auth };
  mockUseAuth.mockReturnValue({ user: null });
  render(<SettingsScreen />);
  expect(screen.getByTestId('email-auth-card').getAttribute('data-presentation')).toBe('card');
  expect(mockInitialAccountSheetOpen).toBeFalsy();
  expect(screen.queryByTestId('settings-quota-rn-content')).toBeNull();
  fireEvent.click(screen.getByTestId('settings.back'));
  expect(mockBack).toHaveBeenCalledTimes(1);
});
