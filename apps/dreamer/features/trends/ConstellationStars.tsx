import React, { memo, useEffect, useId, useMemo } from 'react';
import Animated, { useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import { ClipPath, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { getNoctaliaPalette } from '@/shared/design/noctaliaPalette';
import { EASING } from '@/shared/ui/motion/motion';

const metal = getNoctaliaPalette('dark').collection;
const bevelColors = [metal.gold.ink, metal.gold.frame[0], metal.gold.frame[2], metal.text];
const corners = [[0, -1.14], [0.26, -0.24], [1, 0], [0.25, 0.26],
  [0, 1.14], [-0.24, 0.25], [-1, 0], [-0.25, -0.24]] as const;
const AnimatedRect = Animated.createAnimatedComponent(Rect);
type Star = { x: number; y: number; radius: number; analyzed?: boolean };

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
    const silver: string[] = [];
    for (const { x, y, radius: r, analyzed } of stars) {
      const vertices = corners.map(([dx, dy]) => `${(x + dx * r).toFixed(2)} ${(y + dy * r).toFixed(2)}`);
      const shape = `M${vertices.join('L')}Z`;
      if (analyzed === false) {
        silver.push(shape);
        continue;
      }
      outline.push(shape);
      for (let side = 0; side < 4; side++) {
        const i = side * 2;
        bevels[side].push(`M${x} ${y}L${vertices[i]}L${vertices[i + 1]}L${vertices[(i + 2) % 8]}Z`);
      }
    }
    return { gold: bevels.map(face => face.join('')), outline: outline.join(''), silver: silver.join('') };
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
      {faces.silver ? <Path d={faces.silver} fill={metal.silver.ink} stroke={metal.silver.frame[0]} strokeWidth={0.55} /> : null}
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
