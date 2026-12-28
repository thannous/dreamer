import { LinearGradient } from 'expo-linear-gradient';
import React, { memo } from 'react';
import { Image, View } from 'react-native';

const WASH = require('@/assets/images/journal-wash.webp');
const fill = { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' } as const;

// The moon can sit behind the wordmark or the title, depending on the crop.
// Keep the wash local to the text and clear it before the centre of an open sky.
export function JournalHeaderShade({ paper, height }: { paper: string; height: number }) {
  return (
    <LinearGradient pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
      colors={[paper + '54', paper + '6E', paper + '00']} locations={[0, 0.53, 1]}
      style={{ position: 'absolute', top: 0, left: 0, right: 0, height }} />
  );
}

/**
 * One alpha-only edge shared by all watercolours. It never uses the reader's image
 * as a mask. The source, its cache key and the full-screen view stay untouched.
 */
export const JournalPaintingEdge = memo(function JournalPaintingEdge({ paper, wash, top = 0, bottom = 0, shallow = false }: {
  paper: string; wash: boolean; top?: number; bottom?: number;
  /** The frame may be a shallow one, on a tablet lying on its side: the fades leave its middle clear. */
  shallow?: boolean;
}) {
  if (wash) {
    return <Image source={WASH} resizeMode="stretch" tintColor={paper} fadeDuration={0} accessible={false}
      importantForAccessibility="no" pointerEvents="none" style={fill} />;
  }

  // End both fades on the exact colour of the adjoining reading surface.
  const clear = paper + '00';
  return (
    <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={fill}>
      {top > 0 ? (
        <LinearGradient colors={[paper, paper + 'EE', paper + '75', clear]}
          locations={[0, 0.30, 0.66, 1]}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, ...(shallow ? { height: '38%', maxHeight: top } : { height: top }) }} />
      ) : null}
      <LinearGradient colors={[clear, paper + '27', paper + '94', paper + 'EE', paper]}
        locations={[0, 0.25, 0.58, 0.85, 1]}
        style={{ position: 'absolute', bottom: 0, left: 0, right: 0, ...(shallow ? { height: '30%', maxHeight: bottom } : { height: bottom }) }} />
    </View>
  );
});
