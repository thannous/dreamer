import React, { memo } from 'react';
import { Text, View } from 'react-native';

import { SymbolMedallion } from '@/apps/dreamer/features/journal/symbols/SymbolMedallion';
import { PressableScale } from '@/shared/ui/motion';
import type { SkyConstellation } from '@/apps/dreamer/features/trends/sky';

type Translate = (key: string, params?: Record<string, string | number>) => string;

/**
 * One chip per constellation, the chosen one lit. Its own element, so a sky that redraws
 * its stars (a replay's every step) leaves the chips and their medallions alone.
 */
export const TrendsSkyChips = memo(function TrendsSkyChips({ constellations, selected, onChoose, t, formatNumber }: {
  constellations: readonly SkyConstellation[];
  /** The chosen constellation's link key, or null when every one is drawn alike. */
  selected: string | null;
  onChoose: (linkKey: string) => void;
  t: Translate;
  formatNumber: (value: number) => string;
}) {
  if (constellations.length === 0) return null;
  return (
    <View className="w-full max-w-[520px] flex-row flex-wrap gap-2 self-center" testID="trends.sky.constellations">
      {constellations.map(({ symbol, stars: joined }) => {
        const on = symbol.linkKey === selected;
        return (
          <PressableScale key={symbol.linkKey} testID={`trends.sky.constellation.${symbol.linkKey.replace(':', '.')}`}
            onPress={() => onChoose(symbol.linkKey)} haptic="light" accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={t('trends.sky.constellation_label', { symbol: symbol.name, count: formatNumber(joined.length) })}
            className={`min-h-[44px] max-w-full flex-row items-center gap-2 rounded-full border py-1 pl-1 pr-4 ${on ? 'border-champagne bg-champagne-dim' : 'border-line'}`}>
            <SymbolMedallion symbol={symbol} size={34} />
            <Text numberOfLines={1} className="min-w-0 shrink text-body-sm leading-[19px] font-sans-medium text-ivory">{symbol.name}</Text>
            <Text className="text-caption font-sans text-ivory-muted">{formatNumber(joined.length)}</Text>
          </PressableScale>
        );
      })}
    </View>
  );
});
