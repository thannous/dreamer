import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';
import Animated, { type CSSStyle } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { Fonts } from '@/shared/design/theme';
import { PressableScale } from '@/shared/ui/motion';
import { EASE } from '@/shared/ui/motion/motion';
import { SkyPager, SkyPortrait, skyInk, skyType, type SkyScene } from './SkyControls';
import { nightGap, passages, passageText } from './skyWorlds';

function openDoor(side: number): CSSStyle<ViewStyle> {
  const angle = side === 0 ? 1 : -1;
  return {
    animationName: {
      from: { opacity: 0.3, transform: [{ perspective: 540 }, { rotateY: `${angle * 57}deg` }] },
      to: { opacity: 1, transform: [{ perspective: 540 }, { rotateY: `${angle * 7}deg` }] },
    },
    animationDuration: 550, animationDelay: 75 * side, animationTimingFunction: EASE.out, animationFillMode: 'both',
  };
}
const opening = [openDoor(0), openDoor(1)];

export function SkyPassages({ world, moving, onOpenDream, t, formatDate, formatNumber }: SkyScene) {
  const pairs = useMemo(() => passages(world.stars), [world]);
  const [index, setIndex] = useState(0);
  const pair = pairs[index] ?? pairs[0];
  if (!pair) return <Text style={styles.empty}>{t('trends.voyage.pair_wait')}</Text>;
  const gap = nightGap(pair[0].id, pair[1].id);
  const caption = gap === 0 ? t('trends.voyage.same') : t(gap === 1 ? 'trends.voyage.gap_one' : 'trends.voyage.gap', {
    count: formatNumber(gap),
  });
  return (
    <View testID="trends.passages" style={styles.stage}>
      <View style={styles.arc} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 320 40" preserveAspectRatio="none">
          <Path d="M75 36 Q160 -6 245 36" stroke={skyInk.gold} strokeWidth={0.9} fill="none" />
          <Path d="M160 4 Q161 14 169 15 Q161 16 160 26 Q159 16 151 15 Q159 14 160 4" fill={skyInk.ivory} />
        </Svg>
      </View>
      <View style={styles.twins}>
        {pair.map((dream, side) => {
          const date = formatDate(dream.id, { month: 'short', day: 'numeric', year: 'numeric' });
          const quote = passageText(dream, world.id === 'all' ? '' : world.label);
          const title = dream.title?.trim() || t('trends.nights.untitled');
          return (
            <PressableScale key={side} testID={`trends.passages.dream.${side}`} accessibilityRole="button"
              accessibilityLabel={`${title}, ${date}`} onPress={() => onOpenDream(dream)} style={styles.door}>
              <Animated.View key={dream.id} style={[styles.trim, moving && opening[side]]}>
                <View style={styles.arch}><SkyPortrait dream={dream} /></View>
              </Animated.View>
              <View style={styles.threshold} />
              <Text style={skyType.hint}>{date}</Text>
              <Text numberOfLines={3} style={styles.quote} testID={`trends.passages.quote.${side}`}>{quote || title}</Text>
            </PressableScale>
          );
        })}
      </View>
      <SkyPager count={pairs.length} index={index} select={setIndex} t={t} id="trends.passages.gap" label={caption} />
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { alignSelf: 'center', width: '100%', maxWidth: 430, minHeight: 290, paddingBottom: 8, gap: 12 },
  arc: { height: 36, marginHorizontal: 12 },
  twins: { flexDirection: 'row', paddingHorizontal: 12, gap: 14, marginTop: -14 },
  door: { flex: 1, alignItems: 'center', gap: 6 },
  trim: { width: '87%', aspectRatio: 0.74, borderWidth: 1, borderColor: skyInk.gold, borderTopLeftRadius: 140,
    borderTopRightRadius: 140, padding: 5, backgroundColor: skyInk.glass, boxShadow: '0 0 21px rgba(255,182,112,0.44)' },
  arch: { flex: 1, overflow: 'hidden', borderTopLeftRadius: 140, borderTopRightRadius: 140, borderWidth: 2, borderColor: skyInk.gold },
  threshold: { height: 6, width: '94%', marginTop: -3, marginBottom: 6, borderTopWidth: 1, borderBottomWidth: 1,
    borderColor: skyInk.gold, opacity: 0.65 },
  quote: { textAlign: 'center', fontFamily: Fonts.lora.regularItalic, fontSize: 15, lineHeight: 22, color: skyInk.ivory },
  empty: { ...skyType.caption, padding: 24 },
});
