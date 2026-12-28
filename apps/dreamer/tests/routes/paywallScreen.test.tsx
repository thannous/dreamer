/* @jest-environment jsdom */

import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { TID } from '@/shared/platform/testIDs';

jest.mock('@/apps/dreamer/core/lib/storeReview', () => ({
  canOpenStoreReviewPage: () => false,
  markStoreReviewPaywallSeen: jest.fn(),
  openStoreReviewPage: jest.fn(),
  recordStoreReviewAnalysisRead: jest.fn(async () => undefined),
  requestStoreReviewIfDue: jest.fn(async () => false),
}));
jest.mock('@/shared/ui/DreamerBackground', () => ({ DreamerArtworkWindow: () => null, DreamerBackground: () => null }));

let mockParams: Record<string, string> = { trigger: 'settings' };
let mockUser: { id: string; is_anonymous?: boolean } = { id: 'user-1' };
// The purchase a guest made on the previous paywall screen, handed to the rebuilt one.
let mockGuestPurchaseOutcome: 'purchase' | 'restore' | null = null;
let mockGuestPurchaseReported = false;
jest.mock('@/shared/subscription/guestPurchase', () => ({
  peekGuestPurchaseOutcome: () => mockGuestPurchaseOutcome,
  claimGuestPurchaseOutcomeReport: () => { const first = !mockGuestPurchaseReported; mockGuestPurchaseReported = true; return first; },
}));
let mockGeneration = 1;
let mockWindow = { width: 402, height: 874, scale: 1, fontScale: 1 };
const mockIsCurrentSession = (id: string | null, generation: number) =>
  (mockUser?.id ?? null) === id && mockGeneration === generation;
jest.doMock('@/shared/auth/AuthContext', () => ({ useAuth: () => ({
  user: mockUser, sessionGeneration: mockGeneration, isCurrentSession: mockIsCurrentSession,
}) }));
let mockDreams: { id: number; title: string; transcript: string; clientRequestId?: string }[] = [];
jest.doMock('@/apps/dreamer/features/journal/DreamsContext', () => ({ useDreamsData: () => ({ dreams: mockDreams }) }));

let mockHardwareBack: (() => boolean) | undefined;
const mockPreventRemove = jest.fn((_prevent: boolean, _callback: () => void) => undefined);
jest.doMock('expo-router/react-navigation', () => ({ usePreventRemove: mockPreventRemove }));

const mockBack = jest.fn();
const mockCanGoBack = jest.fn();
const mockReplace = jest.fn();
const mockDismissTo = jest.fn();
const mockRefreshSubscription = jest.fn();
const mockPurchase = jest.fn();
const mockRestore = jest.fn();
const mockTrackProductEvent = jest.fn().mockResolvedValue(undefined);
const mockUseSubscription = jest.fn();
const mockOpenURL = jest.fn().mockResolvedValue(undefined);

jest.doMock('expo-router', () => ({
  router: {
    back: mockBack,
    canGoBack: mockCanGoBack,
    replace: mockReplace,
    dismissTo: mockDismissTo,
  },
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (callback: () => void | (() => void)) => {
    require('react').useEffect(callback, [callback]);
  },
}));

jest.doMock('react-native', () => {
  const React = require('react');
  const toDomProps = (props: Record<string, any>) => {
    const {
      testID,
      onPress,
      accessibilityRole,
      accessibilityLabel,
      accessibilityState,
      accessible,
      contentContainerStyle,
      contentInsetAdjustmentBehavior,
      style,
      ...rest
    } = props;
    return {
      ...rest,
      ...(testID ? { 'data-testid': testID } : {}),
      ...(onPress ? { onClick: onPress } : {}),
      ...(accessibilityRole ? { role: accessibilityRole } : {}),
      ...(accessibilityLabel ? { 'aria-label': accessibilityLabel } : {}),
      ...(accessibilityState?.checked !== undefined
        ? { 'aria-checked': accessibilityState.checked }
        : {}),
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
    BackHandler: { addEventListener: (_name: string, callback: () => boolean) => {
      mockHardwareBack = callback;
      return { remove: () => { mockHardwareBack = undefined; } };
    } },
    ActivityIndicator: () => <span data-testid="activity-indicator" />,
    Platform: {
      OS: 'web',
      select: (values: Record<string, any>) => values?.web ?? values?.default,
    },
    Linking: {
      openURL: (...args: unknown[]) => mockOpenURL(...args),
    },
    Pressable: createElement('button'),
    ScrollView: createElement('div'),
    StyleSheet: {
      create: <T extends Record<string, any>>(styles: T) => styles,
      absoluteFill: {},
      absoluteFillObject: {},
      hairlineWidth: 1,
    },
    Text: createElement('span'),
    View: createElement('div'),
    useWindowDimensions: () => mockWindow,
  };
});

jest.doMock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.doMock('@/shared/ui/AtmosphericBackground', () => ({
  AtmosphericBackground: () => <div data-testid="atmospheric-background" />,
}));

jest.doMock('@/shared/ui/ScreenContainer', () => ({
  ScreenContainer: ({ children, maxWidth }: { children?: React.ReactNode; maxWidth?: number }) =>
    <div data-testid="offer-column" data-max-width={maxWidth}>{children}</div>,
}));

jest.doMock('@/apps/dreamer/core/ui/Toast', () => ({
  Toast: ({ message, testID }: { message: string; testID?: string }) => (
    <div data-testid={testID}>{message}</div>
  ),
}));

jest.doMock('@/apps/dreamer/features/paywall/PricingOption', () => ({
  PricingOption: ({
    billingDetail,
    id,
    intervalLabel,
    onPress,
    price,
    testID,
    title,
  }: {
    billingDetail?: string;
    id: string;
    intervalLabel: string;
    onPress?: (id: string) => void;
    price: string;
    testID?: string;
    title: string;
  }) => (
    <button data-testid={testID} onClick={() => onPress?.(id)}>
      {title}
      <span data-testid={`${testID}.price`}>{`${price} ${intervalLabel}`}</span>
      <span data-testid={`${testID}.detail`}>{billingDetail}</span>
    </button>
  ),
}));

jest.doMock('@/shared/ui/icon-symbol', () => ({
  IconSymbol: () => <span data-testid="icon-symbol" />,
}));

jest.doMock('@/shared/ui/StandardBottomSheet', () => ({
  StandardBottomSheet: ({
    visible,
    subtitle,
    testID,
  }: {
    visible: boolean;
    subtitle?: string;
    testID?: string;
  }) => (visible ? <div data-testid={testID}>{subtitle}</div> : null),
}));

jest.doMock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({
    mode: 'dark',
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
      navbarBg: '#0b0a12',
      navbarBorder: '#3a3357',
      navbarTextActive: '#fff',
      navbarTextInactive: '#9a93b4',
    },
  }),
}));

