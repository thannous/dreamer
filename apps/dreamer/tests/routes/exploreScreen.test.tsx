/* @jest-environment jsdom */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { TID } from '@/shared/platform/testIDs';

const mockAccessibilityFocus = jest.fn();
const mockAccessibilityAnnouncement = jest.fn();
const mockWindowListeners = new Map<string, () => void>();
let mockPlatformOS: 'android' | 'ios' | 'web' = 'android';
let mockWindowWidth = 390;
let mockWindowHeight = 844;
let mockFontScale = 1;
let mockBottomInset = 0;
let mockTopInset = 24;
let mockInSideColumn = false;
let mockSleepSoundsAvailable = false;
const mockPush = jest.fn();
const mockSaveRitualPreference = jest.fn(async (_id: string): Promise<void> => undefined);
const mockGetRitualPreference = jest.fn(async (): Promise<unknown> => 'starter');
let capturedFocusCallback: (() => void | (() => void)) | undefined;
let mockFocusCleanups: ((() => void) | void)[] = [];

jest.mock('react-native', () => {
  const React = require('react');
  return {
    AccessibilityInfo: { sendAccessibilityEvent: mockAccessibilityFocus, announceForAccessibility: mockAccessibilityAnnouncement },
    AppState: { addEventListener: (event: string, callback: () => void) => {
      mockWindowListeners.set(event, callback);
      return { remove: () => mockWindowListeners.delete(event) };
    } },
    Image: () => <span />,
    Modal: ({ children, onRequestClose }: any) => <div role="dialog"><button data-testid="sheet-dismiss" onClick={onRequestClose}>Dismiss</button>{children}</div>,
    Platform: {
      get OS() {
        return mockPlatformOS;
      },
    },
    StyleSheet: { create: (d: Record<string, unknown>) => d, flatten: (s: unknown) => s },
    Pressable: React.forwardRef(function MockPressable({ children, onPress, testID, accessibilityLabel, accessibilityRole, accessibilityState, disabled }: any, ref: any) { return (
      <button
        ref={ref}
        aria-label={accessibilityLabel}
        aria-checked={accessibilityState?.checked}
        disabled={disabled}
        data-testid={testID}
        onClick={onPress}
        role={accessibilityRole}
        type="button"
      >
        {typeof children === 'function' ? children({ pressed: false }) : children}
      </button>
    ); }),
    ScrollView: ({ children, style, contentContainerStyle, contentInsetAdjustmentBehavior }: any) => (
      <div data-testid="explorer-scroll" data-native-style={JSON.stringify(style ?? {})}
        data-content-style={JSON.stringify(contentContainerStyle)} data-inset-behavior={contentInsetAdjustmentBehavior}>
        {children}
      </div>
    ),
    Text: ({ children }: any) => <span>{children}</span>,
    View: ({ children, testID }: any) => <div data-testid={testID}>{children}</div>,
    useWindowDimensions: () => ({
      width: mockWindowWidth,
      height: mockWindowHeight,
      scale: 1,
      fontScale: mockFontScale,
    }),
  };
});

jest.mock('expo-router', () => ({
  router: { push: (...args: any[]) => mockPush(...args) },
  useFocusEffect: (callback: () => void | (() => void)) => {
    capturedFocusCallback = callback;
    const React = require('react');
    React.useEffect(() => {
      const cleanup = callback();
      mockFocusCleanups.push(cleanup);
      return () => {
        if (typeof cleanup === 'function') cleanup();
      };
    }, [callback]);
  },
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: mockTopInset, right: 0, bottom: mockBottomInset, left: 0 }),
}));

jest.mock('@/apps/dreamer/core/ui/NoctaliaScreenHeader', () => ({
  NoctaliaScreenHeader: ({ actions, titleKey, subtitle }: any) => (
    <div data-testid="explorer-header">
      <span>{titleKey}</span>
      {subtitle ? <span>{subtitle}</span> : null}
      {actions?.map((action: any) => (
        <button
          aria-label={action.accessibilityLabel}
          data-testid={action.testID}
          key={action.testID}
          onClick={action.onPress}
          type="button"
        />
      ))}
    </div>
  ),
}));

