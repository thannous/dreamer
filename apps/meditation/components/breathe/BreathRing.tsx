import { Image } from 'expo-image';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { useTheme } from '@/context/ThemeContext';
import { RING_SCALE_MIN } from '@/lib/breathing';
import type { AccentPair } from '@/lib/types';

type Props = {
  /** Driven by the engine on the UI thread. */
  scale: SharedValue<number>;
  accent: AccentPair;
  size: number;
};

/**
 * The ring that breathes.
 *
 * Two concentric circles: a soft halo that carries most of the movement, and a
 * thin champagne rule that gives the eye an exact edge to follow. Scaling a
 * plain view rather than animating SVG props keeps this entirely on the UI
 * thread with no per-frame React work.
 */
export function BreathRing({ scale, accent, size }: Props) {
  const { colors, mode } = useTheme();
  // Pattern accents are night blues. On a light world that blue turned the
  // halo into a grey disc over the dawn; there the halo takes the world's own
  // accent and stays in its palette.
  const haloColor = mode === 'light' ? colors.accent : accent[0];

  // Keep the centre large enough for a two-word phase while fully exhaled.
  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 0.8 + ((scale.get() - RING_SCALE_MIN) / (1 - RING_SCALE_MIN)) * 0.2 }],
  }));

  const haloStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
    // The halo lags the rule in weight, not in time: brightest fully inhaled.
    opacity: 0.18 + (scale.get() - RING_SCALE_MIN) * 0.5,
  }));

  return (
    <View className="items-center justify-center" style={{ width: size, height: size }}>
      <Animated.View
        style={[
          haloStyle,
          {
            position: 'absolute',
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: haloColor,
          },
        ]}
      />
      <Animated.View
        style={[
          ringStyle,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            borderWidth: 1,
            borderColor: colors.accent,
            backgroundColor: colors.background + (mode === 'dark' ? '78' : 'B0'),
          },
        ]}
      >
        <Image
          accessible={false}
          source={require('@/assets/onboarding/breath-halo-v2.png')}
          contentFit="contain"
          style={[StyleSheet.absoluteFill, { transform: [{ scale: 1.32 }], opacity: 0.68 }]}
        />
      </Animated.View>
    </View>
  );
}
