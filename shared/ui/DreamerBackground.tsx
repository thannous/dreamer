import { Image, type ImageContentPosition } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getDreamerArtwork, type DreamerScene } from '@/shared/design/dreamerArtwork';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { isTabletWindow } from '@/shared/design/layout';
import { useTheme } from '@/shared/design/ThemeContext';
import { RailEdgeFade } from './RailEdgeFade';
import { usePaintingArrival, usePaintingDepthStyle, useHeaderStretchStyle } from './headerStretch';

type Props = {
  scene: DreamerScene;
  height: number;
  background?: string;
  /** Fixed over scrolling content (not inside it): it grows down on a pull instead of following it. */
  pinned?: boolean;
  /** Where the painting has fully become the page's ground (the bottom of its header), in points. */
  fadeEnd?: number;
  /** Fade out while the page scrolls down; off when the header around it already fades. */
  fadeOnScroll?: boolean;
  /** Stays in place while the page scrolls under it, instead of scrolling with the page. */
  fixed?: boolean;
  /** An open scene: the painting fills the header and melts into the page from its title. */
  immersive?: boolean;
  /** Open scene: where the title block starts, in points, so the page's ground rises behind it. */
  titleTop?: number;
};

/**
 * The painting itself settles as its screen opens and lags behind the page as it scrolls,
 * so the scene seems to lie deeper than the copy over it.
 */
function PaintingLayer({ height, frame, children }: {
  height: number;
  frame: 'scrolls' | 'fixed';
  children: React.ReactNode;
}) {
  const depth = usePaintingDepthStyle(height, frame);
  const arrival = usePaintingArrival();
  return <Animated.View style={[StyleSheet.absoluteFill, depth]}>
    <Animated.View style={[StyleSheet.absoluteFill, arrival]}>{children}</Animated.View>
  </Animated.View>;
}

/** The night astral scene has a dark line down each side, a few points wide across a tablet: it runs off the page. */
function paintingFill(scene: DreamerScene, mode: 'light' | 'dark', tablet: boolean) {
  return tablet && scene === 'astral' && mode === 'dark' ? styles.overscan : StyleSheet.absoluteFill;
}

/**
 * A band keeps the foot of its scene, where the subject lies. Across a tablet it is a far
 * thinner slice, and the foot of the journal by day is only the brown wood of its table, too dark
 * for the title: it opens on the lake behind it instead.
 */
function bandPosition(scene: DreamerScene, mode: 'light' | 'dark', tablet: boolean): ImageContentPosition {
  if (scene === 'reverie') return 'top';
  return tablet && scene === 'journal' && mode === 'light' ? { top: '42%', right: 0 } : 'bottom right';
}

/** A real opening onto the scene: copy lives on the theme's reading surface below it.
 * No paper/night wash covers the painting. Only its last stretch melts into the page.
 */
export function DreamerArtworkWindow({ scene, style, bleedTop = 0, maxHeight = 240 }: {
  scene: DreamerScene;
  style?: StyleProp<ViewStyle>;
  /** The scroller's top padding the painting rises through, so it starts at the top of the screen. */
  bleedTop?: number;
  /** The painting's height on a roomy screen, below the top bleed. */
  maxHeight?: number;
}) {
  const { colors, mode } = useTheme();
  const { width, height, fontScale } = useContentWindow();
  const ground = getNoctaliaDesignTokens(colors, mode).screen.background;
  const artworkKey = `${scene}:${mode}`;
  const [failedArtwork, setFailedArtwork] = useState<string | null>(null);
  const compact = height < 700 || fontScale >= 1.5;
  // Stretched to a tablet's width at a phone's height, the painting would be a ribbon.
  const tablet = isTabletWindow(width, height);
  const roomyHeight = tablet ? Math.max(maxHeight, Math.min(maxHeight * 1.5, height * 0.36)) : maxHeight;
  const paintingHeight = Math.min(compact ? Math.min(128, maxHeight) : roomyHeight, width * 0.625);
  const stretch = useHeaderStretchStyle(paintingHeight + bleedTop);

  if (failedArtwork === artworkKey) return null;
  return <Animated.View
    testID={`artwork.window.${scene}`}
    pointerEvents="none" accessible={false} accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants"
    style={[{ height: paintingHeight + bleedTop, marginTop: -bleedTop, alignSelf: 'stretch', flexShrink: 0, overflow: 'hidden', backgroundColor: ground, transformOrigin: 'top center' }, style, stretch]}
  >
    <PaintingLayer height={paintingHeight + bleedTop} frame="scrolls">
      <Image testID={`image.background.${scene}`} accessible={false}
        source={getDreamerArtwork(scene, mode)} contentFit="cover" contentPosition="center"
        // Bundled Android resource IDs can move between compatible app updates.
        // Keep these local paintings out of the persisted resource-ID cache.
        cachePolicy="memory"
        recyclingKey={artworkKey} onError={() => setFailedArtwork(artworkKey)} style={paintingFill(scene, mode, tablet)} />
    </PaintingLayer>
    {/* Eased over about 120 points: the scene thins into the page instead of stopping at a line. */}
    <LinearGradient colors={[`${ground}00`, `${ground}33`, `${ground}8C`, `${ground}D9`, ground]}
      locations={[0, 0.3, 0.6, 0.85, 1]}
      style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: Math.min(120, paintingHeight * 0.6) }} />
  </Animated.View>;
}

