import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { getNoctaliaPalette } from '@/shared/design/noctaliaPalette';

const sheen = getNoctaliaPalette('dark').collection.sheen;

/** A narrow band of light across the metal, opposite the tilt. */
export function MetalSheen({ size, lightX }: { size: number; lightX: SharedValue<number> | null }) {
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: (lightX ? -lightX.get() : -0.55) * size * 1.1 },
      { rotate: '24deg' },
    ],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', top: -size * 0.25, left: size * 0.32, width: size * 0.36, height: size * 1.5, opacity: 0.7 }, style]}
    >
      <LinearGradient colors={sheen} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ flex: 1 }} />
    </Animated.View>
  );
}
