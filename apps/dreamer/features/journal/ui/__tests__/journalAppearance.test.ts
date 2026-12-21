import { describe, expect, it } from '@jest/globals';
import { getThemeModeForAmbience, resolveThemeAmbience, type ThemeAmbience } from '@/shared/design/themeAmbience';
import { journalAppearance, journalCoverHeight, journalPlateLayout, journalStatusBarOpacity } from '../journalAppearance';

function rgb(hex: string) {
  return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
}

function luminance(srgb: number[]) {
  const [r, g, b] = srgb.map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(text: string, surface: number[]) {
  const a = luminance(rgb(text));
  const b = luminance(surface);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

describe('Journal in local time', () => {
  it.each([
    [4, 'dark'], [5, 'morning'], [8, 'morning'], [9, 'light'],
    [16, 'light'], [17, 'afterglow'], [20, 'afterglow'], [21, 'dark'],
  ] as const)('uses the existing clock at %i:00', (hour: number, expected: string) => {
    const ambience = resolveThemeAmbience(new Date(2026, 9, 3, hour, 0));
    expect(ambience).toBe(expected);
    const mode = getThemeModeForAmbience(ambience);
    const ink = journalAppearance(mode, ambience);
    expect(ink.light).toBe(mode === 'light');
    expect(contrast(ink.prose, rgb(ink.paper))).toBeGreaterThanOrEqual(7);
    for (const text of [ink.title, ink.secondary, ink.accent]) {
      expect(contrast(text, rgb(ink.paper))).toBeGreaterThanOrEqual(4.5);
    }
    // A black header painting by day or a white one by night, under the controls.
    const worst = (opacity: number) => rgb(ink.paper).map(c => c * (1 - opacity) + (ink.light ? 0 : opacity));
    expect(contrast(ink.title, worst(0.26))).toBeGreaterThanOrEqual(4.5);
    if (!ink.light) {
      // The top 52 points of the card always have at least 85% night ground.
      for (const text of [ink.accent, ink.secondary, ink.title]) {
        expect(contrast(text, worst(0.15))).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it.each(['dark', 'afterglow', 'morning', 'light'] as const)('lets the picture through under the clock in %s', (ambience: ThemeAmbience) => {
    const ink = journalAppearance(getThemeModeForAmbience(ambience), ambience);
    const inset = 59;
    const { pictureTop, pictureHeight } = journalPlateLayout(608, 136, inset, ink.light);
    const opacity = (y: number) => journalStatusBarOpacity(y, inset, pictureTop, pictureHeight);
    expect(opacity(0)).toBe(ink.light ? 1 : 0.5);
    const onPaint = opacity(pictureTop + 48);
    expect(onPaint).toBe(0.5);
    const worst = rgb(ink.paper).map(c => c * onPaint + (ink.light ? 0 : 1 - onPaint));
    expect(contrast(ink.light ? '#000000' : '#FFFFFF', worst)).toBeGreaterThanOrEqual(3);
    const beforeText = pictureTop + pictureHeight - inset;
    expect(opacity(beforeText - 24)).toBe(0.75);
    expect(opacity(beforeText)).toBe(1);
    expect(opacity(beforeText + 500)).toBe(1);
  });

  it('respects manual mode and keeps the four grounds distinct', () => {
    const grounds = (['dark', 'morning', 'light', 'afterglow'] as const)
      .map(ambience => journalAppearance(getThemeModeForAmbience(ambience), ambience).paper);
    expect(new Set(grounds).size).toBe(4);
    expect(journalAppearance('dark', 'morning')).toBe(journalAppearance('dark', 'dark'));
    expect(journalAppearance('light', 'afterglow')).toBe(journalAppearance('light', 'light'));
  });

  it.each([390, 568, 844, 1024])('keeps painting and heading separate on a %i pt page', (height: number) => {
    const cover = journalCoverHeight(height, false);
    expect(journalCoverHeight(height, true)).toBe(height);
    expect(cover).toBeLessThanOrEqual(height);
    for (const title of [80, 148, 340]) {
      const night = journalPlateLayout(cover, title, 54, false);
      const day = journalPlateLayout(cover, title, 54, true);
      expect(day.plate).toBe(night.plate);
      expect(day.titleTop).toBeGreaterThanOrEqual(54 + 44);
      expect(day.titleTop + title).toBeLessThanOrEqual(day.pictureTop);
      expect(day.pictureHeight).toBeGreaterThanOrEqual(84);
      expect(day.pictureTop + day.pictureHeight).toBeLessThanOrEqual(day.plate);
      expect(night.pictureTop + night.pictureHeight).toBeLessThanOrEqual(night.titleTop);
      expect(night.titleTop + title).toBe(night.plate);
    }
  });
});
