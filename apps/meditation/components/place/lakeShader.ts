/** The painting's own size: every coordinate below is one of its pixels. */
export const LAKE = { width: 1024, height: 1536, horizon: 768 } as const;

export type PlaceShot = 'home' | 'session' | 'return';

/** Where one stands: near the cabin, sitting at the water's edge, then up again. */
export const PLACE_SHOTS: Record<PlaceShot, { x: number; y: number; zoom: number }> = {
  home: { x: 404, y: 768, zoom: 1.05 },
  session: { x: 486, y: 838, zoom: 1.13 },
  return: { x: 440, y: 784, zoom: 1.05 },
};

/**
 * The moon's way across the sky, in pixels from where it was painted. It rises and
 * sets between the two constellations: a star never shows through its dark side.
 */
export function moonOffset(ratio: number): [number, number] {
  'worklet';
  return [-92 + 252 * ratio, 26 - 62 * Math.sin(Math.PI * ratio)];
}

/**
 * The Constellation painting as a place: still paint, moving water.
 *
 * - `tilt` slides near things against far ones, as through a window;
 * - `breath` sends one low swell from the horizon to the feet, and back;
 * - `moon` carries the painted moon and its path on the water across the night.
 */
export const LAKE_SHADER = `
uniform shader painting;
uniform shader moonlight;
uniform shader map;
uniform float2 size;
uniform float time;
uniform float breath;
uniform float2 tilt;
uniform float2 moon;
uniform float glow;
uniform float3 camera;

const float HORIZON = 768.0;

float hash(float2 p) {
  float3 q = fract(float3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float noise(float2 p) {
  float2 i = floor(p);
  float2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + float2(1.0, 0.0)), f.x),
             mix(hash(i + float2(0.0, 1.0)), hash(i + float2(1.0, 1.0)), f.x), f.y);
}

float drift(float2 p) {
  return noise(p) * 0.6 + noise(p * 2.1 + 17.0) * 0.28 + noise(p * 4.3 + 41.0) * 0.12;
}

half4 main(float2 xy) {
  float cover = max(size.x / 1024.0, size.y / 1536.0) * camera.z;
  // A wide window shows the whole width: the camera then has nowhere to turn.
  float2 view = size * 0.5 / cover;
  float2 eye = clamp(camera.xy, min(view, float2(512.0, HORIZON)), max(float2(1024.0, 1536.0) - view, float2(512.0, HORIZON)));
  float2 p = (xy - size * 0.5) / cover + eye;

  float near = map.eval(p).r;
  p += tilt * mix(16.0, -30.0, near);
  half3 zone = map.eval(p).rgb;
  float water = zone.g;

  // Water is a floor: ripples are tight at the horizon and wide at the feet.
  float d = clamp((p.y - HORIZON) / 768.0, 0.0, 1.0);
  float far = 1.0 / (d + 0.055);
  float2 plane = float2((p.x - 512.0) * far * 0.006, far * 1.9);
  float a = noise(plane * float2(1.0, 1.7) + float2(time * 0.10, time * 0.42));
  float b = noise(plane * float2(2.3, 3.1) + float2(-time * 0.13, time * 0.61) + 9.0);
  float ripple = (a - 0.5) + (b - 0.5) * 0.6;
  float swell = 0.75 + 0.5 * breath;
  float2 bend = water * swell * ripple * float2(5.0 + 30.0 * d, 2.0 + 15.0 * d);

  half3 color = painting.eval(p + bend).rgb;

  // One slow swell comes in with the breath and goes back out with it.
  float front = mix(0.06, 0.80, breath);
  float reach = (d - front) / (0.05 + 0.16 * d);
  float crest = exp(-reach * reach) * water * (0.55 + 0.9 * a);
  color += half3(0.30, 0.27, 0.42) * crest * (0.10 + 0.10 * d);

  // The moon and its path. On water only the horizontal part of its travel shows.
  float sky = 1.0 - water;
  float2 up = p - moon;
  half3 disc = moonlight.eval(up).rgb * step(up.y, 560.0) * step(p.y, 600.0);
  half3 path = moonlight.eval(float2(p.x - moon.x, p.y) + bend * float2(2.6, 1.6)).rgb;
  float sparkle = 0.62 + 0.95 * smoothstep(0.35, 0.8, noise(plane * float2(3.0, 5.0) + float2(0.0, time * 0.9)));
  color += disc * glow + path * water * glow * sparkle * (0.82 + 0.3 * breath);
  float halo = length(p - (float2(528.0, 334.0) + moon));
  color += half3(0.30, 0.22, 0.20) * sky * glow * (0.20 + 0.10 * breath) * exp(-halo / 120.0);

  // Stars answer the breath, each in its own time.
  float lit = max(color.r, max(color.g, color.b));
  float star = smoothstep(0.42, 0.75, lit) * smoothstep(560.0, 430.0, p.y) * smoothstep(80.0, 120.0, halo);
  float blink = 0.55 + 0.45 * sin(time * (0.5 + hash(floor(p / 14.0))) + 40.0 * hash(floor(p / 14.0) + 3.0));
  color *= 1.0 + star * (0.7 * breath * blink - 0.25 * (1.0 - blink));

  // Lamplight in the cabins.
  float lamp = smoothstep(0.16, 0.34, color.r - color.b) * step(640.0, p.y);
  color *= 1.0 + lamp * sky * 0.16 * (noise(float2(time * 1.7, 2.0)) - 0.5);

  // Mist leans along the shore and settles as the breath goes out.
  float bank = drift(float2(p.x * 0.0052 - time * 0.022, p.y * 0.017 + time * 0.006));
  float mist = zone.b * smoothstep(0.30, 0.78, bank) * (0.40 - 0.16 * breath);
  color = mix(color, half3(0.46, 0.40, 0.56), mist);

  // Dark gradients band on phone screens; one step of grain hides it.
  color += (hash(xy + fract(time)) - 0.5) / 160.0;
  return half4(clamp(color, 0.0, 1.0), 1.0);
}
`;
