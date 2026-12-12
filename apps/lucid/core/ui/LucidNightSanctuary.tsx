import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { type ReactNode } from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';

import { lucidArtworkFade } from '@/apps/lucid/core/ui/artworkFade';
import { LucidSpace } from '@/apps/lucid/core/theme';

export const LUCID_NIGHT_REFLOW_MIN_WIDTH = 380;
export const LUCID_NIGHT_REFLOW_FONT_SCALE = 1.3;

export function shouldUseLucidNightReflow(width: number, fontScale: number) {
  return width < LUCID_NIGHT_REFLOW_MIN_WIDTH || fontScale >= LUCID_NIGHT_REFLOW_FONT_SCALE;
}

/**
 * Neutral night-ritual artwork: open sanctuary, basin and three empty plinths.
 * Selection, copy and controls stay in React Native so the bitmap never bakes state.
 */
export function LucidNightSanctuary({
  fadeColor,
  reflow,
  source,
  children,
  onLayout,
}: {
  fadeColor: string;
  reflow: boolean;
  source: number;
  children?: ReactNode;
  /** Lets the screen keep a light status bar while the painting sits under it. */
  onLayout?: ViewProps['onLayout'];
}) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[styles.hero, reflow && styles.heroReflow]}
      onLayout={onLayout}
    >
      <Image
        accessible={false}
        contentFit="cover"
        contentPosition={{ left: '50%', top: '42%' }}
        source={source}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        {...lucidArtworkFade(fadeColor, 'landscape')}
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
      />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    width: '100%',
    aspectRatio: 0.92,
    overflow: 'hidden',
  },
  heroReflow: {
    aspectRatio: 1.18,
    marginBottom: LucidSpace.sm,
  },
});
