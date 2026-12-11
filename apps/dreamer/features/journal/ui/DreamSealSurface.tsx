import { LinearGradient } from 'expo-linear-gradient';
import React, { memo, useEffect, useId, useRef, type ComponentType, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming, type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient as SvgGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import type { DreamTheme } from '@/apps/dreamer/core/types';
import { SEAL_MEASURES } from '@/apps/dreamer/features/journal/story/sealEmblems';

const SIZE = SEAL_MEASURES.medallion;
const BLEED = 20;
const PLATE = SIZE + BLEED * 2;
const LEFT = { x: 0, y: 0.5 };
const RIGHT = { x: 1, y: 0.5 };
const GLASS = {
  luminous: ['#10101b', '#302e37', '#1c1a26', '#0d0b15'],
  calm: ['#345264', '#183e4c', '#102f39', '#101820'],
  mystical: ['#3b304d', '#30233e', '#211827', '#120e1c'],
  surreal: ['#49445b', '#302e48', '#211e35', '#151322'],
  noir: ['#353947', '#232631', '#161821', '#0a0a11'],
  nostalgic: ['#58383a', '#513331', '#392528', '#21151d'],
} as const;
const UNMARKED_GLASS = ['#342e3c', '#26212e', '#181521', '#110f19'] as const;

const LIGHT_TINT = {
  luminous: '#f6c984', calm: '#a9e3df', mystical: '#dcc3ea',
  surreal: '#d8d1ed', noir: '#d2e0eb', nostalgic: '#f3bd82',
} as const;
// Move the near material relative to the background, light source and rim.
const PARALLAX: Record<DreamTheme, { x: number; y: number; duration: number }> = {
  luminous: { x: -2.5, y: -1.25, duration: 480 },
  calm: { x: 0.6, y: -2.8, duration: 570 },
  mystical: { x: -2.8, y: -0.5, duration: 510 },
  surreal: { x: 2.4, y: -2.1, duration: 450 },
  noir: { x: 3.2, y: 0.5, duration: 400 },
  nostalgic: { x: 0.8, y: 2.7, duration: 540 },
};
const RESTED_LIGHT = { opacity: 0.72 };

function lightPulse(phase: number) {
  'worklet';
  const pulse = 4 * phase * (1 - phase);
  return pulse * pulse;
}

/** Let the material shift and briefly catch the light when the seal appears. */
export function useSealSurfaceEntrance(theme: DreamTheme | undefined, visible: boolean, delay = 0) {
  const phase = useSharedValue(0);
  const reduced = useReducedMotion();
  const played = useRef(false);
  useEffect(() => {
    if (!visible || !theme || played.current) return;
    played.current = true;
    if (reduced) return;
    const run = withTiming(1, { duration: PARALLAX[theme].duration, easing: Easing.linear });
    phase.set(delay > 0 ? withDelay(delay, run) : run);
  }, [delay, phase, reduced, theme, visible]);
  return reduced ? undefined : phase;
}

// SVG paint names are scoped per plate, including multiple seals mounted by the journal.
function usePaintID() {
  return `seal${useId().replace(/[^a-zA-Z0-9-]/g, '')}`;
}

function SoftLight({ id, tint }: { id: string; tint: string }) {
  return (
    <RadialGradient id={id} cx="50%" cy="50%" rx="50%" ry="50%">
      <Stop offset="0%" stopColor={tint} stopOpacity={0.96} />
      <Stop offset="35%" stopColor={tint} stopOpacity={0.55} />
      <Stop offset="72%" stopColor={tint} stopOpacity={0.14} />
      <Stop offset="100%" stopColor={tint} stopOpacity={0} />
    </RadialGradient>
  );
}

function FacePaint({ id, lit, middle, shade, horizontal = false }: {
  id: string; lit: string; middle: string; shade: string; horizontal?: boolean;
}) {
  return <SvgGradient id={id} x1="0%" y1="0%" x2={horizontal ? '100%' : '15%'} y2={horizontal ? '14%' : '100%'}>
    <Stop offset="0%" stopColor={lit} /><Stop offset="43%" stopColor={middle} /><Stop offset="100%" stopColor={shade} />
  </SvgGradient>;
}

// Motifs extend past the window and are clipped by its rim.
function Engraving({ children }: { children: ReactNode }) {
  return (
    <Svg width={PLATE} height={PLATE} viewBox={`-${BLEED} -${BLEED} ${PLATE} ${PLATE}`}
      style={{ position: 'absolute', top: -BLEED, left: -BLEED }}>
      {children}
    </Svg>
  );
}

// A shaft of light has a narrow source, a penumbra, a bright core and a footprint.
// Its cross-section softens towards the edges; the haze and the contact pool radiate outwards.
function SunShaft({ compact }: { compact: boolean }) {
  const paint = usePaintID();
  const halo = `${paint}Halo`;
  const beam = `${paint}Beam`;
  const fall = `${paint}Fall`;
  const cone = 'M110 15 Q114 13 119 18 L93 119 Q61 125 23 90Z';
  return <View style={[StyleSheet.absoluteFill, { zIndex: 1 }]}>
    <Svg width={SIZE} height={SIZE} style={StyleSheet.absoluteFill}>
      <Defs>
        <SoftLight id={halo} tint="#ffcd84" />
        <SvgGradient id={beam} x1="0%" y1="14%" x2="100%" y2="80%">
          <Stop offset="0%" stopColor="#d99656" stopOpacity={0} />
          <Stop offset="28%" stopColor="#ffba72" stopOpacity={0.43} />
          <Stop offset="61%" stopColor="#ffe0a2" stopOpacity={0.8} />
          <Stop offset="100%" stopColor="#c97b47" stopOpacity={0.05} />
        </SvgGradient>
        <SvgGradient id={fall} x1="100%" y1="0%" x2="20%" y2="100%">
          <Stop offset="0%" stopColor="#fff5c9" stopOpacity={0.96} />
          <Stop offset="47%" stopColor="#ffda9d" stopOpacity={0.59} />
          <Stop offset="100%" stopColor="#edaa74" stopOpacity={0.12} />
        </SvgGradient>
      </Defs>
      <Path d={cone} fill="#c6804c" opacity={0.19} />
      <Path d={cone} fill={`url(#${beam})`} />
      <Path d="M112 15 L117 18 L65 112 Q54 110 43 103Z" fill={`url(#${fall})`} />
      <Path d="M117 17 L120 19 L81 114 L72 113Z" fill={`url(#${fall})`} opacity={0.46} />
      <Ellipse cx={56} cy={109} rx={37} ry={10} transform="rotate(-30 56 109)" fill={`url(#${halo})`} />
      <Ellipse cx={113} cy={18} rx={20} ry={13} fill={`url(#${halo})`} />
      {compact ? null : <G fill="#ffe5aa" opacity={0.72}>
        <Circle cx={82} cy={57} r={0.7} /><Circle cx={78} cy={77} r={1} /><Circle cx={48} cy={90} r={0.8} />
      </G>}
    </Svg>
    <LinearGradient colors={['#fff5dc', '#f4c38d', '#a4633500']} start={LEFT} end={RIGHT}
      style={{ position: 'absolute', top: 15, left: 107, width: 15, height: 6, borderRadius: 3, transform: [{ rotate: '32deg' }] }} />
  </View>;
}

const Lighting = memo(function Lighting({ theme }: { theme: DreamTheme }) {
  const id = usePaintID();
  const light = `url(#${id})`;
  return <Engraving>
    <Defs><SoftLight id={id} tint={LIGHT_TINT[theme]} /></Defs>
    {theme === 'luminous' ? <Ellipse cx={113} cy={18} rx={13} ry={8} fill={light} opacity={0.52} />
      : theme === 'calm' ? <G transform="rotate(-8 52 103)">
      <Ellipse cx={54} cy={99} rx={54} ry={14} fill={light} opacity={0.37} />
      <Path d="M1 111 Q21 122 42 122 M61 121 Q85 119 95 111 M64 128 Q90 126 105 120"
        stroke="#d4e5cf" strokeWidth={1.5} strokeLinecap="round" fill="none" />
    </G> : theme === 'mystical' ? <G>
      <Ellipse cx={73} cy={61} rx={29} ry={51} fill={light} opacity={0.49} />
      <Ellipse cx={74} cy={113} rx={28} ry={7} fill={light} opacity={0.69} />
      <Path d="M68 104 Q73 105 78 104" stroke="#e0cacc" strokeWidth={1.25} fill="none" />
    </G> : theme === 'surreal' ? <G>
      <Ellipse cx={41} cy={108} rx={31} ry={12} fill={light} opacity={0.3} />
      <Ellipse cx={108} cy={33} rx={23} ry={10} fill={light} opacity={0.31} />
    </G> : theme === 'noir' ? <G transform="rotate(-34 88 47)">
      <Ellipse cx={89} cy={47} rx={48} ry={6} fill={light} opacity={0.47} />
      <Ellipse cx={85} cy={70} rx={29} ry={4} fill={light} opacity={0.42} />
    </G> : <G>
      <Ellipse cx={111} cy={65} rx={20} ry={33} fill={light} opacity={0.37} />
      <Ellipse cx={17} cy={29} rx={34} ry={58} fill={light} opacity={0.32} />
    </G>}
  </Engraving>;
});

function IncidentLight({ lightPhase, children }: { lightPhase: SharedValue<number>; children: ReactNode }) {
  const style = useAnimatedStyle(() => ({ opacity: RESTED_LIGHT.opacity + 0.13 * lightPulse(lightPhase.get()) }));
  return <Animated.View style={[StyleSheet.absoluteFill, style]}>
    {children}
  </Animated.View>;
}

function MotifParallax({ theme, lightPhase, children }: {
  theme: DreamTheme;
  lightPhase: SharedValue<number>;
  children: ReactNode;
}) {
  const { x, y } = PARALLAX[theme];
  const style = useAnimatedStyle(() => {
    const depth = lightPulse(lightPhase.get());
    return { transform: [{ translateX: x * depth }, { translateY: y * depth }] };
  });
  return <Animated.View style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>;
}

function GoldFacet() {
  return (
    <View style={{ position: 'absolute', left: -65, top: 104, width: 252, height: 82, transform: [{ rotate: '-31deg' }] }}>
      <LinearGradient colors={['#9b795e', '#665057', '#3a303c', '#191723']} locations={[0, 0.12, 0.44, 1]}
        style={StyleSheet.absoluteFill} />
      <LinearGradient colors={['#603c3200', '#876244', '#edc78d', '#a17856', '#533d3600']}
        locations={[0.06, 0.2, 0.46, 0.66, 0.85]} start={LEFT} end={RIGHT} style={{ height: 6.5 }} />
      <LinearGradient colors={['#f5dba400', '#ead1a2', '#fff1cc', '#be956900']} locations={[0.2, 0.37, 0.48, 0.75]}
        start={LEFT} end={RIGHT} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.8 }} />
      <LinearGradient colors={['#4a2d22', '#271e27', '#30212a00']} locations={[0, 0.32, 1]}
        style={{ position: 'absolute', top: 6.5, left: 0, right: 0, height: 9 }} />
      <LinearGradient colors={['#d7ad7500', '#d7ad7570', '#d7ad7500']} start={LEFT} end={RIGHT}
        style={{ position: 'absolute', top: 15, left: 0, right: 0, height: 1 }} />
    </View>
  );
}

