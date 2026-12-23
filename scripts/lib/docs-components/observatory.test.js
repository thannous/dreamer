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
const { DOCS_SRC_DIR, siteConfig } = require('../docs-site-config');
const { renderManagedPage } = require('../docs-renderer');
const { readingPicture, fillCovers } = require('./atlas-covers');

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
    const answer = page.querySelector('#quick-answer-title + p');
    expect(flat(answer)).toBe(flat(original.querySelector('#quick-answer-title + p')));
    const follows = (first, second) => !!(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(heading[0], answer)).toBe(true);
    expect(follows(answer, page.querySelector('.ob-lead'))).toBe(true);
    expect(follows(page.querySelector('#sources'), page.querySelector('.ob-end'))).toBe(true);
    expect(follows(page.querySelector('article'), page.querySelector('#atlas'))).toBe(true);
    expect(page.querySelectorAll('article .ob-open[href="#atlas"]')).toHaveLength(2);
    for (const link of page.querySelectorAll('.ob-chapters a, .ob-open, .ob-resume, .ob-place')) {
      expect(page.querySelectorAll(link.hash)).toHaveLength(1);
    }
    const artwork = page.querySelector('article .ob-room[data-image-seo-role="editorial"] img');
    expect(page.querySelectorAll('img[fetchpriority="high"]')).toHaveLength(1);
    expect(artwork.getAttribute('fetchpriority')).toBe('high');
    expect(artwork.alt.length).toBeGreaterThan(35);
    expect(page.querySelector('article .prose figure img').getAttribute('loading')).toBe('lazy');
    const slots = Array.from(page.querySelectorAll('article .ob-window'));
    expect(slots.map(el => el.dataset.chapter)).toEqual(
      Array.from(page.querySelectorAll('.ob-chapters a'), el => el.hash.slice(1)).slice(1)
    );
    expect(new Set(slots.map(el => el.querySelector('img').src)).size).toBe(9);
    for (const image of page.querySelectorAll('.ob-window img, .ob-end img, #atlas img')) {
      expect(image.getAttribute('loading')).toBe('lazy');
      expect(image.alt).toBe('');
    }
    expect(page.querySelector('dialog.oh-writer iframe').getAttribute('sandbox')).toBe('allow-scripts allow-downloads');
    expect(Array.from(page.querySelectorAll('.ob-place'), el => el.dataset.place)).toEqual(
      ['observatory', 'forest', 'ocean', 'isles', 'library']
    );
    // Last in the HTML, the closing fade is never painted before the chapters it follows.
    expect(page.querySelector('#observatory').lastElementChild.matches('.ob-nightfall[aria-hidden="true"]:empty')).toBe(true);
    expect(page.querySelectorAll('.ob-shelf')).toHaveLength(5);
    expect(flat(page.querySelector('#ob-instruction'))).toBeTruthy();
    expect(page.querySelectorAll('#navbar')).toHaveLength(1);
    expect(page.querySelector('#atlas [data-explore]')).toBeNull();
    expect(page.querySelector('#navDesktopLinks [aria-current="location"]').dataset.explore).toBe('understand');
    expect(page.querySelector('#navDesktopLinks [data-open-atlas]').hash).toBe('#atlas');
    expect(page.querySelector('#atlas .ob-tools .ob-resume').hash).toBe('#article');
    expect(page.querySelector('#mobileMenuPanel [data-open-atlas]').hash).toBe('#atlas');
    expect(page.querySelector('.ob-connection').getAttribute('aria-hidden')).toBe('true');
    const paintings = new Set();
    const questions = new Set();
    const icons = new Set();
    for (const pin of page.querySelectorAll('.ob-place')) {
      const name = page.getElementById(pin.getAttribute('aria-labelledby'));
      const hint = page.getElementById(pin.getAttribute('aria-describedby'));
      const panel = page.querySelector(pin.hash);
      // Landmarks alone used to hide the subject until the first tap.
      expect(flat(name.querySelector('em'))).toBeTruthy();
      expect(name.firstChild.textContent.trim()).toBeTruthy();
      expect(panel.getAttribute('aria-labelledby')).toBe(name.id);
      expect(flat(hint)).toMatch(/\?$/);
      expect(flat(panel.querySelector('h2'))).toBe(flat(hint));
      questions.add(flat(hint));
      const icon = pin.querySelector('.ob-pin svg').getAttribute('data-lucide');
      icons.add(icon);
      expect(flat(panel.querySelector('.ob-location'))).toEqual(flat(name));
      expect(panel.querySelector('.ob-location svg').getAttribute('data-lucide')).toBe(icon);
      const links = Array.from(panel.querySelectorAll('a'));
      expect(links).toHaveLength(3);
      expect(panel.dataset.layer).toBeTruthy();
      for (const link of links) {
        const id = link.querySelector('template[data-cover]').dataset.cover;
        paintings.add(id);
        const entry = manifest.collections.blog.entries[id] || manifest.collections.guides.entries[id];
        expect(link.getAttribute('href')).toBe(id === story ? '#article' : entry.locales[lang].path);
        expect(flat(link)).toBeTruthy();
        expect(link.hash === '#article' || link.pathname.startsWith(`/${lang}/`)).toBe(true);
      }
    }
    expect(paintings.size).toBe(15);
    expect(questions.size).toBe(5);
    expect(icons.size).toBe(5);
    expect(page.querySelector('#atlas-forest a').pathname).toBe(page.querySelector('.ob-compass').pathname);
    const readingPath = (collection, id) => manifest.collections[collection].entries[id].locales[lang].path;
    expect(Array.from(page.querySelectorAll('#atlas-forest a'), a => a.pathname)).toEqual([
      readingPath('guides', 'guide.dictionary'), readingPath('blog', 'blog.dream-meanings'),
      readingPath('guides', 'guide.most-common-dream-symbols'),
    ]);
    expect(page.querySelector('#atlas-ocean a:last-child').pathname).toBe(readingPath('blog', 'blog.stop-nightmares-guide'));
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

