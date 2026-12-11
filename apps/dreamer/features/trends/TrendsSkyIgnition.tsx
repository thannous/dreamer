import React, { memo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { type CSSStyle } from 'react-native-reanimated';

import { EASE } from '@/shared/ui/motion/motion';

import { SKY_PALETTE } from './DreamSkyBackdrop';

/** The ring's widest reach, and the flash's size, around the new star's centre. */
const RING = 76;
const FLASH = 30;
/** How long the birth lasts: the caller lets it go once it has. */
export const IGNITION_MS = 1200;

const FLASHING = {
  animationName: {
    '0%': { opacity: 0, transform: [{ scale: 0.3 }] },
    '18%': { opacity: 0.95, transform: [{ scale: 1.15 }] },
    '100%': { opacity: 0, transform: [{ scale: 0.7 }] },
  },
  animationDuration: 700,
  animationTimingFunction: EASE.out,
  animationFillMode: 'both',
} as CSSStyle<ViewStyle>;

const SPREADING = {
  animationName: {
    from: { opacity: 0.9, transform: [{ scale: 0.2 }] },
    to: { opacity: 0, transform: [{ scale: 1 }] },
  },
  animationDuration: IGNITION_MS,
  animationTimingFunction: EASE.out,
  animationFillMode: 'both',
} as CSSStyle<ViewStyle>;

/**
 * A star just born lights once where it now sits: a quick flash and a ring that widens and
 * fades. Drawn over the sky and gone after, for the eye only; never under reduced motion.
 * A `spark` is the flash alone, for the many stars a replay lights in quick succession.
 */
export const TrendsSkyIgnition = memo(function TrendsSkyIgnition({ x, y, spark = false }: { x: number; y: number; spark?: boolean }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} testID={spark ? 'trends.sky.spark' : 'trends.sky.ignition'}
      accessible={false} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {spark ? null : <Animated.View style={[styles.ring, { left: x - RING / 2, top: y - RING / 2 }, SPREADING] as StyleProp<ViewStyle>} />}
      <Animated.View style={[styles.flash, { left: x - FLASH / 2, top: y - FLASH / 2 }, FLASHING] as StyleProp<ViewStyle>} />
    </View>
  );
});

const styles = StyleSheet.create({
  ring: {
    position: 'absolute', width: RING, height: RING, borderRadius: RING / 2,
    borderWidth: 1.5, borderColor: SKY_PALETTE.accent,
  },
  flash: {
    position: 'absolute', width: FLASH, height: FLASH, borderRadius: FLASH / 2,
    backgroundColor: SKY_PALETTE.title,
    // A soft glow around the flash where shadows are drawn; a plain disc elsewhere.
    shadowColor: SKY_PALETTE.accent, shadowOpacity: 0.9, shadowRadius: 12, shadowOffset: { width: 0, height: 0 },
  },
});
