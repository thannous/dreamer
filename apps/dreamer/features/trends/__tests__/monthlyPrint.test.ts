import { describe, expect, it } from '@jest/globals';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { createPrintAlbum, designPrint, isClosedMonth, printPoint, printRequest } from '../monthlyPrint';
import { printMonths } from '../skyWorlds';

function entry(month: number, day: number, tags: string[], emotion = 'Joy'): DreamAnalysis {
  const id = new Date(2026, month - 1, day, 7).getTime();
  return {
    id, isAnalyzed: true, analyzedAt: id + 30, analysisStatus: 'done', transcript: 'Water is only in this transcript.',
    title: 'Private title', interpretation: 'Private interpretation', imageUrl: '', shareableQuote: '', chatHistory: [],
    theme: 'mystical', dreamType: 'Symbolic Dream', emotions: [{ name: emotion, insight: '' }],
    symbols: tags.map(name => ({ name, meaning: '', symbolId: name })),
  };
}

describe('personal monthly woodcuts', () => {
  it.each([
    ['butterfly', 'garden', 'garden', 'wings'], ['flying', 'house', 'heights', 'house'],
    ['mountain', 'train', 'ridge', 'train'], ['forest', 'door', 'forest', 'door'],
    ['city', 'stairs', 'city', 'stairs'], ['forest', 'deer', 'snow', 'stag'],
  ])('pairs %s with %s in any calendar month', (a: string, b: string, setting: string, figure: string) => {
    const nights = [entry(3, 1, [a, b]), entry(3, 10, [a, a, b]), entry(3, 28, [a])];
    expect(designPrint(nights, 'en')).toMatchObject({ setting, figure, headline: figure, ink: 'amber' });
    expect(designPrint(nights, 'fr').motifs.map(item => item.count)).toEqual([3, 2]);
  });

  it('reuses opened pages locally and rebuilds them for a new journal or language', () => {
    const nights = [entry(3, 5, ['door']), entry(1, 10, ['deer'])];
    const album = createPrintAlbum(nights, 'fr');
    const [march, january] = album.months();
    const first = album.design(march);
    expect(album.design(january).figure).toBe('stag');
    expect(album.months()[0]).toBe(march);
    expect(album.design(march)).toBe(first);
    const changed = createPrintAlbum([...nights, entry(3, 21, ['door'])], 'fr');
    expect(changed.design(changed.months()[0]).motifs[0].count).toBe(2);
    expect(first.motifs[0].count).toBe(1);
    const english = createPrintAlbum(nights, 'en');
    expect(english.design(english.months()[0]).motifs[0].name).not.toEqual(first.motifs[0].name);
  });

  it('changes the clearing across years and does not let the other edition affect it', () => {
    const old = entry(10, 4, ['forest', 'door']);
    old.id = new Date(2025, 9, 4).getTime();
    const [later, earlier] = printMonths([old, entry(10, 9, ['forest', 'deer'])]);
    expect(designPrint(earlier.dreams, 'fr').figure).toBe('door');
    expect(designPrint(later.dreams, 'fr').figure).toBe('stag');
    expect(isClosedMonth(earlier.month, later.month)).toBe(true);
    expect(isClosedMonth(later.month, new Date(2026, 9, 31, 23, 59).getTime())).toBe(false);
    expect(isClosedMonth(later.month, new Date(2026, 10, 1).getTime())).toBe(true);
  });

  it('keeps personal names local and separates the last light from the dominant feeling', () => {
    const nights = [entry(4, 3, []), entry(4, 6, []), entry(4, 21, [], 'Serenity')];
    for (const dream of nights) dream.symbols = [{ key: 'secret-01', name: 'La porte de Camille', meaning: 'an old memory' }];
    const design = designPrint(nights, 'fr');
    expect(design).toMatchObject({ figure: 'door', mood: 'joy', horizon: 'jade', first: 'joy', last: 'serenity' });
    expect(design.motifs).toEqual([{ name: 'La porte de Camille', count: 3, personal: true }]);
    expect(design.seal).toBeDefined();
    expect(design.seal).toEqual(designPrint(nights.slice(1), 'en').seal);
    expect(design.seal).not.toContain('Camille');
    expect(printRequest(nights[0].id, design)).toEqual({
      action: 'create', month: 4, offset: new Date(2026, 4, 1).getTimezoneOffset(),
      setting: 'forest', figure: 'door', variation: expect.any(Number), ink: 'amber', horizon: 'jade',
    });
  });

  it('only uses water for a named motif and never infers one from unanalysed text or stale tags', () => {
    const water = entry(4, 7, ['water']);
    expect(designPrint([water], 'fr').setting).toBe('ocean');
    const page = designPrint([{ ...water, analysisStatus: 'pending' }], 'fr');
    expect(page.setting).not.toBe('ocean');
    expect(page.motifs).toHaveLength(0);
    expect(page.mood).toBeUndefined();
    expect(page).toEqual(designPrint([{ ...water, analysisStatus: 'pending' }], 'de'));
  });

  it('varies sparse months with the same theme without inventing detected symbols', () => {
    const prints = [1, 2, 3].map(month => designPrint([entry(month, 7, [])], 'fr'));
    expect(new Set(prints.map(print => print.setting)).size).toBe(3);
    expect(designPrint([{ ...entry(1, 7, []), theme: undefined }], 'fr')).toEqual(prints[0]);
    for (const print of prints) {
      expect(print.setting).not.toBe('ocean');
      expect(print.motifs).toEqual([]);
    }
  });

  it('positions real dates reproducibly and keeps adjacent targets apart at compact size', () => {
    const nights = [1, 5, 9, 16, 23, 31].map(day => entry(8, day, []).id);
    const points = nights.map((id, i) => printPoint(id, i, 6));
    expect(points[0]).toEqual(printPoint(nights[0], 0, 6));
    expect(points[0]).not.toEqual(printPoint(nights[1], 0, 6));
    for (const [i, p] of points.entries()) for (const q of points.slice(i + 1)) {
      expect(Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y)) * 260 / 400).toBeGreaterThan(44);
    }
  });
});