type MotifProps = { compact?: boolean };

function WaterRipples({ compact }: MotifProps) {
  const id = usePaintID();
  return (
    <Engraving>
      <Defs>
        <FacePaint id={id} lit="#b7d6cb" middle="#548891" shade="#193a4b" />
        <SoftLight id={`${id}Pool`} tint="#6eb3b7" />
      </Defs>
      <G transform="rotate(-8 49 107)">
        <Ellipse cx={49} cy={105} rx={91} ry={41} fill={`url(#${id}Pool)`} opacity={0.29} />
        {(compact ? [32, 71] : [23, 49, 80]).map(radius => {
          const left = 49 - radius;
          const right = 49 + radius;
          const height = radius * 0.3;
          // The submerged flank gets taller toward the viewer. Only the lit third of
          // each crest glints; repeated full outlines would read as a stack of hoops.
          return <G key={radius}>
            <Path d={`M${left} 105 a${radius} ${height} 0 0 0 ${2 * radius} 0 Q${right - 5} ${119 + height} 49 ${114 + height}
              Q${left + 3} ${111 + height} ${left} 105Z`} fill="#122d3a" />
            <Path d={`M${left} 105 a${radius} ${height} 0 0 0 ${2 * radius} 0 Q${right - 6} ${113 + height} 49 ${110 + height}
              Q${left + 6} ${110 + height} ${left} 105Z`} fill={`url(#${id})`} />
            <Path d={`M${left + 1} 103 Q${left + 7} ${96 - height} 55 ${105 - height}`} fill="none" stroke="#719a9f" strokeWidth={0.9} />
            <Path d={`M${49 + radius * 0.28} ${105 + height * 0.96} Q${right - 4} ${104 + height * 0.73} ${right} 105`}
              fill="none" stroke="#cee1d6" strokeWidth={1.5} strokeLinecap="round" />
          </G>;
        })}
      </G>
    </Engraving>
  );
}

