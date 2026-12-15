import React, { memo, useEffect, useId, useMemo } from 'react';
import Animated, { useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { ClipPath, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { getNoctaliaPalette } from '@/shared/design/noctaliaPalette';
import { EASING } from '@/shared/ui/motion/motion';

import { SKY_PALETTE } from './DreamSkyBackdrop';

const metal = getNoctaliaPalette('dark').collection;
const bevelColors = [metal.gold.ink, metal.gold.frame[0], metal.gold.frame[2], metal.text];
const silverColors = [metal.silver.ink, metal.silver.frame[0], metal.silver.frame[2], SKY_PALETTE.fullMoon.light];
const corners = [[0, -1.14], [0.26, -0.24], [1, 0], [0.25, 0.26],
  [0, 1.14], [-0.24, 0.25], [-1, 0], [-0.25, -0.24]] as const;
const AnimatedRect = Animated.createAnimatedComponent(Rect);
type Star = { x: number; y: number; radius: number; analyzed?: boolean };

/** A four-point star's outline and its four bevels, each from the raised centre. */
function starFaces(x: number, y: number, r: number) {
  const vertices = corners.map(([dx, dy]) => `${(x + dx * r).toFixed(2)} ${(y + dy * r).toFixed(2)}`);
  return {
    shape: `M${vertices.join('L')}Z`,
    bevels: [0, 1, 2, 3].map((side) => {
      const i = side * 2;
      return `M${x} ${y}L${vertices[i]}L${vertices[i + 1]}L${vertices[(i + 2) % 8]}Z`;
    }),
  };
}

/** A legend's star, in the very metals the sky draws an analyzed or an unread dream with. */
export const StarGlyph = memo(function StarGlyph({ analyzed, size = 12 }: { analyzed: boolean; size?: number }) {
  const centre = size / 2;
  const { shape, bevels } = starFaces(centre, centre, size / 2 / 1.14);
  return (
    <Svg width={size} height={size}>
      {analyzed
        ? bevels.map((path, i) => <Path key={i} d={path} fill={bevelColors[i]} />)
        : <Path d={shape} fill={metal.silver.ink} stroke={metal.silver.frame[0]} strokeWidth={0.55} />}
    </Svg>
  );
});

/**
 * The star still to come: a dream's four-point star in outline only, in the sky's gold.
 * `size` is its box; the tips stay inside it with the stroke.
 */
export const EmptyStarGlyph = memo(function EmptyStarGlyph({ size = 12, strokeWidth = 1 }: { size?: number; strokeWidth?: number }) {
  const centre = size / 2;
  const { shape } = starFaces(centre, centre, (size / 2 - strokeWidth) / 1.14);
  return (
    <Svg width={size} height={size}>
      <Path d={shape} fill="none" stroke={SKY_PALETTE.accent} strokeWidth={strokeWidth} strokeLinejoin="round" />
    </Svg>
  );
});

/** Four bevels meet at a raised centre. Batch the faces, even in a sky of 365 dreams. */
export const ConstellationStars = memo(function ConstellationStars({ stars, width, height, lit, reduced, focus }: {
  stars: readonly Star[];
  width: number;
  height: number;
  lit: boolean;
  reduced: boolean;
  focus?: string | null;
}) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const faces = useMemo(() => {
    const bevels: string[][] = [[], [], [], []];
    const outline: string[] = [];
    const silver: string[][] = [[], [], [], []];
    for (const { x, y, radius: r, analyzed } of stars) {
      const { shape, bevels: sides } = starFaces(x, y, r);
      if (analyzed === false) {
        sides.forEach((side, i) => silver[i].push(side));
        continue;
      }
      outline.push(shape);
      sides.forEach((side, i) => bevels[i].push(side));
    }
    return { gold: bevels.map(face => face.join('')), outline: outline.join(''), silver: silver.map(face => face.join('')) };
  }, [stars]);
  const sweep = useSharedValue(0);
  const glintVisible = lit && !reduced && faces.outline.length > 0;
  useEffect(() => {
    sweep.set(0);
    if (glintVisible) sweep.set(withTiming(1, { duration: 1350, easing: EASING.inOut }));
  }, [glintVisible, focus, sweep]);
  const band = Math.max(12, width * 0.23);
  const gleam = useAnimatedProps(() => ({ x: -band + sweep.get() * (width + band) }));
  if (!stars.length) return null;
  return (
    <G>
      <Defs>
        <ClipPath id={`facets${id}`}><Path d={faces.outline} /></ClipPath>
        <LinearGradient id={`glint${id}`} x1="0%" y1="0%" x2="100%" y2="10%">
          <Stop offset="0" stopColor={metal.text} stopOpacity={0} />
          <Stop offset="0.46" stopColor={metal.gold.frame[1]} stopOpacity={0.65} />
          <Stop offset="0.57" stopColor={metal.text} />
          <Stop offset="1" stopColor={metal.text} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      {faces.silver[0] ? faces.silver.map((path, i) => (
        <Path key={i} d={path} fill={silverColors[i]} stroke={silverColors[i]} strokeWidth={0.45} />
      )) : null}
      {faces.outline ? <>
        <Path d={faces.outline} transform="translate(0 1.1)" fill={metal.gold.frame[3]} stroke={metal.gold.frame[3]} strokeWidth={0.8} />
        {faces.gold.map((path, i) => <Path key={i} d={path}
          fill={bevelColors[i]} />)}
        {glintVisible ? <G clipPath={`url(#facets${id})`}>
          <AnimatedRect animatedProps={gleam} y={0} width={band} height={height} fill={`url(#glint${id})`} />
        </G> : null}
      </> : null}
    </G>
  );
});
