const fs = require('fs');
const path = require('path');
const { imageSize } = require('../../apps/site/dependencies')('image-size');
const {
  DOCS_SRC_DIR,
  getCollectionLanguages,
  getLanguageTag,
  loadLocales,
  readAssetVersion,
  siteConfig,
} = require('./docs-site-config');
const { escapeHtml } = require('./docs-source-utils');
const { renderAhrefsAnalyticsScript } = require('./ahrefs-analytics');
const { renderNextPageHead } = require('./next-page');
const { renderHeroFirstHead } = require('./hero-first');
const { enhanceAlternativesTable } = require('./alternatives-table');
const { renderViewTransitionHeadStyles } = require('./docs-view-transitions');
const { createRenderContext } = require('./docs-components/context');
const { renderFooter: renderSharedFooter } = require('./docs-components/footer');
const { renderPageHero } = require('./docs-components/hero');
const { blogScene } = require('./docs-components/guide-scenes');
const { renderLanding } = require('./docs-components/landing');
const { renderStoreLinks } = require('./docs-components/store-links');
const { renderReading } = require('./docs-components/reading');
const { renderNavigation } = require('./docs-components/navigation');
const { observatoryEdition, observatoryHeader, renderObservatory } = require('./docs-components/observatory');
const { renderContentHubModule } = require('./docs-components/content-hubs');
const { renderBlogWebAppCtaModule } = require('./docs-components/web-app-cta');
const { loadContentHubRegistry } = require('./content-hub-registry');
const { finalizeSiteHtml } = require('./docs-components/finalize-site-html');
const {
  synchronizeJsonLdDates,
  synchronizeVisibleArticleDate,
} = require('./article-date-contract');
const { normalizeCanonicalOrganization } = require('./canonical-organization');
const {
  getPageImageSet,
  getPageResponsiveImages,
  getResponsiveImageData,
  readImageAssetRegistry,
  renderResponsivePicture,
} = require('./image-seo-assets');
const { getPageIllustration } = require('./page-illustrations');
const { getBlogCover, createBlogCoverLookup } = require('./blog-covers');
const { renderTierInlineScript } = require('./experience-tier');
const { LANDING_CSS_HREF } = require('./landing-stylesheet');

