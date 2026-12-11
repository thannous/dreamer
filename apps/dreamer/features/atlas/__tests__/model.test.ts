import { describe, expect, it } from '@jest/globals';

import { isFullMoonDream } from '@/apps/dreamer/core/dream/fullMoon';
import type { DreamAnalysis, DreamType } from '@/apps/dreamer/core/types';
import { buildSymbolIndex } from '@/apps/dreamer/features/symbols/links';
import {
  buildConstellationAtlas,
  constellationHref,
  constellationParam,
  countConstellations,
  describeConstellation,
  linkKeyFromParam,
  GREAT_CONSTELLATION_STARS,
  MAX_FORMING_SHOWN,
} from '@/apps/dreamer/features/atlas/model';
import { layoutConstellationFigure } from '@/apps/dreamer/features/atlas/figure';

const DAY = 24 * 60 * 60 * 1000;
const at = (month: number, day: number, hour = 7) => new Date(2026, month - 1, day, hour).getTime();
// Mornings that are not the day after a full moon, so only the full-moon test earns that seal.
const plainDays = Array.from({ length: 60 }, (_, i) => at(9, 1) + i * DAY).filter((day) => !isFullMoonDream(day));
const plain = (n: number) => plainDays[n];

const analyzed = (id: number, keys: readonly string[], dreamType: DreamType = 'Symbolic Dream'): DreamAnalysis => ({
  id,
  transcript: 'x',
  title: `Dream ${id}`,
  interpretation: 'A reading',
  shareableQuote: '',
  imageUrl: '',
  chatHistory: [],
  dreamType,
  isAnalyzed: true,
  analysisStatus: 'done',
  analyzedAt: id + 1,
  symbols: keys.map((key) => ({ name: key, meaning: '', key: `zz-${key}` })),
});
const atlasOf = (dreams: readonly DreamAnalysis[]) => buildConstellationAtlas(buildSymbolIndex(dreams, 'en'));
const keysOf = (atlas: ReturnType<typeof atlasOf>) => atlas.constellations.map((c) => c.symbol.linkKey);

describe('constellation atlas', () => {
  // A symbol seen once is not yet a constellation; its return in a second analyzed dream makes it one.
  it('counts a symbol as a constellation from its second dream, dated by that dream', () => {
    const atlas = atlasOf([
      analyzed(plain(0), ['river', 'key']),
      analyzed(plain(3), ['river']),
      analyzed(plain(5), ['river']),
    ]);
    expect(keysOf(atlas)).toEqual(['p:zz-river']);
    expect(atlas.constellations[0].dreams).toHaveLength(3);
    expect(atlas.constellations[0].discoveredAt).toBe(plain(3));
    expect(atlas.formingCount).toBe(1);
    expect(countConstellations(buildSymbolIndex([analyzed(plain(0), ['river']), analyzed(plain(1), ['river'])], 'en'))).toBe(1);
  });

  // The atlas opens on the constellation the dreamer discovered last.
  it('lists the most recently discovered constellation first', () => {
    const atlas = atlasOf([
      analyzed(plain(0), ['tower', 'sea']),
      analyzed(plain(2), ['tower']),
      analyzed(plain(4), ['sea', 'bird']),
      analyzed(plain(6), ['bird', 'tower']),
    ]);
    // Discovered on days 2 (tower), 4 (sea) and 6 (bird).
    expect(keysOf(atlas)).toEqual(['p:zz-bird', 'p:zz-sea', 'p:zz-tower']);
  });

  // The faint entries show how many symbols wait for their return, and only the newest few of them.
  it('counts every symbol seen once and shows the six most recent', () => {
    const lone = Array.from({ length: 9 }, (_, i) => analyzed(plain(i), [`lone${i}`]));
    const atlas = atlasOf(lone);
    expect(atlas.constellations).toHaveLength(0);
    expect(atlas.formingCount).toBe(9);
    expect(atlas.forming).toHaveLength(MAX_FORMING_SHOWN);
    expect(atlas.forming.map((f) => f.symbol.linkKey)).toEqual(
      [8, 7, 6, 5, 4, 3].map((i) => `p:zz-lone${i}`),
    );
  });

  // A constellation one of whose dreams followed a full moon wears the full moon seal.
  it('seals a constellation with the full moon when one of its dreams followed one', () => {
    const fullMoonMorning = Array.from({ length: 40 }, (_, i) => at(10, 1) + i * DAY).find(isFullMoonDream);
    expect(fullMoonMorning).toBeDefined();
    const atlas = atlasOf([
      analyzed(plain(0), ['moon', 'stone']),
      analyzed(fullMoonMorning!, ['moon']),
      analyzed(plain(1), ['stone']),
    ]);
    const seals = Object.fromEntries(atlas.constellations.map((c) => [c.symbol.linkKey, c.seals]));
    expect(seals['p:zz-moon']).toEqual(['full_moon']);
    expect(seals['p:zz-stone']).toEqual([]);
  });

  // A constellation that passed through a lucid dream wears the lucid seal.
  it('seals a constellation as lucid when one of its dreams was lucid', () => {
    const atlas = atlasOf([analyzed(plain(0), ['door']), analyzed(plain(1), ['door'], 'Lucid Dream')]);
    expect(atlas.constellations[0].seals).toEqual(['lucid']);
  });

  // Seven stars or more make a great constellation.
  it('seals a constellation as great from seven stars', () => {
    const six = Array.from({ length: GREAT_CONSTELLATION_STARS - 1 }, (_, i) => analyzed(plain(i), ['wolf']));
    expect(atlasOf(six).constellations[0].seals).toEqual([]);
    const seven = [...six, analyzed(plain(10), ['wolf'])];
    expect(atlasOf(seven).constellations[0].seals).toEqual(['great']);
  });
});

