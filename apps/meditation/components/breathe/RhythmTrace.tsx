import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { Themes, type ThemeMode } from '@/constants/theme';
import type { BreathingPattern } from '@/content/breathing';
import { cycleDurationMs, ringScaleFor, RING_SCALE_MIN } from '@/lib/breathing';

/** One cycle. Horizontal distance is time, vertical position is lung expansion. */
export function RhythmTrace({ pattern, appearance, compact }: {
  pattern: BreathingPattern;
  appearance: ThemeMode;
  compact: boolean;
}) {
  const colors = Themes[appearance];
  const seconds = cycleDurationMs(pattern) / 1000;
  const points = [{ x: 5, y: 35 }];
  let trace = 'M 5 35';

  for (const phase of pattern.phases) {
    const start = points[points.length - 1];
    const x = start.x + (phase.seconds / seconds) * 100;
    const y = ringScaleFor(phase.type, 1) === RING_SCALE_MIN ? 35 : 7;
    const midpoint = (start.x + x) / 2;
    trace += ` C ${midpoint} ${start.y}, ${midpoint} ${y}, ${x} ${y}`;
    points.push({ x, y });
  }

  return (
    <View
      testID={`breathe.trace.${pattern.id}`}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      <Svg width={compact ? 82 : 110} height={compact ? 32 : 42} viewBox="0 0 110 42">
        <Path d="M 5 35 H 105" stroke={colors.divider} strokeDasharray="1 3" />
        <Path d={`${trace} Z`} fill={colors.accent} fillOpacity={0.09} />
        <Path d={trace} stroke={colors.accentText} strokeWidth={1.6} fill="none" />
        {points.map(({ x, y }, index) => (
          <Circle key={index} cx={x} cy={y} r={2.8} fill={colors.accentText} />
        ))}
      </Svg>
    </View>
  );
}
