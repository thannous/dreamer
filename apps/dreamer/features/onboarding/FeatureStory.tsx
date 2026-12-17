import * as Haptics from 'expo-haptics';
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewProps, type ViewStyle } from 'react-native';
import Animated, { useReducedMotion, type CSSStyle } from 'react-native-reanimated';

import { DURATION, EASE } from '@/shared/ui/motion/motion';
import type { NoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { StorySwap } from './story/StorySwap';

/** Three told scenes, then the interactive example. */
export const STORY_DEMO_STEP = 3;
const SEGMENTS = STORY_DEMO_STEP + 1;

/** Back follows visits. Each tab also remembers its own page, even after Back pops a visit. */
export function useFeatureStory<Chapter extends string>(chapters: readonly Chapter[], first: Chapter) {
  const [{ history, positions }, setReading] = useState(() => ({
    history: [{ chapter: first, step: 0 }],
    positions: new Map<Chapter, number>([[first, 0]]),
  }));
  const page = history[history.length - 1];
  const index = chapters.indexOf(page.chapter);
  const turn = (pages: typeof history) => {
    // One soft tick per page turn, in the same frame as the new slide.
    if (process.env.EXPO_OS !== 'web') void Haptics.selectionAsync();
    const current = pages[pages.length - 1];
    setReading({ history: pages, positions: new Map(positions).set(current.chapter, current.step) });
  };
  return {
    chapter: page.chapter, step: page.step, positions,
    nextChapter: chapters[index + 1] as Chapter | undefined,
    canGoBack: history.length > 1,
    next: () => {
      if (page.step < STORY_DEMO_STEP) turn([...history, { ...page, step: page.step + 1 }]);
    },
    back: () => {
      if (history.length > 1) turn(history.slice(0, -1));
    },
    open: (chapter: Chapter) => {
      if (chapter !== page.chapter) turn([...history, { chapter, step: positions.get(chapter) ?? 0 }]);
    },
  };
}

/**
 * A scene's entrance: a short rise and fade, staggered by `delay` so the title
 * lands before the sentence under it. Reduced motion keeps only the fade.
 * It is hidden from its first frame: an entrance takes a frame to start, and what it
 * brings in must not be seen whole before it.
 */
export function StoryScene({ children, style, delay = 0, ...props }: ViewProps & { delay?: number }) {
  const reduced = useReducedMotion();
  const animation = useMemo<CSSStyle<Pick<ViewStyle, 'opacity' | 'transform'>>>(() => ({
    opacity: 0,
    animationName: {
      from: { opacity: 0, ...(!reduced ? { transform: [{ translateY: 10 }] } : {}) },
      to: { opacity: 1, ...(!reduced ? { transform: [{ translateY: 0 }] } : {}) },
    },
    animationDuration: DURATION.normal,
    animationDelay: reduced ? 0 : delay,
    animationTimingFunction: EASE.out,
    animationFillMode: 'both',
  }), [delay, reduced]);
  return <Animated.View {...props} style={[animation, style]}>{children}</Animated.View>;
}

/** The sentence follows the headline once the word has risen. */
export const HEADLINE_SETTLE = 260;

/**
 * The slide's one word, rising out of a mask as on a keynote slide. On a page turn
 * (`pageKey`) the word that was there leaves through the same mask as the next one
 * rises: up when the story goes on, down when it goes back (`direction`). Reduced
 * motion keeps only the fades; assistive technology reads it once, whole. The
 * view around the word moves, not the text, which would be re-measured each frame.
 */
export function Headline({ text, pageKey, direction = 1, style, lineHeight }: {
  text: string; pageKey: string; direction?: 1 | -1; style: StyleProp<TextStyle>; lineHeight: number;
}) {
  const reduced = useReducedMotion();
  const travel = lineHeight * 0.7 * direction;
  return <View accessible accessibilityRole="header" accessibilityLabel={text} accessibilityLiveRegion="polite" style={styles.mask}>
    <StorySwap swapKey={pageKey} value={text} leave={{ translateY: -travel }} render={(word) => <Animated.View accessible={false} style={{
      opacity: 0,
      animationName: {
        from: { opacity: 0, ...(!reduced ? { transform: [{ translateY: travel }] } : {}) },
        to: { opacity: 1, ...(!reduced ? { transform: [{ translateY: 0 }] } : {}) },
      },
      animationDuration: DURATION.slow,
      animationTimingFunction: EASE.out,
      animationFillMode: 'both',
    }}>
      <Text accessible={false} maxFontSizeMultiplier={1.4} style={style}>{word}</Text>
    </Animated.View>} />
  </View>;
}

/** Quiet progress: one small dot per page, the current one a little brighter. */
export function StoryProgress({ step, active, tokens }: { step: number; active: boolean; tokens: NoctaliaDesignTokens }) {
  return <View accessible={false} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.progress}>
    {Array.from({ length: SEGMENTS }, (_, index) => <Animated.View key={index} style={[styles.dot, {
      backgroundColor: index === step ? tokens.accent.text : tokens.text.tertiary,
      opacity: active || index === step ? 1 : 0.4,
      // The page being read stands out a little: it grows as the light moves to it.
      transform: [{ scale: index === step ? 1.35 : 1 }],
      transitionProperty: ['backgroundColor', 'transform'],
      transitionDuration: DURATION.fast,
      transitionTimingFunction: EASE.out,
    }]} />)}
  </View>;
}

const styles = StyleSheet.create({
  // Clips the rising word so it appears out of a line, not out of thin air.
  // As wide as its room allows, whatever the word: the one leaving keeps its line.
  mask: { overflow: 'hidden', width: '100%', maxWidth: 340 },
  progress: { position: 'absolute', bottom: 5, flexDirection: 'row', gap: 4, alignItems: 'center' },
  dot: { width: 3, height: 3, borderRadius: 2 },
});