jest.doMock('@/apps/dreamer/core/hooks/useClearWebFocus', () => ({
  useClearWebFocus: () => {},
}));

jest.doMock('@/apps/dreamer/core/hooks/useLocaleFormatting', () => ({
  useLocaleFormatting: () => ({
    locale: 'fr-FR',
    formatDate: () => '1 janvier 2026',
    formatNumber: (value: number) => String(value),
    formatTime: () => '10:30',
  }),
}));

jest.doMock('@/apps/dreamer/features/quota/useQuota', () => ({
  useQuota: () => ({ quotaStatus: null }),
}));

jest.doMock('@/shared/subscription/useSubscription', () => ({
  useSubscription: () => mockUseSubscription(),
}));

jest.doMock('@/shared/i18n/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    translationRevision: 0,
    currentLang: 'fr',
  }),
}));

const mockRequestReturnToPaywallIntent = jest.fn();
const mockClearReturnToPaywallIntent = jest.fn();
const mockPeekReturnToPaywallRestore = jest.fn(() => false);
const mockClearReturnToPaywallRestore = jest.fn();
jest.doMock('@/shared/auth/navigationIntents', () => ({
  requestReturnToPaywallIntent: mockRequestReturnToPaywallIntent,
  clearReturnToPaywallIntent: mockClearReturnToPaywallIntent,
  peekReturnToPaywallRestore: mockPeekReturnToPaywallRestore,
  clearReturnToPaywallRestore: mockClearReturnToPaywallRestore,
}));

jest.doMock('@/shared/analytics/analytics', () => ({
  getPaywallTrigger: (trigger?: string) => trigger ?? 'unknown',
  trackProductEvent: mockTrackProductEvent,
}));

jest.doMock('@/shared/platform/logger', () => ({
  createScopedLogger: () => ({
    debug: jest.fn(),
  }),
}));

const { getLegalLink } = require('@/shared/platform/legalLinks') as typeof import('@/shared/platform/legalLinks');
const { default: PaywallScreen } = require('@/app/paywall');

const packages = [
  {
    id: 'monthly',
    interval: 'monthly',
    price: 4.99,
    priceFormatted: '4,99 €',
    currency: 'EUR',
    title: 'Monthly',
    description: 'Monthly Plus',
  },
  {
    id: 'annual',
    interval: 'annual',
    price: 39.99,
    priceFormatted: '39,99 €',
    currency: 'EUR',
    title: 'Annual',
    description: 'Annual Plus',
  },
];

