import React, { memo, useCallback, useId, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type AccessibilityActionEvent,
  type GestureResponderEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, { type CSSStyle } from 'react-native-reanimated';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';

import { SymbolMedallion } from '@/apps/dreamer/features/journal/symbols/SymbolMedallion';
import { PressableScale } from '@/shared/ui/motion';
import { EASE } from '@/shared/ui/motion/motion';
import type { DreamSky, SkyConstellation } from '@/apps/dreamer/features/trends/sky';
import { isFullMoonDream } from '@/apps/dreamer/core/dream/fullMoon';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';

import { ConstellationStars } from './ConstellationStars';
import { ConstellationThread } from './ConstellationThread';
import { DreamSkyBackdrop, SKY_HEIGHT, SKY_PALETTE } from './DreamSkyBackdrop';
import { TrendsSectionHead } from './TrendsSectionHead';

type Translate = (key: string, params?: Record<string, string | number>) => string;
type FormatDate = (value: Date | number, options?: Intl.DateTimeFormatOptions) => string;

/** Stars keep clear of the sky's rounded edges. */
const INSET_X = 22;
const INSET_Y = 26;
/** A tap this close to a star opens its dream: a finger, not a pixel. */
const REACH = 30;
/** A finger that travels farther than this before lifting was sliding over the sky, not tapping a star. */
const TAP_SLOP = 10;
/** The other constellations stay faintly drawn behind the chosen one. */
const DIMMED = 0.16;
/** TalkBack steps and opens through these; VoiceOver through the adjustable trait and its tap. */
const READER_ACTIONS = [{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }];
/** The ring around the star a screen reader or the keyboard is on. */
const RING = 30;

type Placed = { dream: DreamAnalysis; x: number; y: number; analyzed: boolean; radius: number; fullMoon: boolean };
/** Where a finger came down on the sky, and whether it has slid since. */
type Press = { x: number; y: number; slid: boolean };

/** A finger that ever strays past the slop was sliding, even if it comes back before lifting. */
const strayed = (press: Press, { nativeEvent }: GestureResponderEvent) =>
  press.slid || Math.hypot(nativeEvent.pageX - press.x, nativeEvent.pageY - press.y) > TAP_SLOP;

/** The broad corona and the pinpoint core share a centre with the touch target. */
const StarField = memo(function StarField({ placed, width, lit, reduced, focus }: {
  placed: readonly Placed[];
  width: number;
  lit: boolean;
  reduced: boolean;
  focus: string | null;
}) {
  const corona = `sky-corona-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <Svg width={width} height={SKY_HEIGHT}>
      <Defs>
        <RadialGradient id={corona} cx="50%" cy="50%" rx="50%" ry="50%">
          <Stop offset="0" stopColor={SKY_PALETTE.title} stopOpacity={0.92} />
          <Stop offset="0.16" stopColor={SKY_PALETTE.accent} stopOpacity={0.62} />
          <Stop offset="0.48" stopColor={SKY_PALETTE.listeningHalo} stopOpacity={0.18} />
          <Stop offset="1" stopColor={SKY_PALETTE.listeningHalo} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      {placed.map((star) => star.analyzed && (
        <Circle key={star.dream.id} cx={star.x} cy={star.y} r={star.radius * 3.2} fill={`url(#${corona})`} />
      ))}
      {placed.map((star) => star.fullMoon && (
        <Circle key={star.dream.id} cx={star.x} cy={star.y} r={star.radius + 5}
          fill="none" stroke={SKY_PALETTE.fullMoon.rim} strokeWidth={1.2} />
      ))}
      <ConstellationStars stars={placed} width={width} height={SKY_HEIGHT} lit={lit} reduced={reduced} focus={focus} />
    </Svg>
  );
});

/** One constellation on its own layer, so choosing it fades layers without redrawing a star. */
const ConstellationLayer = memo(function ConstellationLayer({ constellation, placed, width, order, lit, reduced, opacity }: {
  constellation: SkyConstellation;
  placed: readonly Placed[];
  width: number;
  order: number;
  lit: boolean;
  reduced: boolean;
  opacity: number;
}) {
  const points = useMemo(() => constellation.stars.map((index) => placed[index]), [constellation, placed]);
  const highlight = useMemo(() => ({
    opacity,
    transitionProperty: 'opacity',
    transitionDuration: reduced ? 0 : 320,
    transitionTimingFunction: EASE.out,
  }) as CSSStyle<ViewStyle>, [opacity, reduced]);

  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, highlight] as StyleProp<ViewStyle>}>
      <Svg width={width} height={SKY_HEIGHT}>
        <ConstellationThread points={points} ink={SKY_PALETTE.accent} lit={lit} still={reduced} delay={160 + order * 95} />
      </Svg>
    </Animated.View>
  );
});

