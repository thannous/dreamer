import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';

import { EASE } from '@/shared/ui/motion/motion';

/**
 * One pass of moonlight across a surface. The moon hangs top right in the story's sky, so
 * its light always sweeps from that corner to the lower left: a band leaning away from it,
 * crossing once and gone. The surface clips it (`overflow: 'hidden'`); only the band moves.
 */
export function Sheen({ color, delay = 0, duration = 900, strength = 0.3 }: {
  /** The light, as `#RRGGBB`. */
  color: string; delay?: number; duration?: number;
  /** How bright the band is at its heart, 0 to 1. */
  strength?: number;
}) {
  const heart = `${color}${Math.round(strength * 255).toString(16).padStart(2, '0')}`;
  return <Animated.View pointerEvents="none" accessible={false} style={[styles.band, {
    opacity: 0,
    animationName: {
      '0%': { opacity: 0, transform: [{ translateX: '250%' }, { rotate: '-18deg' }] },
      '25%': { opacity: 1 },
      '100%': { opacity: 0, transform: [{ translateX: '-150%' }, { rotate: '-18deg' }] },
    },
    animationDuration: duration,
    animationDelay: delay,
    animationTimingFunction: EASE.inOut,
    animationFillMode: 'both',
  }]}>
    <LinearGradient colors={[`${color}00`, heart, `${color}00`]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
  </Animated.View>;
}

const styles = StyleSheet.create({
  // Taller than its surface, so its lean never shows an end.
  band: { position: 'absolute', top: '-25%', bottom: '-25%', left: 0, width: '45%' },
});
