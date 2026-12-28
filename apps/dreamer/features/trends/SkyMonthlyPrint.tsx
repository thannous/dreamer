import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { getEmotionFamilyLabel } from '@/apps/dreamer/core/dream/labels';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import type { SymbolLanguage } from '@/apps/dreamer/features/symbols/types';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { isTabletWindow } from '@/shared/design/layout';
import { Fonts } from '@/shared/design/theme';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { PressableScale } from '@/shared/ui/motion';
import { SkyPager, skyInk, skyType } from './SkyControls';
import { type printMonths, SKY_PAGE_SIZE, type SkyText } from './skyWorlds';
import { type createPrintAlbum, isClosedMonth, printPoint, type PrintDesign } from './monthlyPrint';
import { PrintArtwork } from './PrintArtwork';
import { useSkyVisible } from './useSkyVisible';
import { usePrintEditions } from './printEdition';

export type PrintGallery = {
  journal: readonly DreamAnalysis[];
  language: SymbolLanguage;
  today: number;
  printOwner?: string;
};
type PrintProps = SkyText & Pick<PrintGallery, 'today' | 'printOwner'> & {
  album: ReturnType<typeof createPrintAlbum>;
  onOpenDream: (dream: DreamAnalysis) => void;
  moving: boolean;
  reduced: boolean;
};
type Month = ReturnType<typeof printMonths>[number];
type Page = Month & { number: number; design: PrintDesign };
type Book = ReturnType<typeof usePrintEditions>;

function Edition({ book, page, t }: { book: Book; page: Page; t: SkyText['t'] }) {
  const [confirm, setConfirm] = useState(false);
  const image = book.images[page.number];
  if (image || book.status === 'busy') {
    const key = image ? (image === 'mock' ? 'simulation' : 'saved') : 'painting';
    return <Text testID="trends.print.edition" accessibilityLiveRegion="polite" style={styles.note}>{t(`trends.print.${key}`)}</Text>;
  }
  if (book.status === 'loading') return null;
  return (
    <View style={confirm || book.status === 'error' ? styles.edition : undefined}>
      {book.status === 'error' ? (
        <Text accessibilityLiveRegion="polite" style={styles.note}>{t('trends.print.unavailable')}</Text>
      ) : null}
      {confirm ? <Text testID="trends.print.disclosure" style={styles.note}>{t('trends.print.disclosure')}</Text> : null}
      <View style={styles.actions}>
        {confirm ? (
          <PressableScale accessibilityRole="button" style={styles.action} onPress={() => setConfirm(false)}>
            <Text style={styles.link}>{t('common.cancel')}</Text>
          </PressableScale>
        ) : null}
        <PressableScale accessibilityRole="button" style={styles.action} testID={confirm ? 'trends.print.confirm' : 'trends.print.create'}
          onPress={() => {
            if (!confirm) return setConfirm(true);
            setConfirm(false);
            void book.create(page.month, page.design);
          }}>
          <IconSymbol name="sparkles" size={16} color={skyInk.ochre} />
          <Text style={styles.link}>{t(confirm ? 'trends.print.confirm' : 'trends.print.create')}</Text>
        </PressableScale>
      </View>
    </View>
  );
}

function Story({ design, t, formatNumber }: SkyText & { design: PrintDesign }) {
  const { first, last, mood, motifs } = design;
  const change = first && last && first !== last
    ? t('trends.print.change', { first: getEmotionFamilyLabel(first, t) ?? '', last: getEmotionFamilyLabel(last, t) ?? '' })
    : null;
  if (!motifs.length && !change && mood) return null;
  return (
    <View testID="trends.print.story" style={styles.story}>
      {motifs.map((item, index) => (
        <Text key={index} style={styles.note}>
          {t(item.count === 1 ? 'trends.print.once' : 'trends.print.returns', {
            motif: item.name, count: formatNumber(item.count),
          })}
        </Text>
      ))}
      {change ? <Text style={styles.emotion}>{change}</Text> : null}
      {!motifs.length && !change ? <Text style={styles.note}>{t('trends.print.dates')}</Text> : null}
    </View>
  );
}

