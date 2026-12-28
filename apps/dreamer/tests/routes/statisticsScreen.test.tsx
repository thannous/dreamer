/* @jest-environment jsdom */
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { TID } from '@/shared/platform/testIDs';
import type { DreamAnalysis, DreamTheme } from '@/apps/dreamer/core/types';
import * as weekArchive from '@/apps/dreamer/features/trends/weekConstellations';

const mockPush = jest.fn();
const mockNavigate = jest.fn();
const mockSetParams = jest.fn();
let mockParams: Record<string, string> = {};
const mockSealProps = jest.fn();
const mockFiguresProps = jest.fn();
const mockUseDreams = jest.fn();
const mockWindow = { width: 390, height: 844, scale: 1, fontScale: 1 };
let mockBottomInset = 0;
let mockInSideColumn = false;
let mockPlatformOS: 'web' | 'ios' = 'web';
let mockUser: { id: string } | null = null;
let mockSessionGeneration = 0;
let mockQuota: { tier: string; usage?: unknown; loading: boolean; error: Error | null } = { tier: 'guest', loading: false, error: null };
jest.mock('@/apps/dreamer/core/ui/NightSkyBand', () => ({ NightSkyBand: () => null }));
// This DOM fixture models the web scroll view; jest-expo otherwise selects .native.
jest.mock('@/apps/dreamer/features/trends/useTrendsReveal', () => jest.requireActual('@/apps/dreamer/features/trends/useTrendsReveal.ts'));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: mockBottomInset, left: 0, right: 0 }),
}));
jest.mock('@/apps/dreamer/core/navigation/SideColumnTabBarContext', () => ({ useTabBarInSideColumn: () => mockInSideColumn }));

const NOW = new Date(2026, 7, 29, 18, 0, 0).getTime();
const localDay = (year: number, monthIndex: number, day: number, hour = 9): number =>
  new Date(year, monthIndex, day, hour, 0, 0).getTime();

jest.useFakeTimers();
jest.setSystemTime(NOW);

afterEach(() => {
  cleanup();
  jest.clearAllMocks();
  jest.setSystemTime(NOW);
  mockWindow.width = 390;
  mockWindow.height = 844;
  mockWindow.fontScale = 1;
  mockBottomInset = 0;
  mockInSideColumn = false;
  mockPlatformOS = 'web';
  mockUser = null;
  mockSessionGeneration = 0;
  mockParams = {};
  mockQuota = { tier: 'guest', loading: false, error: null };
});

const analyzed = (
  id: number,
  overrides: Partial<DreamAnalysis> = {},
): DreamAnalysis => ({
  id,
  transcript: 'I walked through a quiet hallway.',
  title: 'Quiet hallway',
  interpretation: 'A complete reading.',
  shareableQuote: '',
  imageUrl: '',
  chatHistory: [],
  dreamType: 'Symbolic Dream',
  isAnalyzed: true,
  analysisStatus: 'done',
  analyzedAt: id,
  ...overrides,
});

jest.mock('expo-router', () => ({
  router: { push: mockPush, navigate: mockNavigate, setParams: mockSetParams },
  useLocalSearchParams: () => mockParams,
}));

