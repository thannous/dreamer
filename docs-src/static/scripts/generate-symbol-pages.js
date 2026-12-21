#!/usr/bin/env node
/**
 * Dream Symbol Pages Generator
 *
 * Generates the full dream-symbol page family in each language:
 * individual symbol pages, category pages, and curated guide pages.
 * using the data from dream-symbols.json and symbol-i18n.json
 *
 * Usage:
 *   node scripts/generate-symbol-pages.js             # All symbol pages
 *   node scripts/generate-symbol-pages.js --priority=1  # Only priority 1 symbols
 *   node scripts/generate-symbol-pages.js --id=tiger --lang=fr  # Fast single-page preview
 *   node scripts/generate-symbol-pages.js --lang=en     # Only English
 *   node scripts/generate-symbol-pages.js --categories  # Only category pages
 *   node scripts/generate-symbol-pages.js --curation    # Only curated guide pages
 *   node scripts/generate-symbol-pages.js --dry-run     # Preview without writing
 */

const crypto = require('crypto');
const fs = require('fs');
const { renderStoreLinks } = require('../../scripts/lib/docs-components/store-links');
const { conversionLinkAttributes } = require('../../scripts/lib/docs-components/conversion-link');
const path = require('path');
const { createRenderContext } = require('../../scripts/lib/docs-components/context');
const { getCollectionLanguages, getLanguageTag, getStaticPagePath, getWebAppUrl, loadLocales, siteConfig } = require('../../scripts/lib/docs-site-config');
const { createBlogTitleLookup } = require('../../scripts/lib/blog-title-lookup');
const { aliasWebLocales } = require('../../scripts/lib/symbol-locales');
const { renderFooter: renderSharedFooter } = require('../../scripts/lib/docs-components/footer');
const { renderReverie } = require('../../scripts/lib/docs-components/reverie');
const { prepareReading, renderReading, readingMaps } = require('../../scripts/lib/docs-components/symbol-reading');
const { renderAtlasArrival } = require('../../scripts/lib/docs-components/atlas-covers');
const { renderNavigation } = require('../../scripts/lib/docs-components/navigation');
const { focusHero, frameSceneLights, sharedTextures, symbolAtmosphere } = require('../../scripts/lib/docs-components/symbol-atmosphere');
const { finalizeSiteHtml } = require('../../scripts/lib/docs-components/finalize-site-html');
const { canonicalOrganization } = require('../../scripts/lib/canonical-organization');
// Texture boxes and sizes, shared with the app's copy of the atlas.
const { ATLAS_SIX_IMAGES, atlasSixBox, atlasSixLayerSrc } = require('../../scripts/lib/atlas-motion');
// Depth relief of a pack's paintings: settings read and checked beside the engine's own config.
const { VIEWS: SYMBOL_RELIEF_VIEWS, SITE_LEVEL: SYMBOL_RELIEF_LEVEL, SCENE_LOOK: SYMBOL_RELIEF_SCENE_LOOK, loadSymbolRelief, reliefMaps, reliefView } = require('../../scripts/lib/symbol-relief');
const { renderAhrefsAnalyticsScript } = require('../../scripts/lib/ahrefs-analytics');
const { renderResponsivePicture } = require('../../scripts/lib/image-seo-assets');
const { getPageIllustration } = require('../../scripts/lib/page-illustrations');
const {
  SYMBOL_DETAIL_RESPONSIVE_WIDTHS,
  TIGER_LIVING,
  buildResponsiveSymbolImage,
  getGeneratedSymbolImage,
  loadSymbolImageRegistry,
} = require('../../scripts/lib/symbol-image-assets');

function readDocsAssetVersionOrExit() {
  const versionPath = path.join(__dirname, '..', 'version.txt');
  if (!fs.existsSync(versionPath)) {
    console.error('Missing `docs/version.txt` (needed for cache-busting).');
    process.exit(1);
  }

  const version = fs.readFileSync(versionPath, 'utf8').trim();
  if (!version) {
    console.error('Empty `docs/version.txt` (needed for cache-busting).');
    process.exit(1);
  }

  return version;
}

const DOCS_ASSET_VERSION = readDocsAssetVersionOrExit();
const ROOT_DIR = path.join(__dirname, '..', '..');
const DOCS_SRC_DIR = path.join(ROOT_DIR, 'docs-src');
const ROOT_DATA_DIR = path.join(ROOT_DIR, 'data');
const SITE_MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT_DATA_DIR, 'site-manifest.json'), 'utf8'));
const getBlogTitleBySlug = createBlogTitleLookup(SITE_MANIFEST);
const DEFAULT_SOCIAL_IMAGE = 'https://noctalia.app/img/og/noctalia-dreamscape-v2-1200x630.jpg';
const SYMBOL_IMAGE_REGISTRY = loadSymbolImageRegistry();

function renderPseoHeroIllustration(illustration) {
  if (!illustration) return '';
  const picture = renderResponsivePicture(illustration.registry, illustration.ref, {
    figure: false,
    priority: true,
    sizes: '100vw',
    mobileSizes: '100vw',
  });
  return `<figure class="pseo-hero-illustration" data-image-seo-role="editorial" data-image-asset-id="${escapeHtml(illustration.image.assetId)}">
                ${picture}
                <figcaption>${escapeHtml(illustration.ref.caption)}</figcaption>
            </figure>`;
}

function resolveResponsiveSymbolIllustration(illustration) {
  if (!illustration?.src) return null;

  const originalWidth = Number(illustration.width) || 1200;
  const originalHeight = Number(illustration.height) || 675;
  const responsive = buildResponsiveSymbolImage(illustration, {
    fallbackWidth: 1200,
    registry: SYMBOL_IMAGE_REGISTRY,
    widths: SYMBOL_DETAIL_RESPONSIVE_WIDTHS,
  });

  if (!responsive) {
    return {
      src: illustration.src,
      srcset: '',
      width: originalWidth,
      height: originalHeight,
    };
  }

  // AVIF siblings come from scripts/generate-symbol-avif-images.js; the hero
  // offers them only when every width exists.
  const avifVariants = responsive.variants.map((variant) => ({
    filePath: variant.filePath.replace(/\.webp$/, '.avif'),
    url: variant.url.replace(/\.webp$/, '.avif'),
    width: variant.width,
  }));
  const avifSrcset = avifVariants.every((variant) => fs.existsSync(variant.filePath))
    ? avifVariants.map((variant) => `${variant.url} ${variant.width}w`).join(', ')
    : '';
  return { ...responsive, avifSrcset };
}

function readCatalogModifiedDate(fallbackDate) {
  const catalogPath = path.join(ROOT_DATA_DIR, 'dream-symbols.json');
  try {
    const payload = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
    return normalizeIsoDate(payload?.meta?.fallbackModifiedAt) ||
      normalizeIsoDate(payload?.meta?.lastUpdated) || fallbackDate;
  } catch {
    return fallbackDate;
  }
}

function normalizeIsoDate(value) {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^(\d{4}-\d{2}-\d{2})(?:$|[T\s])/);
  return match ? match[1] : null;
}

function extractGeneratedModifiedDate(html) {
  const metaMatch = html.match(/<meta\s+property="article:modified_time"\s+content="(\d{4}-\d{2}-\d{2})(?:[T\s][^"]*)?">/);
  if (metaMatch) return metaMatch[1];

  const jsonLdMatch = html.match(/"dateModified"\s*:\s*"(\d{4}-\d{2}-\d{2})(?:[T\s][^"]*)?"/);
  return jsonLdMatch ? jsonLdMatch[1] : null;
}

