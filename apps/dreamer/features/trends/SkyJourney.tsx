import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View, type ViewInstance } from 'react-native';

import { getDreamIdentityKey } from '@/apps/dreamer/core/dream/identity';
import { getEmotionFamilyLabel } from '@/apps/dreamer/core/dream/labels';
import { constellationHref } from '@/apps/dreamer/features/atlas/model';
import { SymbolMedallion } from '@/apps/dreamer/features/journal/symbols/SymbolMedallion';
import { getSymbolIndex, readingSymbols, type SymbolIndex } from '@/apps/dreamer/features/symbols/links';
import { Fonts } from '@/shared/design/theme';
import { JournalPaintingEdge } from '@/apps/dreamer/features/journal/ui/JournalPaintingEdge';
import { journalAppearance } from '@/apps/dreamer/features/journal/ui/journalAppearance';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { isTabletWindow } from '@/shared/design/layout';
import { useTheme } from '@/shared/design/ThemeContext';
import { useWideConstrainedLayout } from '@/shared/ui/ScreenContainer';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { PressableScale } from '@/shared/ui/motion';
import { TrendsSky } from './TrendsSky';
import { skyInk, skyType, type SkyScene } from './SkyControls';
import { PrintArtwork } from './PrintArtwork';
import { SkyMonthlyPrint, type PrintGallery } from './SkyMonthlyPrint';
import { createPrintAlbum } from './monthlyPrint';
import { SkyPlanetarium } from './SkyPlanetarium';
import type { SkyPair } from './skyPair';
import { skyWorlds } from './skyWorlds';
import { SkyPreviewOpen } from './useSkyVisible';

type JourneyProps = Omit<React.ComponentProps<typeof TrendsSky>, 'pair'> & PrintGallery & {
  skyTitleInHeader?: boolean;
  findPair?: () => SkyPair | null;
};
type NightProps = Omit<SkyScene, 'selected' | 'select'> & {
  planet: number;
  symbols: SymbolIndex;
  arrival?: string;
  children: React.ReactNode;
};

/** The date belongs to the whole selection, including when a dream has no identified emotion. */
function NightColumn({ planet, symbols, arrival, children, ...scene }: NightProps) {
  const { stars } = scene.world;
  const [focus, setFocus] = useState<string>();
  const select = useCallback<SkyScene['select']>(dream => setFocus(getDreamIdentityKey(dream)), []);
  const star = stars.find(star => getDreamIdentityKey(star.dream) === (focus ?? arrival)) ?? stars[stars.length - 1];
  const selected = star.dream;
  // Follow the chosen world, otherwise surface the strongest thread in this particular reading.
  const symbol = useMemo(() => {
    if (!star.analyzed) return undefined;
    const linked = readingSymbols(selected.symbols, symbols).flatMap(entry => entry.linked ? [entry.linked] : []);
    return linked.find(entry => entry.linkKey === scene.world.id)
      ?? linked.sort((a, b) => b.appearances.length - a.appearances.length)[0];
  }, [scene.world.id, selected, star.analyzed, symbols]);
  const thread = symbol && (symbol.appearances.length === 1 ? scene.t('trends.voyage.first_symbol')
    : scene.t('trends.voyage.thread', { count: scene.formatNumber(symbol.appearances.length) }));
  return (
    <View style={styles.orbit}>
      <SkyPlanetarium planet={planet} {...scene} selected={selected} select={select} />
      {children}
      {symbol ? (
        <PressableScale testID="trends.voyage.atlas" accessibilityRole="link"
          accessibilityLabel={`${symbol.name}. ${thread}`}
          onPress={() => router.push(constellationHref(symbol.linkKey, getDreamIdentityKey(selected)))}
          style={styles.thread}>
          <SymbolMedallion symbol={symbol} size={38} />
          <View style={styles.threadLabel}>
            <Text numberOfLines={2} style={styles.symbol}>{symbol.name}</Text>
            <Text style={styles.threadAction}>{thread}</Text>
          </View>
          <IconSymbol name="chevron.right" size={16} color={skyInk.gold} />
        </PressableScale>
      ) : null}
    </View>
  );
}

// Only use the centre of the watercolour. The corners must be clear before the orbit begins.
function SkyEdge({ paper, bottom = false }: { paper: ReturnType<typeof journalAppearance>; bottom?: boolean }) {
  return (
    <LinearGradient pointerEvents="none" accessible={false}
      colors={paper.light ? [paper.paper, '#a091a1', '#383952', skyInk.blue] : [paper.paper, skyInk.blue]}
      start={{ x: 0, y: bottom ? 1 : 0 }} end={{ x: 0, y: bottom ? 0 : 1 }}
      style={{ height: paper.light ? 76 : 16, overflow: 'hidden' }}>
      {paper.light ? (
        <View style={[styles.edge, bottom ? { bottom: 0 } : { top: 0 }]}>
          <JournalPaintingEdge paper={paper.paper} wash />
        </View>
      ) : null}
    </LinearGradient>
  );
}

