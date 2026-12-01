import React, { useId, useMemo } from 'react';
import { useReducedMotion } from 'react-native-reanimated';
import { View } from 'react-native';
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg';

import { sparklePath } from '@/apps/dreamer/features/journal/story/sparkle';
import { starHeight, type WeekNights } from '@/apps/dreamer/features/trends/weekConstellations';

import { ConstellationThread } from './ConstellationThread';

const INSET = 9;

/**
 * A week drawn as stars, Monday at the left: each night with a dream a star, each other night
 * a speck of dust. Once the week has formed, its stars are joined in the order of its nights.
 * Decorative: whatever carries it says the same in words.
 */
export function WeekConstellationFigure({ week, width, height, ink, dust, archive = false }: {
  week: WeekNights;
  width: number;
  height: number;
  ink: string;
  dust: string;
  archive?: boolean;
}) {
  const still = useReducedMotion();
  const halo = `week-light-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const points = useMemo(() => week.nights.map((noted, day) => ({
    noted,
    x: INSET + ((day + 0.5) / 7) * (width - 2 * INSET),
    y: INSET + starHeight(week.start, day) * (height - 2 * INSET),
  })), [week, width, height]);
  const stars = useMemo(() => points.filter((point) => point.noted), [points]);
  const latest = stars.at(-1);
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
      style={{ width, height }}>
      <Svg width={width} height={height}>
        <Defs>
          <RadialGradient id={halo} cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={ink} stopOpacity={0.88} />
            <Stop offset="0.35" stopColor={ink} stopOpacity={0.36} />
            <Stop offset="1" stopColor={ink} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        {week.formed ? <ConstellationThread key={week.start} points={stars} ink={ink} lit still={still || archive} /> : null}
        {latest ? <Circle cx={latest.x} cy={latest.y} r={archive ? 10 : 8} fill={`url(#${halo})`} /> : null}
        {points.map((point, day) => (point.noted
          ? <Path key={day} d={sparklePath(point.x, point.y, point === latest ? 5 : week.formed ? 3.8 : 3)} fill={ink} />
          : <Circle key={day} cx={point.x} cy={point.y} r={1.2} fill={dust} />))}
      </Svg>
    </View>
  );
}
