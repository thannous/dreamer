/** @jest-environment jsdom */

const fs = require('node:fs');
const path = require('node:path');
global.TextDecoder ??= require('node:util').TextDecoder;
jest.mock('./landing-stylesheet', () => ({}));
jest.mock('./docs-site-config', () => ({
  ...jest.requireActual('./docs-site-config'),
  readAssetVersion: () => 'catalog-test',
}));

const manifest = require('../../data/site-manifest.json');
const { DATA_DIR, DOCS_SRC_DIR } = require('./docs-site-config');
const { readJson, readSourceDocument } = require('./docs-source-utils');
const { renderManagedPage } = require('./docs-renderer');

const catalog = readJson(path.join(DATA_DIR, 'dream-symbols.json'));
const methodology = 'page.dream-content-methodology';
const numbers = text => (text.match(/\d+/g) || []).map(Number);
const locales = id => Object.keys(manifest.collections.pages.entries[id].locales);
const parse = html => new DOMParser().parseFromString(html, 'text/html');
const source = (id, lang) => readSourceDocument(path.join(DOCS_SRC_DIR, 'content/pages', id, lang + '.md'));

function render(entryId, lang, data = manifest) {
  const { meta, body } = source(entryId, lang);
  const html = renderManagedPage({ manifest: data, entryId, meta, bodyHtml: body });
  expect(html).not.toMatch(/\{\w+(Count|Languages)\}/);
  const page = parse(html);
  const schema = Array.from(page.querySelectorAll('script[type="application/ld+json"]'), node => JSON.parse(node.textContent));
  const faq = schema.find(node => node['@type'] === 'FAQPage').mainEntity;
  const main = page.querySelector('main').textContent;
  for (const { name, acceptedAnswer } of faq) {
    expect(main).toContain(name);
    expect(main).toContain(acceptedAnswer.text);
  }
  return { page, faq, web: schema.find(node => node['@type'] === 'WebPage') };
}

it.each(locales('page.pricing'))('%s links both Plus claims to the same terms as the homepage', lang => {
  const { page, faq } = render('page.pricing', lang);
  const home = parse(source('page.home', lang).body);
  const chat = home.querySelector('[aria-details="plus-fair-use"]');
  for (const container of ['.plan-plus', '.plan-table']) {
    const link = page.querySelector(container + ' a[aria-details="plus-fair-use"]');
    expect(link.textContent).toBe(chat.textContent);
    expect(link.hash).toBe('#plus-chat-limit');
  }
  const terms = page.querySelector('details#plus-fair-use:not([open])');
  expect(terms.querySelector('summary').textContent.trim()).toBe(home.querySelector('#plus-fair-use summary').textContent.trim());
  expect(terms.querySelector('#plus-chat-limit').textContent).toBe(home.querySelector('#plus-fair-use p').textContent);
  const main = page.querySelector('main').textContent;
  expect(main).toContain(chat.nextElementSibling.textContent);
  expect(main.match(/\b100\b/g)).toHaveLength(1);
  expect(main + JSON.stringify(faq)).not.toContain('360°');
});

it.each(locales(methodology))('%s separates the live catalog from dated editions in copy and metadata', lang => {
  const { page, faq, web } = render(methodology, lang);
  const figures = [catalog.symbols.length, catalog.meta.languages.length];
  const current = page.querySelectorAll('#current-catalog > p');
  expect(numbers(current[0].textContent)).toEqual(figures);
  const answers = faq.map(item => numbers(item.acceptedAnswer.text));
  expect(answers).toContainEqual([...figures, ...numbers(current[1].textContent)]);
  expect(numbers(web.description).slice(0, 2)).toEqual(figures);
  for (const key of ['name="description"', 'property="og:description"', 'name="twitter:description"']) {
    expect(page.querySelector('meta[' + key + ']').content).toBe(web.description);
  }
  const csv = page.querySelector('a[download][href="/data/dream-symbol-index-2026-12-12.csv"]');
  expect(csv.closest('details, #symbol-index').textContent).toContain('240');
  expect(page.querySelector('main').textContent).toContain('265');
});

it('counts blog topics separately from articles, translations and symbol categories', () => {
  const data = JSON.parse(JSON.stringify(manifest));
  const { blog, symbols } = data.collections;
  const dir = path.join(DOCS_SRC_DIR, 'content/blog');
  const ids = fs.readdirSync(dir).filter(id => id.startsWith('blog.') && id !== 'blog.index');
  const articles = ids.filter(id => readSourceDocument(path.join(dir, id, 'fr.md')).meta.ogType === 'article');
  const translations = ids.flatMap(id => fs.readdirSync(path.join(dir, id)).filter(file => file.endsWith('.md')));
  blog.entries['blog.extra'] = { type: 'blogArticle', id: 'blog.extra', locales: { fr: { path: '/fr/blog/extra' } } };
  delete symbols.entries['symbol.tiger'];
  const { page, web } = render(methodology, 'fr', data);
  expect(web.description).toContain((catalog.symbols.length - 1) + ' symboles');
  const current = page.querySelectorAll('#current-catalog > p');
  expect(numbers(current[1].textContent)).toEqual([
    articles.length + 1, ids.length - articles.length, new Set(translations).size, translations.length + 1,
  ]);
  expect(page.querySelector('#current-catalog details').textContent).toContain('240 symboles en 6 langues');
});
