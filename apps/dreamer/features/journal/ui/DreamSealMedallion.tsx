import React, { type ReactNode } from 'react';
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { type SharedValue } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import type { DreamTheme } from '@/apps/dreamer/core/types';
import { SEAL_EMBLEMS, SEAL_GOLD, SEAL_MEASURES } from '@/apps/dreamer/features/journal/story/sealEmblems';
import { DreamStar } from '@/apps/dreamer/core/ui/DreamStar';
import { getNoctaliaPalette } from '@/shared/design/noctaliaPalette';
import { DreamSealSurface } from './DreamSealSurface';

const WINDOW_GROUND = getNoctaliaPalette('dark').background;
const RESTED_WASH = { opacity: 0.32 };

// Keep the heart of a themed seal free for its engraving. The ink lands here, too.
export function sealStar(size: number, engraved: boolean) {
  return engraved ? { diameter: size * 0.32, offset: size * 0.258 } : { diameter: size, offset: 0 };
}

/** Gold engraving on the finished seal, or flat ink while it is struck into the paper. */
export function DreamSealEmblem({ theme, size = SEAL_MEASURES.emblem, ink, onReady }: {
  theme: DreamTheme;
  size?: number;
  ink?: string;
  onReady?: () => void;
}) {
  const source = SEAL_EMBLEMS[theme];
  const scale = size / SEAL_MEASURES.emblem;
  return (
    <View pointerEvents="none" style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {ink === undefined && size >= 40 ? (
        <>
          <Image source={source} tintColor="#110c14" resizeMode="contain" style={{
            position: 'absolute', left: 2.8 * scale, top: 4 * scale, width: size, height: size, opacity: 0.78,
          }} />
          <Image source={source} tintColor="#917151" resizeMode="contain" style={{
            position: 'absolute', left: 0.9 * scale, top: 1.65 * scale, width: size, height: size,
          }} />
        </>
      ) : null}
      <Image source={source} tintColor={ink ?? SEAL_GOLD} resizeMode="contain" style={{ width: size, height: size }}
        onLoad={onReady} onError={onReady} />
    </View>
  );
}

export function DreamSealRim({ size = SEAL_MEASURES.medallion, ink }: { size?: number; ink: string }) {
  return (
    <Svg width={size} height={size} pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Circle cx={size / 2} cy={size / 2} r={size / 2 - 0.75} fill="none"
        stroke={ink} strokeOpacity={0.7} strokeWidth={1.5} />
    </Svg>
  );
}

/** The same window on the journal's page, the saved moment, cards and the period seal. */
export function DreamSealMedallion({
  theme, lightPhase, size = SEAL_MEASURES.medallion, rimInk, showEmblem = true, unthemedSign = false,
  emblemStyle, emblemTestID, onEmblemReady, washStyle, style, testID, children, dreamLight = false,
}: {
  theme?: DreamTheme | null;
  lightPhase?: SharedValue<number>;
  size?: number;
  rimInk?: string;
  showEmblem?: boolean;
  unthemedSign?: boolean;
  dreamLight?: boolean;
  emblemStyle?: StyleProp<ViewStyle>;
  emblemTestID?: string;
  onEmblemReady?: () => void;
  washStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  children?: ReactNode;
}) {
  const emblemSize = Math.round(SEAL_MEASURES.emblem * size / SEAL_MEASURES.medallion);
  const emblemInset = (size - emblemSize) / 2;
  const sealTheme = theme && Object.hasOwn(SEAL_EMBLEMS, theme) ? theme : undefined;
  const { diameter, offset } = sealStar(size, Boolean(sealTheme));
  const inset = (size - diameter) / 2;
  return (
    <Animated.View testID={testID} className="overflow-hidden rounded-full" style={[{ width: size, height: size, backgroundColor: WINDOW_GROUND }, style]}>
      <DreamSealSurface theme={sealTheme} lightPhase={lightPhase} size={size} />
      {sealTheme ? (
        <>
          <Animated.View pointerEvents="none" className="absolute inset-0 bg-black" style={washStyle ?? RESTED_WASH} />
          {showEmblem ? (
            <Animated.View testID={emblemTestID} style={[{ position: 'absolute', left: emblemInset, top: emblemInset }, emblemStyle]}>
              <DreamSealEmblem theme={sealTheme} size={emblemSize} onReady={onEmblemReady} />
            </Animated.View>
          ) : null}
        </>
      ) : null}
      {dreamLight || (!sealTheme && unthemedSign) ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: inset + offset, top: inset - offset }}>
          <DreamStar size={diameter} />
        </View>
      ) : null}
      {children}
      {rimInk ? <DreamSealRim size={size} ink={rimInk} /> : null}
    </Animated.View>
  );
}