export function SkyJourney(journey: JourneyProps) {
  const { journal, language, today, printOwner, skyTitleInHeader, findPair, ...timeline } = journey;
  // Not read from `timeline`: React Compiler takes a rest object for one that may change
  // later, cannot keep the memos below, and leaves the whole component uncompiled.
  const { sky, lit, reduced, onScreen = true, onOpenDream, onCaptureDream,
    period, t, formatDate, formatNumber, bringIntoView } = journey;
  const { mode, ambience } = useTheme();
  const paper = journalAppearance(mode, ambience);
  const inset = useWideConstrainedLayout();
  const { width, height } = useContentWindow();
  const tablet = isTabletWindow(width, height);
  const [choice, setChoice] = useState<string>();
  const worlds = useMemo(() => skyWorlds(sky, t('trends.period.all'), id => getEmotionFamilyLabel(id, t) ?? id), [sky, t]);
  const arrival = sky.stars[timeline.focusIndex ?? -1]?.dream;
  const arrivalKey = arrival && getDreamIdentityKey(arrival);
  const initialWorld = arrival && worlds.find(world => world.stars.some(star => star.dream === arrival));
  const planet = Math.max(0, worlds.findIndex(world => world.id === (choice ?? initialWorld?.id)));
  const symbols = useMemo(() => getSymbolIndex(journal, language), [journal, language]);
  const world = worlds[planet];
  // Arrivals target a specific star. All other visits start in the planetarium.
  const [chart, setChart] = useState(Boolean(timeline.firstDream || arrival));
  // Only the map shows a pair. The planetarium need not search through transcripts.
  const pair = useMemo(() => chart ? findPair?.() : null, [chart, findPair]);
  const [print, setPrint] = useState(false);
  const covered = React.useContext(SkyPreviewOpen);
  const moving = lit && onScreen && !covered && !reduced;
  const props = { t, formatDate, formatNumber, moving, reduced, onOpenDream };
  const hasStars = sky.stars.length > 0;
  // A quiet rolling period still has access to the latest calendar print.
  const album = useMemo(() => createPrintAlbum(journal, language), [journal, language]);
  const latest = lit || print ? album.months()[0] : undefined;
  const cover = latest && album.design(latest);
  const fold = useRef<ViewInstance>(null);
  const lastPrint = useRef(print);
  useEffect(() => {
    if (lastPrint.current === print) return;
    lastPrint.current = print;
    if (fold.current) bringIntoView?.(fold.current, () => {});
  }, [bringIntoView, print]);
  const map = hasStars && chart ? <TrendsSky {...timeline} pair={pair} onScreen={onScreen && !covered} /> : null;
  return (
    // The canvas spans the page. Keep labels inset within that same width.
    <View testID="trends.section.sky" className="-mx-5 gap-3 px-5">
      {hasStars && !skyTitleInHeader ? (
        <Text accessibilityRole="header" className="text-center font-display text-[27px] leading-[34px]"
          style={{ color: paper.title }}>{t('trends.section.sky')}</Text>
      ) : null}
      {hasStars ? (
        <View accessibilityRole="tablist" accessibilityLabel={t('trends.section.sky')}
          className="flex-row gap-4 self-center">
          {(['planet', 'map'] as const).map(view => {
            const selected = chart === (view === 'map');
            return (
              <PressableScale key={view} testID={`trends.voyage.${view}`} accessibilityRole="tab"
                accessibilityState={{ selected }} onPress={() => setChart(view === 'map')} hitSlop={0}
                className="min-h-[44px] min-w-0 shrink justify-center px-2"
                style={{ borderBottomWidth: 2, borderBottomColor: selected ? paper.accent : 'transparent' }}>
                <Text className="text-center font-sans-medium text-body-sm"
                  style={{ color: selected ? paper.accent : paper.secondary }}>
                  {t(`trends.voyage.${view}`)}
                </Text>
              </PressableScale>
            );
          })}
        </View>
      ) : null}
      {map}
      {hasStars && !chart ? (
        <View testID="trends.voyage">
          <View style={styles.header} testID="trends.voyage.heading">
            {skyTitleInHeader || sky.page !== undefined ? (
              <Text style={[skyType.kicker, { color: paper.accent }]}>{period}</Text>
            ) : null}
            <Text className="text-center font-sans text-body-sm leading-[21px]" style={{ color: paper.secondary }}>
              {t(reduced || world.stars.length === 1 ? 'trends.voyage.date_hint' : 'trends.voyage.orbit_hint')}
            </Text>
          </View>
          {/* On a tablet the night is a painting on the page, not a band across it. */}
          <View className={tablet ? 'w-full max-w-[760px] self-center' : '-mx-5'}>
            <SkyEdge paper={paper} />
            <View style={[styles.night, inset && styles.inset]}>
              {!lit ? (
                <View style={[styles.placeholder, tablet && styles.widePlaceholder]} />
              ) : (
                <NightColumn key={`${sky.start}:${sky.end}:${world.id}:${arrivalKey}`} world={world}
                  planet={planet} symbols={symbols} arrival={arrivalKey} {...props}>
                  {worlds.length > 1 ? (
                    <View style={styles.choices}>
                      {worlds.map((option, i) => (
                        <PressableScale key={option.id} accessibilityRole="button" testID={`trends.world.${i}`}
                          accessibilityState={{ selected: world === option }} onPress={() => setChoice(option.id)} hitSlop={0}
                          style={[styles.chip, world === option && styles.selected]}>
                          <Text numberOfLines={2} style={world === option ? skyType.hint : skyType.caption}>
                            {option.label}{option.id !== 'all' ? ` · ${formatNumber(option.stars.length)}` : ''}
                          </Text>
                        </PressableScale>
                      ))}
                    </View>
                  ) : null}
                  {sky.total > sky.stars.length ? (
                    <Text style={styles.limit}>{t('trends.sky.basis_capped', {
                      shown: formatNumber(sky.stars.length), count: formatNumber(sky.total),
                    })}</Text>
                  ) : null}
                </NightColumn>
              )}
            </View>
            <SkyEdge paper={paper} bottom />
            {inset ? [false, true].map(right => (
              <LinearGradient key={right ? 'right' : 'left'} pointerEvents="none"
                colors={[paper.paper, paper.paper + '00']}
                start={{ x: right ? 1 : 0, y: 0 }} end={{ x: right ? 0 : 1, y: 0 }}
                style={[styles.side, right ? { right: 0 } : { left: 0 }]} />
            )) : null}
          </View>
        </View>
      ) : null}
      <View ref={fold} collapsable={false} style={styles.fold}>
        <PressableScale accessibilityRole="button" onPress={() => setPrint(value => !value)}
          testID="trends.voyage.print" accessibilityState={{ expanded: print }} style={styles.cover}>
          <View style={styles.medal}>
            {cover ? <PrintArtwork thumbnail design={cover} /> : null}
          </View>
          <View style={styles.printLabel}>
            <Text style={[styles.kicker, { color: paper.accent }]}>{latest ? t('trends.voyage.cover', { month: formatDate(latest.month, { month: 'long', year: 'numeric' }) }) : t('trends.voyage.print')}</Text>
            <Text style={[styles.headline, { color: paper.title }]}>{print ? t('trends.voyage.collapse') : cover ? t(`trends.print.title.${cover.headline}`) : ''}</Text>
          </View>
          <IconSymbol name={print ? 'chevron.up' : 'chevron.down'} size={18} color={paper.accent} />
        </PressableScale>
        {print ? <SkyMonthlyPrint album={album} printOwner={printOwner} today={today} {...props} /> : null}
      </View>
      {(!hasStars || !chart) && !sky.todayNoted ? (
        <PressableScale accessibilityRole="button" accessibilityLabel={t('trends.sky.legend.next_label')}
          testID="trends.voyage.capture" onPress={onCaptureDream} className="min-h-[44px] self-center justify-center">
          <Text className="text-body-sm font-sans-medium text-champagne-on">{t('trends.sky.legend.next')}</Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  edge: { position: 'absolute', left: '-46%', right: '-46%', height: '310%' },
  side: { position: 'absolute', top: 0, bottom: 0, width: '10%' },
  inset: { paddingHorizontal: '10%' },
  night: { backgroundColor: skyInk.blue, alignItems: 'center' },
  orbit: { width: '100%', maxWidth: 520, paddingBottom: 10, paddingHorizontal: 8 },
  thread: { marginHorizontal: 16, marginTop: 10, paddingVertical: 10, paddingHorizontal: 12, borderWidth: 1,
    borderRadius: 16, borderColor: skyInk.rule, flexDirection: 'row', gap: 12, alignItems: 'center' },
  threadLabel: { flex: 1, gap: 2 },
  symbol: { color: skyInk.ivory, fontFamily: Fonts.fraunces.medium, fontSize: 17, lineHeight: 22 },
  threadAction: { ...skyType.hint, textAlign: 'left' },
  header: { alignSelf: 'center', maxWidth: 348, gap: 5, paddingBottom: 8 },
  fold: { width: '100%', maxWidth: 520, alignSelf: 'center', gap: 12 },
  cover: { paddingVertical: 10, flexDirection: 'row', gap: 16, alignItems: 'center' },
  medal: { width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: '#bd9564', overflow: 'hidden' },
  printLabel: { flex: 1, gap: 3 },
  kicker: { ...skyType.kicker, textAlign: 'left', letterSpacing: 0.9 },
  headline: { fontFamily: Fonts.fraunces.medium, fontSize: 17, lineHeight: 22 },
  placeholder: { width: '100%', maxWidth: 440, maxHeight: 352, aspectRatio: 1.25, marginBottom: 64, backgroundColor: skyInk.blue },
  widePlaceholder: { maxWidth: 520, maxHeight: 416 },
  choices: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', paddingHorizontal: 12, gap: 6, marginTop: 8 },
  limit: { ...skyType.caption, marginTop: 8, paddingHorizontal: 12 },
  chip: { maxWidth: '100%', paddingHorizontal: 9, minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center',
    borderRadius: 26, borderWidth: 1, borderColor: skyInk.rule },
  selected: { backgroundColor: 'rgba(255,215,164,0.1)', borderColor: skyInk.gold },
});
