import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation, Easing, type SharedValue, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';

import { FullMoonSeal } from '@/apps/dreamer/core/ui/FullMoonSeal';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { useOnScreen } from '@/shared/ui/headerStretch';

const GOLD = '#f2d69f';
const PAPER = '#f8ead2';

// Orthographic projection on the near hemisphere. Each mark narrows towards the limb.
function Crater({ turn, latitude, longitude, size }: {
  turn: SharedValue<number>; latitude: number; longitude: number; size: number;
}) {
  const ring = useAnimatedStyle(() => {
    const angle = longitude + turn.get();
    const radius = 44 * Math.cos(latitude);
    return { transform: [{ translateX: radius * Math.sin(angle) }, { translateY: -44 * Math.sin(latitude) },
      { scaleX: Math.cos(angle) }, { scaleY: Math.cos(latitude) }] };
  });
  return <Animated.View style={[styles.crater, { width: size, height: size, borderRadius: size / 2 }, ring]} />;
}

export function MoonEnvelope({ opened, onOpen, inView }: { opened: boolean; onOpen: () => void; inView: boolean }) {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const focused = useOnScreen();
  const turn = useSharedValue(-0.15);
  const unfold = useSharedValue(opened ? 1 : 0);
  useEffect(() => {
    if (reduced || !focused || !inView) return;
    turn.set(withRepeat(withTiming(turn.get() > 0 ? -0.15 : 0.15, {
      duration: 7200, easing: Easing.inOut(Easing.sin),
    }), -1, true));
    return () => cancelAnimation(turn);
  }, [reduced, focused, inView, turn]);
  useEffect(() => {
    if (opened) unfold.set(reduced ? 1 : withTiming(1, { duration: 840, easing: Easing.inOut(Easing.cubic) }));
  }, [opened, reduced, unfold]);
  const flap = useAnimatedStyle(() => ({
    zIndex: unfold.get() < 0.3 ? 2 : 0,
    transform: [{ perspective: 540 }, { rotateX: `${Math.min(1, unfold.get() * 1.8) * 174}deg` }],
  }));
  const seal = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - unfold.get() * 4) }));
  const paper = useAnimatedStyle(() => ({
    transform: [{ translateY: -42 * Math.max(0, unfold.get() * 2 - 1) }],
  }));
  const moon = useAnimatedStyle(() => ({ transform: [{ translateY: turn.get() * 14 - 9 * unfold.get() }] }));
  return (
    <Pressable onPress={onOpen} disabled={opened} accessibilityRole={opened ? 'image' : 'button'}
      accessibilityLabel={t(opened ? 'moon_letter.opened' : 'moon_letter.open')} testID={opened ? 'moon.letter.opened' : 'moon.letter.seal'}
      style={styles.sky}>
      <Image source={require('@/assets/images/dreamer/observatory-v1.webp')} contentFit="cover"
        style={StyleSheet.absoluteFill} accessible={false} />
      <LinearGradient style={StyleSheet.absoluteFill} colors={['#10163850', '#15193836', '#090d21ed']} />
      <View pointerEvents="none" style={styles.orbits}>
        <Svg width={330} height={180} viewBox="0 0 330 180">
          <Ellipse cx="165" cy="79" rx="136" ry="38" stroke={GOLD} opacity={0.55} strokeWidth={0.7}
            transform="rotate(-13 165 79)" fill="none" />
          <Circle cx="165" cy="79" r="63" stroke={GOLD} opacity={0.48} strokeWidth={0.7} strokeDasharray="1 5" fill="none" />
          <Circle cx="282" cy="34" r="3" fill={GOLD} />
          <Path d="M56 120l2 7 6 2-6 2-2 7-2-7-6-2 6-2Z M248 72l1 4 4 1-4 1-1 4-1-4-4-1 4-1Z" fill={PAPER} />
        </Svg>
      </View>
      <Animated.View pointerEvents="none" style={[styles.moon, moon]}>
        <FullMoonSeal size={100} />
        <Crater turn={turn} latitude={0.23} longitude={-0.8} size={11} />
        <Crater turn={turn} latitude={0.55} longitude={0.22} size={5} />
        <Crater turn={turn} latitude={-0.32} longitude={0.58} size={9} />
        <Crater turn={turn} latitude={-0.45} longitude={0.34} size={4} />
        <Crater turn={turn} latitude={-0.65} longitude={-0.41} size={7} />
      </Animated.View>
      <View style={styles.envelope} pointerEvents="none">
        <Animated.View style={[styles.flap, flap]}>
          <Svg width="100%" height={56} viewBox="0 0 166 56">
            <Path d="M0 0H166L88 52Q83 56 78 52Z" fill="#cfa76f" stroke={PAPER} strokeWidth={1} />
            <Path d="M3 0H163L87 47Q83 50 79 47Z" fill={PAPER} />
          </Svg>
          <Animated.View style={[styles.wax, seal]}><FullMoonSeal size={22} /></Animated.View>
        </Animated.View>
        <Animated.View style={[styles.paper, paper]}>
          <Svg width={140} height={48} viewBox="0 0 140 48">
            <Path d="M16 12H56M84 12H124M16 26H124M16 34H106" stroke="#ad864c" opacity={0.7} />
            <Path d="M70 5L72 10L78 12L72 14L70 19L68 14L62 12L68 10Z" fill="#9d6f38" />
          </Svg>
        </Animated.View>
        <Svg width={166} height={86} style={{ position: 'relative' }} viewBox="0 0 166 86">
          <Path d="M0 0L83 52L166 0V86H0Z" fill="#e2c399" />
          <Path d="M0 86L75 36Q83 31 91 36L166 86Z" fill={PAPER} stroke="#b48b58" />
          <Path d="M8 78L76 39Q83 35 90 39L158 78" stroke="#cda969" strokeWidth={0.7} fill="none" />
        </Svg>
      </View>
      <Text className="font-sans-medium text-body" style={{ color: GOLD, textAlign: 'center' }}>
        {t(opened ? 'moon_letter.opened' : 'moon_letter.open')}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sky: { borderRadius: 26, overflow: 'hidden', alignItems: 'center', backgroundColor: '#0a1028', paddingTop: 180, paddingBottom: 18, gap: 16 },
  moon: { position: 'absolute', top: 29, width: 100, height: 100, alignItems: 'center', justifyContent: 'center' },
  crater: { position: 'absolute', borderTopWidth: 1, borderTopColor: '#52486780', borderBottomWidth: 1, borderBottomColor: '#fffce9bb', backgroundColor: '#69537722' },
  orbits: { position: 'absolute', top: 0 },
  envelope: { width: 166, height: 86, borderRadius: 4, backgroundColor: '#a97e55', transform: [{ rotate: '-4deg' }] },
  flap: { position: 'absolute', top: 0, width: 166, height: 56, alignItems: 'center', transformOrigin: 'top center' },
  wax: { position: 'absolute', top: 36, width: 29, height: 29, alignItems: 'center', justifyContent: 'center', backgroundColor: '#293054', borderRadius: 15, borderWidth: 1, borderColor: GOLD },
  paper: { position: 'absolute', width: 154, top: 4, height: 70, left: 6, backgroundColor: '#fff4da', borderRadius: 2, alignItems: 'center' },
});
