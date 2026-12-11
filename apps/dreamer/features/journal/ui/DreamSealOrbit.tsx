import React, { useId } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Circle, Defs, Ellipse, Path, RadialGradient, Stop } from 'react-native-svg';

import { SEAL_MEASURES } from '@/apps/dreamer/features/journal/story/sealEmblems';
import { sparklePath } from '@/apps/dreamer/features/journal/story/sparkle';

const ORBIT = SEAL_MEASURES.orbit;
const CENTER = ORBIT / 2;
const HALO = { width: 340, height: 280 };
const HALO_STARS = [
  { x: 52, y: 64, r: 1.3 }, { x: 288, y: 48, r: 1.1 }, { x: 304, y: 176, r: 1.5 },
  { x: 34, y: 196, r: 1 }, { x: 250, y: 236, r: 0.9 }, { x: 92, y: 250, r: 1.2 },
] as const;

export function DreamSealHalo({ glow, star, dark, style }: {
  glow: string;
  star: string;
  dark: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const gradient = `dreamSealHalo${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <Animated.View pointerEvents="none" style={[{
      position: 'absolute', width: HALO.width, height: HALO.height,
      left: (ORBIT - HALO.width) / 2, top: (ORBIT - HALO.height) / 2,
    }, style]}>
      <Svg width={HALO.width} height={HALO.height}>
        <Defs>
          <RadialGradient id={gradient} cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0%" stopColor={glow} stopOpacity={dark ? 0.24 : 0.16} />
            <Stop offset="55%" stopColor={glow} stopOpacity={dark ? 0.07 : 0.05} />
            <Stop offset="100%" stopColor={glow} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx={HALO.width / 2} cy={HALO.height / 2} rx={HALO.width / 2} ry={HALO.height / 2} fill={`url(#${gradient})`} />
        {HALO_STARS.map(point => <Circle key={`${point.x}:${point.y}`} cx={point.x} cy={point.y} r={point.r} fill={star} />)}
      </Svg>
    </Animated.View>
  );
}

/** The rested orbit, fitted around the same window on capture and on the page. */
export function DreamSealOrbit({ ink }: { ink: string }) {
  return (
    <Svg width={ORBIT} height={ORBIT} pointerEvents="none">
      <Circle cx={CENTER} cy={CENTER} r={94} fill="none" stroke={ink} strokeOpacity={0.34} strokeWidth={0.75} />
      <Circle cx={CENTER} cy={CENTER} r={110} fill="none" stroke={ink} strokeOpacity={0.26}
        strokeWidth={0.75} strokeDasharray="1.5 5" />
      <Circle cx={210} cy={57} r={2.2} fill={ink} />
      <Circle cx={31.6} cy={87.8} r={1.6} fill={ink} fillOpacity={0.8} />
      <Circle cx={29.9} cy={183.1} r={1.4} fill={ink} fillOpacity={0.7} />
      <Circle cx={CENTER} cy={CENTER + 110} r={7} fill="none" stroke={ink} strokeOpacity={0.4} strokeWidth={0.75} />
      <Path d={sparklePath(CENTER, CENTER + 110, 10)} fill={ink} />
    </Svg>
  );
}
