import React, { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { EASE } from '@/shared/ui/motion/motion';

/** How long what leaves a story page takes to go: short, so it never holds back what follows. */
export const STORY_EXIT = 240;

type Keyed<T> = { key: string | number; value: T };

/**
 * What was shown under the previous `key`, for `duration` ms after the key changes: the
 * time it takes to leave. Null the rest of the time. `value` is compared by identity, so
 * give it a primitive (a text, a step) or a memoized object, never one built during render.
 */
export function useOutgoing<T>(key: string | number, value: T, duration = STORY_EXIT): Keyed<T> | null {
  const [shown, setShown] = useState<Keyed<T>>({ key, value });
  const [outgoing, setOutgoing] = useState<Keyed<T> | null>(null);
  if (shown.key !== key) {
    // The value it had last, not the one it was first shown with.
    setOutgoing(shown);
    setShown({ key, value });
  } else if (!Object.is(shown.value, value)) {
    setShown({ key, value });
  }
  useEffect(() => {
    if (!outgoing) return;
    const timer = setTimeout(() => setOutgoing(null), duration);
    return () => clearTimeout(timer);
  }, [duration, outgoing]);
  // Coming back before it has left: it is the one shown again, not a second copy of it.
  return outgoing && outgoing.key !== key ? outgoing : null;
}

/** Whether something is shown, or was until `duration` ms ago: the time it takes to leave. */
export function useLinger(shown: boolean, duration = STORY_EXIT) {
  const [lingering, setLingering] = useState(shown);
  if (shown && !lingering) setLingering(true);
  useEffect(() => {
    if (shown || !lingering) return;
    const timer = setTimeout(() => setLingering(false), duration);
    return () => clearTimeout(timer);
  }, [duration, lingering, shown]);
  return shown || lingering;
}

/**
 * One thing takes another's place without a cut. What was there leaves on its own (a short
 * fade, with `leave` as its last move) while what follows plays its own entrance over it:
 * the two overlap, so a page turn reads as one gesture. What leaves keeps its place and
 * its state until it is gone, and takes no touch. Reduced motion keeps the fade only.
 */
export function StorySwap<T>({ swapKey, value, render, style, itemStyle, leave, anchor = 'top', fadeIn = false, duration = STORY_EXIT }: {
  swapKey: string | number;
  /** What `render` draws, kept for what leaves as it was last shown: a primitive or a memoized object. */
  value: T;
  render: (value: T, leaving: boolean) => ReactNode;
  style?: StyleProp<ViewStyle>;
  itemStyle?: StyleProp<ViewStyle>;
  /** Where what leaves goes as it fades, in points and scale. */
  leave?: { translateY?: number; scale?: number };
  /** The edge what leaves holds on to, when what follows is not as tall. */
  anchor?: 'top' | 'bottom';
  /** For what has no entrance of its own: it fades in once the other has faded out. Never on first sight. */
  fadeIn?: boolean;
  duration?: number;
}) {
  const reduced = useReducedMotion();
  const outgoing = useOutgoing(swapKey, value, duration);
  const [first] = useState(swapKey);
  const item = (entry: Keyed<T>, leaving: boolean) => <Animated.View
    key={entry.key}
    pointerEvents={leaving ? 'none' : 'auto'}
    accessibilityElementsHidden={leaving}
    importantForAccessibility={leaving ? 'no-hide-descendants' : 'auto'}
    style={[itemStyle, leaving && (anchor === 'top' ? styles.leavingTop : styles.leavingBottom), {
      opacity: leaving ? 0 : 1,
      transform: [
        { translateY: leaving && !reduced ? leave?.translateY ?? 0 : 0 },
        { scale: leaving && !reduced ? leave?.scale ?? 1 : 1 },
      ],
      transitionProperty: ['opacity', 'transform'],
      // Two things without an entrance of their own would show through each other: there,
      // what leaves is gone by the time what follows fades in.
      transitionDuration: fadeIn ? duration / 2 : duration,
      transitionTimingFunction: EASE.out,
    }]}
  >{fadeIn && entry.key !== first ? <Animated.View style={{
      opacity: 0,
      animationName: { from: { opacity: 0 }, to: { opacity: 1 } },
      animationDuration: duration, animationDelay: duration / 2, animationTimingFunction: EASE.out, animationFillMode: 'both',
    }}>{render(entry.value, leaving)}</Animated.View> : render(entry.value, leaving)}</Animated.View>;
  return <View style={style}>
    {outgoing ? item(outgoing, true) : null}
    {item({ key: swapKey, value }, false)}
  </View>;
}

const styles = StyleSheet.create({
  // Out of the flow at once, so what follows takes its place while it fades.
  leavingTop: { position: 'absolute', top: 0, left: 0, right: 0 },
  leavingBottom: { position: 'absolute', bottom: 0, left: 0, right: 0 },
});