function replaceGeneratedModifiedDate(html, date) {
  return html
    .replace(
      /(<meta\s+property="article:modified_time"\s+content=")\d{4}-\d{2}-\d{2}([^"]*">)/g,
      `$1${date}$2`
    )
    .replace(/("dateModified"\s*:\s*")\d{4}-\d{2}-\d{2}([^"]*")/g, `$1${date}$2`);
}

function writeGeneratedHtml(filepath, html, options = {}) {
  const {
    preserveDateOnlyChanges = true,
    preserveExistingModifiedDate = false,
  } = options;
  let nextHtml = finalizeSiteHtml(html);

  if (!fs.existsSync(filepath)) {
    fs.writeFileSync(filepath, nextHtml, 'utf8');
    return;
  }

  const currentHtml = fs.readFileSync(filepath, 'utf8');
  const currentModifiedDate = extractGeneratedModifiedDate(currentHtml);

  if (preserveExistingModifiedDate && currentModifiedDate) {
    nextHtml = replaceGeneratedModifiedDate(nextHtml, currentModifiedDate);
  }

  if (currentHtml === nextHtml) {
    return;
  }

  if (preserveDateOnlyChanges && currentModifiedDate) {
    const nextWithCurrentDate = replaceGeneratedModifiedDate(nextHtml, currentModifiedDate);
    if (nextWithCurrentDate === currentHtml) {
      return;
    }
  }

  fs.writeFileSync(filepath, nextHtml, 'utf8');
}

function localizedHomePath(lang) {
  return lang === 'en' ? '/' : `/${lang}/`;
}

function localizedHomeUrl(lang) {
  return lang === 'en' ? 'https://noctalia.app/' : `https://noctalia.app/${lang}/`;
}

// Configuration
const CONFIG = {
  dataDir: path.join(__dirname, '..', 'data'),
  outputDir: path.join(__dirname, '..'),
  symbolsFile: 'dream-symbols.json',
  i18nFile: 'symbol-i18n.json',
  extendedFile: 'dream-symbols-extended.json',
  extendedTier3File: 'dream-symbols-extended-tier3.json',
  // The symbol collection's languages and paths (docs-src/config/site.config.json). Web locales
  // read their catalog block through scripts/lib/symbol-locales.js (pt-br reads pt).
  languages: getCollectionLanguages('symbols'),
  symbolsPath: siteConfig.symbolsPath,
  datePublished: '2025-01-21',
  // Explicit editorial source date; release gates require this to move with
  // substantive catalog changes instead of inferring freshness from Git.
  dateModified: readCatalogModifiedDate('2025-01-21'),
  cssVersion: DOCS_ASSET_VERSION
};

const SYMBOL_SHEET_LABELS = {
  en: {
    jumpNav: 'Symbol sections',
    meaning: 'Meaning',
    variations: 'Variations',
    questions: 'Questions'
  },
  fr: {
    jumpNav: 'Sections du symbole',
    meaning: 'Sens',
    variations: 'Variantes',
    questions: 'Questions'
  },
  es: {
    jumpNav: 'Secciones del símbolo',
    meaning: 'Sentido',
    variations: 'Variantes',
    questions: 'Preguntas'
  },
  de: {
    jumpNav: 'Symbolabschnitte',
    meaning: 'Bedeutung',
    variations: 'Varianten',
    questions: 'Fragen'
  },
  it: {
    jumpNav: 'Sezioni del simbolo',
    meaning: 'Significato',
    variations: 'Varianti',
    questions: 'Domande'
  },
  'pt-br': {
    jumpNav: 'Seções do símbolo',
    meaning: 'Sentido',
    variations: 'Variações',
    questions: 'Perguntas'
  }
};

const SYMBOL_IMAGE_ALT_TEMPLATES = {
  de: (name) => `Traumhafte Illustration des Symbols ${name}`,
  en: (name) => `Dreamlike illustration representing the symbol ${name}`,
  es: (name) => `Ilustración onírica que representa el símbolo ${name}`,
  fr: (name) => `Illustration onirique représentant le symbole ${name}`,
  it: (name) => `Illustrazione onirica che rappresenta il simbolo ${name}`,
  'pt-br': (name) => `Ilustração onírica que representa o símbolo ${name}`,
};

const SYMBOL_IMAGE_CAPTION_TEMPLATES = {
  de: (name) => `Visuelle Darstellung des Traumsymbols ${name}.`,
  en: (name) => `Visual representation of the dream symbol ${name}.`,
  es: (name) => `Representación visual del símbolo onírico ${name}.`,
  fr: (name) => `Représentation visuelle du symbole onirique ${name}.`,
  it: (name) => `Rappresentazione visiva del simbolo onirico ${name}.`,
  'pt-br': (name) => `Representação visual do símbolo onírico ${name}.`,
};

function resolveSymbolIllustration(symbolId, explicitIllustration, symbolData, lang) {
  if (explicitIllustration?.src) return explicitIllustration;

  const generatedAsset = getGeneratedSymbolImage(symbolId, SYMBOL_IMAGE_REGISTRY);
  const src = generatedAsset?.src || `/img/symbols/posters-v1/${symbolId}.webp`;
  const filePath = path.join(__dirname, '..', src.replace(/^\/+/, ''));
  if (!fs.existsSync(filePath)) return null;

  const altTemplate = SYMBOL_IMAGE_ALT_TEMPLATES[lang] || SYMBOL_IMAGE_ALT_TEMPLATES.en;
  const captionTemplate =
    SYMBOL_IMAGE_CAPTION_TEMPLATES[lang] || SYMBOL_IMAGE_CAPTION_TEMPLATES.en;
  return {
    src,
    width: Number(generatedAsset?.width) || 1200,
    height: Number(generatedAsset?.height) || 675,
    alt: altTemplate(symbolData.name),
    caption: captionTemplate(symbolData.name),
  };
}

function getSymbolSheetLabels(lang) {
  return SYMBOL_SHEET_LABELS[lang] || SYMBOL_SHEET_LABELS.en;
}

function getSymbolModifiedDate(symbol, lang) {
  return (
    normalizeIsoDate(symbol?.[lang]?.modifiedAt) ||
    normalizeIsoDate(symbol?.modifiedAt) ||
    CONFIG.dateModified
  );
}

function hasExplicitSymbolModifiedDate(symbol, lang) {
  return Boolean(normalizeIsoDate(symbol?.[lang]?.modifiedAt) || normalizeIsoDate(symbol?.modifiedAt));
}

const SHARED_LOCALES = loadLocales();

function getSymbolCtaUrl(lang) {
  return getStaticPagePath('page.ai-dream-interpretation-app', lang)
    || getStaticPagePath('page.ai-dream-interpretation-app', siteConfig.defaultLanguage);
}

const SYMBOL_CONVERSION_COPY = {
  en: { details: 'See how Noctalia adds your context' },
  fr: { details: 'Voir comment Noctalia relie votre contexte' },
  es: { details: 'Ver cómo Noctalia añade tu contexto' },
  de: { details: 'So bezieht Noctalia deinen Kontext ein' },
  it: { details: 'Scopri come Noctalia usa il tuo contesto' },
  'pt-br': { details: 'Veja como o Noctalia considera o seu contexto' },
};

// `content` identifies the page family entry (canonical symbol id, or a
// `category-`/`guide-` prefixed id) so web-app clicks can be attributed per
// landing page independently of the localized slug.
function renderSymbolConversionActions(lang, content, pagePath = '') {
  const copy = SYMBOL_CONVERSION_COPY[lang] || SYMBOL_CONVERSION_COPY.en;
  const sharedLocale = SHARED_LOCALES[lang] || SHARED_LOCALES.en;
  const webAppHref = getWebAppUrl({ medium: 'symbol_page', content });
  return `<div class="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center gap-3">
                    <a${conversionLinkAttributes(pagePath, 'final', 'web')} href="${webAppHref}" class="symbol-webapp-cta inline-flex items-center justify-center gap-2 px-8 py-4 bg-dream-salmon text-dream-dark rounded-full font-bold hover:bg-dream-salmon/90 transition-colors" rel="noopener">
                        ${escapeHtml(sharedLocale.webAppCta)} <i data-lucide="arrow-right" class="w-5 h-5"></i>
                    </a>
                    ${renderStoreLinks(lang, { pagePath })}
                    <a href="${getSymbolCtaUrl(lang)}" class="inline-flex items-center justify-center gap-2 px-8 py-4 glass-button text-dream-cream rounded-full font-bold hover:border-dream-salmon/40 transition-colors">
                        ${escapeHtml(copy.details)} <i data-lucide="arrow-right" class="w-5 h-5"></i>
                    </a>
                </div>
                <p${lang === 'en' && content === 'guide-dream-locations' ? ' data-web-app-cta' : ''} class="symbol-webapp-note text-xs mt-3 max-w-lg mx-auto">${escapeHtml(sharedLocale.webAppNote)}</p>`;
}

function getRelatedGuidePage(symbol) {
  if (!symbol?.relatedGuide) return null;
  return OPTIONAL_CURATION_PAGES.find((page) => page.id === symbol.relatedGuide) || null;
}

function createGeneratedShellContext(lang, currentPaths, activeNav = 'dictionary') {
  const locales = Object.fromEntries(
    CONFIG.languages.map((candidate) => [
      candidate,
      { path: currentPaths[candidate] || `/${candidate}/` },
    ])
  );

  return createRenderContext({
    manifest: SITE_MANIFEST,
    entryId: 'page.home',
    meta: {
      lang,
      layout: 'generated',
      activeNav,
    },
    entryOverride: {
      id: `generated.${activeNav}`,
      locales,
    },
  });
}

const CURATION_META_TITLE_OVERRIDES = {
  'most-common-dream-symbols': {
    fr: '20 symboles de rêves courants'
  },
  'scary-dream-symbols': {
    fr: 'Symboles de rêves effrayants',
    es: 'Símbolos de sueños aterradores',
    de: 'Angsteinflößende Traumsymbole',
    it: 'Simboli dei sogni spaventosi'
  },
  'positive-dream-symbols': {
    fr: 'Symboles de rêves positifs',
    es: 'Símbolos de sueños positivos',
    de: 'Positive Traumsymbole',
    it: 'Simboli dei sogni positivi'
  },
  'animal-dream-symbols': {
    fr: "Symboles de rêves d'animaux",
    es: 'Símbolos de sueños con animales',
    it: 'Simboli dei sogni con animali'
  },
  'water-dream-symbols': {
    fr: "Symboles de rêves d'eau",
    es: 'Símbolos de sueños con agua',
    it: 'Simboli dei sogni con acqua'
  },
  'death-transformation-dreams': {
    en: 'Death & Transformation in Dreams',
    fr: 'Mort et transformation dans les rêves',
    es: 'Muerte y transformación en los sueños',
    de: 'Tod und Verwandlung in Träumen',
    it: 'Morte e trasformazione nei sogni'
  },
  'people-in-dreams': {
    fr: 'Les personnes dans les rêves',
    de: 'Menschen in Träumen'
  },
  'dream-locations': {
    fr: 'Les lieux dans les rêves',
    es: 'Lugares en los sueños: significado',
    it: 'Luoghi nei sogni: significato'
  }
};

function loadOptionalCurationPages() {
  const curationPath = path.join(CONFIG.dataDir, 'curation-pages.json');
  if (!fs.existsSync(curationPath)) return [];
  const data = JSON.parse(fs.readFileSync(curationPath, 'utf8'));
  return Array.isArray(data?.pages) ? data.pages.map(aliasCurationPage) : [];
}

const OPTIONAL_CURATION_PAGES = loadOptionalCurationPages();

const args = process.argv.slice(2).reduce((acc, arg) => {
  const [key, value] = arg.replace('--', '').split('=');
  acc[key] = value || true;
  return acc;
}, {});
if (args.lang && !CONFIG.languages.includes(args.lang)) {
  throw new Error(`Unsupported --lang: ${args.lang}. Expected ${CONFIG.languages.join(', ')}.`);
}

function loadData() {
  const symbolsPath = path.join(CONFIG.dataDir, CONFIG.symbolsFile);
  const i18nPath = path.join(CONFIG.dataDir, CONFIG.i18nFile);
  const extendedPath = path.join(CONFIG.dataDir, CONFIG.extendedFile);
  const extendedTier3Path = path.join(CONFIG.dataDir, CONFIG.extendedTier3File);

  const symbols = JSON.parse(fs.readFileSync(symbolsPath, 'utf8'));
  const i18n = JSON.parse(fs.readFileSync(i18nPath, 'utf8'));

  // Load extended data if available
  let extendedPrimary = { symbols: {} };
  if (fs.existsSync(extendedPath)) {
    extendedPrimary = JSON.parse(fs.readFileSync(extendedPath, 'utf8'));
  }

  // Tier3 fallback mirrors Expo app behavior.
  let extendedTier3 = {};
  if (fs.existsSync(extendedTier3Path)) {
    extendedTier3 = JSON.parse(fs.readFileSync(extendedTier3Path, 'utf8'));
  }

  // Web locales read their catalog block (pt-br reads pt), in memory only.
  (symbols.symbols || []).forEach(aliasWebLocales);
  Object.values(symbols.categories || {}).forEach(aliasWebLocales);
  Object.values(extendedPrimary.symbols || {}).forEach(aliasWebLocales);
  Object.values(extendedTier3 || {}).forEach(aliasWebLocales);

  return {
    symbols,
    i18n,
    extended: {
      primary: extendedPrimary,
      tier3: extendedTier3
    }
  };
}

// A curation page (docs-src/static/data/curation-pages.json) with its web-locale aliases.
function aliasCurationPage(page) {
  aliasWebLocales(page);
  aliasWebLocales(page?.slugs);
  return page;
}

function generateMetaTitle(symbol, i18n, lang) {
  const template = i18n[lang].meta_title_template;
  const { name, seoTitle } = symbol[lang];
  if (lang === 'fr') {
    // Catalog labels are capitalized in the index. Keep authored phrases such as Noël intact.
    const subject = seoTitle || name.toLocaleLowerCase('fr');
    const elide = /^(?:[aeiouàâäéèêëîïôöùûüœ]|hôpital|hôtel|horloge)/iu.test(subject);
    return template.replace('de {symbol}', (elide ? 'd’' : 'de ') + subject);
  }
  return template.replace(/{symbol}/g, seoTitle || name);
}

// Truncate a meta description to a maximum length, cutting at the last sentence or word boundary
function truncateMetaDescription(text, maxLength = 160, minLength = 110) {
  if (text.length <= maxLength) return text;
  // Try to cut at the last sentence boundary (period followed by space) within the limit
  const truncated = text.slice(0, maxLength);
  const lastSentenceEnd = truncated.lastIndexOf('. ');
  if (lastSentenceEnd >= minLength) {
    return truncated.slice(0, lastSentenceEnd + 1);
  }
  // Fall back to last word boundary, reserving space for ellipsis
  const ellipsis = '\u2026'; // single-char ellipsis (…)
  const truncatedForEllipsis = text.slice(0, maxLength - 1);
  const lastSpace = truncatedForEllipsis.lastIndexOf(' ');
  if (lastSpace > maxLength * 0.5) {
    return truncatedForEllipsis.slice(0, lastSpace) + ellipsis;
  }
  return truncatedForEllipsis + ellipsis;
}

function generateMetaDescription(symbol, i18n, lang) {
  const template = i18n[lang].meta_description_template;
  const name = symbol[lang].name;
  const shortDesc = symbol[lang].shortDescription;
  const description = template
    .replace(/{symbol}/g, name)
    .replace(/{short_description}/g, shortDesc);
  return truncateMetaDescription(description);
}

function generateHreflangUrls(symbol) {
  const urls = {};
  for (const l of CONFIG.languages) {
    if (symbol[l]) {
      urls[l] = `https://noctalia.app/${l}/${CONFIG.symbolsPath[l]}/${symbol[l].slug}`;
    }
  }
  return urls;
}

// Get related symbols data
function getRelatedSymbols(symbol, allSymbols, lang) {
  if (!symbol.relatedSymbols || symbol.relatedSymbols.length === 0) {
    return [];
  }

  return symbol.relatedSymbols
    .map(relId => {
      const relSymbol = allSymbols.find(s => s.id === relId);
      if (!relSymbol || !relSymbol[lang]) return null;
      return {
        slug: relSymbol[lang].slug,
        name: relSymbol[lang].name
      };
    })
    .filter(Boolean)
    .slice(0, 6); // Max 6 related symbols
}

// Get extended content for a symbol
function getExtendedContent(symbolId, extended, lang) {
  const extSymbol = extended?.primary?.symbols?.[symbolId]?.[lang];
  if (extSymbol) {
    return {
      fullInterpretation: extSymbol.fullInterpretation || null,
      variations: extSymbol.variations || [],
      illustration: extSymbol.illustration || null
    };
  }

  const tier3Symbol = extended?.tier3?.[symbolId]?.[lang];
  if (tier3Symbol) {
    return {
      fullInterpretation: tier3Symbol.fullInterpretation || null,
      variations: tier3Symbol.variations || [],
      illustration: tier3Symbol.illustration || null
    };
  }

  return {
    fullInterpretation: null,
    variations: [],
    illustration: null
  };
}

// Escape HTML entities
function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function sanitizeEmDashes(text) {
  if (!text) return text;
  return String(text)
    .replace(/\s*—\s*/g, ', ')
    .replace(/,\s*,/g, ', ')
    .replace(/\s{2,}/g, ' ');
}

function injectEditorialLinks(symbolId, lang, html) {
  if (typeof html !== 'string' || !html) return html;

  if (symbolId === 'plane' && lang === 'es') {
    return html.replace(
      'Soñar con volar en avión',
      '<a class="text-dream-salmon hover:underline" href="/es/blog/suenos-de-volar">Soñar con volar en avión</a>'
    );
  }

  return html;
}

function renderVariationContext(symbolId, lang, context) {
  const label = escapeHtml(sanitizeEmDashes(context));

  if (symbolId === 'night' && lang === 'de' && context === 'In der Dunkelheit verfolgt werden') {
    return `<a class="text-dream-salmon hover:underline" href="/de/traumsymbole/verfolgung">${label}</a>`;
  }

  return label;
}

function safeJsonStringifyForHtml(data, space = 4) {
  return JSON.stringify(data, null, space).replace(/</g, '\\u003c');
}

function indentLines(text, indent) {
  const prefix = ' '.repeat(indent);
  return text.split('\n').map(line => prefix + line).join('\n');
}

function renderJsonLd(data, indent = 4) {
  return indentLines(
    `<script type="application/ld+json">\n${safeJsonStringifyForHtml(data)}\n</script>`,
    indent
  );
}

function tigerLivingSourcesHtml() {
  const { assets, media, portrait } = TIGER_LIVING;
  return ['avif', 'webp'].map((format) => {
    const srcset = portrait.widths
      .map((width) => `${assets}/${portrait.name}-${width}w.${format} ${width}w`)
      .join(', ');
    return `
                        <source media="${media}" type="image/${format}" srcset="${srcset}" sizes="100vw" width="${portrait.width}" height="${portrait.height}">`;
  }).join('');
}

// Atlas composition of the same pilot page, read like a dictionary entry: the
// symbol is described first (summary, meaning, beside its illustration), then the
// app, its common scenes with the reading of the chosen one right beside the list,
// the questions to ask, the detailed reading, the variations, the FAQ and further
// reading; the app closes the page again. An index
// beside the opening mirrors the section titles. Every text comes from the
// symbol's data: a scene shows the opening question of its variation card and the
// sentence after it, and the build fails if a card, its question, the caveat or
// an image file disappears. The words of every language (copy, caveat, journal lead,
// each scene's card, label and anchor) come from docs-src/config/symbol-atlas-locales.json.
const TIGER_ATLAS_IMAGES = '/img/symbols/atlas-tiger-v1';
const TIGER_ATLAS = {
  scenes: {
    choices: [
      { id: 'poursuite', image: 'pursuit' },
      { id: 'calme', image: 'calm' },
      { id: 'cage', image: 'cage' },
    ],
  },
  // Fingerprinted files from docs-src/static/img/symbols/atlas-tiger-v1 (assets-manifest.json).
  images: {
    pursuit: { width: 320, height: 180, avif: { 320: 'tiger-pursuit-320-f1ce09fe543d.avif', 640: 'tiger-pursuit-640-112fb4ac41a6.avif' }, webp: { 320: 'tiger-pursuit-320-05b0f7866689.webp', 640: 'tiger-pursuit-640-54f668afdf3d.webp' } },
    calm: { width: 320, height: 180, avif: { 320: 'tiger-calm-320-4bb28e7a6b72.avif', 640: 'tiger-calm-640-f928699ca141.avif' }, webp: { 320: 'tiger-calm-320-ccf237942860.webp', 640: 'tiger-calm-640-d0dfdd8f3b83.webp' } },
    cage: { width: 320, height: 180, avif: { 320: 'tiger-cage-320-c7c194529c9e.avif', 640: 'tiger-cage-640-17ac80fe1837.avif' }, webp: { 320: 'tiger-cage-320-057946eb9ebd.webp', 640: 'tiger-cage-640-f21bb88f0cdd.webp' } },
    decor: { width: 1402, height: 1122, avif: { 700: 'tiger-atlas-vignette-700-4e8dfc5cbde1.avif', 1402: 'tiger-atlas-vignette-1402-9962f65e3b08.avif' }, webp: { 700: 'tiger-atlas-vignette-700-c59a48b34c27.webp', 1402: 'tiger-atlas-vignette-1402-52162fa918f0.webp' } },
  },
  sceneSizes: '(min-width: 1200px) 8.5rem, 6.5rem',
  // The decor exists from 1440px only, beside the meaning: no source matches below, so
  // phones and narrower screens never fetch it.
  decorMedia: '(min-width: 1440px)',
  decorSizes: 'min(52rem, 50vw)',
  // Its two effects on every painting, in the packs' motion format (symbol-atlas-pilots.json): the
  // lantern glow (layer) breathes on the lantern, or on the moon of the pursuit, and the mist (accent)
  // drifts over the valley, clear of the tiger. Points are fractions of each painting.
  motion: {
    parallax: 0.5,
    hero: {
      landscape: [
        { texture: 'layer', place: { fit: 'width', zoom: 0.2, at: [0.1825, 0.1811] }, motion: 'pulse', dur: 2.4, op: [0.5, 1] },
        { texture: 'accent', place: { fit: 'width', zoom: 0.45, at: [0.8, 0.6] }, motion: 'drift', move: [0.08, 0], dur: 11, op: [0.5, 0.65] },
      ],
      portrait: [
        { texture: 'layer', place: { fit: 'width', zoom: 0.3, at: [0.248, 0.2364] }, motion: 'pulse', dur: 2.4, op: [0.5, 1] },
        { texture: 'accent', place: { fit: 'width', zoom: 0.6, at: [0.85, 0.48] }, motion: 'drift', move: [0.06, 0], dur: 7, op: [0.55, 0.7] },
      ],
    },
    plate: [
      { texture: 'layer', place: { fit: 'width', zoom: 0.16, at: [0.826, 0.242] }, motion: 'pulse', dur: 2.4, op: [0.5, 1] },
      { texture: 'accent', place: { fit: 'width', zoom: 0.45, at: [0.3, 0.6] }, motion: 'drift', move: [0.08, 0], dur: 10, op: [0.5, 0.7] },
    ],
    thumb: [
      { texture: 'layer', place: { fit: 'width', zoom: 0.22, at: [0.19, 0.211] }, motion: 'pulse', dur: 2.6, op: [0.45, 1] },
      { texture: 'accent', place: { fit: 'width', zoom: 0.5, at: [0.82, 0.58] }, motion: 'drift', move: [0.1, 0], dur: 8, op: [0.45, 0.75] },
    ],
    scenes: {
      poursuite: [
        { texture: 'layer', place: { fit: 'width', zoom: 0.22, at: [0.803, 0.194] }, motion: 'pulse', dur: 2.6, op: [0.2, 0.55] },
        { texture: 'accent', place: { fit: 'width', zoom: 0.5, at: [0.85, 0.5] }, motion: 'drift', move: [0.1, 0], dur: 8, op: [0.45, 0.75] },
      ],
      cage: [
        { texture: 'layer', place: { fit: 'width', zoom: 0.2, at: [0.156, 0.241] }, motion: 'pulse', dur: 2.6, op: [0.45, 1] },
        { texture: 'accent', place: { fit: 'width', zoom: 0.4, at: [0.88, 0.5] }, motion: 'drift', move: [0.1, 0], dur: 8, op: [0.45, 0.75] },
      ],
    },
  },
};

// The tiger's paintings and textures in the packs' asset format, each from where it already is: the
// atlas paintings above, the portrait painting and the two textures of the V4 folder (the mist also at
// 800px wide, the size the engine picks). Its landscape hero is the page's own illustration.
function tigerAtlasAsset({ width, height, avif, webp }) {
  const urls = (files) => Object.fromEntries(Object.entries(files).map(([size, file]) => {
    const relative = path.join('static', TIGER_ATLAS_IMAGES, file);
    if (!fs.existsSync(path.join(DOCS_SRC_DIR, relative))) throw new Error(`Tiger atlas: missing image docs-src/${relative}`);
    return [size, `${TIGER_ATLAS_IMAGES}/${file}`];
  }));
  return { width, height, avif: urls(avif), webp: urls(webp) };
}
const TIGER_ATLAS_ASSETS = {
  portrait: { width: TIGER_LIVING.portrait.width, height: TIGER_LIVING.portrait.height },
  plate: tigerAtlasAsset(TIGER_ATLAS.images.decor),
  ...Object.fromEntries(TIGER_ATLAS.scenes.choices.map((choice) => [`scene-${choice.id}`, tigerAtlasAsset(TIGER_ATLAS.images[choice.image])])),
  layer: { width: 384, height: 384, webp: { 384: `${TIGER_LIVING.assets}/lantern-glow.webp` } },
  accent: { width: 1600, height: 533, webp: { 800: `${TIGER_LIVING.assets}/mist-mobile.webp`, 1600: `${TIGER_LIVING.assets}/mist.webp` } },
};
// The engine searches currentSrc for these filename prefixes. Including directories
// would expose incomplete, crawlable image URLs in the inline JSON.
const TIGER_ATLAS_MATCH = {
  portrait: `${TIGER_LIVING.portrait.name}-`,
  plate: 'tiger-atlas-vignette-',
  ...Object.fromEntries(TIGER_ATLAS.scenes.choices.map((choice) => [`scene-${choice.id}`, `tiger-${choice.image}-`])),
};

function plainText(html) {
  return String(html)
    .replace(/<[^>]+>/g, '')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/[ \t\r\n\f\v]+/g, ' ')
    .trim();
}

// Compares French copy whatever its non-breaking spaces (one character for one, so indexes match).
function looseSpaces(text) {
  return text.replace(/[\u00a0\u202f]/g, ' ');
}