describe('Paywall screen', () => {
  beforeEach(() => {
    mockParams = { trigger: 'settings' };
    mockUser = { id: 'user-1' };
    mockGeneration = 1;
    mockWindow = { width: 402, height: 874, scale: 1, fontScale: 1 };
    mockPeekReturnToPaywallRestore.mockReturnValue(false);
    mockCanGoBack.mockReturnValue(true);
    mockPurchase.mockResolvedValue({ tier: 'plus', isActive: true, serverConfirmed: true, storeActive: true });
    mockRestore.mockResolvedValue({ tier: 'free', isActive: false, serverConfirmed: true, storeActive: false });
    mockRefreshSubscription.mockReset().mockResolvedValue({ tier: 'plus', isActive: true, serverConfirmed: true, storeActive: true });
    mockUseSubscription.mockReturnValue({
      status: { tier: 'free', isActive: false, expiryDate: null },
      isActive: false,
      loading: false,
      processing: false,
      error: null,
      packages,
      purchase: mockPurchase,
      restore: mockRestore,
      refreshSubscription: mockRefreshSubscription,
      clearError: jest.fn(),
      requiresAuth: false,
    });
  });

  afterEach(() => {
    cleanup();
    jest.clearAllMocks();
    mockDreams = [];
  });

  it('compares the free plan and Plus with real numbers, recording and abuse safeguards said once under the table', () => {
    mockParams = { trigger: 'settings_quota' };
    render(<PaywallScreen />);

    for (const key of ['exchanges', 'unlimited_exchanges', 'illustrations', 'all_dreams', 'synthesis_360', 'none', 'included']) {
      expect(screen.getByText(`subscription.paywall.comparison.${key}`)).toBeTruthy();
    }
    // The free plan's 3 analyses a month each bring their illustration.
    expect(screen.getAllByText('subscription.paywall.comparison.free_analyses')).toHaveLength(2);
    expect(screen.getByText('10')).toBeTruthy();
    // Plus exchanges are sold as unlimited: the 100-message safety ceiling is never quoted as a number.
    expect(screen.queryByText('100')).toBeNull();
    expect(screen.getByText(/subscription\.paywall\.comparison\.recording_note.*subscription\.paywall\.comparison\.fair_use_note/)).toBeTruthy();
    expect(screen.queryByText('subscription.paywall.comparison.recording')).toBeNull();
    expect(screen.queryByTestId(TID.Text.PaywallDreamExcerpt)).toBeNull();
  });

  it('puts the price beside the offer on a tablet on its side, in the same screen and reading order', () => {
    const width = () => screen.getByTestId('offer-column').getAttribute('data-max-width');
    mockWindow = { ...mockWindow, width: 834, height: 1210 };
    const view = render(<PaywallScreen />);
    const purchase = screen.getByTestId(TID.Button.PaywallPurchase);
    expect(width()).toBe('720');

    mockWindow = { ...mockWindow, width: 1210, height: 834 };
    view.rerender(<PaywallScreen />);
    expect(width()).toBe('1040');
    expect(screen.getByTestId(TID.Button.PaywallPurchase)).toBe(purchase);
    const comparison = screen.getByTestId('component.paywall.comparison');
    expect(comparison.compareDocumentPosition(purchase) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // A phone on its side stays too short for two columns.
    mockWindow = { ...mockWindow, width: 874, height: 402 };
    view.rerender(<PaywallScreen />);
    expect(width()).toBe('720');
  });

  it('keeps an active subscription, with nothing to buy, in one column', () => {
    mockUseSubscription.mockReturnValue({ ...(mockUseSubscription() as object), isActive: true });
    mockWindow = { ...mockWindow, width: 1210, height: 834 };
    render(<PaywallScreen />);
    expect(screen.getByTestId('offer-column').getAttribute('data-max-width')).toBe('720');
  });

  it('gives the floating Close a band of the page ground, so a scrolled table never runs into it', () => {
    const { container } = render(<PaywallScreen />);
    // The reanimated stub keeps the prop name: the band is found by its testID attribute.
    const backdrop = container.querySelector('[testid="paywall.closeBackdrop"]') as HTMLElement | null;
    const close = screen.getByTestId(TID.Button.PaywallClose);
    expect(backdrop).not.toBeNull();
    // Drawn under the Close (before it), never catching a touch.
    expect(backdrop!.compareDocumentPosition(close) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(backdrop!.contains(close)).toBe(false);
    expect(backdrop!.getAttribute('pointer-events')).toBe('none');
    // Solid ground behind the Close's row (8 + 44 + 8 with no top inset), then a short fade.
    const [, solidEnd] = (backdrop!.firstElementChild?.getAttribute('locations') ?? '').split(',').map(Number);
    expect(solidEnd).toBeCloseTo(60 / 76);
  });

  it('goes back when the paywall was opened from an existing route', () => {
    render(<PaywallScreen />);

    fireEvent.click(screen.getByTestId(TID.Button.PaywallClose));

    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it.each(['close', 'view', 'system-back', 'android-root-back'])('returns directly to the saved dream on %s after capture', async (action: string) => {
    mockParams = { trigger: 'analysis_cta', afterSave: '1', dreamId: '42', dreamRemoteId: '17', dreamClientRequestId: 'capture-42', dreamOwnerId: 'user-1' };
    if (action === 'android-root-back') mockCanGoBack.mockReturnValue(false);
    render(<PaywallScreen />);
    await act(async () => {
      if (action === 'android-root-back') {
        expect(mockHardwareBack?.()).toBe(true);
      } else if (action === 'system-back') {
        const [prevent, callback] = mockPreventRemove.mock.calls.at(-1)!;
        expect(prevent).toBe(true);
        callback();
      } else {
        fireEvent.click(action === 'close' ? screen.getByTestId(TID.Button.PaywallClose) : screen.getByText('recording.analysis_offer.view'));
      }
    });
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/journal/[id]', params: { id: '42', remoteId: '17', clientRequestId: 'capture-42' } });
    expect(mockPreventRemove.mock.calls.at(-1)?.[0]).toBe(false);
    expect(mockBack).not.toHaveBeenCalled();
    expect(mockPurchase).not.toHaveBeenCalled();
  });

  it('returns to settings when there is no route to go back to', () => {
    mockCanGoBack.mockReturnValue(false);
    render(<PaywallScreen />);

    fireEvent.click(screen.getByTestId(TID.Button.PaywallClose));

    expect(mockReplace).toHaveBeenCalledWith('/settings');
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('purchases the default annual package and confirms success', async () => {
    render(<PaywallScreen />);

    fireEvent.click(screen.getByTestId(TID.Button.PaywallPurchase));

    await waitFor(() => {
      expect(mockPurchase).toHaveBeenCalledWith('annual');
    });
    expect(mockPurchase).toHaveBeenCalledTimes(1);
    expect((await screen.findByTestId(TID.Toast.PaywallSuccess)).textContent).toBe(
      'subscription.paywall.toast.success'
    );
  });

  it('opens a prepared analysis as ready to read, not as a dream to analyze', () => {
    mockParams = { trigger: 'analysis_cta', prepared: '1', dreamId: '42', dreamOwnerId: 'user-1' };
    mockDreams = [{ id: 42, title: '', transcript: 'Une gare immense où les trains partent vers la mer.' }];
    render(<PaywallScreen />);
    expect(screen.getByText('subscription.paywall.prepared.title')).toBeTruthy();
    expect(screen.queryByText('recording.saved_analysis.title')).toBeNull();
    expect(screen.getByText('subscription.paywall.prepared.label')).toBeTruthy();
    expect(screen.getByTestId(TID.Text.PaywallDreamExcerpt).textContent).toContain('Une gare immense');
    expect(screen.getByTestId(TID.Button.PaywallPurchase).textContent).toBe('subscription.paywall.prepared.cta');
  });

  it('shows the offered dream\'s own words when two dreams share a timestamp', () => {
    mockParams = { trigger: 'analysis_cta', dreamId: '42', dreamClientRequestId: 'capture-b', dreamOwnerId: 'user-1' };
    mockDreams = [
      { id: 42, title: '', transcript: 'Un phare dans la brume.', clientRequestId: 'capture-a' },
      { id: 42, title: '', transcript: 'Une gare immense où les trains partent vers la mer.', clientRequestId: 'capture-b' },
    ];
    render(<PaywallScreen />);
    expect(screen.getByTestId(TID.Text.PaywallDreamExcerpt).textContent).toContain('Une gare immense');
  });

  it('shows the saved dream, analysis, illustration, plans and purchase together without a comparison step', () => {
    mockParams = { trigger: 'analysis_cta', dreamId: '42', dreamOwnerId: 'user-1' };
    mockDreams = [{ id: 42, title: '', transcript: 'Une gare immense où les trains partent vers la mer.' }];
    render(<PaywallScreen />);
    expect(screen.getByText('recording.saved_analysis.title')).toBeTruthy();
    // The person's own first words, and an honest line on when free analyses come back.
    expect(screen.getByTestId(TID.Text.PaywallDreamExcerpt).textContent).toContain('Une gare immense');
    expect(screen.getByText('subscription.paywall.saved_dream.reset')).toBeTruthy();
    expect(screen.getByText('subscription.paywall.saved_dream.analysis')).toBeTruthy();
    expect(screen.getByText('subscription.paywall.saved_dream.illustration')).toBeTruthy();
    expect(screen.getByTestId(TID.Button.PaywallSelectMonthly)).toBeTruthy();
    expect(screen.getByTestId(TID.Button.PaywallSelectAnnual)).toBeTruthy();
    expect(screen.getByTestId(TID.Button.PaywallPurchase).textContent).toBe('subscription.paywall.saved_dream.cta');
    expect(screen.queryByText('subscription.paywall.comparison.free')).toBeNull();
    fireEvent.click(screen.getByText('recording.analysis_offer.view'));
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockPurchase).not.toHaveBeenCalled();
  });

  it.each(['purchase', 'restore'])('returns to the same dream after a confirmed %s', async (action: string) => {
    mockParams = { trigger: 'analysis_cta', afterSave: '1', dreamId: '42', dreamRemoteId: '17', dreamClientRequestId: 'request-42', dreamOwnerId: 'user-1' };
    mockPurchase.mockResolvedValue({ tier: 'plus', isActive: true, serverConfirmed: true, storeActive: true });
    mockRestore.mockResolvedValue({ tier: 'plus', isActive: true, serverConfirmed: true, storeActive: true });
    render(<PaywallScreen />);
    await act(async () => { fireEvent.click(screen.getByTestId(action === 'purchase' ? TID.Button.PaywallPurchase : TID.Button.PaywallRestore)); });
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/journal/[id]',
      params: { id: '42', remoteId: '17', clientRequestId: 'request-42', analyzeAfterPurchase: '1', analysisOwnerId: 'user-1' },
    });
  });

  it('dispatches the purchase destination once while route params and entitlement rerender', async () => {
    mockParams = { trigger: 'analysis_cta', afterSave: '1', dreamId: '42', dreamOwnerId: 'user-1' };
    mockPurchase.mockResolvedValue({ tier: 'plus', isActive: true, serverConfirmed: true });
    const view = render(<PaywallScreen />);
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.PaywallPurchase)); });
    mockParams = { ...mockParams };
    const previous = mockUseSubscription.mock.results.at(-1)?.value as Record<string, unknown>;
    mockUseSubscription.mockReturnValue({ ...previous, isActive: true, status: { tier: 'plus', isActive: true } });
    view.rerender(<PaywallScreen />);
    mockParams = { ...mockParams };
    view.rerender(<PaywallScreen />);
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockDismissTo).not.toHaveBeenCalled();
    expect(mockBack).not.toHaveBeenCalled();
  });

  it.each(['cancelled', 'inactive', 'account-change'])('does not resume a dream after %s', async (outcome: string) => {
    mockParams = { trigger: 'analysis_cta', dreamId: '42', dreamOwnerId: 'user-1' };
    if (outcome === 'cancelled') mockPurchase.mockRejectedValue(Object.assign(new Error('Cancelled'), { userCancelled: true }));
    else mockPurchase.mockResolvedValue({ tier: outcome === 'inactive' ? 'free' : 'plus', isActive: outcome !== 'inactive', serverConfirmed: true });
    if (outcome === 'account-change') mockUser = { id: 'other' };
    render(<PaywallScreen />);
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.PaywallPurchase)); });
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it.each(['purchase', 'restore'])('resumes the saved dream once when a delayed %s is confirmed in the background', async (action: string) => {
    mockParams = { trigger: 'analysis_cta', dreamId: '42', dreamOwnerId: 'user-1' };
    const operation = action === 'purchase' ? mockPurchase : mockRestore;
    operation.mockResolvedValue({ tier: 'free', isActive: false, serverConfirmed: false, storeActive: true });
    mockRefreshSubscription.mockRejectedValueOnce(new Error('offline'));
    const view = render(<PaywallScreen />);
    await act(async () => { fireEvent.click(screen.getByTestId(action === 'purchase' ? TID.Button.PaywallPurchase : TID.Button.PaywallRestore)); });
    mockUseSubscription.mockReturnValue({ ...mockUseSubscription(), activationPending: true });
    view.rerender(<PaywallScreen />);
    expect(mockDismissTo).not.toHaveBeenCalled();

    mockUseSubscription.mockReturnValue({
      ...mockUseSubscription(), activationPending: false, isActive: true, status: { tier: 'plus', isActive: true },
    });
    view.rerender(<PaywallScreen />);
    await waitFor(() => expect(mockDismissTo).toHaveBeenCalledTimes(1));
    view.rerender(<PaywallScreen />);
    expect(mockDismissTo).toHaveBeenCalledTimes(1);
    expect(mockDismissTo).toHaveBeenCalledWith({
      pathname: '/journal/[id]', params: { id: '42', analyzeAfterPurchase: '1', analysisOwnerId: 'user-1' },
    });
    expect(operation).toHaveBeenCalledTimes(1);
    expect(mockRefreshSubscription).toHaveBeenCalledTimes(1);
  });

  it.each(['other-dream', 'new-session', 'closed', 'withdrawn', 'unrelated'])('does not resume a late activation after %s', async (change: string) => {
    mockParams = { trigger: 'analysis_cta', dreamId: '42', dreamOwnerId: 'user-1' };
    mockPurchase.mockResolvedValue({ tier: 'free', isActive: false, serverConfirmed: false, storeActive: true });
    mockRefreshSubscription.mockRejectedValueOnce(new Error('offline'));
    const view = render(<PaywallScreen />);
    if (change !== 'unrelated') {
      await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.PaywallPurchase)); });
    }
    mockUseSubscription.mockReturnValue({ ...mockUseSubscription(), activationPending: true });
    view.rerender(<PaywallScreen />);
    if (change === 'closed') fireEvent.click(screen.getByTestId(TID.Button.PaywallClose));
    if (change === 'new-session') mockGeneration++;
    if (change === 'other-dream') mockParams = { ...mockParams, dreamId: '43' };
    if (change === 'withdrawn') {
      mockUseSubscription.mockReturnValue({ ...mockUseSubscription(), activationPending: false });
      view.rerender(<PaywallScreen />);
    }
    mockUseSubscription.mockReturnValue({
      ...mockUseSubscription(), activationPending: false, isActive: true, status: { tier: 'plus', isActive: true },
    });
    view.rerender(<PaywallScreen />);
    await act(async () => { await new Promise<void>(resolve => requestAnimationFrame(() => resolve())); });
    expect(mockDismissTo).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('closing the contextual offer does not request analysis', async () => {
    mockParams = { trigger: 'analysis_cta', dreamId: '42', dreamOwnerId: 'user-1' };
    render(<PaywallScreen />);
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.PaywallClose)); });
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockPurchase).not.toHaveBeenCalled();
  });

  it.each(['purchase', 'restore'])('waits for server confirmation before resuming %s and retries without buying again', async (action: string) => {
    mockParams = { trigger: 'analysis_cta', afterSave: '1', dreamId: '42', dreamOwnerId: 'user-1' };
    mockPurchase.mockResolvedValue({ tier: 'plus', isActive: true, serverConfirmed: false, storeActive: true });
    mockRestore.mockResolvedValue({ tier: 'plus', isActive: true, serverConfirmed: false, storeActive: true });
    mockRefreshSubscription.mockRejectedValueOnce(new Error('offline'));
    const view = render(<PaywallScreen />);
    await act(async () => { fireEvent.click(screen.getByTestId(action === 'purchase' ? TID.Button.PaywallPurchase : TID.Button.PaywallRestore)); });
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockDismissTo).not.toHaveBeenCalled();
    mockUseSubscription.mockReturnValue({ ...mockUseSubscription(), activationPending: true });
    view.rerender(<PaywallScreen />);
    expect(screen.getByText('subscription.paywall.activation_pending')).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.PaywallPurchase)); });
    expect(mockRefreshSubscription).toHaveBeenCalledTimes(2);
    expect(mockReplace).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/journal/[id]' }));
    expect(mockPurchase).toHaveBeenCalledTimes(action === 'purchase' ? 1 : 0);
    expect(mockRestore).toHaveBeenCalledTimes(action === 'restore' ? 1 : 0);
  });

  it('drops the restore message from A after a return to A in a new session', async () => {
    let finish!: (result: unknown) => void;
    mockRestore.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const view = render(<PaywallScreen />);
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.PaywallRestore)); });
    mockUser = { id: 'user-2' };
    mockGeneration++;
    view.rerender(<PaywallScreen />);
    mockUser = { id: 'user-1' };
    mockGeneration++;
    view.rerender(<PaywallScreen />);
    await act(async () => { finish({ tier: 'plus', isActive: true, serverConfirmed: true }); });
    expect(screen.queryByTestId(TID.Toast.PaywallSuccess)).toBeNull();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockRefreshSubscription).not.toHaveBeenCalled();
  });

  it.each(['purchase', 'restore'])('blocks close and every back path while %s is in progress', async (action: string) => {
    mockParams = { trigger: 'analysis_cta', afterSave: '1', dreamId: '42', dreamOwnerId: 'user-1' };
    let finish!: (value: any) => void;
    (action === 'purchase' ? mockPurchase : mockRestore).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    render(<PaywallScreen />);
    await act(async () => { fireEvent.click(screen.getByTestId(action === 'purchase' ? TID.Button.PaywallPurchase : TID.Button.PaywallRestore)); });
    expect((screen.getByTestId(TID.Button.PaywallClose) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => {
      fireEvent.click(screen.getByTestId(TID.Button.PaywallClose));
      expect(mockHardwareBack?.()).toBe(true);
      const [blocked, callback] = mockPreventRemove.mock.calls.at(-1)!;
      expect(blocked).toBe(true);
      callback();
    });
    expect(mockBack).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
    await act(async () => { finish({ tier: 'plus', isActive: true, serverConfirmed: true, storeActive: true }); });
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledWith(expect.objectContaining({ params: expect.objectContaining({ analyzeAfterPurchase: '1' }) }));
  });

  it.each(['purchase', 'restore'])('dismisses back to the existing detail after %s without replacing it with a duplicate', async (action: string) => {
    mockParams = { trigger: 'analysis_cta', dreamId: '42', dreamOwnerId: 'user-1' };
    mockPurchase.mockResolvedValue({ tier: 'plus', isActive: true, serverConfirmed: true });
    mockRestore.mockResolvedValue({ tier: 'plus', isActive: true, serverConfirmed: true });
    render(<PaywallScreen />);
    await act(async () => { fireEvent.click(screen.getByTestId(action === 'purchase' ? TID.Button.PaywallPurchase : TID.Button.PaywallRestore)); });
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockDismissTo).toHaveBeenCalledWith({ pathname: '/journal/[id]', params: { id: '42', analyzeAfterPurchase: '1', analysisOwnerId: 'user-1' } });
  });

  it('tracks the purchase funnel around a successful purchase', async () => {
    mockPurchase.mockResolvedValue({ tier: 'plus', isActive: true, serverConfirmed: true, storeActive: true });
    render(<PaywallScreen />);

    fireEvent.click(screen.getByTestId(TID.Button.PaywallPurchase));

    await waitFor(() => {
      expect(mockTrackProductEvent).toHaveBeenCalledWith('purchase_completed', {
        trigger: 'settings',
        plan: 'annual',
        tier: 'plus',
      });
    });
    expect(mockTrackProductEvent).toHaveBeenCalledWith('purchase_started', {
      trigger: 'settings',
      plan: 'annual',
      tier: 'free',
    });
    const purchaseFailed = mockTrackProductEvent.mock.calls.filter(([name]: unknown[]) => name === 'purchase_failed');
    expect(purchaseFailed).toHaveLength(0);

    fireEvent.click(screen.getByTestId(TID.Button.PaywallClose));
    const dismissed = mockTrackProductEvent.mock.calls.filter(([name]: unknown[]) => name === 'paywall_dismissed');
    expect(dismissed).toHaveLength(0);
  });

  it('tracks a cancelled purchase as purchase_failed with reason cancelled', async () => {
    const cancelled = Object.assign(new Error('Purchase was cancelled.'), { userCancelled: true });
    mockPurchase.mockRejectedValue(cancelled);
    render(<PaywallScreen />);

    fireEvent.click(screen.getByTestId(TID.Button.PaywallSelectMonthly));
    fireEvent.click(screen.getByTestId(TID.Button.PaywallPurchase));

    await waitFor(() => {
      expect(mockTrackProductEvent).toHaveBeenCalledWith('purchase_failed', {
        trigger: 'settings',
        plan: 'monthly',
        reason: 'cancelled',
      });
    });
    expect(mockTrackProductEvent).toHaveBeenCalledWith('paywall_plan_selected', {
      trigger: 'settings',
      plan: 'monthly',
      tier: 'free',
    });
  });

  it('tracks a dismissal only when the paywall is closed without a purchase', () => {
    render(<PaywallScreen />);

    fireEvent.click(screen.getByTestId(TID.Button.PaywallClose));

    expect(mockTrackProductEvent).toHaveBeenCalledWith('paywall_dismissed', {
      trigger: 'settings',
      tier: 'free',
      plan_selected: false,
    });
  });

  it('tracks restore outcomes', async () => {
    mockRestore.mockResolvedValue({ tier: 'free', isActive: false, serverConfirmed: true, storeActive: false });
    render(<PaywallScreen />);

    fireEvent.click(screen.getByTestId(TID.Button.PaywallRestore));

    await waitFor(() => {
      expect(mockTrackProductEvent).toHaveBeenCalledWith('restore_completed', {
        trigger: 'settings',
        outcome: 'nothing_to_restore',
      });
    });
  });

  it('does not tell a subscriber who turned renewal off that Plus renews automatically', () => {
    const subscriber = (willRenew: boolean) => ({
      ...mockUseSubscription(),
      status: { tier: 'plus', isActive: true, expiryDate: '2026-12-01T00:00:00.000Z', willRenew },
      isActive: true,
    });
    mockUseSubscription.mockReturnValue(subscriber(false));
    render(<PaywallScreen />);
    expect(screen.queryByTestId(TID.Text.PaywallStoreNotice)).toBeNull();
    cleanup();

    mockUseSubscription.mockReturnValue(subscriber(true));
    render(<PaywallScreen />);
    expect(screen.getByTestId(TID.Text.PaywallStoreNotice)).toBeTruthy();
  });

  it('leads the annual card with the billed price on iOS and with the monthly equivalent elsewhere', () => {
    const platform = (require('react-native') as { Platform: { OS: string } }).Platform;
    const annualCard = () => ({
      price: screen.getByTestId(`${TID.Button.PaywallSelectAnnual}.price`).textContent,
      detail: screen.getByTestId(`${TID.Button.PaywallSelectAnnual}.detail`).textContent,
    });
    try {
      platform.OS = 'ios';
      render(<PaywallScreen />);
      expect(annualCard()).toEqual({
        price: '39,99 € subscription.paywall.option.interval.annual',
        detail: 'subscription.paywall.option.billing.annual_equivalent',
      });

      for (const os of ['android', 'web']) {
        cleanup();
        platform.OS = os;
        render(<PaywallScreen />);
        expect(annualCard()).toEqual({
          price: '3.3325 subscription.paywall.option.interval.monthly',
          detail: 'subscription.paywall.option.billing.annual',
        });
        expect(screen.getByTestId(`${TID.Button.PaywallSelectMonthly}.price`).textContent).toBe(
          '4,99 € subscription.paywall.option.interval.monthly'
        );
      }
    } finally {
      platform.OS = 'web';
    }
  });

  it('sends a guest to the account section and remembers to come back to the paywall', () => {
    mockUseSubscription.mockReturnValue({
      clearError: jest.fn(),
      status: { tier: 'free', isActive: false, expiryDate: null },
      isActive: false,
      loading: false,
      processing: false,
      error: null,
      packages,
      purchase: mockPurchase,
      restore: mockRestore,
      refreshSubscription: mockRefreshSubscription,
      requiresAuth: true,
    });
    render(<PaywallScreen />);

    fireEvent.click(screen.getByTestId(TID.Button.PaywallPurchase));

    expect(mockRequestReturnToPaywallIntent).toHaveBeenCalledWith('settings', { persist: true });
    expect(mockReplace).toHaveBeenCalledWith('/settings?section=account');
    expect(mockPurchase).not.toHaveBeenCalled();
  });

  it('does not open on an error left in the shared provider by a refresh made elsewhere', () => {
    const subscription = mockUseSubscription();
    const clearStaleError = jest.fn();
    // The provider keeps its error until it is cleared, as the shared subscription state does.
    mockUseSubscription.mockImplementation(() => {
      const [error, setError] = React.useState<Error | null>(new Error('subscription.error.refresh_unavailable'));
      const clearError = React.useCallback(() => {
        clearStaleError();
        setError(null);
      }, []);
      return { ...subscription, error, clearError };
    });
    render(<PaywallScreen />);

    expect(clearStaleError).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId(TID.BottomSheet.PaywallError)).toBeNull();
  });

  // The keyless web build falls back to the simulated store, which completes a purchase without payment.
  it('offers nothing to buy or restore where no store is reachable, and says so', () => {
    mockUseSubscription.mockReturnValue({ ...mockUseSubscription(), packages: [], storeUnavailable: true });
    render(<PaywallScreen />);

    expect(screen.getByText('subscription.error.item_unavailable')).toBeTruthy();
    expect(screen.queryByText('subscription.paywall.empty')).toBeNull();
    expect(screen.queryByTestId(TID.Button.PaywallPurchase)).toBeNull();
    expect(screen.queryByTestId(TID.Button.PaywallRestore)).toBeNull();
  });

  // App Review (3.1.1): a reviewer testing as a guest must find Restore on the paywall.
  it('shows Restore to a guest, who signs in first and is brought back to restore', () => {
    mockUseSubscription.mockReturnValue({ ...mockUseSubscription(), requiresAuth: true });
    render(<PaywallScreen />);

    fireEvent.click(screen.getByTestId(TID.Button.PaywallRestore));

    expect(mockRequestReturnToPaywallIntent).toHaveBeenCalledWith('settings', { persist: true, restore: true });
    expect(mockReplace).toHaveBeenCalledWith('/settings?section=account');
    expect(mockRestore).not.toHaveBeenCalled();
  });

  it('restores once when the guest who asked for it comes back signed in', async () => {
    mockPeekReturnToPaywallRestore.mockReturnValue(true);
    const subscription = mockUseSubscription();
    mockUseSubscription.mockReturnValue({ ...subscription, loading: true });
    const view = render(<PaywallScreen />);
    // Not before the account's subscription has loaded.
    expect(mockRestore).not.toHaveBeenCalled();

    mockUseSubscription.mockReturnValue(subscription);
    view.rerender(<PaywallScreen />);
    await waitFor(() => expect(mockTrackProductEvent).toHaveBeenCalledWith('restore_completed', {
      trigger: 'settings',
      outcome: 'nothing_to_restore',
    }));
    view.rerender(<PaywallScreen />);
    expect(mockRestore).toHaveBeenCalledTimes(1);
    expect(mockClearReturnToPaywallRestore).toHaveBeenCalledTimes(1);
    expect((await screen.findByTestId(TID.Toast.PaywallInfo)).textContent).toBe('subscription.paywall.toast.nothing_to_restore');
  });

  it('never restores on its own for a guest or without the request', () => {
    render(<PaywallScreen />);
    cleanup();
    mockPeekReturnToPaywallRestore.mockReturnValue(true);
    mockUser = null as unknown as typeof mockUser;
    mockUseSubscription.mockReturnValue({ ...mockUseSubscription(), requiresAuth: true });
    render(<PaywallScreen />);

    expect(mockRestore).not.toHaveBeenCalled();
  });

  // App Review 5.1.1(v), 2026-11-25: buying must not ask a guest to register first.
  describe('for a guest who can buy without registering', () => {
    beforeEach(() => {
      mockUser = null as unknown as typeof mockUser;
      mockGuestPurchaseOutcome = null;
      mockGuestPurchaseReported = false;
    });
    afterEach(() => {
      mockUser = { id: 'user-1' };
      mockGuestPurchaseOutcome = null;
    });

    it('sends the purchase straight to the store and says an account is optional', async () => {
      render(<PaywallScreen />);

      expect(screen.getByTestId(TID.Text.PaywallGuestNotice).textContent).toBe('subscription.paywall.notice.guest');
      expect(screen.queryByTestId(TID.Text.PaywallAuthReason)).toBeNull();
      expect(screen.queryByText('subscription.paywall.button.primary.auth')).toBeNull();

      fireEvent.click(screen.getByTestId(TID.Button.PaywallPurchase));

      await waitFor(() => expect(mockPurchase).toHaveBeenCalledWith('annual'));
      // No sign-in screen on the way; the offer only asks to stay in front when the account appears.
      expect(mockReplace).not.toHaveBeenCalled();
      expect(mockRequestReturnToPaywallIntent).toHaveBeenCalledWith('settings');
    });

    it('restores without signing in', async () => {
      render(<PaywallScreen />);

      fireEvent.click(screen.getByTestId(TID.Button.PaywallRestore));

      await waitFor(() => expect(mockRestore).toHaveBeenCalledTimes(1));
      expect(mockReplace).not.toHaveBeenCalled();
      // Nothing to restore, so no account: the request to come back here is dropped.
      await waitFor(() => expect(mockClearReturnToPaywallIntent).toHaveBeenCalled());
    });

    it('keeps the way in for someone who already has an account', () => {
      render(<PaywallScreen />);

      fireEvent.click(screen.getByTestId(TID.Button.PaywallSignIn));

      expect(mockRequestReturnToPaywallIntent).toHaveBeenCalledWith('settings', { persist: true });
      expect(mockReplace).toHaveBeenCalledWith('/settings?section=account');
      expect(mockPurchase).not.toHaveBeenCalled();
    });

    it('announces the purchase on the screen rebuilt for the silent account', async () => {
      mockUser = { id: 'silent-1', is_anonymous: true };
      mockGuestPurchaseOutcome = 'purchase';
      mockUseSubscription.mockReturnValue({
        ...mockUseSubscription(),
        status: { tier: 'plus', isActive: true, expiryDate: null, productId: 'mock_annual' },
        isActive: true,
      });
      render(<PaywallScreen />);

      expect((await screen.findByTestId(TID.Toast.PaywallSuccess)).textContent).toBe('subscription.paywall.toast.success_device');
      expect(mockTrackProductEvent).toHaveBeenCalledWith('purchase_completed', { trigger: 'settings', plan: 'annual', tier: 'plus' });
      expect(screen.queryByTestId(TID.Text.PaywallGuestNotice)).toBeNull();

      // Navigation can bring a second offer in front: it announces too, and reports nothing twice.
      cleanup();
      mockTrackProductEvent.mockClear();
      render(<PaywallScreen />);
      expect((await screen.findByTestId(TID.Toast.PaywallSuccess)).textContent).toBe('subscription.paywall.toast.success_device');
      expect(mockTrackProductEvent).not.toHaveBeenCalledWith('purchase_completed', expect.anything());
    });
  });

  it('clears the return-to-paywall intent when the paywall is closed on purpose', () => {
    render(<PaywallScreen />);
    expect(mockClearReturnToPaywallIntent).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId(TID.Button.PaywallClose));
    expect(mockClearReturnToPaywallIntent).toHaveBeenCalledTimes(1);
  });

  it('shows the free-trial CTA and footnote when the selected plan has a trial', async () => {
    mockUseSubscription.mockReturnValue({
      clearError: jest.fn(),
      status: { tier: 'free', isActive: false, expiryDate: null },
      isActive: false,
      loading: false,
      processing: false,
      error: null,
      packages: [packages[0], { ...packages[1], freeTrialDays: 7 }],
      purchase: mockPurchase,
      restore: mockRestore,
      refreshSubscription: mockRefreshSubscription,
      requiresAuth: false,
    });
    render(<PaywallScreen />);

    expect(screen.getByTestId(TID.Text.PaywallTrialFootnote).textContent).toBe(
      'subscription.paywall.trial_footnote'
    );
    expect(screen.getByTestId(TID.Button.PaywallPurchase).textContent).toBe(
      'subscription.paywall.button.primary.trial'
    );
  });

  it('replaces an untranslated store error with the localized generic message', () => {
    mockUseSubscription.mockReturnValue({
      clearError: jest.fn(),
      status: { tier: 'free', isActive: false, expiryDate: null },
      isActive: false,
      loading: false,
      processing: false,
      error: new Error('The device or user is not allowed to make the purchase.'),
      packages,
      purchase: mockPurchase,
      restore: mockRestore,
      refreshSubscription: mockRefreshSubscription,
      requiresAuth: false,
    });

    render(<PaywallScreen />);

    expect(screen.getByTestId(TID.BottomSheet.PaywallError).textContent).toBe(
      'subscription.paywall.error.message'
    );
  });

  // A provider error can clear after a retry without a user dismissing the sheet.
  // Mock browser journeys do not inject this exact billing-provider transition.
  it('closes the error sheet when the subscription provider clears its error', () => {
    const subscription = mockUseSubscription();
    mockUseSubscription.mockReturnValue({ ...subscription, error: new Error('store unavailable') });
    const view = render(<PaywallScreen />);
    expect(screen.getByTestId(TID.BottomSheet.PaywallError)).toBeDefined();
    mockUseSubscription.mockReturnValue({ ...subscription, error: null });
    view.rerender(<PaywallScreen />);
    expect(screen.queryByTestId(TID.BottomSheet.PaywallError)).toBeNull();
  });

  it('exposes Terms of Use and Privacy Policy links that open getLegalLink destinations', () => {
    render(<PaywallScreen />);

    fireEvent.click(screen.getByTestId(TID.Button.PaywallTermsOfUse));
    expect(mockOpenURL).toHaveBeenCalledWith(getLegalLink('termsOfUse', 'fr'));

    fireEvent.click(screen.getByTestId(TID.Button.PaywallPrivacyPolicy));
    expect(mockOpenURL).toHaveBeenCalledWith(getLegalLink('privacyPolicy', 'fr'));
  });
  it.each([
    ['expired', false, '2020-01-01T12:00:00Z', true],
    ['new free account', false, null, false],
    ['active non-renewing plan', true, '2099-01-01T12:00:00Z', false],
  ] as const)('shows the expiration explanation only for %s', (_label: string, active: boolean, expiryDate: string | null, visible: boolean) => {
    mockUseSubscription.mockReturnValue({
      clearError: jest.fn(),
      status: { tier: active ? 'plus' : 'free', isActive: active, expiryDate, willRenew: false },
      isActive: active, loading: false, processing: false, error: null,
      packages, purchase: mockPurchase, restore: mockRestore, requiresAuth: false,
    });
    render(<PaywallScreen />);
    expect(Boolean(screen.queryByTestId('subscription-expired-notice'))).toBe(visible);
  });

});
