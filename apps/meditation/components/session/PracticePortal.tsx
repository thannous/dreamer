import { Image, type ImageProps } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

import { Text } from '@/components/ui';
import { getSessionArtwork } from '@/constants/catalogArtwork';
import { Duration } from '@/constants/motion';
import { Themes, type ThemeMode } from '@/constants/theme';
import { getSessionPractice, type SessionMethod } from '@/content/sessionPractice';
import { useBreath } from '@/context/BreathContext';
import { useTranslation } from '@/context/LanguageContext';
import type { TranslationKey } from '@/lib/i18n';
import type { MeditationSession } from '@/lib/types';

type Props = {
  session: MeditationSession;
  appearance: ThemeMode;
  size: number;
  testID?: string;
};

/** A small, non-verbal instruction, with a matching text cue outside the drawing. */
function PracticeMark({ method, ink }: { method: SessionMethod; ink: string }) {
  return (
    <Svg width={34} height={24} viewBox="0 0 34 24" fill="none" stroke={ink}
      strokeWidth={1.35} strokeLinecap="round" strokeLinejoin="round">
      {method === 'breath' && <>
        <Circle cx={17} cy={12} r={8.5} opacity={0.45} />
        <Circle cx={17} cy={12} r={5} />
      </>}
      {method === 'body' && <>
        <Circle cx={17} cy={6} r={3.5} />
        <Path d="M5 18q3-4 7-4l2-2m6 0 2 2q4 0 7 4M10 19q7 3 14 0" />
      </>}
      {method === 'reflection' && <>
        <Circle cx={7} cy={12} r={2.25} />
        <Circle cx={17} cy={12} r={2.25} fill={ink} />
        <Circle cx={27} cy={12} r={2.25} />
      </>}
      {method === 'attention' && <>
        <Path d="M5 12h4m16 0h4M17 2v3m0 14v3" opacity={0.6} />
        <Circle cx={17} cy={12} r={2.5} fill={ink} />
      </>}
      {method === 'presence' && <Path d="M3 16h28M8 13a9 9 0 0 1 18 0M12 20h10" />}
    </Svg>
  );
}

/** One continuous doorway from the recommendation to the quiet player. */
export function PracticePortal({ session, appearance, size, testID }: Props) {
  const { progress, isStill } = useBreath();
  const colors = Themes[appearance];
  const { method } = getSessionPractice(session.id);
  const height = Math.round(size * 0.94);
  const arch = { borderTopLeftRadius: size / 2, borderTopRightRadius: size / 2 };
  const mask = { ...arch, borderBottomLeftRadius: 22, borderBottomRightRadius: 22 };
  const motion = useAnimatedStyle(() => ({
    transform: [{ scale: isStill ? 1 : 1 + progress.get() * 0.025 }],
  }));
  const breath = useAnimatedStyle(() => ({
    transform: [{ scale: method === 'breath' && !isStill ? 0.87 + progress.get() * 0.26 : 1 }],
  }));
  return (
    <View testID={testID} pointerEvents="none" accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ alignSelf: 'center', width: size, height, marginTop: 10, marginBottom: 21 }}>
      <View style={[styles.orbit, {
        borderColor: colors.accentText, borderRadius: 29,
        borderTopLeftRadius: size / 2 + 7, borderTopRightRadius: size / 2 + 7,
      }]} />
      <View style={[styles.diamond, { backgroundColor: colors.accentText }]} />
      <View style={[StyleSheet.absoluteFill, mask, { overflow: 'hidden', backgroundColor: colors.glassTint }]}>
        <Animated.View style={[StyleSheet.absoluteFill, motion]}>
          <Image
            source={getSessionArtwork(session.id, appearance) as ImageProps['source']}
            accessible={false}
            transition={isStill ? 0 : Duration.base}
            contentFit="cover"
            testID={testID ? `${testID}.image` : undefined}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
        <LinearGradient colors={['transparent', colors.background]}
          style={styles.foot} />
        <View style={[StyleSheet.absoluteFill, mask, styles.rim, { borderColor: colors.accentText }]} />
      </View>
      <View style={[styles.seal, { backgroundColor: colors.background, borderColor: colors.accentBorder }]}>
        <Animated.View style={breath}>
          <PracticeMark method={method} ink={colors.accentText} />
        </Animated.View>
      </View>
    </View>
  );
}

export function PracticeCue({ session, testID }: Pick<Props, 'session' | 'testID'>) {
  const { t } = useTranslation();
  return <Text testID={testID} variant="body" className="text-center">
    {t(`session.${session.id}.cue` as TranslationKey)}
  </Text>;
}

/** Reserve room for the action before growing the illustration on a tall display. */
export function usePortalSize() {
  const { width, height, fontScale } = useWindowDimensions();
  const compact = height < 700 || fontScale > 1.15;
  return Math.round(Math.max(100, Math.min(316, width * 0.72,
    (height - (compact ? 395 : 470)) / Math.max(1, fontScale))));
}

const styles = StyleSheet.create({
  orbit: { position: 'absolute', top: -7, bottom: -7, left: -7, right: -7, borderWidth: 1, opacity: 0.3 },
  diamond: { position: 'absolute', top: -10, width: 7, height: 7, transform: [{ rotate: '45deg' }], alignSelf: 'center' },
  foot: { position: 'absolute', bottom: 0, left: 0, right: 0, height: '28%', opacity: 0.72 },
  rim: { borderWidth: 1, opacity: 0.54 },
  seal: {
    position: 'absolute', bottom: -19, alignSelf: 'center', width: 48, height: 38, borderRadius: 19,
    borderWidth: 1, alignItems: 'center', justifyContent: 'center',
  },
});
