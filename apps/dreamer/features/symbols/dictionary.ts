import type {
  DreamSymbol,
  SymbolCategory,
  SymbolCategoryInfo,
  SymbolLanguage,
} from '@/apps/dreamer/features/symbols/types';
import type { SymbolContentMap } from '@/apps/dreamer/features/symbols/content';

// The index of the app copy (ids, categories, names, related symbols); regenerate
// with `npm run symbols:dictionary:sync` after editing data/dream-symbols*.json.
// Short descriptions and questions load per language from ./content,
// full interpretations from ./extendedContent.
import symbolsDataJson from '@/data/app/dream-symbols.json';

type IconSymbolName = Parameters<typeof import('@/shared/ui/icon-symbol').IconSymbol>[0]['name'];

const symbolsData = symbolsDataJson as {
  categories: Record<SymbolCategory, SymbolCategoryInfo>;
  symbols: DreamSymbol[];
};

const ALL_SYMBOLS = symbolsData.symbols;
const SYMBOLS_BY_ID = new Map(ALL_SYMBOLS.map((symbol) => [symbol.id, symbol]));
const CATEGORY_LIST = Object.keys(symbolsData.categories) as SymbolCategory[];
const POPULAR_SYMBOLS = ALL_SYMBOLS
  .filter((s) => s.priority === 1)
  .sort((a, b) => a.priority - b.priority);
const SYMBOLS_BY_CATEGORY = new Map<SymbolCategory, DreamSymbol[]>(
  CATEGORY_LIST.map((category) => [
    category,
    ALL_SYMBOLS
      .filter((symbol) => symbol.category === category)
      .sort((a, b) => a.priority - b.priority),
  ]),
);

export function getAllSymbols(): DreamSymbol[] {
  return ALL_SYMBOLS;
}

export function getPopularSymbols(): DreamSymbol[] {
  return POPULAR_SYMBOLS;
}

export function getCategoryList(): SymbolCategory[] {
  return CATEGORY_LIST;
}

export function getSymbolById(id: string): DreamSymbol | undefined {
  return SYMBOLS_BY_ID.get(id);
}

export function getRelatedSymbols(symbol: DreamSymbol): DreamSymbol[] {
  const seen = new Set<string>();
  const related: DreamSymbol[] = [];

  for (const relatedId of symbol.relatedSymbols) {
    if (seen.has(relatedId) || relatedId === symbol.id) continue;

    const relatedSymbol = SYMBOLS_BY_ID.get(relatedId);
    if (!relatedSymbol) continue;

    seen.add(relatedId);
    related.push(relatedSymbol);
  }

  return related;
}

export function getSymbolsByCategory(category: SymbolCategory): DreamSymbol[] {
  return SYMBOLS_BY_CATEGORY.get(category) ?? [];
}

const withoutAccents = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

const normalizeSearchValue = (value: string) => withoutAccents(value).toLowerCase();

/** Matches names, and the short descriptions of `content` once it is loaded. */
export function searchSymbols(
  query: string, language: SymbolLanguage, content?: SymbolContentMap, normalizeField = normalizeSearchValue,
): DreamSymbol[] {
  const normalizedQuery = normalizeSearchValue(query);
  if (!normalizedQuery) {
    return ALL_SYMBOLS;
  }

  return ALL_SYMBOLS.filter((s) => {
    const description = content?.[s.id]?.shortDescription;
    return (
      normalizeField(s.names[language] ?? s.names.en).includes(normalizedQuery) ||
      (description !== undefined && normalizeField(description).includes(normalizedQuery))
    );
  });
}

/** One dictionary screen and language. Only catalog fields are cached, never typed queries. */
export function createSymbolIndex(language: SymbolLanguage) {
  const fields = new Map<string, string>();
  const collator = new Intl.Collator(language, { sensitivity: 'base' });
  const ordered = ALL_SYMBOLS.map(symbol => {
    const name = symbol.names[language] ?? symbol.names.en;
    const key = withoutAccents(name);
    fields.set(name, key.toLowerCase());
    const first = key[0]?.toUpperCase() ?? '#';
    return { symbol, key, letter: /[A-Z]/.test(first) ? first : '#' };
  }).sort((a, b) => collator.compare(a.key, b.key));
  // Descriptions load after names. Fold them lazily on the first search.
  const normalizeField = (field: string) => {
    let value = fields.get(field);
    if (value === undefined) {
      value = normalizeSearchValue(field);
      fields.set(field, value);
    }
    return value;
  };
  return {
    search: (query: string, content?: SymbolContentMap) => searchSymbols(query, language, content, normalizeField),
    byLetter(matches: DreamSymbol[]) {
      const visible = matches === ALL_SYMBOLS ? undefined : new Set(matches);
      const groups = new Map<string, DreamSymbol[]>();
      for (const { symbol, letter } of ordered) {
        if (visible && !visible.has(symbol)) continue;
        const group = groups.get(letter);
        if (group) group.push(symbol);
        else groups.set(letter, [symbol]);
      }
      return groups;
    },
  };
}

const CATEGORY_ICONS: Record<SymbolCategory, IconSymbolName> = {
  nature: 'leaf.fill',
  animals: 'pawprint.fill',
  body: 'figure.walk',
  places: 'building.2.fill',
  objects: 'cube.fill',
  actions: 'bolt.fill',
  people: 'person.2.fill',
  celestial: 'moon.stars.fill',
};

export function getCategoryIcon(category: SymbolCategory): IconSymbolName {
  return CATEGORY_ICONS[category];
}

export function getCategoryName(category: SymbolCategory, language: SymbolLanguage): string {
  const info = symbolsData.categories[category];
  return info?.[language] ?? info?.en ?? category;
}

export function parseHtmlParagraphs(html: string): string[] {
  return html
    .split('</p>')
    .map((p) => p.replace(/<p>/g, '').trim())
    .filter(Boolean);
}
