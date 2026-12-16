/**
 * A constellation's figure, drawn the same at every visit: each star's place comes from a
 * hash of the symbol's link key and its dream's id, and depends only on the stars before it.
 * A new dream therefore adds a star at the end of the thread and never moves the others.
 */

export type FigureStar = { dreamId: number; x: number; y: number };

/** Give each star a finger-sized target. In a crowded sky, prefer the nearest centre. */
export function starAt(points: readonly FigureStar[], x: number, y: number): number | undefined {
  let distance = 28;
  let nearest: number | undefined;
  points.forEach((point, index) => {
    const gap = Math.hypot(x - point.x, y - point.y);
    if (gap <= distance) {
      nearest = index;
      distance = gap;
    }
  });
  return nearest;
}

export type FigureFrame = {
  width: number;
  height: number;
  /** The star's drawn radius: keeps stars inside the frame and apart from one another. */
  radius: number;
};

/** Places tried for a star before it settles for the roomiest of them. */
const ATTEMPTS = 12;

/** Continuing FNV-1a from a prefix gives exactly the hash of the whole seed. */
function hashText(text: string, hash = 0x811c9dc5): number {
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash;
}

const unit = (seed: number, axis: 'a' | 'b') => (hashText(axis, seed) >>> 0) / 0x100000000;

/** Only stars in the same or an adjacent cell can be closer than the required spacing. */
function spacingGrid(width: number, apart: number) {
  const size = Math.max(1, apart);
  // A spare cell on each side keeps neighbours on their own row, including at the edges.
  const stride = Math.ceil(width / size) + 2;
  const cell = (x: number, y: number) => (Math.floor(y / size) + 1) * stride + Math.floor(x / size) + 1;
  const neighbours = [0, -1, 1, -stride, stride, -stride - 1, -stride + 1, stride - 1, stride + 1];
  const cells: FigureStar[][] = [];

  function add(star: FigureStar) {
    const key = cell(star.x, star.y);
    (cells[key] ??= []).push(star);
  }

  function room(x: number, y: number, best: number): number {
    const center = cell(x, y);
    // The first place with enough room wins. Closer places must beat the best so far.
    let nearest = apart;
    for (const offset of neighbours) {
      const bucket = cells[center + offset];
      if (!bucket) continue;
      for (let i = bucket.length - 1; i >= 0; i--) {
        const dx = bucket[i].x - x;
        const dy = bucket[i].y - y;
        if (Math.abs(dx) >= nearest || Math.abs(dy) >= nearest) continue;
        nearest = Math.min(nearest, Math.hypot(dx, dy));
        if (nearest <= best) return nearest;
      }
    }
    return nearest;
  }

  return { add, room };
}

/**
 * Lays the stars out oldest first, each a step from the one before, as a walk across the
 * frame. A place too close to an earlier star is tried again; the room each star needs is
 * fixed, not shared out, so the earlier stars never have to make way.
 */
export function layoutConstellationFigure(
  linkKey: string,
  dreamIds: readonly number[],
  { width, height, radius }: FigureFrame,
): FigureStar[] {
  const pad = radius * 1.6 + 2;
  const left = pad;
  const top = pad;
  const right = Math.max(left, width - pad);
  const bottom = Math.max(top, height - pad);
  const apart = radius * 3.4;
  const span = Math.min(right - left, bottom - top);
  const stars: FigureStar[] = [];
  const clampX = (x: number) => Math.min(right, Math.max(left, x));
  const clampY = (y: number) => Math.min(bottom, Math.max(top, y));
  const grid = spacingGrid(width, apart);
  const symbolHash = hashText(`${linkKey}|`);

  for (const dreamId of dreamIds) {
    const previous = stars.at(-1);
    const dreamHash = hashText(`${dreamId}|`, symbolHash);
    let best: { x: number; y: number; room: number } | null = null;
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      const seed = hashText(`${attempt}|`, dreamHash);
      const a = unit(seed, 'a');
      const b = unit(seed, 'b');
      let x: number;
      let y: number;
      if (!previous) {
        // The first star sits toward the middle, so the walk has room on every side.
        x = left + (0.25 + 0.5 * a) * (right - left);
        y = top + (0.25 + 0.5 * b) * (bottom - top);
      } else {
        const angle = a * Math.PI * 2;
        const step = (0.3 + 0.35 * b) * span + apart * 0.5;
        x = clampX(previous.x + Math.cos(angle) * step);
        y = clampY(previous.y + Math.sin(angle) * step);
      }
      const free = grid.room(x, y, best?.room ?? 0);
      if (!best || free > best.room) best = { x, y, room: free };
      if (free >= apart) break;
    }
    if (best) {
      const star = { dreamId, x: best.x, y: best.y };
      stars.push(star);
      grid.add(star);
    }
  }
  return stars;
}