// The collection's door has its own journey; here it only takes its place in the list.
jest.mock('@/apps/dreamer/features/badges/CollectionEntry', () => ({
  COLLECTION_ROUTE: '/collection',
  CollectionFan: () => null,
  useCollectionEntrySummary: () => 'collection.summary',
}));
jest.mock('@/apps/dreamer/features/journal/ui/JournalPaper', () => ({ JournalPaper: () => null }));
jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ testID }: any) => <div data-testid={testID} />,
}));
jest.mock('expo-image', () => ({ Image: ({ source, testID, style }: any) => <span data-testid={testID} data-source={source} data-size={style?.height} /> }));

jest.mock('@/shared/ui/ScreenContainer', () => ({
  ScreenContainer: ({ children }: any) => <div>{children}</div>,
}));

jest.mock('@/shared/ui/DreamerBackground', () => ({
  DreamerArtworkWindow: () => null, DreamerBackground: () => null,
}));

jest.mock('@/shared/ui/icon-symbol', () => ({
  IconSymbol: () => <span />,
}));

jest.mock('@/shared/design/noctaliaDesign', () => ({
  getNoctaliaDesignTokens: () => ({
    accent: { text: '#accent' },
    surface: { border: '#border', raised: '#raised' },
    text: { secondary: '#muted' },
  }),
}));

jest.mock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({ colors: {}, mode: 'dark' }),
}));

jest.mock('@/shared/i18n/useTranslation', () => ({
  useTranslation: () => ({
    currentLang: 'fr',
    t: (key: string, params?: Record<string, string>) =>
      params?.ritual ? `${key}:${params.ritual}` : key,
  }),
}));

jest.mock('@/apps/dreamer/features/sleep-sounds/feature', () => ({
  isSleepSoundsAvailable: () => mockSleepSoundsAvailable,
}));

jest.mock('@/apps/dreamer/core/preferences', () => ({
  saveRitualPreference: (id: string) => mockSaveRitualPreference(id),
  getRitualPreference: (...args: unknown[]) => (mockGetRitualPreference as any)(...args),
}));

jest.mock('@/apps/dreamer/core/navigation/SideColumnTabBarContext', () => ({ useTabBarInSideColumn: () => mockInSideColumn }));

const { default: ExploreScreen, getExploreCards } = require('@/app/(tabs)/explore');
const { getTabPaintingRise } = require('@/apps/dreamer/features/journal/ui/JournalTabHeader');
const { getBottomNavigationLayout } = require('@/shared/design/layout');

afterEach(() => {
  cleanup();
  mockWindowListeners.clear();
  jest.useRealTimers();
  jest.restoreAllMocks();
  jest.clearAllMocks();
  mockPlatformOS = 'android';
  mockWindowWidth = 390;
  mockWindowHeight = 844;
  mockFontScale = 1;
  mockBottomInset = 0;
  mockTopInset = 24;
  mockInSideColumn = false;
  mockSleepSoundsAvailable = false;
  capturedFocusCallback = undefined;
  mockFocusCleanups = [];
  mockSaveRitualPreference.mockReset();
  mockSaveRitualPreference.mockResolvedValue(undefined);
  mockGetRitualPreference.mockReset();
  mockGetRitualPreference.mockResolvedValue('starter');
});

