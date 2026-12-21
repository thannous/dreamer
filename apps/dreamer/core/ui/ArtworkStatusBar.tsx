import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';

/** Local to edge-to-edge artwork. Keep the page colour under the small system
 * glyphs even on a black or white image, then let the painting show through. */
export function ArtworkStatusBar({ inset, ground }: { inset: number; ground: string }) {
  if (inset <= 0) return null;
  const height = inset + 24;
  const tint = ground + '99';
  return (
    <LinearGradient pointerEvents="none" accessible={false}
      colors={[tint, tint, ground + '00']} locations={[0, inset / height, 1]}
      style={{ position: 'absolute', top: 0, left: 0, right: 0, height }} />
  );
}