const shellTemplate = fs.readFileSync(path.join(DOCS_SRC_DIR, 'templates', 'base.html'), 'utf8');
const DEFAULT_SOCIAL_IMAGE = `${siteConfig.domain}/img/og/noctalia-dreamscape-v2-1200x630.jpg`;
const LEGACY_SOCIAL_IMAGE_PATTERN = /\/img\/og\/noctalia-(?:en|fr|es|de|it)-1200x630\.jpg(?:[?#].*)?$/i;
let imageSeoRegistryCache;
const contentHubRegistryCache = new WeakMap();

function getContentHubRegistry(manifest) {
  if (!manifest || typeof manifest !== 'object') {
    return loadContentHubRegistry({ manifest });
  }
  if (!contentHubRegistryCache.has(manifest)) {
    contentHubRegistryCache.set(manifest, loadContentHubRegistry({ manifest }));
  }
  return contentHubRegistryCache.get(manifest);
}

function loadImageSeoRegistry() {
  if (imageSeoRegistryCache !== undefined) return imageSeoRegistryCache;
  try {
    imageSeoRegistryCache = readImageAssetRegistry();
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
    imageSeoRegistryCache = null;
  }
  return imageSeoRegistryCache;
}

function resolvePageImageContext(entry, meta) {
  const registry = loadImageSeoRegistry();
  const canonicalPath = entry?.locales?.[meta.lang]?.path || meta.currentPath || '';
  if (registry) {
    const page = getPageImageSet(registry, canonicalPath);
    if (page) {
      return {
        registry,
        page,
        images: getPageResponsiveImages(registry, canonicalPath),
        sitewide: false,
      };
    }
  }

  const illustration = getPageIllustration(
    entry?.id,
    meta.lang,
    meta.hero?.title || meta.title
  );
  if (!illustration) return null;
  return {
    registry: illustration.registry,
    page: {
      pageId: entry.id,
      locale: illustration.locale,
      kind: entry.type === 'blogArticle' ? 'article' : 'page',
      images: { editorial: illustration.ref },
    },
    images: { editorial: illustration.image },
    sitewide: true,
  };
}

function renderTemplate(tokens) {
  return Object.entries(tokens).reduce(
    (html, [key, value]) => html.replaceAll(`%%${key}%%`, value == null ? '' : String(value)),
    shellTemplate
  );
}

function absoluteUrl(pagePath) {
  return `${siteConfig.domain}${pagePath}`;
}

function normalizePreferredImageUrl(value) {
  const url = String(value || '').trim();
  if (!url || LEGACY_SOCIAL_IMAGE_PATTERN.test(url)) return DEFAULT_SOCIAL_IMAGE;
  return url.startsWith('/') ? absoluteUrl(url) : url;
}

function localImagePathFromUrl(value) {
  try {
    const url = new URL(normalizePreferredImageUrl(value), siteConfig.domain);
    if (url.origin !== siteConfig.domain) return null;
    const pathname = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    return path.join(DOCS_SRC_DIR, 'static', pathname);
  } catch {
    return null;
  }
}

function resolveImageDimensions(value, fallback = { width: 1200, height: 630 }) {
  const filePath = localImagePathFromUrl(value);
  if (!filePath || !fs.existsSync(filePath)) return fallback;

  try {
    const dimensions = imageSize(fs.readFileSync(filePath));
    if (!dimensions.width || !dimensions.height) return fallback;
    return { width: dimensions.width, height: dimensions.height };
  } catch {
    return fallback;
  }
}

function htmlAttributes(meta) {
  const attrs = [];
  const lang = meta.lang || siteConfig.defaultLanguage;
  attrs.push(` lang="${escapeHtml(getLanguageTag(lang))}"`);

  // Landing pages mark <html> statically so observatory.css never needs
  // html:has(.noctalia-observatory): that selector made every DOM insertion
  // during the intro restyle the whole page (about 2,200 elements each time).
  const htmlClass = [meta.htmlClass, meta.layout === 'landing' ? 'oh-observatory-root' : '',
    observatoryEdition(meta) ? 'ob-page' : '']
    .map((value) => (value || '').trim())
    .filter(Boolean)
    .join(' ');
  if (htmlClass) {
    attrs.push(` class="${escapeHtml(htmlClass)}"`);
  }

  return attrs.join('');
}

function bodyAttributes(meta) {
  const attrs = [];
  if (meta.bodyClass && meta.bodyClass.trim()) {
    attrs.push(` class="${escapeHtml(meta.bodyClass)}"`);
  }
  if (meta.bodyStyle && meta.bodyStyle.trim()) {
    attrs.push(` style="${escapeHtml(meta.bodyStyle)}"`);
  }
  return attrs.join('');
}

function entryLanguages(entry) {
  if (!entry) return [];
  return siteConfig.languages.filter((lang) => Boolean(entry.locales?.[lang]?.path));
}

function renderAlternateLinks(entry) {
  const lines = [];
  if (!entry) return '';

  // hreflang alternates only cover translations that actually exist for this
  // page (partial-coverage languages never fall back to English URLs).
  for (const lang of entryLanguages(entry)) {
    lines.push(
      `    <link rel="alternate" hreflang="${getLanguageTag(lang)}" href="${absoluteUrl(entry.locales[lang].path)}">`
    );
  }

  const englishPath = entry.locales?.[siteConfig.defaultLanguage]?.path;
  // x-default points to the English URL when one exists; pages without an
  // English version omit x-default entirely. Language homes point to the
  // root language selector.
  const xDefaultPath =
    entry.id === 'page.home'
      ? '/'
      : englishPath || null;
  if (xDefaultPath) {
    lines.push(
      `    <link rel="alternate" hreflang="x-default" href="${absoluteUrl(xDefaultPath)}">`
    );
  }

  return lines.join('\n');
}

function renderLocaleAlternates(lang, entry) {
  const available = entry ? entryLanguages(entry) : siteConfig.languages;
  return available
    .filter((candidate) => candidate !== lang)
    .map(
      (candidate) =>
        `    <meta property="og:locale:alternate" content="${siteConfig.localeCodes[candidate]}">`
    )
    .join('\n');
}

function stripHtml(value) {
  return String(value || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripSiteSuffix(title) {
  return String(title || '').replace(/\s*\|\s*Noctalia\s*$/i, '').trim();
}

function estimateWordCount(bodyHtml) {
  return stripHtml(bodyHtml).split(/\s+/).filter(Boolean).length;
}

function estimateReadingTimeMinutes(wordCount) {
  return Math.max(1, Math.ceil(wordCount / 220));
}

function extractFaqEntities(bodyHtml) {
  const entities = [];
  const detailsBlocks = String(bodyHtml || '').match(/<details\b[\s\S]*?<\/details>/gi) || [];

  for (const block of detailsBlocks) {
    const question = stripHtml(block.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i)?.[1] || '');
    const answer = stripHtml(block.replace(/<summary\b[\s\S]*?<\/summary>/i, ''));
    if (!question || !answer) continue;
    entities.push({
      '@type': 'Question',
      name: question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: answer,
      },
    });
  }

  return entities;
}

const locales = loadLocales();

function homeLabel(lang) {
  if (lang === 'fr') return 'Accueil';
  if (lang === 'es') return 'Inicio';
  if (lang === 'de') return 'Startseite';
  if (lang === 'it') return 'Home';
  return 'Home';
}

function buildFallbackBlogJsonLd(meta, entry, bodyHtml) {
  if (meta.layout !== 'blogArticle' || !entry) return [];

  const lang = meta.lang || siteConfig.defaultLanguage;
  const pagePath = entry.locales?.[lang]?.path || meta.currentPath || '/';
  const canonicalUrl = absoluteUrl(pagePath);
  const title = stripSiteSuffix(meta.title);
  const description = meta.description || meta.ogDescription || title;
  const wordCount = estimateWordCount(bodyHtml);
  const imageUrl = normalizePreferredImageUrl(meta.ogImage || meta.twitterImage);
  const imageDimensions = resolveImageDimensions(imageUrl);
  const faqEntities = extractFaqEntities(bodyHtml);

  const blocks = [
    {
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      headline: title,
      description,
      image: {
        '@type': 'ImageObject',
        url: imageUrl,
        width: imageDimensions.width,
        height: imageDimensions.height,
      },
      author: {
        '@type': 'Person',
        '@id': `${siteConfig.domain}/en/about#person`,
        name: meta.author || 'Thanh Chau',
        url: `${siteConfig.domain}/en/about`,
      },
      publisher: {
        '@type': 'Organization',
        '@id': `${siteConfig.domain}/#organization`,
        name: siteConfig.organization.name,
        url: siteConfig.organization.url,
        logo: {
          '@type': 'ImageObject',
          url: siteConfig.organization.logoUrl,
        },
      },
      datePublished: meta.publishedTime,
      dateModified: meta.modifiedTime || meta.publishedTime,
      mainEntityOfPage: {
        '@type': 'WebPage',
        '@id': canonicalUrl,
      },
      inLanguage: lang,
      isAccessibleForFree: true,
      wordCount,
      timeRequired: `PT${estimateReadingTimeMinutes(wordCount)}M`,
      url: canonicalUrl,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      '@id': canonicalUrl,
      url: canonicalUrl,
      name: meta.title,
      description,
      inLanguage: lang,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: homeLabel(lang),
          item: lang === 'en' ? `${siteConfig.domain}/` : `${siteConfig.domain}/${lang}/`,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: locales[lang].explore.articles,
          item: `${siteConfig.domain}/${lang}/blog/`,
        },
        {
          '@type': 'ListItem',
          position: 3,
          name: title,
          item: canonicalUrl,
        },
      ],
    },
  ];

  if (faqEntities.length > 0) {
    blocks.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faqEntities,
    });
  }

  return blocks;
}

function synchronizePreferredImage(blocks, preferredImage) {
  const imageObject = {
    '@type': 'ImageObject',
    url: preferredImage.url,
    width: preferredImage.width,
    height: preferredImage.height,
  };
  const articleImages = Array.isArray(preferredImage.articleImages) && preferredImage.articleImages.length
    ? preferredImage.articleImages.map((image) => ({
        '@type': 'ImageObject',
        url: image.url,
        width: image.width,
        height: image.height,
      }))
    : [{ ...imageObject }];

  function visit(node) {
    if (Array.isArray(node)) {
      for (const child of node) visit(child);
      return;
    }
    if (!node || typeof node !== 'object') return;

    const types = Array.isArray(node['@type']) ? node['@type'] : [node['@type']];
    if (types.some((type) => ['Article', 'BlogPosting', 'NewsArticle'].includes(type))) {
      node.image = articleImages.length === 1 ? { ...articleImages[0] } : articleImages.map((image) => ({ ...image }));
    }
    if (
      !preferredImage.generic &&
      types.some((type) => ['WebPage', 'CollectionPage', 'AboutPage', 'ProfilePage'].includes(type))
    ) {
      node.primaryImageOfPage = { ...imageObject };
    }

    for (const value of Object.values(node)) visit(value);
  }

  for (const block of blocks) visit(block);
  return blocks;
}

