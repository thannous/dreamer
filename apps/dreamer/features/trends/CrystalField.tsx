import React, { memo, useEffect, useId, useMemo } from 'react';
import Animated, { cancelAnimation, useAnimatedProps, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Defs, G, Path, RadialGradient, Stop } from 'react-native-svg';

import { EASING } from '@/shared/ui/motion/motion';
import { SKY_HEIGHT, SKY_PALETTE } from './DreamSkyBackdrop';
import { starCrystal, starIdentity } from './starCrystal';
import type { Placed } from './TrendsSkyField';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const SHADES = [-0.68, -0.44, -0.17, 0.08, 0.42, 0.85];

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
export const CrystalField = memo(function CrystalField({ placed, width, lit, reduced, focus, halo, emotion }: {
  placed: readonly Placed[];
  width: number;
  lit: boolean;
  reduced: boolean;
  focus: string | null;
  halo?: boolean;
  emotion?: string | null;
}) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const { gems, colors, shades, normals, cores } = useMemo(() => {
    const pigment = new Map<string, string[]>();
    const faces = SHADES.map(() => [] as string[]);
    const shine = Array.from({ length: 8 }, () => [] as string[]);
    const centres: string[] = [];
    const gems = placed.map(({ dream, analyzed, x, y, radius, fullMoon }) => {
      const { color, type, seed } = starIdentity(dream, analyzed, emotion);
      const mesh = starCrystal(type, seed, x, y, radius);
      const shapes = pigment.get(color) ?? [];
      shapes.push(mesh.outline);
      pigment.set(color, shapes);
      for (const face of mesh.faces) {
        faces[face.shade].push(face.path);
        if (analyzed) shine[face.normal].push(face.path);
      }
      const { x: cx, y: cy } = mesh.centre;
      centres.push(`M${cx} ${cy}h0.01`);
      return { x, y, radius, fullMoon, analyzed, gradient: 'corona' + id + color.slice(1) };
    });
    return { gems, colors: Array.from(pigment, ([color, paths]) => ({ color, d: paths.join('') })),
      shades: faces.map(rows => rows.join('')), normals: shine.map(rows => rows.join('')), cores: centres.join('') };
  }, [placed, emotion, id]);
  const angle = useSharedValue(0);
  const moving = lit && !reduced && gems.length > 0 && gems.length <= 32;
  useEffect(() => {
    if (!moving) return;
    angle.set(0);
    angle.set(withTiming(1, { duration: 2050, easing: EASING.inOut }));
    return () => cancelAnimation(angle);
  }, [moving, focus, angle]);
  if (!gems.length) return null;
  return (
    <Svg width={width} height={SKY_HEIGHT}>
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
          fill={`url(#${gem.gradient})`} opacity={0.52} />
      )) : null}
      {gems.map((gem, i) => (
        <Circle key={i} testID={gem.analyzed ? 'trends.sky.corona' : 'trends.sky.silver'}
          cx={gem.x} cy={gem.y} r={gem.radius * 2.95} fill={`url(#${gem.gradient})`} />
      ))}
      {gems.map((gem, i) => gem.fullMoon && (
        <Circle key={i} cx={gem.x} cy={gem.y} r={gem.radius + 5} fill="none" stroke={SKY_PALETTE.fullMoon.rim} strokeWidth={1.2} />
      ))}
      <G strokeLinejoin="round">
        {colors.map(({ color, d }) => <Path key={color} d={d} fill={color} stroke={color} strokeWidth={0.95} />)}
        {shades.map((d, i) => d ? <Path key={i} d={d} fill={SHADES[i] < 0 ? '#080D26' : '#FFFFFF'}
          fillOpacity={Math.abs(SHADES[i])} /> : null)}
        {moving ? normals.map((d, i) => d ? <Reflection key={i} d={d} normal={i} angle={angle} /> : null) : null}
        <Path d={cores} stroke="#FFFFFF" strokeLinecap="round" strokeWidth={gems.length > 40 ? 1.3 : 2.3} />
      </G>
    </Svg>
  );
});