// French punctuation never starts a line: the space before : ; ? ! » and after « holds.
function frenchSpaces(text) {
  return String(text).replace(/ ([:;?!»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
}

// The whole sentence of `text` that starts with `prefix`.
function sentenceStarting(text, prefix, where) {
  const start = looseSpaces(text).indexOf(prefix);
  if (start === -1) throw new Error(`Atlas: "${prefix}" no longer appears in ${where}`);
  const end = text.slice(start).search(/[.?!](\s|$)/);
  return text.slice(start, end === -1 ? undefined : start + end + 1);
}

// The existing final CTA links (same URLs, tracking and copy), laid out for a
// column. The browser-journal promotion is paused sitewide (styles.min.css hides
// its link and [data-web-app-cta]); its note follows the same switch.
function renderTigerAtlasActions(lang, content, pagePath, placement) {
  const copy = SYMBOL_CONVERSION_COPY[lang] || SYMBOL_CONVERSION_COPY.en;
  const sharedLocale = SHARED_LOCALES[lang] || SHARED_LOCALES.en;
  return `<div class="atlas-actions">
                            <a${conversionLinkAttributes(pagePath, placement, 'web')} href="${getWebAppUrl({ medium: 'symbol_page', content })}" class="symbol-webapp-cta atlas-primary" rel="noopener"><i data-lucide="arrow-up-right" class="w-5 h-5"></i>${escapeHtml(sharedLocale.webAppCta)}</a>
                            ${renderStoreLinks(lang, { pagePath, placement, linkClass: 'atlas-primary' })}
                            <a href="${getSymbolCtaUrl(lang)}" class="atlas-secondary"><i data-lucide="arrow-right" class="w-4 h-4"></i>${escapeHtml(copy.details)}</a>
                        </div>
                        <p class="symbol-webapp-note atlas-note" data-web-app-cta>${escapeHtml(sharedLocale.webAppNote)}</p>`;
}

// The closing paragraph of every entry that names its editorial method, in the six languages.
const METHOD_NOTE = /^(Méthode|Method|Método|Methode|Metodo)\b/u;

// The tiger reading: its paintings, drawn and moved like a pack's, its scene labels, the opening
// question and next sentence of each scene's card.
const TIGER_ATLAS_PAGE = {
  ...TIGER_ATLAS,
  name: 'Tiger',
  sceneText: 'excerpt',
  scenePicture: (role, expanded) => renderAtlasSixScenePicture(role, TIGER_ATLAS_ASSETS[role], expanded),
  decorHtml: () => renderAtlasSixPlate(TIGER_ATLAS_ASSETS.plate),
};

// Every symbol page, in every language, is this one article. What a symbol has decides what it shows:
// an atlas pack (`atlas.scenes`, `atlas.decorHtml`) adds the scenes and the side illustration; the
// other pages keep their own sections only (no empty section, index entry or control), and their
// questions take the place of the illustration beside the meaning.
function renderAtlasArticle(c, atlas) {
  if (c.reading) return renderReading(c, atlas);
  const { anchors, quotes: [open, close] } = atlas;
  // French punctuation keeps its spaces; the other languages print their titles as written.
  const spaced = (title) => (atlas.lang === 'fr' ? frenchSpaces(title) : title);
  const interpretation = String(c.interpretationHtml || '').trim();
  const paragraphs = interpretation.match(/<p>[\s\S]*?<\/p>/g) || [];
  const plainParagraphs = paragraphs.join('').replace(/\s+/g, '') === interpretation.replace(/\s+/g, '');
  if (atlas.scenes && !plainParagraphs) {
    throw new Error(`${atlas.name} atlas: the interpretation is no longer a plain list of paragraphs`);
  }
  // The opening keeps the first paragraph; the others, complete, make the detailed reading.
  const [opening, ...continuation] = !interpretation ? []
    : !plainParagraphs ? [interpretation]
    : paragraphs;
  // The editorial method note closes the reading as a footnote, not as one more paragraph.
  const readingHtml = continuation.map((p) => (METHOD_NOTE.test(looseSpaces(plainText(p))) ? p.replace(/^<p>/, '<p class="atlas-method">') : p));
  if (atlas.scenes && (!opening || continuation.length === 0)) throw new Error(`${atlas.name} atlas: the interpretation needs an opening and a continuation`);
  const caveat = atlas.caveat ? sentenceStarting(plainText(interpretation), atlas.caveat, 'the interpretation') : '';

  const intro = c.symbolData.documentIntro;
  const guided = intro?.scenes;
  if (guided && (!atlas.scenes || !intro.scenePrompt || guided.length !== 3)) {
    throw new Error(`${atlas.name} atlas: expected a prompt and three guided scenes`);
  }
  const paintings = new Map();
  const cardAnchors = new Map();
  // A local reading can offer different choices from the illustrated atlas. Keep each
  // painting and its published link with the original card, including unselected ones.
  const illustrated = (atlas.scenes?.choices || []).map(choice => {
    const card = c.variations.findIndex(v => looseSpaces(plainText(v.context)) === choice.variation);
    if (card < 0) throw new Error(`${atlas.name} atlas: variation "${choice.variation}" is missing`);
    cardAnchors.set(card, choice.anchor);
    if (guided && choice.image) paintings.set(card, choice.image);
    return { ...choice, card };
  });
  const registerCard = ({ variation, anchor }) => {
    const card = c.variations.findIndex(v => looseSpaces(plainText(v.context)) === variation);
    if (card < 0) throw new Error(`${atlas.name} atlas: missing introductory variation "${variation}"`);
    if (!cardAnchors.has(card)) {
      if (!/^[a-z0-9-]+$/.test(anchor || '') || [...cardAnchors.values()].includes(anchor)) {
        throw new Error(`${atlas.name} atlas: invalid introductory anchor for "${variation}"`);
      }
      cardAnchors.set(card, anchor);
    }
    return cardAnchors.get(card);
  };
  const scenes = guided ? guided.map((choice, index) => {
    const anchor = registerCard(choice);
    return { ...choice, anchor, id: anchor, checked: index === 0 };
  }) : illustrated.map((choice, index) => {
    const variation = c.variations[choice.card];
    const meaning = plainText(sanitizeEmDashes(variation.meaning));
    const scene = { ...choice, label: choice.label || choice.variation, checked: index === 0 };
    if (atlas.sceneText === 'excerpt') {
      const question = meaning.slice(0, meaning.indexOf('?') + 1);
      const rest = meaning.slice(question.length).trim();
      if (!question || !rest) throw new Error(`${atlas.name} atlas: variation "${choice.variation}" no longer opens with a question`);
      return { ...scene, question, excerpt: sentenceStarting(rest, looseSpaces(rest.slice(0, 12)), `variation "${choice.variation}"`) };
    }
    // The whole published card: its opening question apart when it has one, every sentence kept.
    const first = meaning.search(/[.?!](\s|$)/);
    const question = first !== -1 && meaning[first] === '?' ? meaning.slice(0, first + 1) : '';
    return { ...scene, question, excerpt: meaning.slice(question.length).trim() };
  });
  if (new Set(scenes.map(scene => scene.id)).size !== scenes.length) {
    throw new Error(`${atlas.name} atlas: each scene needs a distinct variation`);
  }
  const sceneChoicesHtml = scenes.map((scene) => `
                                <input class="atlas-scene-input" type="radio" name="atlas-scene" id="atlas-scene-${scene.id}" value="${scene.id}" aria-controls="atlas-scene-results"${scene.checked ? ' checked' : ''}>
                                <label class="atlas-scene${scene.image ? '' : ' atlas-scene--text'}" for="atlas-scene-${scene.id}">${scene.image ? `
                                    ${atlas.scenePicture(scene.image)}` : ''}
                                    <span class="atlas-scene-text">
                                        <span class="atlas-scene-label">${escapeHtml(scene.label)}</span>${!guided && scene.label !== scene.variation ? `
                                        <span class="atlas-scene-variation">${escapeHtml(scene.variation)}</span>` : ''}
                                    </span>
                                    <span class="atlas-scene-mark" aria-hidden="true"><i data-lucide="arrow-right" class="w-4 h-4"></i></span>
                                </label>`).join('');
  const sceneResultsHtml = scenes.map((scene) => `
                        <div class="atlas-scene-result" data-scene="${scene.id}">${scene.image ? `
                            ${atlas.scenePicture(scene.image, true)}` : ''}
                            <div class="atlas-scene-reading">
                            <p class="atlas-kicker atlas-scene-chosen">${escapeHtml(atlas.scenes.chosen)}${escapeHtml(atlas.chosenSeparator)}${escapeHtml(scene.label)}</p>${scene.question ? `
                            <p class="atlas-scene-question"><i data-lucide="quote" class="w-5 h-5"></i>${escapeHtml(scene.question)}</p>` : ''}
                            <p class="atlas-scene-excerpt">${escapeHtml(scene.excerpt)}</p>
                            <a class="atlas-link" href="#${anchors.variation}-${scene.anchor}">${escapeHtml(atlas.scenes.source)} ${escapeHtml(open)}${escapeHtml(scene.variation)}${escapeHtml(close)}</a>
                            </div>
                        </div>`).join('');

  // Web introductions can point straight to existing readings, even without a painted scene.
  // Match by localized context so that editorial reordering never changes a link's destination.
  const shortcuts = (intro?.links || []).map(link =>
    `<a class="atlas-link" href="#${anchors.variation}-${registerCard(link)}">${escapeHtml(link.label)}</a>`);
  const shortcutsHtml = shortcuts.length ? `
                        <nav class="flex flex-wrap gap-3" aria-label="${escapeHtml(intro.linksLabel)}">
                            ${shortcuts.join('\n                            ')}
                        </nav>` : '';

  // Each scene's source link lands on its own variation card.
  let card = -1;
  const variationsHtml = c.variationsHtml.replace(/<div class="variation-card">/g, () => {
    card += 1;
    const anchor = cardAnchors.get(card);
    const picture = paintings.get(card);
    return anchor ? `<div class="variation-card" id="${anchors.variation}-${anchor}">${picture ? atlas.scenePicture(picture, true) : ''}` : '<div class="variation-card">';
  });
  if (card !== c.variations.length - 1) throw new Error(`${atlas.name} atlas: the variation cards no longer match the variations`);

  // Every section opens with one h2; the index beside the opening lists the same titles. A section
  // without its data (no interpretation, variation or FAQ in this language, no related page) is left
  // out, with its index entry.
  const hasFaq = Boolean(c.faqCardsHtml.trim());
  const hasRelated = Boolean(c.relatedSymbolsHtml.trim());
  const hasFurther = hasRelated || Boolean(c.relatedReadingCard);
  const sections = {
    ...(opening ? { meaning: intro?.heading ? escapeHtml(intro.heading) : spaced(c.t.section_interpretation) } : {}),
    ...(scenes.length ? { scenes: escapeHtml(intro?.scenePrompt || atlas.scenes.title) } : {}),
    questions: c.t.section_ask_yourself,
    ...(continuation.length ? { [anchors.reading]: escapeHtml(atlas.continuationTitle) } : {}),
    ...(c.variations.length ? { variations: c.t.section_variations } : {}),
    ...(hasFaq ? { faq: c.t.section_faq } : {}),
    ...(hasFurther ? { [anchors.further]: c.t.section_learn_more } : {}),
  };
  const heading = (id) => `<h2 class="symbol-h2" id="atlas-${id}-title">${sections[id]}</h2>`;
  // The app after the meaning speaks the symbol's own invitation when the catalog has one.
  const keep = (id, placement) => {
    const soft = placement === 'inline' ? c.softCta : null;
    return `<aside class="atlas-keep" id="${id}" aria-labelledby="${id}-title">
                <div>
                    <p class="atlas-kicker"><i data-lucide="feather" class="w-5 h-5"></i>${escapeHtml(soft?.kicker || atlas.keepKicker)}</p>
                    <h2 class="atlas-keep-title" id="${id}-title">${soft ? escapeHtml(soft.title) : c.t.cta_title}</h2>
                    <p class="atlas-keep-text">${soft ? escapeHtml(soft.text) : c.t.cta_description}</p>
                </div>
                <div>
                    ${soft ? c.softCtaActions() : c.conversionActions(placement)}
                </div>
            </aside>`;
  };
  const inlineInvitation = keep(anchors.keepInline, 'inline');
  const decorHtml = atlas.decorHtml();
  const questionsHtml = `<!-- Ask Yourself -->
            <section id="questions" class="symbol-questions symbol-section atlas-questions" aria-labelledby="atlas-questions-title">
                ${heading('questions')}
                <ul>${c.askYourselfHtml}
                </ul>
            </section>`;

  const html = `<article class="atlas">
            <div class="atlas-top">
                <nav class="atlas-rail" aria-labelledby="atlas-rail-title">
                    <p class="atlas-kicker" id="atlas-rail-title">${escapeHtml(atlas.navLabel)}</p>
                    <ol class="atlas-index">${Object.entries(sections).map(([id, title]) => `
                        <li><a href="#${id}">${title}</a></li>`).join('')}
                    </ol>
                </nav>

                <div class="atlas-plate${decorHtml ? '' : ' atlas-plate--text'}${guided ? ' atlas-plate--scenes-first' : ''}">
                    <div class="atlas-reading">
                        <p class="symbol-summary atlas-lead">${escapeHtml(intro?.lead || c.symbolData.shortDescription)}</p>${shortcutsHtml}

                        <nav class="symbol-jump-nav" aria-label="${escapeHtml(c.sheetLabels.jumpNav)}" style="grid-template-columns: repeat(${c.jumpCount}, minmax(0, 1fr));">${c.jumpNavHtml}
                        </nav>${opening ? `
                        <!-- Main Interpretation -->
                        <section id="meaning" class="symbol-meaning atlas-meaning" aria-labelledby="atlas-meaning-title">
                            ${heading('meaning')}
                            <div class="prose prose-invert prose-purple max-w-none leading-relaxed space-y-4">
                                ${intro?.text ? `<p>${escapeHtml(intro.text)}</p>` : opening}
                            </div>
                        </section>` : ''}
                        ${c.reverie}
                    </div>
                    ${decorHtml || questionsHtml}
                    ${guided ? '' : `<!-- The app, right after the meaning -->
                    ${inlineInvitation}`}${scenes.length ? `
                    <!-- The scene list, and the chosen scene's reading beside it (under it on a phone) -->
                    <section class="atlas-scenes" id="${atlas.scenes.id}" aria-labelledby="atlas-scenes-title">
                        ${heading('scenes')}
                        <p class="atlas-scenes-hint">${escapeHtml(atlas.scenes.hint)}</p>
                        <div class="atlas-scenes-body">
                            <fieldset class="atlas-scene-list">
                                <legend class="atlas-sr">${escapeHtml(atlas.scenes.legend)}</legend>${sceneChoicesHtml}
                            </fieldset>
                            <section class="atlas-reflection" id="${anchors.reflection}" aria-label="${escapeHtml(atlas.scenes.reading)}">
                                <div class="atlas-scene-results" id="atlas-scene-results" aria-live="polite">${sceneResultsHtml}
                                </div>${caveat ? `
                                <p class="atlas-caveat">${escapeHtml(caveat)}</p>` : ''}
                            </section>
                        </div>
                    </section>` : ''}${guided ? inlineInvitation : ''}
                </div>
            </div>

            ${decorHtml ? questionsHtml : ''}${continuation.length ? `

            <!-- Rest of the interpretation -->
            <section id="${anchors.reading}" class="symbol-meaning symbol-section atlas-continuation" aria-labelledby="atlas-${anchors.reading}-title">
                ${heading(anchors.reading)}
                <div class="prose prose-invert prose-purple max-w-none leading-relaxed">
                    ${readingHtml.join('\n                    ')}
                </div>
            </section>` : ''}${c.variations.length ? `

            <!-- Variations -->
            <section id="variations" class="symbol-variations symbol-section" aria-labelledby="atlas-variations-title">
                ${heading('variations')}
                <div class="atlas-variation-grid">${variationsHtml}
                </div>
            </section>` : ''}

            ${hasFaq ? `<section id="faq" class="symbol-faq symbol-section" aria-labelledby="atlas-faq-title">
                ${heading('faq')}
                <div class="atlas-faq-grid">${c.faqCardsHtml}
                </div>
            </section>` : ''}${hasFurther ? `

            <!-- Related symbols and reading -->
            <section id="${anchors.further}" class="symbol-section atlas-further" aria-labelledby="atlas-${anchors.further}-title">
                ${heading(anchors.further)}${hasRelated ? `
                <div class="symbol-related atlas-related" id="${anchors.related}">
                    <h3 class="atlas-kicker"><i data-lucide="orbit" class="w-5 h-5"></i>${c.t.section_related_symbols}</h3>
                    <div class="atlas-related-links">${c.relatedSymbolsHtml}
                    </div>
                </div>` : ''}${c.relatedReadingCard ? c.relatedReadingCard.replace(/<h3>([\s\S]*?)<\/h3>/, (match, title) => `<h3>${spaced(title)}</h3>`) : ''}
            </section>` : ''}

            <!-- CTA Section: the app again, once the symbol is explained -->
            ${keep(anchors.keepFinal, 'final')}

            <!-- Back to Dictionary -->
            <div class="mt-10 atlas-back">
                <a href="/${c.lang}/guides/${c.t.dictionary_slug}" class="symbol-back-link">${c.t.back_to_dictionary}</a>
            </div>
            <script>
                // On a phone the shared navbar never compacts and stays transparent: past the hero
                // it would sit on the text, so it gets a ground there; back on the hero it clears.
                (() => {
                    const nav = document.getElementById('navbar');
                    const hero = document.querySelector('.symbol-hero');
                    if (!nav || !hero || !('IntersectionObserver' in window)) return;
                    const top = Math.round(nav.getBoundingClientRect().height);
                    new IntersectionObserver(([entry]) => nav.classList.toggle('atlas-nav-solid', !entry.isIntersecting), { rootMargin: '-' + top + 'px 0px 0px 0px' }).observe(hero);
                })();
                // Reveal the selected painting below the choices on small screens. A tall result
                // starts below the fixed navigation; arrow keys change scenes without scrolling.
                (() => {
                    const results = document.getElementById('atlas-scene-results');
                    if (!results) return;
                    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
                    document.querySelectorAll('.atlas-scene').forEach((label) => label.addEventListener('click', () => {
                        requestAnimationFrame(() => {
                            const top = parseFloat(getComputedStyle(results).scrollMarginTop) || 0;
                            const bounds = results.getBoundingClientRect();
                            const fits = bounds.height <= window.innerHeight - top - 24;
                            results.scrollIntoView({ block: fits ? 'nearest' : 'start', behavior: reduced.matches ? 'instant' : 'smooth' });
                        });
                    }));
                })();
            </script>
        </article>`;
  return { html, sceneStyles: renderSceneStyles(scenes) };
}

// Only the association between each native radio and its reading is unique
// to this entry. Keep the first reading visible in browsers without :has().
function renderSceneStyles(choices) {
  if (!choices?.length) return '';
  const shown = choices.map(({ id }) =>
    `.atlas:has(#atlas-scene-${id}:checked) .atlas-scene-result[data-scene="${id}"]`
  ).join(',\n        ');
  return `
    <style>
        .atlas-scene-result[data-scene="${choices[0].id}"] { display: var(--atlas-scene-display, block); }
        .atlas:has(.atlas-scene-input:checked) .atlas-scene-result { display: none; }
        ${shown} { display: var(--atlas-scene-display, block); }
    </style>`;
}

// First batch after the tiger: six French pages read as the same atlas, with the
// tiger's grounds, type and UI colours; each differs by its paintings, their framing
// and their motion. An explicit allowlist, not a template for the whole dictionary.
// As on the tiger, each page has three images besides its hero: a cut-out side
// illustration beside the meaning (from 1440px) and three scene thumbnails, each
// painting the published variation card it names; the reading beside the list shows
// that card whole. Every painting comes from docs-src/config/symbol-atlas-six-assets.json
// (hero, portrait, plate, scene-<id>, and two transparent textures, layer and accent);
// the former illustration stays the page's canonical image for SEO and the other
// languages. Every text comes from the data; the build fails if a variation, a caveat
// sentence or an asset file disappears.
// Motion: every painting carries two distinct raster effects, channel a (layer) and
// channel b (accent); boxes are fractions of the painting shown (see js/symbol-living).
const SYMBOL_LIVING_DIR = '/js/symbol-living/845626ee71dd';
const ATLAS_SIX_ASSETS_PATH = path.join(DOCS_SRC_DIR, 'config', 'symbol-atlas-six-assets.json');
const ATLAS_SIX_PORTRAIT_MEDIA = TIGER_LIVING.media;
// The six pages, an explicit allowlist read from docs-src/config/symbol-atlas-pilots.json: per
// symbol, its French slug, its caveat sentence (or null), its three scenes (each naming a published
// variation card) and the motion of each painting: hero landscape and portrait, side illustration
// (plate) and thumbnails, each with exactly two effects, one per texture (layer, accent). The build
// stops at the first entry that leaves this contract; nothing is skipped.
const ATLAS_PILOTS_PATH = path.join(DOCS_SRC_DIR, 'config', 'symbol-atlas-pilots.json');
const ATLAS_SIX_ROLES = ['hero', 'portrait', 'plate', 'layer', 'accent'];
const ATLAS_SIX_BLENDS = ['screen', 'multiply'];

function loadAtlasPilots() {
  const pilots = JSON.parse(fs.readFileSync(ATLAS_PILOTS_PATH, 'utf8'));
  const file = path.relative(ROOT_DIR, ATLAS_PILOTS_PATH);
  const fail = (at, message) => { throw new Error(`Atlas pilots (${file}) ${at}: ${message}`); };
  const object = (value, at, keys, required = keys) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) fail(at, 'expected an object');
    for (const key of Object.keys(value)) if (!keys.includes(key)) fail(at, `unknown key "${key}"`);
    for (const key of required) if (!Object.hasOwn(value, key)) fail(at, `missing "${key}"`);
    return value;
  };
  const number = (value, at, min, max) => {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) fail(at, `expected a number from ${min} to ${max}`);
  };
  const pair = (value, at, min, max) => {
    if (!Array.isArray(value) || value.length !== 2) fail(at, 'expected two numbers');
    value.forEach((item, index) => number(item, `${at}[${index}]`, min, max));
  };
  const text = (value, at) => {
    if (typeof value !== 'string' || !value.trim()) fail(at, 'expected a non-empty string');
  };
  const unique = (values, at) => {
    if (new Set(values).size !== values.length) fail(at, 'must be distinct');
  };

  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT_DATA_DIR, 'dream-symbols.json'), 'utf8'));
  object(pilots, 'root', Object.keys(pilots), []);
  for (const [id, pilot] of Object.entries(pilots)) {
    const symbol = (catalog.symbols || []).find((item) => item.id === id);
    if (!symbol) fail(id, 'is not a symbol of data/dream-symbols.json');
    object(pilot, id, ['slug', 'caveat', 'scenes', 'portraitPosition', 'motion']);
    if (pilot.slug !== symbol.fr?.slug) fail(`${id}.slug`, `is "${pilot.slug}", the French slug is "${symbol.fr?.slug}"`);
    if (pilot.caveat !== null) text(pilot.caveat, `${id}.caveat`);

    if (!Array.isArray(pilot.scenes) || pilot.scenes.length !== 3) fail(`${id}.scenes`, 'expected exactly three scenes');
    pilot.scenes.forEach((scene, index) => {
      const at = `${id}.scenes[${index}]`;
      object(scene, at, ['id', 'variation']);
      if (typeof scene.id !== 'string' || !/^[a-z0-9-]+$/.test(scene.id)) fail(`${at}.id`, 'expected lowercase letters, digits and hyphens');
      text(scene.variation, `${at}.variation`);
    });
    unique(pilot.scenes.map((scene) => scene.id), `${id}.scenes ids`);
    unique(pilot.scenes.map((scene) => scene.variation), `${id}.scenes variations`);
    if (typeof pilot.portraitPosition !== 'string' || !/^\d+(\.\d+)?% \d+(\.\d+)?%$/.test(pilot.portraitPosition)) fail(`${id}.portraitPosition`, 'expected "<x>% <y>%"');

    const motion = object(pilot.motion, `${id}.motion`, ['parallax', 'hero', 'plate', 'thumb', 'scenes'], ['parallax', 'hero', 'plate', 'thumb']);
    number(motion.parallax, `${id}.motion.parallax`, 0, 1);
    object(motion.hero, `${id}.motion.hero`, ['landscape', 'portrait']);
    const sceneMotion = Object.hasOwn(motion, 'scenes')
      ? object(motion.scenes, `${id}.motion.scenes`, pilot.scenes.map((scene) => scene.id), [])
      : {};
    const surfaces = [['hero.landscape', motion.hero.landscape], ['hero.portrait', motion.hero.portrait], ['plate', motion.plate], ['thumb', motion.thumb],
      ...Object.entries(sceneMotion).map(([scene, effects]) => [`scenes.${scene}`, effects])];
    for (const [name, effects] of surfaces) {
      const at = `${id}.motion.${name}`;
      if (!Array.isArray(effects) || effects.length !== 2 || effects.map((effect) => effect?.texture).sort().join() !== 'accent,layer') {
        fail(at, 'expected exactly two effects, one on each texture (layer, accent)');
      }
      effects.forEach((effect, index) => {
        const where = `${at}[${index}]`;
        object(effect, where, ['texture', 'place', 'motion', 'move', 'dur', 'op', 'copies', 'depth', 'blend'], ['texture', 'place', 'motion', 'dur', 'op']);
        const place = object(effect.place, `${where}.place`, ['fit', 'zoom', 'x', 'y', 'at'], ['fit']);
        if (!['width', 'cover'].includes(place.fit)) fail(`${where}.place.fit`, 'expected width or cover');
        if (Object.hasOwn(place, 'zoom')) number(place.zoom, `${where}.place.zoom`, 0.1, 4);
        for (const axis of ['x', 'y']) if (Object.hasOwn(place, axis)) number(place[axis], `${where}.place.${axis}`, 0, 1);
        if (Object.hasOwn(place, 'at')) {
          pair(place.at, `${where}.place.at`, 0, 1);
          if (Object.hasOwn(place, 'x') || Object.hasOwn(place, 'y')) fail(`${where}.place`, 'at cannot be combined with x or y');
        }
        if (!['drift', 'flow', 'pulse'].includes(effect.motion)) fail(`${where}.motion`, 'expected drift, flow or pulse');
        if (effect.motion === 'pulse') {
          if (Object.hasOwn(effect, 'move')) fail(`${where}.move`, 'a pulse does not move');
        } else {
          pair(effect.move, `${where}.move`, -1, 1);
        }
        if (Object.hasOwn(effect, 'copies') && (effect.motion !== 'flow' || !Number.isInteger(effect.copies) || effect.copies < 1 || effect.copies > 4)) {
          fail(`${where}.copies`, 'a whole number from 1 to 4, for a flow only');
        }
        number(effect.dur, `${where}.dur`, 0.5, 60);
        pair(effect.op, `${where}.op`, 0, 1);
        if (effect.op[0] > effect.op[1]) fail(`${where}.op`, 'expected [min, max]');
        if (Object.hasOwn(effect, 'depth')) pair(effect.depth, `${where}.depth`, -1, 1);
        if (Object.hasOwn(effect, 'blend') && !ATLAS_SIX_BLENDS.includes(effect.blend)) fail(`${where}.blend`, `expected one of ${ATLAS_SIX_BLENDS.join(', ')}`);
      });
    }
  }
  return pilots;
}
const SYMBOL_ATLAS_SIX = loadAtlasPilots();

