import { Image } from 'expo-image';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useDerivedValue, useSharedValue, withRepeat, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';

import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { isTabletWindow } from '@/shared/design/layout';
import { PressableScale } from '@/shared/ui/motion';
import { EASING, SPRING } from '@/shared/ui/motion/motion';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { SkyPager, skyInk, skyType, type SkyScene } from './SkyControls';
import { orbitDirection, orbitPoint, SKY_PAGE_SIZE } from './skyWorlds';
import { useSkyVisible } from './useSkyVisible';

// The opaque back layer bakes the nebula, starlight and distant rings into one draw.
// The planet turns between it and the transparent foreground arc.
const PLANETS = [
  require('@/assets/images/dreamer/sky/orbit-0.webp'),
  require('@/assets/images/dreamer/sky/orbit-1.webp'),
  require('@/assets/images/dreamer/sky/orbit-2.webp'),
];

function floatOrbit(drift: SharedValue<number>) {
  'worklet';
  drift.set(withRepeat(withTiming(drift.get() > 0 ? -0.26 : 0.26, {
    duration: 11000, easing: Easing.inOut(Easing.sin),
  }), -1, true));
}

function Satellite({ rotation, width, angle, dream, day, month, chosen, label, onOpenDream, index, moving }: {
  rotation: SharedValue<ReturnType<typeof orbitDirection>>;
  width: number;
  angle: number;
  dream: DreamAnalysis;
  day: string;
  month: string;
  chosen: boolean;
  label: string;
  onOpenDream: SkyScene['onOpenDream'];
  index: number;
  moving: boolean;
}) {
  // A single transform carries the entire moon. Even on the far arc it has a 48 pt touch target.
  const base = useMemo(() => orbitDirection(angle), [angle]);
  const position = useAnimatedStyle(() => {
    const { x, y, scale } = orbitPoint(base, rotation.get(), width);
    return { transform: [{ translateX: x }, { translateY: y }, { scale: Math.max(48 / 56, scale) }] };
  });
  const size = Math.max(50, Math.min(54, width * 0.16));
  return (
    <Animated.View style={[styles.target, position]} pointerEvents="box-none" renderToHardwareTextureAndroid={moving}>
      <PressableScale accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: chosen }} hitSlop={0}
        testID={`trends.orbit.dream.${index}`} onPress={() => onOpenDream(dream)} style={styles.hit}>
        <View pointerEvents="none" style={[styles.halo, { width: size, height: size }]}>
          <View style={[styles.window, chosen && styles.chosen]}>
            <Text maxFontSizeMultiplier={1.1} style={[styles.day, chosen && styles.selectedText]}>{day}</Text>
            <Text maxFontSizeMultiplier={1.1} numberOfLines={1} style={[styles.month, chosen && styles.selectedText]}>{month}</Text>
          </View>
        </View>
      </PressableScale>
    </Animated.View>
  );
}

