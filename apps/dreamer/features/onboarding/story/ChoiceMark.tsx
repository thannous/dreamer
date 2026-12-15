import React from 'react';
import { StyleSheet, View, type ColorValue } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { IconSymbol } from '@/shared/ui/icon-symbol';
import { DURATION, EASE } from '@/shared/ui/motion/motion';

const RING = 1.5;

/**
 * A choice mark. The outline is always there; the fill and its check arrive when the choice
 * is made (a short fade and a small growth) and leave the same way, so picking another
 * answer reads as the mark moving, not as two redraws. Only opacity and scale move.
 */
export function ChoiceMark({ selected, size, checkSize, ring, fill, check, checkbox = false }: {
  selected: boolean; size: number; checkSize: number; ring: ColorValue; fill: ColorValue; check: ColorValue;
  checkbox?: boolean;
}) {
  const reduced = useReducedMotion();
  const borderRadius = checkbox ? 6 : size / 2;
  return <View style={[styles.ring, { width: size, height: size, borderRadius, borderColor: ring }]}>
    <Animated.View style={[styles.fill, {
      borderRadius, backgroundColor: fill,
      opacity: selected ? 1 : 0,
      transform: [{ scale: selected || reduced ? 1 : 0.6 }],
      transitionProperty: ['opacity', 'transform'],
      transitionDuration: DURATION.fast,
      transitionTimingFunction: EASE.out,
    }]}>
      <IconSymbol name="checkmark" size={checkSize} color={check} />
    </Animated.View>
  </View>;
}

const styles = StyleSheet.create({
  ring: { borderWidth: RING, alignItems: 'center', justifyContent: 'center' },
  // Over the ring too, so a chosen mark is one disc.
  fill: { position: 'absolute', top: -RING, right: -RING, bottom: -RING, left: -RING, alignItems: 'center', justifyContent: 'center' },
});