// The symbols without a pack crop their 16:9 painting for a phone's 75svh hero, centred unless
// docs-src/config/symbol-hero-portrait.json names the point to keep in view ("<x>% <y>%", the CSS
// object-position), for a subject painted off-centre. A pack frames its own portrait painting.
const SYMBOL_HERO_PORTRAIT_PATH = path.join(DOCS_SRC_DIR, 'config', 'symbol-hero-portrait.json');
function loadSymbolHeroPortrait() {
  const positions = JSON.parse(fs.readFileSync(SYMBOL_HERO_PORTRAIT_PATH, 'utf8'));
  const file = path.relative(ROOT_DIR, SYMBOL_HERO_PORTRAIT_PATH);
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT_DATA_DIR, 'dream-symbols.json'), 'utf8'));
  for (const [id, position] of Object.entries(positions)) {
    if (!(catalog.symbols || []).some((item) => item.id === id)) throw new Error(`Hero framing (${file}) ${id}: not a symbol of data/dream-symbols.json`);
    if (id === 'tiger' || Object.hasOwn(SYMBOL_ATLAS_SIX, id)) throw new Error(`Hero framing (${file}) ${id}: an atlas pack frames its own portrait painting`);
    const match = typeof position === 'string' && position.match(/^(\d+(?:\.\d+)?)% (\d+(?:\.\d+)?)%$/);
    if (!match || match.slice(1).some((value) => Number(value) > 100)) throw new Error(`Hero framing (${file}) ${id}: expected "<x>% <y>%", each from 0% to 100%`);
  }
  return positions;
}
const SYMBOL_HERO_PORTRAIT = loadSymbolHeroPortrait();

// The atlas in every language, read from docs-src/config/symbol-atlas-locales.json: the shared copy
// of each site language (titles, hint, kicker, quotation marks, section anchors) and, per equipped
// symbol (the tiger and the pilots) and language, its caveat sentence (or null), the tiger's journal
// lead and each scene's exact published card (its context in that language), label and anchor. A
// symbol without a language keeps the classic page in that language. French must agree with the
// pilots config. The build stops at the first entry that leaves this contract.
const ATLAS_LOCALES_PATH = path.join(DOCS_SRC_DIR, 'config', 'symbol-atlas-locales.json');
const ATLAS_FIXED_IDS = ['meaning', 'scenes', 'questions', 'variations', 'faq'];

function loadAtlasLocales() {
  const config = JSON.parse(fs.readFileSync(ATLAS_LOCALES_PATH, 'utf8'));
  const file = path.relative(ROOT_DIR, ATLAS_LOCALES_PATH);
  const fail = (at, message) => { throw new Error(`Atlas locales (${file}) ${at}: ${message}`); };
  const object = (value, at, keys, required = keys) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) fail(at, 'expected an object');
    for (const key of Object.keys(value)) if (!keys.includes(key)) fail(at, `unknown key "${key}"`);
    for (const key of required) if (!Object.hasOwn(value, key)) fail(at, `missing "${key}"`);
    return value;
  };
  const text = (value, at) => {
    if (typeof value !== 'string' || !value.trim()) fail(at, 'expected a non-empty string');
  };
  const anchor = (value, at) => {
    if (typeof value !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(value)) fail(at, 'expected lowercase letters, digits and single hyphens');
  };
  const distinct = (values, at) => {
    if (new Set(values).size !== values.length) fail(at, 'must be distinct');
  };

  object(config, 'root', ['copy', 'symbols']);
  object(config.copy, 'copy', CONFIG.languages);
  for (const lang of CONFIG.languages) {
    const at = `copy.${lang}`;
    const copy = object(config.copy[lang], at, ['navLabel', 'scenes', 'continuationTitle', 'keepKicker', 'quotes', 'chosenSeparator', 'anchors']);
    for (const key of ['navLabel', 'continuationTitle', 'keepKicker']) text(copy[key], `${at}.${key}`);
    const scenes = object(copy.scenes, `${at}.scenes`, ['title', 'hint', 'legend', 'reading', 'source', 'chosen']);
    for (const [key, value] of Object.entries(scenes)) text(value, `${at}.scenes.${key}`);
    if (!Array.isArray(copy.quotes) || copy.quotes.length !== 2 || copy.quotes.some((mark) => typeof mark !== 'string' || !mark.trim())) fail(`${at}.quotes`, 'expected an opening and a closing mark');
    if (typeof copy.chosenSeparator !== 'string' || !copy.chosenSeparator.trim()) fail(`${at}.chosenSeparator`, 'expected a separator');
    const anchors = object(copy.anchors, `${at}.anchors`, ['keepInline', 'keepFinal', 'reflection', 'reading', 'further', 'related', 'variation']);
    for (const [key, value] of Object.entries(anchors)) anchor(value, `${at}.anchors.${key}`);
    distinct([...Object.values(anchors), ...ATLAS_FIXED_IDS], `${at}.anchors (and the fixed ids ${ATLAS_FIXED_IDS.join(', ')})`);
  }

  const equipped = { tiger: TIGER_ATLAS.scenes.choices.map((choice) => choice.id) };
  for (const [id, pilot] of Object.entries(SYMBOL_ATLAS_SIX)) equipped[id] = pilot.scenes.map((scene) => scene.id);
  object(config.symbols, 'symbols', Object.keys(equipped), []);
  for (const [id, sceneIds] of Object.entries(equipped)) {
    const byLang = config.symbols[id];
    if (!byLang) {
      if (id !== 'tiger') fail(id, 'every pilot needs its French entry');
      continue;
    }
    object(byLang, id, CONFIG.languages, Object.hasOwn(SYMBOL_ATLAS_SIX, id) ? ['fr'] : []);
    for (const [lang, entry] of Object.entries(byLang)) {
      const at = `${id}.${lang}`;
      object(entry, at, ['caveat', 'scenes']);
      if (entry.caveat !== null) text(entry.caveat, `${at}.caveat`);
      object(entry.scenes, `${at}.scenes`, sceneIds);
      for (const sceneId of sceneIds) {
        const scene = object(entry.scenes[sceneId], `${at}.scenes.${sceneId}`, ['variation', 'anchor', 'label'], id === 'tiger' ? ['variation', 'anchor', 'label'] : ['variation', 'anchor']);
        text(scene.variation, `${at}.scenes.${sceneId}.variation`);
        anchor(scene.anchor, `${at}.scenes.${sceneId}.anchor`);
        if (Object.hasOwn(scene, 'label')) text(scene.label, `${at}.scenes.${sceneId}.label`);
      }
      distinct(sceneIds.map((sceneId) => entry.scenes[sceneId].anchor), `${at}.scenes anchors`);
      distinct(sceneIds.map((sceneId) => entry.scenes[sceneId].variation), `${at}.scenes variations`);
      const pilot = lang === 'fr' && SYMBOL_ATLAS_SIX[id];
      if (pilot) {
        if (entry.caveat !== pilot.caveat) fail(`${at}.caveat`, `differs from ${path.relative(ROOT_DIR, ATLAS_PILOTS_PATH)}`);
        for (const scene of pilot.scenes) {
          if (entry.scenes[scene.id].variation !== scene.variation) fail(`${at}.scenes.${scene.id}.variation`, `differs from ${path.relative(ROOT_DIR, ATLAS_PILOTS_PATH)}`);
        }
      }
    }
  }
  return config;
}
const SYMBOL_ATLAS_LOCALES = loadAtlasLocales();

// The atlas of one page in one language (its copy, caveat, journal lead and scenes), or null when
// the symbol has none there: that page stays the classic one, in its own language.
function atlasLocaleFor(symbolId, lang) {
  const locale = SYMBOL_ATLAS_LOCALES.symbols[symbolId]?.[lang];
  if (!locale) return null;
  const { scenes, ...copy } = SYMBOL_ATLAS_LOCALES.copy[lang];
  return { lang, ...copy, scenes: { id: 'scenes', ...scenes }, caveat: locale.caveat, sceneLocales: locale.scenes };
}

// The same article for a symbol without a pack in that language: the language's copy (index label,
// detailed reading, app kicker, anchors), no scenes, caveat or side illustration.
function atlasTextFor(symbolId, lang) {
  return { lang, ...SYMBOL_ATLAS_LOCALES.copy[lang], name: `Symbol ${symbolId}`, scenes: null, caveat: null, decorHtml: () => '' };
}

// The asset contract: per allowlisted symbol id, all eight of hero (landscape), portrait,
// plate (the cut-out side illustration), scene-<id> for each of its three scenes, and the
// two transparent full-frame textures layer and accent, each
// { width, height, avif?: { width: url }, webp: { width: url } }.
// Files live in docs-src/static/img/symbols/atlas-six-v2/<id>/, named
// <role>-<width>-<first 12 hex of the file's sha256>.<format> (the /img/* cache is
// immutable), never wider than the native width.
function loadAtlasSixAssets() {
  const fail = (message) => { throw new Error(`Atlas assets (${path.relative(ROOT_DIR, ATLAS_SIX_ASSETS_PATH)}): ${message}`); };
  if (!fs.existsSync(ATLAS_SIX_ASSETS_PATH)) fail('missing; every page of symbol-atlas-pilots.json needs its paintings');
  const manifest = JSON.parse(fs.readFileSync(ATLAS_SIX_ASSETS_PATH, 'utf8'));
  for (const [id, roles] of Object.entries(manifest)) {
    if (!Object.hasOwn(SYMBOL_ATLAS_SIX, id)) fail(`"${id}" is not one of ${Object.keys(SYMBOL_ATLAS_SIX).join(', ')}`);
    for (const [role, asset] of Object.entries(roles)) {
      const roles = [...ATLAS_SIX_ROLES, ...SYMBOL_ATLAS_SIX[id].scenes.map((scene) => `scene-${scene.id}`)];
      if (!roles.includes(role)) fail(`${id}: unknown role "${role}" (expected one of ${roles.join(', ')})`);
      if (!(Number.isInteger(asset.width) && asset.width > 0 && Number.isInteger(asset.height) && asset.height > 0)) fail(`${id}.${role}: width and height are required`);
      if (!asset.webp || Object.keys(asset.webp).length === 0) fail(`${id}.${role}: webp sources are required`);
      if (asset.avif && Object.keys(asset.avif).join() !== Object.keys(asset.webp).join()) fail(`${id}.${role}: avif and webp must offer the same widths`);
      for (const format of ['avif', 'webp']) {
        for (const [key, url] of Object.entries(asset[format] || {})) {
          const width = Number(key);
          if (!Number.isInteger(width) || width <= 0 || width > asset.width) fail(`${id}.${role}: ${format} width ${key} is not within the native ${asset.width}px`);
          const name = new RegExp(`^${ATLAS_SIX_IMAGES}/${id}/${role}-${width}-([0-9a-f]{12})\\.${format}$`).exec(url);
          if (!name) fail(`${id}.${role}: ${url} is not ${ATLAS_SIX_IMAGES}/${id}/${role}-${width}-<hash>.${format}`);
          const file = path.join(DOCS_SRC_DIR, 'static', url);
          if (!fs.existsSync(file)) fail(`${id}.${role}: missing docs-src/static${url}`);
          const hash = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 12);
          if (hash !== name[1]) fail(`${id}.${role}: ${url} holds content ${hash}; rename it so the immutable cache never serves a stale file`);
        }
      }
    }
  }
  // Every allowlisted page needs its eight paintings and textures: an incomplete one stops the build.
  for (const [id, pilot] of Object.entries(SYMBOL_ATLAS_SIX)) {
    const missing = [...ATLAS_SIX_ROLES, ...pilot.scenes.map((scene) => `scene-${scene.id}`)].filter((role) => !manifest[id]?.[role]);
    if (missing.length > 0) fail(`${id}: missing ${missing.join(', ')}`);
  }
  return manifest;
}
const ATLAS_SIX_ASSETS = loadAtlasSixAssets();
const SHARED_TEXTURES = sharedTextures(ATLAS_SIX_ASSETS);

// The shared motion script is served from a folder named after its hash (immutable /js/* cache).
function checkSymbolLivingScript() {
  const file = path.join(DOCS_SRC_DIR, 'static', SYMBOL_LIVING_DIR, 'symbol-living.js');
  const hash = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 12);
  if (!SYMBOL_LIVING_DIR.endsWith(`/${hash}`)) throw new Error(`symbol-living.js hashes to ${hash}: move it to /js/symbol-living/${hash}/ and update SYMBOL_LIVING_DIR`);
}

// Depth relief (js/symbol-relief): on the pages named in docs-src/config/symbol-relief.json, a WebGL
// canvas laid over the hero and over an opened scene gives the painting real depth from a greyscale
// depth map, at the level chosen on the prototype. It is an enhancement of the living painting, never
// a replacement: without a graphics card, on a device that cannot hold the frame rate or with reduced
// motion, the page keeps the shared motion above. The engine sits in a folder named after its hash;
// the maps are small files beside it, each addressed with its own hash (immutable /js/* cache).
const SYMBOL_RELIEF_DIR = '/js/symbol-relief/ddc50172802f';
const SYMBOL_RELIEF_MAPS = '/js/symbol-relief/maps';
const SYMBOL_RELIEF_PATH = path.join(DOCS_SRC_DIR, 'config', 'symbol-relief.json');
function loadSymbolReliefPages() {
  const settings = loadSymbolRelief(SYMBOL_RELIEF_PATH);
  const file = path.relative(ROOT_DIR, SYMBOL_RELIEF_PATH);
  const fail = (message) => { throw new Error(`Symbol relief (${file}): ${message}`); };
  const engine = path.join(DOCS_SRC_DIR, 'static', SYMBOL_RELIEF_DIR, 'symbol-relief.js');
  const engineHash = crypto.createHash('sha256').update(fs.readFileSync(engine)).digest('hex').slice(0, 12);
  if (!SYMBOL_RELIEF_DIR.endsWith(`/${engineHash}`)) fail(`symbol-relief.js hashes to ${engineHash}: move it to /js/symbol-relief/${engineHash}/ and update SYMBOL_RELIEF_DIR`);
  const mapsDir = path.join(DOCS_SRC_DIR, 'static', SYMBOL_RELIEF_MAPS);
  const used = new Set();
  const address = (id, name) => {
    const map = path.join(mapsDir, name);
    if (!fs.existsSync(map)) fail(`${id}: missing map ${path.relative(ROOT_DIR, map)}`);
    used.add(name);
    return `${SYMBOL_RELIEF_MAPS}/${name}?v=${crypto.createHash('sha256').update(fs.readFileSync(map)).digest('hex').slice(0, 12)}`;
  };
  const pages = {};
  for (const [id, relief] of Object.entries(settings)) {
    const pilot = SYMBOL_ATLAS_SIX[id];
    const assets = ATLAS_SIX_ASSETS[id];
    if (!pilot || !assets) fail(`${id} is not a page of ${path.relative(ROOT_DIR, ATLAS_PILOTS_PATH)}`);
    for (const role of ['hero', 'portrait', 'layer', 'accent']) if (!assets[role]) fail(`${id}: its pack has no ${role}`);
    const maps = reliefMaps(id, relief);
    const views = {};
    for (const [name, files] of Object.entries(maps.views)) {
      views[name] = {
        match: `${SYMBOL_RELIEF_VIEWS[name]}-`,
        depth: address(id, files.depth),
        back: address(id, files.back),
        ...reliefView(relief, name, pilot, assets, (texture) => atlasSixLayerSrc(assets[texture], 960)),
      };
    }
    const scenes = pilot.scenes.filter((scene) => Object.hasOwn(maps.scenes, scene.id)).map((scene) => ({
      surface: `scene-${scene.id}-expanded`,
      depth: address(id, maps.scenes[scene.id]),
      ...relief.scenes[scene.id],
    }));
    const unknown = Object.keys(maps.scenes).filter((scene) => !pilot.scenes.some((entry) => entry.id === scene));
    if (unknown.length > 0) fail(`${id}.scenes: ${unknown.join(', ')} is not a scene of the page`);
    pages[id] = { ...SYMBOL_RELIEF_LEVEL, spark: relief.spark, motes: relief.motes, views, scenes, sceneLook: SYMBOL_RELIEF_SCENE_LOOK };
  }
  const extraMaps = readingMaps(address);
  // A map no page reads would still ship and weigh on every visitor's cache: it stops the build.
  const stray = fs.readdirSync(mapsDir).filter((name) => !used.has(name));
  if (stray.length > 0) fail(`${path.relative(ROOT_DIR, mapsDir)} holds unused maps: ${stray.join(', ')}`);
  return { pages, extraMaps };
}
const { pages: SYMBOL_RELIEF_PAGES, extraMaps } = loadSymbolReliefPages();
const atlasArrival = renderAtlasArrival();

function atlasSixSrcset(files) {
  return Object.entries(files)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([width, url]) => `${url} ${width}w`)
    .join(', ');
}

function atlasSixSourcesHtml(assets, heroSizes) {
  const sources = [];
  for (const [asset, media, sizes] of [[assets.portrait, ATLAS_SIX_PORTRAIT_MEDIA, '100vw'], [assets.hero, null, heroSizes]]) {
    if (!asset) continue;
    for (const format of ['avif', 'webp']) {
      if (!asset[format]) continue;
      sources.push(`
                        <source${media ? ` media="${media}"` : ''} type="image/${format}" srcset="${atlasSixSrcset(asset[format])}" sizes="${sizes}" width="${asset.width}" height="${asset.height}">`);
    }
  }
  return sources.join('');
}

// The cut-out side illustration, beside the meaning from 1440px: no source matches
// below, so phones and narrower screens never fetch it. Its wrapper holds its motion.
function renderAtlasSixPlate(asset) {
  const { decorMedia: media, decorSizes: sizes } = TIGER_ATLAS;
  return `<div class="atlas-decor atlas-decor--living" data-living-surface="plate">
                        <picture aria-hidden="true">${['avif', 'webp'].filter((format) => asset[format]).map((format) => `
                            <source media="${media}" type="image/${format}" srcset="${atlasSixSrcset(asset[format])}" sizes="${sizes}">`).join('')}
                            <img src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==" alt="" width="${asset.width}" height="${asset.height}" loading="lazy" decoding="async">
                        </picture>
                    </div>`;
}

// Use the same landscape painting for the choice and its immersive reading, with
// independent responsive sizes and motion surfaces so each can stop off screen.
function renderAtlasSixScenePicture(role, asset, expanded = false) {
  const smallest = Object.keys(asset.webp).map(Number).sort((a, b) => a - b)[0];
  const sizes = expanded
    ? '(min-width: 768px) 40rem, calc(100vw - 3rem)'
    : TIGER_ATLAS.sceneSizes;
  return `<picture class="${expanded ? 'atlas-scene-art' : 'atlas-scene-thumb'}" data-living-surface="${role}${expanded ? '-expanded' : ''}">${asset.avif ? `
                                        <source type="image/avif" srcset="${atlasSixSrcset(asset.avif)}" sizes="${sizes}">` : ''}
                                        <img src="${asset.webp[smallest]}" srcset="${atlasSixSrcset(asset.webp)}" sizes="${sizes}" alt="" width="${asset.width}" height="${asset.height}" loading="lazy" decoding="async">
                                    </picture>`;
}