describe('ExploreScreen', () => {
  it('keeps the first ritual action above raised Capture on a portrait iPhone with all five entries', async () => {
    mockPlatformOS = 'ios';
    mockWindowWidth = 402;
    mockWindowHeight = 874;
    mockTopInset = 62;
    mockBottomInset = 34;
    mockSleepSoundsAvailable = true;
    render(<ExploreScreen />);
    await screen.findByText('explore.ritual.open:inspiration.ritual.variant.starter');
    const art = screen.getAllByTestId(/\.art$/);
    expect(art).toHaveLength(5);
    // Four single-line descriptions and one wrapped French description (29 + 4 + 42).
    const rows = art.reduce((height, image, i) =>
      height + Math.max(i === 3 ? 75 : 54, Number(image.dataset.size)) + 8, 0);
    const actionBottom = mockTopInset + 156 + rows + 4 * 17 + 16 + 52;
    const nav = getBottomNavigationLayout(mockWindowWidth, mockWindowHeight, mockFontScale);
    const { getCaptureOverhang } = require('@/apps/dreamer/core/navigation/tabBarMetrics');
    expect(actionBottom).toBeLessThanOrEqual(mockWindowHeight - mockBottomInset - nav.barHeight - getCaptureOverhang(nav));
  });

  it('scrolls to the bottom safe area when the navigation stands in the iPhone Duo side column', async () => {
    mockPlatformOS = 'ios';
    mockInSideColumn = true;
    mockBottomInset = 34;
    mockWindowWidth = 382;
    mockWindowHeight = 678;
    render(<ExploreScreen />);
    await screen.findByText('explore.ritual.open:inspiration.ritual.variant.starter');

    const { ThemeLayout } = require('@/shared/design/journalTheme');
    const content = JSON.parse(screen.getByTestId('explorer-scroll').getAttribute('data-content-style') ?? '{}');
    expect(content.paddingBottom).toBe(34 + ThemeLayout.spacing.lg);
  });

  it.each([[640, 320], [915, 412]])('scrolls the header with resources, as on Today, at %i by %i dp', async (width: number, height: number) => {
    mockGetRitualPreference.mockResolvedValue('memory');
    mockBottomInset = 24;
    const view = render(<ExploreScreen />);
    await screen.findByText('explore.ritual.open:inspiration.ritual.variant.memory');
    for (const fontScale of [1, 1.5, 2]) {
      mockWindowWidth = width;
      mockWindowHeight = height;
      mockFontScale = fontScale;
      view.rerender(<ExploreScreen />);
      const scroll = screen.getByTestId('explorer-scroll');
      const header = screen.getByTestId('explorer-header');
      const settings = screen.getByTestId(TID.Button.HeaderExploreSettings);
      expect(screen.getAllByTestId('explorer-header')).toHaveLength(1);
      expect(screen.getAllByTestId(TID.Button.HeaderExploreSettings)).toHaveLength(1);
      expect(scroll.contains(header)).toBe(true);
      expect(scroll.contains(screen.getByTestId(TID.Button.ExplorerSymbols))).toBe(true);
      const style = JSON.parse(scroll.getAttribute('data-native-style') ?? '{}');
      const content = JSON.parse(scroll.getAttribute('data-content-style') ?? '{}');
      const clearance = getBottomNavigationLayout(width, height, fontScale).barHeight + 24;
      if (fontScale >= 1.3) {
        expect(style.marginBottom).toBe(clearance);
        expect(height - style.marginBottom).toBeGreaterThanOrEqual(120);
        expect(content.paddingBottom).toBeLessThan(clearance);
        expect(scroll.getAttribute('data-inset-behavior')).toBe('never');
      } else {
        expect(style.marginBottom).toBeUndefined();
        expect(content.paddingBottom).toBeGreaterThan(clearance);
      }
      fireEvent.click(settings);
      expect(mockPush).toHaveBeenLastCalledWith('/settings');
      fireEvent.click(screen.getByTestId(TID.Button.ExplorerRitual));
      expect(mockPush).toHaveBeenLastCalledWith('/ritual/memory');

      mockWindowWidth = height;
      mockWindowHeight = width;
      view.rerender(<ExploreScreen />);
      expect(screen.getByTestId('explorer-scroll').contains(screen.getByTestId('explorer-header'))).toBe(true);
      expect(screen.getAllByTestId(TID.Button.HeaderExploreSettings)).toHaveLength(1);
      expect(screen.getByText('explore.ritual.open:inspiration.ritual.variant.memory')).toBeTruthy();
      expect(mockGetRitualPreference).toHaveBeenCalledTimes(1);
    }
  });

  it('lays its entries out as cards on a tablet and keeps the list on a phone on its side', async () => {
    mockPlatformOS = 'ios';
    mockSleepSoundsAvailable = true;
    mockWindowWidth = 834;
    mockWindowHeight = 1210;
    const view = render(<ExploreScreen />);
    await screen.findByText('explore.ritual.open:inspiration.ritual.variant.starter');
    const sizes = () => screen.getAllByTestId(/\.art$/).map(image => Number(image.dataset.size));
    for (const [width, height] of [[834, 1210], [1210, 834]]) {
      mockWindowWidth = width;
      mockWindowHeight = height;
      view.rerender(<ExploreScreen />);
      expect(screen.queryByTestId('explore.section.separator')).toBeNull();
      expect(sizes()).toHaveLength(5);
      expect(new Set(sizes()).size).toBe(1);
      expect(sizes()[0]).toBeGreaterThan(140);
      expect(screen.getByTestId('explore.ritual').contains(screen.getByTestId(TID.Button.ExplorerRitual))).toBe(true);
    }
    mockWindowWidth = 915;
    mockWindowHeight = 412;
    view.rerender(<ExploreScreen />);
    expect(screen.getAllByTestId('explore.section.separator')).toHaveLength(4);
    expect(sizes()[0]).toBeLessThanOrEqual(100);
  });

  it('fills the last row of cards with the ritual', () => {
    const cards = (entries: number, columns: number) => getExploreCards({ width: 1066, height: 560, entries, columns });
    expect([cards(4, 2), cards(5, 2), cards(4, 3), cards(5, 3)].map(({ ritualColumns }) => ritualColumns)).toEqual([1, 2, 3, 2]);
    const { cardWidth, paintingHeight } = cards(5, 3);
    expect(cardWidth * 3 + 48).toBeLessThanOrEqual(1066);
    expect(paintingHeight).toBeLessThan(cardWidth);
  });

  it('opens the header painting on tablets only, and less on their side', () => {
    expect([[402, 874], [915, 412]].map(([width, height]) => getTabPaintingRise(width, height))).toEqual([0, 0]);
    const [upright, onItsSide] = [getTabPaintingRise(834, 1210), getTabPaintingRise(1114, 834)];
    expect(onItsSide).toBeGreaterThan(0);
    expect(onItsSide).toBeLessThan(upright);
  });

  it('links the collection, symbols and guides and separates each entry from the next', async () => {
    render(<ExploreScreen />);
    expect(await screen.findByText('explore.title')).toBeTruthy();
    expect(screen.getByTestId(TID.Button.ExplorerSymbols)).toBeTruthy();
    expect(screen.getByTestId(TID.Button.ExplorerGuides)).toBeTruthy();
    expect(screen.getByTestId(TID.Button.ExplorerRitual)).toBeTruthy();

    expect(screen.getAllByTestId('explore.section.separator')).toHaveLength(3);
    const collection = screen.getByTestId('btn.explore.collection');
    expect(collection.getAttribute('aria-label')).toBe('badges.title. collection.summary');
    fireEvent.click(collection);
    expect(mockPush).toHaveBeenCalledWith('/collection');
    fireEvent.click(screen.getByTestId(TID.Button.ExplorerSymbols));
    expect(mockPush).toHaveBeenCalledWith('/symbol-dictionary');
    fireEvent.click(screen.getByTestId(TID.Button.ExplorerGuides));
    expect(mockPush).toHaveBeenCalledWith('/dream-guides');
  });

  it('routes the ritual card to the stored preference', async () => {
    mockGetRitualPreference.mockResolvedValue('memory');
    render(<ExploreScreen />);
    await waitFor(() => expect(mockGetRitualPreference).toHaveBeenCalled());
    await screen.findByText('explore.ritual.open:inspiration.ritual.variant.memory');

    fireEvent.click(screen.getByTestId(TID.Button.ExplorerRitual));
    expect(mockPush).toHaveBeenCalledWith('/ritual/memory');
  });

  it('falls back to the starter ritual when a refocused preference is unknown', async () => {
    mockGetRitualPreference.mockResolvedValue('memory');
    render(<ExploreScreen />);
    await screen.findByText('explore.ritual.open:inspiration.ritual.variant.memory');

    mockGetRitualPreference.mockResolvedValue('unknown-ritual');
    await act(async () => {
      capturedFocusCallback?.();
    });
    await screen.findByText('explore.ritual.open:inspiration.ritual.variant.starter');

    fireEvent.click(screen.getByTestId(TID.Button.ExplorerRitual));
    expect(mockPush).toHaveBeenCalledWith('/ritual/starter');
  });

  it('falls back to the starter ritual when a refocused preference read fails', async () => {
    mockGetRitualPreference.mockResolvedValue('memory');
    render(<ExploreScreen />);
    await screen.findByText('explore.ritual.open:inspiration.ritual.variant.memory');

    mockGetRitualPreference.mockRejectedValue(new Error('storage unavailable'));
    await act(async () => {
      capturedFocusCallback?.();
    });
    await screen.findByText('explore.ritual.open:inspiration.ritual.variant.starter');

    fireEvent.click(screen.getByTestId(TID.Button.ExplorerRitual));
    expect(mockPush).toHaveBeenCalledWith('/ritual/starter');
  });

  it('reloads the ritual preference when the screen refocuses', async () => {
    mockGetRitualPreference.mockResolvedValue('starter');
    render(<ExploreScreen />);
    await waitFor(() => expect(mockGetRitualPreference).toHaveBeenCalledTimes(1));

    mockGetRitualPreference.mockResolvedValue('lucid');
    await act(async () => {
      capturedFocusCallback?.();
    });
    await screen.findByText('explore.ritual.open:inspiration.ritual.variant.lucid');

    fireEvent.click(screen.getByTestId(TID.Button.ExplorerRitual));
    expect(mockPush).toHaveBeenCalledWith('/ritual/lucid');
  });

  it('ignores a stale preference resolution that lands after a refocus', async () => {
    let resolveStale!: (value: unknown) => void;
    mockGetRitualPreference.mockImplementationOnce(
      () =>
        new Promise<unknown>((resolve) => {
          resolveStale = resolve;
        })
    );
    mockGetRitualPreference.mockResolvedValue('lucid');
    render(<ExploreScreen />);
    await waitFor(() => expect(mockGetRitualPreference).toHaveBeenCalledTimes(1));

    // Blur: run the mounted effect cleanup so its pending read is disarmed.
    await act(async () => {
      const cleanup = mockFocusCleanups.pop();
      if (typeof cleanup === 'function') cleanup();
    });
    // Refocus: a fresh read resolves to lucid.
    await act(async () => {
      capturedFocusCallback?.();
    });
    await screen.findByText('explore.ritual.open:inspiration.ritual.variant.lucid');

    // The stale first read resolves late and must not overwrite the latest ritual.
    await act(async () => {
      resolveStale('memory');
    });
    expect(
      screen.getByText('explore.ritual.open:inspiration.ritual.variant.lucid')
    ).toBeTruthy();

    fireEvent.click(screen.getByTestId(TID.Button.ExplorerRitual));
    expect(mockPush).toHaveBeenCalledWith('/ritual/lucid');
  });

  it('shows the sleep sounds card only when the feature is available', async () => {
    mockSleepSoundsAvailable = false;
    const hidden = render(<ExploreScreen />);
    await screen.findByText('explore.title');
    expect(screen.queryByTestId(TID.Button.ExplorerSleepSounds)).toBeNull();
    hidden.unmount();
    cleanup();

    mockSleepSoundsAvailable = true;
    render(<ExploreScreen />);
    const entry = await screen.findByTestId(TID.Button.ExplorerSleepSounds);
    expect(screen.getAllByTestId('explore.section.separator')).toHaveLength(4);
    expect(entry.textContent).toContain('Ambiances du soir');
    expect(screen.getByTestId(TID.Button.ExplorerSleepSounds + '.art').getAttribute('data-source')).toBe(String(require('@/assets/images/dreamer/discover/sleep-v2.webp')));
    fireEvent.click(entry);
    expect(mockPush).toHaveBeenCalledWith('/sleep-sounds');
  });

  it('routes the header action to settings', async () => {
    render(<ExploreScreen />);
    const settings = await screen.findByTestId(TID.Button.HeaderExploreSettings);
    fireEvent.click(settings);
    expect(mockPush).toHaveBeenCalledWith('/settings');
  });
});