/** A static, decorative painting fades into the page's own readable ground. */
export function DreamerBackground({ scene, height, background, pinned = false, fadeEnd, fadeOnScroll = true, fixed = false, immersive = false, titleTop }: Props) {
  const { colors, mode } = useTheme();
  const tokens = getNoctaliaDesignTokens(colors, mode);
  const insets = useSafeAreaInsets();
  const { width, height: windowHeight } = useContentWindow();
  const tablet = isTabletWindow(width, windowHeight);
  const artworkKey = `${scene}:${mode}`;
  const [failedArtwork, setFailedArtwork] = useState<string | null>(null);
  const ground = background ?? tokens.screen.background;
  const spaciousHero = scene === 'sleep' || scene === 'ritual';
  const readingStart = Math.min(0.68, (insets.top + (spaciousHero ? 190 : 72)) / height);
  const stretch = useHeaderStretchStyle(height, pinned, fadeOnScroll);
  // The painting melts into the page over 80 points and is pure ground by the bottom of its
  // header, so content with its own ground below never meets it as an edge.
  const fadeEndAt = Math.min(1, Math.max(readingStart + 0.05, (fadeEnd ?? height) / height));
  const fadeStart = Math.max(readingStart, fadeEndAt - 80 / height);
  // No veil over the painting, the top of the screen included (owner decision 2026-10-17):
  // header copy reads on its own halo of the ground. Open scene: the ground rises from the
  // title block (however far a wrapped intro lifts it); in a short window it starts higher.
  const titleVeil = Math.max(0, Math.min(fadeEndAt - 160 / height, ((titleTop ?? Infinity) - 8) / height));
  const clearEnd = immersive ? titleVeil : fadeStart;
  const veil = {
    colors: [`${ground}00`, `${ground}00`, ground, ground] as const,
    locations: [0, clearEnd, fadeEndAt, 1] as const,
  };

  return (
    <Animated.View
      pointerEvents="none"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.band, { height, backgroundColor: ground }, stretch]}
    >
      {failedArtwork !== artworkKey ? (
        <PaintingLayer height={height} frame={fixed ? 'fixed' : 'scrolls'}>
        <Image
          testID={`image.background.${scene}`}
          accessible={false}
          source={getDreamerArtwork(scene, mode)}
          contentFit="cover"
          contentPosition={bandPosition(scene, mode, tablet)}
          cachePolicy="memory"
          recyclingKey={artworkKey}
          onError={() => setFailedArtwork(artworkKey)}
          style={paintingFill(scene, mode, tablet)}
        />
        </PaintingLayer>
      ) : null}
      <RailEdgeFade ground={ground} />
      <LinearGradient colors={veil.colors} locations={veil.locations} style={StyleSheet.absoluteFill} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overscan: { position: 'absolute', top: 0, bottom: 0, left: '-1%', width: '102%' },
  band: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden', transformOrigin: 'top center' },
});
