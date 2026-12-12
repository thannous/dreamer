#!/usr/bin/env node


'use strict';

const fs = require('fs');
const path = require('path');
const { DOCS_DIR, ROOT_DIR, getCollectionLanguages, siteConfig } = require('./lib/docs-site-config');
const { MAX_OUTPUT_BYTES } = require('./optimize-homepage-hero');
const { readMedia, mediaUrl, mediaRelativePath, sha256 } = require('./lib/site-media');
const { library } = require('../docs-src/config/symbol-atlas-six-assets.json');
const media = readMedia(ROOT_DIR);
const heroUrl = mediaUrl(media, '/img/hero/noctalia-observatory-bg.webp');

const HERO_PATH = path.join(DOCS_DIR, 'img', 'hero', 'noctalia-observatory-bg.webp');
const OBSERVATORY_CSS_PATH = path.join(DOCS_DIR, 'css', 'observatory.css');
const BLOG_ARTICLE_CSS_PATH = path.join(DOCS_DIR, 'css', 'blog-article.css');
const BLOG_PREMIUM_CSS_PATH = path.join(DOCS_DIR, 'css', 'blog-premium.css');

function checkBlogPremiumHeroCss(cssPath = BLOG_PREMIUM_CSS_PATH) {
  const errors = [];

  if (!fs.existsSync(cssPath)) {
    errors.push('[blog index LCP] missing blog-premium.css');
    return errors;
  }

  const css = fs.readFileSync(cssPath, 'utf8');
  if (css.includes('noctalia-observatory-bg.')) {
    errors.push('[blog index LCP] blog-premium.css must not request the old observatory background');
  }

  return errors;
}

