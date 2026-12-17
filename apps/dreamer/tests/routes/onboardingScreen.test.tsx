/* @jest-environment jsdom */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import type { OnboardingContextValue } from '@/apps/dreamer/features/onboarding/OnboardingContext';
import type { OnboardingEvent, OnboardingState } from '@/apps/dreamer/features/onboarding/state';
import { TID } from '@/shared/platform/testIDs';

const mockContinueForSession = jest.fn();
const mockAnnounceForAccessibility = jest.fn();
const mockGetProductAnalyticsPreference = jest.fn();
const mockReload = jest.fn();
const mockReplace = jest.fn();
const mockSetAccessibilityFocus = jest.fn();
const mockSetProductAnalyticsEnabled = jest.fn();
const mockTrackProductEvent = jest.fn().mockResolvedValue(undefined);
const mockTransition = jest.fn();
const mockUseOnboarding = jest.fn();
let mockAuthReturn: { destination: string; createdAt: number } | null = null;
let mockWindowWidth = 390;
const previousExpoOS = process.env.EXPO_OS;
process.env.EXPO_OS = 'android';
// The feature sheets are on by default; these cases cover the path without the
// lazily loaded stories, which the web E2E passes qualify with the sheets on.
const previousFeatureSheets = process.env.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED;
process.env.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED = 'false';

// `sync` mirrors a settled app: interaction tasks drain as they are scheduled.
// `manual` reproduces a task that is scheduled before the screen starts leaving
// and only drains afterwards, which is the ordering the leaving guard covers.
let interactionDrainMode: 'sync' | 'manual' = 'sync';
const pendingInteractions: (() => void)[] = [];
const drainPendingInteractions = () => {
  const queued = pendingInteractions.splice(0, pendingInteractions.length);
  queued.forEach((callback) => callback());
};

const buildState = (overrides: Partial<OnboardingState> = {}): OnboardingState => ({
  schemaVersion: 1,
  experienceVersion: 2,
  status: 'in_progress',
  step: 'intro',
  selectedPath: null,
  completionReason: null,
  pendingRecordingIntent: null,
  startedAt: 1,
  completedAt: null,
  updatedAt: 1,
  ...overrides,
});

const buildCompletedState = (
  path: 'analyze' | 'memory' | 'dictionary'
): OnboardingState => ({
  ...buildState({
    status: 'completed',
    step: null,
    selectedPath: path,
    completionReason: path,
    completedAt: 2,
  }),
  pendingRecordingIntent:
    path === 'dictionary'
      ? null
      : {
          entryId: `entry-${path}`,
          intent: path === 'memory' ? 'remembered' : 'fresh',
          source: 'onboarding',
          postSave: path === 'memory' ? 'journal_first' : 'confirm_analysis',
          phase: 'capture',
          createdAt: 1,
          expiresAt: 10_000,
        },
});

const renderOnboarding = (
  stateOverrides: Partial<OnboardingState> = {},
  contextOverrides: Partial<OnboardingContextValue> = {}
) => {
  mockUseOnboarding.mockReturnValue({
    state: buildState(stateOverrides),
    loading: false,
    error: null,
    scope: 'guest',
    transition: mockTransition,
    continueForSession: mockContinueForSession,
    reload: mockReload,
    ...contextOverrides,
  });

  return render(<OnboardingScreen />);
};

jest.doMock('expo-router', () => ({
  router: { replace: mockReplace },
  useFocusEffect: () => undefined,
  useLocalSearchParams: () => ({}),
}));
jest.doMock('@/shared/auth/returnIntent', () => ({ getAuthReturnSnapshot: () => ({ intent: mockAuthReturn, ready: true }) }));

jest.doMock('expo-asset', () => ({
  Asset: {
    fromModule: () => ({ uri: 'asset://onboarding-background' }),
    loadAsync: jest.fn(async () => []),
  },
}));