function renderJsonLd(meta, entry, bodyHtml, preferredImage = null) {
  const blocks = Array.isArray(meta.jsonLd) ? meta.jsonLd : [];
  const sourceBlocks = blocks.length > 0 ? blocks : buildFallbackBlogJsonLd(meta, entry, bodyHtml);
  const normalizedBlocks = normalizeCanonicalOrganization(sourceBlocks);
  const datedBlocks = synchronizeJsonLdDates(normalizedBlocks, meta);
  if (meta.layout === 'blogArticle') {
    const lang = meta.lang || siteConfig.defaultLanguage;
    for (const block of datedBlocks) {
      if (block?.['@type'] !== 'BreadcrumbList') continue;
      for (const crumb of block.itemListElement || []) {
        if (crumb.item === `${siteConfig.domain}/${lang}/blog/`) crumb.name = locales[lang].explore.articles;
      }
    }
  }
  let synchronizedBlocks = preferredImage
    ? synchronizePreferredImage(datedBlocks, preferredImage)
    : datedBlocks;

  if (preferredImage && !preferredImage.generic) {
    let hasPageImage = false;
    const inspect = (node) => {
      if (Array.isArray(node)) return node.forEach(inspect);
      if (!node || typeof node !== 'object') return;
      if (node.primaryImageOfPage) hasPageImage = true;
      Object.values(node).forEach(inspect);
    };
    inspect(synchronizedBlocks);
    if (!hasPageImage) {
      const lang = meta.lang || siteConfig.defaultLanguage;
      const pagePath = entry?.locales?.[lang]?.path || meta.currentPath || '/';
      synchronizedBlocks = [
        ...synchronizedBlocks,
        {
          '@context': 'https://schema.org',
          '@type': 'WebPage',
          '@id': absoluteUrl(pagePath),
          url: absoluteUrl(pagePath),
          name: meta.title,
          description: meta.description,
          inLanguage: lang,
          primaryImageOfPage: {
            '@type': 'ImageObject',
            url: preferredImage.url,
            width: preferredImage.width,
            height: preferredImage.height,
          },
        },
      ];
    }
  }

  return synchronizedBlocks
    .map((block) => {
      const payload = typeof block === 'string' ? block.trim() : JSON.stringify(block, null, 2);
      return `    <script type="application/ld+json">\n${payload.replace(/</g, '\\u003c')}\n    </script>`;
    })
    .join('\n\n');
}

function renderStyles(meta, assetVersion, entryId = '') {
  const assets = siteConfig.assetPaths;
  const lines = [`    <link rel="stylesheet" href="${assets.stylesCss}?v=${assetVersion}">`];

  if (meta.layout === 'landing') {
    lines.push(`    <link rel="stylesheet" href="${LANDING_CSS_HREF}?v=${assetVersion}">`);
  }

  if (meta.layout === 'blogIndex' || meta.layout === 'blogArticle') {
    lines.push(`    <link rel="stylesheet" href="${assets.blogCss}?v=${assetVersion}">`);
  }

  if (meta.layout === 'blogArticle' && assets.blogArticleCss) {
    lines.push(`    <link rel="stylesheet" href="${assets.blogArticleCss}?v=${assetVersion}">`);
  }

  if (observatoryEdition(meta)) {
    lines.push(`    <link rel="stylesheet" href="/css/observatory/reader.css?v=${assetVersion}">`);
  }

  if (meta.layout === 'blogIndex' && String(meta.mainClass || '').includes('blog-premium')) {
    lines.push(`    <link rel="stylesheet" href="/css/blog-premium.css?v=${assetVersion}">`);
  }

  if (['page.pricing', 'page.alternatives', 'page.ai-dream-interpretation-app'].includes(entryId) ||
      entryId.endsWith('-alternative')) {
    lines.push(`    <link rel="stylesheet" href="/css/compare.css?v=${assetVersion}">`);
  }

  if (entryId === 'page.alternatives') {
    lines.push(
      `    <link rel="stylesheet" href="/css/alternatives-table.css?v=${assetVersion}">`
    );
  }

  return lines.join('\n');
}

function renderHeadScripts(meta) {
  // Landing pages get the synchronous experience-tier detection: it must run
  // before first paint so CSS can gate the animated layers without a flash.
  if (meta.layout === 'landing') {
    return renderTierInlineScript();
  }
  return '';
}

