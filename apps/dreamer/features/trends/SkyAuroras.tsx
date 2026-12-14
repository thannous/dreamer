import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { getNoctaliaPalette } from '@/shared/design/noctaliaPalette';
import { useTheme } from '@/shared/design/ThemeContext';

import type { EmotionFamilyId } from '@/apps/dreamer/core/dream/emotions';
import { getEmotionFamilyLabel } from '@/apps/dreamer/core/dream/labels';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { PressableScale } from '@/shared/ui/motion';
import { SkyPager, skyInk, skyType, type SkyScene } from './SkyControls';
import { useSkyVisible } from './useSkyVisible';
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

const ripple = {
  animationName: {
    from: { transform: [{ translateX: -8 }, { translateY: 3 }, { scale: 1.09 }] },
    to: { transform: [{ translateX: 8 }, { translateY: -3 }, { scale: 1.12 }] },
  },
  animationDuration: 7600, animationTimingFunction: 'ease-in-out', animationDirection: 'alternate',
  animationIterationCount: 'infinite',
} as const;

export function SkyAuroras(props: SkyScene) {
  const nights = useMemo(() => auroraNights(props.world.stars), [props.world]);
  return nights.length ? <NightLights {...props} nights={nights} /> : null;
}

function NightLights({ nights, selected, select, replay, moving: enabled, reduced, onOpenDream, t, formatDate, formatNumber }:
  SkyScene & { nights: ReturnType<typeof auroraNights> }) {
  const { mode } = useTheme();
  const ink = getNoctaliaPalette(mode);
  const { ref, visible: moving, onLayout } = useSkyVisible(enabled);
  // Unread entries stay on the orbit. Only dated emotions belong to this strip.
  const at = nights.findIndex(n => n.dream.id === selected.id);
  const index = at < 0 ? nights.length - 1 : at;
  const { dream, emotion } = nights[index];
  const playing = replay && at >= 0 && !reduced;
  const pick = (i: number) => select(nights[i].dream.id);
  useEffect(() => {
    if (!playing || !moving || index >= nights.length - 1) return;
    const timer = setTimeout(() => {
      select(nights[index + 1].dream.id, index + 2 < nights.length);
    }, 2000);
    return () => clearTimeout(timer);
  }, [index, moving, nights, playing, select]);
  const offset = Math.floor(index / SKY_PAGE_SIZE) * SKY_PAGE_SIZE;
  const page = nights.slice(offset, offset + SKY_PAGE_SIZE);
  const date = (id: number) => formatDate(id, { day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <View testID="trends.aurora" style={styles.stage}>
      <View style={styles.heading}>
        <Text accessibilityRole="header" style={[skyType.lead, styles.title, { color: ink.title }]}>{t('trends.voyage.aurora_title')}</Text>
        {!reduced && nights.length > 1 ? (
          <PressableScale accessibilityRole="button" testID="trends.aurora.play" style={styles.play} hitSlop={0}
            accessibilityLabel={t(playing ? 'trends.sky.replay.stop' : 'trends.sky.replay.start')}
            onPress={() => select(nights[!playing && index === nights.length - 1 ? 0 : index].dream.id, !playing)}>
            <IconSymbol name={playing ? 'pause.fill' : 'play.fill'} size={16} color={ink.accent} />
          </PressableScale>
        ) : null}
      </View>
      <View style={styles.scene} ref={ref} onLayout={onLayout} collapsable={false}>
        <Image source={require('@/assets/images/dreamer/observatory-v1.webp')} style={StyleSheet.absoluteFill}
          contentFit="cover" contentPosition="bottom right" accessible={false} />
        <Animated.View testID="trends.aurora.veil" pointerEvents="none" style={[StyleSheet.absoluteFill, moving && ripple]}>
          <Image source={CURTAINS[LIGHT[emotion]]} accessible={false} style={StyleSheet.absoluteFill} contentFit="fill"
            transition={moving ? 450 : 0} />
        </Animated.View>
        <LinearGradient style={StyleSheet.absoluteFill} colors={['rgba(8,13,32,0.82)', 'transparent', 'rgba(8,13,32,0.95)']}
          locations={[0, 0.49, 0.88]} pointerEvents="none" />
        <PressableScale testID="trends.aurora.open" accessibilityRole="button" style={styles.reading}
          accessibilityLabel={`${date(dream.id)}, ${dream.title?.trim() || t('trends.nights.untitled')}`}
          onPress={() => { select(dream.id); onOpenDream(dream); }}>
          <Text testID="trends.aurora.emotion" accessibilityLiveRegion="polite" style={styles.emotion}>
            {getEmotionFamilyLabel(emotion, t)}
          </Text>
          <Text style={styles.date}>{date(dream.id)}</Text>
        </PressableScale>
        <View style={styles.dates} accessibilityRole="tablist" accessibilityLabel={t('trends.voyage.aurora_title')}>
          {/* Reuse the six tab positions across pages, including when the orbit changes the selection. */}
          {page.map((night, i) => {
            const active = offset + i === index;
            return (
              <PressableScale key={i} accessibilityRole="tab" aria-selected={active} accessibilityState={{ selected: active }}
                hitSlop={0} testID={`trends.aurora.star.${i}`} onPress={() => pick(offset + i)}
                accessibilityLabel={`${date(night.dream.id)}, ${getEmotionFamilyLabel(night.emotion, t)}`}
                style={styles.star}>
                <View style={[styles.rim, active && styles.lit]}>
                  <View style={[styles.dot, active && { backgroundColor: skyInk.gold }]} />
                </View>
                <Text style={styles.short}>{formatDate(night.dream.id, { day: 'numeric', month: 'short' })}</Text>
              </PressableScale>
            );
          })}
        </View>
      </View>
      {nights.length > SKY_PAGE_SIZE ? (
        <SkyPager count={nights.length} index={index} select={pick} id="trends.aurora.position" t={t} paper={mode === 'light'}
          label={`${formatNumber(index + 1)} / ${formatNumber(nights.length)}`} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { paddingHorizontal: 14, paddingTop: 12, gap: 8 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  title: { flex: 1, textAlign: 'left', fontSize: 20 },
  play: { alignItems: 'center', justifyContent: 'center', width: 44, height: 44 },
  scene: { minHeight: 156, overflow: 'hidden', borderRadius: 18, backgroundColor: skyInk.blue, justifyContent: 'space-between', gap: 16 },
  reading: { alignItems: 'flex-start', paddingHorizontal: 15, paddingTop: 12 },
  emotion: { ...skyType.title, fontSize: 23, textAlign: 'left', textShadowColor: skyInk.blue, textShadowRadius: 6 },
  date: { ...skyType.hint, color: skyInk.ivory, textShadowColor: skyInk.blue, textShadowRadius: 4 },
  dates: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 5, paddingBottom: 7 },
  star: { flexGrow: 1, flexBasis: 44, minHeight: 49, alignItems: 'center', justifyContent: 'center', gap: 5 },
  rim: { width: 17, height: 17, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  lit: { borderWidth: 1, borderColor: skyInk.gold, backgroundColor: skyInk.blue },
  dot: { width: 9, height: 9, borderWidth: 1, borderColor: skyInk.ivory, borderRadius: 5, backgroundColor: skyInk.blue },
  short: { ...skyType.hint, fontSize: 12, color: skyInk.ivory },
});