jest.doMock('react-native', () => {
  const React = require('react');
  const toDomProps = (props: Record<string, any>) => {
    const {
      testID,
      onPress,
      onLayout,
      accessibilityRole,
      accessibilityLabel,
      accessibilityHint,
      accessibilityState,
      accessibilityLiveRegion,
      accessibilityElementsHidden,
      accessible,
      importantForAccessibility,
      pointerEvents,
      contentContainerStyle,
      contentInsetAdjustmentBehavior,
      fadeDuration,
      resizeMode,
      source,
      style,
      ...rest
    } = props;
    return {
      ...rest,
      ...(testID ? { 'data-testid': testID } : {}),
      ...(onPress ? { onClick: onPress } : {}),
      ...(onLayout ? { onMouseDown: onLayout } : {}),
      ...(accessibilityRole ? { role: accessibilityRole } : {}),
      ...(accessibilityLabel ? { 'aria-label': accessibilityLabel } : {}),
      ...(accessibilityHint ? { 'aria-description': accessibilityHint } : {}),
      ...(accessibilityState?.checked !== undefined
        ? { 'aria-checked': accessibilityState.checked }
        : {}),
      ...(accessibilityLiveRegion ? { 'aria-live': accessibilityLiveRegion } : {}),
      ...(accessibilityElementsHidden !== undefined
        ? { 'aria-hidden': accessibilityElementsHidden }
        : {}),
    };
  };
  const createElement = (tag: string) => {
    const MockNativeElement = React.forwardRef(
      (
        {
          children,
          ...props
        }: {
          children?: React.ReactNode;
          [key: string]: any;
        },
        ref: React.ForwardedRef<HTMLElement>
      ) => React.createElement(tag, { ...toDomProps(props), ref }, children)
    );
    MockNativeElement.displayName = `MockNative${tag}`;
    return MockNativeElement;
  };

  return {
    __esModule: true,
    AccessibilityInfo: {
      announceForAccessibility: mockAnnounceForAccessibility,
      setAccessibilityFocus: mockSetAccessibilityFocus,
    },
    ActivityIndicator: () => <span data-testid="activity-indicator" />,
    Image: createElement('img'),
    InteractionManager: {
      runAfterInteractions: (callback: () => void) => {
        if (interactionDrainMode === 'sync') {
          callback();
        } else {
          pendingInteractions.push(callback);
        }
        // `cancel` intentionally does not unqueue: the guarded race is a task
        // that already escaped cancellation.
        return { cancel: jest.fn() };
      },
    },
    Platform: {
      OS: 'android',
      select: (values: Record<string, any>) => values?.android ?? values?.default,
    },
    Pressable: createElement('button'),
    ScrollView: createElement('div'),
    StatusBar: { pushStackEntry: jest.fn(), popStackEntry: jest.fn() },
    StyleSheet: {
      create: <T extends Record<string, any>>(styles: T) => styles,
      hairlineWidth: 1,
    },
    Switch: ({
      accessibilityLabel,
      disabled,
      onValueChange,
      value,
    }: {
      accessibilityLabel?: string;
      disabled?: boolean;
      onValueChange?: (value: boolean) => void;
      value: boolean;
    }) => (
      <input
        aria-label={accessibilityLabel}
        checked={value}
        disabled={disabled}
        onChange={(event) => onValueChange?.(event.currentTarget.checked)}
        type="checkbox"
      />
    ),
    Text: createElement('span'),
    View: createElement('div'),
    findNodeHandle: () => 1,
    useWindowDimensions: () => ({ width: mockWindowWidth, height: 844, scale: 1, fontScale: 1 }),
  };
});

jest.doMock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.doMock('@/shared/ui/icon-symbol', () => ({
  IconSymbol: () => <span data-testid="icon-symbol" />,
}));

jest.doMock('@/shared/ui/StandardBottomSheet', () => ({
  StandardBottomSheet: ({
    children,
    testID,
    visible,
    actions,
  }: {
    children?: React.ReactNode;
    testID?: string;
    visible: boolean;
    actions?: { primaryLabel: string; onPrimary: () => void };
  }) => (visible ? <div data-testid={testID}>{children}
    {actions ? <button type="button" onClick={actions.onPrimary}>{actions.primaryLabel}</button> : null}
  </div> : null),
}));

