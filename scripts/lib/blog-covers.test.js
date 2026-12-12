const path = require('path');

jest.mock('./docs-site-config', () => ({
  ...jest.requireActual('./docs-site-config'),
  readAssetVersion: () => 'blog-cover-test',
}));

const manifest = require('../../data/site-manifest.json');
const covers = require('../../docs-src/config/blog-covers.json');
const { files } = require('../../docs-src/config/site-media.json');
const { escapeHtml, readSourceDocument } = require('./docs-source-utils');
const { getCollectionLanguages, siteConfig } = require('./docs-site-config');
const { buildEntryIndex } = require('./site-manifest');
const { renderManagedPage } = require('./docs-renderer');
const { getBlogCover, createBlogCoverLookup } = require('./blog-covers');

const entryIndex = buildEntryIndex(manifest);

function render(entryId, lang) {
  const { meta, body } = readSourceDocument(
    path.join(__dirname, '../../docs-src/content/blog', entryId, `${lang}.md`)
  );
  return renderManagedPage({ manifest, entryId, meta, bodyHtml: body });
}

describe('blog covers', () => {
  it('uses published responsive media and localized descriptions for each painting', () => {
    const inventory = new Set(files.map(([src]) => `/${src}`));
    for (const [id, config] of Object.entries(covers)) {
      expect([config.symbol, config.illustration].filter(Boolean)).toHaveLength(1);
      const cover = getBlogCover(id, 'fr');
      for (const srcset of [cover.srcset, cover.avifSrcset]) {
        for (const candidate of srcset.split(', ')) {
          expect(inventory.has(candidate.split(' ')[0])).toBe(true);
        }
      }
    }
  });

  it('resolves local links independently of their spelling and ignores external links', () => {
    const lookup = createBlogCoverLookup({
      siteConfig, entryIndex, entry: entryIndex.get('blog.index'), lang: 'fr',
    });
    const cover = getBlogCover('blog.false-awakening-dreams', 'fr');
    expect(lookup('faux-reveil-reve.html#article')).toEqual(cover);
    expect(lookup('/fr/blog/faux-reveil-reve?source=test')).toEqual(cover);
    expect(lookup('https://example.com/fr/blog/faux-reveil-reve')).toBeFalsy();
  });

  it.each(getCollectionLanguages('blog'))('keeps cards, hero and previews aligned in %s', (lang) => {
    const index = render('blog.index', lang);
    const cards = index.match(/<article\b[^>]*>[\s\S]*?<\/article>/gi);
    for (const [id, config] of Object.entries(covers)) {
      const { slug } = entryIndex.get(id).locales[lang];
      const { src, avifSrcset, srcset } = getBlogCover(id, lang);
      const alt = `alt="${escapeHtml(config.alt[lang])}"`;
      const matching = cards.filter((card) => card.includes(`href="${slug}"`));
      // Every featured article must also be reachable via search and filters.
      expect(matching.filter(card => card.includes('class="article-card '))).toHaveLength(1);
      const article = render(id, lang);
      const hero = article.match(/<figure[^>]*data-image-seo-role="editorial"[\s\S]*?<\/figure>/)?.[0];
      for (const fragment of [...matching, hero]) {
        expect(fragment).toContain(`src="${src}"`);
        expect(fragment).toContain(alt);
        expect(fragment).toContain(`srcset="${srcset}"`);
        expect(fragment).toContain(`srcset="${avifSrcset}"`);
      }
      expect(hero).toContain('fetchpriority="high"');
      const url = new URL(src, siteConfig.domain).href;
      expect(article).toContain(`property="og:image" content="${url}"`);
      expect(article).toContain(`name="twitter:image" content="${url}"`);
      expect(article).toContain(`"url": "${url}"`);
    }
  });
});
