import { starCrystal, starIdentity } from './starCrystal';
import type { Placed } from './TrendsSkyField';

export const SHADES = [-0.68, -0.44, -0.17, 0.08, 0.42, 0.85];

// Each star contributes complete SVG subpaths. Keep one drawing and an end
// offset per star, so a replay can reveal a prefix without rebuilding it.
function prefixPath(parts: string[]) {
  const path = parts.join('');
  const ends = new Uint32Array(parts.length + 1);
  for (let i = 0; i < parts.length; i++) ends[i + 1] = ends[i] + parts[i].length;
  return (shown: number) => path.slice(0, ends[shown]);
}

export function prepareCrystalPaths(placed: readonly Placed[], emotion?: string | null) {
  const batch = () => Array<string>(placed.length).fill('');
  const pigments = new Map<string, string[]>();
  const faces = SHADES.map(batch);
  // Only small skies catch a moving reflection. It is always off during a replay.
  const shine = placed.length <= 32 ? Array.from({ length: 8 }, () => [] as string[]) : [];
  const centres = batch();
  const gems = placed.map(({ dream, analyzed, x, y, radius, fullMoon }, i) => {
    const { color, type, seed } = starIdentity(dream, analyzed, emotion);
    const mesh = starCrystal(type, seed, x, y, radius);
    const shapes = pigments.get(color) ?? batch();
    shapes[i] = mesh.outline;
    pigments.set(color, shapes);
    for (const face of mesh.faces) {
      faces[face.shade][i] += face.path;
      if (analyzed && shine.length) shine[face.normal].push(face.path);
    }
    centres[i] = `M${mesh.centre.x} ${mesh.centre.y}h0.01`;
    return { x, y, radius, fullMoon, analyzed, color };
  });
  return {
    gems,
    colors: Array.from(pigments, ([color, parts]) => ({ color, path: prefixPath(parts) })),
    shades: faces.map(prefixPath),
    normals: shine.map(rows => rows.join('')),
    cores: prefixPath(centres),
  };
}