jest.doMock('@/apps/dreamer/features/onboarding/OnboardingContext', () => ({
  useOnboarding: () => mockUseOnboarding(),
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

jest.doMock('@/shared/i18n/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

jest.doMock('expo-image', () => ({ Image: require('react-native').Image }));

jest.doMock('@/shared/analytics/analytics', () => ({
  trackProductEvent: mockTrackProductEvent,
}));

jest.doMock('@/shared/analytics/productAnalytics', () => ({
  getProductAnalyticsPreference: mockGetProductAnalyticsPreference,
  isProductAnalyticsAvailable: () => true,
  setProductAnalyticsEnabled: mockSetProductAnalyticsEnabled,
}));

const { default: OnboardingScreen } = require('@/app/onboarding');

describe('Onboarding screen', () => {
  afterEach(() => {
    mockAuthReturn = null;
    mockWindowWidth = 390;
  });
  afterAll(() => {
    if (previousExpoOS === undefined) {
      delete process.env.EXPO_OS;
    } else {
      process.env.EXPO_OS = previousExpoOS;
    }
    if (previousFeatureSheets === undefined) {
      delete process.env.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED;
    } else {
      process.env.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED = previousFeatureSheets;
    }
  });

  beforeEach(() => {
    interactionDrainMode = 'sync';
    pendingInteractions.length = 0;
    mockGetProductAnalyticsPreference.mockResolvedValue('disabled');
    mockReload.mockResolvedValue(buildState());
    mockSetProductAnalyticsEnabled.mockResolvedValue(undefined);
    mockTransition.mockImplementation(async (event: OnboardingEvent) => {
      if (event.type === 'SKIP') {
        return buildState({
          status: 'skipped',
          step: null,
          completionReason: 'skip',
          completedAt: 2,
        });
      }
      if (event.type === 'COMPLETE') {
        return buildCompletedState(event.path ?? 'analyze');
      }
      if (event.type === 'SELECT_PATH') {
        return buildState({ step: 'path', selectedPath: event.path });
      }
      return buildState({ step: event.type === 'GO_TO_STEP' ? event.step : 'intro' });
    });
  });

  afterEach(() => {
    cleanup();
    jest.clearAllMocks();
  });

  it('keeps the leaving CTA mounted after a successful skip', async () => {
    renderOnboarding({ step: 'path' });

    fireEvent.click(screen.getByTestId(TID.Button.OnboardingSkip));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/recording'));

    // Restoring the idle CTA here would re-mount its subtree in the same commit
    // as the native screen detach.
    expect(screen.getByTestId('activity-indicator')).toBeTruthy();
  });

  it('restores the idle CTA when the skip fails and the screen stays', async () => {
    mockTransition.mockRejectedValueOnce(new Error('storage unavailable'));
    renderOnboarding({ step: 'path' });

    fireEvent.click(screen.getByTestId(TID.Button.OnboardingSkip));

    await screen.findByTestId(TID.Component.OnboardingError);
    expect(mockReplace).not.toHaveBeenCalled();
    expect(screen.queryByTestId('activity-indicator')).toBeNull();
  });

  it('keeps privacy but hides sign-in for an account still going through the introduction', () => {
    renderOnboarding({}, { scope: 'user:existing' });
    expect(screen.getByTestId(TID.Button.OnboardingPrivacy)).toBeTruthy();
    expect(screen.queryByTestId('btn.onboarding.signIn')).toBeNull();
  });

  it('opens fresh capture in one tap without going through the guided stories', async () => {
    renderOnboarding();
    fireEvent.click(screen.getByTestId('btn.onboarding.intro.write'));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/recording',
      params: { entryId: 'entry-analyze', intent: 'fresh', source: 'onboarding', postSave: 'analyze' },
    }));
    expect(mockTransition).toHaveBeenCalledWith({ type: 'COMPLETE', path: 'analyze' });
  });

  it('skips the introduction straight to the journal', async () => {
    renderOnboarding();

    fireEvent.click(screen.getByTestId(TID.Button.OnboardingSkip));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/(tabs)/journal'));
    expect(mockTransition).toHaveBeenCalledWith({ type: 'SKIP' });
  });

  it('preloads the path layer once the screen is idle, not before', async () => {
    interactionDrainMode = 'manual';
    renderOnboarding();

    expect(screen.queryByTestId(TID.Component.OnboardingPath)).toBeNull();

    act(() => drainPendingInteractions());

    expect(await screen.findByTestId(TID.Component.OnboardingPath)).toBeTruthy();
  });

  it('ignores a rapid duplicate completion press', async () => {
    let resolveCompletion!: (state: OnboardingState) => void;
    mockTransition.mockImplementationOnce(
      () => new Promise<OnboardingState>((resolve) => {
        resolveCompletion = resolve;
      })
    );
    renderOnboarding({ step: 'path', selectedPath: 'dictionary' });
    const primary = screen.getByTestId(TID.Button.OnboardingPrimary);

    fireEvent.click(primary);
    fireEvent.click(primary);

    expect(mockTransition).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
    resolveCompletion(buildCompletedState('dictionary'));
    await waitFor(() => expect(mockReplace).toHaveBeenCalled());
  });

  it('does not overwrite a centrally resumed dream when completion persistence resolves late', async () => {
    let resolveCompletion!: (state: OnboardingState) => void;
    mockTransition.mockImplementationOnce(() => new Promise<OnboardingState>((resolve) => { resolveCompletion = resolve; }));
    mockAuthReturn = { destination: '/journal/42', createdAt: Date.now() };
    renderOnboarding({ step: 'path', selectedPath: 'dictionary' });
    fireEvent.click(screen.getByTestId(TID.Button.OnboardingPrimary));
    expect(mockReplace).not.toHaveBeenCalled();
    // The root may acknowledge the return before the screen's await resumes.
    mockAuthReturn = null;
    await act(async () => { resolveCompletion(buildCompletedState('dictionary')); });
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('keeps a failed onboarding completion in place with the auth return intact', async () => {
    mockAuthReturn = { destination: '/journal/42', createdAt: Date.now() };
    mockTransition.mockRejectedValueOnce(new Error('write failed'));
    renderOnboarding({ step: 'path', selectedPath: 'dictionary' });
    fireEvent.click(screen.getByTestId(TID.Button.OnboardingPrimary));
    await waitFor(() => expect(screen.getByTestId(TID.Button.OnboardingRetry)).toBeTruthy());
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockAuthReturn?.destination).toBe('/journal/42');
  });

  it('ignores a rapid duplicate step transition', async () => {
    let resolveTransition!: (state: OnboardingState) => void;
    mockTransition.mockImplementationOnce(
      () => new Promise<OnboardingState>((resolve) => {
        resolveTransition = resolve;
      })
    );
    renderOnboarding();
    const next = screen.getByTestId(TID.Button.OnboardingIntroNext);

    fireEvent.click(next);
    fireEvent.click(next);

    expect(mockTransition).toHaveBeenCalledTimes(1);
    resolveTransition(buildState({ step: 'path', selectedPath: 'analyze' }));
    await waitFor(() => expect(mockTransition).toHaveBeenCalledTimes(1));
  });

  it('moves accessibility focus only after the title layout is stable', () => {
    renderOnboarding();
    const title = screen.getByText(/onboarding\.intro\.title_lead/);

    expect(mockSetAccessibilityFocus).not.toHaveBeenCalled();
    fireEvent.mouseDown(title);
    fireEvent.mouseDown(title);

    expect(mockSetAccessibilityFocus).toHaveBeenCalledTimes(1);
    expect(mockSetAccessibilityFocus).toHaveBeenCalledWith(1);
    expect(mockAnnounceForAccessibility).toHaveBeenCalledWith(
      'onboarding.progress'
    );
  });

  it('focuses the preloaded path on the next Android frame', async () => {
    const view = renderOnboarding();
    await screen.findByTestId(TID.Component.OnboardingPath);

    fireEvent.mouseDown(screen.getByText(/onboarding\.intro\.title_lead/));

    mockUseOnboarding.mockReturnValue({
      state: buildState({ step: 'path', selectedPath: 'analyze' }),
      loading: false,
      error: null,
      scope: 'guest',
      transition: mockTransition,
      continueForSession: mockContinueForSession,
      reload: mockReload,
    });
    view.rerender(<OnboardingScreen />);

    await waitFor(() => expect(mockSetAccessibilityFocus).toHaveBeenCalledTimes(2));
    expect(mockAnnounceForAccessibility).toHaveBeenCalledTimes(2);
  });

  it('preloads the path content outside the intro accessibility tree', async () => {
    renderOnboarding();

    const intro = screen.getByTestId(TID.Component.OnboardingIntro);
    const path = await screen.findByTestId(TID.Component.OnboardingPath);

    expect(intro.getAttribute('aria-hidden')).toBe('false');
    expect(path.getAttribute('aria-hidden')).toBe('true');
  });

  it('keeps the intro outside the accessibility tree on the path step', () => {
    renderOnboarding({ step: 'path' });

    expect(
      screen.getByTestId(TID.Component.OnboardingIntro).getAttribute('aria-hidden')
    ).toBe('true');
    expect(
      screen.getByTestId(TID.Component.OnboardingPath).getAttribute('aria-hidden')
    ).toBe('false');
  });

  it('keeps only the short skip action beside the wordmark on a phone', () => {
    renderOnboarding();

    expect(screen.queryByText('01 / 02')).toBeNull();
    expect(screen.getByTestId(TID.Button.OnboardingSkip).textContent).toBe('onboarding.skip');
    expect(screen.queryByTestId(/^btn\.onboarding\.feature\./)).toBeNull();
    expect(screen.getByTestId('btn.onboarding.intro.write')).toBeTruthy();
    expect(screen.getByTestId(TID.Button.OnboardingIntroNext)).toBeTruthy();
  });

  it('keeps the supporting sentence and both links in Split View on the open iPhone Duo', () => {
    mockWindowWidth = 330;
    renderOnboarding();

    expect(screen.getByText('onboarding.intro.subtitle')).toBeTruthy();
    expect(screen.getByTestId('btn.onboarding.signIn')).toBeTruthy();
    expect(screen.getByTestId(TID.Button.OnboardingPrivacy)).toBeTruthy();
  });

  it('lets the user continue this session when persisting a skip fails', async () => {
    mockTransition.mockRejectedValueOnce(new Error('storage unavailable'));
    renderOnboarding({ step: 'path' });

    fireEvent.click(screen.getByTestId(TID.Button.OnboardingSkip));

    const continueButton = await screen.findByTestId(TID.Button.OnboardingContinueSession);
    fireEvent.click(continueButton);

    expect(mockContinueForSession).toHaveBeenCalledWith('skip');
    expect(mockReplace).toHaveBeenCalledWith('/recording');
  });

  it('loads and enables the optional analytics preference from the privacy sheet', async () => {
    renderOnboarding();

    fireEvent.click(screen.getByTestId(TID.Button.OnboardingPrivacy));

    const analyticsSwitch = await screen.findByRole('checkbox', {
      name: 'onboarding.privacy.toggle_label',
    });
    fireEvent.click(analyticsSwitch);
    // The box is saved when the reader closes the sheet with "Done".
    expect(mockSetProductAnalyticsEnabled).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'common.done' }));

    await waitFor(() => {
      expect(mockGetProductAnalyticsPreference).toHaveBeenCalledTimes(1);
      expect(mockSetProductAnalyticsEnabled).toHaveBeenCalledWith(true);
    });
  });
});