describe('Explorer ritual picker', () => {
  async function openPicker() {
    render(<ExploreScreen />);
    await screen.findByText('explore.ritual.open:inspiration.ritual.variant.starter');
    fireEvent.click(screen.getByTestId('explorer-change-ritual'));
  }

  it('announces each changed Android draft once without claiming it is saved', async () => {
    await openPicker();
    expect(mockAccessibilityAnnouncement).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getByTestId('ritual-choice-memory')));
    expect(mockAccessibilityAnnouncement).toHaveBeenCalledWith(
      'explore.ritual.selection_announcement:inspiration.ritual.variant.memory',
    );
    expect(mockSaveRitualPreference).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getByTestId('ritual-choice-memory')));
    expect(mockAccessibilityAnnouncement).toHaveBeenCalledTimes(1);
    await act(async () => fireEvent.click(screen.getByTestId('ritual-choice-lucid')));
    expect(mockAccessibilityAnnouncement).toHaveBeenCalledTimes(2);
    await act(async () => fireEvent.click(screen.getByTestId('ritual-picker-close')));
    await act(async () => fireEvent.click(screen.getByTestId('explorer-change-ritual')));
    expect(mockAccessibilityAnnouncement).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('ritual-choice-starter').getAttribute('aria-checked')).toBe('true');
  });

  it.each(['ios', 'web'] as const)('leaves native radio announcements alone on %s', async (platform: 'ios' | 'web') => {
    mockPlatformOS = platform;
    await openPicker();
    await act(async () => fireEvent.click(screen.getByTestId('ritual-choice-memory')));
    expect(mockAccessibilityAnnouncement).not.toHaveBeenCalled();
  });

  it('keeps draft selection private until confirmation and discards dismissal', async () => {
    await openPicker();
    fireEvent.click(screen.getByTestId('ritual-choice-memory'));
    expect(mockSaveRitualPreference).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss ritual-picker' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByTestId(TID.Button.ExplorerRitual));
    expect(mockPush).toHaveBeenLastCalledWith('/ritual/starter');
    fireEvent.click(screen.getByTestId('explorer-change-ritual'));
    expect(screen.getByTestId('ritual-choice-starter').getAttribute('aria-checked')).toBe('true');
  });

  it('saves the choice once and opens the newly selected ritual', async () => {
    let finish!: () => void;
    mockSaveRitualPreference.mockImplementation(() => new Promise<void>(resolve => { finish = resolve; }));
    await openPicker();
    fireEvent.click(screen.getByTestId('ritual-choice-memory'));
    fireEvent.click(screen.getByTestId('ritual-picker-confirm'));
    fireEvent.click(screen.getByTestId('ritual-picker-confirm'));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss ritual-picker' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(mockSaveRitualPreference).toHaveBeenCalledTimes(1);
    expect(mockSaveRitualPreference).toHaveBeenCalledWith('memory');
    await act(async () => finish());
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByTestId(TID.Button.ExplorerRitual));
    expect(mockPush).toHaveBeenLastCalledWith('/ritual/memory');
  });

  it('keeps the old preference on save failure and permits retry', async () => {
    mockSaveRitualPreference.mockRejectedValueOnce(new Error('disk failure'));
    await openPicker();
    fireEvent.click(screen.getByTestId('ritual-choice-lucid'));
    fireEvent.click(screen.getByTestId('ritual-picker-confirm'));
    await screen.findByText('explore.ritual.save_error');
    expect(screen.getByText('explore.ritual.open:inspiration.ritual.variant.starter')).toBeTruthy();
    fireEvent.click(screen.getByTestId('ritual-picker-confirm'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(screen.getByTestId(TID.Button.ExplorerRitual));
    expect(mockPush).toHaveBeenLastCalledWith('/ritual/lucid');
  });
});


