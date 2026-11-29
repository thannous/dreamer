/* @jest-environment jsdom */
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

const flattenStyle = (style: unknown) =>
  Object.assign(
    {},
    ...(Array.isArray(style) ? style : [style]).filter(
      (entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object'
    )
  );

const mockIsMockModeEnabled = jest.fn(() => false);

jest.mock('react-native', () => {
  const React = require('react');

  return {
    ActivityIndicator: () => <span />,
    Platform: { OS: 'web' },
    Pressable: ({
      accessibilityLabel,
      accessibilityState,
      children,
      disabled,
      onPress,
      style,
      testID,
    }: {
      accessibilityLabel?: string;
      accessibilityState?: { expanded?: boolean; selected?: boolean };
      children?: React.ReactNode | ((state: { pressed: boolean }) => React.ReactNode);
      disabled?: boolean;
      onPress?: () => void;
      style?: unknown | ((state: { pressed: boolean }) => unknown);
      testID?: string;
    }) => (
      <button
        aria-expanded={accessibilityState?.expanded}
        aria-label={accessibilityLabel}
        aria-pressed={accessibilityState?.selected}
        data-testid={testID}
        data-style={JSON.stringify(flattenStyle(typeof style === 'function' ? style({ pressed: false }) : style))}
        disabled={disabled}
        onClick={onPress}
      >
        {typeof children === 'function' ? children({ pressed: false }) : children}
      </button>
    ),
    StyleSheet: { create: <T extends Record<string, unknown>>(styles: T) => styles },
    Text: ({ children, testID }: { children?: React.ReactNode; testID?: string }) => (
      <span data-testid={testID}>{children}</span>
    ),
    TextInput: ({ testID }: { testID?: string }) => <input data-testid={testID} />,
    View: ({
      children,
      style,
      testID,
    }: {
      children?: React.ReactNode;
      style?: unknown;
      testID?: string;
    }) => (
      <div data-testid={testID} data-style={JSON.stringify(flattenStyle(style))}>
        {children}
      </div>
    ),
  };
});

jest.mock('@/shared/design/journalTheme', () => ({
  ThemeLayout: {
    borderRadius: { full: 999, md: 12, sm: 8, xl: 24 },
    spacing: { lg: 24, lg20: 20, md: 16, sm: 12, xl: 32, xs: 8 },
  },
}));

jest.mock('@/shared/design/noctaliaDesign', () => ({
  getNoctaliaDesignTokens: () => ({
    accent: { base: '#accent', text: '#accent'},
    action: {
      disabled: '#disabled',
      disabledBorder: '#disabled-border',
      disabledText: '#disabled-text',
      primary: '#primary',
      primaryBorder: '#primary-border',
      primaryText: '#primary-text',
    },
    status: {
      danger: { background: '#danger-bg', border: '#danger-border', icon: '#danger', text: '#danger-text' },
      warning: { text: '#warning-text' },
    },
    surface: { active: '#active', border: '#border', raised: '#raised', soft: '#soft' },
    text: { primary: '#text', secondary: '#secondary' },
  }),
}));

jest.mock('@/shared/design/theme', () => ({
  Fonts: {
    outfit: {
      bold: 'Outfit-Bold',
      medium: 'Outfit-Medium',
      regular: 'Outfit-Regular',
    },
  },
}));

jest.mock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({ colors: {}, mode: 'dark' }),
}));

jest.mock('@/shared/auth/AuthContext', () => ({
  useAuth: () => ({
    loading: false,
    refreshUser: jest.fn(),
    setUserTierLocally: jest.fn(),
    user: null,
  }),
}));

jest.mock('@/apps/dreamer/features/journal/DreamsContext', () => ({
  useDreamsData: () => ({ dreams: [] }),
  useDreamsActions: () => ({ reloadDreams: jest.fn() }),
  useOptionalDreamsActions: () => ({ reloadDreams: jest.fn() }),
}));

jest.mock('@/shared/i18n/LanguageContext', () => ({
  useLanguage: () => ({ language: 'en' }),
}));

jest.mock('@/shared/i18n/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock('@/apps/dreamer/features/quota/useQuota', () => ({
  useQuota: () => ({
    error: null,
    loading: false,
    quotaStatus: null,
    refetch: jest.fn(),
    tier: 'guest',
  }),
}));

