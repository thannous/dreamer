import { searchSymbols } from '@/apps/dreamer/features/symbols/dictionary';

describe('symbolDictionaryService', () => {
  it.each([
    ['agua', 'water'],
    ['coracao', 'heart'],
    ['mae', 'mother'],
    ['passaro', 'bird'],
  ])('finds Portuguese symbol names without typed diacritics', (query, symbolId) => {
    expect(searchSymbols(query, 'pt').map((symbol) => symbol.id)).toContain(symbolId);
  });
});
