import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import type { EmotionFamilyId } from '@/apps/dreamer/core/dream/emotions';
import { getEmotionFamilyLabel } from '@/apps/dreamer/core/dream/labels';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { PressableScale } from '@/shared/ui/motion';
import { EASE } from '@/shared/ui/motion/motion';
import { SkyPager, skyInk, skyType, type SkyScene } from './SkyControls';
import { auroraNights, SKY_PAGE_SIZE } from './skyWorlds';

const CURTAINS = [
  require('@/assets/images/dreamer/sky/curtain-0.webp'),
  require('@/assets/images/dreamer/sky/curtain-1.webp'),
  require('@/assets/images/dreamer/sky/curtain-2.webp'),
  require('@/assets/images/dreamer/sky/curtain-3.webp'),
];
const LIGHT: Record<EmotionFamilyId, number> = {
  fear: 0, loneliness: 2, weariness: 3, helplessness: 2, irritation: 0, disorientation: 2,
  urgency: 0, tenderness: 1, grief: 2, joy: 1, serenity: 3, guilt: 0,
};
const HEIGHTS = [95, 50, 84, 38, 68, 96];
const ripple = {
  animationName: {
    from: { transform: [{ translateX: -8 }, { translateY: 3 }, { scale: 1.09 }] },
    to: { transform: [{ translateX: 8 }, { translateY: -3 }, { scale: 1.12 }] },
  },
  animationDuration: 7600, animationTimingFunction: 'ease-in-out', animationDirection: 'alternate',
  animationIterationCount: 'infinite',
} as const;

export function SkyAuroras({ world, moving, reduced, onOpenDream, t, formatDate, formatNumber }: SkyScene) {
  const nights = useMemo(() => auroraNights(world.stars), [world]);
  const [at, setAt] = useState(nights.length - 1);
  const [playing, setPlaying] = useState(false);
  const index = Math.min(nights.length - 1, at);
  const current = nights[index];
  const select = (i: number) => { setPlaying(false); setAt(i); };
  useEffect(() => {
    if (!playing || !moving || index >= nights.length - 1) return;
    // One change per entry. The compositor handles the light between them.
    const timer = setTimeout(() => {
      setAt(index + 1);
      if (index + 1 === nights.length - 1) setPlaying(false);
    }, 2000);
    return () => clearTimeout(timer);
  }, [index, moving, nights.length, playing]);
  if (!current) return <Text style={styles.empty}>{t('trends.sky.facet.empty_emotions')}</Text>;
  const { dream, emotion } = current;
  const light = LIGHT[emotion];
  const offset = Math.floor(index / SKY_PAGE_SIZE) * SKY_PAGE_SIZE;
  const page = nights.slice(offset, offset + SKY_PAGE_SIZE);
  const x = (i: number) => page.length === 1 ? 50 : 9 + 82 * i / (page.length - 1);
  const date = (id: number) => formatDate(id, { day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <View testID="trends.aurora" style={styles.stage}>
      <View style={styles.scene}>
        <Image source={require('@/assets/images/dreamer/observatory-v1.webp')} style={StyleSheet.absoluteFill}
          contentFit="cover" contentPosition="bottom right" accessible={false} />
        <Animated.View testID="trends.aurora.veil" pointerEvents="none" style={[StyleSheet.absoluteFill, moving && ripple]}>
          {CURTAINS.map((source, i) => (
            <Animated.View key={i} pointerEvents="none" style={[StyleSheet.absoluteFill, {
              opacity: i === light ? 1 : 0, transform: [{ scale: moving && i !== light ? 1.1 : 1 }],
              transitionProperty: ['transform', 'opacity'], transitionDuration: moving ? 800 : 0, transitionTimingFunction: EASE.inOut,
            }]}>
              <Image source={source} accessible={false} style={StyleSheet.absoluteFill} contentFit="fill" />
            </Animated.View>
          ))}
        </Animated.View>
        <LinearGradient style={StyleSheet.absoluteFill} colors={[skyInk.blue, 'transparent', 'transparent', skyInk.blue]}
          locations={[0, 0.19, 0.72, 1]} pointerEvents="none" />
        <Svg width="100%" height={130} viewBox="0 0 100 130" preserveAspectRatio="none" pointerEvents="none">
          <Path d={page.map((_, i) => `${i ? 'L' : 'M'}${x(i)} ${HEIGHTS[i]}`).join(' ')}
            stroke={skyInk.ivory} strokeWidth={0.6} opacity={0.86} fill="none" />
        </Svg>
        {page.map((night, i) => {
          const active = offset + i === index;
          return (
            <PressableScale key={night.dream.id} accessibilityRole="button" accessibilityState={{ selected: active }}
              hitSlop={0} testID={`trends.aurora.star.${i}`} onPress={() => select(offset + i)}
              accessibilityLabel={`${date(night.dream.id)}, ${getEmotionFamilyLabel(night.emotion, t)}`}
              style={[styles.star, { left: `${x(i)}%`, top: HEIGHTS[i] }]}>
              <View style={[styles.light, active && styles.lit]}>
                <IconSymbol name="sparkles" size={active ? 25 : 16} color={skyInk.ivory} />
              </View>
            </PressableScale>
          );
        })}
      </View>
      <View style={styles.reading} accessibilityLiveRegion="polite">
        <Text style={skyType.kicker}>{date(dream.id)}</Text>
        <Text testID="trends.aurora.emotion" style={skyType.title}>{getEmotionFamilyLabel(emotion, t)}</Text>
      </View>
      <PressableScale testID="trends.aurora.open" accessibilityRole="button" style={styles.link}
        onPress={() => { setPlaying(false); onOpenDream(dream); }}>
        <Text numberOfLines={2} style={[skyType.caption, { flexShrink: 1 }]}>{dream.title?.trim() || t('trends.nights.untitled')}</Text>
        <IconSymbol name="chevron.right" size={15} color={skyInk.gold} />
      </PressableScale>
      {nights.length > 1 ? (
        <View style={styles.controls}>
          <SkyPager count={nights.length} index={index} select={select} id="trends.aurora.position" t={t}
            label={`${formatNumber(index + 1)} / ${formatNumber(nights.length)}`} />
          {!reduced ? (
            <PressableScale accessibilityRole="button" testID="trends.aurora.play" style={styles.link}
              onPress={() => { if (!playing && index === nights.length - 1) setAt(0); setPlaying(!playing); }}>
              <IconSymbol name={playing ? 'pause.fill' : 'play.fill'} size={14} color={skyInk.gold} />
              <Text style={skyType.hint}>{t(playing ? 'trends.sky.replay.stop' : 'trends.sky.replay.start')}</Text>
            </PressableScale>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { backgroundColor: skyInk.blue, paddingBottom: 6 },
  scene: { width: '100%', aspectRatio: 1.45, minHeight: 208, maxHeight: 300, overflow: 'hidden' },
  star: { position: 'absolute', width: 44, height: 44, marginLeft: -22, marginTop: -22, alignItems: 'center', justifyContent: 'center' },
  light: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  lit: { backgroundColor: 'rgba(255,190,103,0.38)', borderColor: skyInk.gold, borderWidth: 1, boxShadow: '0 0 24px #ffc867' },
  reading: { marginTop: -22, paddingHorizontal: 16, gap: 3 },
  link: { minHeight: 44, paddingHorizontal: 16, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 },
  controls: { alignItems: 'center' },
  empty: { ...skyType.caption, padding: 32 },
});
