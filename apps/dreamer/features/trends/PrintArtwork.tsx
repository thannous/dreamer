import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { memo, useState } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { EASE } from '@/shared/ui/motion/motion';
import type { Figure, Ink, Landscape, PrintDesign } from './monthlyPrint';

// Full layers are only requested by the selected month. Keep Metro's imports static.
type Layer = { full: number; tile: number };
const landscapes: Record<Landscape, Layer> = {
  heights: {
    full: require('@/assets/images/dreamer/sky/engraving-heights.webp'),
    tile: require('@/assets/images/dreamer/sky/tiles/engraving-heights.webp'),
  },
  garden: {
    full: require('@/assets/images/dreamer/sky/engraving-garden.webp'),
    tile: require('@/assets/images/dreamer/sky/tiles/engraving-garden.webp'),
  },
  forest: {
    full: require('@/assets/images/dreamer/sky/engraving-forest.webp'),
    tile: require('@/assets/images/dreamer/sky/tiles/engraving-forest.webp'),
  },
  city: {
    full: require('@/assets/images/dreamer/sky/engraving-city.webp'),
    tile: require('@/assets/images/dreamer/sky/tiles/engraving-city.webp'),
  },
  ridge: {
    full: require('@/assets/images/dreamer/sky/engraving-ridge.webp'),
    tile: require('@/assets/images/dreamer/sky/tiles/engraving-ridge.webp'),
  },
  snow: {
    full: require('@/assets/images/dreamer/sky/engraving-snow.webp'),
    tile: require('@/assets/images/dreamer/sky/tiles/engraving-snow.webp'),
  },
  ocean: {
    full: require('@/assets/images/dreamer/sky/engraving-ocean.webp'),
    tile: require('@/assets/images/dreamer/sky/tiles/engraving-ocean.webp'),
  },
};
const figures: Record<Figure, Layer> = {
  house: {
    full: require('@/assets/images/dreamer/sky/engraving-house.webp'),
    tile: require('@/assets/images/dreamer/sky/tiles/engraving-house.webp'),
  },
  door: {
    full: require('@/assets/images/dreamer/sky/engraving-door.webp'),
    tile: require('@/assets/images/dreamer/sky/tiles/engraving-door.webp'),
  },
  stairs: {
    full: require('@/assets/images/dreamer/sky/engraving-stairs.webp'),
    tile: require('@/assets/images/dreamer/sky/tiles/engraving-stairs.webp'),
  },
  train: {
    full: require('@/assets/images/dreamer/sky/engraving-train.webp'),
    tile: require('@/assets/images/dreamer/sky/tiles/engraving-train.webp'),
  },
  stag: {
    full: require('@/assets/images/dreamer/sky/engraving-stag.webp'),
    tile: require('@/assets/images/dreamer/sky/tiles/engraving-stag.webp'),
  },
  wings: {
    full: require('@/assets/images/dreamer/sky/engraving-wings.webp'),
    tile: require('@/assets/images/dreamer/sky/tiles/engraving-wings.webp'),
  },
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
function layer(source: Layer, style: Pick<ViewStyle, 'opacity' | 'transform'>, thumbnail: boolean | undefined, duration: number) {
  if (thumbnail) return <Image source={source.tile} accessible={false} style={[StyleSheet.absoluteFill, style]} />;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style, {
      transitionProperty: ['transform', 'opacity'], transitionDuration: duration, transitionTimingFunction: EASE.out,
    }]}>
      <Image source={source.full} accessible={false} style={StyleSheet.absoluteFill} />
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
