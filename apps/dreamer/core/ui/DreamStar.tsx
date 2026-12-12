import React, { useId } from 'react';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';

/** The light of a saved dream. Large seals show the engraved orbit, small lights just its gleam. */
export function DreamStar({ size }: { size: number }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const aura = `starlight-${uid}`;
  const facet = `star-gold-${uid}`;
  const large = size >= 80;
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" pointerEvents="none">
      <Defs>
        <RadialGradient id={aura} cx="50%" cy="50%" rx="50%" ry="50%">
          <Stop offset="0" stopColor="#fffde7" />
          <Stop offset="0.22" stopColor="#ffde88" stopOpacity={0.83} />
          <Stop offset="0.46" stopColor="#fbaa54" stopOpacity={0.32} />
          <Stop offset="0.76" stopColor="#d5898d" stopOpacity={0.09} />
          <Stop offset="1" stopColor="#b591ff" stopOpacity={0} />
        </RadialGradient>
        <LinearGradient id={facet} x1="20%" y1="0%" x2="78%" y2="100%">
          <Stop offset="0" stopColor="#ffd27b" />
          <Stop offset="0.47" stopColor="#fffde5" />
          <Stop offset="0.9" stopColor="#ffdf91" />
          <Stop offset="1" stopColor="#e9a94f" />
        </LinearGradient>
      </Defs>
      <Circle cx={50} cy={50} r={50} fill={`url(#${aura})`} />
      {large ? (
        <>
          <Ellipse cx={50} cy={50} rx={42} ry={23} transform="rotate(-32 50 50)"
            fill="none" stroke="#ffd28c" strokeOpacity={0.42} strokeWidth={0.5} />
          <Circle cx={85.6} cy={27.75} r={1.7} fill="#ffe2a6" />
          <Circle cx={14.4} cy={72.25} r={1} fill="#ffe2a6" />
          <Path d="M37 37L63 63M37 63L63 37" stroke="#fff1ba" strokeWidth={0.55} strokeOpacity={0.7} />
        </>
      ) : null}
      <Path d="M50 23C53 42 57 46 72 50C57 54 53 58 50 77C47 58 43 54 28 50C43 46 47 42 50 23Z"
        fill={`url(#${facet})`} stroke="#fff8d5" strokeWidth={0.8} />
      <Path d="M50 26L52 48L69 50L50 51L48 52L31 50L50 49Z" fill="#ffffff" fillOpacity={0.8} />
    </Svg>
  );
}
