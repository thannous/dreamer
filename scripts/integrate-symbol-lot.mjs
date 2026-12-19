#!/usr/bin/env node
/**
 * Integrates a staged symbol lot into the dictionary sources.
 *
 *   node scripts/integrate-symbol-lot.mjs data/symbol-lots/lot-260 --check
 *   node scripts/integrate-symbol-lot.mjs data/symbol-lots/lot-260
 *   node scripts/integrate-symbol-lot.mjs data/symbol-lots/lot-260 --date 2026-12-20 --no-guide
 *
 * A lot folder holds `images.json` (the order of the symbols), `symbols/<id>.json`
 * (one file per symbol, six languages) and optionally `guide.json` (a curation page).
 * The lot stays out of the dictionary until its images exist, because `npm run docs:build`
 * refuses a symbol without a dedicated image. This script only writes text:
 *
 *   data/dream-symbols.json                     the catalog entries, counts and date
 *   data/dream-symbols-extended.json            the long texts and the six variations
 *   docs-src/static/data/curation-pages.json    the guide, when the lot has one
 *
 * The lot README lists what remains after it (images, registries, counts in tests).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const LANGUAGES = ['en', 'fr', 'es', 'de', 'it', 'pt'];
// The folder of the symbol pages on the site, per catalog language. Portuguese pages carry no
// inline links (the catalog keeps three paragraphs and no method note for them).
const SYMBOL_PATHS = { en: 'en/symbols', fr: 'fr/symboles', es: 'es/simbolos', de: 'de/traumsymbole', it: 'it/simboli' };
const LINK_CLASS = 'text-dream-salmon hover:underline';
// An existing page whose last paragraph is the method note every linked language ends with.
const METHOD_REFERENCE_SYMBOL = 'gift';
const TOKEN = /\[\[s:([a-z0-9-]+)\|([^\]]+)\]\]/g;

const CATALOG_FILE = 'data/dream-symbols.json';
const EXTENDED_FILE = 'data/dream-symbols-extended.json';
const CURATION_FILE = 'docs-src/static/data/curation-pages.json';

function fail(message) {
  console.error(`integrate-symbol-lot: ${message}`);
  process.exit(1);
}

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relativePath), 'utf8'));
}

function writeJson(relativePath, value) {
  fs.writeFileSync(path.join(ROOT, relativePath), `${JSON.stringify(value, null, 2)}\n`);
}

function parseArgs(argv) {
  const args = { lot: null, check: false, guide: true, date: new Date().toISOString().slice(0, 10) };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--check') args.check = true;
    else if (arg === '--no-guide') args.guide = false;
    else if (arg === '--date') args.date = argv[(index += 1)];
    else if (!arg.startsWith('--') && !args.lot) args.lot = arg;
    else fail(`unknown argument ${arg}`);
  }
  if (!args.lot) fail('usage: node scripts/integrate-symbol-lot.mjs <lot folder> [--check] [--date YYYY-MM-DD] [--no-guide]');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(args.date || '')) fail('--date expects YYYY-MM-DD');
  return args;
}

// Lot sources are typed with plain spaces and straight apostrophes. French takes a no-break
// space before double punctuation and Italian a typographic apostrophe, like the catalog.
function typography(lang, text) {
  if (lang === 'fr') return text.replace(/ ([:;?!»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
  if (lang === 'it') return text.replace(/'/g, '\u2019');
  return text;
}

function methodParagraphs(extended) {
  const reference = extended.symbols[METHOD_REFERENCE_SYMBOL];
  if (!reference) fail(`${EXTENDED_FILE} has no "${METHOD_REFERENCE_SYMBOL}" entry to copy the method note from`);
  const paragraphs = {};
  for (const lang of Object.keys(SYMBOL_PATHS)) {
    const html = reference[lang].fullInterpretation;
    const paragraph = html.slice(html.lastIndexOf('<p>'));
    if (!paragraph.startsWith('<p><strong>') || !paragraph.includes('Noctalia') || !html.includes(`href="/${SYMBOL_PATHS[lang]}/`)) {
      fail(`the ${lang} page of "${METHOD_REFERENCE_SYMBOL}" no longer ends with the method note`);
    }
    paragraphs[lang] = paragraph;
  }
  return paragraphs;
}

function loadLot(lotDir) {
  const order = readJson(path.join(lotDir, 'images.json')).symbols.map((symbol) => symbol.id);
  const files = fs.readdirSync(path.join(ROOT, lotDir, 'symbols')).filter((file) => file.endsWith('.json'));
  const symbols = order.map((id) => {
    if (!files.includes(`${id}.json`)) fail(`${lotDir}/symbols/${id}.json is missing`);
    const symbol = readJson(path.join(lotDir, 'symbols', `${id}.json`));
    if (symbol.id !== id) fail(`${lotDir}/symbols/${id}.json declares the id "${symbol.id}"`);
    return symbol;
  });
  const extra = files.filter((file) => !order.includes(file.slice(0, -5)));
  if (extra.length) fail(`${lotDir}/symbols has files that images.json does not list: ${extra.join(', ')}`);
  const guidePath = path.join(lotDir, 'guide.json');
  const guide = fs.existsSync(path.join(ROOT, guidePath)) ? readJson(guidePath) : null;
  return { symbols, guide };
}

function validate(lot, catalog) {
  const errors = [];
  const existingIds = new Set(catalog.symbols.map((symbol) => symbol.id));
  const lotIds = new Set(lot.symbols.map((symbol) => symbol.id));
  const known = new Set([...existingIds, ...lotIds]);
  const slugs = Object.fromEntries(LANGUAGES.map((lang) => [lang, new Map(catalog.symbols.map((symbol) => [symbol[lang].slug, symbol.id]))]));

  for (const symbol of lot.symbols) {
    const at = (message) => errors.push(`${symbol.id}: ${message}`);
    if (!catalog.categories[symbol.category]) at(`unknown category "${symbol.category}"`);
    if (![1, 2, 3].includes(symbol.priority)) at('priority must be 1, 2 or 3');
    const related = symbol.relatedSymbols || [];
    if (new Set(related).size < 3) at('needs at least 3 distinct relatedSymbols');
    for (const id of related) if (id === symbol.id || !known.has(id)) at(`unknown related symbol "${id}"`);
    for (const lang of LANGUAGES) {
      const locale = symbol.locales?.[lang];
      if (!locale) {
        at(`missing ${lang}`);
        continue;
      }
      for (const field of ['slug', 'name', 'seoTitle', 'documentTitle', 'documentMetaDescription', 'shortDescription']) {
        if (typeof locale[field] !== 'string' || !locale[field].trim()) at(`${lang}: missing ${field}`);
      }
      const owner = slugs[lang].get(locale.slug);
      if (owner) at(`${lang}: the slug "${locale.slug}" already belongs to ${owner}`);
      slugs[lang].set(locale.slug, symbol.id);
      if (locale.askYourself?.length !== 3) at(`${lang}: expects 3 askYourself questions`);
      if (locale.faq?.length !== 4 || locale.faq.some((entry) => entry.length !== 2)) at(`${lang}: expects 4 [question, answer] pairs`);
      if (locale.variations?.length !== 6 || locale.variations.some((entry) => entry.length !== 2)) at(`${lang}: expects 6 [context, meaning] pairs`);
      if (locale.p?.length !== 3 || locale.p.some((paragraph) => !paragraph.startsWith('<strong>'))) at(`${lang}: expects 3 paragraphs that open with <strong>`);
      const text = JSON.stringify(locale);
      for (const [, id] of text.matchAll(TOKEN)) {
        if (lang === 'pt') at('pt: Portuguese pages carry no links');
        else if (!known.has(id)) at(`${lang}: link to the unknown symbol "${id}"`);
      }
      if (/[\u2014\u2013]/.test(text)) at(`${lang}: contains a dash (the charter forbids them)`);
    }
  }
  if (lot.guide) {
    for (const id of lot.guide.symbols) if (!known.has(id)) errors.push(`guide: unknown symbol "${id}"`);
    for (const lang of LANGUAGES) {
      for (const field of ['title', 'metaDescription', 'intro', 'outro']) {
        if (!lot.guide[lang]?.[field]) errors.push(`guide: ${lang} misses ${field}`);
      }
      if (!lot.guide.slugs?.[lang]) errors.push(`guide: ${lang} misses its slug`);
    }
  }
  if (errors.length) fail(`the lot is not ready:\n  - ${errors.join('\n  - ')}`);
}

function buildEntries(lot, catalog, methods, date) {
  const slugOf = (id, lang) =>
    (lot.symbols.find((symbol) => symbol.id === id)?.locales[lang] || catalog.symbols.find((symbol) => symbol.id === id)[lang]).slug;
  const resolveLinks = (lang, html) =>
    html.replace(TOKEN, (_, id, label) => `<a class="${LINK_CLASS}" href="/${SYMBOL_PATHS[lang]}/${slugOf(id, lang)}">${label}</a>`);

  return lot.symbols.map((symbol) => {
    const entry = { id: symbol.id, category: symbol.category, priority: symbol.priority };
    const extended = {};
    for (const lang of LANGUAGES) {
      const locale = symbol.locales[lang];
      const text = (value) => typography(lang, value);
      entry[lang] = {
        slug: locale.slug,
        name: text(locale.name),
        seoTitle: text(locale.seoTitle),
        documentTitle: text(locale.documentTitle),
        documentMetaDescription: text(locale.documentMetaDescription),
        shortDescription: text(locale.shortDescription),
        askYourself: locale.askYourself.map(text),
        faq: locale.faq.map(([question, answer]) => ({ question: text(question), answer: text(answer) })),
        modifiedAt: date,
      };
      const paragraphs = locale.p.map((paragraph) => `<p>${resolveLinks(lang, text(paragraph))}</p>`);
      if (methods[lang]) paragraphs.push(methods[lang]);
      extended[lang] = {
        fullInterpretation: paragraphs.join('\n'),
        variations: locale.variations.map(([context, meaning]) => ({ context: text(context), meaning: text(meaning) })),
      };
    }
    entry.relatedSymbols = symbol.relatedSymbols;
    if (symbol.relatedArticles) entry.relatedArticles = symbol.relatedArticles;
    entry.modifiedAt = date;
    return { entry, extended };
  });
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const lotDir = path.relative(ROOT, path.resolve(args.lot));
  const catalog = readJson(CATALOG_FILE);
  const extended = readJson(EXTENDED_FILE);
  const curation = readJson(CURATION_FILE);
  const lot = loadLot(lotDir);
  if (!args.guide) lot.guide = null;

  const existingIds = new Set(catalog.symbols.map((symbol) => symbol.id));
  const already = lot.symbols.filter((symbol) => existingIds.has(symbol.id));
  if (already.length === lot.symbols.length) {
    console.log(`integrate-symbol-lot: the ${already.length} symbols of ${lotDir} are already in the catalog, nothing to do.`);
    return;
  }
  if (already.length) fail(`part of the lot is already in the catalog (${already.map((symbol) => symbol.id).join(', ')}); integrate the lot in one go`);

  validate(lot, catalog);
  const built = buildEntries(lot, catalog, methodParagraphs(extended), args.date);

  for (const { entry, extended: longText } of built) {
    catalog.symbols.push(entry);
    extended.symbols[entry.id] = longText;
  }
  catalog.meta.lastUpdated = args.date;
  catalog.meta.totalSymbols = catalog.symbols.length;
  catalog.meta.symbolCount = catalog.symbols.length;
  extended.meta.lastUpdated = args.date;

  let guideNote = 'no guide in this run';
  if (lot.guide) {
    if (curation.pages.some((page) => page.id === lot.guide.id)) {
      guideNote = `guide ${lot.guide.id} already present, left as it is`;
    } else {
      curation.pages.push(lot.guide);
      curation.meta.lastUpdated = args.date;
      guideNote = `guide ${lot.guide.id} added (${lot.guide.symbols.length} symbols)`;
    }
  }

  const summary = `${built.length} symbols (${catalog.symbols.length} in total), dated ${args.date}; ${guideNote}`;
  if (args.check) {
    console.log(`integrate-symbol-lot: check passed, nothing written. Would add ${summary}.`);
    return;
  }
  writeJson(CATALOG_FILE, catalog);
  writeJson(EXTENDED_FILE, extended);
  if (lot.guide) writeJson(CURATION_FILE, curation);
  console.log(`integrate-symbol-lot: added ${summary}.`);
  console.log(`Next: npm run symbols:dictionary:sync, then the steps of ${lotDir}/README.md.`);
}

main();
