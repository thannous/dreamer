import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { getEmotionFamilyLabel } from '@/apps/dreamer/core/dream/labels';
import { Fonts } from '@/shared/design/theme';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { PressableScale } from '@/shared/ui/motion';
import { TrendsSky } from './TrendsSky';
import { SkyAuroras } from './SkyAuroras';
import { skyInk, skyType } from './SkyControls';
import { SkyMonthlyPrint, type PrintGallery } from './SkyMonthlyPrint';
import { createPrintAlbum } from './monthlyPrint';
import { SkyPassages } from './SkyPassages';
import { SkyPlanetarium } from './SkyPlanetarium';
import { skyWorlds, type SkyText } from './skyWorlds';
import { SkyPreviewOpen, useSkyVisible } from './useSkyVisible';

const SCENES = ['orbit', 'passages', 'aurora'] as const;
type Scene = typeof SCENES[number];
type JourneyProps = React.ComponentProps<typeof TrendsSky> & PrintGallery;
type NightProps = SkyText & Pick<JourneyProps, 'sky' | 'lit' | 'period' | 'reduced' | 'onOpenDream'> & {
  moving: boolean;
  scene: Scene;
  setScene: (scene: Scene) => void;
  choice?: string;
  setChoice: (choice: string) => void;
};

function NightScene({ sky, period, lit, moving, reduced, onOpenDream, t, formatDate, formatNumber,
  scene, setScene, choice, setChoice }: NightProps) {
  const worlds = useMemo(() => skyWorlds(sky, t('trends.period.all'), id => getEmotionFamilyLabel(id, t) ?? id), [sky, t]);
  const planet = Math.max(0, worlds.findIndex(world => world.id === choice));
  const world = worlds[planet];
  const props = { t, formatDate, formatNumber, moving, reduced, onOpenDream, world };
  const title = scene === 'orbit' ? t('trends.section.sky')
    : world.id === 'all' ? t(`trends.voyage.${scene}_title`) : world.label;
  const scenes = sky.stars.length < 2 ? SCENES.filter(name => name !== 'passages') : SCENES;

  return (
    <View style={styles.night} testID="trends.voyage">
      {scene === 'passages' ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Image source={require('@/assets/images/onboarding-reverie-background.webp')} contentFit="cover"
            accessible={false} style={StyleSheet.absoluteFill} />
          <LinearGradient style={StyleSheet.absoluteFill} colors={['rgba(5,7,23,0.94)', 'rgba(20,14,39,0.29)', skyInk.blue, skyInk.blue]}
            locations={[0, 0.41, 0.76, 1]} />
        </View>
      ) : null}
      <View style={styles.header}>
        <Text style={skyType.kicker}>{scene === 'orbit' ? period : t('trends.section.sky')}</Text>
        <Text style={skyType.title} accessibilityRole="header">{title}</Text>
      </View>
      <View style={styles.switch} accessibilityRole="radiogroup" accessibilityLabel={t('trends.section.sky')}>
        {scenes.map(name => (
          <PressableScale key={name} testID={`trends.voyage.${name}`} accessibilityRole="radio"
            accessibilityState={{ checked: scene === name }} onPress={() => setScene(name)}
            hitSlop={0} style={[styles.tab, name === scene && styles.active]}>
            <Text style={[styles.tabText, name === scene && styles.chosen]}>{t(`trends.voyage.${name}`)}</Text>
          </PressableScale>
        ))}
      </View>
      {/* Mount media only once the sky enters the viewport. Keep a stable footprint until then. */}
      {!lit ? <View style={styles.placeholder} /> : scene === 'orbit' ? (
        <SkyPlanetarium key={world.id} planet={planet} {...props} />
      ) : scene === 'passages' ? (
        <SkyPassages key={world.id} {...props} />
      ) : <SkyAuroras key={world.id} {...props} />}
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
    </View>
  );
}

