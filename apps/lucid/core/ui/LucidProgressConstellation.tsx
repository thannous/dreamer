import { Image } from 'expo-image';
import React, { type ReactNode } from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';

import { LucidArtworkEdge } from '@/apps/lucid/core/ui/LucidArtworkEdge';
import { LucidSpace } from '@/apps/lucid/core/theme';

export const LUCID_PROGRESS_REFLOW_MIN_WIDTH = 380;
export const LUCID_PROGRESS_REFLOW_FONT_SCALE = 1.3;

export function shouldUseLucidProgressReflow(width: number, fontScale: number) {
  return width < LUCID_PROGRESS_REFLOW_MIN_WIDTH || fontScale >= LUCID_PROGRESS_REFLOW_FONT_SCALE;
}

/**
 * Neutral celestial path. Stars, labels and selected method live in React Native
 * so the raster never encodes a statistic or a leader.
 */
export function LucidProgressConstellation({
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
  onLayout?: ViewProps['onLayout'];
}) {
  return (
    <View
      onLayout={onLayout}
      pointerEvents="box-none"
      style={[styles.hero, reflow ? styles.heroReflow : styles.heroMap]}
    >
      <Image
        accessibilityElementsHidden
        accessible={false}
        contentFit="cover"
        contentPosition={{ left: '50%', top: '38%' }}
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
        source={source}
        style={StyleSheet.absoluteFill}
      />
      <LucidArtworkEdge ground={fadeColor} placement="landscape" overlap={LucidSpace.xl * 2} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    width: '100%',
    overflow: 'hidden',
  },
  heroMap: { aspectRatio: 0.92 },
  heroReflow: {
    // Let long labels and larger fonts push the arc below the last method.
    paddingBottom: LucidSpace.xl * 4,
    marginBottom: LucidSpace.sm,
  },
});
