import { getNoctaliaPalette } from '@/shared/design/noctaliaPalette';

const night = getNoctaliaPalette('dark');

const locations = {
  landscape: [0.24, 0.36, 0.48, 0.6, 0.72, 0.84, 0.96],
  scene:     [0.31, 0.44, 0.56, 0.68, 0.8, 0.91, 1],
  edge:      [0, 0.16, 0.33, 0.5, 0.68, 0.85, 1],
} as const;

const darkFade = [
  night.background + '00', night.background + '0B',
  night.background + '2B', night.background + '60',
  night.background + 'A8', night.background + 'E1', night.background,
] as const;

export function lucidArtworkFade(placement: keyof typeof locations) {
  return {
    colors: darkFade,
    locations: locations[placement],
  };
}

// Card copy sits directly on the painting in both themes.
export const lucidCardShade = {
  colors: [night.background + '00', night.background + '23', night.background + '80', night.background + 'C9', night.background + 'F5'],
  locations: [0, 0.2, 0.42, 0.62, 1],
} as const;

export const lucidArtworkShade = {
  colors: [night.background + 'A8', night.background + '66', night.background + '1A', night.background + '00'],
  locations: [0, 0.17, 0.34, 0.45],
} as const;
