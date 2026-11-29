import React, { useEffect, useState } from 'react';
import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Line } from 'react-native-svg';
import Animated, { ReduceMotion, useAnimatedProps, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { PressableScale } from '@/components/motion/PressableScale';
import { DURATION, EASE, EASING } from '@/components/motion/motion';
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

const AnimatedLine = Animated.createAnimatedComponent(Line);

function ConstellationLink({ from, to, color, selected, weight }: {
  from: typeof SYMBOLS[number]; to: typeof SYMBOLS[number]; color: string; selected: boolean; weight: number;
}) {
  const progress = useSharedValue(0);
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  useEffect(() => {
    progress.set(withTiming(1, { duration: DURATION.normal, easing: EASING.inOut, reduceMotion: ReduceMotion.System }));
  }, [progress]);
  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - progress.get()) }));
  return <AnimatedLine x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={color}
    strokeWidth={weight} opacity={selected ? 1 : 0.4} strokeDasharray={[length, length]} animatedProps={animatedProps} />;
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
  // The map fits the stage it is given: full size on a tall phone, smaller on a short one,
  // so no symbol of the example hides under the button.
  const mapHeight = stageHeight ? Math.min(MAP_HEIGHT, stageHeight) : MAP_HEIGHT;
  const mapScale = mapHeight / MAP_HEIGHT;
  // On a short stage the symbols shrink a little with the map, so the cat never covers the house.
  const node = Math.round(NODE * Math.min(1, Math.max(0.7, mapScale)));
  const round = { width: node, height: node, borderRadius: node / 2 };
  const seen = DREAMS.slice(0, current + 1);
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
              weight={1 + 0.6 * (count(from.id) - 1 + count(to.id) - 1)} selected={dream.symbols.includes(selected)} />;
          })}
        </Svg>
        {SYMBOLS.map((symbol) => {
          const born = count(symbol.id) > 0;
          return born ? (
            <StoryScene key={symbol.id} style={[styles.node, { width: node, minHeight: node + 16, left: symbol.x / 300 * width - node / 2, top: symbol.y * mapScale - node / 2 }]}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={`${t(`onboarding.feature.constellation.symbol.${symbol.id}`)}, ${status(symbol.id)}`}
              accessibilityHint={t('onboarding.feature.constellation.select_hint')}
              accessibilityState={{ selected: selected === symbol.id }}
              onPress={() => select(symbol.id)}
              style={styles.nodeButton}
              testID={`btn.onboarding.constellation.symbol.${symbol.id}`}
            >
              {/* In the story, a symbol that returns breathes: the eye finds what repeats.
                  In the example, every symbol breathes in turn until the first touch: they are there to be touched. */}
              {!reduced && (storyStep !== undefined ? count(symbol.id) > 1 : !inspecting) ? <Animated.View pointerEvents="none" style={[styles.halo, round, {
                backgroundColor: tokens.accent.text,
                animationName: { from: { opacity: 0.08, transform: [{ scale: 0.9 }] }, to: { opacity: 0.3, transform: [{ scale: 1.2 }] } },
                animationDuration: 1600, animationDelay: storyStep !== undefined ? 600 : 300 + 400 * SYMBOLS.indexOf(symbol),
                animationIterationCount: 'infinite', animationDirection: 'alternate',
                animationTimingFunction: EASE.inOut, animationFillMode: 'both',
              }]} /> : null}
              <View style={[styles.nodeImageBorder, round, { borderColor: chosen === symbol.id ? tokens.accent.text : tokens.surface.border, borderWidth: chosen === symbol.id ? 2 : 1 }]}>
                <Image source={symbol.image} style={[styles.nodeImage, { borderRadius: node / 2 - 3 }]} contentFit="cover" />
                {count(symbol.id) > 1 ? <View style={[styles.count, { backgroundColor: tokens.surface.base, borderColor: tokens.accent.text }]}>
                  <Text style={[styles.countText, { color: tokens.accent.text }]}>{count(symbol.id)}</Text>
                </View> : null}
              </View>
              <Text style={[styles.nodeLabel, { color: selected === symbol.id ? tokens.accent.text : tokens.text.secondary }]}>{t(`onboarding.feature.constellation.symbol.${symbol.id}`)}</Text>
            </PressableScale>
            </StoryScene>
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
  selectionTitle: { fontFamily: Fonts.outfit.medium, fontSize: TypeScale.caption.fontSize, lineHeight: 18 },
  related: { fontFamily: Fonts.outfit.regular, fontSize: TypeScale.caption.fontSize, lineHeight: 18 },
});
