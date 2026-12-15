import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View, type ViewInstance } from 'react-native';

import { getEmotionFamilyLabel } from '@/apps/dreamer/core/dream/labels';
import { Fonts } from '@/shared/design/theme';
import { getNoctaliaPalette } from '@/shared/design/noctaliaPalette';
import { useTheme } from '@/shared/design/ThemeContext';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { PressableScale } from '@/shared/ui/motion';
import { TrendsSky } from './TrendsSky';
import { SkyAuroras } from './SkyAuroras';
import { skyInk, skyType, type SkyScene } from './SkyControls';
import { PrintArtwork } from './PrintArtwork';
import { SkyMonthlyPrint, type PrintGallery } from './SkyMonthlyPrint';
import { createPrintAlbum } from './monthlyPrint';
import { SkyPassages } from './SkyPassages';
import { SkyPlanetarium } from './SkyPlanetarium';
import { skyWorlds } from './skyWorlds';
import { SkyPreviewOpen } from './useSkyVisible';

type JourneyProps = React.ComponentProps<typeof TrendsSky> & PrintGallery;
type NightProps = Omit<SkyScene, 'selected' | 'select' | 'replay'> & {
  planet: number;
  children: React.ReactNode;
};

/** The date belongs to the whole selection, including when a dream has no identified emotion. */
function NightColumn({ planet, children, ...scene }: NightProps) {
  const { stars } = scene.world;
  const [focus, setFocus] = useState<{ id: number; replay: boolean }>();
  const select = useCallback((id: number, replay = false) => setFocus({ id, replay }), []);
  const selected = (stars.find(star => star.dream.id === focus?.id) ?? stars[stars.length - 1]).dream;
  const props = { ...scene, selected, select, replay: focus?.id === selected.id && focus.replay };
  return (
    <>
      <View style={styles.orbit}>
        <SkyPlanetarium planet={planet} {...props} />
        {children}
      </View>
      {stars.length > 1 ? <SkyPassages {...props} /> : null}
      <SkyAuroras {...props} />
    </>
  );
}

export function SkyJourney({ journal, language, today, printOwner, ...timeline }: JourneyProps) {
  const { sky, lit, reduced, onScreen = true, onOpenDream, onCaptureDream,
    period, t, formatDate, formatNumber, bringIntoView } = timeline;
  const { mode } = useTheme();
  const [choice, setChoice] = useState<string>();
  const worlds = useMemo(() => skyWorlds(sky, t('trends.period.all'), id => getEmotionFamilyLabel(id, t) ?? id), [sky, t]);
  const planet = Math.max(0, worlds.findIndex(world => world.id === choice));
  const world = worlds[planet];
  const [chart, setChart] = useState(() => Boolean(timeline.firstNights || (timeline.focusIndex ?? -1) >= 0));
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
  return (
    <View testID="trends.section.sky" className="gap-3">
      <View style={[styles.column, { backgroundColor: mode === 'dark' ? skyInk.blue : getNoctaliaPalette(mode).raised }]}>
        {hasStars ? (
          <View testID="trends.voyage">
            <View style={styles.header} testID="trends.voyage.heading">
              <Text style={skyType.kicker}>{period}</Text>
              <Text style={skyType.title} accessibilityRole="header">{t('trends.section.sky')}</Text>
            </View>
            {!lit ? <View style={styles.placeholder} /> : (
              <NightColumn key={`${sky.start}:${sky.end}:${world.id}`} world={world} planet={planet} {...props}>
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
      <View className="flex-row flex-wrap items-center justify-center gap-x-5">
        {hasStars ? (
          <PressableScale accessibilityRole="button" accessibilityState={{ expanded: chart }}
            testID="trends.voyage.map" onPress={() => setChart(value => !value)}
            className="min-h-[44px] flex-row items-center gap-1">
            <Text className="text-body-sm font-sans-medium text-champagne-on">{t('trends.voyage.map')}</Text>
            <IconSymbol name={chart ? 'chevron.up' : 'chevron.down'} size={14} color={skyInk.ochre} />
          </PressableScale>
        ) : null}
        {(!hasStars || !chart) && !sky.todayNoted ? (
          <PressableScale accessibilityRole="button" accessibilityLabel={t('trends.sky.legend.next_label')}
            testID="trends.voyage.capture" onPress={onCaptureDream} className="min-h-[44px] justify-center">
            <Text className="text-body-sm font-sans-medium text-champagne-on">{t('trends.sky.legend.next')}</Text>
          </PressableScale>
        ) : null}
      </View>
      {hasStars && chart ? <TrendsSky {...timeline} onScreen={onScreen && !covered} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  column: { borderRadius: 24, overflow: 'hidden', alignSelf: 'center', width: '100%', maxWidth: 520 },
  orbit: { backgroundColor: skyInk.blue, paddingBottom: 10 },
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