// Motion config read by js/symbol-living: one surface per painting (hero, plate, each
// thumbnail), each with its two channels; the hero's scene follows the painting the
// browser shows, told by the start of its file names (`match(role)`). Both textures load once,
// at 960px, and serve every surface. Without a texture the page gets no motion script.
function atlasSixLivingConfig({ motion, scenes: pilotScenes }, assets, match, thumbnails = true) {
  const src = {
    layer: assets.layer && atlasSixLayerSrc(assets.layer, 960),
    accent: assets.accent && atlasSixLayerSrc(assets.accent, 960),
  };
  const layers = (list, painting) => list
    .filter((layer) => src[layer.texture])
    .map(({ texture, place, ...layer }) => ({ channel: texture === 'layer' ? 'a' : 'b', src: src[texture], box: atlasSixBox(place, painting, assets[texture]), ...layer }));
  const surfaces = [];
  if (assets.hero) {
    const scenes = { landscape: { match: match('hero'), layers: layers(motion.hero.landscape, assets.hero) } };
    if (assets.portrait) scenes.portrait = { match: match('portrait'), layers: layers(motion.hero.portrait, assets.portrait) };
    surfaces.push({ name: 'hero', selector: '.symbol-hero', img: '.symbol-hero-media img', figure: '.symbol-hero-figure', depth: motion.parallax, eager: true, scenes });
  }
  if (assets.plate) {
    surfaces.push({ name: 'plate', selector: '[data-living-surface="plate"]', img: 'img', mask: true, scenes: { plate: { match: match('plate'), layers: layers(motion.plate, assets.plate) } } });
  }
  pilotScenes.forEach((scene, index) => {
    const role = `scene-${scene.id}`;
    if (!assets[role]) return;
    // Thumbnails share the default effects and phase; a local light can follow its subject in each scene.
    for (const name of thumbnails ? [role, `${role}-expanded`] : [`${role}-expanded`]) {
      surfaces.push({ name, selector: `[data-living-surface="${name}"]`, img: 'img', clip: true, phase: index / pilotScenes.length, scenes: { [role]: { match: match(role), layers: layers(motion.scenes?.[scene.id] ?? motion.thumb, assets[role]) } } });
    }
  });
  const live = surfaces.filter((surface) => Object.values(surface.scenes).some((scene) => scene.layers.length > 0));
  if (live.length === 0) return null;
  // No toggles: the pages carry no pause control (owner decision), so the shared module mounts none;
  // reduced motion, a hidden tab and a painting off screen still stop the effects.
  return { surfaces: live };
}

// Generate HTML page for a symbol
function generatePage(symbol, allSymbols, i18n, extended, lang) {
  const t = i18n[lang];
  const symbolData = symbol[lang];
  const modifiedDate = getSymbolModifiedDate(symbol, lang);
  const homePath = localizedHomePath(lang);
  const homeUrl = localizedHomeUrl(lang);
  const hreflang = generateHreflangUrls(symbol);
  const sharedMetaTitle = generateMetaTitle(symbol, i18n, lang);
  const sharedMetaDescription = generateMetaDescription(symbol, i18n, lang);
  const documentTitle = symbolData.documentTitle || sharedMetaTitle;
  const documentMetaDescription = truncateMetaDescription(
    symbolData.documentMetaDescription || sharedMetaDescription
  );
  const categoryName = t.category_names?.[symbol.category] || symbol.category;
  const relatedSymbols = getRelatedSymbols(symbol, allSymbols, lang);
  const extendedContent = getExtendedContent(symbol.id, extended, lang);

  // Keep web detail behavior aligned with Expo app:
  // only render interpretation/variations when present in shared extended datasets.
  const fullInterpretation = injectEditorialLinks(
    symbol.id,
    lang,
    sanitizeEmDashes(extendedContent.fullInterpretation)
  );
  const guided = symbolData.documentIntro?.scenes;
  const variations = [...(extendedContent.variations || [])];
  for (const choice of guided || []) {
    if (choice.meaning) variations.push({ context: choice.variation, meaning: choice.meaning });
  }
  const hasInterpretation = Boolean(fullInterpretation && String(fullInterpretation).trim());
  const hasVariations = variations.length > 0;
  const illustration = resolveSymbolIllustration(
    symbol.id,
    extendedContent.illustration,
    symbolData,
    lang
  );
  const responsiveIllustration = resolveResponsiveSymbolIllustration(illustration);
  const heroImageSizes = '(min-width: 2560px) 2560px, 100vw';
  const preferredImageUrl = responsiveIllustration
    ? `https://noctalia.app${responsiveIllustration.src}`
    : DEFAULT_SOCIAL_IMAGE;
  const preferredImageWidth = responsiveIllustration?.width || 1200;
  const preferredImageHeight = responsiveIllustration?.height || 630;
  const preferredImageAlt = illustration?.alt || sharedMetaTitle;
  const softCta = symbolData.softCta && symbolData.softCta.href
    ? {
        ...symbolData.softCta,
        // The shared catalog still contains Android-only labels for older campaigns.
        kicker: symbolData.softCta.kicker?.replace(/ (?:en|su) Android$/, ''),
        button: symbolData.softCta.button?.replace(/ en Android$/, ''),
      }
    : null;
  // The same paintings, engines and profiles serve every language with its own words.
  const atlasLocale = atlasLocaleFor(symbol.id, lang);
  const livingPainting = symbol.id === 'tiger' && Boolean(atlasLocale);
  const atlasSix = atlasLocale && Object.hasOwn(SYMBOL_ATLAS_SIX, symbol.id) ? SYMBOL_ATLAS_SIX[symbol.id] : null;
  if (atlasSix && lang === 'fr' && symbolData.slug !== atlasSix.slug) throw new Error(`Atlas ${symbol.id}: the French slug is ${symbolData.slug}, not ${atlasSix.slug}`);
  const atlasSixAssets = atlasSix ? ATLAS_SIX_ASSETS[symbol.id] || {} : null;
  const livingPage = livingPainting || Boolean(atlasSix);
  // Both subjects live high in the portrait. Centre-cropping them on a
  // squarer tablet hides the bee's wings and cuts through the volcano.
  const topAligned = symbol.id === 'bee' || symbol.id === 'volcano';
  const heroPortraitPosition = topAligned ? '50% 0%' : livingPainting ? '50% 35%' : atlasSix ? atlasSix.portraitPosition : SYMBOL_HERO_PORTRAIT[symbol.id] || '50% 50%';
  let livingPaintingScriptHtml = '';
  // The tiger moves its own paintings on the same engine; its landscape hero is the page's illustration.
  const tigerHeroMatch = livingPainting && responsiveIllustration ? path.posix.basename(responsiveIllustration.src).match(/^(.*-)[0-9]+w\.\w+$/)?.[1] : null;
  if (livingPainting && responsiveIllustration && !tigerHeroMatch) throw new Error(`Tiger atlas: the hero ${responsiveIllustration.src} is not named <name>-<width>w.<format>`);
  const livingConfig = atlasSix
    ? atlasSixLivingConfig(atlasSix, atlasSixAssets, (role) => `${role}-`, !guided)
    : tigerHeroMatch
      ? atlasSixLivingConfig(
        { motion: TIGER_ATLAS.motion, scenes: TIGER_ATLAS.scenes.choices },
        { ...TIGER_ATLAS_ASSETS, hero: { width: responsiveIllustration.width, height: responsiveIllustration.height } },
        (role) => (role === 'hero' ? tigerHeroMatch : TIGER_ATLAS_MATCH[role]),
      )
      : null;
  // Keep the application catalogue and the other locales' original packs intact.
  const reliefConfig = atlasSix ? SYMBOL_RELIEF_PAGES[symbol.id] : null;
  const pageRelief = reliefConfig && { ...reliefConfig, scenes: [...reliefConfig.scenes] };
  const reading = prepareReading({
    id: symbol.id, lang, symbols: allSymbols, living: livingConfig, relief: pageRelief, maps: extraMaps,
    pack(id) {
      const assets = ATLAS_SIX_ASSETS[id];
      const config = atlasSixLivingConfig(SYMBOL_ATLAS_SIX[id], assets, role => role + '-');
      return { assets, surfaces: config.surfaces };
    },
  });
  if (livingConfig) {
    checkSymbolLivingScript();
    livingConfig.atmosphere = symbolAtmosphere(symbol, atlasSixAssets, SHARED_TEXTURES);
    if (atlasSix) {
      focusHero(livingConfig);
      frameSceneLights(livingConfig);
    }
    livingPaintingScriptHtml = `
    <script type="application/json" id="symbol-living-config">${JSON.stringify(livingConfig).replace(/</g, '\\u003c')}</script>
    <script src="${SYMBOL_LIVING_DIR}/symbol-living.js" defer></script>`;
    // The relief starts after the page has loaded and hides the shared layers only while it runs.
    if (pageRelief) {
      livingPaintingScriptHtml += `
    <script type="application/json" id="symbol-relief-config">${JSON.stringify(pageRelief).replace(/</g, '\\u003c')}</script>
    <script src="${SYMBOL_RELIEF_DIR}/symbol-relief.js" defer></script>`;
    }
  }

  // Generate variations HTML
  const variationsHtml = variations.map(v => `
                    <div class="variation-card">
                        <h3>${renderVariationContext(symbol.id, lang, v.context)}</h3>
                        <p>${escapeHtml(sanitizeEmDashes(v.meaning))}</p>
                    </div>`).join('\n');

  // On a phone held upright a page without a pack crops its painting to the 75svh hero: it is drawn
  // 75vh times its ratio wide, wider than the screen, and its sources are picked for that width.
  const staticHeroSizes = !livingPage && responsiveIllustration
    ? `${TIGER_LIVING.media} ${Math.ceil(75 * responsiveIllustration.width / responsiveIllustration.height)}vh, ${heroImageSizes}`
    : heroImageSizes;
  const heroPictureHtml = illustration && responsiveIllustration ? `
                    <picture class="symbol-hero-media">${livingPainting ? tigerLivingSourcesHtml() : atlasSix ? atlasSixSourcesHtml(atlasSixAssets, heroImageSizes) : ''}${responsiveIllustration.avifSrcset ? `
                        <source type="image/avif" srcset="${escapeHtml(responsiveIllustration.avifSrcset)}" sizes="${staticHeroSizes}">` : ''}
                        <img src="${escapeHtml(responsiveIllustration.src)}"
                             ${responsiveIllustration.srcset ? `srcset="${escapeHtml(responsiveIllustration.srcset)}"` : ''}
                             sizes="${staticHeroSizes}"
                             alt="${escapeHtml(preferredImageAlt)}"
                             fetchpriority="high"
                             decoding="async"
                             width="${escapeHtml(String(responsiveIllustration.width))}"
                             height="${escapeHtml(String(responsiveIllustration.height))}">
                    </picture>` : '';

  // Generate ask yourself HTML
  const askYourselfHtml = symbolData.askYourself.map(q => `
                    <li class="symbol-question-item">${escapeHtml(q)}</li>`).join('\n');

  // Generate related symbols HTML
  const relatedSymbolsHtml = relatedSymbols.map(rs => `
                    <a href="/${lang}/${CONFIG.symbolsPath[lang]}/${rs.slug}" class="symbol-link">
                        <span>${escapeHtml(rs.name)}</span>
                    </a>`).join('\n');

  // Related reading: a thematic guide when one is mapped, otherwise the
  // related blog article — always naming the actual destination.
  const relatedGuidePage = getRelatedGuidePage(symbol);
  const relatedGuideSlug = relatedGuidePage?.slugs?.[lang];
  const relatedGuideTitle = relatedGuidePage?.[lang]?.title;
  const relatedArticle = symbol.relatedArticles?.[lang];
  let relatedReadingCard = '';
  if (relatedGuideSlug && relatedGuideTitle) {
    relatedReadingCard = `
                <a href="/${lang}/guides/${relatedGuideSlug}" class="symbol-reading-card">
                    <span class="symbol-reading-label">${t.related_guide_label}</span>
                    <h3>${escapeHtml(relatedGuideTitle)}</h3>
                    <span class="symbol-reading-cta">${t.read_guide}</span>
                </a>`;
  } else if (relatedArticle) {
    const relatedArticleTitle = getBlogTitleBySlug(lang, relatedArticle);
    relatedReadingCard = `
                <a href="/${lang}/blog/${relatedArticle}" class="symbol-reading-card">
                    <span class="symbol-reading-label">${t.in_depth_guide}</span>
                    <h3>${escapeHtml(relatedArticleTitle || `${symbolData.name} - ${t.in_depth_guide}`)}</h3>
                    <span class="symbol-reading-cta">${t.read_article}</span>
                </a>`;
  }

  // Every published answer (the house has seven).
  const symbolFaq = Array.isArray(symbolData.faq) ? symbolData.faq : [];

  const conversionPath = `/${lang}/${CONFIG.symbolsPath[lang]}/${symbolData.slug}`;
  // The symbol's own invitation (same links and tracking as before), for the app after the meaning.
  // Its browser button follows the sitewide pause of the browser journal, like the other ones.
  const softCtaActions = () => {
    const action = softCta.href.startsWith(siteConfig.storeLinks.androidBase)
      ? renderStoreLinks(lang, { pagePath: conversionPath, placement: 'inline', playHref: softCta.href, linkClass: 'atlas-primary' })
      : `<a href="${escapeHtml(softCta.href)}" class="atlas-primary"><i data-lucide="arrow-right" class="w-5 h-5"></i>${escapeHtml(softCta.button || t.cta_button)}</a>`;
    return `<div class="atlas-actions">
                            ${action}${softCta.webButton ? `
                            <a${conversionLinkAttributes(conversionPath, 'inline', 'web')} href="${escapeHtml(getWebAppUrl({ medium: 'symbol_page', content: symbol.id }))}" class="symbol-webapp-cta atlas-secondary" rel="noopener"><i data-lucide="arrow-up-right" class="w-4 h-4"></i>${escapeHtml(softCta.webButton)}</a>` : ''}
                        </div>`;
  };
  const visibleHeadline = `${t.h1_prefix} ${symbolData.name}`.trim();
  const sheetLabels = getSymbolSheetLabels(lang);
  const jumpItems = [
    {
      href: 'meaning',
      icon: 'eye',
      label: sheetLabels.meaning,
      enabled: hasInterpretation
    },
    {
      href: 'variations',
      icon: 'waves',
      label: sheetLabels.variations,
      enabled: hasVariations
    },
    {
      href: 'questions',
      icon: 'help-circle',
      label: sheetLabels.questions,
      enabled: true
    }
  ].filter(item => item.enabled);
  // The questions come before the variations: the bar follows the page, which the active-link
  // scan below expects.
  jumpItems.sort((a, b) => Number(a.href === 'variations') - Number(b.href === 'variations'));
  const jumpNavHtml = jumpItems.map((item, index) => `
                    <a href="#${item.href}" class="symbol-jump-link ${index === 0 ? 'is-active' : ''}">
                        <i data-lucide="${item.icon}" class="w-5 h-5"></i>
                        <span>${escapeHtml(item.label)}</span>
                    </a>`).join('');
  const definedTermJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'DefinedTerm',
    name: symbolData.name,
    description: symbolData.shortDescription,
    inDefinedTermSet: {
      '@type': 'DefinedTermSet',
      name: t.symbols,
      url: `https://noctalia.app/${lang}/guides/${t.dictionary_slug}`
    },
    url: `https://noctalia.app/${lang}/${CONFIG.symbolsPath[lang]}/${symbolData.slug}`
  };

  const articleJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: visibleHeadline,
    description: sharedMetaDescription,
    image: {
      '@type': 'ImageObject',
      contentUrl: preferredImageUrl,
      url: preferredImageUrl,
      width: preferredImageWidth,
      height: preferredImageHeight,
    },
    author: canonicalOrganization(),
    publisher: canonicalOrganization(),
    datePublished: CONFIG.datePublished,
    dateModified: modifiedDate,
    mainEntityOfPage: { '@type': 'WebPage', '@id': `https://noctalia.app/${lang}/${CONFIG.symbolsPath[lang]}/${symbolData.slug}` },
    inLanguage: getLanguageTag(lang)
  };

  const breadcrumbListJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: t.home, item: homeUrl },
      { '@type': 'ListItem', position: 2, name: SHARED_LOCALES[lang].explore.dictionaryName, item: `https://noctalia.app/${lang}/guides/${t.dictionary_slug}` },
      { '@type': 'ListItem', position: 3, name: symbolData.name, item: `https://noctalia.app/${lang}/${CONFIG.symbolsPath[lang]}/${symbolData.slug}` }
    ]
  };

  const faqItems = reading?.faq ?? symbolFaq;
  const faqCardsHtml = faqItems.map(item => `
                    <div class="symbol-faq-card">
                        <h3>${escapeHtml(sanitizeEmDashes(item.question))}</h3>
                        <p>${escapeHtml(sanitizeEmDashes(item.answer))}</p>
                    </div>`).join('\n');

  const faqPageJsonLd = faqItems.length > 0 ? {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqItems.map(item => ({
      '@type': 'Question',
      name: sanitizeEmDashes(item.question),
      acceptedAnswer: { '@type': 'Answer', text: sanitizeEmDashes(item.answer) }
    }))
  } : null;


  const hreflangLinks = CONFIG.languages
    .filter(l => hreflang[l])
    .map(l => `    <link rel="alternate" hreflang="${getLanguageTag(l)}" href="${hreflang[l]}">`)
    .join('\n');
  const currentPaths = Object.fromEntries(
    CONFIG.languages.map(l => [l, `/${l}/${CONFIG.symbolsPath[l]}/${symbol[l]?.slug || symbolData.slug}`])
  );
  const shellContext = createGeneratedShellContext(lang, currentPaths);
  const { html: atlasArticleHtml, sceneStyles } = renderAtlasArticle({
    lang, t, symbolData, sheetLabels,
    reading, version: CONFIG.cssVersion,
    reverie: renderReverie(shellContext),
    interpretationHtml: hasInterpretation ? fullInterpretation : '',
    variations,
    variationsHtml,
    askYourselfHtml,
    faqCardsHtml,
    relatedSymbolsHtml,
    relatedReadingCard,
    jumpNavHtml,
    jumpCount: jumpItems.length,
    softCta,
    softCtaActions,
    conversionActions: (placement) => renderTigerAtlasActions(lang, symbol.id, currentPaths[lang], placement),
  }, livingPainting ? {
    ...TIGER_ATLAS_PAGE,
    ...atlasLocale,
    scenes: { ...atlasLocale.scenes, choices: TIGER_ATLAS.scenes.choices.map((choice) => ({ ...choice, ...atlasLocale.sceneLocales[choice.id], image: `scene-${choice.id}` })) },
  } : atlasSix ? {
    ...atlasLocale,
    name: `Atlas ${symbol.id}`,
    scenes: { ...atlasLocale.scenes, choices: atlasSix.scenes.map((scene) => ({ id: scene.id, ...atlasLocale.sceneLocales[scene.id], image: atlasSixAssets[`scene-${scene.id}`] ? `scene-${scene.id}` : undefined })) },
    sceneText: 'full',
    scenePicture: (role, expanded) => renderAtlasSixScenePicture(role, atlasSixAssets[role], expanded),
    decorHtml: () => (atlasSixAssets.plate ? renderAtlasSixPlate(atlasSixAssets.plate) : ''),
  } : atlasTextFor(symbol.id, lang));

  // Generate the full HTML
  return `<!DOCTYPE html>
<html lang="${getLanguageTag(lang)}" class="scroll-smooth">

<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="theme-color" content="#0a0514">
    <title>${escapeHtml(documentTitle)} | Noctalia</title>
    <meta name="description" content="${escapeHtml(documentMetaDescription)}">
    <link rel="canonical" href="https://noctalia.app/${lang}/${CONFIG.symbolsPath[lang]}/${symbolData.slug}">
${hreflangLinks}
    <link rel="alternate" hreflang="x-default" href="${hreflang.en}">
    <link rel="icon" href="/favicon.svg" type="image/svg+xml">
    <link rel="icon" href="/favicon.ico" type="image/x-icon" sizes="64x64 48x48 32x32 16x16">
    <link rel="icon" href="/favicon.png" type="image/png" sizes="192x192">
    <link rel="apple-touch-icon" href="/logo192.png" sizes="192x192">
${renderAhrefsAnalyticsScript()}

    <!-- Open Graph -->
    <meta property="og:type" content="article">
    <meta property="og:title" content="${escapeHtml(documentTitle)}">
    <meta property="og:description" content="${escapeHtml(symbolData.shortDescription)}">
    <meta property="og:url" content="https://noctalia.app/${lang}/${CONFIG.symbolsPath[lang]}/${symbolData.slug}">
    <meta property="og:image" content="${preferredImageUrl}">
    <meta property="og:site_name" content="Noctalia">
    <meta property="og:image:width" content="${preferredImageWidth}">
    <meta property="og:image:height" content="${preferredImageHeight}">
    <meta property="og:image:alt" content="${escapeHtml(preferredImageAlt)}">
    <meta property="og:locale" content="${t.locale}">
${CONFIG.languages.filter(l => l !== lang).map(l => `    <meta property="og:locale:alternate" content="${siteConfig.localeCodes[l]}">`).join('\n')}
    <meta property="article:published_time" content="${CONFIG.datePublished}">
    <meta property="article:modified_time" content="${modifiedDate}">
    <meta property="article:author" content="Noctalia">
    <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">

    <!-- Twitter -->
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${escapeHtml(documentTitle)}">
    <meta name="twitter:description" content="${escapeHtml(symbolData.shortDescription)}">
    <meta name="twitter:image" content="${preferredImageUrl}">
    <meta name="twitter:site" content="@NoctaliaDreams">
    <meta name="twitter:image:alt" content="${escapeHtml(preferredImageAlt)}">

    <!-- Styles -->
    <link rel="stylesheet" href="/css/styles.min.css?v=${CONFIG.cssVersion}">
    <link rel="stylesheet" href="/css/symbol.css?v=${CONFIG.cssVersion}">${sceneStyles}
    ${heroPictureHtml ? atlasArrival.styles : ''}

    <!-- Schema.org DefinedTerm -->
${renderJsonLd(definedTermJsonLd)}

    <!-- Schema.org Article -->
${renderJsonLd(articleJsonLd)}

    <!-- Schema.org BreadcrumbList -->
${renderJsonLd(breadcrumbListJsonLd)}

${faqPageJsonLd ? `    <!-- Schema.org FAQPage -->\n${renderJsonLd(faqPageJsonLd)}` : ''}
</head>

<body class="symbol-page bg-dream-dark text-white antialiased selection:bg-dream-salmon selection:text-dream-dark overflow-x-hidden">
    <div class="aurora-bg"></div>

    <!-- Navbar -->
${renderNavigation(shellContext)}

    <main class="symbol-page-main pb-20">
            <!-- Header -->
            <header class="symbol-hero${livingPage ? ' symbol-hero--living' : ''}${atlasSix ? ' symbol-hero--pack' : ''}${heroPictureHtml ? '' : ' symbol-hero--bare'}" data-image-seo-hero="true" style="--symbol-portrait-position: ${escapeHtml(heroPortraitPosition)}">
                <figure class="symbol-hero-figure" data-image-seo-role="symbol-hero" data-image-asset-id="symbol.${escapeHtml(symbol.id)}">
${heroPictureHtml}${heroPictureHtml ? atlasArrival.script : ''}
                    ${illustration?.caption ? `<figcaption class="symbol-hero-caption">${escapeHtml(illustration.caption)}</figcaption>` : ''}
                </figure>
                <div class="symbol-hero-overlay">
                    <nav class="symbol-breadcrumb text-sm" aria-label="Breadcrumb">
                        <ol class="flex items-center gap-2 flex-wrap">
                            <li><a href="${homePath}" class="hover:text-dream-salmon transition-colors">${t.home}</a></li>
                            <li class="text-purple-400">/</li>
                            <li><a href="/${lang}/guides/${t.dictionary_slug}" class="hover:text-dream-salmon transition-colors">${SHARED_LOCALES[lang].explore.dictionaryName}</a></li>
                            <li class="text-purple-400">/</li>
                            <li><span class="text-dream-cream">${escapeHtml(symbolData.name)}</span></li>
                        </ol>
                    </nav>
                    <div class="symbol-hero-copy">
                        <div class="symbol-hero-chips flex flex-wrap gap-3 mb-6">
                            <a href="/${lang}/${CONFIG.symbolsPath[lang]}/${t.category_slugs[symbol.category]}"
                               class="symbol-category-chip symbol-chip">
                                ${categoryName}
                            </a>
                        </div>

                        <h1 class="symbol-heading font-serif text-3xl md:text-6xl mb-0 leading-[0.96]">
                            <span data-page-intent="quick-symbol-reference">${escapeHtml(symbolData.name)}</span>
                        </h1>
                    </div>
                </div>
            </header>

        ${atlasArticleHtml}
    </main>

${renderSharedFooter(shellContext, { includeReverie: false })}

    <script src="/js/site-shell.js?v=${CONFIG.cssVersion}" defer></script>
    <script>
        document.addEventListener('DOMContentLoaded', () => {
            const jumpLinks = Array.from(document.querySelectorAll('.symbol-jump-link'));
            const jumpNav = document.querySelector('.symbol-jump-nav');
            const jumpTargets = jumpLinks
                .map((link) => {
                    const hash = link.getAttribute('href');
                    return hash ? { hash, section: document.querySelector(hash) } : null;
                })
                .filter((item) => item && item.section);
            let jumpStart = 0;
            const refreshJumpStart = () => {
                if (!jumpNav) return;
                document.body.classList.remove('symbol-jump-fixed');
                jumpStart = jumpNav.getBoundingClientRect().top + window.scrollY;
            };
            const updateJumpPosition = () => {
                if (!jumpNav || window.innerWidth >= 768) {
                    document.body.classList.remove('symbol-jump-fixed');
                    return;
                }
                document.body.classList.toggle('symbol-jump-fixed', window.scrollY > jumpStart - 76);
            };
            const setActiveJumpLink = (hash) => {
                if (!jumpLinks.length) return;
                const normalized = hash || jumpLinks[0].getAttribute('href');
                jumpLinks.forEach((link) => {
                    link.classList.toggle('is-active', link.getAttribute('href') === normalized);
                });
            };
            const getJumpOffset = () => window.innerWidth < 768 ? 188 : 96;
            const updateActiveJumpLink = () => {
                if (!jumpTargets.length) return;
                const probeY = getJumpOffset() + 1;
                let activeHash = jumpTargets[0].hash;
                for (const target of jumpTargets) {
                    const rect = target.section.getBoundingClientRect();
                    if (rect.top <= probeY) {
                        activeHash = target.hash;
                    }
                    if (rect.top <= probeY && rect.bottom > probeY) break;
                }
                setActiveJumpLink(activeHash);
            };
            jumpLinks.forEach((link) => {
                link.addEventListener('click', (event) => {
                    const hash = link.getAttribute('href');
                    const target = hash ? document.querySelector(hash) : null;
                    if (!hash || !target) {
                        setActiveJumpLink(hash);
                        return;
                    }
                    event.preventDefault();
                    setActiveJumpLink(hash);
                    const offset = getJumpOffset();
                    const top = target.getBoundingClientRect().top + window.scrollY - offset;
                    window.history.pushState(null, '', hash);
                    window.scrollTo({ top, behavior: 'smooth' });
                });
            });
            window.addEventListener('hashchange', () => setActiveJumpLink(window.location.hash));
            window.addEventListener('resize', () => {
                refreshJumpStart();
                updateJumpPosition();
                updateActiveJumpLink();
            });
            window.addEventListener('scroll', () => {
                updateJumpPosition();
                updateActiveJumpLink();
            }, { passive: true });
            refreshJumpStart();
            updateJumpPosition();
            if (window.location.hash) {
                setActiveJumpLink(window.location.hash);
            } else {
                updateActiveJumpLink();
            }
        });
    </script>
    <script src="/js/language-dropdown.js?v=${CONFIG.cssVersion}" defer></script>
    <script src="/js/mobile-menu.js?v=${CONFIG.cssVersion}" defer></script>${livingPaintingScriptHtml}
</body>
</html>`;
}

