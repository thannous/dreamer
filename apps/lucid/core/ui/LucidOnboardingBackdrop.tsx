import { type ReactNode, useMemo } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Image,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, { useReducedMotion, type CSSStyle } from 'react-native-reanimated';

import { DURATION, EASE } from '@/shared/ui/motion/motion';
import { getNoctaliaPalette } from '@/shared/design/noctaliaPalette';
import type { ThemeAmbience } from '@/shared/design/themeAmbience';

// The first scene belongs to the interactive introduction.
const ONBOARDING_SCENES = [
  require('@/assets/images/lucid/onboarding/onboarding-step-2-waypoints.webp'),
  require('@/assets/images/lucid/onboarding/onboarding-step-3.webp'),
  require('@/assets/images/lucid/onboarding/onboarding-step-4.webp'),
  require('@/assets/images/lucid/onboarding/onboarding-step-5.webp'),
] as const;

export function LucidOnboardingBackdrop({
  ambience = 'dark',
  step,
}: {
  ambience?: ThemeAmbience;
  step: number;
}) {
  const lightReading = ambience === 'morning' || ambience === 'light';
  const surface = getNoctaliaPalette(lightReading ? 'light' : 'dark');
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
    >
      <Image
        resizeMode="cover"
        source={ONBOARDING_SCENES[step]}
        style={styles.scene}
        testID={`lucid-onboarding-background-${step + 1}`}
      />
      <LinearGradient
        colors={[surface.illustration.scrim, surface.illustration.scrim, surface.background]}
        locations={[0, 0.62, 0.84]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

export function LucidOnboardingStage({
  children,
  direction = 1,
  reduceMotion = false,
  style,
}: {
  children: ReactNode;
  direction?: -1 | 1;
  reduceMotion?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const systemReducedMotion = useReducedMotion();
  const entrance = useMemo<CSSStyle>(() => ({
    animationName: {
      from: { opacity: 0, transform: [{ translateX: direction * 32 }] },
      to: { opacity: 1, transform: [{ translateX: 0 }] },
    },
    animationDuration: DURATION.normal,
    animationTimingFunction: EASE.out,
    animationFillMode: 'both',
  }), [direction]);
  if (reduceMotion || systemReducedMotion) return <View style={style}>{children}</View>;
  return (
    <Animated.View style={[entrance, style] as StyleProp<ViewStyle>}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  scene: { width: '100%', height: '100%' },
});
