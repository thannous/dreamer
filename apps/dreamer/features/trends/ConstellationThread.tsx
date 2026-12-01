import React, { useEffect, useId, useMemo } from 'react';
import Animated, { useAnimatedProps, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import { getNoctaliaPalette } from '@/shared/design/noctaliaPalette';
import { EASING } from '@/shared/ui/motion/motion';

const gold = getNoctaliaPalette('dark').collection.gold;
const AnimatedPath = Animated.createAnimatedComponent(Path);

/** One continuous stroke through the nights in their original order. */
export function ConstellationThread({ points, ink, lit, still, delay = 0 }: {
  points: readonly { x: number; y: number }[];
  ink: string;
  lit: boolean;
  still: boolean;
  delay?: number;
}) {
  const wire = `wire${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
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
      <Defs>
        <LinearGradient id={wire} gradientUnits="userSpaceOnUse" x1={points[0]?.x} y1={points[0]?.y}
          x2={points.at(-1)?.x} y2={points.at(-1)?.y}>
          <Stop offset="0" stopColor={gold.frame[2]} /><Stop offset="0.35" stopColor={gold.frame[1]} />
          <Stop offset="0.59" stopColor={ink} /><Stop offset="1" stopColor={gold.frame[2]} />
        </LinearGradient>
      </Defs>
      <Path d={path} transform="translate(0 1)" fill="none" stroke={gold.frame[3]} strokeWidth={2.2}
        strokeOpacity={lit || still ? 0.75 : 0} strokeLinejoin="round" />
      <Path d={path} fill="none" stroke={ink} strokeWidth={4} strokeOpacity={lit || still ? 0.1 : 0} strokeLinejoin="round" />
      <AnimatedPath d={path} fill="none" stroke={`url(#${wire})`} strokeWidth={1.4}
        strokeDasharray={[length || 1, length || 1]} animatedProps={animatedProps} strokeLinejoin="round" />
    </>
  );
}
