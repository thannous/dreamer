import { describe, expect, it } from '@jest/globals';

import {
  COMPACT_TAB_BAR_BOTTOM_INSET,
  COMPACT_TAB_BAR_HEIGHT,
  TAB_BAR_HEIGHT,
  getBottomNavigationLayout,
  getBottomNavigationItemStyle,
  getGridColumns,
  getJournalSpread,
  getRecordingComposerLayout,
  getTabBarHorizontalLayout,
  getWindowClass,
  hasNavigationRail,
  isNarrowBottomNavigation,
  isTabletWindow,
  type WindowClass,
} from '@/shared/design/layout';

describe('getBottomNavigationLayout', () => {
  it.each([320, 361, 375, 390, 399, 400, 430, 768])('sizes portrait labels at %i dp without changing narrow classification', (width: number) => {
    const layout = getBottomNavigationLayout(width, 1024);
    expect(layout.labelFontSize).toBe(width <= 360 ? 11 : 12);
    expect(layout.narrow).toBe(width <= 360);
    expect(layout.labelLines).toBe(1);
    expect(layout.barHeight).toBe(TAB_BAR_HEIGHT);
  });

  it.each([320, 360, 434, 1280])('keeps five equal horizontal cells at %i dp with large text', (width: number) => {
    for (const fontScale of [1, 1.5, 2]) {
      const layout = getBottomNavigationLayout(width, 900, fontScale);
      const frames = [0, 1, 2, 3, 4].map((index) => getBottomNavigationItemStyle(index, layout));
      expect(frames.every((frame) => frame.position === undefined && frame.flex === 1)).toBe(true);
      expect(layout.itemWidth * 5).toBeCloseTo(layout.contentWidth);
      expect(layout.centerActionWidth).toBeLessThan(layout.itemWidth);
      expect(layout.barHeight).toBeLessThan(160);
      expect(layout.contentWidth).toBeLessThanOrEqual(960);
    }
  });

  it('uses the regular navigation size in portrait', () => {
    expect(getBottomNavigationLayout(412, 915)).toMatchObject({
      compact: false,
      narrow: false,
      stackedLabels: false,
      fontScale: 1,
      labelFontSize: 12,
      labelLineHeight: 16,
      labelLines: 1,
      labelHeight: 20,
      barHeight: TAB_BAR_HEIGHT,
      centerActionWidth: 71.6,
      centerActionHeight: 76,
      minimumBottomInset: 14,
    });
  });

  it('uses a compact navigation size on short landscape screens', () => {
    // Compact base: center 56 + 10 = 66, above the 64 compact minimum.
    expect(getBottomNavigationLayout(915, 412)).toMatchObject({
      compact: true,
      narrow: false,
      stackedLabels: false,
      fontScale: 1,
      labelFontSize: 11,
      labelLineHeight: 16,
      labelLines: 1,
      labelHeight: 20,
      barHeight: 66,
      centerActionWidth: 60,
      centerActionHeight: 56,
      minimumBottomInset: COMPACT_TAB_BAR_BOTTOM_INSET,
    });
  });

  it('keeps the regular size on taller landscape windows', () => {
    expect(getBottomNavigationLayout(1200, 700).compact).toBe(false);
  });

  it('uses compact translated labels on one line at narrow default scale', () => {
    expect(getBottomNavigationLayout(320, 640)).toMatchObject({
      compact: false,
      narrow: true,
      stackedLabels: true,
      fontScale: 1,
      labelFontSize: 11,
      labelLineHeight: 16,
      labelLines: 1,
      labelHeight: 20,
      barHeight: 86,
      centerActionWidth: 54.8,
      centerActionHeight: 76,
      minimumBottomInset: 14,
    });
  });

  it.each([[640, 320], [915, 412]])('keeps compact large text in one row at %i by %i dp', (width: number, height: number) => {
    for (const scale of [1, 1.5, 2]) {
      const layout = getBottomNavigationLayout(width, height, scale);
      const frames = [0, 1, 2, 3, 4].map((index) => getBottomNavigationItemStyle(index, layout));
      expect(frames.every((frame) => frame.position === undefined)).toBe(true);
      expect(height - layout.barHeight - 24).toBeGreaterThanOrEqual(120);
    }
  });

  it('stacks labels on narrow screens even at 100% text, otherwise at the large-text threshold', () => {
    expect(getBottomNavigationLayout(320, 640, 1).stackedLabels).toBe(true);
    expect(getBottomNavigationLayout(412, 915, 1).stackedLabels).toBe(false);
    expect(getBottomNavigationLayout(412, 915, 1.29).stackedLabels).toBe(false);
    expect(getBottomNavigationLayout(412, 915, 1.3).stackedLabels).toBe(true);
    expect(getBottomNavigationLayout(412, 915, 2).stackedLabels).toBe(true);
  });

  it('normalizes unsafe font scales instead of shrinking the layout', () => {
    expect(getBottomNavigationLayout(412, 915, 0).fontScale).toBe(1);
    expect(getBottomNavigationLayout(412, 915, NaN).fontScale).toBe(1);
    expect(getBottomNavigationLayout(412, 915, 0.8).fontScale).toBe(1);
  });

  it('derives bar height from content, never below the base', () => {
    for (const [w, h, s] of [[412, 915, 1], [320, 640, 1], [320, 640, 2], [915, 412, 1], [915, 412, 2]] as const) {
      const l = getBottomNavigationLayout(w, h, s);
      expect(l.barHeight).toBeGreaterThanOrEqual(l.compact ? COMPACT_TAB_BAR_HEIGHT : TAB_BAR_HEIGHT);
      expect(l.barHeight).toBeGreaterThanOrEqual(l.centerActionHeight + 10);
    }
  });
});

