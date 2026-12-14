import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { memo, useState } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { EASE } from '@/shared/ui/motion/motion';
import type { Figure, Ink, Landscape, PrintDesign } from './monthlyPrint';

const landscapes: Record<Landscape, number> = {
  heights: require('@/assets/images/dreamer/sky/engraving-heights.webp'),
  garden: require('@/assets/images/dreamer/sky/engraving-garden.webp'),
  forest: require('@/assets/images/dreamer/sky/engraving-forest.webp'),
  city: require('@/assets/images/dreamer/sky/engraving-city.webp'),
  ridge: require('@/assets/images/dreamer/sky/engraving-ridge.webp'),
  snow: require('@/assets/images/dreamer/sky/engraving-snow.webp'),
  ocean: require('@/assets/images/dreamer/sky/engraving-ocean.webp'),
};
const figures: Record<Figure, number> = {
  house: require('@/assets/images/dreamer/sky/engraving-house.webp'),
  door: require('@/assets/images/dreamer/sky/engraving-door.webp'),
  stairs: require('@/assets/images/dreamer/sky/engraving-stairs.webp'),
  train: require('@/assets/images/dreamer/sky/engraving-train.webp'),
  stag: require('@/assets/images/dreamer/sky/engraving-stag.webp'),
  wings: require('@/assets/images/dreamer/sky/engraving-wings.webp'),
};
const light: Record<Ink, string> = {
  frost: '#90c7ee', amber: '#ffcb65', rose: '#ff8b89', jade: '#61c5a1', indigo: '#6c56cf', copper: '#eb6932',
};

type Props = {
  design: PrintDesign;
  edition?: string;
  thumbnail?: boolean;
  progress?: number;
  animate?: boolean;
};

// Thumbnails need neither a wrapper nor an animation driver. A year's gallery
// can have 24 layers, while only the two layers in the large print can move.
function layer(source: number, style: Pick<ViewStyle, 'opacity' | 'transform'>, thumbnail: boolean | undefined, duration: number) {
  if (thumbnail) return <Image source={source} accessible={false} style={[StyleSheet.absoluteFill, style]} />;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style, {
      transitionProperty: ['transform', 'opacity'], transitionDuration: duration, transitionTimingFunction: EASE.out,
    }]}>
      <Image source={source} accessible={false} style={StyleSheet.absoluteFill} />
    </Animated.View>
  );
}

/** All woodcuts are local. Only the two assembled layers move, never a bitmap per frame. */
export const PrintArtwork = memo(function PrintArtwork({ design, edition, thumbnail, progress = 1, animate }: Props) {
  const { setting, figure, variation, ink, horizon } = design;
  const [unavailable, setUnavailable] = useState<string>();
  const remote = edition && edition !== 'mock' && unavailable !== edition ? edition : undefined;
  const mirror = (variation % 2 === 0) !== (edition === 'mock');
  const duration = animate ? 760 : 0;
  const stage = Math.min(1, progress * 2);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} testID={thumbnail ? undefined : 'trends.print.art'}>
      <View style={[styles.mask, thumbnail ? StyleSheet.absoluteFill : styles.plate]}>
        {layer(landscapes[setting], {
          transform: [{ scale: 1.01 + (variation % 4) * 0.016 + (1 - progress) * 0.09 }, { scaleX: mirror ? -1 : 1 }],
          opacity: 0.64 + 0.36 * stage,
        }, thumbnail, duration)}
        {figure ? layer(figures[figure], {
          opacity: stage, transform: [{ translateY: 10 * (1 - stage) }, { scaleX: variation < 4 ? -1 : 1 }],
        }, thumbnail, duration) : null}
        <LinearGradient style={StyleSheet.absoluteFill} colors={[light[ink] + '58', light[ink] + '08', light[horizon] + '42']} />
        {remote ? (
          <Image source={{ uri: remote }} recyclingKey={remote} style={StyleSheet.absoluteFill} cachePolicy="memory"
            transition={animate ? 380 : 0} accessible={false} onError={() => setUnavailable(remote)} />
        ) : null}
      </View>
      {!thumbnail ? (
        <Image source={require('@/assets/images/dreamer/sky/engraving-frame.webp')}
          style={StyleSheet.absoluteFill} accessible={false} />
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  mask: { borderRadius: '50%', overflow: 'hidden' },
  plate: { position: 'absolute', width: '85%', height: '85%', left: '7.5%', top: '7.5%' },
});
