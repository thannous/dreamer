const covers = require('../../docs-src/config/blog-covers.json');
const registry = require('../../docs-src/config/symbol-image-assets.json');
const { describeResponsiveSymbolImage } = require('./symbol-image-assets');
const { getResponsiveImageData } = require('./image-seo-assets');
const { readCompleteImageAssetRegistry } = require('./page-illustrations');

// Reuse the lightweight dictionary renditions, including older paintings
// whose metadata still lives in the localized catalog.
function symbolCover(symbol) {
  const asset = registry.assets[symbol]
    || require('../../docs-src/static/data/dream-symbols-extended.json').symbols[symbol]?.en?.illustration;
  const image = describeResponsiveSymbolImage(asset, { registry, widths: [480, 800, 1200] });
  if (!image) throw new Error(`Unknown blog cover symbol: ${symbol}`);
  const { src, width, height, srcset } = image;
  return {
    src, width, height, srcset,
    avifSrcset: srcset.replaceAll('.webp ', '.avif '),
  };
}

function getBlogCover(pageId, lang) {
  const cover = covers[pageId];
  if (!cover) return null;
  const alt = cover.alt[lang];
  if (!alt) throw new Error(`Missing blog cover description for ${pageId} (${lang})`);
  if (cover.symbol) return { ...symbolCover(cover.symbol), alt };
  const image = getResponsiveImageData(readCompleteImageAssetRegistry(), `sitewide.${cover.illustration}`, '16x9');
  const srcset = (format) => image.sources[format].map(({ src, width }) => `${src} ${width}w`).join(', ');
  return {
    src: image.src, width: image.width, height: image.height, alt,
    srcset: srcset('webp'), avifSrcset: srcset('avif'),
  };
}

// The same article may appear in both the carousel and the grid. Resolve the
// localized link, never the old filename (several articles share one).
function createBlogCoverLookup({ entryIndex, lang, siteConfig, entry }) {
  const base = new URL(entry.locales[lang].path, siteConfig.domain);
  const byPath = new Map();
  for (const pageId of Object.keys(covers)) {
    const article = entryIndex.get(pageId);
    if (article?.type !== 'blogArticle') throw new Error(`Unknown blog cover article: ${pageId}`);
    const path = article.locales[lang]?.path;
    if (path) byPath.set(path, getBlogCover(pageId, lang));
  }
  return (href) => {
    const url = new URL(href, base);
    return url.origin === base.origin ? byPath.get(url.pathname.replace(/\.html$/, '')) : null;
  };
}

module.exports = { getBlogCover, createBlogCoverLookup };