function PortalRibs() {
  const id = usePaintID();
  return (
    <Engraving>
      <Defs><FacePaint id={id} lit="#d5b9b8" middle="#947189" shade="#473449" horizontal /></Defs>
      <Path d="M7 153 V72 Q7 34 71 8 Q136 32 136 72 V153 H119 V76 Q119 46 73 25 Q24 49 24 77 V153Z" fill="#413044" />
      <Path d="M7 153 V72 Q7 34 71 8 Q136 32 136 72 V153 H126 V72 Q126 40 71 18 Q17 42 17 73 V153Z" fill={`url(#${id})`} />
      <Path d="M71 8 Q136 32 136 72 V153 H126 V72 Q126 40 71 18Z" fill="#594462" />
      <Path d="M17 153 V73 Q17 42 71 18 Q126 40 126 72 V153 H120 V75 Q120 46 73 25 Q24 49 24 77 V153Z"
        fill="#3c2b43" />
      <Path d="M8 145 V73 Q8 37 61 13 M72 9 Q99 20 112 31" fill="none" stroke="#dac2c8" strokeWidth={1.9} />
      <Path d="M24 148 V76 Q24 48 73 25 Q119 45 119 75 V151 M32 150 V78 Q32 52 73 34 Q110 52 110 78 V148"
        fill="none" stroke="#9e88a4" strokeWidth={1.35} />
      <Path d="M67 11 L71 7 L75 11 L71 19Z" fill="#d3bca9" />
      <Path d="M71 7 L75 11 L71 19Z" fill="#a38c91" />
    </Engraving>
  );
}