describe('narrow bottom navigation', () => {
  it.each([
    [320, true],
    [360, true],
    [361, false],
    [390, false],
  ])('classifies %i dp as narrow=%s', (width: number, expected: boolean) => {
    expect(isNarrowBottomNavigation(width)).toBe(expected);
  });

  it('widens the bar on phones below 600 dp while preserving the narrow label breakpoint', () => {
    expect(getTabBarHorizontalLayout(320)).toEqual({ start: 8, end: 8 });
    expect(getTabBarHorizontalLayout(361)).toEqual({ start: 8, end: 8 });
    expect(getTabBarHorizontalLayout(390)).toEqual({ start: 8, end: 8 });
    expect(getTabBarHorizontalLayout(399)).toEqual({ start: 8, end: 8 });
    expect(getTabBarHorizontalLayout(402)).toEqual({ start: 8, end: 8 });
    expect(getTabBarHorizontalLayout(599)).toEqual({ start: 8, end: 8 });
    expect(getTabBarHorizontalLayout(600)).toEqual({ start: 22, end: 22 });
    // The open iPhone Duo on its side, less its status bar column: five tabs, not a ruler.
    expect(getTabBarHorizontalLayout(897)).toEqual({ start: 128.5, end: 128.5 });
    expect(getTabBarHorizontalLayout(1280)).toEqual({ start: 320, end: 320 });
  });
});

describe('getWindowClass', () => {
  it.each([
    [390, 844, 'compact'], // a phone
    [412, 678, 'compact'], // the folded iPhone Duo, less its status bar column
    [330, 951, 'compact'], // half of the open Duo in Split View
    [874, 402, 'large'], // a phone on its side keeps its two columns
    [624, 466, 'large'], // the folded Duo on its side
    [669, 951, 'large'], // the open Duo
    [768, 1024, 'large'], // a tablet
    [897, 669, 'expanded'], // the open Duo on its side, less its status bar column
    [1280, 800, 'expanded'],
    [599, 900, 'compact'],
    [600, 900, 'large'],
    [839, 600, 'large'],
    [840, 480, 'expanded'],
    [840, 479, 'large'],
  ] as [number, number, WindowClass][])('classifies a %i × %i window as %s', (width: number, height: number, expected: WindowClass) => {
    expect(getWindowClass(width, height)).toBe(expected);
  });
});