export function SkyPlanetarium({ world, planet, selected, select, moving: enabled, onOpenDream, formatDate, formatNumber, t }: SkyScene & { planet: number }) {
  const { ref, visible: moving, onLayout } = useSkyVisible(enabled);
  const window = useContentWindow();
  const [width, setWidth] = useState(0);
  const count = world.stars.length;
  const pages = Math.ceil(count / SKY_PAGE_SIZE);
  // Anchor pages to the most recent dream, so only the first page can be short.
  const first = count - (pages - 1) * SKY_PAGE_SIZE;
  const at = world.stars.findIndex(star => star.dream === selected);
  const current = Math.ceil((at + 1 - first) / SKY_PAGE_SIZE);
  const changePage = (page: number) => select(world.stars[first + page * SKY_PAGE_SIZE - 1].dream);
  const end = first + current * SKY_PAGE_SIZE;
  const start = Math.max(0, end - SKY_PAGE_SIZE);
  const stars = world.stars.slice(start, end);
  const turn = useSharedValue(0);
  const drift = useSharedValue(0);
  // One sine/cosine pair for every satellite, on the UI runtime.
  const rotation = useDerivedValue(() => orbitDirection(turn.get() + drift.get()));
  const origin = useSharedValue(0);
  const enteredPage = useRef<number | null>(null);
  useEffect(() => {
    if (!moving) return;
    floatOrbit(drift);
    return () => { cancelAnimation(drift); cancelAnimation(turn); };
  }, [drift, moving, turn]);
  useEffect(() => {
    if (!moving || enteredPage.current === current) return;
    enteredPage.current = current;
    turn.set(-0.52);
    turn.set(withTiming(0, { duration: 760, easing: EASING.out }));
  }, [moving, current, turn]);
  const spin = useAnimatedStyle(() => ({
    transform: [{ rotate: `${0.2 * Math.sin(turn.get()) + drift.get() * 0.42}rad` }],
  }));
  const pan = useMemo(() => Gesture.Pan().enabled(moving && width > 0)
    .activeOffsetX([-12, 12]).failOffsetY([-10, 10])
    .onStart(() => {
      cancelAnimation(turn);
      cancelAnimation(drift);
      origin.set(turn.get());
    })
    .onUpdate(event => turn.set(origin.get() - event.translationX * 5.6 / width))
    .onEnd((event, success) => {
      if (success) {
        const velocity = Math.max(-12, Math.min(12, -event.velocityX * 5.6 / width));
        turn.set(withSpring(turn.get() + velocity * 0.16, { ...SPRING.snapBack, velocity }));
      }
      floatOrbit(drift);
    }), [moving, drift, origin, turn, width]);
  return (
    <View testID="trends.orbit">
      <GestureHandlerRootView style={[styles.stage, isTabletWindow(window.width, window.height) && styles.wideStage]}>
        <GestureDetector gesture={pan} touchAction="pan-y">
          <View ref={ref} testID="trends.orbit.scene" style={styles.scene} collapsable={false}
            onLayout={e => { setWidth(e.nativeEvent.layout.width); onLayout(); }}>
            <Image source={require('@/assets/images/dreamer/sky/orbit-back.webp')} contentFit="fill"
              accessible={false} style={StyleSheet.absoluteFill} />
            <Animated.View testID="trends.orbit.planet" pointerEvents="none" style={[styles.globe, spin]}>
              <Image source={PLANETS[planet % PLANETS.length]} contentFit="fill" accessible={false} style={StyleSheet.absoluteFill} />
            </Animated.View>
            <Image source={require('@/assets/images/dreamer/sky/orbit-front.webp')} contentFit="fill"
              accessible={false} style={styles.arc} />
            {/* Each orbital position keeps its animated view and worklet when its dream changes. */}
            {width > 0 && stars.map(({ dream }, i) => (
              <Satellite key={i} index={i} width={width} dream={dream} rotation={rotation} moving={moving}
                angle={Math.PI / 2 + (i + 1 - stars.length) * 2 * Math.PI / stars.length}
                chosen={dream === selected} day={formatDate(dream.id, { day: '2-digit' })}
                month={formatDate(dream.id, { month: 'short' })}
                onOpenDream={entry => { select(entry); onOpenDream(entry); }}
                label={`${dream.title?.trim() || t('trends.nights.untitled')}, ${formatDate(dream.id, { dateStyle: 'medium' })}`} />
            ))}
          </View>
        </GestureDetector>
      </GestureHandlerRootView>
      <View style={styles.summary}>
        <Text style={skyType.lead} testID="trends.orbit.summary" accessibilityLiveRegion="polite">
          {world.id === 'all' ? t(count === 1 ? 'trends.sky.poster.dreams_one' : 'trends.sky.poster.dreams', { count: formatNumber(count) })
            : t('trends.voyage.returns', { motif: world.label, count: formatNumber(count) })}
        </Text>
        <PressableScale accessibilityRole="button" testID="trends.orbit.open" onPress={() => onOpenDream(selected)} style={styles.open}>
          <Text style={[skyType.hint, { flexShrink: 1 }]} numberOfLines={2}>
            {formatDate(selected.id, { day: 'numeric', month: 'short' })} · {selected.title?.trim() || t('trends.nights.untitled')}
          </Text>
          <IconSymbol name="chevron.down" size={14} color={skyInk.gold} />
        </PressableScale>
      </View>
      {pages > 1 ? (
        <SkyPager count={pages} index={current} select={changePage} t={t} id="trends.orbit.page"
          label={`${formatNumber(start + 1)}–${formatNumber(end)} / ${formatNumber(count)}`} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // Natively a height comes from the width before its cap: capped too, the planet stays round.
  stage: { alignSelf: 'center', width: '100%', maxWidth: 346, maxHeight: 276.8, aspectRatio: 1.25 },
  wideStage: { maxWidth: 520, maxHeight: 416 },
  scene: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  globe: { position: 'absolute', width: '42.2%', aspectRatio: 1, top: '22.625%', left: '28.9%' },
  // Only the 352² overlap can cross the globe. The rest of the 800×640 ring is in the backdrop.
  arc: { position: 'absolute', width: '44%', height: '55%', top: '21.5625%', left: '28%' },
  // Leave the glow inside the cached Android layer. Only the button intercepts touches.
  target: { position: 'absolute', width: 88, height: 88, top: '49%', left: '50%', marginLeft: -44, marginTop: -44,
    alignItems: 'center', justifyContent: 'center' },
  hit: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  halo: { padding: 2, borderWidth: 1, borderRadius: 50, borderColor: skyInk.gold, backgroundColor: skyInk.blue,
    boxShadow: '0 0 14px rgba(255,199,122,0.52)' },
  window: { flex: 1, borderWidth: 1, borderRadius: 50, borderColor: skyInk.gold, alignItems: 'center', justifyContent: 'center' },
  chosen: { backgroundColor: skyInk.gold },
  day: { ...skyType.lead, fontSize: 16, lineHeight: 18, color: skyInk.gold, includeFontPadding: false },
  month: { ...skyType.hint, fontSize: 11, lineHeight: 14, includeFontPadding: false },
  selectedText: { color: skyInk.navy },
  open: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  summary: { paddingHorizontal: 16, paddingTop: 6 },
});
