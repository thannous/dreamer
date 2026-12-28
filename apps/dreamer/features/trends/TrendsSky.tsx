import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type AccessibilityActionEvent,
  type StyleProp,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';
import Animated, { type CSSStyle } from 'react-native-reanimated';

import { EASE } from '@/shared/ui/motion/motion';
import Svg from 'react-native-svg';
import { getBornStar, latestSkyFullMoon, MAX_SKY_STARS, planSkyReplay, type DreamSky } from '@/apps/dreamer/features/trends/sky';
import { getDreamTypeLabel, getEmotionFamilyLabel } from '@/apps/dreamer/core/dream/labels';
import { getDreamIdentityKey } from '@/apps/dreamer/core/dream/identity';
import { PressableScale } from '@/shared/ui/motion';
import { isFullMoonDream } from '@/apps/dreamer/core/dream/fullMoon';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { isTabletWindow } from '@/shared/design/layout';
import type { DreamAnalysis, DreamType } from '@/apps/dreamer/core/types';

import { DreamSkyBackdrop, getSkyHeight, SKY_PALETTE } from './DreamSkyBackdrop';
import { ConstellationThread } from './ConstellationThread';
import { pairInConstellation, type SkyPair } from './skyPair';
import { TrendsSectionHead } from './TrendsSectionHead';
import { TrendsSkyActions } from './TrendsSkyActions';
import { SKY_CONNECTION_DELAY, TrendsSkyArrival } from './TrendsSkyArrival';
import { TrendsSkyChips } from './TrendsSkyChips';
import { TrendsSkyFacetChips, TrendsSkyLenses } from './TrendsSkyLens';
import { ConstellationLayer, INSET_X, placeStars, settleNext, StarField } from './TrendsSkyField';
import { TrendsSkyAxis, TrendsSkyLegend } from './TrendsSkyLegend';
import { IGNITION_MS, TrendsSkyIgnition } from './TrendsSkyIgnition';
import { TrendsSkyNext, type CaptionSize } from './TrendsSkyNext';
import { TrendsSkyPoster } from './TrendsSkyPoster';
import { moonMarksFit, railFits, TrendsSkyMoonMarks, TrendsSkyRail } from './TrendsSkyRail';
import { tellConstellation, TrendsSkyStory } from './TrendsSkyStory';
import { starIdentity } from './starCrystal';
import { useSkyLens } from './useSkyLens';
import { useSkyReplay } from './useSkyReplay';
import { useStarTouch } from './useStarTouch';
import { useSkyShare } from './useSkyShare';

type Translate = (key: string, params?: Record<string, string | number>) => string;
type FormatDate = (value: Date | number, options?: Intl.DateTimeFormatOptions) => string;

/** The other constellations stay faintly drawn behind the chosen one. */
const DIMMED = 0.16;
/** TalkBack steps and opens through these; VoiceOver through the adjustable trait and its tap. */
const READER_ACTIONS = [{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }];
/** The ring around the star a screen reader or the keyboard is on. */
const RING = 30;
const LONG: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long' };

/**
 * The period's dreams as a night sky: each dream a star, set across by when it was noted,
 * and each symbol that came back a constellation through its dreams, oldest to newest.
 * One constellation is drawn bright at a time; its chip below chooses it. A tap on a star
 * reopens its dream. Only the distant horizon drifts, so a lit star always meets its touch target.
 *
 * A screen reader meets the sky as one element with its count, which steps through its
 * dreams one at a time from the newest, naming each, and opens the one it is on. On the
 * web the keyboard does the same with the arrows and Enter. A ring shows the star then.
 *
 * A lens reads the sky otherwise: by the emotions or the kinds of its dreams, a chosen one
 * lighting its dreams' stars and dimming the rest, without a thread.
 *
 * Under it, the period can be replayed on the sky, its nights lighting in order, and the
 * sky shared as a poster: both as the symbols draw it.
 */
