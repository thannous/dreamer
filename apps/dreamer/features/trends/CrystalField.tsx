import React, { memo, useEffect, useId, useMemo } from 'react';
import Animated, { cancelAnimation, useAnimatedProps, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Defs, G, Path, RadialGradient, Stop } from 'react-native-svg';

import { EASING } from '@/shared/ui/motion/motion';
import { SKY_HEIGHT, SKY_PALETTE } from './DreamSkyBackdrop';
import { prepareCrystalPaths, SHADES } from './crystalPaths';
import type { Placed } from './TrendsSkyField';

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Sweep a narrow reflection over faces with the same normal. No JS work per frame. */
function Reflection({ d, normal, angle }: { d: string; normal: number; angle: SharedValue<number> }) {
  const props = useAnimatedProps(() => {
    const a = angle.get();
    const alignment = Math.max(0, Math.cos(a * 2 * Math.PI - normal * Math.PI / 4));
    return { fillOpacity: 0.78 * Math.sin(Math.PI * a) * Math.pow(alignment, 12) };
  });
  return <AnimatedPath d={d} fill="#FFFFFF" animatedProps={props} />;
}

// Batch by pigment, shade and light direction, even on an entire year of stars.
export const CrystalField = memo(function CrystalField({ placed, shown: limit, width, height = SKY_HEIGHT, lit, reduced, focus, halo, emotion }: {
  placed: readonly Placed[];
  shown?: number;
  width: number;
  height?: number;
  lit: boolean;
  reduced: boolean;
  focus: string | null;
  halo?: boolean;
  emotion?: string | null;
}) {
  const shown = limit ?? placed.length;
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const { gems, colors, shades, normals, cores } = useMemo(() => prepareCrystalPaths(placed, emotion), [placed, emotion]);
  const coronas = useMemo(() => gems.map((gem, i) => (
    <Circle key={i} testID={gem.analyzed ? 'trends.sky.corona' : 'trends.sky.silver'}
      cx={gem.x} cy={gem.y} r={gem.radius * 2.95} fill={`url(#corona${id}${gem.color.slice(1)})`} />
  )), [gems, id]);
  const rings = useMemo(() => gems.map((gem, i) => gem.fullMoon && (
    <Circle key={i} cx={gem.x} cy={gem.y} r={gem.radius + 5} fill="none" stroke={SKY_PALETTE.fullMoon.rim} strokeWidth={1.2} />
  )), [gems]);
  const angle = useSharedValue(0);
  const moving = lit && !reduced && shown > 0 && normals.length > 0;
  useEffect(() => {
    if (!moving) return;
    angle.set(0);
    angle.set(withTiming(1, { duration: 2050, easing: EASING.inOut }));
    return () => cancelAnimation(angle);
  }, [moving, focus, angle]);
  if (!shown) return null;
  return (
    <Svg width={width} height={height}>
      <Defs>
        {colors.map(({ color }) => (
          <RadialGradient key={color} id={'corona' + id + color.slice(1)} cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.96} />
            <Stop offset="0.17" stopColor={color} stopOpacity={0.72} />
            <Stop offset="0.5" stopColor={color} stopOpacity={0.21} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        ))}
      </Defs>
      {halo ? gems.map((gem, i) => (
        <Circle key={i} testID="trends.sky.halo" cx={gem.x} cy={gem.y} r={gem.radius * 4.9}
          fill={`url(#corona${id}${gem.color.slice(1)})`} opacity={0.52} />
      )) : null}
      {shown === placed.length ? coronas : coronas.slice(0, shown)}
      {shown === placed.length ? rings : rings.slice(0, shown)}
      <G strokeLinejoin="round">
        {colors.map(({ color, path }) => {
          const d = path(shown);
          return d ? <Path key={color} d={d} fill={color} stroke={color} strokeWidth={0.95} /> : null;
        })}
        {shades.map((path, i) => {
          const d = path(shown);
          return d ? <Path key={i} d={d} fill={SHADES[i] < 0 ? '#080D26' : '#FFFFFF'}
            fillOpacity={Math.abs(SHADES[i])} /> : null;
        })}
        {moving ? normals.map((d, i) => d ? <Reflection key={i} d={d} normal={i} angle={angle} /> : null) : null}
        <Path d={cores(shown)} stroke="#FFFFFF" strokeLinecap="round" strokeWidth={shown > 40 ? 1.3 : 2.3} />
      </G>
    </Svg>
  );
});