// Main function
function main() {
  console.log('🌙 Dream Symbol Pages Generator\n');

  const { symbols, i18n, extended } = loadData();
  console.log(`📚 Loaded ${symbols.symbols.length} symbols`);
  console.log(`🌍 Languages: ${CONFIG.languages.join(', ')}`);

  let symbolsToGenerate = symbols.symbols;
  if (args.priority) {
    const priority = parseInt(args.priority);
    symbolsToGenerate = symbolsToGenerate.filter(s => s.priority === priority);
    console.log(`🎯 Filtered to priority ${priority}: ${symbolsToGenerate.length} symbols`);
  }

  // Filter by symbol id(s) if specified (comma-separated)
  if (args.id) {
    const ids = String(args.id).split(',').map(s => s.trim()).filter(Boolean);
    const unknown = ids.filter(id => !symbols.symbols.some(symbol => symbol.id === id));
    if (!ids.length || unknown.length) {
      throw new Error(`Unknown --id: ${unknown.join(', ') || '(empty)'}. No pages were written.`);
    }
    symbolsToGenerate = symbolsToGenerate.filter(s => ids.includes(s.id));
    console.log(`🔎 Filtered to ids: ${ids.join(', ')} (${symbolsToGenerate.length} symbols)`);
  }

  let languages = CONFIG.languages;
  if (args.lang) {
    languages = [args.lang];
    console.log(`🌍 Filtered to language: ${args.lang}`);
  }

  const totalPages = symbolsToGenerate.length * languages.length;
  console.log(`\n📄 Generating ${totalPages} pages...\n`);

  let generated = 0;
  let errors = 0;

  for (const lang of languages) {
    const langDir = path.join(CONFIG.outputDir, lang, CONFIG.symbolsPath[lang]);

    if (!args['dry-run']) {
      fs.mkdirSync(langDir, { recursive: true });
    }

    for (const symbol of symbolsToGenerate) {
      const symbolData = symbol[lang];
      if (!symbolData) {
        console.log(`⚠️  Skipping ${symbol.id} for ${lang} (no translation)`);
        errors++;
        continue;
      }

      const filename = `${symbolData.slug}.html`;
      const filepath = path.join(langDir, filename);

      try {
        const html = generatePage(symbol, symbols.symbols, i18n, extended, lang);

        if (args['dry-run']) {
          console.log(`  [DRY RUN] Would create: ${filepath}`);
        } else {
          const hasExplicitModifiedDate = hasExplicitSymbolModifiedDate(symbol, lang);
          writeGeneratedHtml(filepath, html, {
            preserveDateOnlyChanges: !hasExplicitModifiedDate,
            preserveExistingModifiedDate: !hasExplicitModifiedDate,
          });
          console.log(`  ✅ ${lang}/${CONFIG.symbolsPath[lang]}/${filename}`);
        }
        generated++;
      } catch (err) {
        console.error(`  ❌ Error generating ${symbol.id} (${lang}): ${err.message}`);
        errors++;
      }
    }
  }

  console.log(`\n✨ Done! Generated ${generated} pages, ${errors} errors.`);

  if (!args['dry-run']) {
    console.log(`\n📁 Output directories:`);
    for (const lang of languages) {
      console.log(`   /${lang}/${CONFIG.symbolsPath[lang]}/`);
    }
  }

  if (args.id || args.priority) {
    console.log('\nℹ️  Skipping category and curation pages because a symbol filter is active.');
    return;
  }

  generateCategoryPages(symbols, i18n, languages);
  generateCurationPages(symbols, i18n, languages);
}

// =====================================================
// CATEGORY PAGES GENERATION
// =====================================================

function generateCategoryHreflangUrls(categoryId, i18n) {
  const urls = {};
  for (const l of CONFIG.languages) {
    if (i18n[l]?.category_slugs?.[categoryId]) {
      urls[l] = `https://noctalia.app/${l}/${CONFIG.symbolsPath[l]}/${i18n[l].category_slugs[categoryId]}`;
    }
  }
  return urls;
}

function generateCategoryMetaTitle(categoryId, i18n, lang) {
  const template = i18n[lang].category_meta_title_template;
  const categoryName = i18n[lang].category_names?.[categoryId] || categoryId;
  return template.replace(/{category}/g, categoryName);
}

function generateCategoryMetaDescription(categoryId, i18n, lang) {
  const template = i18n[lang].category_meta_description_template;
  const categoryName = i18n[lang].category_names?.[categoryId] || categoryId;
  const description = template
    .replace(/{category}/g, categoryName)
    .replace(/{category_lower}/g, categoryName.toLowerCase());
  return truncateMetaDescription(description);
}

function getCurationMetaTitle(page, lang) {
  return CURATION_META_TITLE_OVERRIDES[page.id]?.[lang] || page[lang].metaTitle || page[lang].title;
}