describe('constellation figure', () => {
  const frame = { width: 150, height: 104, radius: 5 };
  const ids = [plain(0), plain(3), plain(7), plain(9)];

  // The same symbol draws the same figure at every visit.
  it('is the same for the same symbol and dreams', () => {
    expect(layoutConstellationFigure('p:zz-river', ids, frame)).toEqual(layoutConstellationFigure('p:zz-river', ids, frame));
    expect(layoutConstellationFigure('p:zz-sea', ids, frame)).not.toEqual(layoutConstellationFigure('p:zz-river', ids, frame));
  });

  // A new dream adds a star at the end without moving the stars the dreamer already knows.
  it('keeps every star in place when a dream is added', () => {
    const before = layoutConstellationFigure('p:zz-river', ids, frame);
    const after = layoutConstellationFigure('p:zz-river', [...ids, plain(12)], frame);
    expect(after).toHaveLength(before.length + 1);
    expect(after.slice(0, before.length)).toEqual(before);
  });

  // Stars stay inside their patch of sky and do not sit on one another.
  it('keeps stars inside the frame and apart', () => {
    const many = Array.from({ length: 8 }, (_, i) => plain(i));
    const stars = layoutConstellationFigure('d:water', many, frame);
    for (const star of stars) {
      expect(star.x).toBeGreaterThanOrEqual(0);
      expect(star.x).toBeLessThanOrEqual(frame.width);
      expect(star.y).toBeGreaterThanOrEqual(0);
      expect(star.y).toBeLessThanOrEqual(frame.height);
    }
    for (let i = 0; i < stars.length; i++) {
      for (let j = i + 1; j < stars.length; j++) {
        expect(Math.hypot(stars[i].x - stars[j].x, stars[i].y - stars[j].y)).toBeGreaterThan(frame.radius * 2);
      }
    }
  });
});

describe('constellation page link', () => {
  // The page's path segment carries no colon: `d:water` reads `d.water`, and reads back.
  it('turns every kind of link key into a segment and back', () => {
    for (const linkKey of ['d:water', 'p:guiding-light', 'n:Grand arbre / nuit', 'p:a.b']) {
      const param = constellationParam(linkKey);
      expect(param).not.toContain(':');
      expect(linkKeyFromParam(param)).toBe(linkKey);
    }
    expect(constellationParam('d:water')).toBe('d.water');
    expect(constellationHref('p:guiding-light')).toEqual({ pathname: '/constellation/[key]', params: { key: 'p.guiding-light' } });
  });

  // A hand-written colon still leads to its page; anything else names no constellation.
  it('reads a colon link and refuses a segment that names no symbol', () => {
    expect(linkKeyFromParam('d:water')).toBe('d:water');
    expect(linkKeyFromParam(['p.lamp', 'x'])).toBe('p:lamp');
    for (const param of [undefined, '', 'water', 'x.water', 'd.', 'dd.water']) expect(linkKeyFromParam(param)).toBeNull();
  });

  // The page and the atlas agree on what a symbol is: a constellation from its second dream.
  it('describes a symbol as the atlas does', () => {
    const index = buildSymbolIndex([analyzed(plain(0), ['river', 'bird']), analyzed(plain(1), ['river'])], 'en');
    const river = describeConstellation(index.symbols.get('p:zz-river')!);
    expect(river?.kind).toBe('constellation');
    expect(river?.kind === 'constellation' && river.constellation.discoveredAt).toBe(plain(1));
    expect(describeConstellation(index.symbols.get('p:zz-bird')!)?.kind).toBe('forming');
  });
});
