const fs = require('node:fs');
const path = require('node:path');
const {
  DOCS_SRC_DIR,
  ROOT_DIR,
  getAndroidStoreUrl,
  getLanguageTag,
  getStaticPagePath,
  siteConfig,
} = require('./lib/docs-site-config');
const { readSourceDocument } = require('./lib/docs-source-utils');
const { loadComparisonData } = require('./lib/alternatives-table');

const { androidBase, iphoneBase } = siteConfig.storeLinks;
const comparisons = [
  'page.alternatives',
  'page.dreamapp-alternative',
  'page.oniri-alternative',
  'page.dream-journal-ultimate-alternative',
  'page.dreamkit-alternative',
  'page.ai-dream-interpretation-app',
];
const source = (id, lang) => readSourceDocument(path.join(DOCS_SRC_DIR, 'content/pages', id, lang + '.md'));

it.each(['page.pricing', ...comparisons])('gives each translation of %s a distinct search title', id => {
  const titles = siteConfig.languages.map(lang => source(id, lang).meta.title.trim().normalize('NFC'));
  expect(new Set(titles).size).toBe(titles.length);
});

describe.each(siteConfig.languages)('store choices in %s', lang => {
  it.each(['page.pricing', ...comparisons])('links to both stores from %s in the page itself', id => {
    const { meta, body } = source(id, lang);
    expect(meta.lang).toBe(lang);
    expect(getStaticPagePath(id, lang)).toBe(`/${lang}/${meta.slug}`);
    const pairs = [...body.matchAll(/<div class="store-pair">([\s\S]*?)<\/div>/g)];
    expect(pairs.length).toBeGreaterThan(0);
    for (const [, pair] of pairs) {
      expect([...pair.matchAll(/href="([^"]+)"/g)].map(([, href]) => href.replaceAll('&amp;', '&')))
        .toEqual([iphoneBase, getAndroidStoreUrl(lang)]);
    }
    const target = id === 'page.pricing' ? 'page.alternatives' : 'page.pricing';
    expect(body).toContain(`href="${getStaticPagePath(target, lang)}"`);
    expect(body.replace(/<[^>]+>/g, '')).not.toMatch(/[ \t]:/);
  });

  it('distinguishes a free download from optional Plus billing and cancellation', () => {
    const { meta, body } = source('page.pricing', lang);
    const schema = meta.jsonLd.map(text => JSON.parse(text));
    expect(schema.find(node => node['@type'] === 'MobileApplication')).toMatchObject({
      '@id': siteConfig.domain + '/#mobile-application',
      operatingSystem: ['Android', 'iOS'],
      downloadUrl: [androidBase, iphoneBase],
      offers: { price: '0', url: [androidBase, iphoneBase] },
    });
    const cancel = body.match(/<section id="subscriptions"[\s\S]*?<\/section>/)?.[0];
    expect(cancel).toContain('https://support.apple.com/');
    expect(cancel).toContain(`href="https://play.google.com/store/account/subscriptions?hl=${getLanguageTag(lang)}"`);
    expect(cancel).toContain(getStaticPagePath('legal.account-deletion', lang));
    expect(schema.find(node => node['@type'] === 'FAQPage').mainEntity).toHaveLength(4);
  });

  it('keeps Noctalia’s platform row and every detailed comparison discoverable', () => {
    const { body } = source('page.alternatives', lang);
    const row = body.match(/<tbody[^>]*>\s*<tr>(.*?)<\/tr>/)?.[1];
    for (const term of ['Noctalia', 'iPhone', 'Android', 'App Store', 'Google Play']) {
      expect(row).toContain(term);
    }
    for (const id of comparisons.slice(1)) {
      expect(body).toContain(`href="${getStaticPagePath(id, lang)}"`);
    }
  });
});

it('keeps the downloadable evidence and the editorial source consistent', () => {
  const row = loadComparisonData().get('Noctalia');
  expect(row.platforms).toContain('iOS');
  expect(row.platforms).toContain('Android');
  expect(row.pricing_signal).toContain('App Store');
  expect(row.pricing_signal).toContain('Google Play');
  expect(row.caveat).not.toMatch(/iOS|iPhone/i);
  const editorial = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'data/competitive-dream-apps.json'), 'utf8')).apps.noctalia;
  expect(editorial.checkedAt).toBe(row.last_reviewed);
  expect(editorial.sources.map(source => source.url)).toEqual(expect.arrayContaining([iphoneBase, androidBase]));
});
