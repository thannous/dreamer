/* @jest-environment jsdom */

import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { TID } from '@/shared/platform/testIDs';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';

const mockPush = jest.fn();
const mockTrackProductEvent = jest.fn(
  async (_event: string, _properties?: Record<string, unknown>) => undefined,
);
type TrackedCall = [string, Record<string, unknown>?];
const todayViewedCount = () =>
  (mockTrackProductEvent.mock.calls as TrackedCall[]).filter(([event]) => event === 'home_today_viewed').length;
const mockGetSavedTranscript = jest.fn(async () => '');
const mockGetRitualStepProgress = jest.fn(async () => null);
const mockGetRitualPreference = jest.fn(async () => null);
const mockSaveRitualStepProgress = jest.fn(async () => undefined);
const mockUseDreamsData = jest.fn();

let mockWidth = 390;
let mockHeight = 844;
let mockFontScale = 1;
let mockBottomInset = 0;
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: mockBottomInset, left: 0, right: 0 }),
}));
let mockInSideColumn = false;
jest.mock('@/apps/dreamer/core/navigation/SideColumnTabBarContext', () => ({ useTabBarInSideColumn: () => mockInSideColumn }));
let mockPlatformOS: 'web' | 'ios' | 'android' = 'web';
let mockSleepSoundsAvailable = false;
let mockForeground: (() => void) | undefined;

let mockHomeFocused = true;
jest.mock('expo-router', () => ({
  router: { push: mockPush },
  useIsFocused: () => mockHomeFocused,
  useFocusEffect: (callback: () => void | (() => void)) => {
    const React = require('react');
    React.useEffect(callback, [callback]);
  },
}));

jest.mock('react-native', () => {
  const React = require('react');
  return {
    Platform: {
      get OS() {
        return mockPlatformOS;
      },
      select: (options: Record<string, unknown>) => options[mockPlatformOS] ?? options.default ?? options.web,
    },
    StyleSheet: {
      create: (definitions: Record<string, unknown>) => definitions,
      flatten: (style: unknown) => style,
      hairlineWidth: 1,
    },
    useWindowDimensions: () => ({
      width: mockWidth,
      height: mockHeight,
      scale: 2,
      fontScale: mockFontScale,
    }),
    View: ({
      accessibilityLabel,
      accessibilityRole,
      children,
      className,
      testID,
    }: {
      accessibilityLabel?: string;
      accessibilityRole?: string;
      children?: React.ReactNode;
      className?: string;
      testID?: string;
    }) => (
      <div aria-label={accessibilityLabel} className={className} data-testid={testID} role={accessibilityRole}>
        {children}
      </div>
    ),
    Text: ({ children, testID }: { children?: React.ReactNode; testID?: string }) => (
      <span data-testid={testID}>{children}</span>
    ),
    ScrollView: ({
      children,
      contentContainerStyle,
      horizontal,
      style,
    }: {
      children?: React.ReactNode;
      contentContainerStyle?: { paddingBottom?: number };
      horizontal?: boolean;
      style?: { marginBottom?: number };
    }) => horizontal ? <div>{children}</div> : (
      <div data-testid="home-scroll" data-padding-bottom={contentContainerStyle?.paddingBottom} data-margin-bottom={style?.marginBottom}>
        {children}
      </div>
    ),
    Pressable: ({
      accessibilityLabel,
      children,
      onPress,
      testID,
    }: {
      accessibilityLabel?: string;
      children?: React.ReactNode;
      onPress?: () => void;
      testID?: string;
    }) => (
      <button aria-label={accessibilityLabel} data-testid={testID} onClick={onPress} type="button">
        {children}
      </button>
    ),
  };
});

