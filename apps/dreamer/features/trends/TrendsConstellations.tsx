import React, { memo, useCallback, useState } from 'react';
import { FlatList, Text, View, type ListRenderItem } from 'react-native';

import { PressableScale } from '@/shared/ui/motion';
import type { WeekNights } from '@/apps/dreamer/features/trends/weekConstellations';

import { TrendsFold } from './TrendsFold';
import { WeekConstellationFigure } from './WeekConstellationFigure';

type Translate = (key: string, params?: Record<string, string | number>) => string;

const TILE_WIDTH = 148;
const FIGURE_HEIGHT = 92;
const tileWidth = { width: TILE_WIDTH };
const figureHeight = { height: FIGURE_HEIGHT };
const listSpacing = { gap: 12 };
const weekKey = (week: WeekNights) => String(week.start);

type WeekTileProps = {
  week: WeekNights;
  name: string;
  dates: string;
  nights: string;
  label: string;
  onOpenWeek: (week: WeekNights) => void;
};

const WeekTile = memo(function WeekTile({ week, name, dates, nights, label, onOpenWeek }: WeekTileProps) {
  const [engaged, setEngaged] = useState(false);
  const engage = () => setEngaged(true);
  const disengage = () => setEngaged(false);
  return (
    <PressableScale onPress={() => onOpenWeek(week)} onPressIn={engage} onPressOut={disengage}
      onHoverIn={engage} onHoverOut={disengage} accessibilityRole="button" accessibilityLabel={label}
      testID={`trends.constellations.week.${week.start}`} style={tileWidth} className="gap-2">
      <View className="items-center justify-center overflow-hidden rounded-[18px] border border-line bg-ink-card"
        style={figureHeight}>
        <WeekConstellationFigure archive week={week} width={TILE_WIDTH - 16} height={FIGURE_HEIGHT - 16} engaged={engaged} />
      </View>
      <Text numberOfLines={2} className="text-body leading-[21px] font-display-semibold text-ivory">{name}</Text>
      <Text numberOfLines={1} className="text-caption font-sans text-ivory-muted">{`${dates} · ${nights}`}</Text>
    </PressableScale>
  );
});

/**
 * Every week that formed its constellation, the newest first, whatever the period: each one
 * its figure, its name and its dates, previewing that week's dreams. Before the first, what
 * makes a week form one.
 */
export const TrendsConstellations = memo(function TrendsConstellations({ weeks, goal, ink, t, formatNumber, nameOf, datesOf, onOpenWeek }: {
  weeks: readonly WeekNights[];
  goal: number;
  ink: string;
  t: Translate;
  formatNumber: (value: number) => string;
  /** The week's symbol or theme, or its first day when it has neither. */
  nameOf: (week: WeekNights) => string;
  datesOf: (week: WeekNights) => string;
  onOpenWeek: (week: WeekNights) => void;
}) {
  const count = weeks.length;
  const renderWeek: ListRenderItem<WeekNights> = useCallback(({ item: week }) => {
    const name = nameOf(week);
    const dates = datesOf(week);
    const nights = t('trends.constellations.nights', { count: formatNumber(week.count) });
    return <WeekTile week={week} name={name} dates={dates} nights={nights}
      label={t('trends.constellations.open', { name, dates, nights })} onOpenWeek={onOpenWeek} />;
  }, [datesOf, formatNumber, nameOf, onOpenWeek, t]);
  return (
    <View className="gap-5" testID="trends.section.constellations" accessible={false} accessibilityRole="none">
      <TrendsFold id="weeks" title={t('trends.section.constellations')} ink={ink}>
        <Text className="font-sans text-body-sm text-ivory-muted">
          {count === 0 ? t('trends.constellations.empty', { goal: formatNumber(goal) })
            : t(count === 1 ? 'trends.constellations.count_one' : 'trends.constellations.count', { count: formatNumber(count) })}
        </Text>
        {count > 0 ? (
          // A long journal forms many weeks: only the tiles in view are drawn.
          <FlatList horizontal data={weeks} keyExtractor={weekKey} showsHorizontalScrollIndicator={false}
            contentContainerStyle={listSpacing} initialNumToRender={4} windowSize={5} testID="trends.constellations.list"
            renderItem={renderWeek} />
        ) : null}
      </TrendsFold>
    </View>
  );
});
