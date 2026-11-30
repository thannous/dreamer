import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef, useState } from 'react';
import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Line } from 'react-native-svg';
import Animated, { ReduceMotion, useAnimatedProps, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { PressableScale } from '@/shared/ui/motion/PressableScale';
import { DURATION, EASE, EASING } from '@/shared/ui/motion/motion';
import type { NoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { Fonts } from '@/shared/design/theme';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { StoryScene } from './FeatureStory';
import { TypeScale } from '@/shared/design/typeScale';

type SymbolName = 'house' | 'door' | 'water' | 'cat';
const SYMBOLS: { id: SymbolName; x: number; y: number; image: number }[] = [
  { id: 'house', x: 150, y: 105, image: require('../../../../docs-src/static/img/starmap/house-160w.webp') },
  { id: 'door', x: 245, y: 48, image: require('../../../../docs-src/static/img/starmap/door-160w.webp') },
  { id: 'water', x: 55, y: 154, image: require('../../../../docs-src/static/img/starmap/water-160w.webp') },
  { id: 'cat', x: 178, y: 205, image: require('../../../../docs-src/static/img/starmap/cat-160w.webp') },
];
// The three nights of the story (Monday, Thursday, Saturday) and the symbols each one shows.
const DREAMS: { symbols: SymbolName[] }[] = [
  { symbols: ['house', 'door'] },
  { symbols: ['water', 'house'] },
  { symbols: ['cat', 'house'] },
];
// Room for the cat's label under the largest symbols.
const MAP_HEIGHT = 268;
/** A symbol's full size: its 160 px picture stays sharp enough at this size on 3x screens. */
const NODE = 68;
/**
 * A night of the story, in milliseconds from its page's arrival. Tonight's symbol comes
 * first; a thread then runs from it, a spark at its tip, to the symbol it joins; and that
 * symbol answers when the thread arrives: it appears if it is new, and if it was already
 * there it is recognised (one ripple, its count ticking up).
 */
const NIGHT = { thread: 300, threadFor: 520, arrival: 820, ripple: 800 } as const;
/** When a told night has finished moving. */
export const CONNECT_SCENE_END = NIGHT.arrival + NIGHT.ripple;
/** In the example, the symbols invite a touch in turn, then rest: one wave every few seconds. */
const INVITE = { first: 1200, stagger: 350, every: 6000 } as const;

const AnimatedLine = Animated.createAnimatedComponent(Line);

function ConstellationLink({ from, to, color, selected, weight, delay, duration }: {
  from: typeof SYMBOLS[number]; to: typeof SYMBOLS[number]; color: string; selected: boolean; weight: number;
  /** When the thread starts to draw and how long it takes, from its first frame. */
  delay: number; duration: number;
}) {
  const progress = useSharedValue(0);
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  // One draw per mount: the timing it was given first is the one that counts.
  const [timing] = useState({ delay, duration });
  useEffect(() => {
    progress.set(withDelay(timing.delay, withTiming(1, { duration: timing.duration, easing: EASING.inOut, reduceMotion: ReduceMotion.System })));
  }, [progress, timing]);
  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - progress.get()) }));
  return <AnimatedLine x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={color}
    strokeWidth={weight} opacity={selected ? 1 : 0.4} strokeDasharray={[length, length]} animatedProps={animatedProps} />;
}

/** A symbol's entrance, kept at the delay it was first given: a later night must not replay it. */
function Arriving({ delay, ...props }: React.ComponentProps<typeof StoryScene>) {
  const [first] = useState(delay);
  return <StoryScene {...props} delay={first} />;
}

