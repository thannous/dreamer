import { Image } from 'expo-image';
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { Fonts } from '@/shared/design/theme';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { PressableScale } from '@/shared/ui/motion';
import { EASE } from '@/shared/ui/motion/motion';
import { SkyPager, skyInk, skyType } from './SkyControls';
import { printMonths, SKY_PAGE_SIZE, type SkyText } from './skyWorlds';

const PLATES = [
  require('@/assets/images/dreamer/sky/print-0.webp'),
  require('@/assets/images/dreamer/sky/print-1.webp'),
  require('@/assets/images/dreamer/sky/print-2.webp'),
  require('@/assets/images/dreamer/sky/print-3.webp'),
];
const STARS = [[277, 177], [224, 114], [157, 134], [105, 82], [94, 196], [183, 230]];
const BEAT = 1050;
type PrintProps = SkyText & {
  journal: readonly DreamAnalysis[];
  onOpenDream: (dream: DreamAnalysis) => void;
  moving: boolean;
  reduced: boolean;
};

function Engraving({ journal, total, onOpenDream, moving, reduced, t, formatDate }: PrintProps & { total: number }) {
  const [shown, setShown] = useState<number | null>(null);
  const replay = !reduced && shown !== null;
  const count = replay ? Math.min(shown, journal.length) : journal.length;
  // Paging the stars must not erase the month's already printed waves.
  const visible = Math.min(PLATES.length, replay ? count : total);
  const last = journal[count - 1];
  useEffect(() => {
    if (!moving || !replay) return;
    const timer = setTimeout(() => setShown(count >= journal.length ? null : count + 1), BEAT);
    return () => clearTimeout(timer);
  }, [count, journal.length, moving, replay]);

  // The day of each entry leaves its own trace, within non-overlapping touch zones.
  const points = journal.map((dream, i) => ({
    x: STARS[i][0], y: STARS[i][1] + (new Date(dream.id).getDate() - 16) * 0.6,
  }));
  return (
    <>
      <View style={styles.print} testID="trends.print.engraving">
        {PLATES.map((source, i) => (
          <Animated.View key={i} style={[StyleSheet.absoluteFill, {
            opacity: i < visible ? 1 : 0,
            transform: [{ translateY: i < visible ? 0 : 6 }],
            transitionProperty: ['transform', 'opacity'], transitionTimingFunction: EASE.out,
            transitionDuration: moving && replay && i < visible ? 630 : 0,
          }]} pointerEvents="none">
            <Image source={source} accessible={false} contentFit="fill" style={StyleSheet.absoluteFill} />
          </Animated.View>
        ))}
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" viewBox="0 0 360 320" pointerEvents="none">
          {count > 1 ? <Path fill="none" stroke="#ffda78" strokeWidth={1.6}
            d={points.slice(0, count).map(({ x, y }, i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' ')} /> : null}
        </Svg>
        {journal.slice(0, count).map((dream, i) => (
          <PressableScale key={dream.id} accessibilityRole="button" testID={`trends.print.star.${i}`}
            accessibilityLabel={`${formatDate(dream.id, { dateStyle: 'medium' })}, ${dream.title?.trim() || t('trends.nights.untitled')}`}
            hitSlop={0} style={[styles.star, { left: `${100 * points[i].x / 360}%`, top: `${100 * points[i].y / 320}%` }]}
            onPress={() => { setShown(null); onOpenDream(dream); }}>
            <Svg width={28} height={28} pointerEvents="none">
              <Circle cx={14} cy={14} r={9} fill={skyInk.navy} stroke="#ffcf72" />
              <Path d="M14 1 Q15 13 24 14 Q15 15 14 27 Q13 15 4 14 Q13 13 14 1" fill="#ffdb7b" />
              <Circle cx={14} cy={14} r={2} fill={skyInk.ivory} />
            </Svg>
          </PressableScale>
        ))}
      </View>
      <Text style={styles.note} numberOfLines={2} accessibilityLiveRegion="polite">
        {replay && last ? `${formatDate(last.id, { day: 'numeric', month: 'short' })} · ${last.title?.trim() || t('trends.nights.untitled')}`
          : t('trends.sky.hint')}
      </Text>
      {!reduced && journal.length > 1 ? (
        <PressableScale style={styles.replay} accessibilityRole="button" testID="trends.print.replay"
          onPress={() => setShown(replay ? null : 1)}>
          <IconSymbol name={replay ? 'stop.fill' : 'arrow.clockwise'} size={16} color={skyInk.ochre} />
          <Text style={styles.replayText}>{t(replay ? 'trends.sky.replay.stop' : 'trends.voyage.trace')}</Text>
        </PressableScale>
      ) : null}
    </>
  );
}

export function SkyMonthlyPrint({ journal, ...props }: PrintProps) {
  const { t, formatDate, formatNumber } = props;
  const months = useMemo(() => printMonths(journal), [journal]);
  const [selected, setSelected] = useState<number>();
  const [page, setPage] = useState(0);
  const index = Math.max(0, months.findIndex(m => m.month === selected));
  const month = months[index];
  if (!month) return null;
  const { dreams, nights } = month;
  const pages = Math.ceil(dreams.length / SKY_PAGE_SIZE);
  const current = Math.min(pages - 1, page);
  const start = current * SKY_PAGE_SIZE;
  const entries = dreams.slice(start, start + SKY_PAGE_SIZE);
  return (
    <View testID="trends.print" style={styles.paper}>
      <View style={styles.inset}>
        <Text style={styles.heading}>{t('trends.voyage.print')}</Text>
        <SkyPager paper id="trends.print.month" t={t} count={months.length} index={months.length - 1 - index}
          select={i => { setSelected(months[months.length - 1 - i].month); setPage(0); }}
          label={formatDate(month.month, { month: 'long', year: 'numeric' })} />
        <Text style={styles.total} testID="trends.print.summary">
          {t(dreams.length === 1 ? 'trends.sky.poster.dreams_one' : 'trends.sky.poster.dreams', { count: formatNumber(dreams.length) })}
          {' · '}{t(nights === 1 ? 'trends.constellations.nights_one' : 'trends.constellations.nights', { count: formatNumber(nights) })}
        </Text>
        <Engraving key={`${month.month}:${current}:${entries.length}`} journal={entries} total={dreams.length} {...props} />
        {pages > 1 ? (
          <SkyPager paper id="trends.print.page" t={t} count={pages} index={current} select={setPage}
            label={`${formatNumber(start + 1)}–${formatNumber(start + entries.length)} / ${formatNumber(dreams.length)}`} />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  paper: { padding: 8, backgroundColor: skyInk.paper, borderRadius: 24 },
  inset: { borderWidth: 1, borderColor: '#c4aa80', borderRadius: 18, alignItems: 'center', paddingVertical: 16, gap: 7 },
  heading: { ...skyType.kicker, color: skyInk.ochre, paddingHorizontal: 12 },
  total: { ...skyType.lead, textAlign: 'center', paddingHorizontal: 12, color: skyInk.navy, fontFamily: Fonts.lora.regularItalic },
  print: { width: '100%', maxWidth: 410, aspectRatio: 360 / 320 },
  star: { position: 'absolute', marginTop: -22, marginLeft: -22, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  note: { ...skyType.caption, paddingHorizontal: 16, color: skyInk.navy },
  replay: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  replayText: { ...skyType.caption, color: skyInk.ochre },
});
