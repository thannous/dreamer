/** @jest-environment jsdom */

const manifest = require('../../../data/site-manifest.json');
const copy = require('../../../docs-src/experience/reverie-copy.json');
const { siteConfig } = require('../docs-site-config');
const { createRenderContext } = require('./context');
const { renderFooter } = require('./footer');
const { renderNavigation } = require('./navigation');
const { renderReverie } = require('./reverie');
const { motifFor } = require('./reverie-themes');

const atlas = Object.values(manifest.collections.symbols.entries);
const guides = Object.values(manifest.collections.guides.entries);

it('uses the full palette in the atlas and rejects uncatalogued symbols even with a familiar keyword', () => {
  const motifs = atlas.filter(entry => entry.type === 'symbol').map(entry => motifFor(entry.id));
  expect(new Set(motifs)).toEqual(new Set(['ocean', 'forest', 'book', 'sky', 'ember', 'night', 'petals', 'water']));
  const entryId = 'symbol.uncatalogued-water';
  expect(motifFor(entryId)).toBeNull();
  expect(() => renderReverie({ entryId, lang: 'en' })).toThrow(entryId);
});

it.each(siteConfig.languages)('resolves every generated %s atlas and guide path to its own page and motif', lang => {
  // Both generators share a navigation ID across pages. Only the localized path identifies the painting.
  for (const [entries, entryId, shell] of [
    [atlas, 'page.home', 'generated.dictionary'],
    [guides, 'guide.index', 'generated.guide.guides'],
  ]) {
    const context = createRenderContext({ manifest, entryId, meta: { lang, layout: 'generated' } });
    for (const { id, locales } of entries) {
      const html = renderReverie({ ...context, entry: { id: shell, locales } });
      expect(html).toContain(`data-page="${id}"`);
      expect(html).toContain(`data-motif="${motifFor(id)}"`);
    }
  }
});

it.each([
  ['symbol.water', 'water'],
  ['symbol.ocean', 'ocean'],
  ['symbol.death', 'night'],
  ['page.home', 'ocean'],
  ['page.voice-dream-journal', 'book'],
  ['blog.lucid-dreaming-beginners-guide', 'sky'],
  ['blog.sleep-paralysis-guide', 'night'],
  ['blog.heatwave-sleep-dreams', 'ember'],
  ['guide.water-dream-symbols', 'water'],
  ['guide.animal-dream-symbols', 'forest'],
  ['guide.people-in-dreams', 'petals'],
])('matches %s to a motif based on its subject', (id, motif) => {
  expect(motifFor(id)).toBe(motif);
});

it.each(siteConfig.languages)('renders one localized %s launcher hidden until the reader is available', lang => {
  const entryId = 'page.voice-dream-journal';
  const context = createRenderContext({ manifest, entryId, meta: { lang, layout: 'content' } });
  const page = document.createElement('div');
  page.innerHTML = renderNavigation(context) + renderFooter(context);
  expect(page.querySelector('#navbar .rv-open')).toBeNull();
  const buttons = page.querySelectorAll('button.rv-open');
  expect(buttons).toHaveLength(1);
  const [button] = buttons;
  expect(button.hidden).toBe(true);
  expect(button.getAttribute('aria-haspopup')).toBe('dialog');
  expect(button.getAttribute('aria-label')).toBe(copy[lang].launch);
  expect(button.textContent.trim()).toBe(copy[lang].launch);
  expect(button.dataset.unavailable).toBe(copy[lang].unavailable);
  expect(button.dataset.page).toBe(entryId);
  expect(button.dataset.motif).toBe('book');
});
