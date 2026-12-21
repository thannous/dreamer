/* @jest-environment jsdom */

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';

import { NoctaliaBottomNav } from '@/apps/dreamer/core/navigation/NoctaliaBottomNav';
import { TID } from '@/shared/platform/testIDs';

let mockPlatformOS: 'android' | 'web' = 'web';
let mockWindowWidth = 390;
let mockWindowHeight = 844;
let mockFontScale = 1;
let mockActiveAnalysis: { dreamId: number } | null = null;
const mockDismissTo = jest.fn();
let mockMeasureBar: ((event: { nativeEvent: { layout: { height: number; y: number } } }) => void) | undefined;

jest.mock('react-native', () => {
  const React = require('react');
  const flattenStyle = (style: unknown): Record<string, unknown> => {
    if (Array.isArray(style)) {
      return Object.assign({}, ...style.filter(Boolean).map(flattenStyle));
    }
    return style && typeof style === 'object' ? style as Record<string, unknown> : {};
  };

  return {
    Platform: {
      get OS() {
        return mockPlatformOS;
      },
    },
    Pressable: ({
      accessibilityHint,
      accessibilityLabel,
      accessibilityRole,
      accessibilityState,
      children,
      className,
      onPress,
      style,
      testID,
      ...rest
    }: {
      accessibilityHint?: string;
      accessibilityLabel?: string;
      accessibilityRole?: string;
      accessibilityState?: { selected?: boolean; busy?: boolean };
      children?: React.ReactNode | ((state: { pressed: boolean }) => React.ReactNode);
      className?: string;
      onPress?: () => void;
      style?: unknown;
      testID?: string;
    }) => (
      <button
        aria-description={accessibilityHint}
        aria-label={accessibilityLabel}
        aria-selected={accessibilityState?.selected ? 'true' : 'false'}
        aria-busy={accessibilityState?.busy ? 'true' : undefined}
        data-native-class={className}
        data-native-style={JSON.stringify(flattenStyle(style))}
        data-testid={testID}
        onClick={onPress}
        role={accessibilityRole}
        {...(rest as Record<string, unknown>)}
      >
        {typeof children === 'function' ? children({ pressed: false }) : children}
      </button>
    ),
    StyleSheet: {
      create: <T extends Record<string, unknown>>(styles: T) => styles,
      flatten: flattenStyle,
    },
    Text: ({
      children,
      className,
      maxFontSizeMultiplier,
      numberOfLines,
      accessible,
      style,
    }: {
      children?: React.ReactNode;
      className?: string;
      maxFontSizeMultiplier?: number;
      numberOfLines?: number;
      accessible?: boolean;
      style?: unknown;
    }) => (
      <span
        data-max-font-size-multiplier={maxFontSizeMultiplier}
        data-number-of-lines={numberOfLines}
        data-accessible={accessible === false ? 'false' : undefined}
        data-native-class={className}
        data-native-style={JSON.stringify(flattenStyle(style))}
      >
        {children}
      </span>
    ),
    View: ({
      children,
      onLayout,
      className,
      style,
      accessible,
    }: {
      children?: React.ReactNode;
      onLayout?: typeof mockMeasureBar;
      className?: string;
      style?: unknown;
      accessible?: boolean;
    }) => {
      if (onLayout) mockMeasureBar = onLayout;
      return (
        <div
          data-native-class={className}
          data-native-style={JSON.stringify(flattenStyle(style))}
          data-accessible={accessible === false ? 'false' : undefined}
        >
          {children}
        </div>
      );
    },
    ActivityIndicator: () => <span data-testid="nav-analysis-busy" />,
    useWindowDimensions: () => ({
      width: mockWindowWidth,
      height: mockWindowHeight,
      scale: 1,
      fontScale: mockFontScale,
    }),
  };
});

