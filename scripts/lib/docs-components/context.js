const { loadLocales, siteConfig } = require('../docs-site-config');
const { buildEntryIndex } = require('../site-manifest');

const locales = loadLocales();

function routePath(entryIndex, pageId, lang) {
  return entryIndex.get(pageId)?.locales?.[lang]?.path || `/${lang}/`;
}

function hasRoute(entryIndex, pageId, lang) {
  return Boolean(entryIndex.get(pageId)?.locales?.[lang]?.path);
}

// The guide and atlas generators use a shared navigation entry. Map its
// canonical URL back to the same catalogue key in all six languages.
const routes = new WeakMap();
function pageId({ entry, entryId, entryIndex, lang, manifest }) {
  if (!entry?.id?.startsWith('generated.')) return entry?.id || entryId;
  if (!routes.has(manifest)) {
    const ids = new Map();
    for (const page of entryIndex.values()) {
      for (const locale of Object.values(page.locales)) ids.set(locale.path, page.id);
    }
    routes.set(manifest, ids);
  }
  return routes.get(manifest).get(entry.locales[lang].path);
}

function createRenderContext({ manifest, entryId, meta, entryOverride = null }) {
  const entryIndex = buildEntryIndex(manifest);
  const lang = meta.lang || siteConfig.defaultLanguage;

  return {
    entryId,
    entryIndex,
    entry: entryOverride || entryIndex.get(entryId),
    lang,
    locale: locales[lang],
    locales,
    manifest,
    meta,
    hasRoute: (pageId, candidateLang = lang) => hasRoute(entryIndex, pageId, candidateLang),
    routePath: (pageId, candidateLang = lang) => routePath(entryIndex, pageId, candidateLang),
    siteConfig,
  };
}

module.exports = {
  createRenderContext,
  pageId,
  hasRoute,
  routePath,
};
