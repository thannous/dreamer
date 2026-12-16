import { describe, expect, it } from '@jest/globals';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { buildSymbolIndex } from '@/apps/dreamer/features/symbols/links';
import { buildDreamSky } from '../sky';
import { getPeriodSymbols } from '../symbols';
import { auroraNights, nightGap, orbitDirection, orbitPoint, passages, passageText, printMonths, skyWorlds } from '../skyWorlds';

const night = (day: number, emotions: string[] = [], read = true): DreamAnalysis => ({
  id: new Date(2026, 9, day, 6).getTime(),
  title: `Dream ${day}`,
  transcript: 'A new day. I was walking on water! A song.',
  shareableQuote: '',
  imageUrl: '',
  chatHistory: [],
  dreamType: 'Symbolic Dream',
  interpretation: read ? 'Reading' : '',
  analyzedAt: read ? new Date(2026, 9, day, 7).getTime() : undefined,
  isAnalyzed: read,
  analysisStatus: read ? 'done' : 'none',
  emotions: emotions.map(name => ({ name, insight: '' })),
});
const range = { start: new Date(2026, 9, 1).getTime(), end: new Date(2026, 9, 31).getTime() };

describe('the planetarium', () => {
  it('preserves a memory as a star without marking a night on the rail or monthly print', () => {
    const dreams = [night(1), { ...night(2), memory: { origin: 'remembered' as const } }];
    const sky = buildDreamSky(dreams, range, []);
    expect(sky.stars).toHaveLength(2);
    expect(sky.nights.filter((entry) => entry.dreamt)).toHaveLength(1);
    expect(printMonths(dreams)[0]).toMatchObject({ dreams, nights: 1 });
  });

  it('starts on the recurring symbol and keeps chronological access to all the dreams', () => {
    const symbols = [{ name: 'Water', meaning: 'Calm.', symbolId: 'water' }];
    const dreams = [{ ...night(5), symbols }, night(3), { ...night(2), symbols }, { ...night(6, [], false), symbols }];
    const period = getPeriodSymbols(buildSymbolIndex(dreams, 'en'), dreams.slice(0, 3).map(d => d.id));
    const sky = buildDreamSky(dreams, range, period);
    const worlds = skyWorlds(sky, 'All', String);
    expect(worlds.map(w => w.label)).toEqual(['Water', 'All']);
    expect(worlds[0].stars.map(s => s.dream.id)).toEqual([night(2).id, night(5).id]);
    expect(worlds[1].stars).toEqual(sky.stars);
  });

  it('uses repeated feelings only in the absence of a linked motif and excludes pending readings from the lights', () => {
    const dreams = [night(6, ['joy']), night(1, ['fear'], false), night(3, ['joy', 'afraid']), night(4)];
    const sky = buildDreamSky(dreams, range, []);
    const worlds = skyWorlds(sky, 'All', String);
    expect(worlds.map(w => w.id)).toEqual(['all', 'emotion:joy']);
    expect(auroraNights(worlds[0].stars).map(n => [n.dream.id, n.emotion])).toEqual([
      [night(3).id, 'joy'], [night(6).id, 'joy'],
    ]);
    expect(worlds[1].stars).toHaveLength(2);
  });

  it('matches a direct projection after multiple turns in either direction', () => {
    const tilt = -24 * Math.PI / 180;
    for (const turn of [-17, -0.5, 0, 0.34, 11]) {
      for (let i = 0; i < 6; i++) {
        const angle = Math.PI / 2 + i * Math.PI / 3;
        const point = orbitPoint(orbitDirection(angle), orbitDirection(turn), 390);
        const z = Math.sin(angle + turn) * Math.sqrt(1 - 0.66 ** 2);
        const r = 390 * 0.211 * 1.73 / (1 - 0.18 * z);
        const x = r * Math.cos(angle + turn);
        const y = r * 0.66 * Math.sin(angle + turn);
        expect(point.x).toBeCloseTo(x * Math.cos(tilt) - y * Math.sin(tilt), 8);
        expect(point.y).toBeCloseTo(x * Math.sin(tilt) + y * Math.cos(tilt), 8);
        expect(point.scale).toBeCloseTo((1 + 0.18 * z) / (1 - 0.18 * z), 8);
      }
    }
  });

  it('keeps the orbit within a small display even on the nearest arc', () => {
    const width = 280;
    for (let a = 0; a < 2 * Math.PI; a += 0.02) {
      const point = orbitPoint(orbitDirection(0), orbitDirection(a), width);
      expect(Math.abs(point.x) + 24).toBeLessThan(width / 2);
      expect(Math.abs(point.y) + 24).toBeLessThan(width * 0.8 * 0.49);
    }
    expect(orbitPoint(orbitDirection(Math.PI / 2), orbitDirection(0), width).scale)
      .toBeGreaterThan(orbitPoint(orbitDirection(-Math.PI / 2), orbitDirection(0), width).scale);
  });
});

describe('passages and monthly prints', () => {
  it('opens the widest gap first, then adjacent pairs without duplicating a two-dream link', () => {
    const stars = buildDreamSky([night(7), night(4), night(1)], range, []).stars;
    expect(passages(stars).map(([a, b]) => [a.id, b.id])).toEqual([
      [night(1).id, night(7).id], [night(1).id, night(4).id], [night(4).id, night(7).id],
    ]);
    expect(passages(stars.slice(1))).toHaveLength(1);
    expect(passages(stars.slice(2))).toEqual([]);
    expect(passageText(night(1), 'Water')).toBe('I was walking on water!');
    expect(passageText(night(1), 'tree')).toBe(night(1).transcript);
  });

  it('counts calendar nights across short intervals, clock changes and New Year', () => {
    expect(nightGap(new Date(2026, 2, 28, 23).getTime(), new Date(2026, 2, 30, 1).getTime())).toBe(2);
    const a = { ...night(1), id: new Date(2026, 11, 31, 23, 58).getTime() };
    const b = { ...night(1), id: new Date(2027, 0, 1, 0, 2).getTime() };
    const c = { ...b, id: b.id + 120000 };
    const entries = [c, a, b, { ...a, id: NaN }];
    expect(nightGap(a.id, b.id)).toBe(1);
    expect(nightGap(b.id, c.id)).toBe(0);
    expect(printMonths(entries)).toEqual([
      { month: new Date(2027, 0, 1).getTime(), dreams: [b, c], nights: 1 },
      { month: new Date(2026, 11, 1).getTime(), dreams: [a], nights: 1 },
    ]);
    expect(entries[0]).toBe(c);
  });
});
