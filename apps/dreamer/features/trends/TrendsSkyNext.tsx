import React, { memo } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { type CSSStyle } from 'react-native-reanimated';

import { EmptyStarGlyph } from './ConstellationStars';
import { SKY_HEIGHT, SKY_PALETTE } from './DreamSkyBackdrop';
import { useSkyVisible } from './useSkyVisible';

/** As large as a constellation's star: the dream to come may join one. */
export const NEXT_STAR_RADIUS = 9;
/** The star's box: its tips reach past its radius, and the stroke past them. */
const BOX = Math.ceil(2 * (NEXT_STAR_RADIUS * 1.14 + 1.2));
/** Clear sky between the star's tips and its caption, and between the caption and the sky's edge. */
const CAPTION_GAP = 6;
const EDGE = 8;
/** The nights' rail runs along the foot of the sky. */
const FOOT = 18;
/** From the empty star's centre to its caption. */
const CLEAR = NEXT_STAR_RADIUS * 1.14 + CAPTION_GAP;
/** A dream's star glows past its tips: a word this close to its centre, in radii, is hard to read. */
const GLOW = 1.5;

export type CaptionSize = { width: number; height: number };

/**
 * Where the caption reads whole, whatever its language and text size: left of the empty
 * star, else above it, else below, at the first place no dream's star shines through. Null
 * where the sky around it is too full: the empty star stays, and the legend says the same.
 */
export function placeNextCaption(
  star: { x: number; y: number },
  caption: CaptionSize,
  stars: readonly { x: number; y: number; radius: number }[],
  width: number,
  height = SKY_HEIGHT,
): { left: number; top: number } | null {
  const over = Math.min(width - EDGE - caption.width, Math.max(EDGE, star.x - caption.width / 2));
  return [
    { left: star.x - CLEAR - caption.width, top: star.y - caption.height / 2 },
    { left: over, top: star.y - CLEAR - caption.height },
    { left: over, top: star.y + CLEAR },
  ].find(({ left, top }) => left >= EDGE && left + caption.width <= width - EDGE
    && top >= EDGE && top + caption.height <= height - FOOT
    && stars.every(({ x, y, radius }) => Math.hypot(
      x - Math.min(left + caption.width, Math.max(left, x)),
      y - Math.min(top + caption.height, Math.max(top, y)),
    ) >= radius * GLOW)) ?? null;
}

/** A slow breath, so the place reads as waiting rather than as a star. */
const BREATH = {
  animationName: {
    '0%': { opacity: 0.45, transform: [{ scale: 0.94 }] },
    '50%': { opacity: 1, transform: [{ scale: 1.06 }] },
    '100%': { opacity: 0.45, transform: [{ scale: 0.94 }] },
  },
  animationDuration: 2400,
  animationIterationCount: 'infinite',
  animationTimingFunction: 'ease-in-out',
  // Named for the web, where a style without it leaves an animation paused earlier at rest.
  animationPlayState: 'running',
} as CSSStyle<ViewStyle>;
/** The same breath held where it is: behind another screen or scrolled away, it asks for no frame. */
const HELD_BREATH = { ...BREATH, animationPlayState: 'paused' } as CSSStyle<ViewStyle>;
const STILL = { opacity: 0.8 };

/**
 * Today's place in the sky while no dream has been noted today: an empty star waiting for
 * tonight's, and its caption beside it, clear of the dreams' stars. For the eye only: a
 * screen reader reaches the same promise through the legend's button.
 */
export const TrendsSkyNext = memo(function TrendsSkyNext({ x, y, width, place, onMeasure, reduced, onScreen, caption }: {
  /** The star's centre, inside the sky. */
  x: number;
  y: number;
  /** The sky's width. */
  width: number;
  /** The caption's corner. Null until it is measured, or where no clear place is left. */
  place: { left: number; top: number } | null;
  /** The caption's size: it changes with the language and the reader's text size. */
  onMeasure: (size: CaptionSize) => void;
  reduced: boolean;
  /** Its screen is in front, with nothing over it. */
  onScreen: boolean;
  caption: string;
}) {
  const { ref, visible, onLayout } = useSkyVisible(onScreen && !reduced);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} testID="trends.sky.next"
      accessible={false} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View ref={ref} onLayout={onLayout} testID="trends.sky.next.star"
        style={[styles.star, { left: x - BOX / 2, top: y - BOX / 2 }, reduced ? STILL : visible ? BREATH : HELD_BREATH] as StyleProp<ViewStyle>}>
        <EmptyStarGlyph size={BOX} strokeWidth={1.2} />
      </Animated.View>
      <View testID="trends.sky.next.caption" style={[styles.caption, { maxWidth: width - 2 * EDGE }, place ?? styles.unplaced]}
        onLayout={({ nativeEvent: { layout } }) => onMeasure({ width: Math.ceil(layout.width), height: Math.ceil(layout.height) })}>
        <Text numberOfLines={1} className="text-caption leading-[18px] font-sans"
          style={{ color: SKY_PALETTE.muted }}>
          {caption}
        </Text>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  star: { position: 'absolute', width: BOX, height: BOX },
  caption: { position: 'absolute' },
  unplaced: { left: EDGE, top: EDGE, opacity: 0 },
});
