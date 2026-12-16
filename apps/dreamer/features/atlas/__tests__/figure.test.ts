import { describe, expect, it } from '@jest/globals';

import { layoutConstellationFigure, starAt, type FigureFrame, type FigureStar } from '../figure';

it('allows imprecise taps, resolves nearby stars and ignores empty sky', () => {
  const stars = [{ dreamId: 3, x: 48, y: 50 }, { dreamId: 4, x: 66, y: 50 }];
  expect(starAt(stars, 25, 50)).toBe(0);
  expect(starAt(stars, 61, 43)).toBe(1);
  expect(starAt(stars, 57, 110)).toBeUndefined();
  expect(starAt([], 48, 50)).toBeUndefined();
});

// The original exhaustive walk is the visual reference. Running it here keeps the comparison
// exact even when the host's trigonometric functions round differently.
function exhaustiveFigure(linkKey: string, ids: readonly number[], { width, height, radius }: FigureFrame) {
  const unit = (text: string) => {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
    return (hash >>> 0) / 0x100000000;
  };
  const pad = radius * 1.6 + 2;
  const right = Math.max(pad, width - pad);
  const bottom = Math.max(pad, height - pad);
  const apart = radius * 3.4;
  const span = Math.min(right - pad, bottom - pad);
  const stars: FigureStar[] = [];

  for (const dreamId of ids) {
    const previous = stars.at(-1);
    let best: FigureStar | undefined;
    let bestRoom = -Infinity;
    for (let attempt = 0; attempt < 12; attempt++) {
      const seed = `${linkKey}|${dreamId}|${attempt}`;
      const a = unit(`${seed}|a`);
      const b = unit(`${seed}|b`);
      const angle = a * Math.PI * 2;
      const step = (0.3 + 0.35 * b) * span + apart * 0.5;
      const x = previous
        ? Math.min(right, Math.max(pad, previous.x + Math.cos(angle) * step))
        : pad + (0.25 + 0.5 * a) * (right - pad);
      const y = previous
        ? Math.min(bottom, Math.max(pad, previous.y + Math.sin(angle) * step))
        : pad + (0.25 + 0.5 * b) * (bottom - pad);
      const free = stars.reduce((distance, star) => Math.min(distance, Math.hypot(star.x - x, star.y - y)), Infinity);
      if (free > bestRoom) {
        best = { dreamId, x, y };
        bestRoom = free;
      }
      if (free >= apart) break;
    }
    if (best) stars.push(best);
  }
  return stars;
}

describe('layoutConstellationFigure', () => {
  it.each([
    { linkKey: 'd:water', width: 151, height: 104, radius: 5.5, count: 8 },
    { linkKey: 'n:Étoile filante', width: 348.5, height: 230, radius: 5.5, count: 120 },
    { linkKey: 'p:river', width: 151, height: 104, radius: 5.5, count: 365 },
    { linkKey: 'p:ties', width: 0, height: 0, radius: 5, count: 16 },
    { linkKey: 'd:cat', width: 12, height: 103, radius: 4, count: 64 },
    { linkKey: 'd:moon', width: 120, height: 64, radius: 0, count: 16 },
  ])('preserves every coordinate for $count stars in $width × $height', (sample: FigureFrame & { linkKey: string; count: number }) => {
    const { linkKey, count, ...frame } = sample;
    const ids = Array.from({ length: count }, (_, day) => Date.UTC(2025, 0, day + 1, 7));
    expect(layoutConstellationFigure(linkKey, ids, frame)).toStrictEqual(exhaustiveFigure(linkKey, ids, frame));
  });
});
