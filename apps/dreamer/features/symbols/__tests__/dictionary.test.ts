import { createSymbolIndex, getAllSymbols, searchSymbols } from '@/apps/dreamer/features/symbols/dictionary';
import { loadSymbolContent } from '../content';

describe('symbolDictionaryService', () => {
  it('keeps every full French name first with descriptions loaded, without duplicates', async () => {
    const index = createSymbolIndex('fr');
    const content = await loadSymbolContent('fr');
    expect(getAllSymbols()).toHaveLength(260);
    for (const symbol of getAllSymbols()) {
      const groups = index.searchGroups(symbol.names.fr, content);
      expect(groups[0].type).toBe('exact');
      expect(groups[0].data[0]?.id).toBe(symbol.id);
      const ids = groups.flatMap(group => group.data.map(item => item.id));
      expect(new Set(ids).size).toBe(ids.length);
      expect(index.search(symbol.names.fr, content)[0]?.id).toBe(symbol.id);
    }
  });

  it('shows real mentions of Vent without including souvent or ventre', async () => {
    const index = createSymbolIndex('fr');
    const content = await loadSymbolContent('fr');
    const [exact, , descriptions] = index.searchGroups('vent', content);
    expect(exact.data.map(item => item.id)).toEqual(['wind']);
    expect(descriptions.data.map(item => item.id)).toEqual(expect.arrayContaining(['storm', 'tornado']));
    expect(descriptions.data.every(item => /\bvent\b/i.test(content[item.id].shortDescription))).toBe(true);
    expect(index.search('poursuiv', content).map(item => item.id)).toContain('police');
  });

  it('matches ligatures in names and descriptions in both directions', () => {
    const index = createSymbolIndex('fr');
    const content = {
      water: { shortDescription: 'Un cœur bleu', askYourself: [] },
      police: { shortDescription: 'Un coeur rouge', askYourself: [] },
    };
    for (const query of ['coeur', 'cœur', ' CŒUR ']) {
      const [exact, , descriptions] = index.searchGroups(query, content);
      expect(exact.data[0]?.names.fr).toBe('Cœur');
      expect(descriptions.data.map(({ id }) => id).sort()).toEqual(['police', 'water']);
      expect(searchSymbols(query, 'fr', content)[0]?.id).toBe('heart');
    }
  });

  it('finds Œufs with or without the ligature and lists it under O', () => {
    const index = createSymbolIndex('fr');
    for (const query of ['Œufs', 'oeufs']) {
      const matches = index.search(query);
      expect(matches[0]?.id).toBe('eggs');
      expect(index.byLetter(matches).get('O')).toContainEqual(expect.objectContaining({ id: 'eggs' }));
    }
  });

  it.each(['en', 'fr', 'es', 'de', 'it', 'pt'] as const)('preserves %s search results and alphabetical grouping', async lang => {
    const index = createSymbolIndex(lang);
    const content = await loadSymbolContent(lang);
    const collator = new Intl.Collator(lang, { sensitivity: 'base' });
    const key = (word: string) => word.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
      .replace(/œ/gi, 'oe').replace(/æ/gi, 'ae');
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
