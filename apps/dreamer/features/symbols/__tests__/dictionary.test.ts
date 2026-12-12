import { createSymbolIndex, getAllSymbols, searchSymbols } from '@/apps/dreamer/features/symbols/dictionary';
import { loadSymbolContent } from '../content';

describe('symbolDictionaryService', () => {
  it.each(['en', 'fr', 'es', 'de', 'it', 'pt'] as const)('preserves %s search results and alphabetical grouping', async lang => {
    const index = createSymbolIndex(lang);
    const content = await loadSymbolContent(lang);
    const collator = new Intl.Collator(lang, { sensitivity: 'base' });
    const key = (word: string) => word.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    for (const query of ['', 'a', ' É ', 'wat', 'ZZZ', 'ô', 'coracao']) {
      const matches = index.search(query, content);
      expect(matches).toEqual(searchSymbols(query, lang, content));
      const groups = index.byLetter(matches);
      const expected = [...matches].sort((a, b) => collator.compare(key(a.names[lang]), key(b.names[lang])));
      expect([...groups.values()].flat()).toEqual(expected);
      for (const [letter, rows] of groups) {
        expect(rows.every(row => (key(row.names[lang])[0]?.toUpperCase().match(/[A-Z]/)?.[0] ?? '#') === letter)).toBe(true);
      }
    }
  });

  it('uses newly loaded descriptions and avoids renormalizing them for every keystroke', () => {
    const index = createSymbolIndex('fr');
    const content = Object.fromEntries(getAllSymbols().map(({ id }) =>
      [id, { shortDescription: 'Forêt imaginaire ' + id, askYourself: [] }]));
    expect(index.search('foret imaginaire')).toEqual([]);
    const normalize = jest.spyOn(String.prototype, 'normalize');
    try {
      for (const query of ['fo', 'for', 'fore', 'foret', 'foret imaginaire']) {
        expect(index.search(query, content)).toHaveLength(getAllSymbols().length);
      }
      expect(normalize.mock.calls.length).toBeLessThanOrEqual(getAllSymbols().length + 5);
    } finally {
      normalize.mockRestore();
    }
    expect(index.search('foret imaginaire', {})).toEqual([]);
  });

  it.each([
    ['agua', 'water'],
    ['coracao', 'heart'],
    ['mae', 'mother'],
    ['passaro', 'bird'],
  ])('finds Portuguese symbol names without typed diacritics', (query, symbolId) => {
    expect(searchSymbols(query, 'pt').map((symbol) => symbol.id)).toContain(symbolId);
  });
});