/** Replay follows every dated dream, advancing to the next group without dropping the earlier groups' layers. */
function Engraving({ page, book, props }: { page: Page; book: Book; props: PrintProps }) {
  const { reduced, t, formatDate, formatNumber, onOpenDream } = props;
  const { ref, visible: moving, onLayout } = useSkyVisible(props.moving);
  const { design, dreams, nights } = page;
  const window = useContentWindow();
  const mood = getEmotionFamilyLabel(design.mood, t);
  const [shown, setShown] = useState<number | null>(null);
  const [selected, setSelected] = useState(0);
  const total = dreams.length;
  const pages = Math.ceil(total / SKY_PAGE_SIZE);
  const replay = !reduced && shown !== null;
  const count = replay ? Math.min(shown, total) : total;
  const current = replay ? Math.floor((count - 1) / SKY_PAGE_SIZE) : Math.min(pages - 1, selected);
  const start = current * SKY_PAGE_SIZE;
  const entries = dreams.slice(start, Math.min(start + SKY_PAGE_SIZE, count));
  const last = dreams[count - 1];
  const points = entries.map((dream, i) => printPoint(dream.id, i, Math.min(SKY_PAGE_SIZE, total - start)));
  useEffect(() => {
    if (!moving || !replay) return;
    const timer = setTimeout(() => setShown(count >= total ? null : count + 1), 1050);
    return () => clearTimeout(timer);
  }, [count, moving, replay, total]);

  return (
    <>
      <Text style={styles.title} testID="trends.print.title" accessibilityRole="header">
        {t(`trends.print.title.${design.headline}`)}
      </Text>
      <Text style={styles.total}>
        <Text testID="trends.print.summary">
          {t(total === 1 ? 'trends.sky.poster.dreams_one' : 'trends.sky.poster.dreams', { count: formatNumber(total) })}
          {' · '}{t(nights === 1 ? 'trends.constellations.nights_one' : 'trends.constellations.nights', { count: formatNumber(nights) })}
        </Text>
        {mood ? ` · ${mood}` : ''}
      </Text>
      <View ref={ref} onLayout={onLayout} collapsable={false}
        style={[styles.print, isTabletWindow(window.width, window.height) && styles.widePrint]} testID="trends.print.engraving">
        <PrintArtwork design={design} edition={book.images[page.number]} animate={moving && !reduced} progress={count / total} />
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" viewBox="0 0 400 400" pointerEvents="none">
          {design.seal ? <Circle cx={200} cy={322} r={18} fill={skyInk.navy} stroke="#ffda78" /> : null}
          {design.seal ? <Path d={design.seal} fill="none" stroke="#ffda78" strokeWidth={1.2} /> : null}
          {points.length > 1 ? <Path fill="none" stroke="#ffda78" strokeWidth={1.5}
            d={points.map(({ x, y }, i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' ')} /> : null}
        </Svg>
        {entries.map((dream, i) => (
          <PressableScale key={dream.id} accessibilityRole="button" testID={`trends.print.star.${i}`}
            accessibilityLabel={`${formatDate(dream.id, { dateStyle: 'medium' })}, ${dream.title?.trim() || t('trends.nights.untitled')}`}
            hitSlop={0} style={[styles.star, { left: `${points[i].x / 4}%`, top: `${points[i].y / 4}%` }]}
            onPress={() => { setShown(null); setSelected(current); onOpenDream(dream); }}>
            <Svg width={28} height={28} pointerEvents="none">
              <Circle cx={14} cy={14} r={9} fill={skyInk.navy} stroke="#ffcf72" />
              <Path d="M14 1 Q15 13 24 14 Q15 15 14 27 Q13 15 4 14 Q13 13 14 1" fill="#ffdb7b" />
              <Circle cx={14} cy={14} r={2} fill={skyInk.ivory} />
            </Svg>
          </PressableScale>
        ))}
      </View>
      <Text style={styles.note} numberOfLines={2} accessibilityLiveRegion="polite">
        {replay ? `${formatDate(last.id, { day: 'numeric', month: 'short' })} · ${last.title?.trim() || t('trends.nights.untitled')}`
          : t('trends.print.touch')}
      </Text>
      <Story design={design} {...props} />
      {pages > 1 ? (
        <SkyPager paper id="trends.print.page" t={t} count={pages} index={current}
          select={i => { setShown(null); setSelected(i); }}
          label={`${formatNumber(start + 1)}–${formatNumber(start + entries.length)} / ${formatNumber(total)}`} />
      ) : null}
      <View style={[styles.actions, styles.bar]}>
        {!reduced && total > 1 ? (
          <PressableScale style={styles.action} accessibilityRole="button" testID="trends.print.replay"
            onPress={() => { setSelected(replay ? current : 0); setShown(replay ? null : 1); }}>
            <IconSymbol name={replay ? 'stop.fill' : 'arrow.clockwise'} size={16} color={skyInk.ochre} />
            <Text style={styles.link}>{t(replay ? 'trends.sky.replay.stop' : 'trends.voyage.trace')}</Text>
          </PressableScale>
        ) : null}
        {props.printOwner && isClosedMonth(page.month, props.today) ? <Edition book={book} page={page} t={t} /> : null}
      </View>
    </>
  );
}

function Year({ months, current, select, props }: {
  months: Month[]; current: number; select: (month: number) => void; props: PrintProps;
}) {
  const { album, printOwner, formatDate, t } = props;
  const year = new Date(current).getFullYear();
  // Only the selected year's thumbnails are mounted, even for long journals.
  const pages = useMemo(() => months.filter(m => new Date(m.month).getFullYear() === year).reverse().map(m => ({
    ...m, number: new Date(m.month).getMonth() + 1, design: album.design(m),
  })), [months, year, album]);
  const page = pages.find(p => p.month === current)!;
  const book = usePrintEditions(printOwner, year, t);
  const [compact, setCompact] = useState(false);
  const years = [...new Set(months.map(m => new Date(m.month).getFullYear()))].reverse();
  return (
    <>
      <Engraving key={current} page={page} book={book} props={props} />
      {months.length > 1 ? (
        <View style={styles.album} testID="trends.print.gallery">
          {years.length > 1 ? (
            <SkyPager paper id="trends.print.year" t={t} count={years.length} index={years.indexOf(year)}
              select={i => select(months.find(m => new Date(m.month).getFullYear() === years[i])!.month)}
              label={formatDate(current, { year: 'numeric' })} />
          ) : null}
          <View style={styles.tiles} accessibilityRole="tablist" accessibilityLabel={t('trends.voyage.print')}
            onLayout={e => setCompact(e.nativeEvent.layout.width < 6 * 44)}>
            {pages.map(p => (
              <PressableScale key={p.month} hitSlop={0} accessibilityRole="tab" testID={`trends.print.tile.${p.number}`}
                accessibilityState={{ selected: p.month === current }} aria-selected={p.month === current}
                accessibilityLabel={formatDate(p.month, { month: 'long', year: 'numeric' })}
                onPress={() => select(p.month)} style={[styles.tile, compact && styles.compact]}>
                <View style={[styles.mini, p.month === current && styles.active]}>
                  <View style={styles.picture}>
                    <PrintArtwork thumbnail design={p.design} edition={book.images[p.number]} />
                  </View>
                </View>
                <Text style={styles.short}>{formatDate(p.month, { month: 'short' })}</Text>
              </PressableScale>
            ))}
          </View>
        </View>
      ) : null}
    </>
  );
}

export function SkyMonthlyPrint(props: PrintProps) {
  const { album, formatDate, t } = props;
  const months = album.months();
  const [selected, select] = useState<number>();
  const index = Math.max(0, months.findIndex(m => m.month === selected));
  if (!months.length) return null;
  const current = months[index].month;
  return (
    <View testID="trends.print" style={styles.paper}>
      <View style={styles.inset}>
        <SkyPager paper id="trends.print.month" t={t} count={months.length} index={months.length - 1 - index}
          heading={t('trends.voyage.print')}
          select={i => select(months[months.length - 1 - i].month)}
          label={formatDate(current, { month: 'long', year: 'numeric' })} />
        <Year key={`${props.printOwner}:${new Date(current).getFullYear()}`} months={months} current={current} select={select} props={props} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  paper: { marginHorizontal: -14, padding: 8, backgroundColor: skyInk.paper, borderRadius: 24 },
  inset: { borderWidth: 1, borderColor: '#c4aa80', borderRadius: 18, alignItems: 'center', paddingVertical: 12, gap: 4 },
  title: { ...skyType.title, color: skyInk.navy, paddingHorizontal: 10 },
  total: { color: skyInk.ochre, fontSize: 16, lineHeight: 22, fontFamily: Fonts.lora.regularItalic, textAlign: 'center' },
  // Natively a height comes from the width before its cap: capped too, both stay square.
  print: { width: '100%', maxWidth: 310, maxHeight: 310, aspectRatio: 1 },
  widePrint: { maxWidth: 400, maxHeight: 400 },
  star: { position: 'absolute', marginTop: -22, marginLeft: -22, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  note: { ...skyType.caption, color: skyInk.navy, paddingHorizontal: 14, maxWidth: '100%' },
  emotion: { ...skyType.caption, fontFamily: Fonts.lora.regularItalic, color: skyInk.ochre, paddingHorizontal: 12 },
  story: { width: '100%', alignItems: 'center', gap: 2 },
  bar: { width: '100%' },
  edition: { width: '100%', alignItems: 'center', gap: 4 },
  actions: { maxWidth: '100%', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center' },
  action: { maxWidth: '100%', flexDirection: 'row', gap: 6, alignItems: 'center', minHeight: 44, paddingHorizontal: 9, justifyContent: 'center' },
  link: { ...skyType.hint, color: skyInk.ochre, flexShrink: 1 },
  album: { marginTop: 4, borderTopColor: '#c4aa80', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, width: '95%' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', rowGap: 6 },
  tile: { minWidth: 44, width: '16.66%', alignItems: 'center', gap: 3 },
  compact: { width: '33.33%' },
  mini: { width: '93%', maxWidth: 63, maxHeight: 63, aspectRatio: 1, padding: 2, borderWidth: 1.5, borderColor: 'transparent', borderRadius: 60 },
  active: { borderColor: skyInk.ochre },
  picture: { flex: 1, width: '100%' },
  short: { ...skyType.caption, fontSize: 12, color: skyInk.ochre },
});
