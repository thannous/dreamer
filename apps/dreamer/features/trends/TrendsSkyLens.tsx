import React, { memo } from 'react';
import { Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { DreamType } from '@/apps/dreamer/core/types';
import type { EmotionFamilyId } from '@/apps/dreamer/core/dream/emotions';
import { STAR_COLORS, starCrystal } from './starCrystal';
import Animated, { type CSSStyle } from 'react-native-reanimated';

import { PressableScale } from '@/shared/ui/motion';
import { EASE } from '@/shared/ui/motion/motion';
import { SKY_LENSES, type SkyFacet, type SkyLens } from '@/apps/dreamer/features/trends/skyFacets';

type Translate = (key: string, params?: Record<string, string | number>) => string;

/** A testID can hold a dream type's spaces no better than a URL. */
const slug = (value: string) => value.toLowerCase().replace(/\s+/g, '-');

/**
 * The lens the sky is read through, in the look of the period switch: the thumb slides
 * to it. A screen reader meets it as a group of radio buttons, one of them checked.
 */
export const TrendsSkyLenses = memo(function TrendsSkyLenses({ lens, onChange, reduced, t }: {
  lens: SkyLens;
  onChange: (lens: SkyLens) => void;
  reduced: boolean;
  t: Translate;
}) {
  const index = SKY_LENSES.indexOf(lens);
  // A third of the row, moved by whole thirds: no measuring, so it is right from the first frame.
  const thumb = {
    width: `${100 / SKY_LENSES.length}%`,
    transform: [{ translateX: `${index * 100}%` }],
    transitionProperty: 'transform',
    transitionDuration: reduced ? 0 : 320,
    transitionTimingFunction: EASE.inOut,
  } as CSSStyle<ViewStyle>;

  return (
    <View className="w-full max-w-[520px] self-center rounded-full border border-line p-1" testID="trends.sky.lens">
      <View className="flex-row" accessibilityRole="radiogroup" accessibilityLabel={t('trends.sky.lens.label')}>
        <Animated.View pointerEvents="none" className="absolute bottom-0 left-0 top-0 rounded-full bg-champagne"
          style={thumb as StyleProp<ViewStyle>} />
        {SKY_LENSES.map((option) => {
          const checked = option === lens;
          return (
            <PressableScale key={option} testID={`trends.sky.lens.${option}`} onPress={() => onChange(option)}
              haptic={checked ? 'none' : 'selection'} accessibilityRole="radio"
              accessibilityState={{ checked }} aria-checked={checked}
              className="min-h-[44px] flex-1 items-center justify-center rounded-full px-2">
              <Text numberOfLines={1}
                className={`text-body-sm leading-[19px] ${checked ? 'font-sans-bold text-on-champagne' : 'font-sans-medium text-ivory-muted'}`}>
                {t(`trends.sky.lens.${option}`)}
              </Text>
            </PressableScale>
          );
        })}
      </View>
    </View>
  );
});

const StarSample = memo(function StarSample({ lens, value }: { lens: 'emotions' | 'types'; value: string }) {
  const emotion = lens === 'emotions';
  const hue = emotion ? STAR_COLORS[value as EmotionFamilyId] : '#FFDA99';
  const gem = starCrystal(emotion ? 'Unknown' : value as DreamType, 0, 11, 11, 8.5);
  return (
    <View accessible={false} pointerEvents="none" className="rounded-full" style={{ backgroundColor: '#090F25' }}>
      <Svg width={22} height={22}>
        <Path d={gem.outline} fill={hue} />
        <Path d={gem.faces.filter(face => face.shade >= 4).map(face => face.path).join('')} fill="#FFFFFF" fillOpacity={0.7} />
      </Svg>
    </View>
  );
});

export const TrendsSkyFacetChips = memo(function TrendsSkyFacetChips({ lens, facets, selected, onChoose, labelOf, t, formatNumber }: {
  lens: Exclude<SkyLens, 'symbols'>;
  facets: readonly SkyFacet[];
  selected: string | null;
  onChoose: (value: string) => void;
  labelOf: (value: string) => string;
  t: Translate;
  formatNumber: (value: number) => string;
}) {
  if (facets.length === 0) return null;
  const kind = lens === 'emotions' ? 'emotion' : 'type';
  return (
    <View className="w-full max-w-[520px] flex-row flex-wrap gap-2 self-center" testID="trends.sky.facets">
      {facets.map(({ value, stars }) => {
        const on = value === selected;
        const label = labelOf(value);
        return (
          <PressableScale key={value} testID={`trends.sky.${kind}.${slug(value)}`}
            onPress={() => onChoose(value)} haptic="light" accessibilityRole="button" accessibilityState={{ selected: on }}
            accessibilityLabel={t(stars.length === 1 ? 'trends.sky.facet.label_one' : 'trends.sky.facet.label', {
              label, count: formatNumber(stars.length),
            })}
            className={`min-h-[44px] max-w-full flex-row items-center gap-1.5 rounded-full border pl-1.5 pr-3 ${on ? 'border-champagne bg-champagne-dim' : 'border-line'}`}>
            <StarSample lens={lens} value={value} />
            <Text numberOfLines={1} className="min-w-0 shrink text-body-sm leading-[19px] font-sans-medium text-ivory">{label}</Text>
            <Text className="text-caption font-sans text-ivory-muted">{formatNumber(stars.length)}</Text>
          </PressableScale>
        );
      })}
    </View>
  );
});
