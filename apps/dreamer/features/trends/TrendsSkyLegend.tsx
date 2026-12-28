import React, { memo } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { PressableScale } from '@/shared/ui/motion';
import type { DreamSky } from '@/apps/dreamer/features/trends/sky';

import { EmptyStarGlyph, StarGlyph } from './ConstellationStars';
import { SKY_PALETTE } from './DreamSkyBackdrop';
import { starCrystal, STAR_COLORS } from './starCrystal';
import { RAIL_EMPTY } from './TrendsSkyRail';

type Translate = (key: string, params?: Record<string, string | number>) => string;
type FormatDate = (value: Date | number, options?: Intl.DateTimeFormatOptions) => string;

/** From two weeks, the first and last days alone leave the middle of the sky to guesswork. */
const MIDDLE_FROM_NIGHTS = 14;
const GLYPH = 12;
/** The patch of night behind a mark. */
const PATCH = 20;
/** Past a year, a day and month alone could be any year's. */
const YEAR_FROM_NIGHTS = 366;

/**
 * The sky's time under its stars: its first day on the left, today on the right, the day
 * in its middle once it spans two weeks. For the eye: a screen reader names each dream's date.
 */
export const TrendsSkyAxis = memo(function TrendsSkyAxis({ sky, inset, t, formatDate }: {
  sky: DreamSky;
  /** The stars' own inset, so the first and last days sit under their nights. */
  inset: number;
  t: Translate;
  formatDate: FormatDate;
}) {
  const short = (value: number) => formatDate(value, sky.nightCount > YEAR_FROM_NIGHTS
    ? { day: 'numeric', month: 'short', year: 'numeric' }
    : { day: 'numeric', month: 'short' });
  return (
    <View className="flex-row items-center justify-between" style={{ paddingHorizontal: inset }} testID="trends.sky.axis"
      accessible={false} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Text className="text-caption font-sans text-ivory-muted">{short(sky.start)}</Text>
      {sky.nightCount >= MIDDLE_FROM_NIGHTS ? (
        <View pointerEvents="none" className="absolute inset-x-0 items-center">
          <Text className="text-caption font-sans text-ivory-muted" testID="trends.sky.axis.middle">{short(sky.middle)}</Text>
        </View>
      ) : null}
      <Text className="text-caption font-sans text-ivory-muted">{sky.page ? short(sky.end) : t('trends.sky.axis.today')}</Text>
    </View>
  );
});

/**
 * A mark on a patch of the sky's own night. The marks are drawn for that night: on the
 * light theme's ivory page a silver ring or a pale dot would not show.
 */
const OnSky = ({ children }: { children: React.ReactNode }) => (
  <View className="items-center justify-center rounded-full"
    style={{ width: PATCH, height: PATCH, backgroundColor: SKY_PALETTE.background }}>
    {children}
  </View>
);

const sample = starCrystal('Unknown', 0, 8, 8, 7);
const hues = [STAR_COLORS.joy, STAR_COLORS.tenderness, STAR_COLORS.fear, STAR_COLORS.serenity];
const AnalyzedStar = () => (
  <Svg width={16} height={16}>
    {sample.faces.map(({ path }, i) => (
      <Path key={i} d={path} fill={hues[Math.floor(i / 2)]} stroke={hues[Math.floor(i / 2)]} strokeWidth={0.6} />
    ))}
    <Circle cx={sample.centre.x} cy={sample.centre.y} r={1.5} fill="#FFFFFF" />
  </Svg>
);

const Ring = () => (
  <OnSky>
    <Svg width={GLYPH} height={GLYPH}>
      <Circle cx={GLYPH / 2} cy={GLYPH / 2} r={GLYPH / 2 - 1} fill="none" stroke={SKY_PALETTE.fullMoon.rim} strokeWidth={1.2} />
    </Svg>
  </OnSky>
);

const EmptyNight = () => (
  <OnSky>
    <Svg width={GLYPH} height={GLYPH}>
      <Circle cx={GLYPH / 2} cy={GLYPH / 2} r={RAIL_EMPTY.radius * 1.4} fill={RAIL_EMPTY.color} opacity={RAIL_EMPTY.opacity + 0.2} />
    </Svg>
  </OnSky>
);