describe('hasNavigationRail', () => {
  it.each([
    ['iPad mini', 744, 1133],
    ['iPad 11', 834, 1210],
    ['iPad 13', 1032, 1376],
    ['10-inch Android tablet', 800, 1280],
  ])('stands the navigation beside the page of an %s on its side only', (_name: string, short: number, long: number) => {
    expect(hasNavigationRail(long, short)).toBe(true);
    expect(hasNavigationRail(short, long)).toBe(false);
  });

  it('keeps the bar at the bottom of a phone on its side and of a narrow window', () => {
    expect(hasNavigationRail(874, 402)).toBe(false);
    expect(hasNavigationRail(700, 600)).toBe(false);
  });
});

describe('isTabletWindow', () => {
  it('needs room both ways', () => {
    expect(isTabletWindow(744, 1133)).toBe(true);
    expect(isTabletWindow(1133, 744)).toBe(true);
    expect(isTabletWindow(402, 874)).toBe(false);
    expect(isTabletWindow(874, 402)).toBe(false);
  });
});

describe('getGridColumns', () => {
  it('fits columns of at least the minimum width, within its bounds', () => {
    expect(getGridColumns(700, 330, { gap: 16, most: 4 })).toBe(2);
    expect(getGridColumns(675, 330, { gap: 16, most: 4 })).toBe(1);
    expect(getGridColumns(675, 330, { gap: 16, least: 2, most: 4 })).toBe(2);
    expect(getGridColumns(3000, 330, { gap: 16, most: 4 })).toBe(4);
  });
});

describe('getJournalSpread', () => {
  const spread = (width: number, height: number, windowWidth: number, leftInset: number, web = false) =>
    getJournalSpread({ width, height, windowWidth, leftInset, web });

  it('binds the open Duo on its side at its fold, whichever side its status bar column takes', () => {
    // The column on the left: the left page ends where the display folds.
    expect(spread(867, 669, 951, 84)).toEqual({ spine: 392, width: 867 });
    // The column on the right: the left page is half the display.
    expect(spread(867, 669, 951, 0)).toEqual({ spine: 476, width: 867 });
  });

  it.each([
    [412, 678, 496, 84], // the folded Duo
    [669, 951, 669, 0], // the open Duo upright, its fold across the pages
    [385, 669, 469, 84], // the left window of Split View on the open Duo
    [834, 402, 956, 62], // a phone on its side: too short for two pages
  ])('keeps a single page in a %i × %i window', (width: number, height: number, windowWidth: number, leftInset: number) => {
    expect(spread(width, height, windowWidth, leftInset)).toBeNull();
  });

  it('keeps the web on its single page', () => {
    expect(spread(1280, 800, 1280, 0, true)).toBeNull();
  });

  it('keeps each page a reading width when the fold lies near an edge', () => {
    expect(spread(840, 600, 900, 300)).toEqual({ spine: 320, width: 840 });
    expect(spread(840, 600, 1800, 0)).toEqual({ spine: 520, width: 840 });
  });
});

describe('getRecordingComposerLayout', () => {
  it.each([
    [1, 144],
    [1.3, 144],
    [2, 164],
  ])('adapts a 320 dp composer at font scale %s', (fontScale: number, inputMinHeight: number) => {
    expect(getRecordingComposerLayout(320, 640, fontScale)).toEqual({
      narrow: true,
      inputMinHeight,
      inputMaxHeight: 286,
    });
  });

  it('uses available height without changing the maximum editing height', () => {
    expect(getRecordingComposerLayout(320, 844, 1)).toEqual({
      narrow: true,
      inputMinHeight: 176,
      inputMaxHeight: 286,
    });
  });

  it('preserves the existing composer geometry on wider screens', () => {
    expect(getRecordingComposerLayout(390, 844, 2)).toEqual({
      narrow: false,
      inputMinHeight: 196,
      inputMaxHeight: 286,
    });
  });
});
