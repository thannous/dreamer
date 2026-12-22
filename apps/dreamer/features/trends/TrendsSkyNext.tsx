import React, { memo } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { type CSSStyle } from 'react-native-reanimated';

import { EmptyStarGlyph } from './ConstellationStars';
import { SKY_PALETTE } from './DreamSkyBackdrop';
import { useSkyVisible } from './useSkyVisible';

/** As large as a constellation's star: the dream to come may join one. */
export const NEXT_STAR_RADIUS = 9;
/** The star's box: its tips reach past its radius, and the stroke past them. */
const BOX = Math.ceil(2 * (NEXT_STAR_RADIUS * 1.14 + 1.2));
/** Clear sky between the star's tips and its caption, and between the caption and the sky's edge. */
const CAPTION_GAP = 6;
const EDGE = 8;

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
 * tonight's, and its caption to its left, inside the sky. For the eye only: a screen reader
 * reaches the same promise through the legend's button.
 */
export const TrendsSkyNext = memo(function TrendsSkyNext({ x, y, reduced, onScreen, caption }: {
  /** The star's centre, inside the sky. */
  x: number;
  y: number;
  reduced: boolean;
  /** Its screen is in front, with nothing over it. */
  onScreen: boolean;
  caption: string;
}) {
  const { ref, visible, onLayout } = useSkyVisible(onScreen && !reduced);
  const captionRight = x - NEXT_STAR_RADIUS * 1.14 - CAPTION_GAP;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} testID="trends.sky.next"
      accessible={false} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View ref={ref} onLayout={onLayout} testID="trends.sky.next.star"
        style={[styles.star, { left: x - BOX / 2, top: y - BOX / 2 }, reduced ? STILL : visible ? BREATH : HELD_BREATH] as StyleProp<ViewStyle>}>
        <EmptyStarGlyph size={BOX} strokeWidth={1.2} />
      </Animated.View>
      {captionRight - EDGE >= 40 ? (
        <View style={[styles.caption, { left: EDGE, width: captionRight - EDGE, top: y - 9 }]}>
          <Text numberOfLines={1} className="text-right text-caption leading-[18px] font-sans"
            style={{ color: SKY_PALETTE.muted }}>
            {caption}
          </Text>
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  star: { position: 'absolute', width: BOX, height: BOX },
  caption: { position: 'absolute' },
});
