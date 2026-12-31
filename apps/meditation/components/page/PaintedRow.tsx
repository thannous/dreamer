import type { ImageProps } from 'expo-image';
import React from 'react';
import { Pressable, View, useWindowDimensions, type PressableProps } from 'react-native';
import Animated from 'react-native-reanimated';

import { IconSymbol, Text } from '@/components/ui';
import { useTheme } from '@/context/ThemeContext';
import { usePressMotion } from '@/hooks/usePressMotion';

import { MeltedPainting } from './PaintingEdge';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type Props = Omit<PressableProps, 'children' | 'style'> & {
  title: string;
  titleTestID?: string;
  meta?: string;
  metaTestID?: string;
  artwork?: ImageProps['source'];
  artworkTestID?: string;
  /** Stands in for a painting: a breathing icon, a rhythm. */
  leading?: React.ReactNode;
  /** Replaces the chevron, for a row that opens in place. */
  trailing?: React.ReactNode;
  className?: string;
  /** Lines under the meta: access, a saved mark, an open detail. */
  children?: React.ReactNode;
};

/** One entry of a list: a melted painting, its name, a quiet line, a way in. */
export function PaintedRow({
  title, titleTestID, meta, metaTestID, artwork, artworkTestID, leading, trailing, className = '',
  children, onPressIn, onPressOut, onPress, ...rest
}: Props) {
  const { width, fontScale } = useWindowDimensions();
  const { colors } = useTheme();
  const { style, handlePressIn, handlePressOut } = usePressMotion({ surface: 'card', onPressIn, onPressOut });
  // Side by side, enlarged words would break on every syllable beside the picture.
  const stacked = width / fontScale < 280;
  return (
    <AnimatedPressable accessibilityRole="button" onPress={onPress} onPressIn={handlePressIn}
      onPressOut={handlePressOut} style={style} {...rest}
      className={`border-b border-hairline py-3 ${stacked ? 'gap-2' : 'min-h-[88px] flex-row items-center gap-4'} ${className}`}>
      {artwork ? (
        <MeltedPainting source={artwork} testID={artworkTestID}
          style={stacked ? { width: 124, height: 96 } : { width: 80, height: 72 }} />
      ) : leading}
      <View className={stacked ? 'flex-row items-center gap-2' : 'min-w-0 flex-1 flex-row items-center gap-2'}>
        <View className="min-w-0 flex-1 gap-0.5">
          <Text variant="h2" testID={titleTestID} style={{ fontSize: 20, lineHeight: 25 }}>{title}</Text>
          {meta ? <Text variant="bodySm" testID={metaTestID}>{meta}</Text> : null}
          {children}
        </View>
        {trailing ?? (onPress ? <IconSymbol name="chevron.right" size={20} color={colors.accentText} /> : null)}
      </View>
    </AnimatedPressable>
  );
}