function StairFlight({ distant = false, compact }: MotifProps & { distant?: boolean }) {
  // Each rhombus is a tread with its own lit nosing and two risers. The flights climb
  // on incompatible planes around the emblem, as seen in a drawing of impossible stairs.
  const id = usePaintID();
  return (
    <Engraving>
      <Defs>
        <FacePaint id={id} lit={distant ? '#bcb1c1' : '#cbbbc4'} middle={distant ? '#8a7a95' : '#95899f'} shade="#60576e" horizontal />
        <FacePaint id={`${id}Riser`} lit={distant ? '#65586e' : '#766277'} middle="#51465e" shade="#2d2839" />
      </Defs>
      <G transform={distant ? 'translate(135 6) scale(-0.82 0.82)' : 'translate(-5 91)'}>
        <Path d="M2 42 L42 -2 L70 10 L33 59Z" fill="#1e172c" />
        {(compact ? [4, 3, 2, 1, 0] : [5, 4, 3, 2, 1, 0]).map(step => (
          <G key={step} transform={`translate(${step * 8.5} ${36 - step * 8.5})`}>
            <Path d="M0 0 L25 10 L35 4 L10 -6Z" fill={`url(#${id})`} />
            <Path d="M0 0 L25 10 V21 L0 11Z" fill={`url(#${id}Riser)`} />
            <Path d="M25 10 L35 4 V15 L25 21Z" fill="#251e35" />
            <Path d="M0 0 L25 10 L35 4" stroke={distant ? '#c1afba' : '#ebcfc4'} strokeWidth={1.1} fill="none" />
          </G>
        ))}
      </G>
    </Engraving>
  );
}

