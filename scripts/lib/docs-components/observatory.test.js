/** @jest-environment jsdom */

const path = require('node:path');
// The server-side image reader expects Node's decoder. The homepage-only
// stylesheet compiler has no role in rendering article markup in jsdom.
global.TextDecoder ??= require('node:util').TextDecoder;
jest.mock('../landing-stylesheet', () => ({}));
jest.mock('../docs-site-config', () => ({
  ...jest.requireActual('../docs-site-config'),
  readAssetVersion: () => 'observatory-test',
}));
const manifest = require('../../../data/site-manifest.json');
const { readSourceDocument } = require('../docs-source-utils');
const { DOCS_SRC_DIR } = require('../docs-site-config');
const { renderManagedPage } = require('../docs-renderer');

const story = 'blog.why-we-dream-science';

function edition(lang, entryId = story) {
  const { meta, body } = readSourceDocument(path.join(DOCS_SRC_DIR, 'content/blog', entryId, lang + '.md'));
  const parse = html => new DOMParser().parseFromString(html, 'text/html');
  const html = renderManagedPage({ manifest, entryId, meta, bodyHtml: body });
  return { page: parse(html), original: parse(body), meta };
}

const flat = node => node.textContent.trim().replace(/\s+/g, ' ');
const chapters = page => Array.from(page.querySelectorAll('article h2[id]'), el => [el.id, flat(el)]);

it.each(Object.keys(manifest.collections.blog.entries[story].locales))(
  'the observatory keeps the complete %s article, local links and one priority image', lang => {
    const { page, original, meta } = edition(lang);
    const heading = page.querySelectorAll('h1');
    expect(heading).toHaveLength(1);
    expect(flat(heading[0])).toBe(flat(original.querySelector('h1')));
    expect(chapters(page)).toEqual(chapters(original));
    const citations = doc => Array.from(doc.querySelectorAll('#sources li a'), el => [el.href, flat(el)]);
    expect(citations(page)).toEqual(citations(original));
    expect(page.querySelector('article > p time').dateTime).toBe(meta.modifiedTime);
    expect(page.querySelector('.ob-credit time').dateTime).toBe(meta.publishedTime);
    expect(page.querySelectorAll('.ob-chapters ol a')).toHaveLength(10);
    for (const link of page.querySelectorAll('.ob-chapters a, .ob-read, .ob-back')) {
      expect(page.querySelectorAll(link.hash)).toHaveLength(1);
    }
    const artwork = page.querySelector('.ob-map [data-image-seo-role="editorial"] img');
    expect(page.querySelectorAll('img[fetchpriority="high"]')).toHaveLength(1);
    expect(artwork.getAttribute('fetchpriority')).toBe('high');
    expect(artwork.alt.length).toBeGreaterThan(35);
    expect(page.querySelector('article figure img').getAttribute('loading')).toBe('lazy');
    expect(page.querySelector('dialog.oh-writer iframe').getAttribute('sandbox')).toBe('allow-scripts allow-downloads');
    expect(page.querySelectorAll('.ob-place')).toHaveLength(4);
    const index = JSON.parse(page.querySelector('#ob-library script').textContent);
    expect(index.symbols).toHaveLength(Object.keys(manifest.collections.symbols.entries)
      .filter(id => id.startsWith('symbol.') && manifest.collections.symbols.entries[id].locales[lang]).length);
    expect(index.articles.find(([, url]) => url === '#article')).toBeDefined();
    for (const [label, href] of [...index.symbols, ...index.articles]) {
      expect(label).toBeTruthy();
      expect(href === '#article' || href.startsWith(`/${lang}/`)).toBe(true);
    }
  }
);

it('keeps the observatory code and illustrations off other articles', () => {
  const { page } = edition('fr', 'blog.ai-dream-journal-privacy');
  expect(page.querySelector('.ob-map, .oh-writer, [href*="/css/observatory/"], [src*="/experience/observatory"]')).toBeNull();
  expect(page.querySelector('script[src*="blog-article.js"]')).not.toBeNull();
});
