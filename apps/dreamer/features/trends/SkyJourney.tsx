import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View, type ViewInstance } from 'react-native';

import { getDreamIdentityKey } from '@/apps/dreamer/core/dream/identity';
import { getEmotionFamilyLabel } from '@/apps/dreamer/core/dream/labels';
import { constellationHref } from '@/apps/dreamer/features/atlas/model';
import { SymbolMedallion } from '@/apps/dreamer/features/journal/symbols/SymbolMedallion';
import { getSymbolIndex, readingSymbols, type SymbolIndex } from '@/apps/dreamer/features/symbols/links';
import { Fonts } from '@/shared/design/theme';
import { getNoctaliaPalette } from '@/shared/design/noctaliaPalette';
import { useTheme } from '@/shared/design/ThemeContext';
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

export function SkyJourney({ journal, language, today, printOwner, skyTitleInHeader, findPair, ...timeline }: JourneyProps) {
  const { sky, lit, reduced, onScreen = true, onOpenDream, onCaptureDream,
    period, t, formatDate, formatNumber, bringIntoView } = timeline;
  const { mode } = useTheme();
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
    <View testID="trends.section.sky" className="gap-3">
      {hasStars ? (
        <View accessibilityRole="tablist" accessibilityLabel={t('trends.section.sky')}
          className="flex-row gap-1 self-center rounded-2xl border border-line bg-ink-card p-1">
          {(['planet', 'map'] as const).map(view => {
            const selected = chart === (view === 'map');
            return (
              <PressableScale key={view} testID={`trends.voyage.${view}`} accessibilityRole="tab"
                accessibilityState={{ selected }} onPress={() => setChart(view === 'map')} hitSlop={0}
                className={`min-h-[44px] min-w-0 shrink justify-center rounded-xl px-3 ${selected ? 'bg-champagne-dim' : ''}`}>
                <Text className={`text-center font-sans-medium text-body-sm ${selected ? 'text-champagne-on' : 'text-ivory-muted'}`}>
                  {t(`trends.voyage.${view}`)}
                </Text>
              </PressableScale>
            );
          })}
        </View>
      ) : null}
      {map}
      <View style={[styles.column, { backgroundColor: mode === 'dark' ? skyInk.blue : getNoctaliaPalette(mode).raised }]}>
        {hasStars && !chart ? (
          <View testID="trends.voyage">
            <View style={styles.header} testID="trends.voyage.heading">
              {skyTitleInHeader || sky.page !== undefined ? <Text style={skyType.kicker}>{period}</Text> : null}
              {skyTitleInHeader ? null : <Text style={skyType.title} accessibilityRole="header">{t('trends.section.sky')}</Text>}
              <Text style={skyType.caption}>
                {t(reduced || world.stars.length === 1 ? 'trends.voyage.date_hint' : 'trends.voyage.orbit_hint')}
              </Text>
            </View>
            {!lit ? <View style={styles.placeholder} /> : (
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
        ) : null}
        <View ref={fold} collapsable={false} style={styles.fold}>
          <PressableScale accessibilityRole="button" onPress={() => setPrint(value => !value)}
            testID="trends.voyage.print" accessibilityState={{ expanded: print }} style={styles.cover}>
            <View style={styles.medal}>
              {cover ? <PrintArtwork thumbnail design={cover} /> : null}
            </View>
            <View style={styles.printLabel}>
              <Text style={styles.kicker}>{latest ? t('trends.voyage.cover', { month: formatDate(latest.month, { month: 'long', year: 'numeric' }) }) : t('trends.voyage.print')}</Text>
              <Text style={styles.headline}>{print ? t('trends.voyage.collapse') : cover ? t(`trends.print.title.${cover.headline}`) : ''}</Text>
            </View>
            <IconSymbol name={print ? 'chevron.up' : 'chevron.down'} size={18} color={skyInk.ochre} />
          </PressableScale>
          {print ? <SkyMonthlyPrint album={album} printOwner={printOwner} today={today} {...props} /> : null}
        </View>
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
  column: { borderRadius: 24, overflow: 'hidden', alignSelf: 'center', width: '100%', maxWidth: 520 },
  orbit: { backgroundColor: skyInk.blue, paddingBottom: 10 },
  thread: { marginHorizontal: 16, marginTop: 10, paddingVertical: 10, paddingHorizontal: 12, borderWidth: 1,
    borderRadius: 16, borderColor: skyInk.rule, flexDirection: 'row', gap: 12, alignItems: 'center' },
  threadLabel: { flex: 1, gap: 2 },
  symbol: { color: skyInk.ivory, fontFamily: Fonts.fraunces.medium, fontSize: 17, lineHeight: 22 },
  threadAction: { ...skyType.hint, textAlign: 'left' },
  header: { backgroundColor: skyInk.blue, paddingHorizontal: 14, gap: 5, paddingTop: 20, paddingBottom: 8 },
  fold: { marginHorizontal: 14, marginVertical: 14, gap: 8 },
  cover: { padding: 12, flexDirection: 'row', gap: 12, alignItems: 'center', borderRadius: 18, backgroundColor: skyInk.paper },
  medal: { width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: '#bd9564', overflow: 'hidden' },
  printLabel: { flex: 1, gap: 3 },
  kicker: { ...skyType.kicker, color: skyInk.ochre, textAlign: 'left', letterSpacing: 0.9 },
  headline: { color: skyInk.navy, fontFamily: Fonts.fraunces.medium, fontSize: 17, lineHeight: 22 },
  placeholder: { width: '100%', maxWidth: 440, aspectRatio: 1.25, marginBottom: 64, backgroundColor: skyInk.blue },
  choices: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', paddingHorizontal: 12, gap: 6, marginTop: 8 },
  limit: { ...skyType.caption, marginTop: 8, paddingHorizontal: 12 },
  chip: { maxWidth: '100%', paddingHorizontal: 9, minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center',
    borderRadius: 26, borderWidth: 1, borderColor: skyInk.rule },
  selected: { backgroundColor: 'rgba(255,215,164,0.1)', borderColor: skyInk.gold },
});