jest.mock('@/shared/ui/motion', () => ({
  PressableScale: ({
    accessibilityLabel,
    children,
    onPress,
    testID,
  }: {
    accessibilityLabel?: string;
    children?: React.ReactNode;
    onPress?: () => void;
    testID?: string;
  }) => (
    <button aria-label={accessibilityLabel} data-testid={testID} onClick={onPress} type="button">
      {children}
    </button>
  ),
  Reveal: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));

jest.mock('@/apps/dreamer/core/ui/GlassCard', () => ({
  FlatGlassCard: ({
    accessibilityLabel,
    children,
    onPress,
    testID,
  }: {
    accessibilityLabel?: string;
    children?: React.ReactNode;
    onPress?: () => void;
    testID?: string;
  }) =>
    onPress ? (
      <button aria-label={accessibilityLabel} data-testid={testID} onClick={onPress} type="button">
        {children}
      </button>
    ) : (
      <div aria-label={accessibilityLabel} data-testid={testID}>
        {children}
      </div>
    ),
}));

jest.mock('@/shared/ui/AtmosphericBackground', () => ({
  AtmosphericBackground: () => null,
}));
jest.mock('@/apps/dreamer/features/journal/ui/JournalPaper', () => ({ JournalPaper: () => null }));
jest.mock('@/apps/dreamer/features/journal/ui/JournalPaintingEdge', () => ({ JournalPaintingEdge: () => null }));
jest.mock('@/apps/dreamer/features/home/TodayHero', () => ({
  TodayHero: ({ state, onPressCta, onOpenSettings }: {
    state: unknown;
    onPressCta: () => void;
    onOpenSettings: () => void;
  }) => {
    const { TodayCard } = require('@/apps/dreamer/features/home/TodayCard');
    const { TID } = require('@/shared/platform/testIDs');
    return <div>
      <button data-testid={TID.Button.HeaderHomeSettings} aria-label="nav.settings" onClick={onOpenSettings} />
      <TodayCard state={state} onPressCta={onPressCta} />
    </div>;
  },
}));
jest.mock('@/apps/dreamer/core/ui/PageHeader', () => ({
  PageHeader: ({ titleKey }: { titleKey: string }) => <header>{titleKey}</header>,
}));
jest.mock('@/apps/dreamer/core/ui/NoctaliaScreenHeader', () => ({
  NoctaliaScreenHeader: ({
    titleKey,
    actions = [],
  }: {
    titleKey: string;
    actions?: {
      accessibilityLabel: string;
      onPress: () => void;
      testID?: string;
    }[];
  }) => (
    <header>
      <span>{titleKey}</span>
      {actions.map((action) => (
        <button
          key={action.testID ?? action.accessibilityLabel}
          aria-label={action.accessibilityLabel}
          data-testid={action.testID}
          onClick={action.onPress}
          type="button"
        />
      ))}
    </header>
  ),
}));
jest.mock('@/apps/dreamer/features/home/HomeWeekNights', () => ({
  HomeWeekNights: () => null,
}));
jest.mock('@/apps/dreamer/features/home/HomeRecurringCard', () => ({
  HomeRecurringCard: () => null,
}));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ testID, pointerEvents, style }: {
    testID?: string; pointerEvents?: string; style?: React.CSSProperties;
  }) => <div data-testid={testID} data-pointer-events={pointerEvents} style={style} />,
}));
jest.mock('@/shared/ui/icon-symbol', () => ({
  IconSymbol: ({ name }: { name: string }) => <span data-icon={name} />,
}));
jest.mock('@/shared/ui/ScreenContainer', () => ({
  ScreenContainer: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));
jest.mock('@/apps/dreamer/core/ui/ScrollPerfContext', () => ({
  ScrollPerfProvider: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));
jest.mock('@/apps/dreamer/core/ui/useScrollIdle', () => ({
  useScrollIdle: () => ({
    isScrolling: false,
    onScrollBeginDrag: jest.fn(),
    onScrollEndDrag: jest.fn(),
    onMomentumScrollBegin: jest.fn(),
    onMomentumScrollEnd: jest.fn(),
  }),
}));
jest.mock('@/apps/dreamer/core/hooks/useClearWebFocus', () => ({ useClearWebFocus: () => undefined }));
jest.mock('@/apps/dreamer/core/hooks/useLocaleFormatting', () => ({ useLocaleFormatting: () => ({ locale: 'fr-FR' }) }));
jest.mock('@/shared/platform/useAppState', () => ({
  useAppState: (onForeground?: () => void) => {
    mockForeground = onForeground;
  },
}));
jest.mock('@/apps/dreamer/features/settings/useNotificationSettingsController', () => ({
  useNotificationSettingsController: () => ({
    unsupported: true,
    notificationsEnabled: false,
    nextReminderText: null,
  }),
}));
jest.mock('@/shared/i18n/useTranslation', () => ({
  useTranslation: () => ({
    currentLang: 'en',
    t: (key: string) => key,
  }),
}));
jest.mock('@/shared/design/ThemeContext', () => {
  const { LightTheme } = require('@/shared/design/journalTheme');
  return {
    useTheme: () => ({ colors: LightTheme, mode: 'light' }),
  };
});
jest.mock('@/apps/dreamer/features/journal/withBackgroundJournal', () => ({
  withBackgroundJournal: (Screen: unknown) => Screen,
}));

jest.mock('@/apps/dreamer/features/journal/DreamsContext', () => ({
  useDreamsData: () => mockUseDreamsData(),
}));
let mockUser: { id: string } | null = null;
let mockQuota: {
  tier: 'guest' | 'free' | 'plus';
  loading: boolean;
  error?: Error | null;
  usage?: { analysis: { used: number; limit: number | null; remaining: number | null } };
} = { tier: 'guest', loading: false };
jest.mock('@/shared/auth/AuthContext', () => ({
  useAuth: () => ({ user: mockUser }),
}));
jest.mock('@/apps/dreamer/features/quota/useQuota', () => ({
  useQuota: () => mockQuota,
}));
jest.mock('@/shared/analytics/analytics', () => ({
  trackProductEvent: (...args: unknown[]) => mockTrackProductEvent(...args),
}));
jest.mock('@/apps/dreamer/features/home/personalReading', () => ({
  buildPersonalReading: () => null,
}));
jest.mock('@/apps/dreamer/features/sleep-sounds/feature', () => ({
  isSleepSoundsAvailable: () => mockSleepSoundsAvailable,
}));
jest.mock('@/shared/sleep-sounds/copy', () => ({
  getSleepSoundCopy: () => ({
    entryTitle: 'sleep.entryTitle',
    screenTitle: 'sleep.screenTitle',
    entryBody: 'sleep.entryBody',
  }),
}));
jest.mock('@/apps/dreamer/features/capture/draftStorage', () => ({
  getSavedTranscript: () => mockGetSavedTranscript(),
}));
jest.mock('@/apps/dreamer/core/preferences', () => ({
  getRitualStepProgress: () => mockGetRitualStepProgress(),
  getRitualPreference: () => mockGetRitualPreference(),
  saveRitualStepProgress: (...args: unknown[]) => mockSaveRitualStepProgress(...args),
}));

const { default: HomeScreen } = require('@/app/(tabs)/index');

const DAY_MS = 24 * 60 * 60 * 1000;
const noonToday = (() => {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  return date.getTime();
})();
const yesterday = noonToday - DAY_MS;
const tomorrow = noonToday + DAY_MS;
let nowMs = noonToday;
let dateNowSpy: { mockRestore: () => void } | undefined;

function buildDream(overrides: Partial<DreamAnalysis> = {}): DreamAnalysis {
  return {
    id: noonToday,
    transcript: 'A quiet street',
    title: 'Night walk',
    interpretation: '',
    shareableQuote: '',
    imageUrl: '',
    chatHistory: [],
    dreamType: 'Symbolic Dream',
    isAnalyzed: false,
    ...overrides,
  };
}

function analyzedDream(overrides: Partial<DreamAnalysis> = {}): DreamAnalysis {
  return buildDream({
    interpretation: 'The street is a memory.',
    isAnalyzed: true,
    analyzedAt: noonToday,
    analysisStatus: 'done',
    ...overrides,
  });
}

async function renderHome(dreams: DreamAnalysis[], loaded = true) {
  mockUseDreamsData.mockReturnValue({ dreams, loaded });
  const view = render(<HomeScreen />);
  await act(async () => {
    await Promise.resolve();
  });
  return view;
}

describe('Home Accueil Aujourd’hui', () => {
  beforeEach(() => {
    mockHomeFocused = true;
    mockBottomInset = 0;
    mockInSideColumn = false;
    mockWidth = 390;
    mockHeight = 844;
    mockFontScale = 1;
    mockPlatformOS = 'web';
    mockSleepSoundsAvailable = false;
    mockForeground = undefined;
    nowMs = noonToday;
    dateNowSpy = jest.spyOn(Date, 'now').mockImplementation(() => nowMs);
    mockUseDreamsData.mockReturnValue({ dreams: [], loaded: true });
    mockGetSavedTranscript.mockResolvedValue('');
    mockGetRitualStepProgress.mockResolvedValue(null);
    mockGetRitualPreference.mockResolvedValue(null);
    mockPush.mockReset();
    mockTrackProductEvent.mockClear();
    mockUser = null;
    mockQuota = { tier: 'guest', loading: false };
  });

  afterEach(() => {
    cleanup();
    dateNowSpy?.mockRestore();
    dateNowSpy = undefined;
    jest.clearAllMocks();
    jest.useRealTimers();
  });

  it('shows empty capture with a single CTA and no chat shortcut', async () => {
    await renderHome([]);

    expect(screen.getByTestId(TID.Text.HomeTodayState).textContent).toBe('empty');
    expect(screen.getAllByTestId(TID.Button.HomeTodayCta)).toHaveLength(1);
    expect(screen.getByLabelText('home.today.empty.cta')).toBeTruthy();
    expect(screen.queryByTestId(TID.Button.InspirationLastDreamChat)).toBeNull();
    expect(screen.queryByText('inspiration.lastDream.chat_cta')).toBeNull();
    expect(screen.queryByTestId(TID.Screen.Paywall)).toBeNull();
    expect(screen.queryByTestId(TID.Button.AuthSignIn)).toBeNull();
    expect(screen.getByTestId(TID.Component.HomeResources)).toBeTruthy();
    expect(screen.getByText('home.today.resources')).toBeTruthy();
    expect(screen.getByTestId(TID.Button.HomeResourcesSymbols)).toBeTruthy();
    expect(screen.getByTestId(TID.Button.HomeResourcesGuides)).toBeTruthy();
    expect(screen.getByTestId(TID.Button.HomeResourcesRitual)).toBeTruthy();
    expect(screen.queryByTestId(TID.Component.InspirationTip)).toBeNull();
    expect(screen.queryByTestId(TID.Button.InspirationRitualVariant('starter'))).toBeNull();

    fireEvent.click(screen.getByTestId(TID.Button.HomeTodayCta));
    expect(mockPush).toHaveBeenCalledWith('/recording');
    expect(mockPush).not.toHaveBeenCalledWith(expect.stringMatching(/paywall|auth|sign-in/));
    expect(mockTrackProductEvent).toHaveBeenCalledWith('home_today_cta_clicked', {
      state: 'empty',
      reason: 'first_use',
      action: 'start_capture',
    });
  });

  it('lets a saved draft beat an existing today dream', async () => {
    mockGetSavedTranscript.mockResolvedValue('unfinished fragment');
    await renderHome([analyzedDream({ explorationStartedAt: noonToday })]);

    await waitFor(() => {
      expect(screen.getByTestId(TID.Text.HomeTodayState).textContent).toBe('draft_resume');
    });
    expect(screen.getAllByTestId(TID.Button.HomeTodayCta)).toHaveLength(1);

    fireEvent.click(screen.getByTestId(TID.Button.HomeTodayCta));
    expect(mockPush).toHaveBeenCalledWith('/recording');
    expect(mockPush).not.toHaveBeenCalledWith(expect.objectContaining({ pathname: '/journal/[id]' }));
  });

  it('asks for capture on a silent day that already has a journal', async () => {
    await renderHome([
      analyzedDream({
        id: yesterday,
        analyzedAt: yesterday,
        explorationStartedAt: yesterday,
      }),
    ]);

    expect(screen.getByTestId(TID.Text.HomeTodayState).textContent).toBe('capture_due');
    fireEvent.click(screen.getByTestId(TID.Button.HomeTodayCta));
    expect(mockPush).toHaveBeenCalledWith('/recording');
  });

  it('continues an unanalyzed today dream', async () => {
    await renderHome([buildDream({ id: noonToday, remoteId: 7 })]);

    expect(screen.getByTestId(TID.Text.HomeTodayState).textContent).toBe('continue_today');
    fireEvent.click(screen.getByTestId(TID.Button.HomeTodayCta));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/journal/[id]', params: { id: String(noonToday), remoteId: '7', returnTo: 'home' },
    });
  });

  it('offers optional deepen after analysis', async () => {
    await renderHome([analyzedDream()]);

    expect(screen.getByTestId(TID.Text.HomeTodayState).textContent).toBe('optional_deepen');
    fireEvent.click(screen.getByTestId(TID.Button.HomeTodayCta));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/journal/[id]', params: { id: String(noonToday), returnTo: 'home' },
    });
  });

  it('rests after a completed today dream by opening the journal', async () => {
    await renderHome([analyzedDream({ explorationStartedAt: noonToday })]);

    expect(screen.getByTestId(TID.Text.HomeTodayState).textContent).toBe('rest');
    fireEvent.click(screen.getByTestId(TID.Button.HomeTodayCta));
    expect(mockPush).toHaveBeenCalledWith('/journal');
  });

  it('keeps a single primary CTA on desktop while resources stay secondary', async () => {
    mockWidth = 1280;
    mockSleepSoundsAvailable = true;
    await renderHome([]);

    expect(screen.getByTestId(TID.Text.HomeTodayState).textContent).toBe('empty');
    expect(screen.getAllByTestId(TID.Button.HomeTodayCta)).toHaveLength(1);
    expect(screen.getByTestId(TID.Component.HomeResources)).toBeTruthy();
    expect(screen.getByTestId(TID.Button.HomeSleepSounds)).toBeTruthy();
    expect(screen.queryByTestId(TID.Button.InspirationLastDreamChat)).toBeNull();
  });

  it('rechecks the draft on foreground so it can appear then disappear', async () => {
    await renderHome([analyzedDream({ explorationStartedAt: noonToday })]);
    expect(screen.getByTestId(TID.Text.HomeTodayState).textContent).toBe('rest');

    mockGetSavedTranscript.mockResolvedValue('unfinished fragment');
    await act(async () => {
      mockForeground?.();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.getByTestId(TID.Text.HomeTodayState).textContent).toBe('draft_resume');
    });
    expect(screen.getAllByTestId(TID.Button.HomeTodayCta)).toHaveLength(1);
    expect(screen.queryByTestId(TID.Button.InspirationLastDreamChat)).toBeNull();
    expect(screen.queryByTestId(TID.Screen.Paywall)).toBeNull();

    mockGetSavedTranscript.mockResolvedValue('   ');
    await act(async () => {
      mockForeground?.();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.getByTestId(TID.Text.HomeTodayState).textContent).toBe('rest');
    });
    expect(screen.getAllByTestId(TID.Button.HomeTodayCta)).toHaveLength(1);
    expect(screen.queryByTestId(TID.Button.InspirationLastDreamChat)).toBeNull();
  });

  it('still loads rituals when the draft read fails', async () => {
    mockGetSavedTranscript.mockRejectedValue(new Error('storage unavailable'));
    mockGetRitualPreference.mockResolvedValue('lucid');
    await renderHome([]);

    expect(screen.getByTestId(TID.Text.HomeTodayState).textContent).toBe('empty');
    fireEvent.click(screen.getByTestId(TID.Button.HomeResourcesRitual));
    expect(mockPush).toHaveBeenCalledWith('/ritual/lucid');
  });

  it('reserves taller home scroll padding at fontScale 2 so content stays above the tab bar', async () => {
    mockPlatformOS = 'android';
    mockWidth = 390;
    const { getBottomNavigationLayout } = require('@/shared/design/layout');
    // What the floating tab bar covers at the bottom of the window: its height above its inset floor.
    const tabBarFootprint = (scale: number) => {
      const bar = getBottomNavigationLayout(390, 844, scale);
      return bar.barHeight + bar.minimumBottomInset;
    };
    const renderedPadding = async (scale: number) => {
      mockFontScale = scale;
      const view = await renderHome([]);
      const padding = Number(screen.getByTestId('home-scroll').getAttribute('data-padding-bottom'));
      view.unmount();
      return padding;
    };

    const defaultPadding = await renderedPadding(1);
    const largePadding = await renderedPadding(2);

    // The padding grows with the tab bar instead of capping labels, keeping the same
    // breathing room above it at both scales.
    expect(tabBarFootprint(2)).toBeGreaterThan(tabBarFootprint(1));
    expect(largePadding).toBeGreaterThan(defaultPadding);
    expect(largePadding - tabBarFootprint(2)).toBeGreaterThan(0);
    expect(largePadding - tabBarFootprint(2)).toBe(defaultPadding - tabBarFootprint(1));
  });

  it('scrolls to the bottom safe area when the navigation stands in the iPhone Duo side column', async () => {
    mockPlatformOS = 'ios';
    mockInSideColumn = true;
    mockBottomInset = 34;
    mockWidth = 382;
    mockHeight = 678;
    await renderHome([]);

    const { ThemeLayout } = require('@/shared/design/journalTheme');
    expect(screen.getByTestId('home-scroll').getAttribute('data-padding-bottom')).toBe(String(34 + ThemeLayout.spacing.lg));
  });

  // A new account has no night to read: a second column would leave half of the tablet blank.
  it('faces two columns on a tablet on its side only once there is a dream', async () => {
    mockPlatformOS = 'ios';
    mockWidth = 1114;
    mockHeight = 834;
    const facing = () => document.querySelectorAll('.flex-row.gap-10').length;
    const { rerender } = await renderHome([]);
    expect(facing()).toBe(0);

    mockUseDreamsData.mockReturnValue({ dreams: [buildDream()], loaded: true });
    await act(async () => { rerender(<HomeScreen />); });
    expect(facing()).toBe(1);

    // Turned upright, the same sections follow one another without being rebuilt.
    const tiles = screen.getByTestId(TID.Component.HomeResources);
    mockWidth = 834;
    mockHeight = 1210;
    mockUseDreamsData.mockReturnValue({ dreams: [buildDream()], loaded: true });
    await act(async () => { rerender(<HomeScreen />); });
    expect(facing()).toBe(0);
    expect(screen.getByTestId(TID.Component.HomeResources)).toBe(tiles);
  });

  it('exposes mobile settings with dictionary and inspiration in resources', async () => {
    mockPlatformOS = 'ios';
    mockWidth = 390;
    await renderHome([]);

    const settings = screen.getByTestId(TID.Button.HeaderHomeSettings);
    expect(settings).toBeTruthy();
    expect(settings.getAttribute('aria-label')).toBe('nav.settings');
    expect(screen.getByTestId(TID.Button.HomeResourcesSymbols)).toBeTruthy();
    expect(screen.getByTestId(TID.Button.HomeResourcesRitual)).toBeTruthy();

    fireEvent.click(settings);
    expect(mockPush).toHaveBeenCalledWith('/settings');
    expect(mockPush).not.toHaveBeenCalledWith('/symbol-dictionary');
    expect(mockPush).not.toHaveBeenCalledWith(expect.stringMatching(/^\/ritual\//));
  });

  it('keeps compact resources below the today CTA and routes without competing CTAs', async () => {
    mockPlatformOS = 'ios';
    mockWidth = 390;
    await renderHome([]);

    expect(screen.getAllByTestId(TID.Button.HomeTodayCta)).toHaveLength(1);
    expect(screen.getByTestId(TID.Component.HomeResources)).toBeTruthy();
    fireEvent.click(screen.getByTestId(TID.Button.HomeResourcesSymbols));
    expect(mockPush).toHaveBeenCalledWith('/symbol-dictionary');
    fireEvent.click(screen.getByTestId(TID.Button.HomeResourcesGuides));
    expect(mockPush).toHaveBeenCalledWith('/dream-guides');
    fireEvent.click(screen.getByTestId(TID.Button.HomeResourcesRitual));
    expect(mockPush).toHaveBeenCalledWith('/ritual/starter');
    expect(screen.queryByTestId(TID.Component.InspirationTip)).toBeNull();
  });

  it('reports a today state only while Home is the visible tab', async () => {
    mockHomeFocused = false;
    const view = await renderHome([]);
    expect(todayViewedCount()).toBe(0);

    // A dream saved from another tab changes the state Home would show.
    mockUseDreamsData.mockReturnValue({ dreams: [buildDream({ id: noonToday })], loaded: true });
    await act(async () => { view.rerender(<HomeScreen />); });
    expect(todayViewedCount()).toBe(0);

    mockHomeFocused = true;
    await act(async () => { view.rerender(<HomeScreen />); });
    expect(todayViewedCount()).toBe(1);
    expect(mockTrackProductEvent).toHaveBeenLastCalledWith('home_today_viewed', expect.objectContaining({ state: 'continue_today' }));

    // The same state seen again is not a new view.
    mockUseDreamsData.mockReturnValue({ dreams: [buildDream({ id: noonToday, title: 'Synced' })], loaded: true });
    await act(async () => { view.rerender(<HomeScreen />); });
    expect(todayViewedCount()).toBe(1);
  });

  it('reports the same today state again on a new local day', async () => {
    const intervalCallbacks: (() => void)[] = [];
    const setIntervalSpy = jest.spyOn(global, 'setInterval').mockImplementation((handler: TimerHandler) => {
      if (typeof handler === 'function') intervalCallbacks.push(handler as () => void);
      return 0 as unknown as ReturnType<typeof setInterval>;
    });
    jest.spyOn(global, 'clearInterval').mockImplementation(() => undefined);

    await renderHome([]);
    const firstState = screen.getByTestId(TID.Text.HomeTodayState).textContent;
    expect(todayViewedCount()).toBe(1);

    nowMs = tomorrow;
    await act(async () => {
      intervalCallbacks.forEach((callback) => callback());
      await Promise.resolve();
    });
    expect(screen.getByTestId(TID.Text.HomeTodayState).textContent).toBe(firstState);
    expect(todayViewedCount()).toBe(2);
    setIntervalSpy.mockRestore();
  });

  it('rebranche continue_today then capture_due when the local date changes while Home stays open', async () => {
    const intervalCallbacks: (() => void)[] = [];
    const setIntervalSpy = jest.spyOn(global, 'setInterval').mockImplementation((handler: TimerHandler) => {
      if (typeof handler === 'function') {
        intervalCallbacks.push(handler as () => void);
      }
      return 0 as unknown as ReturnType<typeof setInterval>;
    });
    jest.spyOn(global, 'clearInterval').mockImplementation(() => undefined);

    await renderHome([buildDream({ id: noonToday })]);
    expect(screen.getByTestId(TID.Text.HomeTodayState).textContent).toBe('continue_today');
    const viewedBeforeTick = todayViewedCount();

    await act(async () => {
      intervalCallbacks.forEach((callback) => callback());
      await Promise.resolve();
    });
    expect(screen.getByTestId(TID.Text.HomeTodayState).textContent).toBe('continue_today');
    expect(todayViewedCount()).toBe(viewedBeforeTick);

    nowMs = tomorrow;
    await act(async () => {
      intervalCallbacks.forEach((callback) => callback());
      await Promise.resolve();
    });
    expect(screen.getByTestId(TID.Text.HomeTodayState).textContent).toBe('capture_due');
    expect(screen.getAllByTestId(TID.Button.HomeTodayCta)).toHaveLength(1);
    expect(screen.queryByTestId(TID.Button.InspirationLastDreamChat)).toBeNull();
    expect(screen.queryByTestId(TID.Screen.Paywall)).toBeNull();

    fireEvent.click(screen.getByTestId(TID.Button.HomeTodayCta));
    expect(mockPush).toHaveBeenCalledWith('/recording');
    setIntervalSpy.mockRestore();
  });

  it('keeps one fading rule per visible section, outside the buttons', async () => {
    nowMs = new Date(2026, 9, 3, 12).getTime();
    mockUser = { id: 'user-1' };
    mockQuota = { tier: 'free', loading: false, usage: { analysis: { used: 2, limit: 3, remaining: 1 } } };
    const { rerender } = await renderHome([]);
    const lines = screen.getAllByTestId('home.section.separator');
    expect(lines).toHaveLength(2);
    expect(lines[0].nextElementSibling).toBe(screen.getByTestId(TID.Button.FreeAnalysesNudge));
    expect(lines[0].getAttribute('data-pointer-events')).toBe('none');
    expect(lines[0].style.height).toBe('1px');
    expect(parseFloat(lines[0].style.width)).toBeCloseTo(mockWidth * 0.9);

    mockQuota = { tier: 'plus', loading: false };
    rerender(<HomeScreen />);
    const only = screen.getByTestId('home.section.separator');
    expect(only.nextElementSibling?.contains(screen.getByTestId(TID.Component.HomeResources))).toBe(true);
  });

  it('leaves the morning screen to the dream while several analyses remain', async () => {
    mockUser = { id: 'user-1' };
    mockQuota = { tier: 'free', loading: false, usage: { analysis: { used: 1, limit: 3, remaining: 2 } } };
    await renderHome([]);

    expect(screen.queryByTestId(TID.Button.FreeAnalysesNudge)).toBeNull();
  });

  it('shows the last remaining analysis and opens the quota offer', async () => {
    mockUser = { id: 'user-1' };
    mockQuota = { tier: 'free', loading: false, usage: { analysis: { used: 2, limit: 3, remaining: 1 } } };
    await renderHome([]);

    const nudge = screen.getByTestId(TID.Button.FreeAnalysesNudge);
    expect(nudge.textContent).toContain('quota.free_nudge.remaining_one');
    fireEvent.click(nudge);
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/paywall', params: { trigger: 'settings_quota' } });
  });

  it('opens the analysis limit offer once the included analyses are used', async () => {
    mockUser = { id: 'user-1' };
    mockQuota = { tier: 'free', loading: false, usage: { analysis: { used: 3, limit: 3, remaining: 0 } } };
    await renderHome([]);

    const nudge = screen.getByTestId(TID.Button.FreeAnalysesNudge);
    expect(nudge.textContent).toContain('quota.free_nudge.empty');
    fireEvent.click(nudge);
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/paywall', params: { trigger: 'analysis_limit' } });
  });

  it('keeps the analyses row away from guests, Plus and unloaded quotas', async () => {
    mockQuota = { tier: 'guest', loading: false, usage: { analysis: { used: 0, limit: 2, remaining: 2 } } };
    await renderHome([]);
    expect(screen.queryByTestId(TID.Button.FreeAnalysesNudge)).toBeNull();
    cleanup();

    mockUser = { id: 'user-1' };
    mockQuota = { tier: 'plus', loading: false, usage: { analysis: { used: 9, limit: null, remaining: null } } };
    await renderHome([]);
    expect(screen.queryByTestId(TID.Button.FreeAnalysesNudge)).toBeNull();
    cleanup();

    mockQuota = { tier: 'free', loading: true };
    await renderHome([]);
    expect(screen.queryByTestId(TID.Button.FreeAnalysesNudge)).toBeNull();
  });

  it('hides a stale analyses count after a failed quota refresh', async () => {
    mockUser = { id: 'user-1' };
    mockQuota = {
      tier: 'free',
      loading: false,
      error: new Error('offline'),
      usage: { analysis: { used: 2, limit: 3, remaining: 1 } },
    };
    await renderHome([]);
    expect(screen.queryByTestId(TID.Button.FreeAnalysesNudge)).toBeNull();
  });
});