/** The monthly edition is independent of the rolling window. The full dated chart stays available. */
export function SkyJourney({ journal, language, today, printOwner, ...timeline }: JourneyProps) {
  const { sky, lit, reduced, onScreen = true, onOpenDream, onCaptureDream,
    period, t, formatDate, formatNumber, bringIntoView } = timeline;
  const [print, setPrint] = useState(false);
  const album = useMemo(() => createPrintAlbum(journal, language), [journal, language]);
  const [chart, setChart] = useState(false);
  const [scene, setScene] = useState<Scene>('orbit');
  const [choice, setChoice] = useState<string>();
  const covered = React.useContext(SkyPreviewOpen);
  const enabled = lit && onScreen && !covered && !reduced;
  // The planetarium observes the rotating area itself. Its heading and controls may remain on screen.
  const orbit = !print && (scene === 'orbit' || (scene === 'passages' && sky.stars.length < 2));
  const { ref, visible, onLayout } = useSkyVisible(enabled && !orbit);
  const moving = orbit ? enabled : visible;
  const props = { t, formatDate, formatNumber, moving, reduced, onOpenDream };
  const hasStars = sky.stars.length > 0;
  const lastPrint = useRef(print);
  useEffect(() => {
    if (lastPrint.current === print) return;
    lastPrint.current = print;
    if (ref.current) bringIntoView?.(ref.current, () => {});
  }, [bringIntoView, print, ref]);
  return (
    <View testID="trends.section.sky" className="gap-3">
      <View ref={ref} onLayout={onLayout} collapsable={false}>
        {print ? <SkyMonthlyPrint album={album} printOwner={printOwner} today={today} {...props} /> : hasStars ? (
          <NightScene key={`${sky.start}:${sky.end}:${sky.stars.at(-1)?.dream.id}`} sky={sky} lit={lit} period={period}
            scene={sky.stars.length < 2 && scene === 'passages' ? 'orbit' : scene} setScene={setScene}
            choice={choice} setChoice={setChoice} {...props} />
        ) : null}
      </View>
      <View className="flex-row flex-wrap items-center justify-center gap-x-5">
        <PressableScale accessibilityRole="button" onPress={() => setPrint(value => !value)}
          testID="trends.voyage.print" accessibilityState={{ expanded: print }} className="min-h-[44px] flex-row items-center gap-1">
          <Text className="text-body-sm font-sans-medium text-champagne-on">
            {t(print && hasStars ? 'trends.voyage.back' : 'trends.voyage.print')}
          </Text>
          {!hasStars ? <IconSymbol name={print ? 'chevron.up' : 'chevron.down'} size={14} color={skyInk.ochre} /> : null}
        </PressableScale>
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
  night: { paddingTop: 22, paddingBottom: 15, backgroundColor: skyInk.blue, borderRadius: 24, overflow: 'hidden' },
  header: { paddingHorizontal: 14, gap: 5, marginBottom: 14 },
  switch: { marginHorizontal: 12, marginBottom: 6, borderWidth: 1, borderColor: skyInk.rule, padding: 3, borderRadius: 26,
    flexDirection: 'row', flexWrap: 'wrap', backgroundColor: skyInk.glass, justifyContent: 'center' },
  tab: { flexGrow: 1, paddingHorizontal: 7, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  tabText: { color: skyInk.ivory, fontFamily: Fonts.outfit.medium, fontSize: 14, lineHeight: 19 },
  active: { backgroundColor: skyInk.gold },
  chosen: { color: skyInk.navy },
  placeholder: { width: '100%', maxWidth: 440, aspectRatio: 1.25, marginBottom: 64 },
  choices: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', paddingHorizontal: 12, gap: 6, marginTop: 8 },
  limit: { ...skyType.caption, marginTop: 8, paddingHorizontal: 12 },
  chip: { maxWidth: '100%', paddingHorizontal: 9, minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center',
    borderRadius: 26, borderWidth: 1, borderColor: skyInk.rule },
  selected: { backgroundColor: 'rgba(255,215,164,0.1)', borderColor: skyInk.gold },
});