it.each([
  ['blog.ai-dream-journal-privacy', '#atlas'],
  ['blog.dream-meanings', '#atlas-forest'],
  ['blog.stop-nightmares-guide', '#atlas-ocean'],
  ['blog.recurring-dreams-meaning', '#atlas-ocean'],
  ['blog.lucid-dreaming-beginners-guide', '#atlas-isles'],
])('maps %s by topic in the desktop and mobile menus', (entryId, hash) => {
  const { page } = edition('fr', entryId);
  const target = manifest.collections.blog.entries[story].locales.fr.path + hash;
  const links = page.querySelectorAll(`#navbar a[href="${target}"]`);
  expect(links).toHaveLength(2);
  expect(page.querySelector('#navDesktopLinks .noctalia-nav-map').getAttribute('aria-label')).toBe('Guide interactif');
});

it('binds distinct responsive covers to the three library links without preloading them', () => {
  const { page } = edition('fr');
  const shelf = page.querySelector('#atlas-library');
  const pictures = new Map([
    ['guide.index', '<picture><source media="(max-width: 640px)" srcset="portrait.webp"><img src="guide.webp"></picture>'],
  ]);
  for (const id of ['blog.dream-journal-guide', 'blog.index']) {
    const { page: destination } = edition('fr', id);
    pictures.set(id, readingPicture(destination.body.innerHTML, id));
  }
  const html = fillCovers(shelf.outerHTML, pictures);
  const panel = new DOMParser().parseFromString(html, 'text/html');
  expect(panel.querySelector('img, source')).toBeNull();
  const previews = panel.querySelectorAll('a template');
  expect(previews).toHaveLength(3);
  for (const template of previews) {
    const expected = new DOMParser().parseFromString(pictures.get(template.dataset.cover), 'text/html');
    const picture = template.content.querySelector('picture');
    expect(picture.className).toBe('');
    const sources = node => Array.from(node.querySelectorAll('source, img'), el =>
      ['media', 'type', 'sizes', 'srcset', 'src'].map(attr => el.getAttribute(attr)));
    expect(sources(picture)).toEqual(sources(expected));
    expect(picture.querySelector('img').getAttribute('fetchpriority')).toBe('low');
  }
  expect(() => readingPicture('<main></main>', story)).toThrow('Missing atlas cover');
  expect(() => fillCovers(shelf.outerHTML, new Map())).toThrow('Unknown atlas reading');
});

