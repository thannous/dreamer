import React from 'react';
import { DreamerBackground } from '@/components/ui/DreamerBackground';
import type { DreamerScene } from '@/shared/design/dreamerArtwork';

/**
 * Compatibility entry point for a painted header in either theme.
 * Decorative: hidden from assistive technology and never intercepts touches.
 */
export function NightSkyBand({ height, background, scene = 'reverie', pinned, fadeEnd, fadeOnScroll, fixed, immersive, titleTop }: {
  height: number;
  background: string;
  scene?: DreamerScene;
  pinned?: boolean;
  fadeEnd?: number;
  fadeOnScroll?: boolean;
  fixed?: boolean;
  immersive?: boolean;
  titleTop?: number;
}) {
  return <DreamerBackground height={height} background={background} scene={scene} pinned={pinned} fadeEnd={fadeEnd} fadeOnScroll={fadeOnScroll} fixed={fixed} immersive={immersive} titleTop={titleTop} />;
}
