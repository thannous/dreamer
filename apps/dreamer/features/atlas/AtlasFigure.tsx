import React, { memo, useId, useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';

import { ConstellationStars } from '@/apps/dreamer/features/trends/ConstellationStars';
import { ConstellationThread } from '@/apps/dreamer/features/trends/ConstellationThread';
import { getNoctaliaPalette } from '@/shared/design/noctaliaPalette';

import { layoutConstellationFigure } from './figure';

/** The night sky's own dark palette in both themes, as Tendances' sky (`SKY_PALETTE`) paints it. */
const SKY_PALETTE = getNoctaliaPalette('dark');

/** A star's radius in the figure, as a share of the frame's height, within bounds that stay legible. */
const starRadius = (height: number) => Math.max(3.2, Math.min(5.5, height * 0.055));

/**
 * A constellation on its patch of night sky: its stars where its hash puts them, the thread
 * oldest to newest, the newest star a little brighter. The sky keeps its own dark palette in
 * both themes. Decorative: the card carrying it says all of it in words.
 */
export const AtlasFigure = memo(function AtlasFigure({ linkKey, dreamIds, width, height, engaged, reduced }: {
  linkKey: string;
  dreamIds: readonly number[];
  width: number;
  height: number;
  /** Pressed or hovered: the stars catch the light once, unless motion is reduced. */
  engaged: boolean;
  reduced: boolean;
}) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const radius = starRadius(height);
  const points = useMemo(
    () => layoutConstellationFigure(linkKey, dreamIds, { width, height, radius }),
    [dreamIds, height, linkKey, radius, width],
  );
  const stars = useMemo(() => points.map((point, i) => ({
    x: point.x,
    y: point.y,
    radius: i === points.length - 1 ? radius * 1.2 : radius * 0.82,
  })), [points, radius]);
  const newest = points.at(-1);
  return (
    <View testID="atlas.figure" accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
      pointerEvents="none" style={{ width, height, backgroundColor: SKY_PALETTE.background }}>
      <Svg width={width} height={height}>
        <Defs>
          <RadialGradient id={`halo${id}`} cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={SKY_PALETTE.accent} stopOpacity={0.55} />
            <Stop offset="1" stopColor={SKY_PALETTE.accent} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <ConstellationThread points={points} ink={SKY_PALETTE.accent} lit={false} still />
        {newest ? <Circle cx={newest.x} cy={newest.y} r={radius * 2.4} fill={`url(#halo${id})`} /> : null}
        <ConstellationStars stars={stars} width={width} height={height} lit={engaged} reduced={reduced}
          focus={`${linkKey}-${engaged}`} />
      </Svg>
    </View>
  );
});