const Item = ({ glyph, label, testID }: { glyph: React.ReactNode; label: string; testID: string }) => (
  <View className="min-h-[24px] flex-row items-center gap-1.5" testID={testID}>
    {glyph}
    <Text className="text-caption font-sans text-ivory-muted">{label}</Text>
  </View>
);

/**
 * What the sky's marks mean, only those it holds now. The unread dreams' mark is also the
 * way to them: it opens the journal on the dreams still to analyze. So is today's empty
 * star's: it starts tonight's dream, the way a screen reader reaches it.
 */
export const TrendsSkyLegend = memo(function TrendsSkyLegend({
  sky, centered = false, railShown, moonsShown, t, formatNumber, onOpenUnanalyzed, onCaptureDream, periodUnread,
}: {
  sky: DreamSky;
  /** Under a tablet's wide sky, the marks gather in its middle with the rest of the text. */
  centered?: boolean;
  periodUnread?: number;
  /** The nights' rail is drawn: its empty nights need a word then. */
  railShown: boolean;
  /** The full moons' rings are drawn on the rail. */
  moonsShown: boolean;
  t: Translate;
  formatNumber: (value: number) => string;
  onOpenUnanalyzed: () => void;
  onCaptureDream: () => void;
}) {
  const analyzed = sky.stars.some((star) => star.analyzed);
  const unread = periodUnread ?? sky.stars.reduce((sum, star) => sum + (star.analyzed ? 0 : 1), 0);
  // The button leads to the journal for the entire period, including the other skies.
  const unreadLabel = t(sky.page === undefined ? 'trends.sky.legend.to_analyze' : 'trends.sky.legend.period_to_analyze');
  const fullMoon = moonsShown || sky.stars.some((star) => star.fullMoon);
  const emptyNight = railShown && sky.nights.some((night) => !night.dreamt);
  const next = !sky.todayNoted;
  if (!analyzed && !unread && !fullMoon && !emptyNight && !next) return null;
  // Decorative marks are hidden from screen readers; the unread dreams' button stays.
  const hidden = { 'aria-hidden': true, accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const };
  return (
    <View className={`flex-row flex-wrap items-center gap-x-4 ${centered ? 'justify-center' : ''}`} testID="trends.sky.legend" accessible={false}>
      {analyzed ? <View {...hidden}><Item glyph={<OnSky><AnalyzedStar /></OnSky>} label={t('trends.sky.legend.analyzed')} testID="trends.sky.legend.analyzed" /></View> : null}
      {unread > 0 ? (
        <PressableScale testID="trends.sky.legend.toAnalyze" onPress={onOpenUnanalyzed} accessibilityRole="button"
          accessibilityLabel={sky.page !== undefined ? `${unreadLabel}, ${formatNumber(unread)}` : t(unread === 1 ? 'trends.returns.to_analyze_label_one' : 'trends.returns.to_analyze_label', {
            count: formatNumber(unread),
          })}
          className="min-h-[44px] flex-row items-center gap-1.5">
          <OnSky><StarGlyph analyzed={false} size={GLYPH} /></OnSky>
          <Text className="text-caption font-sans-medium text-champagne-on">
            {unreadLabel} · {formatNumber(unread)}
          </Text>
        </PressableScale>
      ) : null}
      {fullMoon ? <View {...hidden}><Item glyph={<Ring />} label={t('trends.sky.legend.full_moon')} testID="trends.sky.legend.fullMoon" /></View> : null}
      {emptyNight ? <View {...hidden}><Item glyph={<EmptyNight />} label={t('trends.sky.legend.empty_night')} testID="trends.sky.legend.emptyNight" /></View> : null}
      {next ? (
        <PressableScale testID="trends.sky.legend.next" onPress={onCaptureDream} accessibilityRole="button"
          accessibilityLabel={t('trends.sky.legend.next_label')}
          className="min-h-[44px] flex-row items-center gap-1.5">
          <OnSky><EmptyStarGlyph size={GLYPH} /></OnSky>
          <Text className="text-caption font-sans-medium text-champagne-on">{t('trends.sky.legend.next')}</Text>
        </PressableScale>
      ) : null}
    </View>
  );
});
