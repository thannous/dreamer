import React, { memo, useCallback, useMemo, useState } from 'react';
import { FlatList, Text, View, type ListRenderItem } from 'react-native';

import { getDreamThemeLabel } from '@/apps/dreamer/core/dream/labels';
import { useLocaleFormatting } from '@/apps/dreamer/core/hooks/useLocaleFormatting';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { withFirstDayOrdinal } from '@/apps/dreamer/features/quota/reset';
import { getSymbolIndex } from '@/apps/dreamer/features/symbols/links';
import { CONSTELLATION_NIGHTS, getFormedWeeks, nameWeeks, type WeekNights } from '@/apps/dreamer/features/trends/weekConstellations';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { PressableScale } from '@/shared/ui/motion';

import { WeekConstellationFigure } from './WeekConstellationFigure';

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
export const TrendsConstellations = memo(function TrendsConstellations({ dreams, onOpenWeek }: {
  dreams: readonly DreamAnalysis[];
  onOpenWeek: (week: WeekNights) => void;
}) {
  const { t, currentLang } = useTranslation();
  const { formatDate, formatNumber, locale } = useLocaleFormatting();
  // Both scans cover the whole journal. Run them only inside the expanded fold.
  const weeks = useMemo(() => getFormedWeeks(dreams), [dreams]);
  const names = useMemo(() => nameWeeks(weeks, weeks.length ? getSymbolIndex(dreams, currentLang) : null),
    [currentLang, dreams, weeks]);
  const count = weeks.length;
  const renderWeek: ListRenderItem<WeekNights> = useCallback(({ item: week }) => {
    const winner = names.get(week.start);
    const name = !winner ? t('trends.constellations.week_of', {
      date: withFirstDayOrdinal(formatDate(week.start, { day: 'numeric', month: 'long' }), locale),
    }) : 'symbol' in winner ? winner.symbol.name : getDreamThemeLabel(winner.theme, t) ?? winner.theme;
    const shortDate = (value: number) => formatDate(value, { day: 'numeric', month: 'short' });
    const dates = t('trends.range', { start: shortDate(week.start), end: shortDate(week.end - 1) });
    const nights = t('trends.constellations.nights', { count: formatNumber(week.count) });
    return <WeekTile week={week} name={name} dates={dates} nights={nights}
      label={t('trends.constellations.open', { name, dates, nights })} onOpenWeek={onOpenWeek} />;
  }, [formatDate, formatNumber, locale, names, onOpenWeek, t]);
  return (
    <>
      <Text className="font-sans text-body-sm text-ivory-muted">
        {count === 0 ? t('trends.constellations.empty', { goal: formatNumber(CONSTELLATION_NIGHTS) })
          : t(count === 1 ? 'trends.constellations.count_one' : 'trends.constellations.count', { count: formatNumber(count) })}
      </Text>
      {count > 0 ? (
        // A long journal forms many weeks: only the tiles in view are drawn.
        <FlatList horizontal data={weeks} keyExtractor={weekKey} showsHorizontalScrollIndicator={false}
          contentContainerStyle={listSpacing} initialNumToRender={4} windowSize={5} testID="trends.constellations.list"
          renderItem={renderWeek} />
      ) : null}
    </>
  );
});