function ObsidianShutter() {
  const id = usePaintID();
  return (
    <Engraving>
      <Defs><FacePaint id={id} lit="#98a5af" middle="#485360" shade="#1c202e" horizontal /></Defs>
      <Path d="M-21 -10 L28 -10 L2 169 H-21Z" fill="#13141d" />
      <Path d="M27 -12 L55 -12 L15 171 L3 171Z" fill="#303541" />
      <Path d="M25 -12 L46 -12 L25 64 L11 105Z" fill={`url(#${id})`} />
      <Path d="M12 102 L24 67 L8 153Z" fill="#8a94a1" />
      <Path d="M42 -13 L55 -12 L15 171 L12 171Z" fill="#0c0d15" />
      <Path d="M54 -11 L19 144 M25 -5 L8 113" stroke="#8c93a2" strokeOpacity={0.8} strokeWidth={1.2} />
      <Path d="M92 159 L153 83 L161 169Z" fill={`url(#${id})`} />
      <Path d="M95 156 L151 89" fill="none" stroke="#9ba0a9" strokeWidth={1.1} />
    </Engraving>
  );
}

function AmberFilm({ compact }: MotifProps) {
  // The strip curls away at both ends. Frames and sprocket holes follow each section's slope.
  const id = usePaintID();
  const folds = [[-18, 116], [14, 111], [46, 99], [78, 91], [110, 93], [142, 105], [174, 121]];
  return (
    <Engraving>
      <Defs>
        <FacePaint id={id} lit="#a77657" middle="#694645" shade="#322830" />
        <FacePaint id={`${id}Film`} lit="#e7ae77" middle="#b37c58" shade="#5f3d37" horizontal />
      </Defs>
      <Path d="M116 -18 L155 -18 Q149 23 139 48 Q116 97 151 151 L166 175 H121
        Q77 115 93 69 Q111 21 116 -18Z" fill={`url(#${id}Film)`} />
      {folds.slice(0, -1).map(([y, x], index) => {
        const shift = (folds[index + 1][1] - x) / 32;
        return (
          <G key={y} transform={`matrix(1 0 ${shift} 1 ${x} ${y})`}>
            <Rect width={39} height={32.5} fill="#352027" opacity={[0.44, 0.18, 0.05, 0.17, 0.34, 0.48][index]} />
            <Rect x={7} y={2} width={24} height={27.5} rx={1.3} fill={`url(#${id})`} />
            <Path d="M8 25 L15 17 L20 20 L28 13 L30 17 V28 H8Z" fill="#38272d" />
            {compact ? null : <Path d="M8 24 L15 17 L20 20 L28 13" fill="none" stroke="#b28872" strokeWidth={0.9} />}
            {compact ? null : <Circle cx={22} cy={10} r={2.2} fill="#b79b83" />}
            <Path d="M2 5 h4 v7 h-4Z M33 5 h4 v7 h-4Z M2 20 h4 v7 h-4Z M33 20 h4 v7 h-4Z" fill="#302127" />
            <Path d="M0 0 V33 M7 2 H31" stroke="#d7a47c" strokeWidth={1.2} />
            <Path d="M39 0 V33" stroke="#3b2730" strokeWidth={2} />
          </G>
        );
      })}
    </Engraving>
  );
}

