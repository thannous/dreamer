import React, { memo, useMemo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeIn, FadeOut, LayoutAnimationConfig, type CSSStyle } from 'react-native-reanimated';
import Svg from 'react-native-svg';

import { EASE, EASING } from '@/shared/ui/motion/motion';
import { getDreamIdentityKey } from '@/apps/dreamer/core/dream/identity';
import { spreadStars, starsApart, type DreamSky, type SkyConstellation } from '@/apps/dreamer/features/trends/sky';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';

import { CrystalField } from './CrystalField';
import { ConstellationThread } from './ConstellationThread';
import { SKY_HEIGHT, SKY_PALETTE } from './DreamSkyBackdrop';
import { NEXT_STAR_RADIUS, placeNextCaption, type CaptionSize } from './TrendsSkyNext';

/** Stars keep clear of the sky's rounded edges. */
export const INSET_X = 22;
export const INSET_Y = 26;
/** Today's empty star waits at a calm height, a little above the middle of the sky. */
const NEXT_HEIGHT = 0.4;
/** The step between the heights tried for it when stars crowd its caption out. */
const NEXT_STEP = 4;

type Spot = { x: number; y: number; radius: number };
export type Placed = { dream: DreamAnalysis; x: number; y: number; analyzed: boolean; radius: number; fullMoon: boolean };

/**
 * The sky's stars in points for a sky `width` wide, spread so none sits on another. With
 * `withNext`, today's empty star takes its place among them, so it never sits on one
 * either; the shared poster leaves it out.
 */
export function placeStars(sky: DreamSky, width: number, withNext: boolean, closeUp = false, height = SKY_HEIGHT): { placed: Placed[]; next: Spot | null } {
  const right = Math.max(INSET_X, width - INSET_X);
  const joined = new Set(sky.constellations.flatMap((constellation) => constellation.stars));
  // The first lights form a small arc over the horizon. This view has no time axis:
  // even two dreams recorded minutes apart are far enough apart to tap separately.
  const count = sky.stars.length;
  // Leave enough room for the facets and tips before resolving collisions.
  const radius = count <= 12 ? 11 : count <= 32 ? 8.8 : 6.4;
  // The lights grow a little with a taller sky.
  const scale = Math.min(1.35, height / SKY_HEIGHT);
  const drawn: Placed[] = sky.stars.map((star, index) => ({
    dream: star.dream,
    x: INSET_X + (closeUp ? (index + 1) / (count + 1) : star.x) * (right - INSET_X),
    y: closeUp ? height * (count === 1 ? 0.43 : index === 1 ? 0.29 : 0.53 + star.y * 0.1)
      : INSET_Y + star.y * (height - 2 * INSET_Y),
    analyzed: star.analyzed,
    radius: scale * (closeUp ? (count === 1 ? 16 : 12)
      : (star.analyzed ? (joined.has(index) ? Math.max(9, radius + 1) : radius) : count <= 12 ? 7.5 : 5.5)
        * (1 + 0.12 * Math.cos(star.y * 97))),
    fullMoon: star.fullMoon,
  }));
  const today: Spot | null = withNext && !sky.todayNoted ? {
    x: INSET_X + sky.todayX * (right - INSET_X),
    y: closeUp ? INSET_Y : INSET_Y + NEXT_HEIGHT * (height - 2 * INSET_Y),
    radius: NEXT_STAR_RADIUS,
  } : null;
  const spread = spreadStars<Spot>(today ? [...drawn, today] : drawn,
    { left: INSET_X, top: INSET_Y, right, bottom: height - INSET_Y });
  return today
    ? { placed: spread.slice(0, -1) as Placed[], next: spread[spread.length - 1] }
    : { placed: spread as Placed[], next: null };
}

/**
 * Settles the empty star where its measured caption reads whole. Today's night sets the
 * star across the sky, but its height says nothing: where the dreams' stars crowd the
 * caption out, it waits at the nearest height with room for both. No dream's star moves.
 * In a sky too full for the caption, it stays put without one: the legend says the same.
 */
export function settleNext(waiting: Spot, placed: readonly Placed[], caption: CaptionSize, width: number, height = SKY_HEIGHT): {
  next: Spot;
  caption: { left: number; top: number } | null;
} {
  for (let away = 0; away < height; away += NEXT_STEP) {
    for (const y of away ? [waiting.y - away, waiting.y + away] : [waiting.y]) {
      const next = away ? { ...waiting, y } : waiting;
      if (away && (y < INSET_Y || y > height - INSET_Y
        || placed.some((star) => Math.hypot(star.x - next.x, star.y - y) < starsApart(star, next)))) continue;
      const place = placeNextCaption(next, caption, placed, width, height);
      if (place) return { next, caption: place };
    }
  }
  return { next: waiting, caption: null };
}

/** The light left to the stars a chosen emotion or dream type does not reach. */
export const FACET_DIMMED = 0.22;
const FADE_MS = 320;

/**
 * The sky's stars, batched in two groups whatever their number. Without `bright`, every
 * star is drawn as usual. With it, the dreams it names stay lit with a halo and the rest
 * dim; the stars never move, only their light crosses over as `brightKey` changes.
 */
export const StarField = memo(function StarField({ placed, shown, width, height, lit, reduced, focus, emotion, bright = null, brightKey = 'all' }: {
  placed: readonly Placed[];
  /** The replay uses the symbols lens, lighting the first `shown` stars in order. */
  shown?: number;
  width: number;
  height?: number;
  lit: boolean;
  reduced: boolean;
  focus: string | null;
  emotion?: string | null;
  bright?: ReadonlySet<string> | null;
  brightKey?: string;
}) {
  const [shining, dimmed] = useMemo(() => {
    if (!bright) return [placed, []] as const;
    // The lens can change during the scroll to a replay. Reveal in time order
    // before splitting the stars, so neither layer gives away a later night.
    const litStars: Placed[] = [];
    const faintStars: Placed[] = [];
    for (const star of shown === undefined ? placed : placed.slice(0, shown)) {
      (bright.has(getDreamIdentityKey(star.dream)) ? litStars : faintStars).push(star);
    }
    return [litStars, faintStars] as const;
  }, [bright, placed, shown]);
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
            <CrystalField placed={dimmed} width={width} height={height} lit={false} reduced={reduced} focus={null} />
          </View>
        </Animated.View>
      ) : null}
      <Animated.View key={brightKey} testID="trends.sky.stars.bright" pointerEvents="none" entering={fadeIn} exiting={fadeOut}
        style={StyleSheet.absoluteFill}>
        <CrystalField emotion={emotion} placed={shining} shown={bright ? undefined : shown} width={width} height={height}
          lit={lit} reduced={reduced} focus={focus} halo={bright !== null} />
      </Animated.View>
    </LayoutAnimationConfig>
  );
});

/** One constellation on its own layer, so choosing it fades layers without redrawing a star. */
export const ConstellationLayer = memo(function ConstellationLayer({ constellation, placed, width, height = SKY_HEIGHT, order, lit, still, reduced, opacity, delay = 160 }: {
  constellation: SkyConstellation;
  placed: readonly Placed[];
  width: number;
  height?: number;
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
      <Svg width={width} height={height}>
        <ConstellationThread points={points} ink={SKY_PALETTE.accent} lit={lit} still={still} delay={delay + order * 95} />
      </Svg>
    </Animated.View>
  );
});
