import { Image } from 'expo-image';
import React, { memo, useId, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';

import { ConstellationStars } from '@/apps/dreamer/features/trends/ConstellationStars';
import { ConstellationThread } from '@/apps/dreamer/features/trends/ConstellationThread';
import { useSkyTap } from '@/apps/dreamer/features/trends/useStarTouch';
import { getNoctaliaPalette } from '@/shared/design/noctaliaPalette';

import { layoutConstellationFigure, starAt } from './figure';

/** The night sky's own dark palette in both themes, as Tendances' sky (`SKY_PALETTE`) paints it. */
const SKY_PALETTE = getNoctaliaPalette('dark');
const horizon = require('@/assets/images/dreamer/dream-sky-orbit.webp');

/** A star's radius in the figure, as a share of the frame's height, within bounds that stay legible. */
const starRadius = (height: number) => Math.max(3.2, Math.min(5.5, height * 0.055));

/**
 * A constellation on its patch of night sky: its stars where its hash puts them, the thread
 * oldest to newest, the newest star a little brighter. The sky keeps its own dark palette in
 * both themes. On a constellation page the pager provides the same choice as tapping a star.
 */
export const AtlasFigure = memo(function AtlasFigure({ linkKey, dreamIds, width, height, engaged, reduced, selected, onSelect }: {
  linkKey: string;
  dreamIds: readonly number[];
  width: number;
  height: number;
  /** Pressed or hovered: the stars catch the light once, unless motion is reduced. */
  engaged: boolean;
  reduced: boolean;
  selected?: number;
  onSelect?: (index: number) => void;
}) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const radius = selected === undefined ? starRadius(height) : 7.5;
  // Keep the focus ring and the centre of its touch target clear of the rounded corners.
  const inset = selected === undefined ? 0 : 14;
  const points = useMemo(
    () => layoutConstellationFigure(linkKey, dreamIds, { width: width - 2 * inset, height: height - 2 * inset, radius })
      .map(point => ({ ...point, x: point.x + inset, y: point.y + inset })),
    [dreamIds, height, inset, linkKey, radius, width],
  );
  const stars = useMemo(() => points.map((point, i) => ({
    x: point.x,
    y: point.y,
    radius: i === points.length - 1 ? radius * 1.2 : radius * 0.82,
  })), [points, radius]);
  const active = selected === undefined ? points.at(-1) : points[selected];
  const interactive = onSelect && points.length > 1;
  const tap = useSkyTap((x, y) => {
    const index = starAt(points, x, y);
    if (index !== undefined) onSelect?.(index);
  });
  return (
    <View testID="atlas.figure" accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
      pointerEvents={interactive ? 'auto' : 'none'} style={{ width, height, backgroundColor: SKY_PALETTE.background }}>
      {selected !== undefined ? (
        <Image source={horizon} accessible={false} contentFit="cover" style={StyleSheet.absoluteFill} />
      ) : null}
      <Svg width={width} height={height} pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id={`halo${id}`} cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={SKY_PALETTE.accent} stopOpacity={0.55} />
            <Stop offset="1" stopColor={SKY_PALETTE.accent} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <ConstellationThread points={points} ink={SKY_PALETTE.accent} lit={false} still />
        {active ? <Circle cx={active.x} cy={active.y} r={radius * (interactive ? 4.5 : 2.4)} fill={`url(#halo${id})`} /> : null}
        <ConstellationStars stars={stars} width={width} height={height} lit={engaged} reduced={reduced}
          focus={`${linkKey}-${engaged}`} />
        {interactive && active ? (
          <Circle testID="atlas.selected" cx={active.x} cy={active.y} r={radius * 1.8}
            fill="none" stroke={SKY_PALETTE.accent} strokeWidth={1.5} />
        ) : null}
      </Svg>
      {interactive ? (
        <Pressable testID="atlas.sky" accessible={false} focusable={false} tabIndex={-1}
          style={StyleSheet.absoluteFill} {...tap} />
      ) : null}
    </View>
  );
});
