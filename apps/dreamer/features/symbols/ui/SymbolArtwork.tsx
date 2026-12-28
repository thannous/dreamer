import { Image, type ImageProps } from 'expo-image';
import React, { useMemo, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';

import { getSymbolIllustration } from '@/apps/dreamer/features/symbols/illustrations';
import { useSymbolAtlasEntry } from '@/apps/dreamer/features/symbols/useSymbolAtlas';
import { atlasContentPosition, atlasPictureSources } from '@/apps/dreamer/features/symbols/atlas';
import type { PortraitPaintingProps } from './LivingPainting';

export function PortraitPainting({ children }: PortraitPaintingProps) {
  return children;
}

// On native, expo-image manages loading. Only the web layout observes the viewport.
export function useArtworkVisibility<T>(): { anchor?: React.Ref<T>; visible: boolean } {
  return { visible: true };
}

export function SymbolBackdrop({ source }: { symbolId: string; source: ImageProps['source'] }) {
  return <Image source={source} contentFit="cover" blurRadius={40}
    style={[StyleSheet.absoluteFill, { opacity: 0.75, transform: [{ scale: 1.2 }] }]} />;
}

/**
 * A symbol's painting filling a thumbnail or a poster. A symbol from the atlas shows its
 * portrait, the painting its sheet opens on, so the two read as one picture; the others
 * keep their illustration, as does a portrait that cannot load (offline, never fetched).
 */
export function SymbolArtwork({ symbolId, size, position }: {
  symbolId: string;
  size: 'thumb' | 'poster';
  /** CSS object-position of the portrait, in place of its own. */
  position?: string;
}) {
  const living = useSymbolAtlasEntry(symbolId);
  // Keyed by symbol, since a recycled list row shows another one next.
  const [failedId, setFailedId] = useState<string>();
  const portrait = useMemo(() => {
    if (!living || failedId === symbolId) return undefined;
    const { atlas, entry } = living;
    const sources = atlasPictureSources(atlas, symbolId, entry.portrait);
    return {
      // A row takes the smallest, without its size: Android decodes a source that declares one
      // whole, and any other near the size it is drawn at.
      source: size === 'thumb' ? { uri: sources[0].uri } : sources,
      position: atlasContentPosition(position ?? entry.portrait.position),
    };
  }, [failedId, living, position, size, symbolId]);
  const illustration = portrait ? undefined : getSymbolIllustration(symbolId, size);
  // A row scrolled back to shows its painting at once. iOS decodes these files whole and
  // never bounds that memory, so there they stay on disk only.
  const cachePolicy = size === 'thumb' && Platform.OS === 'android' ? 'memory-disk' : 'disk';

  // Never the target of a press: a portrait that fails gives way under the finger, and on
  // the web a press whose target leaves the page never clicks the link around it.
  if (portrait) {
    return (
      <Image
        source={portrait.source}
        cachePolicy={cachePolicy}
        contentFit="cover"
        contentPosition={portrait.position}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
        onError={() => setFailedId(symbolId)}
      />
    );
  }
  return illustration
    ? <Image source={illustration} cachePolicy={cachePolicy} contentFit="cover" style={StyleSheet.absoluteFill} pointerEvents="none" />
    : null;
}
