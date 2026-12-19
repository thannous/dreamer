import { describe, expect, it } from '@jest/globals';
import type { DreamAnalysis, DreamType } from '@/apps/dreamer/core/types';

import { starCrystal, starIdentity, STAR_COLORS } from '../starCrystal';

const dream: DreamAnalysis = {
  id: 12345, title: 'Sky', dreamType: 'Lucid Dream', transcript: '', interpretation: '',
  shareableQuote: '', chatHistory: [], imageUrl: '',
  emotions: [{ name: 'Joie', insight: '' }, { name: 'Serenity', insight: '' }],
};

describe('the stars on the night map', () => {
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