export function TrendsSky({
  sky, lit, onScreen = true, reduced, t, formatNumber, formatDate,
  onOpenDream, onOpenUnanalyzed, onOpenSymbol, onOpenType, nameOfSymbol, onCaptureDream, onOpenMoonLetter,
  period, periodUnread, analysisHint, bringIntoView, firstDream = false, firstNights = false, focusIndex = -1, pair, onReadTogether, onChangePage,
}: {
  sky: DreamSky;
  /** The section is on screen: the sky lights then, not out of sight. */
  lit: boolean;
  /** The screen is in front: a star born meanwhile lights once it is back. */
  onScreen?: boolean;
  reduced: boolean;
  t: Translate;
  formatNumber: (value: number) => string;
  formatDate: FormatDate;
  onOpenDream: (dream: DreamAnalysis) => void;
  firstNights?: boolean;
  firstDream?: boolean;
  periodUnread?: number;
  analysisHint?: React.ReactNode;
  /** Star chosen at the seal. Opening a preview still requires a deliberate tap. */
  focusIndex?: number;
  pair?: SkyPair | null;
  onReadTogether?: (first: DreamAnalysis, second: DreamAnalysis) => void;
  onChangePage?: (page: number) => void;
  /** The journal on the period's dreams still to analyze. */
  onOpenUnanalyzed: () => void;
  /** A symbol's page, by its link key. */
  onOpenSymbol: (linkKey: string) => void;
  /** The period's analyzed dreams of a type, in the journal. */
  onOpenType?: (type: DreamType) => void;
  /** A symbol's name by its link key, for the one a constellation keeps company with. */
  nameOfSymbol: (linkKey: string) => string | undefined;
  /** Noting tonight's dream: today's empty star and its legend lead there. */
  onCaptureDream: () => void;
  /** The letter of a full moon the sky spans, by its moment; without it, no letter is offered. */
  onOpenMoonLetter?: (fullMoonAt: number) => void;
  /** The period as the screen names it, for the shared poster; without it, the sky is not shared. */
  period?: string;
  /** Reveal a specific star immediately, or settle the canvas before a replay. */
  bringIntoView?: (canvas: ViewInstance, then: () => void, starY?: number) => void;
}) {
  const window = useContentWindow();
  const [width, setWidth] = useState(0);
  // The page's own width until the sky is measured, so what follows it does not jump.
  const height = getSkyHeight(width || window.width - 48, window);
  // Unset, the constellation that returns most leads; null, every one is drawn alike.
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const { stars, constellations } = sky;
  const page = sky.page ?? 0;
  const pageTitle = sky.page === undefined ? null : t('trends.sky.page', {
    page: formatNumber(page + 1), total: formatNumber(Math.ceil(sky.total / MAX_SKY_STARS)),
  });
  const lead = focusIndex >= 0 ? constellations.find(group => group.stars.includes(focusIndex)) : constellations[0];
  const selected = chosen === null ? null
    : constellations.find(({ symbol }) => symbol.linkKey === chosen)?.symbol.linkKey
      ?? lead?.symbol.linkKey ?? null;
  const chosenOne = constellations.find(({ symbol }) => symbol.linkKey === selected);

  const right = Math.max(INSET_X, width - INSET_X);
  const railShown = !firstNights && width > 0 && railFits(sky.nights, INSET_X, right);
  const [captionSize, setCaptionSize] = useState<CaptionSize | null>(null);
  const measureCaption = useCallback((size: CaptionSize) => setCaptionSize((known) => (
    known?.width === size.width && known.height === size.height ? known : size)), []);
  const { placed, next: waiting } = useMemo(() => placeStars(sky, width, true, firstNights, height), [firstNights, height, sky, width]);
  const settled = useMemo(() => (waiting && captionSize ? settleNext(waiting, placed, captionSize, width, height) : null),
    [captionSize, height, placed, waiting, width]);
  const next = settled?.next ?? waiting;
  const arrival = placed[focusIndex];

  // The period replayed: the stars light oldest to newest, the rail sweeping along under them.
  const plan = useMemo(() => planSkyReplay(stars, sky.nights), [sky.nights, stars]);
  const replay = useSkyReplay(plan, { active: lit && onScreen && !reduced, haptics: Platform.OS !== 'web' });
  const { playing, stop: stopReplay, start: startReplay } = replay;
  const explore = useSkyLens(sky, { t, formatNumber, formatDate, onOpenType, onChange: stopReplay });
  const symbolsLens = explore.lens === 'symbols';
  const { chooseLens } = explore;
  const spark = playing && replay.shown > 0 && width > 0 ? placed[replay.shown - 1] : undefined;
  const canvas = useRef<ViewInstance>(null);
  const hasArrived = useRef(false);
  useEffect(() => {
    if (hasArrived.current || !onScreen || !arrival || !width || !canvas.current || !bringIntoView) return;
    hasArrived.current = true;
    bringIntoView(canvas.current, () => {}, arrival.y);
  }, [arrival, bringIntoView, onScreen, width]);
  const toggleReplay = useCallback(() => {
    if (playing) {
      stopReplay();
      return;
    }
    // A replay lights the sky as the symbols draw it.
    chooseLens('symbols');
    if (bringIntoView && canvas.current) bringIntoView(canvas.current, startReplay);
    else startReplay();
  }, [bringIntoView, chooseLens, playing, startReplay, stopReplay]);
  const { posterRef, request: posterRequest, onPosterReady, share: shareSky, sharing } = useSkyShare(t);

  const focus = chosenOne && symbolsLens
    ? chosenOne.stars.reduce((sum, index) => sum + stars[index].x, 0) / chosenOne.stars.length * 2 - 1
    : 0;

  const { pressIn, pressMove, pick } = useStarTouch(placed, next, { onOpenDream, onCaptureDream, onTouch: stopReplay });

  // The star a screen reader or the keyboard is on: the newest until it steps to another.
  const [heardId, setHeardId] = useState<string | null>(null);
  // Ringed once someone steps through the sky, so an eye following along sees which star.
  const [stepping, setStepping] = useState(false);
  const found = heardId === null ? focusIndex : stars.findIndex(({ dream }) => getDreamIdentityKey(dream) === heardId);
  const heardAt = found >= 0 ? found : stars.length - 1;
  const heard = stars[heardAt];
  const highlightedEmotion = explore.lens === 'emotions' ? explore.selected : null;
  const describe = useCallback((dream: DreamAnalysis) => {
    const analyzed = stars.some(star => star.dream === dream && star.analyzed);
    const { type, emotion } = starIdentity(dream, analyzed, highlightedEmotion);
    return [dream.title?.trim() || t('trends.nights.untitled'),
      formatDate(dream.id, { day: 'numeric', month: 'long', year: 'numeric' }),
      emotion && getEmotionFamilyLabel(emotion, t), type !== 'Unknown' && getDreamTypeLabel(type, t),
      isFullMoonDream(dream.id) ? t('full_moon.seal') : null].filter(Boolean).join(', ');
  }, [formatDate, highlightedEmotion, stars, t]);
  const openHeard = useCallback(() => {
    if (heard) onOpenDream(heard.dream);
  }, [heard, onOpenDream]);
  const step = useCallback((by: number) => {
    setStepping(true);
    const next = stars[Math.min(stars.length - 1, Math.max(0, heardAt + by))];
    if (!next || next === heard) return;
    setHeardId(getDreamIdentityKey(next.dream));
    // VoiceOver and the browser read the new value by themselves; TalkBack is told it.
    if (Platform.OS === 'android') AccessibilityInfo.announceForAccessibility(describe(next.dream));
  }, [describe, heard, heardAt, setStepping, stars]);
  const onReaderAction = useCallback(({ nativeEvent }: AccessibilityActionEvent) => {
    if (nativeEvent.actionName === 'activate') openHeard();
    else if (nativeEvent.actionName === 'increment') step(1);
    else if (nativeEvent.actionName === 'decrement') step(-1);
  }, [openHeard, step]);
  // On the web the sky takes the keyboard, as a slider does: arrows step, Enter or Space opens.
  const onKeyDown = useCallback((event: { key: string; preventDefault: () => void }) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') step(1);
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') step(-1);
    else if (event.key === 'Enter' || event.key === ' ') openHeard();
    else return;
    event.preventDefault();
  }, [openHeard, step]);
  const ring = !playing && (stepping || focusIndex >= 0) && width > 0 ? placed[heardAt] : undefined;
  const ringSize = ring ? Math.max(RING, ring.radius * 2.3 + 16) : RING;

  // A star born while the sky was drawn lights once, where it sits, when the sky is in sight:
  // measured against the newest star the sky held when it was last seen.
  const newest = stars[stars.length - 1]?.dream.id ?? null;
  const seen = lit && onScreen;
  const [birth, setBirth] = useState<{ seen: number | null; born: number | null }>({ seen: newest, born: null });
  const [previousPage, setPreviousPage] = useState(page);
  if (previousPage !== page) {
    setPreviousPage(page);
    setBirth({ seen: newest, born: null });
    setChosen(undefined);
    setHeardId(null);
    setStepping(false);
  } else if (newest !== null && (birth.seen === null || newest < birth.seen)) {
    setBirth({ seen: newest, born: birth.born });
  } else if (seen && getBornStar(birth.seen, stars) !== null) {
    setBirth({ seen: newest, born: reduced ? null : newest });
  }
  const born = birth.born;
  useEffect(() => {
    if (born === null) return;
    if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    const timer = setTimeout(() => setBirth((current) => ({ ...current, born: null })), IGNITION_MS + 100);
    return () => clearTimeout(timer);
  }, [born]);
  const ignition = born !== null && width > 0 ? placed.find(({ dream }) => dream.id === born) : undefined;

  const choose = useCallback((linkKey: string) => {
    stopReplay();
    setChosen(linkKey === selected ? null : linkKey);
  }, [selected, stopReplay]);

  const field = useMemo(() => (lit && !reduced ? {
    animationName: { from: { opacity: 0 }, to: { opacity: 1 } },
    animationDuration: 900,
    animationTimingFunction: EASE.out,
    animationFillMode: 'both',
  } : lit || reduced ? null : { opacity: 0 }) as CSSStyle<ViewStyle> | null, [lit, reduced]);

  const count = stars.length;
  const countLabel = t(count === 1 ? 'trends.sky.label_one' : 'trends.sky.label', { count: formatNumber(count) });
  const canvasLabel = pageTitle ? `${pageTitle}, ${countLabel}` : countLabel;
  // Keep the canvas mounted. The activated button may disappear at either
  // end of the archive, so return the keyboard to the newly readable stars.
  const requestedPage = useRef<number | null>(null);
  const changePage = (next: number) => {
    requestedPage.current = next;
    onChangePage?.(next);
  };
  useEffect(() => {
    if (requestedPage.current !== page) return;
    requestedPage.current = null;
    if (Platform.OS === 'web') canvas.current?.focus();
    else AccessibilityInfo.announceForAccessibility(canvasLabel);
  }, [canvasLabel, page]);
  // Past the cap the sky draws the newest dreams only, and says so against the period's count.
  const basis = sky.total > count
    ? t('trends.sky.basis_capped', { shown: formatNumber(count), count: formatNumber(sky.total) })
    : t(count === 1 ? 'trends.sky.basis_one' : 'trends.sky.basis', { count: formatNumber(count) });
  const moonsShown = !firstNights && width > 0 && moonMarksFit(sky.fullMoons, INSET_X, right);
  const letterMoon = onOpenMoonLetter ? latestSkyFullMoon(sky) : null;
  // Kept from one render to the next, so a replay's steps leave the story alone.
  const moonLetter = useMemo(() => (letterMoon && onOpenMoonLetter ? {
    label: t('trends.sky.moon_letter', { date: formatDate(letterMoon.at, LONG) }),
    onPress: () => onOpenMoonLetter(letterMoon.at),
  } : null), [formatDate, letterMoon, onOpenMoonLetter, t]);
  const story = useMemo(() => (chosenOne
    ? tellConstellation(sky, chosenOne, { t, formatNumber, formatDate, nameOfSymbol })
    : null), [chosenOne, formatDate, formatNumber, nameOfSymbol, sky, t]);
  const symbolLink = useMemo(() => (chosenOne ? {
    label: t('trends.sky.story.open', { symbol: chosenOne.symbol.name }),
    onPress: () => onOpenSymbol(chosenOne.symbol.linkKey),
    testID: 'trends.sky.story.open',
  } : null), [chosenOne, onOpenSymbol, t]);
  // One caption for every lens, so a screen reader hears the story change across them.
  const [hidePair, setHidePair] = useState(false);
  const linked: SkyPair | null = !onReadTogether || !symbolsLens || chosen === null ? null
    : chosenOne ? pairInConstellation(chosenOne, focusIndex) : pair ?? null;
  const pairNames = linked?.stars.map(at => describe(stars[at].dream));
  const drawPair = linked && !hidePair && !playing && (linked.stars.includes(focusIndex) || !constellations.some(({ stars: group }) =>
    group.includes(linked.stars[0]) && group.includes(linked.stars[1])));
  const pairPoints = linked?.stars.map(at => placed[at]);
  if (pairPoints && arrival === pairPoints[1]) pairPoints.reverse();
  const told = symbolsLens ? { story, idle: !linked && constellations.length === 0 ? t('trends.sky.waiting') : null, link: symbolLink } : explore;
  const hintAbove = !page && (firstNights || focusIndex >= 0);
  const subtitle = page && pageTitle ? pageTitle
    : hintAbove ? t(firstDream ? 'trends.sky.first_hint' : 'trends.sky.hint')
      : sky.total === count && stars.some(star => star.analyzed) ? t('trends.sky.star_key') : basis;

  return (
    <View className="gap-5" testID="trends.sky.timeline" accessible={false} accessibilityRole="none">
      <View className="gap-3" testID="trends.sky.filters">
        {firstDream ? (
          <TrendsSectionHead title={t('trends.sky.first')} subtitle={subtitle} />
        ) : (
          <Text className="text-center text-body-sm font-sans text-ivory-muted">{subtitle}</Text>
        )}
        <TrendsSkyLenses lens={explore.lens} onChange={chooseLens} reduced={reduced} t={t} />
        {explore.lens === 'symbols'
          ? <TrendsSkyChips constellations={constellations} selected={selected} onChoose={choose} t={t} formatNumber={formatNumber} />
          : <TrendsSkyFacetChips lens={explore.lens} facets={explore.facets} selected={explore.selected} onChoose={explore.chooseFacet}
            labelOf={explore.labelOf} t={t} formatNumber={formatNumber} />}
      </View>
      <View className="gap-2">
        <View
          ref={canvas}
          testID="trends.sky.canvas"
          className="overflow-hidden rounded-[24px] border border-line"
          style={{ height, backgroundColor: SKY_PALETTE.background }}
          onLayout={({ nativeEvent }) => setWidth((previous) => (previous === nativeEvent.layout.width ? previous : nativeEvent.layout.width))}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={canvasLabel}
          aria-valuetext={heard ? describe(heard.dream) : undefined}
          {...(Platform.OS === 'web' ? ({
            // React Native's types know no keyboard; react-native-web passes these to the element.
            focusable: true,
            onKeyDown,
            onBlur: () => setStepping(false),
          } as Record<string, unknown>) : {
            accessibilityHint: heard ? t('trends.sky.reader_hint') : undefined,
            accessibilityActions: Platform.OS === 'android' ? READER_ACTIONS : undefined,
            onAccessibilityAction: onReaderAction,
            // Without it, VoiceOver would tap the sky's centre and open whichever dream sits there.
            onAccessibilityTap: openHeard,
          })}
        >
          {width > 0 ? (
            <>
              <DreamSkyBackdrop width={width} height={height} lit={lit} reduced={reduced} focus={focus} />
              {drawPair && pairPoints ? (
                <View pointerEvents="none" style={StyleSheet.absoluteFill} testID="trends.sky.pair.thread">
                  <Svg width={width} height={height}>
                    <ConstellationThread points={pairPoints} arc
                      ink={SKY_PALETTE.fullMoon.light} lit={lit} still={reduced || replay.cut} delay={arrival ? SKY_CONNECTION_DELAY : 320} />
                  </Svg>
                </View>
              ) : null}
              {constellations.map((constellation, order) => (
                // A replay draws the threads once its last star is in; one cut short, at once.
                <ConstellationLayer key={constellation.symbol.linkKey} constellation={constellation} placed={placed}
                  delay={arrival ? SKY_CONNECTION_DELAY + 320 : undefined}
                  width={width} height={height} order={order} lit={lit && !playing} still={reduced || replay.cut} reduced={reduced}
                  opacity={!symbolsLens || (drawPair && linked && constellation.stars.length === 2
                    && linked.stars.every(at => constellation.stars.includes(at))) ? 0
                    : selected === null ? 0.7 : constellation.symbol.linkKey === selected ? 1 : DIMMED} />
              ))}
              <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, field] as StyleProp<ViewStyle>}>
                {railShown ? <TrendsSkyRail nights={sky.nights} width={width} height={height}
                  left={INSET_X} right={right} reached={playing ? replay.nights : undefined} /> : null}
                {moonsShown ? <TrendsSkyMoonMarks moons={sky.fullMoons} width={width} height={height} left={INSET_X} right={right} /> : null}
                <StarField placed={placed} shown={playing ? replay.shown : undefined}
                  width={width} height={height} lit={lit && !playing} reduced={reduced} focus={selected}
                  emotion={highlightedEmotion} bright={explore.bright} brightKey={explore.brightKey} />
                {next && !playing ? <TrendsSkyNext x={next.x} y={next.y} width={width} place={settled?.caption ?? null}
                  onMeasure={measureCaption} reduced={reduced} onScreen={onScreen} caption={t('trends.sky.next.caption')} /> : null}
              </Animated.View>
              {ignition ? <TrendsSkyIgnition key={born} x={ignition.x} y={ignition.y} /> : null}
              {spark ? <TrendsSkyIgnition key={`spark-${replay.step}`} x={spark.x} y={spark.y} spark /> : null}
              {arrival ? <TrendsSkyArrival x={arrival.x} y={arrival.y} width={width} height={height} reduced={reduced}
                hidden={playing || stepping || !symbolsLens || chosen !== undefined} /> : null}
              {ring ? (
                <View pointerEvents="none" testID="trends.sky.ring"
                  style={[styles.ring, { left: ring.x - ringSize / 2, top: ring.y - ringSize / 2,
                    width: ringSize, height: ringSize, borderRadius: ringSize / 2, borderColor: SKY_PALETTE.title }]} />
              ) : null}
              {/* Touch only: a screen reader and the keyboard step through the dreams on the sky itself. */}
              <Pressable testID="trends.sky.stars" onPressIn={pressIn} onPressMove={pressMove} onPress={pick} style={StyleSheet.absoluteFill}
                accessible={false} focusable={false} {...(Platform.OS === 'web' ? { tabIndex: -1 } : {})} />
            </>
          ) : null}
        </View>
        {!firstNights ? <TrendsSkyAxis sky={sky} inset={INSET_X} t={t} formatDate={formatDate} /> : null}
        {(firstNights || focusIndex >= 0) && heard ? (
          <PressableScale testID="trends.sky.focus" accessibilityRole="button" onPress={openHeard}
            accessibilityLabel={`${t('trends.preview.title')}, ${describe(heard.dream)}`}
            className="min-h-[48px] flex-row items-center justify-center gap-2 px-2">
            <Text className="shrink text-center font-display-semibold text-[18px] text-champagne-on" numberOfLines={2}>
              {heard.dream.title?.trim() || t('trends.nights.untitled')}
            </Text>
            <Text className="font-sans text-caption text-ivory-muted">{formatDate(heard.dream.id, LONG)}</Text>
          </PressableScale>
        ) : null}
        {sky.page !== undefined && onChangePage ? (
          <View className="w-full max-w-[520px] flex-row flex-wrap justify-between self-center">
            {(page + 1) * MAX_SKY_STARS < sky.total ? (
              <PressableScale accessibilityRole="button" onPress={() => changePage(page + 1)}
                testID="trends.sky.older" className="min-h-[48px] justify-center">
                <Text className="font-sans-medium text-body-sm text-champagne-on">{t('trends.sky.older')}</Text>
              </PressableScale>
            ) : null}
            {page > 0 ? (
              <PressableScale accessibilityRole="button" onPress={() => changePage(page - 1)}
                testID="trends.sky.newer" className="min-h-[48px] justify-center">
                <Text className="font-sans-medium text-body-sm text-champagne-on">{t('trends.sky.newer')}</Text>
              </PressableScale>
            ) : null}
          </View>
        ) : null}
      </View>

      {linked && onReadTogether ? (
        <View className="w-full max-w-[520px] gap-1 self-center" testID="trends.sky.pair">
          {!hidePair ? (
            <Text className="font-serif text-[18px] leading-6 text-ivory">
              {linked.reason === 'memory' ? t('trends.sky.pair.memory')
                : linked.reason === 'word' ? t('trends.sky.pair.word', { word: linked.label })
                  : linked.label ? t('trends.sky.pair.symbol', { symbol: linked.label }) : t('trends.sky.pair.personal')}
            </Text>
          ) : null}
          {!hidePair && pairNames ? (
            <View className="gap-1" testID="trends.sky.pair.names">
              {linked.stars.map((at, i) => (
                <View key={at} className="flex-row items-baseline gap-2" accessible accessibilityLabel={pairNames[i]}>
                  <Text className="shrink font-sans-medium text-body-sm text-ivory" numberOfLines={2}>
                    {stars[at].dream.title?.trim() || t('trends.nights.untitled')}
                  </Text>
                  <Text className="font-sans text-caption text-ivory-muted">{formatDate(stars[at].dream.id, LONG)}</Text>
                </View>
              ))}
            </View>
          ) : null}
          <View className="flex-row flex-wrap items-center justify-between gap-x-4">
            {!hidePair ? (
              <PressableScale accessibilityRole="button" className="min-h-[48px] justify-center"
                accessibilityLabel={[t('trends.sky.pair.read'), ...(pairNames ?? [])].join(', ')}
                onPress={() => onReadTogether(stars[linked.stars[0]].dream, stars[linked.stars[1]].dream)} testID="trends.sky.pair.read">
                <Text className="font-sans-semibold text-body-sm text-champagne-on">{t('trends.sky.pair.read')}</Text>
              </PressableScale>
            ) : null}
            <PressableScale accessibilityRole="button" className="min-h-[48px] justify-center"
              onPress={() => setHidePair(!hidePair)} testID="trends.sky.pair.toggle">
              <Text className="font-sans text-body-sm text-ivory-muted">{t(hidePair ? 'trends.sky.pair.show' : 'trends.sky.pair.hide')}</Text>
            </PressableScale>
          </View>
        </View>
      ) : null}

      <TrendsSkyLegend sky={sky} centered={isTabletWindow(window.width, window.height)} railShown={railShown} moonsShown={moonsShown}
        t={t} formatNumber={formatNumber} periodUnread={periodUnread} onOpenUnanalyzed={onOpenUnanalyzed} onCaptureDream={onCaptureDream} />

      {analysisHint}
      <TrendsSkyStory story={told.story} idle={told.idle} link={told.link} t={t} hintAbove={hintAbove} moonLetter={moonLetter} />

      <TrendsSkyActions replay={count >= 2 && !reduced} playing={playing} onReplay={toggleReplay}
        share={Boolean(period) && count > 0 && Platform.OS !== 'web'} sharing={sharing} onShare={shareSky} t={t} />
      {/* The poster is drawn off screen only while a share asks for it. */}
      {posterRequest > 0 && period ? (
        <View pointerEvents="none" style={styles.offscreen}>
          <TrendsSkyPoster key={posterRequest} ref={posterRef} sky={sky} period={period} t={t}
            formatNumber={formatNumber} onReady={onPosterReady} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { position: 'absolute', borderWidth: 1.5 },
  offscreen: { position: 'absolute', top: 0, left: -10000 },
});
