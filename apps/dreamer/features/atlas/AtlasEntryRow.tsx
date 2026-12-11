import React, { memo } from 'react';
import { Text, View } from 'react-native';
import Svg from 'react-native-svg';

import { ConstellationStars } from '@/apps/dreamer/features/trends/ConstellationStars';
import { ConstellationThread } from '@/apps/dreamer/features/trends/ConstellationThread';
import { getNoctaliaPalette } from '@/shared/design/noctaliaPalette';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { PressableScale } from '@/shared/ui/motion';

type Translate = (key: string, params?: Record<string, string | number>) => string;

/** The night sky's own dark palette in both themes, as Tendances' sky (`SKY_PALETTE`) paints it. */
const SKY_PALETTE = getNoctaliaPalette('dark');

const GLYPH = 32;
const glyphStars = [
  { x: 7, y: 22, radius: 2.6 },
  { x: 15, y: 11, radius: 2.6 },
  { x: 25, y: 17, radius: 3.4 },
] as const;
const glyphStyle = { width: GLYPH, height: GLYPH, backgroundColor: SKY_PALETTE.background };

/** Three stars on a patch of night: the atlas's mark, drawn with the sky's own metals. */
const AtlasGlyph = memo(function AtlasGlyph() {
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
      className="overflow-hidden rounded-full" style={glyphStyle}>
      <Svg width={GLYPH} height={GLYPH}>
        <ConstellationThread points={glyphStars} ink={SKY_PALETTE.accent} lit={false} still />
        <ConstellationStars stars={glyphStars} width={GLYPH} height={GLYPH} lit={false} reduced />
      </Svg>
    </View>
  );
});

/** Tendances' door to the constellation atlas, in the style of the moon letters' row. */
export const AtlasEntryRow = memo(function AtlasEntryRow({ count, t, formatNumber, chevron, onOpen }: {
  /** Constellations discovered so far. */
  count: number;
  t: Translate;
  formatNumber: (value: number) => string;
  chevron: string;
  onOpen: () => void;
}) {
  const title = t('trends.atlas.title');
  const subtitle = count === 0 ? t('trends.atlas.empty')
    : t(count === 1 ? 'trends.atlas.count_one' : 'trends.atlas.count', { count: formatNumber(count) });
  return (
    <PressableScale onPress={onOpen} accessibilityRole="button" accessibilityLabel={`${title}. ${subtitle}`}
      testID="trends.atlas.open"
      className="min-h-[56px] flex-row items-center gap-3 rounded-[18px] border border-line bg-ink-card px-4 py-3">
      <AtlasGlyph />
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="text-body font-sans-medium text-ivory">{title}</Text>
        <Text testID="trends.atlas.subtitle" className="text-caption font-sans text-ivory-muted">{subtitle}</Text>
      </View>
      <IconSymbol name="chevron.right" size={18} color={chevron} />
    </PressableScale>
  );
});