function generateCategoryPage(categoryId, symbolsInCategory, allCategories, i18n, lang, curationPages) {
  const t = i18n[lang];
  const homePath = localizedHomePath(lang);
  const homeUrl = localizedHomeUrl(lang);
  const categoryName = i18n[lang].category_names?.[categoryId] || categoryId;
  const categorySchemaName = t.category_h1_template.replace(/{category}/g, categoryName);
  const categorySlug = t.category_slugs[categoryId];
  const hreflang = generateCategoryHreflangUrls(categoryId, i18n);
  const metaTitle = generateCategoryMetaTitle(categoryId, i18n, lang);
  const metaDescription = generateCategoryMetaDescription(categoryId, i18n, lang);
  const categoryIntro = t.category_intros?.[categoryId] || t.category_intro_template.replace(/{category_lower}/g, categoryName.toLowerCase());
  const symbolsCount = symbolsInCategory.length;
  const pageIllustration = getPageIllustration(
    `symbolCategory.${categoryId}`,
    lang,
    categorySchemaName
  );
  const preferredImageUrl = pageIllustration
    ? `https://noctalia.app${pageIllustration.image.src}`
    : DEFAULT_SOCIAL_IMAGE;
  const preferredImageWidth = pageIllustration?.image.width || 1200;
  const preferredImageHeight = pageIllustration?.image.height || 630;

  const howToTitles = {
    en: 'How to use this category',
    fr: 'Comment utiliser cette catégorie',
    es: 'Cómo usar esta categoría',
    de: 'So nutzt du diese Kategorie',
    it: 'Come usare questa categoria',
    'pt-br': 'Como usar esta categoria'
  };

  const howToParagraphs = {
    en: [
      `This category groups symbols that often share related themes. Start with how the dream felt, then look at the symbol details.`,
      `If you notice several ${categoryName.toLowerCase()} symbols in a short period, it can help to look for one common situation in your waking life.`
    ],
    fr: [
      `Cette catégorie regroupe des symboles qui partagent souvent des thèmes proches. Commencez par l'émotion du rêve, puis regardez les détails du symbole.`,
      `Si vous remarquez plusieurs symboles de type ${categoryName.toLowerCase()} sur une courte période, cherchez un point commun dans votre vie éveillée.`
    ],
    es: [
      `Esta categoría agrupa símbolos que suelen compartir temas relacionados. Empieza por cómo se sintió el sueño y luego mira los detalles del símbolo.`,
      `Si ves varios símbolos de ${categoryName.toLowerCase()} en poco tiempo, puede ayudar buscar una situación común en tu vida despierta.`
    ],
    de: [
      `Diese Kategorie bündelt Symbole, die oft ähnliche Themen teilen. Starte mit dem Gefühl im Traum und achte dann auf die Details des Symbols.`,
      `Wenn dir mehrere ${categoryName.toLowerCase()}-Symbole in kurzer Zeit auffallen, kann es helfen, nach einer gemeinsamen Situation im Wachleben zu suchen.`
    ],
    it: [
      `Questa categoria raccoglie simboli che spesso condividono temi collegati. Parti da come ti sei sentito nel sogno e poi guarda i dettagli del simbolo.`,
      `Se noti più simboli di tipo ${categoryName.toLowerCase()} in poco tempo, può aiutare cercare una situazione comune nella tua vita da sveglio.`
    ],
    'pt-br': [
      `Esta categoria reúne símbolos que costumam compartilhar temas parecidos. Comece por como o sonho fez você se sentir e depois olhe os detalhes do símbolo.`,
      `Se você notar vários símbolos de ${categoryName.toLowerCase()} em pouco tempo, pode ajudar procurar uma situação em comum na sua vida desperta.`
    ]
  };

  const howToBullets = {
    en: ['Write down the main emotion.', 'Note what changed during the dream.', 'Pick one symbol and connect it to a recent moment.'],
    fr: ["Notez l'émotion principale.", 'Repérez ce qui change dans le rêve.', 'Choisissez un symbole et reliez-le à un moment récent.'],
    es: ['Anota la emoción principal.', 'Fíjate en qué cambia durante el sueño.', 'Elige un símbolo y conéctalo con un momento reciente.'],
    de: ['Notiere die wichtigste Emotion.', 'Achte darauf, was sich im Traum verändert.', 'Wähle ein Symbol und verbinde es mit einem aktuellen Moment.'],
    it: ["Scrivi l'emozione principale.", 'Nota cosa cambia durante il sogno.', 'Scegli un simbolo e collegalo a un momento recente.'],
    'pt-br': ['Anote a emoção principal.', 'Repare no que muda durante o sonho.', 'Escolha um símbolo e ligue-o a um momento recente.']
  };

  const categoryHowToHtml = `
            <!-- How to use -->
            <section class="category-howto symbol-section">
                <h2 class="symbol-h2">${escapeHtml(howToTitles[lang] || howToTitles.en)}</h2>
                <div class="prose prose-invert prose-purple max-w-none leading-relaxed space-y-4">
                    <p>${escapeHtml(howToParagraphs[lang]?.[0] || howToParagraphs.en[0])}</p>
                    <p>${escapeHtml(howToParagraphs[lang]?.[1] || howToParagraphs.en[1])}</p>
                    <ul>${(howToBullets[lang] || howToBullets.en).map(b => `<li>${escapeHtml(b)}</li>`).join('')}</ul>
                </div>
            </section>`;

  const currentPaths = Object.fromEntries(
    CONFIG.languages.map(l => [l, `/${l}/${CONFIG.symbolsPath[l]}/${i18n[l].category_slugs[categoryId]}`])
  );
  const shellContext = createGeneratedShellContext(lang, currentPaths);

  const symbolsHtml = symbolsInCategory.map(s => `
                    <a href="/${lang}/${CONFIG.symbolsPath[lang]}/${s[lang].slug}" class="symbol-index-card">
                        <h2>${escapeHtml(s[lang].name)}</h2>
                        <p>${escapeHtml(s[lang].shortDescription)}</p>
                    </a>`).join('\n');

  const otherCategoriesHtml = allCategories
    .filter(c => c.id !== categoryId)
    .map(c => `
                    <a href="/${lang}/${CONFIG.symbolsPath[lang]}/${i18n[lang].category_slugs[c.id]}" class="category-chip symbol-chip">
                        ${t.category_names?.[c.id] || c.id}<span class="category-chip-count">${c.count}</span>
                    </a>`).join('\n');

  // Generate related guides HTML (from curation pages)
  let relatedGuidesHtml = '';
  if (curationPages && curationPages.length > 0) {
    const relatedCurationIds = CATEGORY_TO_CURATION[categoryId] || [];
    const relatedPages = relatedCurationIds
      .map(id => curationPages.find(p => p.id === id))
      .filter(Boolean);

    if (relatedPages.length > 0) {
      const guidesLinksHtml = relatedPages.map(p => `
                    <a href="/${lang}/guides/${p.slugs[lang]}" class="guide-link">
                        <span>${escapeHtml(p[lang].title)}</span>
                    </a>`).join('\n');

      relatedGuidesHtml = `
            <!-- Related Guides -->
            <section class="symbol-section">
                <h2 class="symbol-h2">${t.curation_related_guides}</h2>
                <div class="guide-link-list">${guidesLinksHtml}
                </div>
            </section>`;
    }
  }

  // Schema.org CollectionPage
  const collectionPageJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: metaTitle,
    description: metaDescription,
    url: `https://noctalia.app/${lang}/${CONFIG.symbolsPath[lang]}/${categorySlug}`,
    inLanguage: getLanguageTag(lang),
    isPartOf: {
      '@type': 'WebSite',
      name: 'Noctalia',
      url: 'https://noctalia.app'
    },
    about: {
      '@type': 'Thing',
      name: categorySchemaName
    },
    publisher: canonicalOrganization(),
    datePublished: CONFIG.datePublished,
    dateModified: CONFIG.dateModified,
    ...(pageIllustration ? {
      primaryImageOfPage: {
        '@type': 'ImageObject',
        url: preferredImageUrl,
        width: preferredImageWidth,
        height: preferredImageHeight
      }
    } : {})
  };

  // Schema.org ItemList
  const itemListJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: categorySchemaName,
    description: categoryIntro,
    numberOfItems: symbolsCount,
    itemListElement: symbolsInCategory.map((s, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: s[lang].name,
      url: `https://noctalia.app/${lang}/${CONFIG.symbolsPath[lang]}/${s[lang].slug}`
    }))
  };

  // Schema.org BreadcrumbList
  const breadcrumbListJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: t.home, item: homeUrl },
      { '@type': 'ListItem', position: 2, name: SHARED_LOCALES[lang].explore.dictionaryName, item: `https://noctalia.app/${lang}/guides/${t.dictionary_slug}` },
      { '@type': 'ListItem', position: 3, name: categoryName, item: `https://noctalia.app/${lang}/${CONFIG.symbolsPath[lang]}/${categorySlug}` }
    ]
  };

  // Generate the full HTML
  return `<!DOCTYPE html>
<html lang="${getLanguageTag(lang)}" class="scroll-smooth">

<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="theme-color" content="#0a0514">
    <title>${escapeHtml(metaTitle)} | Noctalia</title>
    <meta name="description" content="${escapeHtml(metaDescription)}">
    <link rel="canonical" href="https://noctalia.app/${lang}/${CONFIG.symbolsPath[lang]}/${categorySlug}">
${CONFIG.languages.filter(l => hreflang[l]).map(l => `    <link rel="alternate" hreflang="${getLanguageTag(l)}" href="${hreflang[l]}">`).join('\n')}
    <link rel="alternate" hreflang="x-default" href="${hreflang.en}">
    <link rel="icon" href="/favicon.svg" type="image/svg+xml">
    <link rel="icon" href="/favicon.ico" type="image/x-icon" sizes="64x64 48x48 32x32 16x16">
    <link rel="icon" href="/favicon.png" type="image/png" sizes="192x192">
    <link rel="apple-touch-icon" href="/logo192.png" sizes="192x192">
${renderAhrefsAnalyticsScript()}

    <!-- Open Graph -->
    <meta property="og:type" content="website">
    <meta property="og:title" content="${escapeHtml(metaTitle)}">
    <meta property="og:description" content="${escapeHtml(metaDescription)}">
    <meta property="og:url" content="https://noctalia.app/${lang}/${CONFIG.symbolsPath[lang]}/${categorySlug}">
    <meta property="og:image" content="${preferredImageUrl}">
    <meta property="og:image:width" content="${preferredImageWidth}">
    <meta property="og:image:height" content="${preferredImageHeight}">
    <meta property="og:image:alt" content="${escapeHtml(pageIllustration?.ref.alt || metaTitle)}">
    <meta property="og:locale" content="${t.locale}">
${CONFIG.languages.filter(l => l !== lang).map(l => `    <meta property="og:locale:alternate" content="${siteConfig.localeCodes[l]}">`).join('\n')}
    <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">

    <!-- Twitter -->
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${escapeHtml(metaTitle)}">
    <meta name="twitter:description" content="${escapeHtml(metaDescription)}">
    <meta name="twitter:image" content="${preferredImageUrl}">
    <meta name="twitter:site" content="@NoctaliaDreams">
    <meta name="twitter:image:alt" content="${escapeHtml(pageIllustration?.ref.alt || metaTitle)}">

    <!-- Styles -->
    <link rel="stylesheet" href="/css/styles.min.css?v=${CONFIG.cssVersion}">

    <style>
        ::-webkit-scrollbar { width: 8px; }
        ::-webkit-scrollbar-track { background: #0a0514; }
        ::-webkit-scrollbar-thumb { background: #39294f; border-radius: 4px; }
        html, body { overflow-x: hidden; }

        .category-page {
            --cream: #fff7ed;
            --cream-88: rgba(255, 247, 237, 0.88);
            --cream-64: rgba(255, 247, 237, 0.64);
            --cream-45: rgba(255, 247, 237, 0.45);
            --cream-35: rgba(255, 247, 237, 0.35);
            --line: rgba(255, 247, 237, 0.10);
            --salmon: #ead4b4;
            --salmon-dim: rgba(234, 212, 180, 0.72);
        }
        .category-page a:focus-visible {
            outline: 2px solid var(--salmon);
            outline-offset: 3px;
            border-radius: 2px;
        }
        /* Static night backdrop + film grain (no animated aurora, no orbs) */
        .aurora-bg {
            position: fixed; inset: 0; z-index: -1;
            background:
                radial-gradient(58rem 38rem at 88% -12%, rgba(234, 212, 180, 0.07), transparent 62%),
                radial-gradient(46rem 34rem at -8% -6%, rgba(150, 122, 204, 0.09), transparent 58%),
                #0a0512;
        }
        .category-page::after {
            content: '';
            position: fixed; inset: 0; z-index: 90;
            pointer-events: none; opacity: 0.05;
            background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)' opacity='0.6'/%3E%3C/svg%3E");
        }
        .glass-button {
            background: rgba(255, 247, 237, 0.04);
            border: 1px solid rgba(255, 247, 237, 0.16);
            transition: border-color 0.25s ease, background 0.25s ease, transform 0.2s ease;
        }
        .glass-button:hover { background: rgba(255, 247, 237, 0.08); border-color: rgba(234, 212, 180, 0.45); }
        .glass-button:active { transform: scale(0.98); }

        .symbol-breadcrumb {
            font-size: 0.8rem;
            letter-spacing: 0.03em;
            color: var(--cream-45);
            margin-bottom: 2rem;
        }
        .symbol-breadcrumb a { color: var(--cream-64); transition: color 0.25s ease; }
        .symbol-breadcrumb a:hover { color: var(--salmon); }
        .symbol-breadcrumb .text-purple-400 { color: var(--cream-35); }
        .symbol-breadcrumb .text-dream-cream { color: var(--cream-88); }

        .symbol-chip {
            display: inline-flex;
            align-items: center;
            padding: 0.6rem 0.9rem;
            border: 1px solid rgba(255, 247, 237, 0.24);
            border-radius: 3px;
            font-size: 0.68rem;
            font-weight: 500;
            letter-spacing: 0.18em;
            text-transform: uppercase;
            color: var(--cream-88);
            transition: border-color 0.25s ease, color 0.25s ease;
        }
        .symbol-chip--accent { color: var(--salmon); border-color: rgba(234, 212, 180, 0.45); }
        a.symbol-chip:hover { border-color: var(--salmon); color: var(--salmon); }

        /* Hero: left-aligned editorial copy over the contracted illustration */
        .category-page .pseo-hero-copy { text-align: left; max-width: 52rem; margin: 0; }
        .category-h1 {
            font-family: 'Fraunces', ui-serif, Georgia, serif;
            font-weight: 560;
            font-size: clamp(2.25rem, 5vw, 3.75rem);
            line-height: 1.02;
            letter-spacing: -0.015em;
            color: var(--cream);
            margin-bottom: 1.25rem;
            text-wrap: balance;
        }
        .category-intro {
            font-family: 'Fraunces', ui-serif, Georgia, serif;
            font-weight: 340;
            font-size: clamp(1.1rem, 1.8vw, 1.3rem);
            line-height: 1.55;
            color: var(--cream-88);
            max-width: 40rem;
            text-wrap: pretty;
        }

        .symbol-section {
            border-top: 1px solid var(--line);
            padding-top: clamp(2.25rem, 4vw, 3rem);
            margin-bottom: clamp(3rem, 6vw, 4.5rem);
        }
        .symbol-h2 {
            font-family: 'Fraunces', ui-serif, Georgia, serif;
            font-weight: 550;
            font-size: clamp(1.45rem, 2.4vw, 1.9rem);
            line-height: 1.15;
            letter-spacing: -0.01em;
            color: var(--cream);
            margin-bottom: clamp(1.25rem, 2.5vw, 1.75rem);
        }
        .symbol-h2::before {
            content: '';
            display: block;
            width: 2rem;
            height: 2px;
            background: var(--salmon);
            margin-bottom: 1rem;
        }
        .category-howto .prose {
            color: var(--cream-64);
            font-size: 1.02rem;
            line-height: 1.8;
            max-width: 42rem;
        }
        .category-howto ul { list-style: none; padding-left: 0; }
        .category-howto li { position: relative; padding-left: 1.5rem; }
        .category-howto li::before {
            content: '';
            position: absolute;
            left: 0;
            top: 0.78em;
            width: 0.9rem;
            height: 1px;
            background: var(--salmon);
        }

        /* Symbol index: hairline rows, no glass cards */
        .symbol-index-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            column-gap: 2.5rem;
        }
        .symbol-index-card {
            position: relative;
            display: block;
            padding: 1.35rem 2rem 1.35rem 0;
            border-top: 1px solid var(--line);
        }
        .symbol-index-card h2 {
            font-family: 'Fraunces', ui-serif, Georgia, serif;
            font-weight: 550;
            font-size: 1.15rem;
            color: var(--cream);
            margin-bottom: 0.35rem;
            transition: color 0.25s ease;
        }
        .symbol-index-card p {
            color: var(--cream-64);
            font-size: 0.92rem;
            line-height: 1.6;
        }
        .symbol-index-card::after {
            content: '\\2192';
            position: absolute;
            right: 0;
            top: 1.5rem;
            font-size: 0.95rem;
            color: var(--cream-35);
            transition: transform 0.25s ease, color 0.25s ease;
        }
        .symbol-index-card:hover h2 { color: var(--salmon); }
        .symbol-index-card:hover::after { transform: translateX(4px); color: var(--salmon); }

        /* Other categories */
        .category-chip .category-chip-count {
            color: var(--cream-35);
            margin-left: 0.35rem;
            letter-spacing: 0.08em;
        }

        /* Related guides */
        .guide-link {
            display: flex;
            align-items: baseline;
            justify-content: space-between;
            gap: 1rem;
            padding: 1rem 0;
            border-top: 1px solid var(--line);
        }
        .guide-link span {
            font-family: 'Fraunces', ui-serif, Georgia, serif;
            font-size: 1.05rem;
            color: var(--cream-88);
            transition: color 0.25s ease;
        }
        .guide-link::after {
            content: '\\2192';
            font-size: 0.9rem;
            color: var(--cream-35);
            transition: transform 0.25s ease, color 0.25s ease;
        }
        .guide-link:hover { border-top-color: rgba(234, 212, 180, 0.55); }
        .guide-link:hover span { color: var(--cream); }
        .guide-link:hover::after { transform: translateX(4px); color: var(--salmon); }
        .guide-link-list { border-bottom: 1px solid var(--line); }

        /* Final CTA */
        .symbol-final-cta {
            position: relative;
            overflow: hidden;
            border: 1px solid var(--line);
            border-radius: 1rem;
            background:
                radial-gradient(36rem 16rem at 50% -20%, rgba(234, 212, 180, 0.12), transparent 70%),
                rgba(255, 247, 237, 0.02);
            padding: clamp(2.5rem, 6vw, 4rem) clamp(1.5rem, 4vw, 3rem);
            text-align: center;
        }
        .symbol-final-cta h3 {
            font-family: 'Fraunces', ui-serif, Georgia, serif;
            font-weight: 560;
            font-size: clamp(1.6rem, 3vw, 2.25rem);
            letter-spacing: -0.015em;
            color: var(--cream);
            margin-bottom: 0.85rem;
            text-wrap: balance;
        }
        .symbol-final-cta p { color: var(--cream-64); }
        .symbol-final-cta a { transition: transform 0.2s ease, background 0.25s ease, border-color 0.25s ease; }
        .symbol-final-cta a:active { transform: scale(0.98); }

        .symbol-back-link {
            display: inline-flex;
            align-items: center;
            gap: 0.5rem;
            padding: 0.6rem 0;
            color: var(--cream-45);
            font-size: 0.9rem;
            transition: color 0.25s ease;
        }
        .symbol-back-link::before { content: '\\2190'; transition: transform 0.25s ease; }
        .symbol-back-link:hover { color: var(--salmon); }
        .symbol-back-link:hover::before { transform: translateX(-4px); }

        @media (max-width: 767px) {
            .category-page main { padding-top: 5.5rem !important; }
            .symbol-breadcrumb { display: none; }
            .category-h1 { font-size: clamp(1.9rem, 8vw, 2.6rem); }
            .category-intro { font-size: 1.05rem; }
            .symbol-index-grid { grid-template-columns: 1fr; }
        }
    </style>

    <!-- Schema.org CollectionPage -->
${renderJsonLd(collectionPageJsonLd)}

    <!-- Schema.org ItemList -->
${renderJsonLd(itemListJsonLd)}

    <!-- Schema.org BreadcrumbList -->
${renderJsonLd(breadcrumbListJsonLd)}
</head>

<body class="category-page bg-dream-dark text-white antialiased selection:bg-dream-salmon selection:text-dream-dark overflow-x-hidden" style="background-color: #0a0514;">
    <div class="aurora-bg"></div>

    <!-- Navbar -->
${renderNavigation(shellContext)}

    <main class="pt-32 pb-20 px-4">
        <div class="max-w-5xl mx-auto">

            <!-- Breadcrumb -->
            <nav class="symbol-breadcrumb" aria-label="Breadcrumb">
                <ol class="flex items-center gap-2 flex-wrap">
                    <li>
                        <a href="${homePath}">${t.home}</a>
                    </li>
                    <li class="text-purple-400">/</li>
                    <li>
                        <a href="/${lang}/guides/${t.dictionary_slug}">${SHARED_LOCALES[lang].explore.dictionaryName}</a>
                    </li>
                    <li class="text-purple-400">/</li>
                    <li>
                        <span class="text-dream-cream">${escapeHtml(categoryName)}</span>
                    </li>
                </ol>
            </nav>

            <!-- Header -->
            <header class="pseo-illustrated-hero mb-12" data-image-seo-hero="true">
${renderPseoHeroIllustration(pageIllustration)}
                <div class="pseo-hero-copy">
                <div class="flex flex-wrap gap-3 mb-6">
                    <span class="symbol-chip symbol-chip--accent">
                        ${symbolsCount} ${t.symbols_in_category}
                    </span>
                </div>

                <h1 class="category-h1">
                    ${t.category_h1_template.replace(/{category}/g, categoryName)}
                </h1>

                <p class="category-intro">
                    ${escapeHtml(sanitizeEmDashes(categoryIntro))}
                </p>
                </div>
            </header>

${categoryHowToHtml}
            <!-- Symbol Grid -->
            <section class="mb-16">
                <div class="symbol-index-grid">${symbolsHtml}
                </div>
            </section>

            <!-- Other Categories -->
            <section class="symbol-section">
                <h2 class="symbol-h2">${t.other_categories}</h2>
                <div class="flex flex-wrap gap-3">${otherCategoriesHtml}
                </div>
            </section>
${relatedGuidesHtml}
            <!-- CTA Section -->
            <aside class="symbol-final-cta">
                <h3>${t.cta_title}</h3>
                <p class="mb-6 max-w-lg mx-auto">
                    ${t.cta_description}
                </p>
                ${renderSymbolConversionActions(lang, `category-${categoryId}`)}
            </aside>

            <!-- Back to Dictionary -->
            <div class="mt-10 text-center">
                <a href="/${lang}/guides/${t.dictionary_slug}" class="symbol-back-link">${t.back_to_dictionary}</a>
            </div>

        </div>
    </main>

${renderSharedFooter(shellContext)}

    <script src="/js/site-shell.js?v=${CONFIG.cssVersion}" defer></script>
    <script src="/js/language-dropdown.js?v=${CONFIG.cssVersion}" defer></script>
    <script src="/js/mobile-menu.js?v=${CONFIG.cssVersion}" defer></script>
</body>
</html>`;
}

// Generate all category pages
function generateCategoryPages(symbols, i18n, languages) {
  console.log('\n📁 Generating category pages...\n');

  // Load curation pages for cross-linking (graceful if missing)
  let curationPages = [];
  try {
    const curationData = loadCurationData();
    curationPages = curationData.pages || [];
  } catch (e) {
    console.log('ℹ️  No curation-pages.json found, skipping related guides in category pages.');
  }

  // Group symbols by category
  const categoriesMap = {};
  for (const symbol of symbols.symbols) {
    const cat = symbol.category;
    if (!categoriesMap[cat]) {
      categoriesMap[cat] = [];
    }
    categoriesMap[cat].push(symbol);
  }

  // Build allCategories array for cross-linking
  const allCategories = Object.keys(categoriesMap).map(id => ({
    id,
    count: categoriesMap[id].length
  }));

  let generated = 0;
  let errors = 0;

  for (const lang of languages) {
    const langDir = path.join(CONFIG.outputDir, lang, CONFIG.symbolsPath[lang]);

    if (!args['dry-run']) {
      fs.mkdirSync(langDir, { recursive: true });
    }

    for (const categoryId of Object.keys(categoriesMap)) {
      const symbolsInCategory = categoriesMap[categoryId];
      const categorySlug = i18n[lang].category_slugs?.[categoryId];

      if (!categorySlug) {
        console.log(`⚠️  Skipping category ${categoryId} for ${lang} (no slug)`);
        errors++;
        continue;
      }

      const filename = `${categorySlug}.html`;
      const filepath = path.join(langDir, filename);

      try {
        const html = generateCategoryPage(categoryId, symbolsInCategory, allCategories, i18n, lang, curationPages);

        if (args['dry-run']) {
          console.log(`  [DRY RUN] Would create: ${filepath}`);
        } else {
          writeGeneratedHtml(filepath, html, { preserveExistingModifiedDate: true });
          console.log(`  ✅ ${lang}/${CONFIG.symbolsPath[lang]}/${filename} (${symbolsInCategory.length} symbols)`);
        }
        generated++;
      } catch (err) {
        console.error(`  ❌ Error generating category ${categoryId} (${lang}): ${err.message}`);
        errors++;
      }
    }
  }

  console.log(`\n✨ Category pages done! Generated ${generated} pages, ${errors} errors.`);
  return { generated, errors };
}

// =====================================================
// CURATION PAGES GENERATION
// =====================================================

function loadCurationData() {
  const curationPath = path.join(CONFIG.dataDir, 'curation-pages.json');
  if (!fs.existsSync(curationPath)) {
    console.error('Missing data/curation-pages.json');
    process.exit(1);
  }
  const data = JSON.parse(fs.readFileSync(curationPath, 'utf8'));
  (data?.pages || []).forEach(aliasCurationPage);
  return data;
}

function validateCurationDataOrExit(curationData, allSymbols) {
  const pages = Array.isArray(curationData?.pages) ? curationData.pages : [];
  const symbolIds = new Set((allSymbols || []).map(s => s.id));

  const problems = [];
  for (const page of pages) {
    const pageId = page?.id || '(unknown-page-id)';
    const ids = Array.isArray(page?.symbols) ? page.symbols : [];
    const missing = ids.filter(id => !symbolIds.has(id));
    if (missing.length > 0) {
      problems.push({ pageId, missing });
    }
  }

  if (problems.length === 0) return;

  // Fail fast: otherwise we silently drop missing symbols and render inconsistent counts.
  console.error('\n❌ Invalid data/curation-pages.json: unknown symbol ids referenced:\n');
  for (const p of problems) {
    console.error(`- ${p.pageId}: ${p.missing.join(', ')}`);
  }
  console.error('\nFix by adding the missing symbols to data/dream-symbols.json (and ideally data/dream-symbols-extended.json), or removing them from curation-pages.json.\n');
  process.exit(1);
}

// Generate hreflang URLs for a curation page
function generateCurationHreflangUrls(page) {
  const urls = {};
  for (const l of CONFIG.languages) {
    if (page.slugs[l]) {
      urls[l] = `https://noctalia.app/${l}/guides/${page.slugs[l]}`;
    }
  }
  return urls;
}