export function SymbolConstellation({ tokens, storyStep, onInteraction, stageHeight }: {
  tokens: NoctaliaDesignTokens; storyStep?: number; onInteraction?: () => void; stageHeight?: number;
}) {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  // A story slide mounts on its own night; the interactive example holds all three.
  const [current, setCurrent] = useState(storyStep ?? DREAMS.length - 1);
  const [selected, setSelected] = useState<SymbolName>('house');
  const [inspecting, setInspecting] = useState(false);
  const [width, setWidth] = useState(300);
  const [previousStoryStep, setPreviousStoryStep] = useState(storyStep);
  // Synchronize a new scene before rendering children; manual choices otherwise persist.
  if (previousStoryStep !== storyStep) {
    setPreviousStoryStep(storyStep);
    if (storyStep !== undefined) {
      setCurrent(storyStep);
      setSelected('house');
      setInspecting(false);
    }
  }
  // One light tap when the thread reaches a symbol that was already there: "it is back".
  const lastNight = useRef(storyStep);
  useEffect(() => {
    const previous = lastNight.current;
    lastNight.current = storyStep;
    if (storyStep === undefined || previous === undefined || storyStep <= previous || reduced || process.env.EXPO_OS === 'web') return;
    const timer = setTimeout(() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); }, NIGHT.arrival);
    return () => clearTimeout(timer);
  }, [reduced, storyStep]);
  // The map fits the stage it is given: full size on a tall phone, smaller on a short one,
  // so no symbol of the example hides under the button.
  const mapHeight = stageHeight ? Math.min(MAP_HEIGHT, stageHeight) : MAP_HEIGHT;
  const mapScale = mapHeight / MAP_HEIGHT;
  // On a short stage the symbols shrink a little with the map, so the cat never covers the house.
  const node = Math.round(NODE * Math.min(1, Math.max(0.7, mapScale)));
  const round = { width: node, height: node, borderRadius: node / 2 };
  const seen = DREAMS.slice(0, current + 1);
  // In the story, tonight's dream is told in order: its own symbol, the thread, what it joins.
  const told = storyStep !== undefined;
  const tonightFrom = SYMBOLS.find((symbol) => symbol.id === DREAMS[current].symbols[0])!;
  const tonightTo = SYMBOLS.find((symbol) => symbol.id === DREAMS[current].symbols[1])!;
  const count = (id: SymbolName) => seen.filter((dream) => dream.symbols.includes(id)).length;
  const related = seen.flatMap((dream, index) => dream.symbols.includes(selected) ? [index] : []);
  // The example waits for a first touch before marking a symbol as chosen.
  const chosen = storyStep !== undefined || inspecting ? selected : null;
  const select = (id: SymbolName) => { onInteraction?.(); setSelected(id); setInspecting(true); };
  // What a symbol has done so far: born tonight, returned every night, some nights, or passed once.
  const status = (id: SymbolName) => {
    const nights = seen.flatMap((dream, index) => dream.symbols.includes(id) ? [index] : []);
    const kind = nights.length > 1 ? (nights.length === seen.length ? 'every' : 'some')
      : nights[0] === current ? 'first' : 'once';
    return t(`onboarding.feature.constellation.status.${kind}`, { count: nights.length, total: seen.length });
  };

  return (
    <View style={styles.root}>
      <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ height: mapHeight }}>
        <Svg aria-hidden focusable={false} width="100%" height={mapHeight} viewBox={`0 0 300 ${MAP_HEIGHT}`} preserveAspectRatio="none">
          {seen.map((dream, index) => {
            const from = SYMBOLS.find((symbol) => symbol.id === dream.symbols[0])!;
            const to = SYMBOLS.find((symbol) => symbol.id === dream.symbols[1])!;
            return <ConstellationLink key={index} from={from} to={to} color={tokens.accent.soft}
              delay={told ? NIGHT.thread : 0} duration={told ? NIGHT.threadFor : DURATION.normal}
              weight={1 + 0.6 * (count(from.id) - 1 + count(to.id) - 1)} selected={dream.symbols.includes(selected)} />;
          })}
        </Svg>
        {/* The spark at the tip of tonight's thread, as on the intro's loop. */}
        {told && !reduced ? <Animated.View key={current} pointerEvents="none" accessible={false} style={[styles.spark, {
          left: tonightFrom.x / 300 * width - 3, top: tonightFrom.y * mapScale - 3,
          opacity: 0,
          animationName: {
            '0%': { opacity: 0, transform: [{ translateX: 0 }, { translateY: 0 }] },
            '12%': { opacity: 1 },
            '88%': { opacity: 1 },
            '100%': { opacity: 0, transform: [{ translateX: (tonightTo.x - tonightFrom.x) / 300 * width }, { translateY: (tonightTo.y - tonightFrom.y) * mapScale }] },
          },
          animationDuration: NIGHT.threadFor, animationDelay: NIGHT.thread, animationTimingFunction: EASE.inOut, animationFillMode: 'both',
        }]}>
          <View style={[styles.sparkGlow, { backgroundColor: tokens.accent.text }]} />
        </Animated.View> : null}
        {SYMBOLS.map((symbol) => {
          const born = count(symbol.id) > 0;
          // A new symbol the thread runs to waits for it; everything else is there at once.
          const awaited = told && symbol.id === tonightTo.id && count(symbol.id) === 1;
          return born ? (
            <Arriving key={symbol.id} delay={awaited ? NIGHT.arrival : 0} style={[styles.node, { width: node, minHeight: node + 16, left: symbol.x / 300 * width - node / 2, top: symbol.y * mapScale - node / 2 }]}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={`${t(`onboarding.feature.constellation.symbol.${symbol.id}`)}, ${status(symbol.id)}`}
              accessibilityHint={t('onboarding.feature.constellation.select_hint')}
              accessibilityState={{ selected: selected === symbol.id }}
              onPress={() => select(symbol.id)}
              style={styles.nodeButton}
              testID={`btn.onboarding.constellation.symbol.${symbol.id}`}
            >
              {/* In the story, a symbol that returns is recognised once, when the thread reaches it:
                  one ripple, replayed each time it comes back. Nothing pulses for ever. */}
              {told && !reduced && count(symbol.id) > 1 ? <Animated.View key={count(symbol.id)} pointerEvents="none" style={[styles.halo, styles.ripple, round, {
                borderColor: tokens.accent.text,
                opacity: 0,
                animationName: {
                  '0%': { opacity: 0, transform: [{ scale: 1 }] },
                  '15%': { opacity: 0.7 },
                  // Wide enough to be seen leaving the symbol, not so wide that it crosses its name.
                  '100%': { opacity: 0, transform: [{ scale: 1.5 }] },
                },
                animationDuration: NIGHT.ripple, animationDelay: NIGHT.arrival, animationTimingFunction: EASE.out, animationFillMode: 'both',
              }]} /> : null}
              {/* In the example, the symbols glow in turn, then rest, until the first touch: they are there to be touched. */}
              {!told && !reduced && !inspecting ? <Animated.View pointerEvents="none" style={[styles.halo, round, {
                backgroundColor: tokens.accent.text,
                // As its first keyframe from its first frame: an animation takes a frame to start.
                opacity: 0.06,
                animationName: {
                  '0%': { opacity: 0.06, transform: [{ scale: 0.9 }] },
                  '10%': { opacity: 0.3, transform: [{ scale: 1.2 }] },
                  '22%': { opacity: 0.06, transform: [{ scale: 0.9 }] },
                  '100%': { opacity: 0.06, transform: [{ scale: 0.9 }] },
                },
                animationDuration: INVITE.every, animationDelay: INVITE.first + INVITE.stagger * SYMBOLS.indexOf(symbol),
                animationIterationCount: 'infinite', animationTimingFunction: EASE.inOut, animationFillMode: 'both',
              }]} /> : null}
              <View style={[styles.nodeImageBorder, round, { borderColor: chosen === symbol.id ? tokens.accent.text : tokens.surface.border, borderWidth: chosen === symbol.id ? 2 : 1 }]}>
                <Image source={symbol.image} style={[styles.nodeImage, { borderRadius: node / 2 - 3 }]} contentFit="cover" />
                {/* The count lands once the thread is drawn, each time the symbol returns. */}
                {count(symbol.id) > 1 ? <Animated.View key={count(symbol.id)} style={[styles.count, { backgroundColor: tokens.surface.base, borderColor: tokens.accent.text }, {
                  opacity: 0,
                  // It ticks up as the thread arrives: a small overshoot, like a counter catching.
                  animationName: {
                    '0%': { opacity: 0, ...(!reduced ? { transform: [{ scale: 0.6 }] } : {}) },
                    '60%': { opacity: 1, ...(!reduced ? { transform: [{ scale: 1.14 }] } : {}) },
                    '100%': { opacity: 1, ...(!reduced ? { transform: [{ scale: 1 }] } : {}) },
                  },
                  animationDuration: DURATION.normal, animationDelay: told ? NIGHT.arrival : 0,
                  animationTimingFunction: EASE.out, animationFillMode: 'both',
                }]}>
                  <Text style={[styles.countText, { color: tokens.accent.text }]}>{count(symbol.id)}</Text>
                </Animated.View> : null}
              </View>
              <Text style={[styles.nodeLabel, { color: selected === symbol.id ? tokens.accent.text : tokens.text.secondary }]}>{t(`onboarding.feature.constellation.symbol.${symbol.id}`)}</Text>
            </PressableScale>
            </Arriving>
          ) : null;
        })}
      </View>
      {inspecting ? <View style={[styles.selection, storyStep !== undefined && styles.selectionOverlay, { backgroundColor: storyStep !== undefined ? tokens.surface.raised : tokens.surface.soft, borderColor: tokens.surface.border }]} accessibilityLiveRegion={storyStep === undefined ? 'polite' : 'none'} testID="component.onboarding.constellation.selection">
        <Text style={[styles.selectionTitle, { color: tokens.text.primary }]}>
          {t(`onboarding.feature.constellation.symbol.${selected}`)}{' · '}{status(selected)}
        </Text>
        {related.map((index) => <Text key={index} style={[styles.related, { color: tokens.text.secondary }]}>{t(`onboarding.feature.constellation.night_${index + 1}.day`)}{' · '}{t(`onboarding.feature.constellation.trace.${selected}.${index + 1}`)}</Text>)}
      </View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // Full width in a story frame too: node positions are fractions of the measured width.
  root: { width: '100%', paddingTop: 4 },
  node: { position: 'absolute', alignItems: 'center', gap: 5 },
  nodeButton: { alignItems: 'center', gap: 5 },
  nodeImageBorder: { padding: 3 },
  nodeImage: { width: '100%', height: '100%' },
  nodeLabel: { fontFamily: Fonts.outfit.medium, fontSize: TypeScale.caption.fontSize, lineHeight: 16, textAlign: 'center' },
  count: { position: 'absolute', right: -6, top: -6, width: 22, height: 22, borderRadius: 11, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  countText: { fontFamily: Fonts.outfit.medium, fontSize: TypeScale.caption.fontSize, lineHeight: 16 },
  selection: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 5 },
  // Over a story scene the detail floats on it instead of pushing the frame open.
  selectionOverlay: { position: 'absolute', left: 12, right: 12, bottom: 12 },
  halo: { position: 'absolute', top: 0 },
  ripple: { borderWidth: 1.5 },
  spark: { position: 'absolute', width: 6, height: 6, borderRadius: 3, backgroundColor: '#FFF9EF' },
  sparkGlow: { position: 'absolute', left: -6, top: -6, width: 18, height: 18, borderRadius: 9, opacity: 0.35 },
  selectionTitle: { fontFamily: Fonts.outfit.medium, fontSize: TypeScale.caption.fontSize, lineHeight: 18 },
  related: { fontFamily: Fonts.outfit.regular, fontSize: TypeScale.caption.fontSize, lineHeight: 18 },
});
