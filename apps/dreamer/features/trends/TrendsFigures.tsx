import React, { useState } from 'react';
import { PixelRatio, Text, View } from 'react-native';

import { journalAppearance } from '@/apps/dreamer/features/journal/ui/journalAppearance';
import { useTheme } from '@/shared/design/ThemeContext';
import type { DreamTrends } from '@/apps/dreamer/features/trends/model';

import { useCountUp } from './useCountUp';

type Translate = (key: string, params?: Record<string, string | number>) => string;
type FormatNumber = (value: number, options?: Intl.NumberFormatOptions) => string;

type Note = { text: string; tone: 'up' | 'flat' };

const HERO_SIZE = 40;
const MIN_FITTED_SIZE = 20;
const MAX_SIDE_BY_SIDE_SCALE = 1.15;
const FIGURE_GAPS = 2 * 8;
/** Fraunces tabular digits are about 0.61 em wide; the separator is narrower. */
const DIGIT_EM = 0.62;

function fitHeroSize(columnWidth: number, characters: number): number {
  const scale = Math.min(MAX_SIDE_BY_SIDE_SCALE, Math.max(1, PixelRatio.getFontScale()));
  const size = Math.floor(columnWidth / (characters * DIGIT_EM * scale));
  return Math.max(MIN_FITTED_SIZE, Math.min(HERO_SIZE, size));
}

function Figure({ testID, value, label, note, spoken, entrance, reduced, delay, formatNumber, stacked, columnWidth, widestTarget }: {
  testID: string;
  value: number;
  label: string;
  note: Note | null;
  spoken: string;
  entrance: boolean;
  reduced: boolean;
  delay: number;
  formatNumber: FormatNumber;
  stacked: boolean;
  /** Width of one side-by-side column, once measured. */
  columnWidth: number | null;
  /** Characters in the longest of the row's final figures. */
  widestTarget: number;
}) {
  const { mode, ambience } = useTheme();
  const paper = journalAppearance(mode, ambience);
  const shown = useCountUp(value, { fromZero: entrance, still: reduced, delay });
  const text = formatNumber(shown);
  // A count travelling down from 1 000 passes through four digits too: size for the wider.
  const characters = Math.max(widestTarget, text.length);
  const fittedSize = columnWidth && characters > 3 ? fitHeroSize(columnWidth, characters) : null;
  return (
    <View testID={testID} accessible accessibilityLabel={spoken}
      className={stacked ? 'flex-row items-baseline gap-3' : 'min-w-0 flex-1 items-center gap-1'}>
      <Text testID={`${testID}.value`} maxFontSizeMultiplier={stacked ? undefined : MAX_SIDE_BY_SIDE_SCALE}
        numberOfLines={stacked ? undefined : 1}
        className="text-hero font-display"
        style={[{ color: paper.accent, fontVariant: ['tabular-nums'] }, fittedSize ? { fontSize: fittedSize, lineHeight: Math.round(fittedSize * 1.15) } : null]}>
        {text}
      </Text>
      <View className={stacked ? 'min-w-0 flex-1 gap-[2px]' : 'gap-[2px]'}>
        <Text className="text-body-sm font-sans-medium" style={{ color: paper.title, textAlign: stacked ? 'left' : 'center' }}>{label}</Text>
        {note ? (
          <Text testID={`${testID}.note`}
            style={{ textAlign: stacked ? 'left' : 'center' }}
            className={`text-caption ${note.tone === 'up' ? 'font-sans-medium text-champagne-on' : 'font-sans text-ivory-muted'}`}>
            {note.text}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/**
 * Dreams, nights noted, nights in a row: each with how it moved against the period
 * before (only when that period holds a dream) or the record. The numbers climb from
 * zero on arrival and travel to their new value when the period changes.
 */
export function TrendsFigures({ trends, entrance, reduced, stacked, t, formatNumber, formatDate }: {
  trends: DreamTrends;
  entrance: boolean;
  reduced: boolean;
  /** Large text: one figure per line. */
  stacked: boolean;
  t: Translate;
  formatNumber: FormatNumber;
  formatDate: (value: Date | number, options?: Intl.DateTimeFormatOptions) => string;
}) {
  const [rowWidth, setRowWidth] = useState(0);
  const plural = (key: string, count: number) => t(count === 1 ? `${key}_one` : key);
  const previous = trends.period === 'all' ? '' : t(`trends.previous.${trends.period}`);
  const delta = (value: number | null): Note | null => {
    if (value == null) return null;
    const count = formatNumber(Math.abs(value));
    return value > 0 ? { text: t('trends.figure.more', { count }), tone: 'up' }
      : value < 0 ? { text: t('trends.figure.fewer', { count }), tone: 'flat' }
        : { text: t('trends.figure.same'), tone: 'flat' };
  };
  const deltaSpoken = (value: number | null) => {
    if (value == null) return null;
    const count = formatNumber(Math.abs(value));
    return value > 0 ? t('trends.compare.more', { count, previous })
      : value < 0 ? t('trends.compare.fewer', { count, previous })
        : t('trends.compare.same', { previous });
  };

  // The range just above gives the starting date once. Keep it with the spoken count, too.
  const dreamsSpoken = trends.countDelta != null ? deltaSpoken(trends.countDelta)
    : trends.period === 'all' && trends.count > 0
      ? t('trends.figure.since', { date: formatDate(trends.range.start, { month: 'short', year: 'numeric' }) })
      : null;
  const nightsNote: Note | null = trends.activeNightsDelta != null ? delta(trends.activeNightsDelta)
    : { text: t('trends.figure.of_nights', { count: formatNumber(trends.range.nights) }), tone: 'flat' as const };
  const { current, longest } = trends.streak;
  const streakNote: Note | null = longest > current
    ? { text: t('trends.figure.record', { count: formatNumber(longest) }), tone: 'flat' }
    : current >= 2 ? { text: t('trends.figure.record_now'), tone: 'up' } : null;

  const figures = [
    {
      key: 'dreams', value: trends.count, label: plural('trends.figure.dreams', trends.count), note: delta(trends.countDelta),
      extra: dreamsSpoken,
    },
    {
      key: 'nights', value: trends.activeNights, label: plural('trends.figure.nights', trends.activeNights), note: nightsNote,
      extra: trends.activeNightsDelta != null ? deltaSpoken(trends.activeNightsDelta) : nightsNote?.text,
    },
    { key: 'streak', value: current, label: plural('trends.figure.streak', current), note: streakNote, extra: streakNote?.text },
  ];

  // Three columns share a phone's width: "1 000" at the hero size wraps to "100 / 0".
  // Size every figure down together from the longest one so the row stays even.
  const widestTarget = Math.max(...figures.map((figure) => formatNumber(figure.value).length));
  const columnWidth = !stacked && rowWidth > 0 ? (rowWidth - FIGURE_GAPS) / figures.length : null;

  return (
    <View testID="trends.figures" className={stacked ? 'gap-4' : 'flex-row gap-2'}
      onLayout={stacked ? undefined : (event) => setRowWidth(event.nativeEvent.layout.width)}>
      {figures.map((figure, index) => (
        <Figure key={figure.key} testID={`trends.figure.${figure.key}`} value={figure.value} label={figure.label} note={figure.note}
          spoken={[`${formatNumber(figure.value)} ${figure.label}`, figure.extra].filter(Boolean).join(', ')}
          entrance={entrance} reduced={reduced} delay={index * 120} formatNumber={formatNumber} stacked={stacked} columnWidth={columnWidth} widestTarget={widestTarget} />
      ))}
    </View>
  );
}