function renderCommonHead(meta, entry, assetVersion, bodyHtml) {
  const lang = meta.lang;
  const pagePath = entry?.locales?.[lang]?.path || meta.currentPath || '/';
  const canonicalUrl = absoluteUrl(pagePath);
  const ogTitle = meta.ogTitle || meta.title;
  const ogDescription = meta.ogDescription || meta.description;
  const ogImage = normalizePreferredImageUrl(meta.ogImage);
  const ogImageDimensions = resolveImageDimensions(ogImage);
  const ogImageAlt = meta.ogImageAlt || ogTitle;
  const twitterTitle = meta.twitterTitle || ogTitle;
  const twitterDescription = meta.twitterDescription || meta.description;
  const twitterImage = normalizePreferredImageUrl(meta.twitterImage || ogImage);
  const twitterImageAlt = meta.twitterImageAlt || ogImageAlt;
  const themeColor = meta.themeColor || '#0a0514';
  const defaultRobots = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';
  const robots =
    meta.robots && /(index|noindex)/i.test(meta.robots) ? meta.robots : defaultRobots;

  const prevNextLines = [];
  if (meta.prevPath) {
    prevNextLines.push(`    <link rel="prev" href="${absoluteUrl(meta.prevPath)}">`);
  }
  if (meta.nextPath) {
    prevNextLines.push(`    <link rel="next" href="${absoluteUrl(meta.nextPath)}">`);
  }

  const preloadLines = [];
  if (meta.preloadImage && meta.layout !== 'blogArticle') {
    const ext = path.extname(meta.preloadImage).toLowerCase();
    const mime = ext === '.webp' ? 'image/webp' : ext === '.png' ? 'image/png' : 'image/jpeg';
    preloadLines.push('    <!-- Preload featured image -->');
    preloadLines.push(
      `    <link rel="preload" href="${meta.preloadImage}" as="image" type="${mime}">`
    );
  }
  if (meta.layout === 'landing') {
    preloadLines.push('    <!-- Preload the homepage LCP background -->');
    preloadLines.push(
      '    <link rel="preload" href="/img/hero/noctalia-observatory-bg.webp" as="image" data-css-background type="image/webp" fetchpriority="high">'
    );
  }

  const articleMetaLines = [];
  if (meta.ogType === 'article' && meta.publishedTime) {
    articleMetaLines.push(
      `    <meta property="article:published_time" content="${escapeHtml(meta.publishedTime)}">`
    );
  }
  if (meta.ogType === 'article' && meta.modifiedTime) {
    articleMetaLines.push(
      `    <meta property="article:modified_time" content="${escapeHtml(meta.modifiedTime)}">`
    );
  }
  if (meta.ogType === 'article' && meta.author) {
    articleMetaLines.push(
      `    <meta property="article:author" content="${escapeHtml(meta.author)}">`
    );
  }

  return [
    '    <meta charset="UTF-8">',
    '    <meta name="viewport" content="width=device-width, initial-scale=1.0">',
    `    <meta name="theme-color" content="${themeColor}">`,
    `    <title>${escapeHtml(meta.title)}</title>`,
    `    <meta name="description" content="${escapeHtml(meta.description)}">`,
    `    <meta name="robots" content="${escapeHtml(robots)}">`,
    `    <link rel="canonical" href="${canonicalUrl}">`,
    renderAlternateLinks(entry),
    '    <link rel="icon" href="/favicon.svg" type="image/svg+xml">',
    '    <link rel="icon" href="/favicon.ico" type="image/x-icon" sizes="64x64 48x48 32x32 16x16">',
    '    <link rel="icon" href="/favicon.png" type="image/png" sizes="192x192">',
    '    <link rel="apple-touch-icon" href="/logo192.png" sizes="192x192">',
    prevNextLines.join('\n'),
    `    <meta property="og:type" content="${escapeHtml(meta.ogType || 'website')}">`,
    `    <meta property="og:title" content="${escapeHtml(ogTitle)}">`,
    `    <meta property="og:description" content="${escapeHtml(ogDescription)}">`,
    `    <meta property="og:url" content="${canonicalUrl}">`,
    `    <meta property="og:image" content="${escapeHtml(ogImage)}">`,
    `    <meta property="og:image:width" content="${ogImageDimensions.width}">`,
    `    <meta property="og:image:height" content="${ogImageDimensions.height}">`,
    `    <meta property="og:image:alt" content="${escapeHtml(ogImageAlt)}">`,
    `    <meta property="og:locale" content="${siteConfig.localeCodes[lang]}">`,
    renderLocaleAlternates(lang, entry),
    '    <meta property="og:site_name" content="Noctalia">',
    articleMetaLines.join('\n'),
    `    <meta name="twitter:card" content="${escapeHtml(meta.twitterCard || 'summary_large_image')}">`,
    `    <meta name="twitter:site" content="${escapeHtml(siteConfig.organization.twitterHandle)}">`,
    `    <meta name="twitter:title" content="${escapeHtml(twitterTitle)}">`,
    `    <meta name="twitter:description" content="${escapeHtml(twitterDescription)}">`,
    `    <meta name="twitter:image" content="${escapeHtml(twitterImage)}">`,
    `    <meta name="twitter:image:alt" content="${escapeHtml(twitterImageAlt)}">`,
    renderNextPageHead(lang),
    meta.layout === 'blogIndex' ? renderHeroFirstHead() : '',
    // The styles use font-display: swap. Preloading all three faces would
    // compete with the blocking styles and the first visible image.
    renderHeadScripts(meta),
    renderStyles(meta, assetVersion, entry?.id),
    preloadLines.join('\n'),
    meta.layout === 'landing'
      ? `    <link rel="modulepreload" href="${siteConfig.assetPaths.experienceJs}?v=${assetVersion}">`
      : '',
    renderAhrefsAnalyticsScript(),
    renderViewTransitionHeadStyles(),
    renderJsonLd(meta, entry, bodyHtml, {
      url: ogImage,
      width: ogImageDimensions.width,
      height: ogImageDimensions.height,
      generic: ogImage === DEFAULT_SOCIAL_IMAGE,
      articleImages: meta.structuredArticleImages,
    }),
  ]
    .filter(Boolean)
    .join('\n');
}

function renderBeforeBody(meta) {
  if (observatoryEdition(meta)) return '';
  // Landing pages paint their own opaque ground (observatory.css), which fully
  // covers the shared aurora and orbs; rendering them would only keep two
  // infinite, invisible animations repainting every frame.
  if (meta.layout === 'blogIndex' || meta.layout === 'blogArticle') {
    return [
      '    <div class="aurora-bg"></div>',
      '    <div class="orb w-[70vw] h-[70vw] md:w-[40rem] md:h-[40rem] bg-purple-900/30 top-0 left-0"></div>',
      '    <div class="orb w-[90vw] h-[90vw] md:w-[50rem] md:h-[50rem] bg-blue-900/20 bottom-0 right-0"></div>',
    ].join('\n');
  }

  return '';
}

function renderContent(meta, bodyHtml, heroHtml = '') {
  if (meta.layout === 'landing') {
    return bodyHtml;
  }

  const classAttr = meta.mainClass ? ` class="${escapeHtml(meta.mainClass)}"` : '';
  const observatory = observatoryEdition(meta) ? ' id="observatory"' : '';
  // The closing fade must arrive with the end of the page (reading.css).
  const nightfall = observatory ? '      <div class="ob-nightfall" aria-hidden="true"></div>' : '';
  const sections = [heroHtml, bodyHtml, nightfall].filter(Boolean).join('\n');
  return `    <main${classAttr}${observatory}>\n${sections}\n    </main>`;
}