// Generate a single curation page HTML
function generateCurationPage(page, allSymbols, i18n, lang) {
  const t = i18n[lang];
  const homePath = localizedHomePath(lang);
  const homeUrl = localizedHomeUrl(lang);
  const pageData = { ...page[lang], metaDescription: truncateMetaDescription(page[lang].metaDescription) };
  const metaTitle = getCurationMetaTitle(page, lang);
  const slug = page.slugs[lang];
  const hreflang = generateCurationHreflangUrls(page);
  const symbolsCount = page.symbols.length;
  const pageIllustration = getPageIllustration(`guide.${page.id}`, lang, pageData.title);
  const preferredImageUrl = pageIllustration
    ? `https://noctalia.app${pageIllustration.image.src}`
    : DEFAULT_SOCIAL_IMAGE;
  const preferredImageWidth = pageIllustration?.image.width || 1200;
  const preferredImageHeight = pageIllustration?.image.height || 630;

  // Resolve symbols
  const resolvedSymbols = page.symbols
    .map(id => allSymbols.find(s => s.id === id))
    .filter(Boolean);

  // Safety net: keep counts and rendered content consistent.
  if (resolvedSymbols.length !== symbolsCount) {
    const resolvedIds = new Set(resolvedSymbols.map(s => s.id));
    const missing = page.symbols.filter(id => !resolvedIds.has(id));
    throw new Error(`Curation "${page.id}" references unknown symbols: ${missing.join(', ')}`);
  }

  const currentPaths = Object.fromEntries(
    CONFIG.languages.map(l => [l, `/${l}/guides/${page.slugs[l]}`])
  );
  const shellContext = createGeneratedShellContext(lang, currentPaths, 'guides');

  const symbolCardsHtml = resolvedSymbols.map(s => {
    const symbolData = s[lang];
    if (!symbolData) return '';
    const symbolHref = `/${lang}/${CONFIG.symbolsPath[lang]}/${symbolData.slug}`;
    // Prefer the mapped thematic guide (skipping self-links on the guide's
    // own page), otherwise the related article — naming the destination.
    const cardGuidePage = s.relatedGuide !== page.id ? getRelatedGuidePage(s) : null;
    const cardGuideSlug = cardGuidePage?.slugs?.[lang];
    const cardGuideTitle = cardGuidePage?.[lang]?.title;
    const relatedArticle = s.relatedArticles?.[lang];
    let relatedArticleHtml = '';
    if (cardGuideSlug && cardGuideTitle) {
      relatedArticleHtml = `
                        <a href="/${lang}/guides/${cardGuideSlug}" class="curation-related">${t.related_guide_label} : ${escapeHtml(cardGuideTitle)}</a>`;
    } else if (relatedArticle) {
      const cardArticleTitle = getBlogTitleBySlug(lang, relatedArticle);
      relatedArticleHtml = `
                        <a href="/${lang}/blog/${relatedArticle}" class="curation-related">${cardArticleTitle ? `${t.related_article_label} : ${escapeHtml(cardArticleTitle)}` : t.read_article}</a>`;
    }
    return `
                    <article class="curation-card">
                        <a href="${symbolHref}" class="curation-main">
                        <h2>${escapeHtml(symbolData.name)}</h2>
                        <p>${escapeHtml(symbolData.shortDescription)}</p>
                        </a>
                        ${relatedArticleHtml}
                    </article>`;
  }).join('\n');

  // Schema.org ItemList
  const itemListJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: pageData.title,
    description: pageData.metaDescription,
    numberOfItems: symbolsCount,
    itemListElement: resolvedSymbols.map((s, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: s[lang]?.name || s.id,
      url: `https://noctalia.app/${lang}/${CONFIG.symbolsPath[lang]}/${s[lang]?.slug || s.id}`
    }))
  };

  // Schema.org BreadcrumbList
  const breadcrumbListJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: t.home, item: homeUrl },
      { '@type': 'ListItem', position: 2, name: shellContext.locale.explore.dictionaryName, item: `https://noctalia.app/${lang}/guides/${t.dictionary_slug}` },
      { '@type': 'ListItem', position: 3, name: pageData.title, item: `https://noctalia.app/${lang}/guides/${slug}` }
    ]
  };

  // Schema.org Article
  const articleJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: pageData.title,
    description: pageData.metaDescription,
    image: {
      '@type': 'ImageObject',
      url: preferredImageUrl,
      width: preferredImageWidth,
      height: preferredImageHeight
    },
    author: canonicalOrganization(),
    publisher: canonicalOrganization(),
    datePublished: CONFIG.datePublished,
    dateModified: CONFIG.dateModified,
    mainEntityOfPage: { '@type': 'WebPage', '@id': `https://noctalia.app/${lang}/guides/${slug}` },
    inLanguage: getLanguageTag(lang)
  };

  return `<!DOCTYPE html>
<html lang="${getLanguageTag(lang)}" class="scroll-smooth">

<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="theme-color" content="#0a0514">
    <title>${escapeHtml(metaTitle)} | Noctalia</title>
    <meta name="description" content="${escapeHtml(pageData.metaDescription)}">
    <link rel="canonical" href="https://noctalia.app/${lang}/guides/${slug}">
${CONFIG.languages.filter(l => hreflang[l]).map(l => `    <link rel="alternate" hreflang="${getLanguageTag(l)}" href="${hreflang[l]}">`).join('\n')}
    <link rel="alternate" hreflang="x-default" href="${hreflang.en}">
    <link rel="icon" href="/favicon.svg" type="image/svg+xml">
    <link rel="icon" href="/favicon.ico" type="image/x-icon" sizes="64x64 48x48 32x32 16x16">
    <link rel="icon" href="/favicon.png" type="image/png" sizes="192x192">
    <link rel="apple-touch-icon" href="/logo192.png" sizes="192x192">
${renderAhrefsAnalyticsScript()}

    <!-- Open Graph -->
    <meta property="og:type" content="article">
    <meta property="og:title" content="${escapeHtml(metaTitle)}">
    <meta property="og:description" content="${escapeHtml(pageData.metaDescription)}">
    <meta property="og:url" content="https://noctalia.app/${lang}/guides/${slug}">
    <meta property="og:image" content="${preferredImageUrl}">
    <meta property="og:image:width" content="${preferredImageWidth}">
    <meta property="og:image:height" content="${preferredImageHeight}">
    <meta property="og:image:alt" content="${escapeHtml(pageIllustration?.ref.alt || metaTitle)}">
    <meta property="og:locale" content="${t.locale}">
${CONFIG.languages.filter(l => l !== lang).map(l => `    <meta property="og:locale:alternate" content="${siteConfig.localeCodes[l]}">`).join('\n')}
    <meta property="article:published_time" content="${CONFIG.datePublished}">
    <meta property="article:modified_time" content="${CONFIG.dateModified}">
    <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">

    <!-- Twitter -->
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${escapeHtml(metaTitle)}">
    <meta name="twitter:description" content="${escapeHtml(pageData.metaDescription)}">
    <meta name="twitter:image" content="${preferredImageUrl}">
    <meta name="twitter:site" content="@NoctaliaDreams">
    <meta name="twitter:image:alt" content="${escapeHtml(pageIllustration?.ref.alt || metaTitle)}">

    <!-- Styles -->
    <link rel="stylesheet" href="/css/styles.min.css?v=${CONFIG.cssVersion}">

    <style>
        ::-webkit-scrollbar { width: 8px; }
        ::-webkit-scrollbar-track { background: #0a0514; }
        ::-webkit-scrollbar-thumb { background: #39294f; border-radius: 4px; }
        html, body { overflow-x: hidden; }

        .curation-page {
            --cream: #fff7ed;
            --cream-88: rgba(255, 247, 237, 0.88);
            --cream-64: rgba(255, 247, 237, 0.64);
            --cream-45: rgba(255, 247, 237, 0.45);
            --cream-35: rgba(255, 247, 237, 0.35);
            --line: rgba(255, 247, 237, 0.10);
            --salmon: #ead4b4;
            --salmon-dim: rgba(234, 212, 180, 0.72);
        }
        .curation-page a:focus-visible {
            outline: 2px solid var(--salmon);
            outline-offset: 3px;
            border-radius: 2px;
        }
        /* Static night backdrop + film grain (no animated aurora, no orbs) */
        .aurora-bg {
            position: fixed; inset: 0; z-index: -1;
            background:
                radial-gradient(58rem 38rem at 88% -12%, rgba(234, 212, 180, 0.07), transparent 62%),
                radial-gradient(46rem 34rem at -8% -6%, rgba(150, 122, 204, 0.09), transparent 58%),
                #0a0512;
        }
        .curation-page::after {
            content: '';
            position: fixed; inset: 0; z-index: 90;
            pointer-events: none; opacity: 0.05;
            background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)' opacity='0.6'/%3E%3C/svg%3E");
        }
        .glass-button {
            background: rgba(255, 247, 237, 0.04);
            border: 1px solid rgba(255, 247, 237, 0.16);
            transition: border-color 0.25s ease, background 0.25s ease, transform 0.2s ease;
        }
        .glass-button:hover { background: rgba(255, 247, 237, 0.08); border-color: rgba(234, 212, 180, 0.45); }
        .glass-button:active { transform: scale(0.98); }

        .symbol-breadcrumb {
            font-size: 0.8rem;
            letter-spacing: 0.03em;
            color: var(--cream-45);
            margin-bottom: 2rem;
        }
        .symbol-breadcrumb a { color: var(--cream-64); transition: color 0.25s ease; }
        .symbol-breadcrumb a:hover { color: var(--salmon); }
        .symbol-breadcrumb .text-purple-400 { color: var(--cream-35); }
        .symbol-breadcrumb .text-dream-cream { color: var(--cream-88); }

        .symbol-chip {
            display: inline-flex;
            align-items: center;
            padding: 0.6rem 0.9rem;
            border: 1px solid rgba(255, 247, 237, 0.24);
            border-radius: 3px;
            font-size: 0.68rem;
            font-weight: 500;
            letter-spacing: 0.18em;
            text-transform: uppercase;
            color: var(--cream-88);
            transition: border-color 0.25s ease, color 0.25s ease;
        }
        .symbol-chip--accent { color: var(--salmon); border-color: rgba(234, 212, 180, 0.45); }
        a.symbol-chip:hover { border-color: var(--salmon); color: var(--salmon); }

        /* Hero: left-aligned editorial copy over the contracted illustration */
        .curation-page .pseo-hero-copy { text-align: left; max-width: 52rem; margin: 0; }
        .curation-h1 {
            font-family: 'Fraunces', ui-serif, Georgia, serif;
            font-weight: 560;
            font-size: clamp(2.25rem, 5vw, 3.75rem);
            line-height: 1.02;
            letter-spacing: -0.015em;
            color: var(--cream);
            margin-bottom: 1.25rem;
            text-wrap: balance;
        }
        .curation-intro {
            font-family: 'Fraunces', ui-serif, Georgia, serif;
            font-weight: 340;
            font-size: clamp(1.1rem, 1.8vw, 1.3rem);
            line-height: 1.55;
            color: var(--cream-88);
            max-width: 42rem;
            text-wrap: pretty;
        }

        .symbol-section {
            border-top: 1px solid var(--line);
            padding-top: clamp(2.25rem, 4vw, 3rem);
            margin-bottom: clamp(3rem, 6vw, 4.5rem);
        }
        .symbol-h2 {
            font-family: 'Fraunces', ui-serif, Georgia, serif;
            font-weight: 550;
            font-size: clamp(1.45rem, 2.4vw, 1.9rem);
            line-height: 1.15;
            letter-spacing: -0.01em;
            color: var(--cream);
            margin-bottom: clamp(1.25rem, 2.5vw, 1.75rem);
        }
        .symbol-h2::before {
            content: '';
            display: block;
            width: 2rem;
            height: 2px;
            background: var(--salmon);
            margin-bottom: 1rem;
        }

        /* Ranked symbol list: numbered editorial rows */
        .curation-list { counter-reset: rank; }
        .curation-card {
            position: relative;
            padding: 1.35rem 0 1.35rem 3.5rem;
            border-top: 1px solid var(--line);
        }
        .curation-card:last-child { border-bottom: 1px solid var(--line); }
        .curation-card::before {
            counter-increment: rank;
            content: counter(rank, decimal-leading-zero);
            position: absolute;
            left: 0;
            top: 1.55rem;
            font-size: 0.88rem;
            font-weight: 500;
            letter-spacing: 0.14em;
            color: var(--salmon);
        }
        .curation-card h2 {
            font-family: 'Fraunces', ui-serif, Georgia, serif;
            font-weight: 550;
            font-size: 1.15rem;
            color: var(--cream);
            margin-bottom: 0.35rem;
            transition: color 0.25s ease;
        }
        .curation-card .curation-main:hover h2 { color: var(--salmon); }
        .curation-card p {
            color: var(--cream-64);
            font-size: 0.92rem;
            line-height: 1.6;
            max-width: 44rem;
        }
        .curation-main { display: block; }
        .curation-related {
            display: inline-flex;
            align-items: baseline;
            gap: 0.45rem;
            margin-top: 0.4rem;
            padding: 0.5rem 0;
            font-size: 0.82rem;
            color: var(--cream-64);
            transition: color 0.25s ease;
        }
        .curation-related::after {
            content: '\\2192';
            color: var(--cream-35);
            transition: transform 0.25s ease, color 0.25s ease;
        }
        .curation-related:hover { color: var(--salmon); }
        .curation-related:hover::after { transform: translateX(4px); color: var(--salmon); }

        /* Outro */
        .curation-outro.symbol-section { border-top: 0; padding-top: 0; }
        .curation-outro .prose {
            color: var(--cream-64);
            font-size: 1.02rem;
            line-height: 1.8;
            max-width: 42rem;
        }

        /* Final CTA */
        .symbol-final-cta {
            position: relative;
            overflow: hidden;
            border: 1px solid var(--line);
            border-radius: 1rem;
            background:
                radial-gradient(36rem 16rem at 50% -20%, rgba(234, 212, 180, 0.12), transparent 70%),
                rgba(255, 247, 237, 0.02);
            padding: clamp(2.5rem, 6vw, 4rem) clamp(1.5rem, 4vw, 3rem);
            text-align: center;
        }
        .symbol-final-cta h3 {
            font-family: 'Fraunces', ui-serif, Georgia, serif;
            font-weight: 560;
            font-size: clamp(1.6rem, 3vw, 2.25rem);
            letter-spacing: -0.015em;
            color: var(--cream);
            margin-bottom: 0.85rem;
            text-wrap: balance;
        }
        .symbol-final-cta p { color: var(--cream-64); }
        .symbol-final-cta a { transition: transform 0.2s ease, background 0.25s ease, border-color 0.25s ease; }
        .symbol-final-cta a:active { transform: scale(0.98); }

        .symbol-back-link {
            display: inline-flex;
            align-items: center;
            gap: 0.5rem;
            padding: 0.6rem 0;
            color: var(--cream-45);
            font-size: 0.9rem;
            transition: color 0.25s ease;
        }
        .symbol-back-link::before { content: '\\2190'; transition: transform 0.25s ease; }
        .symbol-back-link:hover { color: var(--salmon); }
        .symbol-back-link:hover::before { transform: translateX(-4px); }

        @media (max-width: 767px) {
            .curation-page main { padding-top: 5.5rem !important; }
            .symbol-breadcrumb { display: none; }
            .curation-h1 { font-size: clamp(1.9rem, 8vw, 2.6rem); }
            .curation-intro { font-size: 1.05rem; }
            .curation-card { padding-left: 2.5rem; }
        }
    </style>

    <!-- Schema.org ItemList -->
${renderJsonLd(itemListJsonLd)}

    <!-- Schema.org Article -->
${renderJsonLd(articleJsonLd)}

    <!-- Schema.org BreadcrumbList -->
${renderJsonLd(breadcrumbListJsonLd)}
</head>

<body class="curation-page bg-dream-dark text-white antialiased selection:bg-dream-salmon selection:text-dream-dark overflow-x-hidden" style="background-color: #0a0514;">
    <div class="aurora-bg"></div>

    <!-- Navbar -->
${renderNavigation(shellContext)}

    <main class="pt-32 pb-20 px-4">
        <div class="max-w-5xl mx-auto">

            <!-- Breadcrumb -->
            <nav class="symbol-breadcrumb" aria-label="Breadcrumb">
                <ol class="flex items-center gap-2 flex-wrap">
                    <li>
                        <a href="${homePath}">${t.home}</a>
                    </li>
                    <li class="text-purple-400">/</li>
                    <li>
                        <a href="/${lang}/guides/${t.dictionary_slug}">${shellContext.locale.explore.dictionaryName}</a>
                    </li>
                    <li class="text-purple-400">/</li>
                    <li>
                        <span class="text-dream-cream">${escapeHtml(pageData.title)}</span>
                    </li>
                </ol>
            </nav>

            <!-- Header -->
            <header class="pseo-illustrated-hero mb-12" data-image-seo-hero="true">
${renderPseoHeroIllustration(pageIllustration)}
                <div class="pseo-hero-copy">
                <div class="flex flex-wrap gap-3 mb-6">
                    <span class="symbol-chip symbol-chip--accent">
                        ${t.curation_label}
                    </span>
                    <span class="symbol-chip">
                        ${t.curation_symbols_count.replace('{count}', symbolsCount)}
                    </span>
                </div>

                <h1 class="curation-h1">
                    ${escapeHtml(pageData.title)}
                </h1>

                <p class="curation-intro">
                    ${escapeHtml(sanitizeEmDashes(pageData.heroIntro || pageData.intro))}
                </p>
                </div>
            </header>

            <!-- Symbol Grid -->
            <section class="mb-16">
                <div class="curation-list">${symbolCardsHtml}
                </div>
            </section>

            <!-- Outro -->
            <section class="curation-outro symbol-section">
                <div class="prose prose-invert prose-purple max-w-none leading-relaxed">
                    <p>${escapeHtml(sanitizeEmDashes(pageData.outro))}</p>
                </div>
            </section>

            <!-- CTA Section -->
            <aside class="symbol-final-cta">
                <h3>${t.cta_title}</h3>
                <p class="mb-6 max-w-lg mx-auto">
                    ${t.cta_description}
                </p>
                ${renderSymbolConversionActions(lang, `guide-${page.id}`)}
            </aside>

            <!-- Back to Dictionary -->
            <div class="mt-10 text-center">
                <a href="/${lang}/guides/${t.dictionary_slug}" class="symbol-back-link">${t.back_to_dictionary}</a>
            </div>

        </div>
    </main>

${renderSharedFooter(shellContext)}

    <script src="/js/site-shell.js?v=${CONFIG.cssVersion}" defer></script>
    <script src="/js/language-dropdown.js?v=${CONFIG.cssVersion}" defer></script>
    <script src="/js/mobile-menu.js?v=${CONFIG.cssVersion}" defer></script>
</body>
</html>`;
}

// Generate all curation pages
function generateCurationPages(symbols, i18n, languages) {
  console.log('\n📋 Generating curation pages...\n');

  const curationData = loadCurationData();
  validateCurationDataOrExit(curationData, symbols.symbols);
  let generated = 0;
  let errors = 0;

  for (const lang of languages) {
    const langDir = path.join(CONFIG.outputDir, lang, 'guides');

    if (!args['dry-run']) {
      fs.mkdirSync(langDir, { recursive: true });
    }

    for (const page of curationData.pages) {
      const slug = page.slugs[lang];
      if (!slug) {
        console.log(`⚠️  Skipping curation ${page.id} for ${lang} (no slug)`);
        errors++;
        continue;
      }

      const filename = `${slug}.html`;
      const filepath = path.join(langDir, filename);

      try {
        const html = generateCurationPage(page, symbols.symbols, i18n, lang);

        if (args['dry-run']) {
          console.log(`  [DRY RUN] Would create: ${filepath}`);
        } else {
          writeGeneratedHtml(filepath, html, { preserveExistingModifiedDate: true });
          console.log(`  ✅ ${lang}/guides/${filename} (${page.symbols.length} symbols)`);
        }
        generated++;
      } catch (err) {
        console.error(`  ❌ Error generating curation ${page.id} (${lang}): ${err.message}`);
        errors++;
      }
    }
  }

  console.log(`\n✨ Curation pages done! Generated ${generated} pages, ${errors} errors.`);
  return { generated, errors };
}

// =====================================================
// CATEGORY PAGES: RELATED GUIDES CROSS-LINKS (Phase 3)
// =====================================================

// Map categories to relevant curation page IDs
const CATEGORY_TO_CURATION = {
  animals: ['animal-dream-symbols', 'scary-dream-symbols', 'most-common-dream-symbols'],
  nature: ['water-dream-symbols', 'most-common-dream-symbols'],
  body: ['scary-dream-symbols', 'most-common-dream-symbols', 'death-transformation-dreams'],
  places: ['dream-locations', 'most-common-dream-symbols'],
  objects: ['most-common-dream-symbols', 'dream-locations'],
  actions: ['scary-dream-symbols', 'most-common-dream-symbols', 'positive-dream-symbols'],
  people: ['people-in-dreams', 'death-transformation-dreams', 'positive-dream-symbols'],
  celestial: ['positive-dream-symbols', 'death-transformation-dreams']
};

if (args.curation) {

  const { symbols, i18n } = loadData();
  let languages = CONFIG.languages;
  if (args.lang) {
    languages = [args.lang];
  }
  generateCurationPages(symbols, i18n, languages);
} else if (args.categories) {

  const { symbols, i18n } = loadData();
  let languages = CONFIG.languages;
  if (args.lang) {
    languages = [args.lang];
  }
  generateCategoryPages(symbols, i18n, languages);
} else {
  main();
}
