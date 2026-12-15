import React, { useEffect } from 'react';
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { EASING } from '@/shared/ui/motion/motion';
import { getLucidPalette, LucidRadius } from '@/apps/lucid/core/theme';
import { useTheme } from '@/shared/design/ThemeContext';

type LucidGuideOrbProps = {
  /** Omit when a surrounding control already describes the gesture. */
  accessibilityLabel?: string;
  active?: boolean;
  reduceMotion?: boolean;
  testID?: string;
  size?: 'regular' | 'compact' | 'target';
};

/** The painted orb stays still. Only the decorative halo breathes. */
export function LucidGuideOrb({
  accessibilityLabel,
  active = false,
  reduceMotion = false,
  testID = 'lucid-guide-orb',
  size = 'regular',
}: LucidGuideOrbProps) {
  const { colors, mode } = useTheme();
  const palette = getLucidPalette(colors, mode);
  const systemReducedMotion = useReducedMotion();
  const shouldReduceMotion = reduceMotion || systemReducedMotion;
  const pulse = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(pulse);

    if (!active || shouldReduceMotion) {
      pulse.set(0);
      return;
    }

    pulse.set(
      withRepeat(
        withTiming(1, { duration: 2400, easing: EASING.inOut }),
        2,
        true
      )
    );

    return () => cancelAnimation(pulse);
  }, [active, pulse, shouldReduceMotion]);

  const haloStyle = useAnimatedStyle(() => {
    const phase = pulse.get();
    return {
      opacity: shouldReduceMotion ? 0.42 : 0.36 + phase * 0.32,
      transform: [{ scale: shouldReduceMotion ? 1 : 0.98 + phase * 0.04 }],
    };
  });

  return (
    <View
      accessible={!!accessibilityLabel}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={accessibilityLabel ? 'image' : undefined}
      pointerEvents="none"
      testID={testID}
      style={[
        styles.root,
        size === 'compact' && { width: 132 },
        size === 'target' && { width: '100%' },
      ]}
    >
      {size !== 'target' ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.halo, { borderColor: palette.accent }, haloStyle]}
        />
      ) : null}
      <Image
        accessible={false}
        contentFit="contain"
        source={require('@/assets/images/lucid/lucid-guide-orb.webp')}
        style={[styles.image, size !== 'target' && styles.zoom]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    width: 260,
    maxWidth: '100%',
    aspectRatio: 1,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: LucidRadius.xl,
    overflow: 'hidden',
  },
  halo: {
    position: 'absolute',
    zIndex: 1,
    width: '46%',
    aspectRatio: 1,
    borderRadius: LucidRadius.full,
    borderWidth: 2,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  zoom: {
    transform: [{ scale: 1.24 }],
  },
});