const MOTIFS: Record<DreamTheme, ComponentType<MotifProps>> = {
  luminous: GoldFacet, calm: WaterRipples, mystical: PortalRibs, surreal: StairFlight,
  noir: ObsidianShutter, nostalgic: AmberFilm,
};

function GroundDetail({ theme }: { theme: DreamTheme }) {
  const id = usePaintID();
  switch (theme) {
    case 'calm':
      return <Engraving>
        <Path d="M-21 94 Q23 69 82 73 Q135 73 169 62 V75 Q131 87 77 84 Q25 83 -21 104Z" fill="#204b56" />
        <Path d="M-15 93 Q21 74 64 74 M95 72 Q132 70 157 63" stroke="#80a9ac" strokeWidth={1.5} fill="none" />
        <Path d="M-4 44 Q18 47 40 43 T79 40 M97 43 Q121 41 156 35" fill="none" stroke="#80a5a9" strokeOpacity={0.65} />
      </Engraving>;
    case 'mystical':
      return <Engraving>
        <Defs><FacePaint id={id} lit="#473248" middle="#211528" shade="#735465" />
          <SoftLight id={`${id}Portal`} tint="#bd91b6" /></Defs>
        <Path d="M24 153 V75 Q24 49 73 25 Q121 46 121 72 V153Z" fill="#302033" />
        <Path d="M37 150 V78 Q37 57 73 40 Q105 56 105 78 V148Z" fill="#58415e" />
        <Path d="M42 144 V80 Q42 60 73 45 Q99 59 99 80 V144Z" fill={`url(#${id})`} />
        <Ellipse cx={73} cy={97} rx={24} ry={21} fill={`url(#${id}Portal)`} opacity={0.36} />
        <Path d="M-5 161 L56 105 H92 L154 161Z" fill="#3c2d45" />
        <Path d="M54 109 H94 M39 119 H110 M21 133 H128" stroke="#806879" strokeWidth={1.3} fill="none" />
        <Path d="M19 157 V81 Q19 53 73 29 Q116 48 116 78 V152" stroke="#160f1f" strokeWidth={7} fill="none" />
      </Engraving>;
    case 'surreal':
      return <>
        <Engraving><Path d="M-15 148 L39 83 L78 99 L26 157Z" fill="#1e192c" /></Engraving>
        <StairFlight distant />
      </>;
    case 'noir':
      return <Engraving>
        <Defs><FacePaint id={id} lit="#8a94a0" middle="#58616d" shade="#2a2c39" horizontal /></Defs>
        <Path d="M50 -16 H87 L110 19 L-15 93 V56Z M-18 113 L156 13 V26 L-18 128Z" fill={`url(#${id})`} />
        <Path d="M60 -11 L112 17 L94 29 L43 1Z" fill="#404653" />
        <Path d="M-7 94 L130 11 M-9 122 L144 33" stroke="#aab2b8" strokeWidth={1.4} strokeOpacity={0.8} />
        <Path d="M43 -18 L64 -18 L27 171 L7 171Z M97 159 L153 80 L167 154Z" fill="#0b0c14" />
      </Engraving>;
    case 'nostalgic':
      return <>
        <LinearGradient colors={['#da935b90', '#b7764e45', '#a9644100']} locations={[0, 0.38, 1]}
          start={LEFT} end={RIGHT} style={{ position: 'absolute', top: 0, bottom: 0, left: -12, width: 103 }} />
        <Engraving>
          <Path d="M120 -23 Q125 0 111 42 Q85 89 109 137 L136 169 H153 Q104 101 123 61 Q149 6 144 -23Z" fill="#2b1d22" />
          <Path d="M-14 148 Q5 117 26 103 Q8 119 -2 152Z" fill="#966b55" />
          <Path d="M-10 146 Q7 117 26 103" stroke="#c69875" strokeWidth={1.3} fill="none" />
        </Engraving>
      </>;
    case 'luminous':
      return <Engraving>
        <Defs><FacePaint id={id} lit="#827168" middle="#514250" shade="#2c2933" />
          <SoftLight id={`${id}Source`} tint="#fcc77b" /></Defs>
        <Ellipse cx={116} cy={21} rx={43} ry={28} fill={`url(#${id}Source)`} opacity={0.54} />
        <Path d="M-18 158 L158 52 V72 L2 167Z" fill="#15111d" />
        <Path d="M-18 128 L92 67 L61 92 L-18 146Z" fill="#51454b" />
        <Path d="M90 -16 L161 -16 L161 17 L110 52 L96 29Z" fill="#3b363f" />
        <Path d="M115 -13 L155 -5 L165 15 L130 28Z" fill={`url(#${id})`} />
        <Path d="M107 53 L158 19 M-16 132 L38 100" stroke="#b09a83" strokeOpacity={0.56} strokeWidth={1.1} fill="none" />
      </Engraving>;
  }
}

