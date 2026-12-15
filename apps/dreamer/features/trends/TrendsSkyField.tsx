import React, { memo, useId, useMemo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeIn, FadeOut, LayoutAnimationConfig, type CSSStyle } from 'react-native-reanimated';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';

import { EASE, EASING } from '@/shared/ui/motion/motion';
import { getDreamIdentityKey } from '@/apps/dreamer/core/dream/identity';
import { spreadStars, type DreamSky, type SkyConstellation } from '@/apps/dreamer/features/trends/sky';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';

import { ConstellationStars } from './ConstellationStars';
import { ConstellationThread } from './ConstellationThread';
import { SKY_HEIGHT, SKY_PALETTE } from './DreamSkyBackdrop';
import { NEXT_STAR_RADIUS } from './TrendsSkyNext';

/** Stars keep clear of the sky's rounded edges. */
export const INSET_X = 22;
export const INSET_Y = 26;
/** Today's empty star waits at a calm height, a little above the middle of the sky. */
const NEXT_HEIGHT = 0.4;

type Spot = { x: number; y: number; radius: number };
export type Placed = { dream: DreamAnalysis; x: number; y: number; analyzed: boolean; radius: number; fullMoon: boolean };

/**
 * The sky's stars in points for a sky `width` wide, spread so none sits on another. With
 * `withNext`, today's empty star takes its place among them, so it never sits on one
 * either; the shared poster leaves it out.
 */
export function placeStars(sky: DreamSky, width: number, withNext: boolean, closeUp = false): { placed: Placed[]; next: Spot | null } {
  const right = Math.max(INSET_X, width - INSET_X);
  const joined = new Set(sky.constellations.flatMap((constellation) => constellation.stars));
  // The first lights form a small arc over the horizon. This view has no time axis:
  // even two dreams recorded minutes apart are far enough apart to tap separately.
  const count = sky.stars.length;
  const drawn: Placed[] = sky.stars.map((star, index) => ({
    dream: star.dream,
    x: INSET_X + (closeUp ? (index + 1) / (count + 1) : star.x) * (right - INSET_X),
    y: closeUp ? SKY_HEIGHT * (count === 1 ? 0.43 : index === 1 ? 0.29 : 0.53 + star.y * 0.1)
      : INSET_Y + star.y * (SKY_HEIGHT - 2 * INSET_Y),
    analyzed: star.analyzed,
    radius: closeUp ? (count === 1 ? 16 : 12)
      : (joined.has(index) ? 9 : star.analyzed ? 6.4 : 5.5) * (1 + 0.2 * Math.cos(star.y * 97)),
    fullMoon: star.fullMoon,
  }));
  const today: Spot | null = withNext && !sky.todayNoted ? {
    x: INSET_X + sky.todayX * (right - INSET_X),
    y: closeUp ? INSET_Y : INSET_Y + NEXT_HEIGHT * (SKY_HEIGHT - 2 * INSET_Y),
    radius: NEXT_STAR_RADIUS,
  } : null;
  const spread = spreadStars<Spot>(today ? [...drawn, today] : drawn,
    { left: INSET_X, top: INSET_Y, right, bottom: SKY_HEIGHT - INSET_Y });
  return today
    ? { placed: spread.slice(0, -1) as Placed[], next: spread[spread.length - 1] }
    : { placed: spread as Placed[], next: null };
}

/** The light left to the stars a chosen emotion or dream type does not reach. */
export const FACET_DIMMED = 0.22;
const FADE_MS = 320;