describe('Explorer native window focus restoration', () => {
  it.each(['cancel', 'confirm'])('waits for the activity and TalkBack after %s, then restores only once', async (action: string) => {
    render(<ExploreScreen />);
    await screen.findByText('explore.ritual.open:inspiration.ritual.variant.starter');
    jest.useFakeTimers();
    await act(async () => fireEvent.click(screen.getByTestId('explorer-change-ritual')));
    await act(async () => mockWindowListeners.get('blur')?.());
    await act(async () => {
      if (action === 'confirm') fireEvent.click(screen.getByTestId('ritual-choice-memory'));
    });
    await act(async () => fireEvent.click(screen.getByTestId(
      action === 'confirm' ? 'ritual-picker-confirm' : 'ritual-picker-close',
    )));
    expect(screen.queryByRole('dialog')).toBeNull();
    await act(async () => jest.advanceTimersByTime(2000));
    expect(mockAccessibilityFocus).not.toHaveBeenCalled();
    await act(async () => mockWindowListeners.get('focus')?.());
    await act(async () => jest.advanceTimersByTime(550));
    expect(mockAccessibilityFocus).not.toHaveBeenCalled();
    await act(async () => jest.advanceTimersByTime(50));
    expect(mockAccessibilityFocus).toHaveBeenCalledTimes(1);
    expect(mockAccessibilityFocus).toHaveBeenCalledWith(
      screen.getByTestId('explorer-change-ritual'), 'focus',
    );
    await act(async () => { mockWindowListeners.get('blur')?.(); });
    await act(async () => { mockWindowListeners.get('focus')?.(); });
    await act(async () => jest.runOnlyPendingTimers());
    expect(mockAccessibilityFocus).toHaveBeenCalledTimes(1);
  });

  it.each(['reopen', 'leave'])('cancels the scheduled TalkBack restoration on %s', async (action: string) => {
    render(<ExploreScreen />);
    await screen.findByText('explore.ritual.open:inspiration.ritual.variant.starter');
    jest.useFakeTimers();
    await act(async () => fireEvent.click(screen.getByTestId('explorer-change-ritual')));
    await act(async () => mockWindowListeners.get('blur')?.());
    await act(async () => fireEvent.click(screen.getByTestId('ritual-picker-close')));
    await act(async () => mockWindowListeners.get('focus')?.());
    await act(async () => jest.advanceTimersByTime(300));
    await act(async () => {
      if (action === 'reopen') fireEvent.click(screen.getByTestId('explorer-change-ritual'));
      else mockFocusCleanups.forEach(cleanup => cleanup?.());
    });
    await act(async () => jest.runOnlyPendingTimers());
    expect(mockAccessibilityFocus).not.toHaveBeenCalled();
  });
});