/**
 * The period's dreams as a night sky: each dream a star, set across by when it was noted,
 * and each symbol that came back a constellation through its dreams, oldest to newest.
 * One constellation is drawn bright at a time; its chip below chooses it. A tap on a star
 * reopens its dream. Only the distant horizon drifts, so a lit star always meets its touch target.
 *
 * A screen reader meets the sky as one element with its count, which steps through its
 * dreams one at a time from the newest, naming each, and opens the one it is on. On the
 * web the keyboard does the same with the arrows and Enter. A ring shows the star then.
 */
export function TrendsSky({ sky, lit, reduced, t, formatNumber, formatDate, onOpenDream }: {
  sky: DreamSky;
  /** The section is on screen: the sky lights then, not out of sight. */
  lit: boolean;
  reduced: boolean;
  t: Translate;
  formatNumber: (value: number) => string;
  formatDate: FormatDate;
  onOpenDream: (dream: DreamAnalysis) => void;
}) {
  const [width, setWidth] = useState(0);
  // Unset, the constellation that returns most leads; null, every one is drawn alike.
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const { stars, constellations } = sky;
  const selected = chosen === null ? null
    : constellations.find(({ symbol }) => symbol.linkKey === chosen)?.symbol.linkKey
      ?? constellations[0]?.symbol.linkKey ?? null;
  const chosenOne = constellations.find(({ symbol }) => symbol.linkKey === selected);

  const placed = useMemo<Placed[]>(() => {
    const joined = new Set(constellations.flatMap((constellation) => constellation.stars));
    return stars.map((star, index) => ({
      dream: star.dream,
      x: INSET_X + star.x * Math.max(0, width - 2 * INSET_X),
      y: INSET_Y + star.y * (SKY_HEIGHT - 2 * INSET_Y),
      analyzed: star.analyzed,
      radius: (joined.has(index) ? 9 : star.analyzed ? 6.4 : 3.7) * (1 + 0.2 * Math.cos(star.y * 97)),
      fullMoon: star.fullMoon,
    }));
  }, [constellations, stars, width]);

  const focus = chosenOne
    ? chosenOne.stars.reduce((sum, index) => sum + stars[index].x, 0) / chosenOne.stars.length * 2 - 1
    : 0;

  // The sky stays pressed while a finger slides inside it: only a tap opens a dream.
  const pressedAt = useRef<Press | null>(null);
  const pressIn = useCallback(({ nativeEvent }: GestureResponderEvent) => {
    pressedAt.current = { x: nativeEvent.pageX, y: nativeEvent.pageY, slid: false };
  }, []);
  const pressMove = useCallback((event: GestureResponderEvent) => {
    const press = pressedAt.current;
    if (press && strayed(press, event)) press.slid = true;
  }, []);
  const pick = useCallback((event: GestureResponderEvent) => {
    const press = pressedAt.current;
    pressedAt.current = null;
    if (press && strayed(press, event)) return;
    // A mouse click on the web carries its point as an offset in the element instead.
    const native = event.nativeEvent as GestureResponderEvent['nativeEvent'] & { offsetX?: number; offsetY?: number };
    const touchX = Number.isFinite(native.locationX) ? native.locationX : native.offsetX ?? Number.NaN;
    const touchY = Number.isFinite(native.locationY) ? native.locationY : native.offsetY ?? Number.NaN;
    let nearest: Placed | undefined;
    let distance = REACH;
    for (const star of placed) {
      const away = Math.hypot(star.x - touchX, star.y - touchY);
      if (away < distance) {
        nearest = star;
        distance = away;
      }
    }
    if (nearest) onOpenDream(nearest.dream);
  }, [onOpenDream, placed]);

  // The star a screen reader or the keyboard is on: the newest until it steps to another.
  const [heardId, setHeardId] = useState<number | null>(null);
  // Ringed once someone steps through the sky, so an eye following along sees which star.
  const [stepping, setStepping] = useState(false);
  const found = stars.findIndex(({ dream }) => dream.id === heardId);
  const heardAt = found >= 0 ? found : stars.length - 1;
  const heard = stars[heardAt];
  const describe = useCallback((dream: DreamAnalysis) => [dream.title?.trim() || t('trends.nights.untitled'),
    formatDate(dream.id, { day: 'numeric', month: 'long', year: 'numeric' }),
    isFullMoonDream(dream.id) ? t('full_moon.seal') : null].filter(Boolean).join(', '), [formatDate, t]);
  const openHeard = useCallback(() => {
    if (heard) onOpenDream(heard.dream);
  }, [heard, onOpenDream]);
  const step = useCallback((by: number) => {
    setStepping(true);
    const next = stars[Math.min(stars.length - 1, Math.max(0, heardAt + by))];
    if (!next || next === heard) return;
    setHeardId(next.dream.id);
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
  const ring = stepping && width > 0 ? placed[heardAt] : undefined;

  const choose = useCallback((linkKey: string) => {
    setChosen(linkKey === selected ? null : linkKey);
  }, [selected]);

  const field = useMemo(() => (lit && !reduced ? {
    animationName: { from: { opacity: 0 }, to: { opacity: 1 } },
    animationDuration: 900,
    animationTimingFunction: EASE.out,
    animationFillMode: 'both',
  } : lit || reduced ? null : { opacity: 0 }) as CSSStyle<ViewStyle> | null, [lit, reduced]);

  const count = stars.length;
  // Past the cap the sky draws the newest dreams only, and says so against the period's count.
  const basis = sky.total > count
    ? t('trends.sky.basis_capped', { shown: formatNumber(count), count: formatNumber(sky.total) })
    : t(count === 1 ? 'trends.sky.basis_one' : 'trends.sky.basis', { count: formatNumber(count) });
  const caption = chosenOne
    ? t('trends.sky.links', { symbol: chosenOne.symbol.name, count: formatNumber(chosenOne.stars.length) })
    : constellations.length === 0 ? t('trends.sky.waiting') : null;

  return (
    <View className="gap-5" testID="trends.section.sky" accessible={false} accessibilityRole="none">
      <TrendsSectionHead title={t('trends.section.sky')} subtitle={basis} />
      <View
        testID="trends.sky.canvas"
        className="overflow-hidden rounded-[24px] border border-line"
        style={{ height: SKY_HEIGHT, backgroundColor: SKY_PALETTE.background }}
        onLayout={({ nativeEvent }) => setWidth((previous) => (previous === nativeEvent.layout.width ? previous : nativeEvent.layout.width))}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={t(count === 1 ? 'trends.sky.label_one' : 'trends.sky.label', { count: formatNumber(count) })}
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
            <DreamSkyBackdrop width={width} lit={lit} reduced={reduced} focus={focus} />
            {constellations.map((constellation, order) => (
              <ConstellationLayer key={constellation.symbol.linkKey} constellation={constellation} placed={placed}
                width={width} order={order} lit={lit} reduced={reduced}
                opacity={selected === null ? 0.7 : constellation.symbol.linkKey === selected ? 1 : DIMMED} />
            ))}
            <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, field] as StyleProp<ViewStyle>}>
              <StarField placed={placed} width={width} lit={lit} reduced={reduced} focus={selected} />
            </Animated.View>
            {ring ? (
              <View pointerEvents="none" testID="trends.sky.ring"
                style={[styles.ring, { left: ring.x - RING / 2, top: ring.y - RING / 2, borderColor: SKY_PALETTE.title }]} />
            ) : null}
            {/* Touch only: a screen reader and the keyboard step through the dreams on the sky itself. */}
            <Pressable testID="trends.sky.stars" onPressIn={pressIn} onPressMove={pressMove} onPress={pick} style={StyleSheet.absoluteFill}
              accessible={false} focusable={false} {...(Platform.OS === 'web' ? { tabIndex: -1 } : {})} />
          </>
        ) : null}
      </View>

      {constellations.length > 0 ? (
        <View className="flex-row flex-wrap gap-2" testID="trends.sky.constellations">
          {constellations.map(({ symbol, stars: joined }) => {
            const on = symbol.linkKey === selected;
            return (
              <PressableScale key={symbol.linkKey} testID={`trends.sky.constellation.${symbol.linkKey.replace(':', '.')}`}
                onPress={() => choose(symbol.linkKey)} haptic="light" accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={t('trends.sky.constellation_label', { symbol: symbol.name, count: formatNumber(joined.length) })}
                className={`min-h-[44px] max-w-full flex-row items-center gap-2 rounded-full border py-1 pl-1 pr-4 ${on ? 'border-champagne bg-champagne-dim' : 'border-line'}`}>
                <SymbolMedallion symbol={symbol} size={34} />
                <Text numberOfLines={1} className="min-w-0 shrink text-body-sm leading-[19px] font-sans-medium text-ivory">{symbol.name}</Text>
                <Text className="text-caption font-sans text-ivory-muted">{formatNumber(joined.length)}</Text>
              </PressableScale>
            );
          })}
        </View>
      ) : null}

      {/* The touch hint is for the eye: a screen reader is told how to open a dream on the sky. */}
      <Text className="text-body-sm leading-[21px] font-sans text-ivory-muted" accessibilityLiveRegion="polite" testID="trends.sky.caption"
        accessibilityLabel={caption ?? undefined} accessibilityElementsHidden={!caption}
        importantForAccessibility={caption ? 'auto' : 'no-hide-descendants'}>
        {[caption, t('trends.sky.hint'), stars.some((star) => star.fullMoon) ? t('trends.sky.full_moon_hint') : null]
          .filter(Boolean).join(' ')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { position: 'absolute', width: RING, height: RING, borderRadius: RING / 2, borderWidth: 1.5 },
});
