import React, { useEffect, useMemo } from 'react';
import Animated, { useAnimatedProps, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { Path } from 'react-native-svg';

import { EASING } from '@/shared/ui/motion/motion';

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** One continuous stroke through the nights in their original order. */
export function ConstellationThread({ points, ink, lit, still, delay = 0 }: {
  points: readonly { x: number; y: number }[];
  ink: string;
  lit: boolean;
  still: boolean;
  delay?: number;
}) {
  const { path, length } = useMemo(() => {
    const path = points.map(({ x, y }, i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' ');
    const length = points.reduce((total, { x, y }, i) =>
      i === 0 ? total : total + Math.hypot(x - points[i - 1].x, y - points[i - 1].y), 0);
    return { path, length };
  }, [points]);
  const progress = useSharedValue(still ? 1 : 0);
  useEffect(() => {
    progress.set(still ? 1 : lit
      ? withDelay(delay, withTiming(1, { duration: 720, easing: EASING.out }))
      : 0);
  }, [delay, lit, progress, still]);
  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - progress.get()) }));

  return (
    <>
      <Path d={path} fill="none" stroke={ink} strokeWidth={4} strokeOpacity={lit || still ? 0.1 : 0} strokeLinejoin="round" />
      <AnimatedPath d={path} fill="none" stroke={ink} strokeWidth={1.15} strokeOpacity={0.88}
        strokeDasharray={[length || 1, length || 1]} animatedProps={animatedProps} strokeLinejoin="round" />
    </>
  );
}
