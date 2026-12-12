const { motifFor } = require('./reverie-themes');
const { escapeHtml } = require('../docs-source-utils');
const copy = require('../../../docs-src/experience/reverie-copy.json');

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

function renderReverie(context) {
  const id = pageId(context) || 'page.home';
  const motif = motifFor(id);
  if (!motif) throw new Error('Missing reverie motif for ' + id);
  const label = escapeHtml((copy[context.lang] || copy.en).launch);
  return `                <button class="rv-open" type="button" aria-haspopup="dialog" aria-label="${label}" title="${label}" data-unavailable="${escapeHtml((copy[context.lang] || copy.en).unavailable)}" data-page="${escapeHtml(id)}" data-motif="${motif}" hidden>
                    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 32 32" fill="none" stroke="currentColor">
                        <path d="M22 14c-3-1-4-4-5-9-1 6-2 9-9 10 7 1 8 4 9 10 1-7 3-9 9-10Z" fill="currentColor" stroke="none"/>
                        <path d="M11 12C-6 28 8 31 24 17c10-9 6-15-3-10M6 3v6M3 6h6" stroke-linecap="round"/>
                        <circle cx="25" cy="24" r="1" fill="currentColor"/>
                    </svg>
                    <span>${label}</span>
                </button>`;
}

module.exports = { renderReverie };
