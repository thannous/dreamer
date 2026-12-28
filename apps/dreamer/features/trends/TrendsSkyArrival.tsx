import React, { memo, useMemo } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { type CSSAnimationKeyframes, type CSSStyle } from 'react-native-reanimated';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';

import { DreamStar } from '@/apps/dreamer/core/ui/DreamStar';
import { DURATION, EASE } from '@/shared/ui/motion/motion';
import { SKY_HEIGHT } from './DreamSkyBackdrop';

const SIZE = 56;
const FLIGHT = DURATION.slow + DURATION.normal;
const GOLD = '#ffe3a7';
const ORBIT = 184;
/** The light lands before its connection starts to draw. */
export const SKY_CONNECTION_DELAY = FLIGHT * 0.8;

// The engraving on the seal opens into the sky. The two arcs are interrupted at
// the ends of the long axis, leaving the tiny beads of the original orbit in place.
const bloom = {
  animationName: {
    '0%': { opacity: 0, transform: [{ scale: 0.22 }, { rotate: '29deg' }] },
    '46%': { opacity: 1, transform: [{ scale: 0.88 }, { rotate: '4deg' }] },
    '100%': { opacity: 0.62, transform: [{ scale: 1 }, { rotate: '0deg' }] },
  },
  animationDelay: FLIGHT * 0.56,
  animationDuration: FLIGHT * 1.36,
  animationTimingFunction: EASE.out,
  animationFillMode: 'both',
} as CSSStyle<ViewStyle>;

const echo = {
  animationName: {
    '0%': { opacity: 0, transform: [{ scale: 0.07 }, { rotate: '-22deg' }] },
    '18%': { opacity: 0.95, transform: [{ scale: 0.47 }, { rotate: '-8deg' }] },
    '100%': { opacity: 0, transform: [{ scale: 1.28 }, { rotate: '6deg' }] },
  },
  animationDelay: FLIGHT * 0.62,
  animationDuration: FLIGHT * 1.2,
  animationTimingFunction: EASE.out,
  animationFillMode: 'both',
} as CSSStyle<ViewStyle>;

const engraved = { position: 'absolute' as const, left: (SIZE - ORBIT) / 2, top: (SIZE - ORBIT) / 2 };

function Orbit({ reduced }: { reduced: boolean }) {
  return (
    <Animated.View style={[engraved, reduced ? { opacity: 0.62 } : bloom] as StyleProp<ViewStyle>}>
      <Svg width={ORBIT} height={ORBIT} viewBox="0 0 184 184" fill="none">
        <Path d="M25 129 A79 34 -32 0 1 156 46 M159 55 A79 34 -32 0 1 28 138"
          stroke={GOLD} strokeWidth={0.85} />
        <Ellipse cx={92} cy={92} rx={68} ry={31} transform="rotate(-32 92 92)"
          stroke={GOLD} strokeOpacity={0.6} strokeWidth={0.6} />
        <Circle cx={25} cy={134} r={1.6} fill={GOLD} />
        <Circle cx={159} cy={50} r={2.2} fill={GOLD} />
        <Path d="M86 54 H98 M92 47 V61 M90 127 L92 123 L94 127 L92 131Z" stroke={GOLD} strokeWidth={0.85} />
      </Svg>
    </Animated.View>
  );
}

// One layer of fine rays and one of motes, rather than a view or timer per speck.
function Afterglow() {
  return (
    <Animated.View style={[engraved, echo] as StyleProp<ViewStyle>}>
      <Svg width={ORBIT} height={ORBIT} viewBox="0 0 184 184">
        <Path d="M53 88L12 86 M169 100L136 96 M90 63L87 17 M94 121L96 155 M65 63L41 40 M121 121L135 136"
          stroke={GOLD} strokeOpacity={0.7} strokeWidth={0.6} />
        <Path d="M32 79h.1 M14 120h.1 M37 132h.1 M63 146h.1 M57 57h.1 M97 22h.1 M136 48h.1 M143 71h.1 M166 92h.1 M115 142h.1 M105 162h.1"
          stroke={GOLD} strokeLinecap="round" strokeWidth={2.5} />
      </Svg>
    </Animated.View>
  );
}

// Sample the comet's curve once. Its head and tail share the trajectory, with
// a lag of a few frames. All following motion is transforms and opacity only.
function comet(dx: number, dy: number, tail: boolean): CSSStyle<ViewStyle> {
  const frames: CSSAnimationKeyframes<ViewStyle> = {};
  for (let i = 0; i <= 16; ++i) {
    const t = i / 16;
    const u = (1 - t) ** 2;
    const flare = Math.sin(Math.PI * t);
    frames[`${t * 76}%`] = {
      opacity: tail ? flare * 0.94 : Math.min(1, t * 5),
      transform: [
        { translateX: dx * u }, { translateY: dy * (1 - t * t * (3 - 2 * t)) },
        { rotate: `${tail ? Math.atan2(dy * 3 * t, dx) * 180 / Math.PI : (1 - t) * 105}deg` },
        { scale: tail ? flare : 0.19 + t * 1.25 },
      ],
    };
  }
  frames['100%'] = { opacity: tail ? 0 : 1, transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: '0deg' }, { scale: 1 }] };
  return { animationName: frames, animationDuration: FLIGHT, animationTimingFunction: 'linear', animationFillMode: 'both' };
}

/**
 * The seal's light falls in from the open side of the sky. Only this light travels:
 * the dream, its touch target and the keyboard cursor already occupy their final spot.
 * The outer layer can hide for a replay without restarting the arrival.
 */
export const TrendsSkyArrival = memo(function TrendsSkyArrival({ x, y, width, height = SKY_HEIGHT, reduced, hidden }: {
  x: number;
  y: number;
  width: number;
  height?: number;
  reduced: boolean;
  hidden: boolean;
}) {
  const from = (x > width / 2 ? -1 : 1) * Math.min(width * 0.36, 148);
  const rise = y < 86 ? 78 : -Math.min(82, SKY_HEIGHT * 0.29);
  const motion = useMemo(() => reduced ? null : { head: comet(from, rise, false), tail: comet(from, rise, true) },
    [from, reduced, rise]);

  return (
    <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      testID="trends.sky.arrival" style={{ position: 'absolute', left: x - SIZE / 2, top: y - SIZE / 2, opacity: hidden ? 0 : 1 }}>
      {x >= 86 && x <= width - 86 && y > 56 && y < height - 56 ? <Orbit reduced={reduced} /> : null}
      {motion ? (
        <>
          <Afterglow />
          <Animated.View className="absolute" style={motion.tail as StyleProp<ViewStyle>}>
            <Svg width={SIZE} height={SIZE}>
              <Path d="M28 25 Q42 28 92 15 Q44 29 28 31Z" fill={GOLD} />
              <Path d="M28 32 L46 33 M51 33 H54" stroke={GOLD} strokeWidth={0.8} />
            </Svg>
          </Animated.View>
        </>
      ) : null}
      <Animated.View style={motion?.head as StyleProp<ViewStyle>}>
        <DreamStar size={SIZE} />
      </Animated.View>
    </View>
  );
});
