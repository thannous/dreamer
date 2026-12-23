import type { ImageProps } from 'expo-image';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import Animated from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { TitleOverline } from '@/constants/typography';
import { useTheme } from '@/context/ThemeContext';
import { usePressMotion } from '@/hooks/usePressMotion';
import { useScreenReader } from '@/hooks/useScreenReader';

import { PaintedRow } from './PaintedRow';
import { PAINTING_FOCUS, PaintingFoot, PaintingWash } from './PaintingEdge';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type Door = {
  key: string;
  title: string;
  detail?: string;
  artwork: ImageProps['source'];
  testID: string;
  onPress: () => void;
};

function PaintedDoor({ door }: { door: Door }) {
  const { colors, mode } = useTheme();
  const { style, handlePressIn, handlePressOut } = usePressMotion({ surface: 'card' });
  const light = mode === 'light';
  return (
    <AnimatedPressable testID={door.testID} accessibilityRole="button"
      accessibilityLabel={[door.title, door.detail].filter(Boolean).join('. ')}
      onPress={door.onPress} onPressIn={handlePressIn} onPressOut={handlePressOut}
      style={[style, { width: 148 }]}>
      <View pointerEvents="none" style={{ height: 124, overflow: 'hidden', borderRadius: light ? 0 : 20 }}>
        <Image accessible={false} source={door.artwork} contentFit="cover" contentPosition={PAINTING_FOCUS.short} style={StyleSheet.absoluteFill} />
        {light ? <PaintingWash paper={colors.background} /> : <PaintingFoot paper={colors.background} height={56} />}
      </View>
      <Text variant="h2" className="mt-1 text-center" style={{ fontSize: 19, lineHeight: 23 }}>{door.title}</Text>
      {door.detail ? <Text variant="caption" tone="muted" className="mt-0.5 text-center">{door.detail}</Text> : null}
    </AnimatedPressable>
  );
}

/**
 * Painted doors to the rest of the app, side by side. With enlarged text or a screen
 * reader they stack as rows: nothing hides off screen, nothing scrolls sideways.
 */
export function Doors({ title, doors }: { title: string; doors: readonly Door[] }) {
  const { fontScale } = useWindowDimensions();
  const screenReader = useScreenReader();
  return (
    <View className="gap-3">
      <SectionMark label={title} />
      {fontScale >= 1.3 || screenReader ? (
        <View>
          {doors.map(({ key, detail, ...door }) => (
            <PaintedRow key={key} {...door} meta={detail}
              accessibilityLabel={[door.title, detail].filter(Boolean).join('. ')} />
          ))}
        </View>
      ) : (
        <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false}
          className="-mx-gutter" contentContainerClassName="gap-3 px-gutter">
          {doors.map((door) => <PaintedDoor key={door.key} door={door} />)}
        </ScrollView>
      )}
    </View>
  );
}

/** A section's name in spaced capitals, centred as the journal sets it. */
export function SectionMark({ label }: { label: string }) {
  return (
    <Text variant="overline" accessibilityRole="header" className="text-center" style={TitleOverline}>{label}</Text>
  );
}
