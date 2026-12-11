import type { ImageSourcePropType } from 'react-native';

import { getNoctaliaPalette } from '@/shared/design/noctaliaPalette';
import type { DreamTheme } from '@/apps/dreamer/core/types';

/** Base proportions for the window, orbit and emblem on every screen. */
export const SEAL_MEASURES = { medallion: 148, orbit: 240, emblem: 92 } as const;

/** Each theme's emblem, an ink mask the seal tints. */
export const SEAL_EMBLEMS: Record<DreamTheme, ImageSourcePropType> = {
  mystical: require('@/assets/images/dream-seal-emblem-mystical.webp'),
  calm: require('@/assets/images/dream-seal-emblem-calm.webp'),
  surreal: require('@/assets/images/dream-seal-emblem-surreal.webp'),
  noir: require('@/assets/images/dream-seal-emblem-noir.webp'),
  luminous: require('@/assets/images/dream-seal-emblem-luminous.webp'),
  nostalgic: require('@/assets/images/dream-seal-emblem-nostalgic.webp'),
};
/** The emblem is pressed in the warm light of the journal's lamp, in both themes. */
export const SEAL_GOLD = getNoctaliaPalette('dark').accent;
