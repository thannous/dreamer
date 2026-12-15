import { Image } from 'expo-image';
import { useIsFocused } from 'expo-router';
import React, { useEffect, useRef } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import Animated, {
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { BreathAmplitude } from '@/constants/motion';
import { FontFamily } from '@/constants/typography';
import { useBreath } from '@/context/BreathContext';
import { useCompactLayout } from '@/hooks/useCompactLayout';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { TID } from '@/lib/testIDs';
import type { DailyIntention } from '@/lib/types';

const PORTAL_ARTWORK = require('@/assets/onboarding/intention/lunar-duration-v1.webp');
type Props = { value: DailyIntention; valueLabel: string };

/**
 * The daily commitment is tuned like an instrument rather than picked from a
 * settings list. The portal shares the app-wide breath; a tap only settles the
 * live value, keeping the interaction legible without adding another motion
 * language to onboarding.
 */
export function DurationLunarDial({ value, valueLabel }: Props) {
  const { width, height, fontScale } = useWindowDimensions();
  const compact = useCompactLayout();
  const reducedMotion = useReducedMotion();
  const isFocused = useIsFocused();
  const { progress } = useBreath();
  const settle = useSharedValue(1);
  const previousValue = useRef(value);
  const dialSize = Math.min(width - 50, Math.max(180, height * 0.39), compact ? 252 : 320);

  useEffect(() => {
    if (!isFocused) {
      cancelAnimation(settle);
      settle.set(1);
      return;
    }

    if (previousValue.current === value) return;
    previousValue.current = value;

    if (reducedMotion) {
      settle.set(1);
      return;
    }

    settle.set(0.97);
    settle.set(withSpring(1, { duration: 400, dampingRatio: 1 }));
  }, [isFocused, reducedMotion, settle, value]);

  const breathStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0, 1], [0.96, 1]),
    transform: [
      {
        scale: reducedMotion
          ? 1
          : interpolate(progress.get(), [0, 1], [1, 1 + BreathAmplitude.ring]),
      },
    ],
  }));

  const selectionStyle = useAnimatedStyle(() => ({
    opacity: interpolate(settle.get(), [0.97, 1], [0.82, 1]),
    transform: [{ scale: reducedMotion ? 1 : settle.get() }],
  }));

  return (
    <Animated.View
      style={[
        styles.dial,
        { borderRadius: dialSize / 2, height: dialSize, width: dialSize },
        isFocused ? breathStyle : styles.motionRest,
      ]}>
      <Image
        accessible={false}
        source={PORTAL_ARTWORK}
        contentFit="contain"
        recyclingKey="onboarding-intention-lunar-duration"
        style={[StyleSheet.absoluteFill, styles.portalImage]}
      />

      <Animated.View
        accessibilityLiveRegion="polite"
        style={[styles.valueStack, isFocused ? selectionStyle : styles.motionRest]}>
        <Text testID={TID.Text.IntentionDuration} variant="display" tone="accent"
          style={[styles.value, compact && styles.valueCompact, fontScale > 1.15 && styles.valueLargeText]}>
          {valueLabel}
        </Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  dial: {
    alignItems: 'center',
    alignSelf: 'center',
    justifyContent: 'center',
    marginTop: 24,
  },
  motionRest: {
    opacity: 1,
    transform: [{ scale: 1 }],
  },
  portalImage: {
    transform: [{ scale: 1.4 }],
  },
  value: {
    fontFamily: FontFamily.displayLight,
    fontSize: 58,
    lineHeight: 68,
    textShadowColor: 'rgba(212, 165, 116, 0.24)',
    textShadowRadius: 14,
  },
  valueCompact: {
    fontSize: 42,
    lineHeight: 52,
  },
  valueLargeText: {
    fontSize: 25,
    lineHeight: 32,
  },
  valueStack: {
    alignItems: 'center',
    maxWidth: 220,
  },
});