jest.mock('react-native', () => {
  const React = require('react');
  const toDomProps = (props: Record<string, any>) => {
    const {
      testID,
      onPress,
      accessible,
      accessibilityRole,
      accessibilityLabel,
      accessibilityLiveRegion,
      accessibilityValue,
      accessibilityElementsHidden,
      importantForAccessibility,
      contentContainerStyle,
      contentInsetAdjustmentBehavior,
      showsVerticalScrollIndicator,
      className,
      style,
      numberOfLines,
      allowFontScaling,
      onLayout: _onLayout,
      ...rest
    } = props;
    return {
      ...rest,
      ...(className ? { className } : {}),
      ...(style ? { 'data-style': JSON.stringify(style) } : {}),
      ...(contentContainerStyle ? { 'data-content-container-style': JSON.stringify(contentContainerStyle) } : {}),
      ...(numberOfLines != null ? { 'data-number-of-lines': String(numberOfLines) } : {}),
      ...(allowFontScaling === false ? { 'data-allow-font-scaling': 'false' } : {}),
      ...(testID ? { 'data-testid': testID } : {}),
      ...(onPress ? { onClick: onPress } : {}),
      ...(accessibilityRole ? { role: accessibilityRole } : {}),
      ...(accessibilityLabel ? { 'aria-label': accessibilityLabel } : {}),
      ...(accessibilityLiveRegion ? { 'aria-live': accessibilityLiveRegion } : {}),
      ...(accessible === true ? { 'data-accessible': 'true' } : {}),
      ...(accessible === false ? { 'data-accessible': 'false' } : {}),
      ...(accessibilityElementsHidden ? { 'aria-hidden': 'true' } : {}),
      ...(importantForAccessibility ? { 'data-important-for-accessibility': importantForAccessibility } : {}),
      ...(accessibilityValue?.min !== undefined ? { 'aria-valuemin': String(accessibilityValue.min) } : {}),
      ...(accessibilityValue?.max !== undefined ? { 'aria-valuemax': String(accessibilityValue.max) } : {}),
      ...(accessibilityValue?.now !== undefined ? { 'aria-valuenow': String(accessibilityValue.now) } : {}),
      ...(accessibilityValue?.text !== undefined ? { 'aria-valuetext': String(accessibilityValue.text) } : {}),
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
    AppState: { addEventListener: jest.fn(() => ({ remove: jest.fn() })) },
    Platform: {
      get OS() {
        return mockPlatformOS;
      },
      select: (values: Record<string, any>) => values?.[mockPlatformOS] ?? values?.default,
    },
    Image: () => null,
    FlatList: ({ data, renderItem, keyExtractor }: any) => data.map((item: unknown) =>
      React.createElement(React.Fragment, { key: keyExtractor(item) }, renderItem({ item }))),
    Pressable: createElement('button'),
    ScrollView: ({ children, ...props }: any) => React.createElement('div', { 'data-testid': 'trends-scroll', ...toDomProps(props) }, children),
    Text: createElement('span'),
    View: createElement('div'),
    useWindowDimensions: () => mockWindow,
    StyleSheet: {
      create: <T extends Record<string, any>>(styles: T) => styles,
      flatten: (style: any) => style,
      hairlineWidth: 1,
    },
  };
});

jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@/apps/dreamer/features/journal/media/useDreamMedia', () => ({
  useDreamMedia: () => ({ imageUrl: '', loading: false }),
}));
jest.mock('@/shared/ui/StandardBottomSheet', () => ({
  StandardBottomSheet: ({ children, actions, visible, onClose, onDismissedIOS, closeButton }: {
    children: React.ReactNode;
    visible: boolean;
    onClose: () => void;
    onDismissedIOS?: () => void;
    closeButton?: { testID: string };
    actions?: { primaryTestID: string; onPrimary: () => void };
  }) => (
    <div data-testid="preview.sheet" data-presented={visible}>
      {closeButton && <button data-testid={closeButton.testID} onClick={onClose} />}
      {onDismissedIOS && <button data-testid="ios.dismissed" onClick={onDismissedIOS} />}
      {children}
      {actions ? <button type="button" data-testid={actions.primaryTestID} onClick={actions.onPrimary} /> : null}
    </div>
  ),
}));
jest.mock('react-native-svg', () => ({ __esModule: true, default: () => null, Path: () => null }));
jest.mock('@/shared/ui/icon-symbol', () => ({ IconSymbol: () => null }));
jest.mock('@/apps/dreamer/features/journal/ui/JournalPaper', () => ({ JournalPaper: () => null }));
jest.mock('@/shared/ui/motion', () => ({
  Reveal: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  PressableScale: ({ children, onPress, testID, accessibilityLabel }: any) => (
    <button type="button" data-testid={testID} aria-label={accessibilityLabel} onClick={onPress}>{children}</button>
  ),
}));
// The seal, the calendar and the rest have their own motion; here they only report what the page hands them.
jest.mock('@/apps/dreamer/features/trends/PeriodSeal', () => ({
  PERIOD_SEAL_SIZE: 312,
  PeriodSeal: (props: any) => {
    mockSealProps(props);
    return <div data-testid="seal" />;
  },
}));
jest.mock('@/apps/dreamer/features/trends/TrendsFigures', () => ({
  TrendsFigures: (props: any) => {
    mockFiguresProps(props);
    return <div data-testid="figures" />;
  },
}));
jest.mock('@/apps/dreamer/features/trends/TrendsPeriodSwitch', () => ({
  TrendsPeriodSwitch: ({ onChange }: any) => (
    <div>
      {['7', '30', 'all'].map((period) => (
        <button key={period} type="button" data-testid={`trends.period.${period}`} onClick={() => onChange(period)} />
      ))}
    </div>
  ),
}));
jest.mock('@/apps/dreamer/features/trends/TrendsNights', () => ({
  TrendsNights: () => <div data-testid="trends.section.nights" />,
}));
jest.mock('@/apps/dreamer/features/trends/WeekConstellationFigure', () => ({ WeekConstellationFigure: () => null }));
jest.mock('@/apps/dreamer/features/trends/SkyJourney', () => ({
  // This fixture shows the map directly. TrendsSky.test covers the planetarium-to-map transition.
  SkyJourney: ({ sky, onOpenUnanalyzed, onOpenType, analysisHint, onOpenDream, focusIndex, onReadTogether, findPair, firstDream, periodUnread, period, onChangePage }: any) => {
    const pair = findPair();
    return (
      <div data-testid="trends.section.sky" data-stars={sky.stars.length} data-selected={sky.stars[focusIndex]?.dream.title}
        data-first={firstDream} data-unread={periodUnread} data-period={period}>
        <button type="button" data-testid="sky.unanalyzed" onClick={onOpenUnanalyzed} />
        <button type="button" data-testid="sky.type" onClick={() => onOpenType('Nightmare')} />
        {analysisHint}
        <button type="button" data-testid="sky.older" onClick={() => onChangePage(1)} />
        <button type="button" data-testid="sky.newest" onClick={() => onOpenDream(sky.stars.at(-1).dream)} />
        {pair ? <button type="button" data-testid="sky.pair"
          onClick={() => onReadTogether(...pair.stars.map((i: number) => sky.stars[i].dream))} /> : null}
      </div>
    );
  },
}));
jest.mock('@/apps/dreamer/features/journal/symbols/DreamSymbolSheet', () => ({ DreamSymbolSheet: () => null }));
jest.mock('@/apps/dreamer/core/ui/NoctaliaScreenHeader', () => ({
  NoctaliaScreenHeader: ({
    titleKey,
    leadingSlot,
    actions = [],
  }: {
    titleKey: string;
    leadingSlot?: React.ReactNode;
    actions?: { testID?: string; accessibilityLabel?: string; onPress?: () => void }[];
  }) => (
    <header>
      {leadingSlot}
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
jest.mock('@/shared/ui/ScreenContainer', () => ({
  ScreenContainer: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));
jest.mock('@/apps/dreamer/core/hooks/useClearWebFocus', () => ({
  useClearWebFocus: () => undefined,
}));
jest.mock('@/shared/i18n/useTranslation', () => ({
  useTranslation: () => ({
    currentLang: 'en',
    t: (key: string, params?: Record<string, string | number>) =>
      params
        ? `${key}:${Object.entries(params)
            .map(([name, value]) => `${name}=${value}`)
            .join('|')}`
        : key,
  }),
}));
jest.mock('@/apps/dreamer/core/hooks/useLocaleFormatting', () => ({
  useLocaleFormatting: () => ({
    locale: 'en-US',
    formatDreamDate: (value: number) => new Date(value).toDateString(),
    formatNumber: (value: number) => String(value),
    formatDate: (value: Date | number) => {
      const date = new Date(typeof value === 'number' ? value : value.getTime());
      return `${date.getFullYear()}-${`${date.getMonth() + 1}`.padStart(2, '0')}-${`${date.getDate()}`.padStart(2, '0')}`;
    },
  }),
}));
jest.mock('@/apps/dreamer/features/journal/DreamsContext', () => ({
  useDreams: () => mockUseDreams(),
  useDreamsData: () => mockUseDreams(),
}));
jest.mock('@/apps/dreamer/features/journal/withBackgroundJournal', () => ({
  withBackgroundJournal: (Screen: unknown) => Screen,
}));
jest.mock('@/shared/auth/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, sessionGeneration: mockSessionGeneration }),
}));
jest.mock('@/apps/dreamer/features/quota/useQuota', () => ({
  useQuota: () => mockQuota,
}));
jest.mock('@/shared/design/ThemeContext', () => {
  const { DarkTheme } = require('@/shared/design/journalTheme');
  return {
    useTheme: () => ({ colors: DarkTheme, mode: 'dark' }),
  };
});

const { default: StatisticsScreen } = require('@/app/(tabs)/statistics') as {
  default: React.ComponentType;
};

// Saturday 29 August 2026: the 30 nights run from 31 July, the 30 before from 1 July.
const nightsAgo = (days: number) => localDay(2026, 7, 29 - days);
const lastSeal = () => mockSealProps.mock.calls.at(-1)?.[0] as any;
const sentence = () => screen.getByTestId('trends.seal.sentence').textContent;

function renderJournal(dreams: DreamAnalysis[]) {
  mockUseDreams.mockReturnValue({ dreams, loaded: true });
  return render(<StatisticsScreen />);
}

describe('Tendances screen', () => {
  it.each([false, true])('keeps loading=%s and the settings header in a usable compact scroll viewport', (loaded: boolean) => {
    mockUseDreams.mockReturnValue({ dreams: [], loaded });
    mockBottomInset = 24;
    const view = render(<StatisticsScreen />);
    for (const [width, height] of [[640, 320], [915, 412]]) {
      for (const scale of [1, 1.5, 2]) {
        Object.assign(mockWindow, { width, height, fontScale: scale });
        view.rerender(<StatisticsScreen />);
        const scroll = screen.queryByTestId('trends-scroll');
        const settings = screen.getByTestId(TID.Button.HeaderTrendsSettings);
        expect(screen.getAllByTestId(TID.Button.HeaderTrendsSettings)).toHaveLength(1);
        // Loaded trends scroll their header away as on Today; the brief loading state only does so in compact large text.
        expect(Boolean(scroll?.contains(settings))).toBe(loaded || scale >= 1.3);
        if (scale >= 1.3) {
          const style = JSON.parse(scroll!.getAttribute('data-style') ?? '{}');
          const content = JSON.parse(scroll!.getAttribute('data-content-container-style') ?? '{}');
          expect(height - style.marginBottom).toBeGreaterThanOrEqual(120);
          expect(content.paddingBottom).toBeLessThan(50);
          expect(scroll!.textContent).toContain(loaded ? 'trends.empty.body' : 'trends.loading');
          if (!loaded) {
            const message = screen.getByText('trends.loading').parentElement!;
            expect(message.className).toContain('shrink-0');
            expect(message.className).not.toContain('flex-1');
            expect(message.getAttribute('aria-live')).toBe('polite');
          }
        }
        Object.assign(mockWindow, { width: height, height: width });
        view.rerender(<StatisticsScreen />);
        expect(screen.queryByTestId('trends-scroll')?.contains(screen.getByTestId(TID.Button.HeaderTrendsSettings)) ?? false).toBe(loaded);
      }
    }
  });

  it('keeps loading accessible until dreams are ready', () => {
    mockUseDreams.mockReturnValue({ dreams: [], loaded: false });

    render(<StatisticsScreen />);

    expect(screen.getByRole('progressbar', { name: 'trends.loading' })).toBeTruthy();
    expect(screen.queryByTestId('screen.trends')).toBeNull();
    expect(screen.queryByTestId('trends.cta.primary')).toBeNull();
  });

  it('welcomes an empty journal with one capture button instead of a row of zeros', () => {
    renderJournal([]);

    expect(screen.getByTestId('trends.empty').textContent).toContain('trends.empty.body');
    expect(screen.queryByTestId('figures')).toBeNull();
    expect(screen.queryByTestId('seal')).toBeNull();
    fireEvent.click(screen.getByTestId('trends.cta.primary'));
    expect(mockPush).toHaveBeenCalledWith('/recording');
  });

  it('exposes settings from the trends header without a fifth tab', () => {
    renderJournal([]);

    const settings = screen.getByTestId(TID.Button.HeaderTrendsSettings);
    expect(settings.getAttribute('aria-label')).toBe('nav.settings');
    fireEvent.click(settings);
    expect(mockPush).toHaveBeenCalledWith('/settings');
    expect(screen.queryByTestId(TID.Tab.Settings)).toBeNull();
  });

  it('goes straight from the wheel to the sky, even with recurring emotions', () => {
    const feelings = { emotions: [{ name: 'joy', insight: '' }] };
    renderJournal([analyzed(nightsAgo(1), feelings), analyzed(nightsAgo(3), feelings),
      analyzed(nightsAgo(8)), analyzed(nightsAgo(9))]);
    const wheel = screen.getByTestId('trends.section.seal');
    expect(wheel.compareDocumentPosition(screen.getByTestId('trends.section.sky')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByTestId('trends.expand.patterns')).toBeNull();
    expect(screen.queryByTestId('trends.section.returns')).toBeNull();
    expect(screen.queryByTestId('trends.section.nights')).toBeNull();
    fireEvent.click(screen.getByTestId('trends.period.7'));
    expect(screen.getByTestId('trends.section.seal')).toBe(wheel);
    fireEvent.click(screen.getByTestId('trends.expand.nights'));
    expect(screen.getByTestId('trends.section.nights')).toBeTruthy();
    fireEvent.click(screen.getByTestId('trends.expand.nights'));
    expect(screen.queryByTestId('trends.section.nights')).toBeNull();
  });

  it('builds and names the week archive only when expanded, independently of the period', () => {
    const group = jest.spyOn(weekArchive, 'getFormedWeeks');
    const name = jest.spyOn(weekArchive, 'nameWeeks');
    try {
      // The entire formed week lies outside the seven nights being shown.
      renderJournal([15, 16, 17, 18, 19].map(days => analyzed(nightsAgo(days), { theme: 'calm' })));
      fireEvent.click(screen.getByTestId('trends.period.7'));
      expect(group).not.toHaveBeenCalled();
      expect(name).not.toHaveBeenCalled();
      fireEvent.click(screen.getByTestId('trends.expand.weeks'));
      const week = screen.getByTestId(`trends.constellations.week.${localDay(2026, 7, 10, 0)}`);
      expect(week.textContent).toContain('dream.theme.calm');
      expect(week.textContent).toContain('trends.range:start=2026-08-10|end=2026-08-16');
      fireEvent.click(screen.getByTestId('trends.period.all'));
      expect(group).toHaveBeenCalledTimes(1);
      expect(name).toHaveBeenCalledTimes(1);
    } finally {
      group.mockRestore();
      name.mockRestore();
    }
  });

  it('says where the month leans, against the 30 nights before, and opens those dreams', () => {
    renderJournal([
      analyzed(nightsAgo(0), { theme: 'mystical' }),
      analyzed(nightsAgo(3), { theme: 'mystical' }),
      analyzed(nightsAgo(9), { theme: 'mystical' }),
      analyzed(nightsAgo(12), { theme: 'calm' }),
      analyzed(nightsAgo(40), { theme: 'mystical' }),
    ]);

    expect(screen.getByTestId('trends.range').textContent).toBe('trends.range:start=2026-07-31|end=2026-08-29\ntrends.compare.30');
    expect(lastSeal()).toMatchObject({ shown: 'mystical', selected: null });
    expect(lastSeal().themeName('mystical')).toBe('dream.theme.mystical');
    expect(sentence()).toBe(
      'trends.seal.leans:scope=trends.scope.30|toward=trends.seal.toward.mystical|count=3|total=4, '
      + 'trends.compare.more:count=2|previous=trends.previous.30.',
    );
    expect(screen.getByTestId('trends.seal.open').textContent).toBe('trends.seal.open:count=3');
    fireEvent.click(screen.getByTestId('trends.seal.open'));
    expect(mockNavigate).toHaveBeenCalledWith({
      pathname: '/(tabs)/journal',
      params: { filter: expect.any(String), theme: 'mystical', from: '2026-07-31', to: '2026-08-29' },
    });
  });

  it('turns the seal to a chosen sign and lets a new period start from what leads', () => {
    renderJournal([
      analyzed(nightsAgo(0), { theme: 'mystical' }),
      analyzed(nightsAgo(3), { theme: 'mystical' }),
      analyzed(nightsAgo(12), { theme: 'calm' }),
    ]);

    act(() => lastSeal().onSelect('noir'));
    expect(lastSeal()).toMatchObject({ shown: 'noir', selected: 'noir' });
    expect(sentence()).toBe('trends.seal.theme_zero:theme=dream.theme.noir|count=0|total=3.');
    // Nothing to open for a sign without dreams.
    expect(screen.queryByTestId('trends.seal.open')).toBeNull();

    act(() => lastSeal().onSelect('calm'));
    expect(screen.getByTestId('trends.seal.open').textContent).toBe('trends.seal.open_one:count=1');

    fireEvent.click(screen.getByTestId('trends.period.7'));
    expect(lastSeal()).toMatchObject({ selected: null });
  });

  it.each([
    ['a tie', ['mystical', 'mystical', 'calm', 'calm'], 'trends.seal.tied'],
    ['too few themed dreams', ['mystical', 'mystical'], 'trends.seal.early_one:count=1'],
    ['no theme yet', [undefined, undefined, undefined], 'trends.seal.unthemed'],
  ])('does not claim a lean with %s', (_case: string, themes: (DreamTheme | undefined)[], expected: string) => {
    renderJournal(themes.map((theme, index) => analyzed(nightsAgo(index + 1), { theme })));

    expect(lastSeal().shown).toBeNull();
    expect(sentence()).toBe(expected);
    expect(screen.queryByTestId('trends.seal.open')).toBeNull();
    // Nothing came before these 30 nights, so nothing is compared.
    expect(screen.getByTestId('trends.range').textContent).not.toContain('trends.compare');
  });

  it('says a quiet period is quiet and opens the whole journal without dates', () => {
    renderJournal([analyzed(nightsAgo(20), { theme: 'calm', dreamType: 'Nightmare' })]);

    fireEvent.click(screen.getByTestId('trends.period.7'));
    expect(sentence()).toBe('trends.seal.quiet');
    fireEvent.click(screen.getByTestId('sky.unanalyzed'));
    expect(mockNavigate).toHaveBeenLastCalledWith({
      pathname: '/(tabs)/journal',
      params: { filter: expect.any(String), analysis: 'unanalyzed', from: '2026-08-23', to: '2026-08-29' },
    });

    fireEvent.click(screen.getByTestId('trends.period.all'));
    expect(screen.getByTestId('trends.range').textContent).toBe('trends.range.since:date=2026-08-09\ntrends.compare.all:count=3');
    fireEvent.click(screen.getByTestId('sky.type'));
    expect(mockNavigate).toHaveBeenLastCalledWith({
      pathname: '/(tabs)/journal',
      params: { filter: expect.any(String), type: 'Nightmare', analysis: 'analyzed' },
    });
  });

  it.each(['sky.newest', 'sky.pair'])('keeps the iOS preview painted until the close animation ends for %s', (entry: string) => {
    mockPlatformOS = 'ios';
    renderJournal([analyzed(nightsAgo(2)), analyzed(nightsAgo(1))]);
    fireEvent.click(screen.getByTestId(entry));
    const content = entry === 'sky.pair' ? 'trends.preview.story.0' : 'trends.preview.dreamTitle';
    const story = screen.getByTestId(content);
    fireEvent.click(screen.getByTestId('trends.preview.close'));
    expect(screen.getByTestId('preview.sheet').getAttribute('data-presented')).toBe('false');
    expect(screen.getByTestId(content)).toBe(story);
    fireEvent.click(screen.getByTestId('trends.preview.open' + (entry === 'sky.pair' ? '.0' : '')));
    fireEvent.click(screen.getByTestId('ios.dismissed'));
    expect(screen.queryByTestId(content)).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId(entry));
    expect(screen.getByTestId('preview.sheet').getAttribute('data-presented')).toBe('true');
  });

  it.each(['web', 'ios'] as const)('previews the star and opens the right journal route on %s', (platform: 'web' | 'ios') => {
    mockPlatformOS = platform;
    const newest = analyzed(nightsAgo(2), { theme: 'calm' });
    renderJournal([analyzed(nightsAgo(20), { theme: 'calm' }), newest]);

    expect(screen.getByTestId('trends.section.sky').getAttribute('data-stars')).toBe('2');
    fireEvent.click(screen.getByTestId('trends.period.7'));
    expect(screen.getByTestId('trends.section.sky').getAttribute('data-stars')).toBe('1');
    fireEvent.click(screen.getByTestId('sky.newest'));
    expect(screen.getByTestId('trends.preview.dreamTitle').textContent).toBe(newest.title);
    expect(mockPush).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('trends.preview.open'));
    if (platform === 'ios') {
      expect(mockPush).not.toHaveBeenCalled();
      fireEvent.click(screen.getByTestId('ios.dismissed'));
    }
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/journal/[id]',
      params: { id: String(newest.id), returnTo: 'trends', ...(platform === 'ios' ? { fromTrendsPreview: '1' } : {}) },
    });
    expect(screen.queryByTestId('trends.preview.dreamTitle')).toBeNull();
  });

  it('closes the preview when the account session changes', () => {
    const view = renderJournal([analyzed(nightsAgo(2), { theme: 'calm' })]);
    fireEvent.click(screen.getByTestId('sky.newest'));
    expect(screen.getByTestId('trends.preview.dreamTitle')).toBeDefined();
    mockSessionGeneration++;
    view.rerender(<StatisticsScreen />);
    expect(screen.queryByTestId('trends.preview.dreamTitle')).toBeNull();
  });

  it('leads with the first star, even without an analysis or a theme', () => {
    renderJournal([analyzed(nightsAgo(0), { theme: undefined, analysisStatus: 'none', isAnalyzed: false, interpretation: '' })]);
    const sky = screen.getByTestId('trends.section.sky');
    expect(sky.getAttribute('data-stars')).toBe('1');
    expect(sky.getAttribute('data-first')).toBe('true');
    expect(screen.getByText('trends.sky.header')).toBeTruthy();
    expect(sky.compareDocumentPosition(screen.getByTestId('trends.section.period')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(sky.compareDocumentPosition(screen.getByTestId('figures')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByTestId('trends.preview.open')).toBeNull();
    fireEvent.click(screen.getByTestId('sky.newest'));
    expect(screen.getByTestId('trends.preview.transcript').textContent).toBe('I walked through a quiet hallway.');
  });

  it('reads the original words once when the title is the transcript itself', () => {
    const transcript = 'I woke up on the shore.';
    renderJournal([analyzed(nightsAgo(0), {
      title: transcript, transcript, theme: undefined, analysisStatus: 'none', isAnalyzed: false, interpretation: '',
    })]);
    fireEvent.click(screen.getByTestId('sky.newest'));
    expect(screen.queryByTestId('trends.preview.dreamTitle')).toBeNull();
    expect(screen.getByText(transcript)).toBe(screen.getByTestId('trends.preview.transcript'));
  });

  it('keeps the period control in place when only one dream matches', () => {
    renderJournal([0, 8, 10, 12, 16, 19].map(days => analyzed(nightsAgo(days))));
    expect(screen.getByText('trends.title')).toBeTruthy();
    fireEvent.click(screen.getByTestId('trends.period.7'));
    expect(screen.getByText('trends.title')).toBeTruthy();
    const sky = screen.getByTestId('trends.section.sky');
    expect(sky.getAttribute('data-first')).toBe('false');
    expect(sky.getAttribute('data-stars')).toBe('1');
    expect(sky.compareDocumentPosition(screen.getByTestId('trends.section.period')) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    fireEvent.click(screen.getByTestId('trends.period.all'));
    expect(screen.getByText('trends.title')).toBeTruthy();
    expect(screen.getByTestId('trends.section.sky').getAttribute('data-stars')).toBe('6');
  });

  it('uses the sky page dates on the poster while keeping the journal unread count for the entire period', () => {
    const entries = Array.from({ length: 366 }, (_, i) => analyzed(nightsAgo(i ? 0 : 1) + i, {
      analysisStatus: 'none', isAnalyzed: false, interpretation: '',
    }));
    renderJournal(entries);
    const firstRange = screen.getByTestId('trends.section.sky').getAttribute('data-period');
    fireEvent.click(screen.getByTestId('sky.older'));
    const page = screen.getByTestId('trends.section.sky');
    expect(page.getAttribute('data-stars')).toBe('1');
    expect(page.getAttribute('data-period')).not.toBe(firstRange);
    expect(page.getAttribute('data-unread')).toBe('366');
  });

  it('arrives from the seal outside the previous period and distinguishes two entries with the same date', () => {
    const old = nightsAgo(42);
    const view = renderJournal([analyzed(nightsAgo(0)), analyzed(old, { remoteId: 7, title: 'The other entry' }),
      analyzed(old, { remoteId: 8, title: 'The requested entry' })]);
    fireEvent.click(screen.getByTestId('trends.period.7'));
    fireEvent.click(screen.getByTestId('sky.newest'));
    mockParams = { star: String(old), remoteId: '8' };
    view.rerender(<StatisticsScreen />);
    expect(screen.getByTestId('trends.section.sky').getAttribute('data-selected')).toBe('The requested entry');
    expect(screen.getByTestId('trends.section.sky').getAttribute('data-stars')).toBe('3');
    expect(screen.queryByTestId('trends.preview.open')).toBeNull();
    expect(mockSetParams).toHaveBeenCalledWith({ star: undefined, remoteId: undefined, clientRequestId: undefined, storyY: undefined, storySource: undefined });
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('returns to the exact source dream after the sky moves to another period', () => {
    const old = nightsAgo(42);
    const entries = [analyzed(nightsAgo(0)), analyzed(old, { remoteId: 7 }),
      analyzed(old, { remoteId: 8, clientRequestId: 'original-8' })];
    const view = renderJournal(entries);
    expect(screen.queryByTestId('trends.sky.backToDream')).toBeNull();
    mockParams = { star: String(old), remoteId: '8', storyY: '725' };
    view.rerender(<StatisticsScreen />);
    mockParams = {};
    view.rerender(<StatisticsScreen />);
    fireEvent.click(screen.getByTestId('trends.period.7'));
    expect(screen.getByTestId('trends.section.sky').getAttribute('data-selected')).toBeNull();
    fireEvent.click(screen.getByTestId('trends.sky.backToDream'));
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/journal/[id]', params: {
      id: String(old), remoteId: '8', clientRequestId: 'original-8', fromSky: '1', storyY: '725',
    } });
  });

  it('returns a star visit to the reading from Today without a scroll offset', () => {
    const source = analyzed(nightsAgo(0), { remoteId: 8 });
    const view = renderJournal([source]);
    mockParams = { star: String(source.id), remoteId: '8', storySource: 'home' };
    view.rerender(<StatisticsScreen />);
    mockParams = {};
    view.rerender(<StatisticsScreen />);
    fireEvent.click(screen.getByTestId('trends.sky.backToDream'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/journal/[id]', params: {
      id: String(source.id), remoteId: '8', fromSky: '1', returnTo: 'home',
    } });
  });

  it('drops the return to a dream on deletion or a session change', () => {
    const source = analyzed(nightsAgo(0), { remoteId: 8 });
    const sibling = analyzed(source.id, { remoteId: 7 });
    mockParams = { star: String(source.id), remoteId: '8' };
    const view = renderJournal([source, sibling]);
    expect(screen.getByTestId('trends.sky.backToDream')).toBeTruthy();
    mockParams = {};
    mockUseDreams.mockReturnValue({ dreams: [sibling], loaded: true });
    view.rerender(<StatisticsScreen />);
    expect(screen.queryByTestId('trends.sky.backToDream')).toBeNull();
    mockSessionGeneration++;
    mockUseDreams.mockReturnValue({ dreams: [source, sibling], loaded: true });
    view.rerender(<StatisticsScreen />);
    expect(screen.queryByTestId('trends.sky.backToDream')).toBeNull();
  });

  it('leaves an ambiguous legacy star unselected', () => {
    mockParams = { star: String(nightsAgo(0)) };
    renderJournal([analyzed(nightsAgo(0), { remoteId: 1 }), analyzed(nightsAgo(0), { remoteId: 2 })]);
    expect(screen.getByTestId('trends.section.sky').getAttribute('data-selected')).toBeNull();
    expect(screen.queryByTestId('trends.sky.backToDream')).toBeNull();
    expect(screen.queryByTestId('trends.preview.open')).toBeNull();
  });

  it('shows both complete original texts only on request, then opens the chosen entry', () => {
    const a = analyzed(nightsAgo(2), { transcript: 'I came home to a blue house.' });
    const b = analyzed(nightsAgo(1), { transcript: 'The same house by the sea.', remoteId: 55 });
    renderJournal([a, b]);
    expect(screen.queryByTestId('trends.preview.story.0')).toBeNull();
    fireEvent.click(screen.getByTestId('sky.pair'));
    expect(screen.getByTestId('trends.preview.story.0').textContent).toBe(a.transcript);
    expect(screen.getByTestId('trends.preview.story.1').textContent).toBe(b.transcript);
    fireEvent.click(screen.getByTestId('trends.preview.open.1'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/journal/[id]', params: { id: String(b.id), remoteId: '55', returnTo: 'trends' } });
  });

  it('reads on the new day once midnight passes with the page open', () => {
    renderJournal([analyzed(nightsAgo(0), { theme: 'calm' })]);
    expect(screen.getByTestId('trends.range').textContent).toBe('trends.range:start=2026-07-31|end=2026-08-29');

    // 18:00 to 01:00 the next morning.
    act(() => {
      jest.advanceTimersByTime(7 * 60 * 60 * 1000);
    });
    expect(screen.getByTestId('trends.range').textContent).toBe('trends.range:start=2026-08-01|end=2026-08-30');
  });

  it('tells a journal younger than two weeks in nights', () => {
    renderJournal([analyzed(nightsAgo(0), { theme: 'calm' })]);
    fireEvent.click(screen.getByTestId('trends.period.all'));
    expect(screen.getByTestId('trends.range').textContent).toBe('trends.range.since:date=2026-08-29\ntrends.compare.all_nights_one:count=1');
  });

  it.each([[1, false], [2, true]] as const)('at fontScale %s stacks the figures: %s', (fontScale: number, stacked: boolean) => {
    mockWindow.fontScale = fontScale;
    renderJournal([analyzed(nightsAgo(1), { theme: 'calm' })]);

    expect(mockFiguresProps.mock.calls.at(-1)?.[0]).toMatchObject({ stacked });
  });

  it('reserves taller scroll padding at fontScale 2 so content stays above the tab bar', () => {
    const { getBottomNavigationLayout } = require('@/shared/design/layout');
    // What the floating tab bar covers at the bottom of the window: its height above its inset floor.
    const tabBarFootprint = (scale: number) => {
      const bar = getBottomNavigationLayout(390, 844, scale);
      return bar.barHeight + bar.minimumBottomInset;
    };
    const renderedPadding = (scale: number) => {
      mockWindow.fontScale = scale;
      const view = renderJournal([analyzed(nightsAgo(1), { theme: 'calm' })]);
      const scroller = screen.getByTestId('trends.section.seal').closest('[data-content-container-style]');
      const padding = JSON.parse(scroller?.getAttribute('data-content-container-style') ?? '{}').paddingBottom as number;
      view.unmount();
      return padding;
    };

    const defaultPadding = renderedPadding(1);
    const largePadding = renderedPadding(2);

    // The padding grows with the tab bar, keeping the same breathing room above it at both scales.
    expect(tabBarFootprint(2)).toBeGreaterThan(tabBarFootprint(1));
    expect(largePadding).toBeGreaterThan(defaultPadding);
    expect(largePadding - tabBarFootprint(2)).toBeGreaterThan(0);
    expect(largePadding - tabBarFootprint(2)).toBe(defaultPadding - tabBarFootprint(1));
  });

  it('scrolls to the bottom safe area when the navigation stands in the iPhone Duo side column', () => {
    // The column is iOS's alone.
    mockPlatformOS = 'ios';
    mockInSideColumn = true;
    mockBottomInset = 34;
    mockWindow.width = 382;
    mockWindow.height = 678;
    renderJournal([analyzed(nightsAgo(1), { theme: 'calm' })]);

    const { ThemeLayout } = require('@/shared/design/journalTheme');
    const scroller = screen.getByTestId('trends.section.seal').closest('[data-content-container-style]');
    expect(scroller?.getAttribute('data-content-container-style')).toContain(`"paddingBottom":${34 + ThemeLayout.spacing.lg}`);
  });

  it('fits the seal and keeps every section at 320 dp', () => {
    mockWindow.width = 320;
    renderJournal([analyzed(nightsAgo(1), { theme: 'calm' })]);

    fireEvent.click(screen.getByTestId('trends.expand.nights'));
    expect(lastSeal().size).toBe(280);
    expect(mockFiguresProps.mock.calls.at(-1)?.[0]).toMatchObject({ stacked: false });
    for (const id of ['trends.section.period', 'trends.section.seal', 'trends.section.nights', 'trends.section.sky', 'trends.layout.compact']) {
      expect(screen.getByTestId(id)).toBeTruthy();
    }
  });

  it('opens the nights beside the weeks on a tablet and keeps the page in place as it turns', () => {
    mockPlatformOS = 'ios';
    Object.assign(mockWindow, { width: 673, height: 841 });
    const view = renderJournal([1, 4, 8, 12].map(days => analyzed(nightsAgo(days), { theme: 'calm' })));
    const wheel = screen.getByTestId('trends.section.seal');
    const nights = () => screen.queryByTestId('trends.section.nights') !== null;
    // An open phone has one column: the nights stay folded, as on a phone.
    expect(nights()).toBe(false);
    for (const [width, height] of [[744, 1133], [834, 1210], [1210, 834]]) {
      Object.assign(mockWindow, { width, height });
      view.rerender(<StatisticsScreen />);
      expect(nights()).toBe(true);
      expect(screen.getByTestId('trends.section.seal')).toBe(wheel);
    }
    fireEvent.click(screen.getByTestId('trends.expand.nights'));
    expect(nights()).toBe(false);
    Object.assign(mockWindow, { width: 834, height: 1210 });
    view.rerender(<StatisticsScreen />);
    expect(nights()).toBe(false);
  });

  it('points a free account with used analyses to Plus for its unread dreams', () => {
    mockUser = { id: 'user-1' };
    mockQuota = { tier: 'free', usage: { analysis: { used: 3, limit: 3, remaining: 0 } }, loading: false, error: null };
    const unread = { isAnalyzed: false, analysisStatus: 'none', interpretation: '', analyzedAt: undefined } as Partial<DreamAnalysis>;
    renderJournal([analyzed(nightsAgo(1)), analyzed(nightsAgo(2), unread), analyzed(nightsAgo(3), unread)]);

    const hint = screen.getByTestId('trends.sky.plusHint');
    expect(hint.textContent).toMatch(/^trends\.returns\.plus_hint:date=.+\|count=2trends\.returns\.plus_cta$/);
    fireEvent.click(hint);
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/paywall', params: { trigger: 'stats_profile' } });
  });

  it('leaves out of the Plus hint a dream whose analysis is under way or can resume', () => {
    mockUser = { id: 'user-1' };
    mockQuota = { tier: 'free', usage: { analysis: { used: 3, limit: 3, remaining: 0 } }, loading: false, error: null };
    const unread = { isAnalyzed: false, analysisStatus: 'none', interpretation: '', analyzedAt: undefined } as Partial<DreamAnalysis>;
    const pending = {
      ...unread,
      analysisStatus: 'pending',
      analysisRequestId: '8f14e45f-ceea-4e6b-9a3c-2b1d0f6a7c11',
    } as Partial<DreamAnalysis>;
    renderJournal([analyzed(nightsAgo(1)), analyzed(nightsAgo(2), unread), analyzed(nightsAgo(3), pending)]);
    expect(screen.getByTestId('trends.sky.plusHint').textContent).toMatch(/^trends\.returns\.plus_hint_one:date=.+$/);

    cleanup();
    renderJournal([analyzed(nightsAgo(1)), analyzed(nightsAgo(3), pending)]);
    expect(screen.queryByTestId('trends.sky.plusHint')).toBeNull();
  });

  it('says nothing about Plus while free analyses remain', () => {
    mockUser = { id: 'user-1' };
    mockQuota = { tier: 'free', usage: { analysis: { used: 1, limit: 3, remaining: 2 } }, loading: false, error: null };
    const unread = { isAnalyzed: false, analysisStatus: 'none', interpretation: '', analyzedAt: undefined } as Partial<DreamAnalysis>;
    renderJournal([analyzed(nightsAgo(1)), analyzed(nightsAgo(2), unread)]);

    expect(screen.queryByTestId('trends.sky.plusHint')).toBeNull();
  });
});