jest.mock('expo-router', () => ({
  router: { dismissTo: (...args: any[]) => mockDismissTo(...args) },
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('@/shared/ui/icon-symbol', () => ({
  IconSymbol: () => <span />,
}));

jest.mock('@/shared/design/noctaliaDesign', () => ({
  getNoctaliaDesignTokens: () => ({
    action: {
      primary: '#primary',
      primaryBorder: '#primary-border',
      primaryText: '#primary-text',
    },
    nav: {
      active: '#active',
      background: '#background',
      border: '#border',
      inactive: '#inactive',
      glass: { tint: '#glass-tint', solid: '#glass-solid', highlight: ['#glass-highlight', '#glass-clear'], rim: '#glass-rim' },
      activePill: { fill: '#pill-fill', sheen: ['#pill-sheen', '#pill-clear'], rim: '#pill-rim' },
    },
  }),
}));

jest.mock('@/shared/design/theme', () => ({
  Fonts: { outfit: { medium: 'Outfit-Medium' } },
}));

jest.mock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({ colors: {}, mode: 'dark' }),
}));

jest.mock('@/apps/dreamer/core/AnalysisActivityContext', () => ({
  useAnalysisActivity: () => ({ activeAnalysis: mockActiveAnalysis, lastAnalysisOutcome: null }),
}));