function parseAttributes(tag) {
  const attributes = {};
  for (const match of tag.matchAll(/([:\w-]+)(?:=(['"])(.*?)\2)?/g)) {
    attributes[match[1].toLowerCase()] = match[3] ?? '';
  }
  return attributes;
}

function checkBlogIndexHero(html, lang, docsDir = DOCS_DIR) {
  const label = `[blog index LCP] /${lang}/blog/`;
  const header = html.match(/<header\b[^>]*\bblog-premium-hero\b[^>]*>([\s\S]*?)<\/header>/i)?.[1];
  const picture = header?.match(/<picture\b[^>]*>([\s\S]*?)<\/picture>/i)?.[1] || '';
  const sources = (picture.match(/<source\b[^>]*>/gi) || []).map(parseAttributes);
  const image = parseAttributes(picture.match(/<img\b[^>]*>/i)?.[0] || '');
  const priority = (html.match(/<img\b[^>]*>/gi) || []).map(parseAttributes).filter(img => img.fetchpriority === 'high');
  if (sources.length !== 3 || image.fetchpriority !== 'high' || image.loading !== 'eager' || priority.length !== 1 ||
      image.src !== mediaUrl(media, library.hero.webp[800]) || !image.width || !image.height) {
    return [`${label} expected one responsive, eager, high-priority library illustration with dimensions`];
  }

  // Source order matters: a landscape AVIF must never win over the mobile painting.
  const errors = [];
  for (const [i, source] of [...sources, image].entries()) {
    const portrait = i < 2;
    const format = i % 2 ? 'webp' : 'avif';
    const files = (portrait ? library.portrait : library.hero)[format];
    const variants = Object.entries(files).map(([width, file]) => `${mediaUrl(media, file)} ${width}w`);
    if (source.sizes !== '100vw' || (i < 3 && source.type !== 'image/' + format) ||
        (portrait ? !source.media?.includes('max-width') || source.media !== sources[0].media : source.media) ||
        source.srcset?.split(/\s*,\s*/).join(',') !== variants.join(',')) {
      errors.push(`${label} invalid ${portrait ? 'portrait' : 'landscape'} ${format} source`);
    }
    for (const file of Object.values(files)) {
      const size = fs.statSync(path.join(docsDir, file), { throwIfNoEntry: false })?.size;
      if (!size || size > MAX_OUTPUT_BYTES) errors.push(`${label} missing or oversized rendition ${file}`);
    }
  }
  return errors;
}

function checkBlogIndexImages(html, lang, docsDir = DOCS_DIR) {
  const errors = [];
  const base = new URL(`/${lang}/blog/`, siteConfig.domain);
  const label = `[blog index images] ${base.pathname}`;
  const coverByPage = new Map();
  const pageByCover = new Map();
  let count = 0;
  for (const [, attrs, body] of html.matchAll(/<article\b([^>]*)>([\s\S]*?)<\/article>/gi)) {
    if (!/(?:^|\s)(?:blog-carousel-card|article-card)(?:\s|$)/.test(parseAttributes(attrs).class)) continue;
    count += 1;
    const href = parseAttributes(body.match(/<a\b[^>]*>/i)?.[0] || '').href;
    const images = body.match(/<img\b[^>]*>/gi) || [];
    if (!href || images.length !== 1) {
      errors.push(`${label} card ${count} needs a link and one cover image`);
      continue;
    }
    const page = new URL(href, base).pathname.replace(/\.html$/, '');
    const image = parseAttributes(images[0]);
    if (!image.width || !image.height) errors.push(`${label} ${page} lacks dimensions`);
    if (image.loading !== 'lazy' || image.fetchpriority === 'high') {
      errors.push(`${label} covers must stay lazy without high priority (${page})`);
    }
    if (!image.src) errors.push(`${label} ${page} lacks a fallback src`);
    const avif = (body.match(/<source\b[^>]*>/gi) || [])
      .map(parseAttributes).find(source => source.type === 'image/avif');
    // Compare bytes in each format separately: a stale AVIF can hide a correct fallback.
    for (const [format, source] of [['webp', image], ['avif', avif]]) {
      const sample = source?.srcset?.match(/(?:^|,)\s*([^,\s]+)\s+800w\s*(?=,|$)/i)?.[1];
      if (!sample || !source.sizes) {
        errors.push(`${label} ${page} needs a responsive ${format} cover with sizes and an 800w variant`);
        continue;
      }
      const url = new URL(sample, base);
      const file = url.origin === base.origin ? url.pathname.slice(1) : mediaRelativePath(media, url.href);
      if (!file?.endsWith('.' + format) || !fs.existsSync(path.join(docsDir, file))) {
        errors.push(`${label} ${page} has no local 800w ${format} for ${sample}`);
        continue;
      }
      const hash = sha256(fs.readFileSync(path.join(docsDir, file)));
      const key = `${format}:${page}`;
      if (pageByCover.has(hash) && pageByCover.get(hash) !== page) {
        errors.push(`${label} ${page} shares its cover with ${pageByCover.get(hash)} (${format})`);
      }
      if (coverByPage.has(key) && coverByPage.get(key) !== hash) {
        errors.push(`${label} ${page} has inconsistent covers (${format})`);
      }
      pageByCover.set(hash, page);
      coverByPage.set(key, hash);
    }
  }
  if (!count) errors.push(`${label} no blog cards found`);
  return errors;
}

function checkWebPerformanceContract() {
  const errors = [];

  if (!fs.existsSync(HERO_PATH)) {
    errors.push('[homepage LCP] missing optimized WebP hero');
  } else if (fs.statSync(HERO_PATH).size > MAX_OUTPUT_BYTES) {
    errors.push(
      `[homepage LCP] optimized hero is ${fs.statSync(HERO_PATH).size} bytes; maximum is ${MAX_OUTPUT_BYTES}`
    );
  }

  if (!fs.existsSync(OBSERVATORY_CSS_PATH)) {
    errors.push('[homepage LCP] missing observatory.css');
  } else {
    const css = fs.readFileSync(OBSERVATORY_CSS_PATH, 'utf8');
    if (!css.includes(`url('${heroUrl}')`)) {
      errors.push('[homepage LCP] observatory.css must use the optimized WebP hero');
    }
    if (css.includes("url('/img/hero/noctalia-observatory-bg.png')")) {
      errors.push('[homepage LCP] observatory.css still requests the 1.8 MB PNG hero');
    }
  }

  if (!fs.existsSync(BLOG_ARTICLE_CSS_PATH)) {
    errors.push('[article LCP] missing blog-article.css');
  } else {
    const css = fs.readFileSync(BLOG_ARTICLE_CSS_PATH, 'utf8');
    if (css.includes('--article-bg-image') || css.includes("noctalia-observatory-bg.png")) {
      errors.push('[article LCP] article CSS must not request a competing background hero');
    }
  }

  errors.push(...checkBlogPremiumHeroCss());

  const homePaths = [path.join(DOCS_DIR, 'index.html')];
  for (const lang of siteConfig.languages.filter((candidate) => candidate !== 'en')) {
    homePaths.push(path.join(DOCS_DIR, lang, 'index.html'));
  }
  for (const homePath of homePaths) {
    if (!fs.existsSync(homePath)) {
      errors.push(`[homepage LCP] missing ${path.relative(ROOT_DIR, homePath)}`);
      continue;
    }
    const html = fs.readFileSync(homePath, 'utf8');
    if (
      !(html.match(/<link\b[^>]*>/gi) || []).map(parseAttributes).some(attrs =>
        attrs.rel === 'preload' && attrs.href === heroUrl && attrs.fetchpriority === 'high' && !('crossorigin' in attrs))
    ) {
      errors.push(`[homepage LCP] ${path.relative(ROOT_DIR, homePath)} must preload the WebP hero in the same no-cors mode as CSS`);
    }
  }

  for (const lang of getCollectionLanguages('blog')) {
    const indexPath = path.join(DOCS_DIR, lang, 'blog', 'index.html');
    if (!fs.existsSync(indexPath)) {
      errors.push(`[blog index images] missing ${path.relative(ROOT_DIR, indexPath)}`);
      continue;
    }
    const html = fs.readFileSync(indexPath, 'utf8');
    errors.push(...checkBlogIndexHero(html, lang), ...checkBlogIndexImages(html, lang));
  }


  for (const lang of getCollectionLanguages('blog')) {
    const blogDir = path.join(DOCS_DIR, lang, 'blog');
    if (!fs.existsSync(blogDir)) continue;
    for (const entry of fs.readdirSync(blogDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.html') || entry.name === 'index.html') continue;
      const filePath = path.join(blogDir, entry.name);
      const html = fs.readFileSync(filePath, 'utf8');
      if (!/<html\b[^>]*class=(['"])[^"']*\bblog-article\b[^"']*\1/i.test(html)) continue;
      if (!/<meta\b[^>]*property=(['"])og:type\1[^>]*content=(['"])article\2/i.test(html)) continue;

      const editorialFigures = html.match(/<figure\b[^>]*data-image-seo-role=(['"])editorial\1[^>]*>/gi) || [];
      const highPriorityImages = html.match(/<img\b[^>]*fetchpriority=(['"])high\1[^>]*>/gi) || [];
      if (editorialFigures.length !== 1 || highPriorityImages.length !== 1) {
        errors.push(
          `[article LCP] ${path.relative(ROOT_DIR, filePath)} must expose one visible editorial figure and one high-priority image`
        );
      }
      if (/<link\b[^>]*rel=(['"])preload\1[^>]*as=(['"])image\2/i.test(html)) {
        errors.push(`[article LCP] ${path.relative(ROOT_DIR, filePath)} duplicates the hero with an image preload`);
      }
      if (html.includes('--article-bg-image')) {
        errors.push(`[article LCP] ${path.relative(ROOT_DIR, filePath)} still declares a CSS hero image`);
      }
    }
  }

  return { errors };
}

function main() {
  const result = checkWebPerformanceContract();
  if (result.errors.length > 0) {
    console.error(`[web-performance-contract] Failed (${result.errors.length} issue(s)):`);
    for (const error of result.errors) console.error(`- ${error}`);
    process.exit(1);
  }
  console.log('[web-performance-contract] Passed: optimized homepage/blog heroes and distinct responsive covers with one priority image per blog index.');
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(`[web-performance-contract] Failed: ${error.message || error}`);
    process.exit(1);
  }
}

module.exports = {
  checkBlogIndexHero,
  checkBlogIndexImages,
  checkBlogPremiumHeroCss,
  checkWebPerformanceContract,
  parseAttributes,
};
