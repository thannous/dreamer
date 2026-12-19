import type { EmotionFamilyId } from '@/apps/dreamer/core/dream/emotions';
import { getDreamIdentityKey } from '@/apps/dreamer/core/dream/identity';
import type { DreamAnalysis, DreamType } from '@/apps/dreamer/core/types';
import { emotionFamilies, isTrendDreamType } from './model';

// A reading can name several feelings. By default use the first one it names.
// The emotion lens can bring any of the other named feelings into the light.
export const STAR_COLORS: Record<EmotionFamilyId, string> = {
  joy: '#FFBD42', serenity: '#38E9CE', tenderness: '#FF85BF',
  fear: '#AC83FF', loneliness: '#73B7FF', weariness: '#A4AFD1',
  helplessness: '#708FFF', irritation: '#FF605D', disorientation: '#EC8FFF',
  urgency: '#FF8840', grief: '#5484EF', guilt: '#CF8DB2',
};
const GOLD = '#FFD598';
const SILVER = '#BDCEE8';

// Tips, valley radius, alternating ray length and axial stretch.
const CUTS: Record<DreamType, readonly [number, number, number, number]> = {
  'Symbolic Dream': [4, 0.39, 1, 1.10],
  'Lucid Dream': [8, 0.37, 0.65, 1],
  'Recurring Dream': [6, 0.48, 1, 1],
  'Everyday Dream': [5, 0.56, 1, 1],
  'Fantastical Dream': [10, 0.47, 0.78, 1],
  Nightmare: [6, 0.29, 0.64, 1.12],
  Unknown: [4, 0.32, 1, 1],
};

export function starIdentity(dream: DreamAnalysis, analyzed: boolean, lens?: string | null) {
  const families = analyzed ? emotionFamilies(dream) : null;
  const emotion = families?.has(lens as EmotionFamilyId) ? lens as EmotionFamilyId : families?.values().next().value;
  const type = analyzed && isTrendDreamType(dream.dreamType) ? dream.dreamType : 'Unknown';
  const color = emotion ? STAR_COLORS[emotion] : analyzed ? GOLD : SILVER;
  // The same entry keeps its tilt when the date range or the order changes.
  let seed = 17;
  for (const char of getDreamIdentityKey(dream)) seed = (Math.imul(seed, 31) + char.charCodeAt(0)) >>> 0;
  return { emotion, type, color, seed };
}

type Vertex = { x: number; y: number; z: number };
const coord = (v: number) => Math.round(v * 100) / 100;

/** A raised crown and a scalloped rim, rotated in space, then projected from z = 4. */
export function starCrystal(type: DreamType, seed: number, x: number, y: number, r: number) {
  const [tips, valley, alternate, stretch] = CUTS[type];
  const turn = ((seed % 31) - 15) * 0.012;
  const yaw = Math.sin(seed * 0.081) * 0.26;
  const pitch = Math.cos(seed * 0.047) * 0.24;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const vertex = (u: number, v: number, w: number) => {
    const z = w * cy - u * sy;
    return { x: u * cy + w * sy, y: v * cp - z * sp, z: v * sp + z * cp };
  };
  const project = (v: Vertex) => {
    const k = r * 4 / (4 - v.z);
    return { x: coord(x + k * v.x), y: coord(y + k * v.y) };
  };
  const peak = vertex(0, 0, 0.52);
  const centre = project(peak);
  const rim = Array.from({ length: 2 * tips }, (_, i) => {
    const theta = Math.PI * i / tips + turn;
    const radius = i % 2 ? valley : i % 4 ? alternate : 1;
    return vertex(Math.sin(theta) * radius, -Math.cos(theta) * radius * stretch, i % 2 ? 0.07 : 0);
  });
  const points = rim.map(project).map(p => p.x + ' ' + p.y);
  const faces = rim.map((p, i) => {
    const next = (i + 1) % rim.length;
    const q = rim[next];
    // Cross product of the two edges. A light from high left catches one face per ray.
    const ax = p.x - peak.x, ay = p.y - peak.y, az = p.z - peak.z;
    const bx = q.x - peak.x, by = q.y - peak.y, bz = q.z - peak.z;
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const diffuse = (nz * 0.57 - nx * 0.54 - ny * 0.62) / Math.hypot(nx, ny, nz);
    return {
      path: 'M' + centre.x + ' ' + centre.y + 'L' + points[i] + 'L' + points[next] + 'Z',
      shade: Math.max(0, Math.min(5, Math.round((diffuse + 0.6) * 3.2))),
      normal: Math.round((Math.atan2(ny, nx) + Math.PI) * 4 / Math.PI) % 8,
    };
  });
  return { outline: 'M' + points.join('L') + 'Z', centre, faces };
}
