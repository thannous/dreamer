import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { LucidScene, LucidSpace } from '@/apps/lucid/core/theme';

import { lucidArtworkFade } from './artworkFade';

// The arc starts 24 points above the bottom of the SVG at the sides,
// where the status bar clock and battery cross it while scrolling.
export function lucidArtworkDepth(height: number | undefined, overlap = 0, gap: number = LucidSpace.lg) {
  return height === undefined ? undefined : height - overlap - gap - 24;
}

type Props = {
  ground: string;
  placement: 'scene' | 'landscape' | 'edge';
  /** Space occupied by the following section's negative margin. */
  overlap?: number;
  edgeHeight?: number;
};

export function LucidArtworkEdge({ ground, placement, overlap = 0, edgeHeight }: Props) {
  if (ground === LucidScene.shadow) {
    return (
      <LinearGradient
        {...lucidArtworkFade(placement)}
        pointerEvents="none"
        style={edgeHeight ? [styles.bottom, { height: edgeHeight }] : StyleSheet.absoluteFill}
      />
    );
  }

  // Paper starts below the arc, never over the painting. The Atlas already
  // has a gap below its sky, whereas the other titles start inside the hero.
  const gap = placement === 'edge' ? 0 : LucidSpace.lg;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.bottom}>
      <Svg width="100%" height={32} viewBox="0 0 400 32" preserveAspectRatio="none">
        <Path d="M0 8 Q200 52 400 8 V32 H0 Z" fill={ground} />
        <Path d="M0 2 Q200 46 400 2" fill="none" stroke={LucidScene.accent} strokeOpacity={0.65} />
      </Svg>
      <View style={{ backgroundColor: ground, height: gap + overlap }} />
    </View>
  );
}

const styles = StyleSheet.create({
  bottom: { position: 'absolute', bottom: 0, left: 0, right: 0 },
});
