import React from 'react';
import { type ViewProps } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';

import { Curve, Duration } from '@/constants/motion';

/** Controls that leave without moving anything else: they keep their place, unseen and untouchable. */
export function Fading({ away, style, children, ...rest }: ViewProps & { away: boolean; className?: string }) {
  const fade = useAnimatedStyle(() => ({
    opacity: withTiming(away ? 0 : 1, away
      ? { duration: 1200, easing: Curve.exit }
      : { duration: Duration.base, easing: Curve.enter }),
  }));
  return (
    <Animated.View {...rest} style={[style, fade]} pointerEvents={away ? 'none' : 'auto'} aria-hidden={away}>
      {children}
    </Animated.View>
  );
}
