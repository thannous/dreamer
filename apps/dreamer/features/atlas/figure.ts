/**
 * A constellation's figure, drawn the same at every visit: each star's place comes from a
 * hash of the symbol's link key and its dream's id, and depends only on the stars before it.
 * A new dream therefore adds a star at the end of the thread and never moves the others.
 */

export type FigureStar = { dreamId: number; x: number; y: number };

export type FigureFrame = {
  width: number;
  height: number;
  /** The star's drawn radius: keeps stars inside the frame and apart from one another. */
  radius: number;
};

/** Places tried for a star before it settles for the roomiest of them. */
const ATTEMPTS = 12;

/** FNV-1a over a string, as a number in [0, 1). Same text, same number, on every device. */
function unit(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) / 0x100000000;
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
  const room = (x: number, y: number) =>
    stars.reduce((nearest, star) => Math.min(nearest, Math.hypot(star.x - x, star.y - y)), Infinity);

  for (const dreamId of dreamIds) {
    const previous = stars.at(-1);
    let best: { x: number; y: number; room: number } | null = null;
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      const seed = `${linkKey}|${dreamId}|${attempt}`;
      const a = unit(`${seed}|a`);
      const b = unit(`${seed}|b`);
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
      const free = room(x, y);
      if (!best || free > best.room) best = { x, y, room: free };
      if (free >= apart) break;
    }
    if (best) stars.push({ dreamId, x: best.x, y: best.y });
  }
  return stars;
}