jest.mock('@/shared/subscription/useSubscription', () => ({
  useSubscription: () => ({
    error: null,
    loading: false,
    packages: [],
    processing: false,
    purchase: jest.fn(),
    refreshSubscription: jest.fn(),
    refreshing: false,
    requiresAuth: false,
    restore: jest.fn(),
    status: null,
  }),
}));

jest.mock('@/shared/auth/auth', () => ({
  resendVerificationEmail: jest.fn(),
  signInMock: jest.fn(),
  signInWithEmailPassword: jest.fn(),
  signOut: jest.fn(),
  signUpWithEmailPassword: jest.fn(),
  updateUserTier: jest.fn(),
}));

jest.mock('@/shared/platform/env', () => ({
  getExpoPublicEnvValue: jest.fn(),
  isMockModeEnabled: () => mockIsMockModeEnabled(),
}));

jest.mock('@/shared/auth/navigationIntents', () => ({
  requestStayOnSettingsIntent: jest.fn(),
}));

jest.mock('@/apps/dreamer/features/quota/reset', () => ({
  getMonthlyQuotaPeriod: () => ({ periodEnd: new Date('2026-08-01T00:00:00Z') }),
  formatQuotaResetDate: () => 'August 1, 2026',
}));

jest.mock('@/shared/network/supabase', () => ({ isSupabaseConfigured: true }));

jest.mock('@/apps/dreamer/features/quota/providers/GuestDreamCounter', () => ({
  getLocalDreamRecordingCount: () => Promise.resolve(0),
}));

jest.mock('@/shared/subscription/store', () => ({
  getSubscriptionStoreMode: () => 'mock',
  initializeSubscription: jest.fn(),
  loadSubscriptionPackages: jest.fn(),
}));

jest.mock('@/shared/subscription/store/mock', () => ({
  applyMockScenario: jest.fn(),
  delayMockSubscriptionActivation: jest.fn(),
  getMockBillingOperationCounts: jest.fn(() => ({ purchases: 0, restores: 0 })),
}));

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

jest.mock('@/components/auth/EmailVerificationBanner', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@/components/auth/EmailVerificationDialog', () => ({
  EmailVerificationPendingDialog: () => null,
  EmailVerificationSuccessDialog: () => null,
}));

jest.mock('@/components/auth/GoogleSignInButton', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@/shared/ui/DreamIcons', () => ({
  EyeIcon: () => null,
  EyeOffIcon: () => null,
}));

jest.mock('@/shared/ui/StandardBottomSheet', () => ({
  StandardBottomSheet: () => null,
}));

jest.mock('@/shared/ui/icon-symbol', () => ({
  IconSymbol: ({ name }: { name: string }) => <span data-testid={`icon.${name}`} />,
}));

const { SubscriptionQALab } = require('@/apps/dreamer/features/paywall/SubscriptionQALab');

describe('embedded card presentation', () => {
  afterEach(() => {
    cleanup();
    mockIsMockModeEnabled.mockReturnValue(false);
  });

  it('keeps the embedded QA lab compact until its accessible disclosure is opened', () => {
    mockIsMockModeEnabled.mockReturnValue(true);
    const { getByTestId, queryByText } = render(<SubscriptionQALab presentation="embedded" />);
    const toggle = getByTestId('screen.subscription.qaLab.toggle');

    expect(toggle.getAttribute('aria-label')).toBe('settings.section.subscription · QA');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(getByTestId('icon.chevron.down')).toBeTruthy();
    expect(queryByText('Mode')).toBeNull();

    fireEvent.click(toggle);

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(getByTestId('icon.chevron.up')).toBeTruthy();
    expect(queryByText('Mode')).not.toBeNull();
  });

  it('exposes the current mock profile and disabled scenarios semantically', () => {
    mockIsMockModeEnabled.mockReturnValue(true);
    const { getByTestId } = render(<SubscriptionQALab presentation="embedded" />);

    fireEvent.click(getByTestId('screen.subscription.qaLab.toggle'));

    expect(
      getByTestId('btn.subscription.qa.profile.guest').getAttribute('aria-pressed')
    ).toBe('true');
    const monthlyScenario = getByTestId('btn.subscription.qa.scenario.monthly');
    expect(monthlyScenario.getAttribute('aria-pressed')).toBe('false');
    expect((monthlyScenario as HTMLButtonElement).disabled).toBe(true);
  });
});
