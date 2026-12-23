import { Image, type ImageProps } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { Image as RNImage, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/context/ThemeContext';

// Opaque at its border, clear at its centre: tinted with the page's paper it lets a
// painting dissolve like a watercolour. Same asset as the Noctalia journal.
const WASH = require('@/assets/images/journal-wash.webp');
/** The paint stops one point short of its wash: flush edges would draw a hairline of paint. */
export const UNDER_WASH = { position: 'absolute', top: 1, left: 1, right: 1, bottom: 1 } as const;
/**
 * Paintings hold their subject in the upper half, over calm ground. A tall one opens on
 * its sky; a strip or a small one drops the sky, whose moon would sit behind the title.
 */
export const PAINTING_FOCUS = {
  tall: { top: '18%', left: '50%' },
  short: { top: '40%', left: '50%' },
} as const;
const FILL = { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' } as const;

/** All four edges of a painting melt into the paper. */
export function PaintingWash({ paper }: { paper: string }) {
  return (
    <RNImage source={WASH} resizeMode="stretch" tintColor={paper} fadeDuration={0} accessible={false}
      importantForAccessibility="no" pointerEvents="none" style={FILL} />
  );
}

/** The foot of a full-width painting, ending on the exact colour of the page below it. */
export function PaintingFoot({ paper, height }: { paper: string; height: number }) {
  return (
    <LinearGradient pointerEvents="none"
      colors={[`${paper}00`, `${paper}27`, `${paper}94`, `${paper}EE`, paper]}
      locations={[0, 0.25, 0.58, 0.85, 1]}
      style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height }} />
  );
}

/** Only the wordmark and the buttons sit over paint; this keeps them legible. */
export function PaintingShade({ paper, height }: { paper: string; height: number }) {
  return (
    <LinearGradient pointerEvents="none" colors={[`${paper}C4`, `${paper}8A`, `${paper}00`]}
      locations={[0, 0.48, 1]}
      style={{ position: 'absolute', top: 0, left: 0, right: 0, height }} />
  );
}

/** A small painting with melted edges: rows, doors and plates use no frame. */
export function MeltedPainting({ source, style, testID }: {
  source: ImageProps['source'];
  style: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View testID={testID} pointerEvents="none" accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants" style={[{ overflow: 'hidden' }, style]}>
      <Image accessible={false} source={source} contentFit="cover" contentPosition={PAINTING_FOCUS.short}
        testID={testID ? `${testID}.artwork` : undefined} style={UNDER_WASH} />
      <PaintingWash paper={colors.background} />
    </View>
  );
}
