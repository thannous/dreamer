import { describe, expect, it } from '@jest/globals';
import type { DreamAnalysis, DreamType } from '@/apps/dreamer/core/types';

import { starCrystal, starIdentity, STAR_COLORS } from '../starCrystal';
import { prepareCrystalPaths } from '../crystalPaths';

const dream: DreamAnalysis = {
  id: 12345, title: 'Sky', dreamType: 'Lucid Dream', transcript: '', interpretation: '',
  shareableQuote: '', chatHistory: [], imageUrl: '',
  emotions: [{ name: 'Joie', insight: '' }, { name: 'Serenity', insight: '' }],
};

describe('the stars on the night map', () => {
  it('reveals only complete crystals, preserving colors, shades and reflections through a replay', () => {
    const stars = Array.from({ length: 5 }, (_, i) => ({
      dream: { ...dream, id: i + 1, emotions: i % 2 ? [] : dream.emotions },
      x: 25 * i, y: 80, radius: 9, analyzed: i !== 2, fullMoon: i === 3,
    }));
    const paths = prepareCrystalPaths(stars, 'serenity');
    const expected = stars.map(star => {
      const { color, type, seed } = starIdentity(star.dream, star.analyzed, 'serenity');
      return { color, analyzed: star.analyzed, ...starCrystal(type, seed, star.x, star.y, star.radius) };
    });
    expect(paths.gems.map(gem => gem.color)).toEqual(expected.map(gem => gem.color));
    for (const shown of [0, 1, 3, 5, 2, 5]) {
      const lit = expected.slice(0, shown);
      for (const { color, path } of paths.colors) {
        expect(path(shown)).toBe(lit.filter(gem => gem.color === color).map(gem => gem.outline).join(''));
      }
      paths.shades.forEach((path, i) => {
        expect(path(shown)).toBe(lit.flatMap(gem => gem.faces).filter(face => face.shade === i).map(face => face.path).join(''));
      });
      expect(paths.cores(shown)).toBe(lit.map(({ centre }) => `M${centre.x} ${centre.y}h0.01`).join(''));
    }
    expect(paths.normals).toHaveLength(8);
    paths.normals.forEach((path, i) => {
      const faces = expected.filter(gem => gem.analyzed).flatMap(gem => gem.faces);
      expect(path).toBe(faces.filter(face => face.normal === i).map(face => face.path).join(''));
    });
    expect(prepareCrystalPaths(Array(33).fill(stars[0])).normals).toHaveLength(0);
  });

  it('colors only emotions present in this reading and keeps the same orientation', () => {
    const initial = starIdentity(dream, true);
    expect(initial).toMatchObject({ color: STAR_COLORS.joy, emotion: 'joy', type: 'Lucid Dream' });
    expect(starIdentity(dream, true, 'fear')).toEqual(initial);
    expect(starIdentity(dream, true, 'serenity')).toEqual({ ...initial, color: STAR_COLORS.serenity, emotion: 'serenity' });
    expect(starIdentity({ ...dream, remoteId: 3 }, true).seed).not.toBe(initial.seed);
  });
  it('keeps an unread dream silver and an unknown reading neutral', () => {
    expect(starIdentity(dream, false, 'joy')).toMatchObject({ color: '#BDCEE8', type: 'Unknown', emotion: undefined });
    const unknown = { ...dream, emotions: [], dreamType: 'Unknown' as const };
    expect(starIdentity(unknown, true)).toMatchObject({ type: 'Unknown', emotion: undefined, color: '#FFD598' });
    expect(new Set(Object.values(STAR_COLORS)).size).toBe(12);
  });
  it('projects six different silhouettes with both lit and shaded faces at the same touch point', () => {
    const types: DreamType[] = ['Lucid Dream', 'Recurring Dream', 'Symbolic Dream', 'Everyday Dream', 'Fantastical Dream', 'Nightmare'];
    const silhouettes = new Set<string>();
    for (const type of types) {
      const gem = starCrystal(type, 92, 50, 75, 10);
      silhouettes.add(gem.outline);
      expect(new Set(gem.faces.map(face => face.shade)).size).toBeGreaterThan(2);
      expect(Math.hypot(gem.centre.x - 50, gem.centre.y - 75)).toBeLessThan(3);
      expect(gem.outline).not.toMatch(/NaN|Infinity/);
      expect(starCrystal(type, 93, 50, 75, 10).outline).not.toBe(gem.outline);
    }
    expect(silhouettes.size).toBe(types.length);
  });
});
