import React, { memo, useMemo } from 'react';
import { Platform, StyleSheet } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import type { SkyFullMoon, SkyNight } from '@/apps/dreamer/features/trends/sky';

import { SKY_HEIGHT, SKY_PALETTE } from './DreamSkyBackdrop';

/** Below the lowest star's tips, inside the sky's bottom inset. */
const RAIL_FOOT = 11;
/** Closer than this, a night's dot would merge into the next one's. */
export const RAIL_MIN_GAP = 5;
/** A night without a dream: present, but quieter than the dust behind it. */
export const RAIL_EMPTY = { color: SKY_PALETTE.fullMoon.light, opacity: 0.32, radius: 1.1 };
const RAIL_DREAMT = { color: SKY_PALETTE.accent, opacity: 0.95, radius: 1.9 };
/** A night a replay has not reached yet: dimmed, and silent on whether it was dreamt. */
const RAIL_AHEAD = { color: SKY_PALETTE.fullMoon.light, opacity: 0.14, radius: 1.1 };
/** Closer than this, two full moons' rings would touch. */
export const MOON_MARK_MIN_GAP = 8;
const MOON_MARK_RADIUS = 3.2;
/**
 * Hidden from screen readers on native. On the web react-native-svg hands these props to the
 * DOM `<svg>`, which knows none of them; the canvas around it already speaks for the sky.
 */
const HIDDEN = Platform.OS === 'web' ? {} : {
  accessible: false, accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const,
};

const dot = (x: number, y: number, r: number) =>
  `M${(x - r).toFixed(2)} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

/** Whether the nights can be told apart at this width, `left` to `right` being the stars' span. */
export const railFits = (nights: readonly SkyNight[], left: number, right: number) =>
  nights.length > 0 && (right - left) / nights.length >= RAIL_MIN_GAP;

/**
 * One dot per night along the foot of the sky, a dreamt night in the stars' gold: the
 * nights without a dream read at a glance, and so does how regular the dreaming is.
 * Three paths for every night, so a season costs no more than a week. During a replay,
 * only the first `reached` nights show; the others wait dimmed.
 */
export const TrendsSkyRail = memo(function TrendsSkyRail({ nights, width, height = SKY_HEIGHT, left, right, reached }: {
  nights: readonly SkyNight[];
  width: number;
  height?: number;
  /** Where the stars' scale starts and ends across the sky. */
  left: number;
  right: number;
  reached?: number;
}) {
  const paths = useMemo(() => {
    const dreamt: string[] = [];
    const empty: string[] = [];
    const ahead: string[] = [];
    const y = height - RAIL_FOOT;
    nights.forEach((night, i) => {
      const x = left + night.x * (right - left);
      if (reached !== undefined && i >= reached) ahead.push(dot(x, y, RAIL_AHEAD.radius));
      else if (night.dreamt) dreamt.push(dot(x, y, RAIL_DREAMT.radius));
      else empty.push(dot(x, y, RAIL_EMPTY.radius));
    });
    return { dreamt: dreamt.join(''), empty: empty.join(''), ahead: ahead.join('') };
  }, [height, left, nights, reached, right]);

  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none" testID="trends.sky.rail" {...HIDDEN}>
      {paths.ahead ? <Path d={paths.ahead} fill={RAIL_AHEAD.color} opacity={RAIL_AHEAD.opacity} /> : null}
      {paths.empty ? <Path d={paths.empty} fill={RAIL_EMPTY.color} opacity={RAIL_EMPTY.opacity} /> : null}
      {paths.dreamt ? <Path d={paths.dreamt} fill={RAIL_DREAMT.color} opacity={RAIL_DREAMT.opacity} /> : null}
    </Svg>
  );
});

/** Whether the full moons' rings can be told apart at this width, `left` to `right` being the stars' span. */
export const moonMarksFit = (moons: readonly SkyFullMoon[], left: number, right: number) =>
  moons.length > 0 && moons.every((moon, i) => i === 0 || (moon.x - moons[i - 1].x) * (right - left) >= MOON_MARK_MIN_GAP);

/**
 * A silver ring on the rail at each full moon's night, in the stars' full moon silver: the
 * lunar cycles read along the sky, even past a season, where the nights' dots are not drawn.
 */
export const TrendsSkyMoonMarks = memo(function TrendsSkyMoonMarks({ moons, width, height = SKY_HEIGHT, left, right }: {
  moons: readonly SkyFullMoon[];
  width: number;
  height?: number;
  left: number;
  right: number;
}) {
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none" testID="trends.sky.moons" {...HIDDEN}>
      {moons.map((moon) => (
        <Circle key={moon.at} cx={left + moon.x * (right - left)} cy={height - RAIL_FOOT} r={MOON_MARK_RADIUS}
          fill="none" stroke={SKY_PALETTE.fullMoon.rim} strokeWidth={1.2} />
      ))}
    </Svg>
  );
});
