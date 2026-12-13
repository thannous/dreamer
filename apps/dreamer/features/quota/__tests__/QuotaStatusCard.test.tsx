/**
 * @jest-environment jsdom
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import React from 'react';

import type { QuotaStatus } from '@/apps/dreamer/core/types';
import type { SubscriptionStatus } from '@/shared/subscription/types';
import { TID } from '@/shared/platform/testIDs';

const flattenStyle = (style: unknown) =>
  Object.assign(
    {},
    ...(Array.isArray(style) ? style : [style]).filter(
      (entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object'
    )
  );

let mockQuota: {
  quotaStatus: QuotaStatus | null;
  loading: boolean;
  error: Error | null;
  refetch: () => void;
  tier: 'guest' | 'free' | 'plus';
  subscriptionStatus?: SubscriptionStatus | null;
  subscriptionLoading?: boolean;
  refreshSubscription?: () => Promise<void>;
};

jest.mock('react-native', () => {
  const React = require('react');
  return {
    ActivityIndicator: () => <span />,
    Platform: { OS: 'web' },
    Pressable: ({
      children,
      onPress,
      testID,
    }: {
      children?: React.ReactNode;
      onPress?: () => void;
      testID?: string;
    }) => (
      <button data-testid={testID} onClick={onPress}>
        {children}
      </button>
    ),
    StyleSheet: { create: <T extends Record<string, unknown>>(styles: T) => styles },
    Text: ({
      children,
      testID,
      accessibilityLabel,
    }: {
      children?: React.ReactNode;
      testID?: string;
      accessibilityLabel?: string;
    }) => (
      <span data-testid={testID} aria-label={accessibilityLabel}>
        {children}
      </span>
    ),
    View: ({
      children,
      style,
      testID,
      accessibilityRole,
      accessibilityValue,
    }: {
      children?: React.ReactNode;
      style?: unknown;
      testID?: string;
      accessibilityRole?: string;
      accessibilityValue?: { now: number; max: number };
    }) => (
      <div data-testid={testID} data-style={JSON.stringify(flattenStyle(style))}
        role={accessibilityRole} aria-valuenow={accessibilityValue?.now} aria-valuemax={accessibilityValue?.max}>
        {children}
      </div>
    ),
  };
});

jest.mock('@/shared/ui/motion', () => ({
  // The card's buttons are PressableScale: the same stand-in as the Pressable above.
  PressableScale: ({
    children,
    onPress,
    testID,
  }: {
    children?: React.ReactNode;
    onPress?: () => void;
    testID?: string;
  }) => (
    <button data-testid={testID} onClick={onPress}>
      {children}
    </button>
  ),
  ProgressFill: () => <div data-testid="progress-fill" />,
}));

jest.mock('@/shared/auth/AuthContext', () => ({
  useAuth: () => ({ user: null }),
}));

jest.mock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({ colors: {}, mode: 'dark' }),
}));

jest.mock('@/shared/i18n/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string, vars?: Record<string, unknown>) =>
      vars ? `${key}:${JSON.stringify(vars)}` : key,
  }),
}));

jest.mock('@/apps/dreamer/core/hooks/useLocaleFormatting', () => ({
  useLocaleFormatting: () => ({ locale: 'en-US', formatDate: () => '1 August 2026' }),
}));

jest.mock('@/apps/dreamer/features/quota/useQuota', () => ({
  useQuota: () => mockQuota,
}));

jest.mock('@/shared/design/noctaliaDesign', () => ({
  getNoctaliaDesignTokens: () => ({
    accent: { base: '#accent', text: '#accent' },
    action: {
      primary: '#primary',
      primaryBorder: '#primary-border',
      primaryText: '#primary-text',
    },
    status: {
      danger: { background: '#danger-bg', border: '#danger-border', text: '#danger-text' },
    },
    surface: { border: '#border', raised: '#raised', soft: '#soft' },
    text: { primary: '#text', secondary: '#secondary' },
  }),
}));

jest.mock('@/shared/design/journalTheme', () => ({
  ThemeLayout: {
    borderRadius: { xl: 24 },
    spacing: { lg20: 20 },
  },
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

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const mockManageSubscription = jest.fn();
jest.mock('@/shared/subscription/store', () => ({ manageSubscription: () => mockManageSubscription() }));

jest.mock('@/shared/platform/logger', () => ({
  createScopedLogger: () => ({ warn: jest.fn() }),
}));

const { QuotaStatusCard } = require('../QuotaStatusCard');

const guestStatus = (imageUsed: number, analysisUsed = 0): QuotaStatus => ({
  tier: 'guest',
  canAnalyze: analysisUsed < 2,
  canExplore: true,
  canGenerateImage: imageUsed < 2,
  usage: {
    analysis: { used: analysisUsed, limit: 2, remaining: Math.max(2 - analysisUsed, 0) },
    exploration: { used: 0, limit: null, remaining: null },
    messages: { used: 0, limit: 10, remaining: 10 },
    image: { used: imageUsed, limit: 2, remaining: Math.max(2 - imageUsed, 0) },
  },
});

describe('QuotaStatusCard illustration row', () => {
  beforeEach(() => {
    require('react-native').Platform.OS = 'web';
    mockManageSubscription.mockReset();
    mockQuota = {
      quotaStatus: guestStatus(1, 2),
      loading: false,
      error: null,
      refetch: jest.fn(),
      tier: 'guest',
    };
  });

  afterEach(() => {
    cleanup();
  });

  it('keeps free signup separate from the Plus offer in settings', () => {
    const onUpgradePress = jest.fn();
    render(<QuotaStatusCard onUpgradePress={onUpgradePress} />);
    fireEvent.click(screen.getByText('settings.quota.cta_guest'));
    expect(require('expo-router').router.push).toHaveBeenCalledWith('/settings?section=account&auth=signup');
    expect(onUpgradePress).not.toHaveBeenCalled();
  });

  it.each([0, 1, 2])('shows the remaining guest allowance after %i analyses', (used: number) => {
    mockQuota.quotaStatus = guestStatus(1, used);
    render(<QuotaStatusCard />);

    expect(screen.getByTestId(TID.Quota.ImageValue).textContent).toBe('settings.quota.remaining_image_one:{"count":1}');
    const left = 2 - used;
    expect(screen.getByTestId(TID.Quota.AnalysisValue).textContent)
      .toBe(`settings.quota.remaining_analysis${left === 1 ? '_one' : ''}:{"count":${left}}`);
    const [bar] = screen.getAllByRole('progressbar');
    expect(bar.getAttribute('aria-valuenow')).toBe(String(left));
    expect(bar.getAttribute('aria-valuemax')).toBe('2');
    expect(bar.children).toHaveLength(2);
    expect(bar.querySelectorAll('[data-style*="#accent"]')).toHaveLength(left);
    expect(screen.getByText('settings.quota.guest_message')).toBeTruthy();
    expect(screen.queryByText(/settings.quota.subtitle/)).toBeNull();
    expect(screen.queryByText(/settings.quota.guest_reset/)).toBeNull();
  });

  it('shows only a renewal confirmed by the guest provider, in UTC', () => {
    mockQuota.quotaStatus = { ...guestStatus(2, 2), guestQuotaResetsAt: '2099-01-01T00:00:00Z' };
    const { rerender } = render(<QuotaStatusCard />);
    expect(screen.getByText(/settings.quota.guest_reset/).textContent).toContain('January 1');
    for (const guestQuotaResetsAt of ['invalid', '2000-01-01T00:00:00Z']) {
      mockQuota.quotaStatus = { ...guestStatus(0, 0), guestQuotaResetsAt };
      rerender(<QuotaStatusCard />);
      expect(screen.queryByText(/settings.quota.guest_reset/)).toBeNull();
    }
  });

  it('does not present a balance when the guest provider is unavailable', () => {
    mockQuota.quotaStatus = { ...guestStatus(0, 0), guestBootstrapStatus: 'degraded' };
    render(<QuotaStatusCard />);
    expect(screen.getByText('settings.quota.reason.guest_quota_unavailable')).toBeTruthy();
    expect(screen.queryByTestId(TID.Quota.AnalysisValue)).toBeNull();
    expect(screen.queryByTestId(TID.Quota.ImageValue)).toBeNull();
  });

  it('does not show a monthly illustration credit row for authenticated free', () => {
    mockQuota = {
      quotaStatus: {
        tier: 'free',
        canAnalyze: true,
        canExplore: true,
        canGenerateImage: false,
        usage: {
          analysis: { used: 1, limit: 3, remaining: 2 },
          exploration: { used: 0, limit: null, remaining: null },
          messages: { used: 0, limit: 10, remaining: 10 },
          image: { used: 0, limit: 0, remaining: 0 },
        },
      },
      loading: false,
      error: null,
      refetch: jest.fn(),
      tier: 'free',
    };

    render(<QuotaStatusCard />);

    expect(screen.queryByTestId(TID.Quota.ImageValue)).toBeNull();
    expect(screen.getByTestId('quota.analysisValue')).toBeTruthy();
  });

  it('shows unlimited illustrations for plus', () => {
    mockQuota = {
      quotaStatus: {
        tier: 'plus',
        canAnalyze: true,
        canExplore: true,
        canGenerateImage: true,
        usage: {
          analysis: { used: 0, limit: null, remaining: null },
          exploration: { used: 0, limit: null, remaining: null },
          messages: { used: 0, limit: 20, remaining: 20 },
          image: { used: 0, limit: null, remaining: null },
        },
      },
      loading: false,
      error: null,
      refetch: jest.fn(),
      tier: 'plus',
    };

    render(<QuotaStatusCard />);

    expect(screen.getByTestId(TID.Quota.ImageValue).textContent).toBe('recording.quota.unlimited');
  });
  it('shows an error when subscription management fails, then clears it on retry', async () => {
    require('react-native').Platform.OS = 'android';
    mockQuota = { ...mockQuota, tier: 'plus' };
    mockManageSubscription.mockRejectedValueOnce(new Error('store unavailable')).mockResolvedValueOnce(undefined);
    render(<QuotaStatusCard />);
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.ManageSubscription)); });
    expect(screen.getByText('subscription.error.manage_failed')).toBeTruthy();
    expect(mockManageSubscription).toHaveBeenCalledTimes(1);
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.ManageSubscription)); });
    expect(screen.queryByText('subscription.error.manage_failed')).toBeNull();
  });

  it('keeps the upgrade action available for an expired subscription when quota loading fails', () => {
    const onUpgradePress = jest.fn();
    mockQuota = {
      ...mockQuota,
      tier: 'free',
      quotaStatus: null,
      error: new Error('quota unavailable'),
      subscriptionLoading: false,
      subscriptionStatus: { tier: 'free', isActive: false, expiryDate: '2020-01-01T00:00:00Z' },
    };
    render(<QuotaStatusCard onUpgradePress={onUpgradePress} />);
    expect(screen.getByTestId('subscription-expired-notice')).toBeTruthy();
    expect(screen.getByText('settings.quota.subtitle', { exact: false }).textContent).toContain('settings.quota.tier.free');
    fireEvent.click(screen.getByText('settings.quota.cta_upgrade'));
    expect(onUpgradePress).toHaveBeenCalledTimes(1);
  });

  it.each(['loading', 'unavailable', 'active'] as const)('does not offer another subscription while status is %s', (state: 'loading' | 'unavailable' | 'active') => {
    mockQuota = {
      ...mockQuota,
      tier: state === 'active' ? 'plus' : 'free',
      subscriptionLoading: state === 'loading',
      subscriptionStatus: state === 'active' ? { tier: 'plus', isActive: true } : null,
      refreshSubscription: jest.fn(async () => undefined),
    };
    render(<QuotaStatusCard />);
    expect(screen.queryByText('settings.quota.cta_upgrade')).toBeNull();
    if (state === 'active') expect(screen.getByText('settings.quota.plus_message')).toBeTruthy();
    else expect(screen.queryByText('settings.quota.subtitle', { exact: false })).toBeNull();
    if (state === 'loading') expect(screen.getByText('settings.quota.subscription_checking')).toBeTruthy();
    if (state === 'unavailable') {
      fireEvent.click(screen.getByText('settings.quota.subscription_unavailable'));
      expect(mockQuota.refreshSubscription).toHaveBeenCalledTimes(1);
    }
  });

  it('keeps an unavailable subscription retry usable after a refresh rejection', async () => {
    mockQuota = {
      ...mockQuota, tier: 'free', subscriptionStatus: null,
      refreshSubscription: jest.fn(async () => { throw new Error('offline'); }),
    };
    render(<QuotaStatusCard />);
    await act(async () => { fireEvent.click(screen.getByText('settings.quota.subscription_unavailable')); });
    expect(screen.getByText('settings.quota.subscription_unavailable')).toBeTruthy();
    expect(screen.queryByText('settings.quota.cta_upgrade')).toBeNull();
    expect(mockQuota.refreshSubscription).toHaveBeenCalledTimes(1);
  });

});
