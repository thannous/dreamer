import { getNoctaliaPalette } from '@/shared/design/noctaliaPalette';

const night = getNoctaliaPalette('dark');
const paper = getNoctaliaPalette('light');

// Each row follows the same opacity curve. The text on Today, Night and
// Progress overlaps the bottom of the painting, so it needs solid ground
// earlier than a lesson whose title starts below the picture.
const locations = {
  landscape: [0.24, 0.36, 0.48, 0.6, 0.72, 0.84, 0.96],
  scene:     [0.31, 0.44, 0.56, 0.68, 0.8, 0.91, 1],
  card:      [0, 0.11, 0.29, 0.49, 0.66, 0.83, 1],
  edge:      [0, 0.16, 0.33, 0.5, 0.68, 0.85, 1],
} as const;

// Keep the transparent end tinted on native, where transparent black can
// produce a dark seam. Pass through moonlight before reaching warm paper.
const lightFade = [
  night.fullMoon.rim + '00', night.fullMoon.rim + '1B',
  night.fullMoon.rim + '4D', paper.fullMoon.light + '80',
  paper.raised + 'B1', paper.background + 'E6', paper.background,
] as const;
const darkFade = [
  night.background + '00', night.background + '0B',
  night.background + '2B', night.background + '60',
  night.background + 'A8', night.background + 'E1', night.background,
] as const;

export function lucidArtworkFade(ground: string, placement: keyof typeof locations) {
  return {
    colors: ground === paper.background ? lightFade : darkFade,
    locations: locations[placement],
  };
}

// A separate top shade protects white controls without mixing night ink
// into the transition at the bottom of light scenes.
export const lucidArtworkShade = {
  colors: [night.background + 'A8', night.background + '66', night.background + '1A', night.background + '00'],
  locations: [0, 0.17, 0.34, 0.45],
} as const;