jest.mock('@/shared/i18n/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

afterEach(() => {
  cleanup();
  mockPlatformOS = 'web';
  mockWindowWidth = 390;
  mockWindowHeight = 844;
  mockFontScale = 1;
  mockActiveAnalysis = null;
  mockMeasureBar = undefined;
  mockDismissTo.mockClear();
});

const barBox = (testID: string) =>
  JSON.parse(
    screen.getByTestId(testID).parentElement?.parentElement?.getAttribute('data-native-style') ?? '{}'
  ) as { height?: number; start?: number; end?: number };
const centerBox = (testID: string) =>
  JSON.parse(
    screen.getByTestId(testID).querySelector('div')?.getAttribute('data-native-style') ?? '{}'
  ) as { width?: number; height?: number };
const barLabels = () =>
  Array.from(screen.getByTestId(TID.Tab.AddDream).parentElement?.querySelectorAll('span') ?? []).filter(
    (node) => node.textContent
  );

describe('NoctaliaBottomNav', () => {
  it('reserves the same space when a transparent Android status bar shifts layout coordinates', () => {
    mockPlatformOS = 'android';
    const report = jest.fn();
    render(<NoctaliaBottomNav activeKey="addDream" onBarHeightChange={report} />);
    for (const y of [710, 758]) {
      mockMeasureBar?.({ nativeEvent: { layout: { height: 82, y } } });
    }
    // Measured height, bottom gap and raised capture action.
    expect(report.mock.calls).toEqual([[112], [112]]);
  });

  it('stays available on a wide Android window', () => {
    mockPlatformOS = 'android';
    mockWindowWidth = 1280;

    render(<NoctaliaBottomNav activeKey="addDream" />);

    const addDreamTab = screen.getByTestId(TID.Tab.AddDream);
    expect(addDreamTab).toBeTruthy();
    // Bounded to 640 points and centered: five tabs, not a ruler across the window.
    expect(addDreamTab.parentElement?.parentElement?.getAttribute('data-native-style')).toContain('"start":320');
    expect(addDreamTab.parentElement?.parentElement?.getAttribute('data-native-style')).toContain('"end":320');
  });

  it('remains hidden on desktop Web', () => {
    mockPlatformOS = 'web';
    mockWindowWidth = 1280;

    render(<NoctaliaBottomNav activeKey="addDream" />);

    expect(screen.queryByTestId(TID.Tab.AddDream)).toBeNull();
  });

  it('remains available on narrow Web windows', () => {
    mockPlatformOS = 'web';
    mockWindowWidth = 390;

    render(<NoctaliaBottomNav activeKey="addDream" />);

    expect(screen.getByTestId(TID.Tab.AddDream)).toBeTruthy();
  });

  it.each([361, 375, 390, 399, 400, 430])('applies shared label sizing to all five destinations at %i dp', (width) => {
    mockWindowWidth = width;
    render(<NoctaliaBottomNav activeKey="addDream" />);

    const labels = barLabels();
    expect(labels).toHaveLength(5);
    labels.forEach((label) => {
      const style = JSON.parse(label.getAttribute('data-native-style') ?? '{}');
      // Phone bars read 12-point labels; only narrow and short landscape bars drop to 11.
      expect(style.fontSize).toBe(12);
      expect(label.getAttribute('data-number-of-lines')).toBe('1');
    });
    const margin = 8;
    expect(barBox(TID.Tab.AddDream)).toMatchObject({ start: margin, end: margin, height: 86 });
  });

  // Android cannot shrink a label to fit with a floor, so where a full name may overflow
  // at 12 points it shows the short one instead of cutting the full one with an ellipsis.
  it.each([
    { os: 'android' as const, width: 375, fontScale: 1, compact: true },
    { os: 'android' as const, width: 412, fontScale: 1.15, compact: true },
    { os: 'android' as const, width: 412, fontScale: 1, compact: false },
    { os: 'web' as const, width: 375, fontScale: 1.15, compact: false },
  ])('uses $os short tab names at $width dp and text scale $fontScale: $compact', ({ os, width, fontScale, compact }) => {
    mockPlatformOS = os;
    mockWindowWidth = width;
    mockFontScale = fontScale;
    render(<NoctaliaBottomNav activeKey="addDream" />);

    const labels = barLabels().map((label) => label.textContent);
    expect(labels).toContain(compact ? 'nav.home_compact' : 'nav.home');
    expect(labels).toContain(compact ? 'nav.stats_compact' : 'nav.stats');
  });

  it('tells screen readers what the selected Capture tab does, and only there', () => {
    const onCapturePress = jest.fn();
    const view = render(<NoctaliaBottomNav activeKey="addDream" onCapturePress={onCapturePress} capturePressHint="Couper le micro" />);
    const capture = screen.getByTestId(TID.Tab.AddDream);
    expect(capture.getAttribute('aria-description')).toBe('Couper le micro');
    fireEvent.click(capture);
    expect(onCapturePress).toHaveBeenCalledTimes(1);
    view.rerender(<NoctaliaBottomNav activeKey="home" onCapturePress={onCapturePress} capturePressHint="Couper le micro" />);
    expect(screen.getByTestId(TID.Tab.AddDream).getAttribute('aria-description')).toBeNull();
  });

  it('keeps the capture label stable when another tab is active', () => {
    render(<NoctaliaBottomNav activeKey="home" />);

    const captureTab = screen.getByTestId(TID.Tab.AddDream);
    expect(captureTab.textContent).toBe('nav.capture_dream');
    expect(captureTab.getAttribute('aria-label')).toBe('nav.capture_dream_accessibility');
  });

  it('renders five tabs, keeps Capture third, and keeps settings out of the bar', () => {
    render(<NoctaliaBottomNav activeKey="home" />);

    expect(screen.getByTestId(TID.Tab.Home)).toBeTruthy();
    expect(screen.getByTestId(TID.Tab.Journal)).toBeTruthy();
    expect(screen.getByTestId(TID.Tab.AddDream)).toBeTruthy();
    expect(screen.getByTestId(TID.Tab.Stats)).toBeTruthy();
    expect(screen.getByTestId(TID.Tab.Explore)).toBeTruthy();
    expect(screen.queryByTestId(TID.Tab.Settings)).toBeNull();
    expect([
      screen.getByText(/^nav\.home(?:_compact)?$/),
      screen.getByText('nav.journal'),
      screen.getByText(/^nav\.capture_dream(?:_compact)?$/),
      screen.getByText(/^nav\.stats(?:_compact)?$/),
      screen.getByText(/^nav\.explore(?:_compact)?$/),
    ]).toHaveLength(5);
    expect(screen.queryByText('nav.settings')).toBeNull();
  });

  it('opens the nested Explorer tab from Capture so resource back navigation returns there', () => {
    render(<NoctaliaBottomNav activeKey="addDream" />);

    fireEvent.click(screen.getByTestId(TID.Tab.Explore));

    expect(mockDismissTo).toHaveBeenCalledWith('/(tabs)/explore');
  });

  it('keeps compact labels visible on one line at 320 dp with default text scale', () => {
    mockPlatformOS = 'android';
    mockWindowWidth = 320;
    mockWindowHeight = 640;
    mockFontScale = 1;

    render(<NoctaliaBottomNav activeKey="addDream" />);

    const box = barBox(TID.Tab.AddDream);
    const center = centerBox(TID.Tab.AddDream);
    const labels = barLabels();
    const barClass = screen.getByTestId(TID.Tab.AddDream).parentElement?.parentElement?.getAttribute('data-native-class');

    expect(box.start).toBe(8);
    expect(box.end).toBe(8);
    expect(box.height).toBe(86);
    expect(barClass).toContain('px-1');
    expect(center.width).toBeCloseTo(58.8, 1);
    // Capture sits in the bar row like the other tabs: every cell fills the bar's height so
    // the active tab's background can, rather than Capture having a lifted fixed height.
    expect(center.height).toBe('100%');
    expect(screen.queryByTestId(TID.Tab.Settings)).toBeNull();
    expect(labels).toHaveLength(5);
    labels.forEach((label) => {
      expect(label.getAttribute('data-number-of-lines')).toBe('1');
      expect(label.getAttribute('data-accessible')).toBe('false');
      expect(label.getAttribute('data-native-class')).toContain('text-[11px]');
    });
  });

  it('keeps five accessible destinations at large text', () => {
    mockPlatformOS = 'android';
    mockWindowWidth = 320;
    mockWindowHeight = 640;
    mockFontScale = 2;

    render(<NoctaliaBottomNav activeKey="addDream" />);

    const center = centerBox(TID.Tab.AddDream);
    const labels = barLabels();

    expect(center.width).toBe(56.8);
    expect(labels).toHaveLength(5);
    [TID.Tab.Home, TID.Tab.Journal, TID.Tab.AddDream, TID.Tab.Stats, TID.Tab.Explore]
      .forEach((testID) => expect(screen.getByTestId(testID).getAttribute('role')).toBe('tab'));
    expect(screen.getByTestId(TID.Tab.Explore).getAttribute('aria-label')).toBe('nav.explore');
    expect(screen.getByTestId(TID.Tab.AddDream).getAttribute('aria-label')).toBe('nav.capture_dream_accessibility');
    expect(screen.getByTestId(TID.Tab.AddDream).getAttribute('aria-selected')).toBe('true');
  });

  it.each([320, 360, 434])('keeps all five actions in reading order in one row with Capture centered at %i dp', (width) => {
    mockPlatformOS = 'android';
    mockWindowWidth = width;
    for (const scale of [1, 1.5, 2]) {
      mockFontScale = scale;
      const view = render(<NoctaliaBottomNav activeKey="addDream" />);
      const tabs = screen.getAllByRole('tab');
      expect(tabs.map((tab) => tab.getAttribute('data-testid'))).toEqual([
        TID.Tab.Home, TID.Tab.Journal, TID.Tab.AddDream, TID.Tab.Stats, TID.Tab.Explore,
      ]);
      const frames = tabs.map((tab) => JSON.parse(tab.getAttribute('data-native-style') ?? '{}'));
      expect(frames.every((frame) => frame?.position === undefined)).toBe(true);
      fireEvent.click(tabs[4]);
      expect(mockDismissTo).toHaveBeenLastCalledWith('/(tabs)/explore');
      view.unmount();
    }
  });

  it('keeps compact landscape actions available at large text', () => {
    mockPlatformOS = 'android';
    mockWindowWidth = 915;
    mockWindowHeight = 412;
    mockFontScale = 2;

    render(<NoctaliaBottomNav activeKey="addDream" />);

    const center = centerBox(TID.Tab.AddDream);
    const labels = barLabels();

    // A fifth of the bar, now bounded to 640 points on a phone on its side.
    expect(center.width).toBeCloseTo(122.4, 2);
    expect(labels).toHaveLength(5);
    expect(screen.getByText(/^nav\.capture_dream(?:_compact)?$/).getAttribute('data-number-of-lines')).toBe('1');
  });

  it.each([[640, 320], [915, 412]])('preserves five logical actions around centered Capture at %i by %i dp', (width, height) => {
    mockPlatformOS = 'android';
    mockWindowWidth = width;
    mockWindowHeight = height;
    for (const scale of [1, 1.5, 2]) {
      mockFontScale = scale;
      const view = render(<NoctaliaBottomNav activeKey="addDream" />);
      const tabs = screen.getAllByRole('tab');
      expect(tabs.map((tab) => tab.getAttribute('data-testid'))).toEqual([
        TID.Tab.Home, TID.Tab.Journal, TID.Tab.AddDream, TID.Tab.Stats, TID.Tab.Explore,
      ]);
      const frames = tabs.map((tab) => JSON.parse(tab.getAttribute('data-native-style') ?? '{}'));
      expect(frames.every((frame) => frame?.position === undefined)).toBe(true);
      expect(tabs[2].getAttribute('aria-selected')).toBe('true');
      view.unmount();
    }
  });

  it('widens the center action and margins on a 390 dp phone without growing the bar', () => {
    mockPlatformOS = 'android';
    mockWindowWidth = 390;

    render(<NoctaliaBottomNav activeKey="addDream" />);

    const box = barBox(TID.Tab.AddDream);
    const center = centerBox(TID.Tab.AddDream);
    const barClass = screen.getByTestId(TID.Tab.AddDream).parentElement?.parentElement?.getAttribute('data-native-class');
    const centerLabel = Array.from(screen.getByTestId(TID.Tab.AddDream).querySelectorAll('span')).find(
      (element) => element.textContent === 'nav.capture_dream'
    );

    expect(box.start).toBe(8);
    expect(box.end).toBe(8);
    expect(barClass).toContain('px-2');
    expect(center.width).toBeCloseTo(71.2, 1);
    // Capture sits in the bar row like the other tabs: every cell fills the bar's height so
    // the active tab's background can, rather than Capture having a lifted fixed height.
    expect(center.height).toBe('100%');
    expect(centerLabel?.getAttribute('data-native-class')).toContain('text-caption');
    expect(centerLabel?.getAttribute('data-accessible')).toBe('false');
    expect(box.height).toBe(86);
    expect(centerLabel?.getAttribute('data-number-of-lines')).toBe('1');
  });

  it('mirrors the selected tab on the web DOM and keeps Capture unselected when idle', () => {
    render(<NoctaliaBottomNav activeKey="home" />);

    expect(screen.getByTestId(TID.Tab.Home).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId(TID.Tab.AddDream).getAttribute('aria-selected')).toBe('false');
    expect(screen.getByTestId(TID.Tab.Explore).getAttribute('aria-selected')).toBe('false');
  });

  it('marks Capture selected only when really active', () => {
    const view = render(<NoctaliaBottomNav activeKey="addDream" />);
    expect(screen.getByTestId(TID.Tab.AddDream).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId(TID.Tab.Home).getAttribute('aria-selected')).toBe('false');
    view.unmount();
  });

  it('mirrors the analysis busy state on Capture and clears it when idle', () => {
    mockActiveAnalysis = { dreamId: 7 };
    const busy = render(<NoctaliaBottomNav activeKey="addDream" />);
    expect(screen.getByTestId(TID.Tab.AddDream).getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByTestId('nav-analysis-busy')).toBeTruthy();
    busy.unmount();
    cleanup();

    mockActiveAnalysis = null;
    render(<NoctaliaBottomNav activeKey="addDream" />);
    // No analysis: product passes Boolean(null) = false, so the DOM carries
    // an explicit "false" rather than no attribute. Non-capture tabs stay null.
    expect(screen.getByTestId(TID.Tab.AddDream).getAttribute('aria-busy')).toBe('false');
    expect(screen.getByTestId(TID.Tab.Home).getAttribute('aria-busy')).toBeNull();
    expect(screen.queryByTestId('nav-analysis-busy')).toBeNull();
  });
});