/** The broad corona and the pinpoint core share a centre with the touch target. */
const StarGroup = memo(function StarGroup({ placed, width, lit, reduced, focus, halo }: {
  placed: readonly Placed[];
  width: number;
  lit: boolean;
  reduced: boolean;
  focus: string | null;
  /** A soft glow wider than the corona: these stars are the ones a chosen facet lights. */
  halo?: boolean;
}) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const corona = `sky-corona-${id}`;
  return (
    <Svg width={width} height={SKY_HEIGHT}>
      <Defs>
        <RadialGradient id={corona} cx="50%" cy="50%" rx="50%" ry="50%">
          <Stop offset="0" stopColor={SKY_PALETTE.title} stopOpacity={0.92} />
          <Stop offset="0.16" stopColor={SKY_PALETTE.accent} stopOpacity={0.62} />
          <Stop offset="0.48" stopColor={SKY_PALETTE.listeningHalo} stopOpacity={0.18} />
          <Stop offset="1" stopColor={SKY_PALETTE.listeningHalo} stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id={`silver-${id}`} cx="50%" cy="50%" rx="50%" ry="50%">
          <Stop offset="0" stopColor={SKY_PALETTE.title} stopOpacity={0.88} />
          <Stop offset="0.28" stopColor={SKY_PALETTE.fullMoon.light} stopOpacity={0.38} />
          <Stop offset="1" stopColor={SKY_PALETTE.fullMoon.light} stopOpacity={0} />
        </RadialGradient>
        {halo ? (
          <RadialGradient id={`sky-halo-${id}`} cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={SKY_PALETTE.listeningHalo} stopOpacity={0.34} />
            <Stop offset="1" stopColor={SKY_PALETTE.listeningHalo} stopOpacity={0} />
          </RadialGradient>
        ) : null}
      </Defs>
      {halo ? placed.map((star) => (
        <Circle key={getDreamIdentityKey(star.dream)} testID="trends.sky.halo" cx={star.x} cy={star.y} r={star.radius * 5.5} fill={`url(#sky-halo-${id})`} />
      )) : null}
      {placed.map((star) => (
        <Circle key={getDreamIdentityKey(star.dream)} cx={star.x} cy={star.y} r={star.radius * 3.2}
          fill={`url(#${star.analyzed ? corona : `silver-${id}`})`} />
      ))}
      {placed.map((star) => star.fullMoon && (
        <Circle key={getDreamIdentityKey(star.dream)} cx={star.x} cy={star.y} r={star.radius + 5}
          fill="none" stroke={SKY_PALETTE.fullMoon.rim} strokeWidth={1.2} />
      ))}
      <ConstellationStars stars={placed} width={width} height={SKY_HEIGHT} lit={lit} reduced={reduced} focus={focus} />
    </Svg>
  );
});

/**
 * The sky's stars, batched in two groups whatever their number. Without `bright`, every
 * star is drawn as usual. With it, the dreams it names stay lit with a halo and the rest
 * dim; the stars never move, only their light crosses over as `brightKey` changes.
 */
export const StarField = memo(function StarField({ placed, width, lit, reduced, focus, bright = null, brightKey = 'all' }: {
  placed: readonly Placed[];
  width: number;
  lit: boolean;
  reduced: boolean;
  focus: string | null;
  bright?: ReadonlySet<number> | null;
  brightKey?: string;
}) {
  const [shining, dimmed] = useMemo(() => {
    if (!bright) return [placed, []] as const;
    return [placed.filter(({ dream }) => bright.has(dream.id)), placed.filter(({ dream }) => !bright.has(dream.id))] as const;
  }, [bright, placed]);
  const fadeIn = reduced ? undefined : FadeIn.duration(FADE_MS).easing(EASING.out);
  const fadeOut = reduced ? undefined : FadeOut.duration(FADE_MS).easing(EASING.out);
  return (
    // The stars drawn on the first frame are already there: only a change of light fades.
    <LayoutAnimationConfig skipEntering>
      {dimmed.length > 0 ? (
        <Animated.View key="dimmed" testID="trends.sky.stars.dimmed" pointerEvents="none" entering={fadeIn} exiting={fadeOut}
          style={StyleSheet.absoluteFill}>
          {/* Its own layer: a fade animates the outer one's opacity, and would end at full light. */}
          <View style={[StyleSheet.absoluteFill, { opacity: FACET_DIMMED }]}>
            <StarGroup placed={dimmed} width={width} lit={false} reduced={reduced} focus={null} />
          </View>
        </Animated.View>
      ) : null}
      <Animated.View key={brightKey} testID="trends.sky.stars.bright" pointerEvents="none" entering={fadeIn} exiting={fadeOut}
        style={StyleSheet.absoluteFill}>
        <StarGroup placed={shining} width={width} lit={lit} reduced={reduced} focus={focus} halo={bright !== null} />
      </Animated.View>
    </LayoutAnimationConfig>
  );
});

/** One constellation on its own layer, so choosing it fades layers without redrawing a star. */
export const ConstellationLayer = memo(function ConstellationLayer({ constellation, placed, width, order, lit, still, reduced, opacity, delay = 160 }: {
  constellation: SkyConstellation;
  placed: readonly Placed[];
  width: number;
  order: number;
  delay?: number;
  lit: boolean;
  /** Drawn whole at once, without the thread's draw. */
  still: boolean;
  reduced: boolean;
  opacity: number;
}) {
  const points = useMemo(() => constellation.stars.map((index) => placed[index]), [constellation, placed]);
  const highlight = useMemo(() => ({
    opacity,
    transitionProperty: 'opacity',
    transitionDuration: reduced ? 0 : 320,
    transitionTimingFunction: EASE.out,
  }) as CSSStyle<ViewStyle>, [opacity, reduced]);

  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, highlight] as StyleProp<ViewStyle>}>
      <Svg width={width} height={SKY_HEIGHT}>
        <ConstellationThread points={points} ink={SKY_PALETTE.accent} lit={lit} still={still} delay={delay + order * 95} />
      </Svg>
    </Animated.View>
  );
});