it.each([
  ['fr', 'blog.recurring-dreams-meaning', 'ocean'],
  ['en', 'blog.false-awakening-dreams', 'isles'],
  ['de', 'blog.heatwave-sleep-dreams', 'observatory'],
  ['es', 'blog.heatwave-sleep-dreams', 'observatory'],
  ['it', 'blog.dream-emotion-regulation-study', 'ocean'],
])('the shared %s reading layout preserves %s and links to the right territory', (lang, entryId, territory) => {
  const { page, original, meta } = edition(lang, entryId);
  expect(page.querySelectorAll('h1')).toHaveLength(1);
  expect(flat(page.querySelector('h1'))).toBe(meta.reading?.title.join(' ').replace(/\s+/gu, ' ') || flat(original.querySelector('h1')));
  expect(page.querySelectorAll('.reading-header img[fetchpriority="high"]')).toHaveLength(1);
  expect(page.querySelector('.reading-region').hash).toBe(territory === 'observatory' ? '#atlas' : '#atlas-' + territory);
  expect(page.querySelectorAll('.reading > [data-reading-answer]')).toHaveLength(1);
  // Only the standalone download label changes. Verify both destinations
  // before comparing the rest of the original paragraphs verbatim.
  for (const link of original.querySelectorAll('article p > a[href^="https://play.google.com/"]:only-child')) {
    const pair = Array.from(page.querySelectorAll('article p > .store-pair'))
      .find(group => group.querySelector('a[href^="https://play.google.com/"]')?.href === link.href);
    expect(pair?.querySelector('a[href^="https://apps.apple.com/"]')?.href).toBe(siteConfig.storeLinks.iphoneBase);
    expect(Array.from(pair.querySelectorAll('a img'), image => image.alt))
      .toEqual([expect.stringContaining('App Store'), expect.stringContaining('Google Play')]);
    pair.replaceWith(link.textContent);
  }
  // The shared renderer localizes the legacy modification stamp separately.
  const paragraphs = doc => Array.from(doc.querySelectorAll('article p:not(.mt-6.text-xs)'), flat);
  if (original.querySelector('article p.mt-6.text-xs')) {
    expect(page.querySelector('article p time').dateTime).toBe(meta.modifiedTime.slice(0, 10));
  }
  expect(paragraphs(page)).toEqual(expect.arrayContaining(paragraphs(original)));
  const links = Array.from(page.querySelectorAll('.reading-index .toc-link'), a => a.hash);
  expect(links.length).toBeGreaterThan(2);
  for (const a of original.querySelectorAll('.toc-link')) expect(links).toContain(a.hash);
  for (const hash of links) expect(page.getElementById(decodeURIComponent(hash.slice(1)))).toBeTruthy();
});

it.each(['fr', 'en', 'es', 'it', 'de'])('makes the ten recurring motifs browsable in %s', lang => {
  const { page, original } = edition(lang, 'blog.recurring-dreams-meaning');
  const titles = (doc, selector) => Array.from(doc.querySelectorAll(selector), flat);
  expect(titles(page, '.reading-motifs summary h3')).toEqual(titles(original, '.dream-card h3'));
  expect(page.querySelectorAll('.reading-motifs details[open]')).toHaveLength(1);
  expect(page.querySelector('.reading-scene img').getAttribute('loading')).toBe('lazy');
  expect(page.querySelector('.reading-index a[href="#sources"]')).toBeTruthy();
});

it('renders the authoring template without legacy layout markup or a manual contents list', () => {
  const { meta, body } = readSourceDocument(path.join(DOCS_SRC_DIR, 'templates/blog-article.example.md'));
  const entryOverride = { id: meta.pageId, locales: { en: { path: '/en/blog/' + meta.slug } } };
  const html = renderManagedPage({ manifest, entryId: meta.pageId, entryOverride, meta, bodyHtml: body });
  const page = new DOMParser().parseFromString(html, 'text/html');
  expect(page.querySelectorAll('h1')).toHaveLength(1);
  expect(flat(page.querySelector('.reading-topic'))).toBe('Dreams and sleep · 4 min');
  expect(page.querySelector('.article-hero-details time').dateTime).toBe(meta.publishedTime);
  expect(page.querySelectorAll('.reading-header img[fetchpriority="high"]')).toHaveLength(1);
  expect(Array.from(page.querySelectorAll('.reading-index a'), a => a.hash))
    .toEqual(['#reading', '#context', '#example', '#sources']);
});