function renderScripts(meta, assetVersion) {
  const assets = siteConfig.assetPaths;
  const lines = [
    `    <script src="${assets.siteShellJs}?v=${assetVersion}" defer></script>`,
    `    <script src="${assets.languageDropdownJs}?v=${assetVersion}" defer></script>`,
    `    <script src="${assets.mobileMenuJs}?v=${assetVersion}" defer></script>`,
  ];

  if (meta.layout === 'landing') {
    lines.push(
      [
        '    <script',
        '      type="module"',
        `      src="${assets.experienceJs}?v=${assetVersion}"`,
        '      data-animation-module="experience"',
        '    ></script>',
      ].join('\n')
    );
  }

  if (meta.layout === 'blogIndex' && String(meta.mainClass || '').includes('blog-premium')) {
    lines.push(
      [
        '    <script',
        '      type="module"',
        `      src="/js/blog-premium.js?v=${assetVersion}"`,
        '    ></script>',
      ].join('\n')
    );
  }

  if (meta.layout === 'blogArticle') {
    lines.push(observatoryEdition(meta)
      ? `    <script type="module" src="/js/experience/observatory.js?v=${assetVersion}"></script>`
      : `    <script src="${assets.blogArticleJs}?v=${assetVersion}" defer></script>`);
  }

  return lines.join('\n');
}

function upsertHtmlAttribute(tag, name, value) {
  const escaped = escapeHtml(value);
  const pattern = new RegExp(`\\b${name}=(['"])[\\s\\S]*?\\1`, 'i');
  if (pattern.test(tag)) return tag.replace(pattern, `${name}="${escaped}"`);
  return tag.replace(/>$/, ` ${name}="${escaped}">`);
}

