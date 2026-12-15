const { pageId } = require('./context');
const { motifFor } = require('./reverie-themes');
const { escapeHtml } = require('../docs-source-utils');
const copy = require('../../../docs-src/experience/reverie-copy.json');

function renderReverie(context) {
  const id = pageId(context) || 'page.home';
  const motif = motifFor(id);
  if (!motif) throw new Error('Missing reverie motif for ' + id);
  const text = copy[context.lang] || copy.en;
  const label = escapeHtml(id.startsWith('symbol.') ? text.scenes : text.launch);
  return `                <button class="rv-open" type="button" aria-haspopup="dialog" aria-label="${label}" title="${label}" data-unavailable="${escapeHtml(text.unavailable)}" data-page="${escapeHtml(id)}" data-motif="${motif}" hidden>
                    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 32 32" fill="none" stroke="currentColor">
                        <path d="M22 14c-3-1-4-4-5-9-1 6-2 9-9 10 7 1 8 4 9 10 1-7 3-9 9-10Z" fill="currentColor" stroke="none"/>
                        <path d="M11 12C-6 28 8 31 24 17c10-9 6-15-3-10M6 3v6M3 6h6" stroke-linecap="round"/>
                        <circle cx="25" cy="24" r="1" fill="currentColor"/>
                    </svg>
                    <span>${label}</span>
                </button>`;
}

module.exports = { renderReverie };
