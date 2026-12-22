import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { DURATION, EASE } from '@/shared/ui/motion/motion';

/**
 * The words of a sentence as they are revealed. French sets a space before `?`,
 * `!`, `:`, `;` and inside guillemets: those marks stay with their word, joined by
 * a non-breaking space, so a line never starts with a lone `?`.
 */
const revealWords = (text: string) => text.split(/\s+/).filter(Boolean).reduce<string[]>((words, word) => {
  const previous = words.at(-1);
  if (previous !== undefined && /^[?!:;»]+$/.test(word)) words[words.length - 1] = `${previous}\u00A0${word}`;
  else if (previous === '«') words[words.length - 1] = `${previous}\u00A0${word}`;
  else words.push(word);
  return words;
}, []);

/**
 * Words that arrive one after another, as if spoken or typed. Assistive
 * technology reads the sentence once, whole; reduced motion shows it at once.
 * Each word rises on a view around its text: on native, animating a text node
 * itself re-measures it and lays its ancestors out again on every frame.
 * `caretUntil` stops the caret once its scene has faded it out (ms from mount).
 */
export function WordReveal({ text, delay = 0, stagger = 90, style, align = 'center', caret, caretUntil }: {
  text: string; delay?: number; stagger?: number; style: StyleProp<TextStyle>;
  align?: 'center' | 'left' | 'right'; caret?: string; caretUntil?: number;
}) {
  const reduced = useReducedMotion();
  const words = revealWords(text);
  const justifyContent = align === 'center' ? 'center' : align === 'right' ? 'flex-end' : 'flex-start';
  // The space between words is a gap, not a trailing space in each word: iOS measured the space
  // before a sentence's last word narrower than the others ("porte bleue" read "portebleue").
  const size = StyleSheet.flatten(style)?.fontSize;
  const fontSize = typeof size === 'number' ? size : 16;
  const caretDelay = delay + words.length * stagger;
  return <View accessible accessibilityLabel={text} style={[styles.words, { justifyContent, columnGap: fontSize * WORD_SPACE }]}>
    {words.map((word, index) => <Animated.View key={`${index}-${word}`} accessible={false} style={{
      // Hidden from its first frame: an entrance takes a frame to start.
      opacity: 0,
      animationName: {
        from: { opacity: 0, ...(!reduced ? { transform: [{ translateY: 6 }] } : {}) },
        to: { opacity: 1, ...(!reduced ? { transform: [{ translateY: 0 }] } : {}) },
      },
      animationDuration: DURATION.normal,
      animationDelay: reduced ? 0 : delay + index * stagger,
      animationTimingFunction: EASE.out,
      animationFillMode: 'both',
    }}>
      <Text accessible={false} style={style}>{word}</Text>
    </Animated.View>)}
    {caret && !reduced ? <Caret color={caret} delay={caretDelay}
      blinks={caretUntil === undefined ? 'infinite' : loopsUntil(caretUntil - caretDelay, DURATION.slow)} /> : null}
  </View>;
}

/** A word space in the story's sans-serif, as a share of the font size. */
const WORD_SPACE = 0.26;

/** Enough iterations of `period` to cover `span` ms, so a loop never outlives what hides it. */
export const loopsUntil = (span: number, period: number) => Math.max(1, Math.ceil(span / period) + 1);

/** A writing cursor that keeps blinking once the words have landed, at least `blinks` times. */
function Caret({ color, delay, blinks }: { color: string; delay: number; blinks: number | 'infinite' }) {
  // An odd count of alternate blinks ends on the hidden keyframe.
  const count = blinks === 'infinite' ? blinks : blinks | 1;
  // Hidden while the words land (it would wait at the end of the line), then blinking.
  return <Animated.View accessible={false} style={[styles.caret, {
    backgroundColor: color,
    opacity: 0,
    animationName: { from: { opacity: 1 }, to: { opacity: 0 } },
    animationDuration: DURATION.slow,
    animationDelay: delay,
    animationIterationCount: count,
    animationDirection: 'alternate',
    animationTimingFunction: EASE.inOut,
    animationFillMode: 'forwards',
  }]} />;
}

/**
 * Three dots while someone is writing, gone at `hideAt` so the message can take
 * their place. They stop bouncing once hidden. Reduced motion skips the wait entirely.
 */
export function TypingDots({ color, hideAt, style }: { color: string; hideAt: number; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  if (reduced) return null;
  return <Animated.View accessible={false} pointerEvents="none" style={[styles.dots, style, {
    animationName: { from: { opacity: 1 }, to: { opacity: 0 } },
    animationDuration: DURATION.fast,
    animationDelay: hideAt,
    animationTimingFunction: EASE.out,
    animationFillMode: 'both',
  }]}>
    {[0, 1, 2].map((index) => <Animated.View key={index} style={[styles.dot, {
      backgroundColor: color,
      animationName: { from: { opacity: 0.25, transform: [{ translateY: 0 }] }, to: { opacity: 1, transform: [{ translateY: -3 }] } },
      animationDuration: DURATION.normal,
      animationDelay: index * 140,
      animationIterationCount: loopsUntil(hideAt + DURATION.fast, DURATION.normal),
      animationDirection: 'alternate',
      animationTimingFunction: EASE.inOut,
    }]} />)}
  </Animated.View>;
}

/** How many words a sentence is revealed in. */
export const wordCount = (text: string) => revealWords(text).length;

/** How long a sentence takes to arrive once its words start. */
export const wordRevealDuration = (text: string, stagger = 90) =>
  revealWords(text).length * stagger + DURATION.normal;

/**
 * How long a sentence stays once it has fully arrived, so it can be read before its page
 * turns by itself: about 200 ms a word, never under 1.5 s.
 */
export const readingHold = (text: string) => Math.max(1500, revealWords(text).length * 200);

/**
 * The same for a line that is all its page says, such as a question left with the reader:
 * it is taken in, not just read, so it stays longer. About 280 ms a word, never under 2.5 s.
 */
export const lingerHold = (text: string) => Math.max(2500, revealWords(text).length * 280);

/** When a message hidden behind typing dots should start to appear. */
export const afterTyping = (hideAt: number) => hideAt + 80;

const styles = StyleSheet.create({
  words: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  caret: { width: 2, height: 22, borderRadius: 1, marginLeft: 3 },
  dots: { position: 'absolute', flexDirection: 'row', gap: 6, alignItems: 'center' },
  dot: { width: 7, height: 7, borderRadius: 4 },
});
