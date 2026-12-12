const SYMBOL_ATLAS_COLUMNS = 8;

function normalizePageTitle(title) {
  return String(title || '').replace(/\s*\|\s*Noctalia\s*$/i, '').trim();
}

function normalizeDictionarySearchText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase()
    .trim();
}

// A leading space marks the beginning of each word. Prefix checks can then
// use includes() without splitting every card or allocating arrays per key.
function indexDictionaryEntry({ title, slug, content, aliases = [] }) {
  const words = (text) => ' ' + text.replace(/[^\p{L}\p{N}]+/gu, ' ');
  const phrases = aliases.map(normalizeDictionarySearchText);
  const normalizedTitle = normalizeDictionarySearchText(title);
  const normalizedSlug = normalizeDictionarySearchText(slug);
  return {
    title: normalizedTitle,
    slug: normalizedSlug,
    titleWords: words(normalizedTitle),
    slugWords: words(normalizedSlug),
    phrases,
    // Prefix matching must still include the phrase while it is being typed.
    contentWords: words([normalizeDictionarySearchText(content), ...phrases].join(' ')),
  };
}

function prepareDictionaryQuery(query, previousText = '') {
  const text = normalizeDictionarySearchText(query);
  const prefixes = (text.match(/[\p{L}\p{N}]+/gu) || []).map((word) => ' ' + word);
  // Extending a prefix or adding another word cannot introduce a new match.
  // The first word after punctuation starts a search from scratch.
  const narrows = text.startsWith(previousText) && /[\p{L}\p{N}]/u.test(previousText);
  return { text, prefixes, narrows };
}

function scoreIndexedDictionaryEntry({ text, prefixes, narrows }, entry, previousScore) {
  if (narrows && previousScore === Infinity) return Infinity;
  if (!text) return 0;
  if (!prefixes.length) return Infinity;
  if (entry.title === text) return 0;
  if (entry.slug === text || entry.phrases.includes(text)) return 1;
  if (entry.title.startsWith(text)) return 2;

  let allInTitle = true;
  let allInSlug = true;
  for (const prefix of prefixes) {
    const inTitle = entry.titleWords.includes(prefix);
    const inSlug = entry.slugWords.includes(prefix);
    if (!inTitle && !inSlug && !entry.contentWords.includes(prefix)) return Number.POSITIVE_INFINITY;
    if (!inTitle) allInTitle = false;
    if (!inSlug) allInSlug = false;
  }
  if (allInTitle) return 3;
  return allInSlug ? 4 : 5;
}

function scoreDictionarySearchMatch({ query, ...entry }) {
  return scoreIndexedDictionaryEntry(prepareDictionaryQuery(query), indexDictionaryEntry(entry));
}

function renderDictionarySearchScript() {
  return [
    normalizeDictionarySearchText,
    indexDictionaryEntry,
    prepareDictionaryQuery,
    scoreIndexedDictionaryEntry,
  ].join('\n');
}

function getSymbolAtlasPosition(
  index,
  totalSymbols = SYMBOL_ATLAS_COLUMNS * SYMBOL_ATLAS_COLUMNS,
  columns = SYMBOL_ATLAS_COLUMNS
) {
  const safeColumns = Math.max(2, Number(columns) || SYMBOL_ATLAS_COLUMNS);
  const safeIndex = Math.max(0, Number(index) || 0);
  const col = safeIndex % safeColumns;
  const row = Math.floor(safeIndex / safeColumns);
  const totalRows = Math.max(1, Math.ceil(totalSymbols / safeColumns));
  const maxColumnStep = safeColumns - 1;
  const maxRowStep = Math.max(1, totalRows - 1);
  return {
    x: `${((col / maxColumnStep) * 100).toFixed(3)}%`,
    y: `${((row / maxRowStep) * 100).toFixed(3)}%`,
  };
}

function prepareDictionarySymbols(symbols, lang, columns = SYMBOL_ATLAS_COLUMNS) {
  const allSymbols = Array.isArray(symbols) ? symbols : [];
  const safeColumns = Math.max(2, Number(columns) || SYMBOL_ATLAS_COLUMNS);
  const categoryCounts = {};
  const groups = {};

  allSymbols.forEach((symbol) => {
    categoryCounts[symbol.category] = (categoryCounts[symbol.category] || 0) + 1;
  });

  [...allSymbols]
    .sort((a, b) => a[lang].name.localeCompare(b[lang].name, lang))
    .forEach((symbol) => {
      const firstChar = symbol[lang].name[0].toUpperCase();
      if (!groups[firstChar]) groups[firstChar] = [];
      groups[firstChar].push(symbol);
    });

  return {
    categoryCounts,
    groups,
    letters: Object.keys(groups).sort((a, b) => a.localeCompare(b, lang)),
    symbolAtlasRows: Math.max(1, Math.ceil(allSymbols.length / safeColumns)),
    symbolAtlasPositions: new Map(
      allSymbols.map((symbol, index) => [
        symbol.id,
        getSymbolAtlasPosition(index, allSymbols.length, safeColumns),
      ])
    ),
  };
}

module.exports = {
  SYMBOL_ATLAS_COLUMNS,
  getSymbolAtlasPosition,
  normalizeDictionarySearchText,
  normalizePageTitle,
  prepareDictionarySymbols,
  renderDictionarySearchScript,
  scoreDictionarySearchMatch,
};
