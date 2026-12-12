const { escapeHtml } = require('../docs-source-utils');
const atlas = require('../../../docs-src/config/symbol-atlas-six-assets.json');

// Ordering belongs to the layout, not to the translators' object keys.
const paintings = ['flying', 'water', 'door', 'forest'];
const thumbnails = ['snake', 'spider'];
const medallions = ['falling', 'teeth', 'dog', 'cat', 'house', 'car', 'fire', 'death', 'chase', 'ocean'];
const symbols = [...paintings, ...thumbnails, ...medallions];

// Transparent planes stay in templates on slow connections and in the static layout.
function skyPlane(name, { avif, webp, width, height }) {
  return `<picture class="oh-${name}">
    <source type="image/avif" media="(max-width: 42rem)" srcset="${avif[480]}">
    <source type="image/avif" srcset="${avif[960]}">
    <source type="image/webp" media="(max-width: 42rem)" srcset="${webp[480]}">
    <img src="${webp[960]}" width="${width}" height="${height}" alt="" decoding="async" fetchpriority="low" loading="lazy">
  </picture>`;
}

const horizon = `<template id="oh-horizon">
  <div class="oh-horizon" aria-hidden="true">
    ${skyPlane('galaxy', atlas.night.layer)}
    ${skyPlane('clouds', atlas.night.accent)}
    <svg class="oh-guiding-star" viewBox="0 0 320 60" fill="currentColor">
      <g transform="translate(30 30)">
        <path transform="scale(-1 1)" fill="url(#oh-trail)" d="M0 -1.3 Q-145 0 -282 -20 Q-145 3 0 1.3Z"/>
        <circle r="30" fill="url(#oh-halo)"/>
        <use href="#oh-star" transform="scale(.68)"/>
        <circle cx="19" cy="3" r="1.2"/><circle cx="50" cy="-7" r=".9"/>
        <circle cx="78" cy="1" r="1"/><circle cx="104" cy="-3" r=".7"/>
      </g>
    </svg>
  </div>
</template>`;

function srcset(files) {
  return Object.entries(files).map(([size, path]) => `${path} ${size}w`).join(', ');
}

// Keep the two compositions and the image priority together for every scene.
function landscapePicture(id, { priority = false } = {}) {
  const { hero, portrait } = atlas[id];
  const mobile = 'media="(max-width: 47.999rem)"';
  return `<picture class="oh-landscape">
      <source ${mobile} type="image/avif" srcset="${srcset(portrait.avif)}" sizes="100vw">
      <source ${mobile} type="image/webp" srcset="${srcset(portrait.webp)}" sizes="100vw">
      <source type="image/avif" srcset="${srcset(hero.avif)}" sizes="100vw">
      <img src="${hero.webp[800]}" srcset="${srcset(hero.webp)}" sizes="100vw" width="${hero.width}" height="${hero.height}"
        alt="" loading="${priority ? 'eager' : 'lazy'}" decoding="async" fetchpriority="${priority ? 'high' : 'low'}">
    </picture>`;
}

function renderLandscape(id) {
  const { accent } = atlas[id];
  return `<div class="oh-scene" aria-hidden="true">
    ${landscapePicture(id)}
    <template class="oh-foreground">
      ${skyPlane('stardust', atlas.night.layer)}
      ${skyPlane('mist', accent)}
    </template>
  </div>`;
}

// Reuse the medallions from the preceding star map. Two symbols only
// appear here and use the smallest thumbnail from the dictionary.
function symbolArt(id, featured) {
  const lazy = 'alt="" loading="lazy" decoding="async" fetchpriority="low"';
  if (featured) {
    const { hero } = atlas[id];
    return `<source type="image/avif" srcset="${hero.avif[400]}">
      <img src="${hero.webp[400]}" width="${hero.width}" height="${hero.height}" ${lazy}>`;
  }
  const src = thumbnails.includes(id)
    ? `/img/seo/symbols-v2/${id}-240w.webp`
    : `/img/starmap/${id === 'chase' ? 'chased' : id}-160w.webp`;
  return `<img src="${src}" width="64" height="64" ${lazy}>`;
}

function renderSymbolIndex({ meta, lang, routePath, hasRoute }) {
  const links = symbols.map((id) => {
    const route = `symbol.${id}`;
    if (!hasRoute(route, lang)) throw new Error(`Missing landing symbol ${route} for ${lang}`);
    const { name, question } = meta.landingSymbols[id] ?? {};
    if (!name || !question) throw new Error(`Missing landing copy for ${route} in ${lang}`);
    const featured = paintings.includes(id);
    return `<a href="${escapeHtml(routePath(route, lang))}" class="oh-symbol reveal${featured ? ' oh-symbol-featured' : ''}">
      <picture aria-hidden="true" data-symbol="${escapeHtml(id)}">${symbolArt(id, featured)}</picture>
      <span class="oh-symbol-label">
        <span class="oh-symbol-name">${escapeHtml(name)}</span>
        <span class="oh-symbol-q">${escapeHtml(question)}</span>
      </span>
      <i data-lucide="arrow-up-right"></i>
    </a>`;
  });
  return `<div class="oh-symbols">${links.join('\n')}</div>
    <div class="oh-symbols-cta reveal">
      <a href="${escapeHtml(routePath('guide.dictionary', lang))}" class="oh-btn-quiet">
        <i data-lucide="book-open"></i> ${escapeHtml(meta.landingAllSymbols)} <i data-lucide="arrow-right"></i>
      </a>
    </div>`;
}

module.exports = { horizon, landscapePicture, renderLandscape, renderSymbolIndex };
