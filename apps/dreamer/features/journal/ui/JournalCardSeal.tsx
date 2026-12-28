import { journalAppearance } from './journalAppearance';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, Path, RadialGradient, Stop } from 'react-native-svg';

import { SEAL_GOLD } from '@/apps/dreamer/features/journal/story/sealEmblems';
import { sparklePath } from '@/apps/dreamer/features/journal/story/sparkle';
import { getNoctaliaPalette } from '@/shared/design/noctaliaPalette';
import { useTheme } from '@/shared/design/ThemeContext';
import type { DreamTheme } from '@/apps/dreamer/core/types';
import type { ThemeMode } from '@/shared/design/types';
import { DreamSealMedallion } from './DreamSealMedallion';

/**
 * The sky around the seal: the night by dark, the journal's paper by day, as the dream page
 * lays its seal on its paper. Either falls to the reading veil's own ground, so no seam shows
 * where the dream's text begins. The seal's window stays a night in both.
 */
function skyOf(mode: ThemeMode) {
  const palette = getNoctaliaPalette(mode);
  const dark = mode === 'dark';
  const glow = dark ? palette.journalLeaves.inner : palette.journalLeaves.light;
  return {
    glow,
    ink: dark ? SEAL_GOLD : palette.accent,
    star: dark ? palette.title : palette.accent,
    starOpacity: dark ? 0.8 : 0.4,
    glowOpacity: dark ? 0.2 : 0.12,
  };
}
const SKIES = { dark: skyOf('dark'), light: skyOf('light') } as const;
const FILL = { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 } as const;
// The seal in the dream page's proportions, scaled to its card.
const MEDALLION = 120;
const RIM = { inner: 76, outer: 90 } as const;
/** The sky drawn around the seal, centred on it. */
const SKY = { width: 300, height: 260 } as const;
// Fixed points, so the sky is the same on every card and in screenshots.
const STARS = [
  { x: 34, y: 52, r: 1.3 }, { x: 262, y: 38, r: 1.1 }, { x: 280, y: 168, r: 1.5 },
  { x: 22, y: 186, r: 1 }, { x: 236, y: 230, r: 0.9 }, { x: 72, y: 236, r: 1.2 },
] as const;
/** The band of the heart and share icons at the top of the card: the seal stands below it. */
const ACTIONS_BAND = 56;
/** The seal's drawn height, from its outer orbit to the star beneath. */
const SEAL_REACH = 2 * (RIM.outer + 8);
/** A narrow card, such as a desktop grid's, draws the seal smaller rather than under the text. */
const MIN_SCALE = 0.42;
/**
 * The veil's fade above the dream's text on a seal's card. The sky already falls to the veil's
 * ground, so a short fade softens its edge and leaves the room to the seal.
 */
const SEAL_FADE_HEIGHT = 32;
const FROM_LEFT = { start: { x: 0, y: 0 }, end: { x: 1, y: 0 } } as const;
const FROM_RIGHT = { start: { x: 1, y: 0 }, end: { x: 0, y: 0 } } as const;

/**
 * Where a dream has no painting, its card keeps the painting's frame and shows the dream's
 * seal in it, so every card of the Journal has one size. The card's labels name the theme.
 */
export function JournalCardSeal({ theme, testID, coverHeight, fadeSides = false }: {
  /** A detail page already knows the space between its heading and its reading. */
  coverHeight?: number;
  /** A tablet's card stops short of the screen's sides, where the sky would end in a straight cut. */
  fadeSides?: boolean;
  theme?: DreamTheme;
  testID?: string;
}) {
  const [height, setHeight] = useState(0);
  const { mode, ambience } = useTheme();
  const sky = SKIES[mode];
  const { paper } = journalAppearance(mode, ambience);
  const center = { x: SKY.width / 2, y: SKY.height / 2 };
  // The room between the icons and the veil's fade: the seal stands in its middle, and never
  // reaches into the icons' band, where a short card would rather let the fade touch it.
  const room = Math.max(0, height - ACTIONS_BAND - SEAL_FADE_HEIGHT);
  const scale = coverHeight != null
    ? Math.min(1.25, coverHeight / SKY.height)
    : Math.min(1, Math.max(MIN_SCALE, room / SEAL_REACH));
  const middle = ACTIONS_BAND + Math.max(room / 2, (MEDALLION * scale) / 2 + 4);
  return (
    <View style={FILL} onLayout={coverHeight != null ? undefined : ({ nativeEvent }) => setHeight(nativeEvent.layout.height)} pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <LinearGradient colors={[paper, sky.glow, paper]} style={FILL} />
      {fadeSides ? (
        <>
          <LinearGradient colors={[paper, `${paper}00`]} {...FROM_LEFT} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: '30%' }} />
          <LinearGradient colors={[paper, `${paper}00`]} {...FROM_RIGHT} style={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: '30%' }} />
        </>
      ) : null}
      <View className="absolute inset-0 items-center" style={coverHeight != null
        ? { justifyContent: 'center' } : { top: Math.round(middle - SKY.height / 2) }}>
        <View style={{ width: SKY.width, height: SKY.height, transform: [{ scale }] }} className="items-center justify-center">
          <Svg width={SKY.width} height={SKY.height} style={FILL}>
            <Defs>
              <RadialGradient id="journalCardSealGlow" cx="50%" cy="50%" rx="50%" ry="50%">
                <Stop offset="0%" stopColor={sky.ink} stopOpacity={sky.glowOpacity} />
                <Stop offset="55%" stopColor={sky.ink} stopOpacity={sky.glowOpacity * 0.3} />
                <Stop offset="100%" stopColor={sky.ink} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Ellipse cx={center.x} cy={center.y} rx={SKY.width / 2} ry={SKY.height / 2} fill="url(#journalCardSealGlow)" />
            {STARS.map((star) => <Circle key={`${star.x}:${star.y}`} cx={star.x} cy={star.y} r={star.r} fill={sky.star} fillOpacity={sky.starOpacity} />)}
            <Circle cx={center.x} cy={center.y} r={RIM.inner} fill="none" stroke={sky.ink} strokeOpacity={0.34} strokeWidth={0.75} />
            <Circle cx={center.x} cy={center.y} r={RIM.outer} fill="none" stroke={sky.ink} strokeOpacity={0.26} strokeWidth={0.75} strokeDasharray="1.5 5" />
            <Circle cx={center.x} cy={center.y + RIM.outer} r={6} fill={paper} stroke={sky.ink} strokeOpacity={0.4} strokeWidth={0.75} />
            <Path d={sparklePath(center.x, center.y + RIM.outer, 8)} fill={sky.ink} />
          </Svg>
          <DreamSealMedallion testID={testID} theme={theme} size={MEDALLION} rimInk={SEAL_GOLD} unthemedSign />
        </View>
      </View>
    </View>
  );
}
