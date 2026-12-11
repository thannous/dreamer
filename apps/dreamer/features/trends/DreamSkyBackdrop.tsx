import { Image } from 'expo-image';
import React, { memo, useEffect, useMemo, useRef } from 'react';
import { Platform, StyleSheet, type ViewInstance, type ViewStyle } from 'react-native';
import Animated, { type CSSStyle } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { getNoctaliaPalette } from '@/shared/design/noctaliaPalette';
import { DURATION, EASE } from '@/shared/ui/motion/motion';
import { useFrameParallax } from '@/shared/ui/scrollDepth';

export const SKY_HEIGHT = 280;
// The orbital painting has its own night lighting in both app themes.
export const SKY_PALETTE = getNoctaliaPalette('dark');
const TRAVEL = 20;
const horizon = require('@/assets/images/dreamer/dream-sky-orbit.webp');

const arrival: CSSStyle<ViewStyle> = {
  animationName: {
    from: { transform: [{ translateY: 9 }, { scale: 1.07 }] },
    to: { transform: [{ translateY: 0 }, { scale: 1 }] },
  },
  animationDuration: 1200,
  animationTimingFunction: EASE.out,
  animationFillMode: 'both',
};

// Two paths of pinpricks, below the brightness and size of even an unread dream.
function dustPath(width: number, band: number) {
  return Array.from({ length: 60 }, (_, i) => {
    const n = i * 2 + band;
    const a = Math.sin(n * 12.9898 + 4.1414) * 43758.5453;
    const b = Math.sin(n * 78.233 + 1.618) * 24634.6345;
    return `M${((a - Math.floor(a)) * width).toFixed(1)} ${((b - Math.floor(b)) * SKY_HEIGHT).toFixed(1)}h0.2`;
  }).join(' ');
}

export const DreamSkyBackdrop = memo(function DreamSkyBackdrop({ width, lit, reduced, focus, onDrawn }: {
  width: number;
  lit: boolean;
  reduced: boolean;
  /** Horizontal centre of the selected constellation, relative to the centre of the sky. */
  focus: number;
  /** The painting is shown, or could not be: a capture of the sky may be taken then. */
  onDrawn?: () => void;
}) {
  const moving = lit && !reduced;
  const { frame, onLayout, style: drift } = useFrameParallax(moving && Platform.OS !== 'web' ? TRAVEL : 0);
  const plane = useRef<ViewInstance>(null);
  useEffect(() => {
    if (Platform.OS !== 'web' || !moving || !frame.current || !plane.current) return;
    // The browser compositor tracks this card in its nearest scroll container.
    const { ViewTimeline } = window as Window & {
      ViewTimeline?: new (options: { subject: Element; axis: 'block' }) => AnimationTimeline;
    };
    // Use the rounded canvas itself: its overflow mask would be a stationary
    // scroll container for a timeline attached to one of its children.
    const subject = (frame.current as unknown as Element).parentElement;
    if (!ViewTimeline || !subject) return;
    const element = plane.current as unknown as HTMLElement;
    const animation = element.animate([
      { transform: `translateY(-${TRAVEL}px)` }, { transform: `translateY(${TRAVEL}px)` },
    ], { timeline: new ViewTimeline({ subject, axis: 'block' }), fill: 'both' });
    return () => animation.cancel();
  }, [frame, moving]);
  const dust = useMemo(() => [dustPath(width, 0), dustPath(width, 1)], [width]);
  const pan: CSSStyle<ViewStyle> = {
    transform: [{ translateX: reduced ? 0 : -focus * TRAVEL }],
    transitionProperty: 'transform',
    transitionDuration: reduced ? 0 : DURATION.slow,
    transitionTimingFunction: EASE.out,
  };

  return (
    <Animated.View ref={frame} onLayout={onLayout} pointerEvents="none" style={StyleSheet.absoluteFill}
      accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View ref={plane} testID="trends.sky.horizon" style={[styles.bleed, drift]}>
        <Animated.View style={[StyleSheet.absoluteFill, pan]}>
          <Animated.View style={[StyleSheet.absoluteFill, lit && !reduced ? arrival : undefined]}>
            <Image source={horizon} contentFit="cover" contentPosition="bottom left"
              accessible={false} style={StyleSheet.absoluteFill} onDisplay={onDrawn} onError={onDrawn} />
          </Animated.View>
        </Animated.View>
      </Animated.View>
      <Svg width={width} height={SKY_HEIGHT}>
        {dust.map((path, i) => (
          <Path key={i} d={path} fill="none" stroke={SKY_PALETTE.fullMoon.light}
            strokeWidth={i ? 1.35 : 0.8} strokeLinecap="round" opacity={i ? 0.42 : 0.28} />
        ))}
      </Svg>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  bleed: { position: 'absolute', top: -TRAVEL, bottom: -TRAVEL, left: -TRAVEL, right: -TRAVEL },
});
