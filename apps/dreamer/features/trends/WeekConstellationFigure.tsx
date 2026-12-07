import React, { useId, useMemo } from 'react';
import { type ViewStyle } from 'react-native';
import Animated, { useReducedMotion, type CSSStyle } from 'react-native-reanimated';
import Svg, { Circle, Defs, Ellipse, LinearGradient, RadialGradient, Stop } from 'react-native-svg';

import { getNoctaliaPalette } from '@/shared/design/noctaliaPalette';
import { DURATION, EASE } from '@/shared/ui/motion/motion';
import { starHeight, type WeekNights } from '@/apps/dreamer/features/trends/weekConstellations';

import { ConstellationStars } from './ConstellationStars';
import { ConstellationThread } from './ConstellationThread';

const metal = getNoctaliaPalette('dark').collection;

/** Seven nights, Monday first, set into the enamel face of the week's seal. */
export function WeekConstellationFigure({ week, width, height, archive = false, engaged = false }: {
  week: WeekNights;
  width: number;
  height: number;
  archive?: boolean;
  engaged?: boolean;
}) {
  const reduced = useReducedMotion();
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const cx = width / 2;
  const cy = height / 2 - 1;
  const rx = cx - 2;
  const ry = cy - 3;
  const latest = week.nights.lastIndexOf(true);
  const points = useMemo(() => week.nights.map((noted, day) => {
    const u = (day - 3) / 4;
    return {
      noted,
      x: cx + u * rx,
      y: cy + (2 * starHeight(week.start, day) - 1) * ry * Math.sqrt(1 - u * u) * 0.62,
      radius: Math.min(7, height * 0.1) * (day === latest ? 1.12 : 0.76),
    };
  }), [cx, cy, height, latest, rx, ry, week]);
  const stars = useMemo(() => points.filter(point => point.noted), [points]);
  const newest = points[latest];
  const lean: CSSStyle<ViewStyle> = {
    transform: [{ perspective: 480 }, { rotateX: engaged && !reduced ? '12deg' : '0deg' },
      { rotateY: engaged && !reduced ? '-9deg' : '0deg' }],
    transitionProperty: 'transform', transitionDuration: reduced ? 0 : DURATION.fast, transitionTimingFunction: EASE.out,
  };
  return (
    <Animated.View testID="constellation.week.medal" accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
      pointerEvents="none" style={[{ width, height }, lean]}>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id={`rim${id}`} x1="0%" y1="0%" x2="95%" y2="100%">
            {metal.gold.frame.map((color, i) => <Stop key={color} offset={[0, 0.28, 0.62, 1][i]} stopColor={color} />)}
          </LinearGradient>
          <RadialGradient id={`enamel${id}`} cx="30%" cy="20%" rx="86%" ry="100%">
            <Stop offset="0" stopColor={metal.standIn.night[0]} />
            <Stop offset="0.62" stopColor={metal.ground[0]} />
            <Stop offset="1" stopColor={metal.ground[2]} />
          </RadialGradient>
          <RadialGradient id={`halo${id}`} cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={metal.gold.ink} stopOpacity={0.85} />
            <Stop offset="1" stopColor={metal.gold.ink} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx={cx} cy={cy + 2} rx={rx} ry={ry} fill={metal.gold.frame[3]} />
        <Ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={`url(#rim${id})`} />
        <Ellipse cx={cx} cy={cy} rx={rx - 2} ry={ry - 2} fill={`url(#enamel${id})`} />
        <Ellipse cx={cx} cy={cy} rx={rx - 3.8} ry={ry - 3.8} stroke={metal.gold.ink} fill="none"
          strokeOpacity={0.55} strokeWidth={0.6} strokeDasharray="1 3" />
        {week.formed ? <ConstellationThread key={week.start} points={stars} ink={metal.gold.ink} lit still={reduced || archive} /> : null}
        {newest ? <Circle cx={newest.x} cy={newest.y} r={newest.radius * 1.65} fill={`url(#halo${id})`} /> : null}
        {points.map((point, day) => point.noted ? null
          : <Circle key={day} cx={point.x} cy={point.y} r={1.15} fill={metal.silver.ink} opacity={0.6} />)}
        <ConstellationStars stars={stars} width={width} height={height} lit={!archive || engaged} reduced={reduced}
          focus={archive ? `${week.start}-${latest}` : `${week.start}-${latest}-${engaged}`} />
      </Svg>
    </Animated.View>
  );
}