function appendStyleProperty(tag, name, value) {
  const current = tag.match(/\bstyle=(['"])([\s\S]*?)\1/i)?.[2]?.trim() || '';
  const prefix = current ? `${current.replace(/;?$/, ';')} ` : '';
  return upsertHtmlAttribute(tag, 'style', `${prefix}${name}: ${value};`);
}

function removeHtmlAttribute(tag, name) {
  return tag.replace(new RegExp(`\\s+${name}=(['"])[\\s\\S]*?\\1`, 'i'), '');
}

function responsiveBlogImageSrcset(src, format = 'webp') {
  if (!/\/img\/blog\/[^"']+\.webp$/i.test(src)) return null;
  const fileName = path.basename(src).replace(/-(?:480|600|800|1200)w(?=\.webp$)/i, '');
  const stem = fileName.replace(/\.webp$/i, '');
  const variants = [480, 800, 1200].map((width) => ({
    width,
    sourcePath: path.join(DOCS_SRC_DIR, 'static', 'img', 'blog', `${stem}-${width}w.${format}`),
    url: src.replace(/[^/]+$/, `${stem}-${width}w.${format}`),
  }));
  if (!variants.every((variant) => fs.existsSync(variant.sourcePath))) return null;
  return variants.map((variant) => `${variant.url} ${variant.width}w`).join(', ');
}

// AVIF siblings come from scripts/generate-blog-responsive-images.js.
function responsiveBlogAvifSrcset(src) {
  return responsiveBlogImageSrcset(src) ? responsiveBlogImageSrcset(src, 'avif') : null;
}

function imageStem(value) {
  const pathname = String(value || '').split(/[?#]/, 1)[0];
  return path
    .basename(pathname)
    .replace(/-(?:480|600|800|1200)w(?=\.(?:avif|webp|png|jpe?g)$)/i, '')
    .replace(/\.(?:avif|webp|png|jpe?g)$/i, '');
}

function imageAltFromTag(tag, fallback) {
  return tag.match(/\balt=(['"])([\s\S]*?)\1/i)?.[2] || fallback || '';
}

function addFigureRole(figureTag, role) {
  return upsertHtmlAttribute(figureTag, 'data-image-seo-role', role);
}

function renderArticlePicture({ src, srcset, avifSrcset, alt, width, height, role = 'editorial' }) {
  const sizes = role === 'editorial'
    ? '100vw'
    : '(max-width: 768px) 100vw, 920px';
  const loading = role === 'editorial' ? '' : ' loading="lazy"';
  const priority = role === 'editorial' ? ' fetchpriority="high"' : '';
  const avifSource = srcset && avifSrcset
    ? `\n                        <source type="image/avif" srcset="${escapeHtml(avifSrcset)}" sizes="${sizes}">`
    : '';
  const source = srcset
    ? `${avifSource}\n                        <source type="image/webp" srcset="${escapeHtml(srcset)}" sizes="${sizes}">`
    : '';
  const imgSrcset = srcset ? ` srcset="${escapeHtml(srcset)}"` : '';

  return `<picture>${source}
                        <img src="${escapeHtml(src)}"${imgSrcset} sizes="${sizes}" width="${width}" height="${height}" alt="${escapeHtml(alt)}"${loading}${priority} decoding="async">
                    </picture>`;
}

function educationalFigureMarkup(imageContext) {
  const imageRef = imageContext.page.images.educational;
  const image = imageContext.images.educational;
  const captionId = `image-caption-${String(image.assetId).replace(/[^a-z0-9]+/gi, '-')}`;
  const picture = renderResponsivePicture(imageContext.registry, imageRef, {
    figure: false,
    priority: false,
    sizes: '(max-width: 640px) calc(100vw - 2.5rem), 760px',
    mobileSizes: '(max-width: 640px) calc(100vw - 2.5rem), 640px',
    describedBy: captionId,
  });
  return `<figure class="seo-image seo-image--educational" data-image-seo-role="educational" data-image-asset-id="${escapeHtml(image.assetId)}">
                    ${picture}
                    <figcaption id="${escapeHtml(captionId)}">${escapeHtml(image.caption)}</figcaption>
                </figure>`;
}

function insertEducationalImage(bodyHtml, imageContext) {
  if (!imageContext?.images?.educational) return bodyHtml;
  const figure = educationalFigureMarkup(imageContext);
  const targetId = imageContext.page.insertBefore;
  const headingPattern = new RegExp(`(<h2\\b[^>]*\\bid=(['"])${targetId}\\2[^>]*>)`, 'i');
  if (headingPattern.test(bodyHtml)) {
    return bodyHtml.replace(headingPattern, `${figure}\n$1`);
  }

  const articleEnd = bodyHtml.lastIndexOf('</article>');
  if (articleEnd >= 0) {
    return `${bodyHtml.slice(0, articleEnd)}${figure}\n${bodyHtml.slice(articleEnd)}`;
  }
  return `${bodyHtml}\n${figure}`;
}

function visibleArticleImageUrl(bodyHtml) {
  const source = String(bodyHtml || '')
    .match(/<figure\b[^>]*>[\s\S]*?<img\b[^>]*\bsrc=(['"])([^"']+)\1/i)?.[2] || '';
  if (!source) return '';
  try {
    const url = new URL(source, siteConfig.domain);
    return url.origin === siteConfig.domain ? `${siteConfig.domain}${url.pathname}` : url.href;
  } catch {
    return '';
  }
}

function appendHtmlClass(openTag, className) {
  return String(openTag || '').replace(
    /\bclass=(['"])([^"']*)\1/i,
    (_match, quote, classes) => `class=${quote}${classes} ${className}${quote}`
  );
}

function renderArticleHeroCopy(inner) {
  const source = String(inner || '');
  const metaAndHeading = source.match(
    /(<div\b[^>]*\bclass=(['"])[^"']*\bflex\b[^"']*\2[^>]*>)([\s\S]*?)(<\/div>\s*)(<h1\b[^>]*>[\s\S]*?<\/h1>)/i
  );
  if (!metaAndHeading) return source;

  const [block, metaOpen, , metaContent, , heading] = metaAndHeading;
  const items = [...metaContent.matchAll(/<(span|a)\b[^>]*>[\s\S]*?<\/\1>/gi)]
    .map((match) => match[0]);
  const separatorIndex = items.findIndex((item) => /\baria-hidden=(['"])true\1/i.test(item));
  const detailIndex = separatorIndex >= 0
    ? separatorIndex + 1
    : items.findIndex((item) => /\bclass=(['"])[^"']*\btext-sm\b/i.test(item));
  if (items.length === 0 || detailIndex < 0) {
    return source.replace(block, `<div class="article-hero-copy">\n${block}\n</div>`);
  }

  const taxonomyItems = items
    .slice(0, separatorIndex >= 0 ? separatorIndex : detailIndex)
    .map((item) => item.replace(
      /(<a\b[^>]*>\s*)(?:Topic|Tema|Thema|Thématique|Sujet|Argomento)\s*:\s*/i,
      '$1'
    ));
  const detailItems = items.slice(detailIndex);
  const taxonomyOpen = appendHtmlClass(metaOpen, 'article-hero-taxonomy');
  const replacement = [
    '<div class="article-hero-copy">',
    `${taxonomyOpen}${taxonomyItems.join('')}</div>`,
    heading,
    `<div class="article-hero-details">${detailItems.join('')}</div>`,
    '</div>',
  ].join('\n');
  return source.replace(block, replacement);
}

function moveEditorialFigureIntoArticleHeader(bodyHtml) {
  const source = String(bodyHtml || '');
  const figurePattern = /<figure\b[^>]*\bdata-image-seo-role=(['"])editorial\1[^>]*>[\s\S]*?<\/figure>/i;
  const figure = source.match(figurePattern)?.[0];
  if (!figure) return source;

  const headerOpen = source.match(/<header\b[^>]*>/i)?.[0];
  if (!headerOpen) return source;

  const withoutFigure = source.replace(figurePattern, '');
  const promotedHeader = upsertHtmlAttribute(headerOpen, 'data-image-seo-hero', 'true');
  const moved = withoutFigure.replace(headerOpen, `${promotedHeader}\n${figure}`);
  return moved.replace(
    /(<header\b[^>]*\bdata-image-seo-hero=(['"])true\2[^>]*>)([\s\S]*?)(<\/header>)/i,
    (block, open, _quote, inner, close) => {
      if (/\bclass=(['"])[^"']*\barticle-hero-copy\b/i.test(inner)) return block;
      const wrapped = renderArticleHeroCopy(inner);
      return `${open}${wrapped}${close}`;
    }
  );
}

function editorialHeroFigureMarkup(imageContext) {
  const imageRef = imageContext?.page?.images?.editorial;
  const image = imageContext?.images?.editorial;
  if (!imageRef || !image) return '';
  const picture = renderResponsivePicture(imageContext.registry, imageRef, {
    figure: false,
    priority: true,
    sizes: '100vw',
    mobileSizes: '100vw',
  });
  const mobilePosition = imageRef.mobileAspect
    ? imageContext.registry.assets[imageRef.assetId]?.aspects?.[imageRef.mobileAspect]?.position
    : null;
  const style = mobilePosition
    ? ` style="--article-hero-mobile-position: ${mobilePosition.x}% ${mobilePosition.y}%;"`
    : '';
  return `<figure class="seo-image seo-image--editorial" data-image-seo-role="editorial" data-image-asset-id="${escapeHtml(image.assetId)}"${style}>
                    ${picture}
                    <figcaption>${escapeHtml(image.caption)}</figcaption>
                </figure>`;
}

function ensureEditorialArticleHero(bodyHtml, imageContext) {
  if (!imageContext?.sitewide || !imageContext?.images?.editorial) return bodyHtml;
  if (/data-image-seo-role=(['"])editorial\1/i.test(bodyHtml)) return bodyHtml;
  const figure = editorialHeroFigureMarkup(imageContext);
  if (!figure) return bodyHtml;
  return moveEditorialFigureIntoArticleHeader(`${figure}\n${bodyHtml}`);
}

function promoteManagedContentHero(bodyHtml, meta, imageContext) {
  if (!imageContext?.sitewide || meta.hero || meta.layout === 'blogArticle') return bodyHtml;
  const source = String(bodyHtml || '');
  const leadPattern = /^\s*(<h1\b[^>]*>[\s\S]*?<\/h1>)(\s*<p\b[^>]*>[\s\S]*?<\/p>)?(\s*<p\b[^>]*>[\s\S]*?<\/p>)?/i;
  const lead = source.match(leadPattern)?.[0];
  if (!lead) return source;
  const imageRef = imageContext.page.images.editorial;
  const image = imageContext.images.editorial;
  const picture = renderResponsivePicture(imageContext.registry, imageRef, {
    figure: false,
    priority: true,
    sizes: '100vw',
    mobileSizes: '100vw',
  });
  const hero = `<section class="page-hero page-hero-illustrated px-6 pb-16 pt-32 text-center" data-image-seo-hero="true">
        <figure class="page-hero-illustration" data-image-seo-role="editorial" data-image-asset-id="${escapeHtml(image.assetId)}">
            ${picture}
            <figcaption>${escapeHtml(image.caption)}</figcaption>
        </figure>
        <div class="page-hero-copy mx-auto max-w-5xl">
${lead.trim()}
        </div>
    </section>`;
  return `${hero}\n${source.slice(lead.length)}`;
}

function optimizeBlogArticleImages(bodyHtml, meta, imageContext = null, cover = null) {
  const visibleFigureImage = visibleArticleImageUrl(bodyHtml);
  const sourceImage = meta.preloadImage || (cover && visibleFigureImage) || meta.ogImage || visibleFigureImage;
  const normalizedSource = (() => {
    try {
      return new URL(sourceImage, siteConfig.domain).pathname;
    } catch {
      return sourceImage;
    }
  })();
  const sourceStem = imageStem(normalizedSource);
  if (!sourceStem) return bodyHtml;

  let transformed = false;

  const optimizedBody = String(bodyHtml || '').replace(/(<figure\b[^>]*>)([\s\S]*?)(<\/figure>)/gi, (block, open, inner, close) => {
    if (transformed) return block;
    const imgTag = inner.match(/<img\b[^>]*>/i)?.[0];
    const imageSrc = imgTag?.match(/\bsrc=(['"])([^"']+)\1/i)?.[2];
    if (!imgTag || imageStem(imageSrc) !== sourceStem) return block;

    transformed = true;
    const caption = inner.match(/<figcaption\b[\s\S]*?<\/figcaption>/i)?.[0] || '';
    const editorial = imageContext?.images?.editorial;
    const editorialRef = imageContext?.page?.images?.editorial;
    const picture = editorial
      ? renderResponsivePicture(imageContext.registry, editorialRef, {
          figure: false,
          priority: true,
          sizes: '100vw',
        })
      : renderArticlePicture(cover || {
          src: normalizedSource,
          srcset: responsiveBlogImageSrcset(normalizedSource),
          avifSrcset: responsiveBlogAvifSrcset(normalizedSource),
          alt: imageAltFromTag(imgTag, meta.ogImageAlt || meta.title),
          ...resolveImageDimensions(normalizedSource, { width: 1200, height: 675 }),
        });
    const editorialCaption = editorial?.caption
      ? `<figcaption>${escapeHtml(editorial.caption)}</figcaption>`
      : caption;
    const assetId = editorial?.assetId
      ? ` data-image-asset-id="${escapeHtml(editorial.assetId)}"`
      : '';
    let figureOpen = addFigureRole(open, 'editorial').replace(/>$/, `${assetId}>`);
    const mobilePosition = editorialRef?.mobileAspect
      ? imageContext.registry.assets[editorialRef.assetId]?.aspects?.[editorialRef.mobileAspect]?.position
      : null;
    if (mobilePosition) {
      figureOpen = appendStyleProperty(
        figureOpen,
        '--article-hero-mobile-position',
        `${mobilePosition.x}% ${mobilePosition.y}%`
      );
    }
    return `${figureOpen}\n                    ${picture}${editorialCaption ? `\n                    ${editorialCaption}` : ''}\n                ${close}`;
  });

  if (cover && !transformed) throw new Error(`Missing original cover figure for ${meta.pageId} (${meta.lang})`);
  return transformed
    ? moveEditorialFigureIntoArticleHeader(optimizedBody)
    : optimizedBody;
}

function protectMailtoLinksFromCloudflareObfuscation(bodyHtml) {
  const source = String(bodyHtml || '');
  return source.replace(
    /<a\b[^>]*\bhref=(['"])mailto:[^"']+\1[^>]*>[\s\S]*?<\/a>/gi,
    (anchor, _quote, offset) => {
      const before = source.slice(0, offset).trimEnd();
      const after = source.slice(offset + anchor.length).trimStart();
      if (before.endsWith('<!--email_off-->') && after.startsWith('<!--/email_off-->')) {
        return anchor;
      }
      return `<!--email_off-->${anchor}<!--/email_off-->`;
    }
  );
}

function optimizeBlogIndexImages(bodyHtml, lookupCover) {
  let cover;
  return String(bodyHtml || '').replace(/<\/?a\b[^>]*>|<img\b[^>]*>/gi, (tag) => {
    if (!/^<img\b/i.test(tag)) {
      const href = tag.match(/\bhref=(['"])([^"']+)\1/i)?.[2];
      cover = href && lookupCover?.(href);
      return tag;
    }
    const src = tag.match(/\bsrc=(['"])([^"']+)\1/i)?.[2];
    if (!cover && (!src || !/\/img\/blog\//i.test(src) || /^https?:/i.test(src))) return tag;

    let next = tag;
    if (cover) {
      next = upsertHtmlAttribute(next, 'src', cover.src);
      next = upsertHtmlAttribute(next, 'alt', cover.alt);
    }
    next = upsertHtmlAttribute(next, 'loading', 'lazy');
    next = upsertHtmlAttribute(next, 'decoding', 'async');
    next = upsertHtmlAttribute(next, 'width', String(cover?.width ?? 800));
    next = upsertHtmlAttribute(next, 'height', String(cover?.height ?? 450));
    next = upsertHtmlAttribute(
      next,
      'sizes',
      '(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw'
    );

    const srcset = cover?.srcset || responsiveBlogImageSrcset(src);
    if (srcset) next = upsertHtmlAttribute(next, 'srcset', srcset);

    next = removeHtmlAttribute(next, 'fetchpriority');
    const avifSrcset = cover?.avifSrcset || responsiveBlogAvifSrcset(src);
    if (!avifSrcset) return next;
    // display: contents keeps the card layout that targets the bare <img>.
    const sizes = next.match(/\bsizes=(['"])([^"']+)\1/i)?.[2] || '';
    return `<picture style="display: contents"><source type="image/avif" srcset="${escapeHtml(avifSrcset)}"${sizes ? ` sizes="${escapeHtml(sizes)}"` : ''}>${next}</picture>`;
  });
}

function renderMethodologyCounts(html, context, registry) {
  const symbolLanguages = getCollectionLanguages('symbols');
  const names = new Intl.DisplayNames(context.lang, { type: 'language' });
  const languageList = new Intl.ListFormat(context.lang).format(
    symbolLanguages.map(lang => names.of(getLanguageTag(lang)))
  );
  // The blog manifest gives articles and topic hubs the same layout.
  // Count their published translations directly, excluding the blog index.
  const blog = Object.values(context.manifest.collections.blog.entries)
    .filter(entry => entry.type === 'blogArticle');
  const hubs = blog.filter(entry => registry.getHubByPageId(entry.id));
  const pages = blog.flatMap(entry => Object.values(entry.locales)).filter(locale => locale.path);
  return html
    .replaceAll('{symbolLanguageCount}', String(symbolLanguages.length))
    .replaceAll('{symbolLanguages}', escapeHtml(languageList))
    .replaceAll('{articleCount}', String(blog.length - hubs.length))
    .replaceAll('{blogHubCount}', String(hubs.length))
    .replaceAll('{blogLanguageCount}', String(getCollectionLanguages('blog').length))
    .replaceAll('{blogPageCount}', String(pages.length));
}

function renderManagedPage({
  manifest,
  entryId,
  meta,
  bodyHtml,
  entryOverride = null,
  contentHubRegistry = null,
}) {
  const assetVersion = readAssetVersion();
  const context = createRenderContext({ manifest, entryId, meta, entryOverride });
  const entry = context.entry;
  const imageContext = resolvePageImageContext(entry, meta);
  const editorial = imageContext?.images?.editorial;
  const cover = getBlogCover(entryId, context.lang);
  const primaryImage = editorial || cover;
  const structuredArticleImages = editorial && imageContext.page.kind === 'article'
    ? ['1x1', '4x3', '16x9']
      .filter((aspect) => imageContext.registry.assets[
        imageContext.page.images.editorial.assetId
      ]?.aspects?.[aspect])
      .map((aspect) => {
        const image = getResponsiveImageData(
          imageContext.registry,
          imageContext.page.images.editorial.assetId,
          aspect
        );
        return { url: absoluteUrl(image.src), width: image.width, height: image.height };
      })
    : null;
  const visibleEditorialUrl = meta.layout === 'blogArticle' && meta.ogType === 'article'
    ? visibleArticleImageUrl(bodyHtml)
    : '';
  const renderMeta = primaryImage
    ? {
        ...meta,
        ogImage: absoluteUrl(primaryImage.src),
        ogImageAlt: primaryImage.alt,
        twitterImage: absoluteUrl(primaryImage.src),
        twitterImageAlt: primaryImage.alt,
        structuredArticleImages,
      }
    : visibleEditorialUrl
      ? {
          ...meta,
          ogImage: visibleEditorialUrl,
          twitterImage: visibleEditorialUrl,
        }
      : meta;
  const edition = observatoryEdition(renderMeta);
  const header = edition ? observatoryHeader(renderMeta) : null;
  const navHtml = renderNavigation(context, header?.actions);
  let renderedBodyHtml = synchronizeVisibleArticleDate(bodyHtml, renderMeta);
  renderedBodyHtml = renderedBodyHtml.replaceAll('<!-- page:stores -->', () => renderStoreLinks(context.lang));
  if (renderMeta.layout === 'landing') renderedBodyHtml = renderLanding(renderedBodyHtml, context);
  renderedBodyHtml = protectMailtoLinksFromCloudflareObfuscation(renderedBodyHtml);
  if (renderMeta.layout === 'blogIndex') {
    renderedBodyHtml = optimizeBlogIndexImages(renderedBodyHtml, createBlogCoverLookup(context))
      .replace('<!-- blog-scene -->', blogScene);
  }
  if (renderMeta.layout === 'blogArticle') {
    renderedBodyHtml = renderedBodyHtml.replace(/<nav\b[^>]*aria-label="Breadcrumb"[^>]*>[\s\S]*?<\/nav>/i,
      nav => nav.replace(/(<a\b[^>]*href="\/[^/]+\/blog\/"[^>]*>\s*(?:<span[^>]*>)?)[^<]+/i,
        (_, start) => start + escapeHtml(context.locale.explore.articles)));
    renderedBodyHtml = optimizeBlogArticleImages(renderedBodyHtml, renderMeta, imageContext, cover);
    renderedBodyHtml = ensureEditorialArticleHero(renderedBodyHtml, imageContext);
    renderedBodyHtml = insertEducationalImage(renderedBodyHtml, imageContext);
    renderedBodyHtml = renderBlogWebAppCtaModule({
      bodyHtml: renderedBodyHtml,
      lang: context.lang,
      locale: context.locale,
      pageId: entryId,
      pagePath: context.entry?.locales?.[context.lang]?.path,
    });
  } else {
    renderedBodyHtml = promoteManagedContentHero(renderedBodyHtml, renderMeta, imageContext);
  }
  if (entryId === 'page.alternatives') {
    renderedBodyHtml = enhanceAlternativesTable(renderedBodyHtml, {
      lang: context.lang,
      languageTag: getLanguageTag(context.lang),
      locale: context.locale,
    });
  }

  const headHtml = renderCommonHead(renderMeta, entry, assetVersion, renderedBodyHtml);
  const registry = contentHubRegistry || getContentHubRegistry(manifest);
  const renderedContentBodyHtml = renderContentHubModule({
    bodyHtml: renderedBodyHtml,
    pageId: entryId,
    lang: context.lang,
    locale: context.locale,
    registry,
    currentPath: entry?.locales?.[context.lang]?.path || renderMeta.currentPath,
  });

  let html = renderTemplate({
    HTML_ATTRS: htmlAttributes(renderMeta),
    BODY_ATTRS: bodyAttributes(renderMeta),
    HEAD_HTML: headHtml,
    BEFORE_BODY_HTML: renderBeforeBody(renderMeta),
    NAV_HTML: header ? `${navHtml}\n${header.writer}` : navHtml,
    CONTENT_HTML: renderContent(
      renderMeta,
      edition ? renderObservatory(renderedContentBodyHtml, context, assetVersion)
        : renderReading(renderedContentBodyHtml, context),
      renderPageHero(context, imageContext)
    ),
    FOOTER_HTML: renderSharedFooter(context),
    SCRIPTS_HTML: renderScripts(renderMeta, assetVersion),
  });

  // Resolve the same count in the page copy, metadata and embedded FAQ.
  // Category pages and dated snapshots are not live dictionary entries.
  if (html.includes('{symbolCount}')) {
    const count = Object.values(manifest.collections.symbols.entries)
      .filter(item => item.type === 'symbol' && item.locales[context.lang]?.path).length;
    html = html.replaceAll('{symbolCount}', String(count));
  }
  if (entryId === 'page.dream-content-methodology') {
    html = renderMethodologyCounts(html, context, registry);
  }
  return finalizeSiteHtml(html);
}

module.exports = {
  insertEducationalImage,
  moveEditorialFigureIntoArticleHeader,
  normalizeCanonicalOrganization,
  optimizeBlogIndexImages,
  optimizeBlogArticleImages,
  protectMailtoLinksFromCloudflareObfuscation,
  renderAlternateLinks,
  renderLocaleAlternates,
  renderManagedPage,
  renderJsonLd,
  resolvePageImageContext,
  responsiveBlogImageSrcset,
  synchronizePreferredImage,
};
