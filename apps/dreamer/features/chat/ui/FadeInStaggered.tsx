import { useMessageContext } from '@/apps/dreamer/features/chat/ChatContext';
import { DURATION, EASING } from '@/shared/ui/motion';
import React, { useEffect, useRef } from 'react';
import type { StyleProp, TextStyle } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

type FadeInStaggeredProps = {
  children: React.ReactNode;
  initialOffset?: number;
};

/**
 * A message that has just arrived fades in with a slight rise, once. The entrance is
 * started per message id and not per render: `isNew` is true for a single render, and a
 * recycled row shows another message without mounting again.
 */
export function FadeInStaggered({ children, initialOffset = 6 }: FadeInStaggeredProps) {
  const { messageId, isNew } = useMessageContext();
  const reduced = useReducedMotion();
  const progress = useSharedValue(isNew ? 0 : 1);
  const enteredFor = useRef<string | null>(null);

  useEffect(() => {
    if (enteredFor.current === messageId) return;
    enteredFor.current = messageId;
    if (!isNew) {
      cancelAnimation(progress);
      progress.set(1);
      return;
    }
    progress.set(0);
    progress.set(withTiming(1, {
      duration: DURATION.fast,
      easing: EASING.out,
      // Reduced motion keeps the fade: only the rise is dropped, below.
      reduceMotion: ReduceMotion.Never,
    }));
  }, [isNew, messageId, progress]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [{ translateY: reduced ? 0 : (1 - progress.get()) * initialOffset }],
  }));

  return <Animated.View style={animatedStyle}>{children}</Animated.View>;
}

type TextFadeInStaggeredIfStreamingProps = {
  children: React.ReactNode;
  isStreaming: boolean;
  style?: StyleProp<TextStyle>;
};

/**
 * Adds a gentle pulsing fade for streaming text.
 * Falls back to a quick fade-in when not streaming.
 */
export function TextFadeInStaggeredIfStreaming({
  children,
  isStreaming,
  style,
}: TextFadeInStaggeredIfStreamingProps) {
  const { index } = useMessageContext();
  const opacity = useSharedValue(isStreaming ? 0.5 : 1);

  useEffect(() => {
    if (isStreaming) {
      // Simple fade-in instead of pulsing to avoid visual distraction
      opacity.value = withDelay(
        Math.min(200, index * 20),
        withTiming(1, { duration: 300, easing: Easing.out(Easing.quad) })
      );
    } else {
      opacity.value = withTiming(1, { duration: 180, easing: Easing.out(Easing.quad) });
    }
  }, [index, isStreaming, opacity]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Animated.Text style={[style, animatedStyle]}>
      {children}
    </Animated.Text>
  );
}