/** The inner lip and its opposing shadow give the disk its thickness even when motion is reduced. */
function InsetRim({ edge }: { edge: string }) {
  return (
    <Engraving>
      <Circle cx={74} cy={74} r={71} fill="none" stroke="#090913" strokeWidth={5.5} strokeOpacity={0.78} />
      <Path d="M4.6 79 A69.6 69.6 0 0 1 101 10" stroke={edge} strokeOpacity={0.42} strokeWidth={2.2} fill="none" />
      <Path d="M9 49 A70 70 0 0 1 39 13" stroke={edge} strokeOpacity={0.8} strokeWidth={1.05} fill="none" />
      <Path d="M135 43 A68 68 0 0 1 43 135" stroke="#07070e" strokeOpacity={0.77} strokeWidth={4.5} fill="none" />
      <Path d="M139 98 A70 70 0 0 1 81 143" stroke={edge} strokeOpacity={0.55} strokeWidth={1.1} fill="none" />
    </Engraving>
  );
}

/** Draw the seal's depth, with a brief foreground motion on the active window. */
export const DreamSealSurface = memo(function DreamSealSurface({ theme, lightPhase, size = SIZE }: { theme?: DreamTheme; lightPhase?: SharedValue<number>; size?: number }) {
  const inset = (size - SIZE) / 2;
  const compact = size < SIZE / 2;
  const Motif = theme && MOTIFS[theme];
  const motif = Motif ? <Motif compact={compact} /> : null;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={size === SIZE ? StyleSheet.absoluteFill : {
        position: 'absolute', width: SIZE, height: SIZE, left: inset, top: inset, transform: [{ scale: size / SIZE }],
      }}>
      <LinearGradient colors={theme ? GLASS[theme] : UNMARKED_GLASS} locations={[0, 0.39, 0.7, 1]} start={{ x: 0.9, y: 0.04 }} end={{ x: 0.12, y: 0.83 }}
        style={StyleSheet.absoluteFill} />
      {theme && motif ? (
        <>
          {compact ? null : <GroundDetail theme={theme} />}
          {lightPhase && !compact ? <MotifParallax theme={theme} lightPhase={lightPhase}>{motif}</MotifParallax> : motif}
          {theme === 'luminous' ? <SunShaft compact={compact} /> : null}
          {compact ? null : lightPhase ? (
            <IncidentLight lightPhase={lightPhase}><Lighting theme={theme} /></IncidentLight>
          ) : (
            <View style={[StyleSheet.absoluteFill, RESTED_LIGHT]}><Lighting theme={theme} /></View>
          )}
        </>
      ) : null}
      <LinearGradient colors={['#17101b00', '#110c1600', '#0b081349']} locations={[0, 0.54, 1]}
        start={{ x: 0.22, y: 0 }} end={{ x: 0.84, y: 1 }} style={StyleSheet.absoluteFill} />
      {compact ? null : <InsetRim edge={theme ? LIGHT_TINT[theme] : '#a898a7'} />}
    </View>
  );
});
