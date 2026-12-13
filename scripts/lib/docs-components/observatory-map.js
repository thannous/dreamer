const path = require('node:path');
const { DATA_DIR } = require('../docs-site-config');
const { escapeHtml, readJson } = require('../docs-source-utils');
const { createBlogTitleLookup } = require('../blog-title-lookup');
const { catalogKey } = require('../symbol-locales');

// Coordinates in thousandths of the illustration, independent of the viewport.
// The paths and the hit targets share the same endpoints on each plate.
const scenes = {
  landscape: {
    observatory: [645, 248], forest: [209, 376], waterfall: [904, 317], bay: [688, 685],
    paths: [
      'C 323 315 320 500 462 498 S 528 326',
      'C 773 445 809 315',
      'C 439 470 504 626',
    ],
  },
  square: {
    observatory: [654, 253], forest: [178, 365], waterfall: [876, 374], bay: [643, 567],
    paths: [
      'C 323 362 396 483 508 404 S 558 330',
      'C 727 294 768 307',
      'C 454 325 572 485',
    ],
  },
  portrait: {
    observatory: [635, 237], forest: [175, 299], waterfall: [868, 378], bay: [534, 497],
    paths: [
      'C 298 290 354 373 526 305 Q 570 275',
      'C 705 303 834 294',
      'C 404 392 396 450',
    ],
  },
};

function trails([name, scene]) {
  const [toDome, toFalls, toBay] = scene.paths;
  return `<svg class="ob-trails ob-${name}" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
    <path data-route="forest" vector-effect="non-scaling-stroke" d="M ${scene.forest} ${toDome} ${scene.observatory}"/>
    <path data-route="waterfall" vector-effect="non-scaling-stroke" d="M ${scene.observatory} ${toFalls} ${scene.waterfall}"/>
    <path data-route="bay" vector-effect="non-scaling-stroke" d="M ${scene.observatory} ${toBay} ${scene.bay}"/>
  </svg>`;
}

function coordinates(place) {
  return Object.entries(scenes).map(([name, scene]) => {
    const [x, y] = scene[place];
    return `--${name}-x:${x / 10}%;--${name}-y:${y / 10}%`;
  }).join(';');
}

function waypoint(place, href, label, detail) {
  return `<a data-place="${place}" class="ob-place ob-${place}" href="${escapeHtml(href)}" style="${coordinates(place)}">
    <span class="ob-pin" aria-hidden="true"></span>
    <span class="ob-name">${escapeHtml(label)}</span>
    <span class="ob-hint">${escapeHtml(detail)}</span>
  </a>`;
}

// This pilot only needs the public names and URLs. Keep the dream dictionary,
// article bodies and the visitor's queries out of the search payload.
function library({ lang, manifest, entryId, hasRoute, routePath }) {
  const { symbols } = readJson(path.join(DATA_DIR, 'dream-symbols.json'));
  const title = createBlogTitleLookup(manifest);
  const articles = [];
  for (const [id, entry] of Object.entries(manifest.collections.blog.entries)) {
    if (entry.type !== 'blogArticle' || !hasRoute(id)) continue;
    const label = title(lang, entry.locales[lang].slug);
    if (label) articles.push([label, id === entryId ? '#article' : routePath(id)]);
  }
  const names = symbols.filter(({ id }) => hasRoute(`symbol.${id}`))
    .map(symbol => [symbol[catalogKey(lang)].name, routePath(`symbol.${symbol.id}`)]);
  return { articles, symbols: names };
}

function observatoryNavigation(copy, write) {
  return {
    writeButton: `<button class="oh-dream-write" type="button" aria-label="${escapeHtml(write)}" aria-haspopup="dialog" hidden>
      <i data-lucide="feather"></i><span>${escapeHtml(write)}</span>
    </button>`,
    searchButton: `<button class="ob-search" type="button" aria-haspopup="dialog" aria-controls="ob-library" aria-label="${copy.search}" hidden>
      <i data-lucide="search"></i><span>${copy.search}</span>
    </button>`,
  };
}

function renderLibrary(index, copy) {
  return `<dialog id="ob-library" aria-label="${copy.search}">
    <form method="dialog">
      <i data-lucide="search"></i>
      <input type="search" autocomplete="off" placeholder="${copy.search}" aria-label="${copy.search}" autofocus>
      <button value="close" aria-label="${copy.close}"><i data-lucide="x"></i></button>
    </form>
    <div class="ob-results" aria-live="polite">
      <p hidden>${copy.empty}</p>
      <section data-results="symbols"><h2>${copy.symbols}</h2><ul></ul></section>
      <section data-results="articles"><h2>${copy.articles}</h2><ul></ul></section>
    </div>
    <script type="application/json">${JSON.stringify(index).replace(/</g, '\\u003c')}</script>
  </dialog>`;
}

// A brass bezel around the optical opening. Its viewBox shares the radius used
// by the circular reveal, so even a paused transition has a continuous edge.
function lens() {
  return `<svg class="ob-lens" width="360" height="360" viewBox="-180 -180 360 360" fill="none" stroke="currentColor">
    <circle r="150" stroke-width="1.25"/>
    <circle r="154" stroke-dasharray=".6 6.4" stroke-width="4"/>
    <circle r="158" stroke-width=".5"/>
    <path d="M0 -172Q1 -158 8 -156Q1 -154 0 -140Q-1 -154 -8 -156Q-1 -158 0 -172" fill="currentColor"/>
    <path d="m-158 -6 3 6 -3 6 -3 -6z M158 -6l3 6 -3 6 -3 -6z M0 151l3 6 -3 6 -3 -6z" fill="currentColor"/>
  </svg>`;
}

function renderMap(context, copy, assetVersion, heading, title) {
  const index = library(context);
  const places = [waypoint('observatory', '#article', copy.observatory, title)];
  for (const [place, symbol] of [['forest', 'forest'], ['waterfall', 'waterfall'], ['bay', 'whale']]) {
    const url = context.routePath(`symbol.${symbol}`);
    const match = index.symbols.find(([, href]) => href === url);
    if (match) places.push(waypoint(place, url, copy[place], match[0]));
  }

  const art = name => `/css/observatory/${name}?v=${assetVersion}`;
  const dictionary = escapeHtml(context.locale.dreamDictionary);
  return `<div class="ob-orbit" aria-hidden="true"><div class="ob-room">
    <div class="ob-interior">
    <picture>
      <source type="image/avif" srcset="${art('telescope.avif')}">
      <img src="${art('telescope.webp')}" width="1672" height="941" alt="" fetchpriority="low" decoding="async">
    </picture>
    <span class="ob-starlight"></span>
    </div>
    ${lens()}
  </div></div>
  <header class="ob-map" data-image-seo-hero="true" aria-label="${copy.map}">
    <div class="ob-frame" style="${coordinates('observatory')}">
      <figure class="ob-scenery" data-image-seo-role="editorial">
        <picture>
          <source media="(min-aspect-ratio: 4/5) and (max-aspect-ratio: 5/4)" type="image/avif" srcset="${art('islands.avif')}">
          <source media="(min-aspect-ratio: 4/5) and (max-aspect-ratio: 5/4)" type="image/webp" srcset="${art('islands.webp')}">
          <source media="(max-aspect-ratio: 1/1)" type="image/avif" srcset="${art('portrait.avif')}">
          <source media="(max-aspect-ratio: 1/1)" type="image/webp" srcset="${art('portrait.webp')}">
          <source type="image/avif" srcset="${art('archipelago.avif')}">
          <img src="${art('archipelago.webp')}" width="1672" height="941" sizes="100vw" loading="eager" fetchpriority="high" alt="${copy.landscape}">
        </picture>
        ${Object.entries(scenes).map(trails).join('\n')}
        <span class="ob-light" aria-hidden="true"></span>
      </figure>
      <nav class="ob-places" aria-label="${copy.map}" id="ob-destinations">
        ${places.join('\n')}
      </nav>
    </div>
    <div class="article-hero-copy ob-preview">
      ${heading}
      <a class="ob-read" href="#article">${copy.read} <i data-lucide="arrow-right"></i></a>
    </div>
    <div class="ob-tools">
      <div class="ob-switch" hidden>
        <button type="button" aria-controls="ob-destinations" aria-pressed="true" data-view="map"><i data-lucide="map"></i>${copy.map}</button>
        <button type="button" aria-controls="ob-destinations" aria-pressed="false" data-view="list"><i data-lucide="list"></i>${copy.list}</button>
      </div>
      <a class="ob-compass" href="${context.routePath('guide.dictionary')}" aria-label="${dictionary}" title="${dictionary}"><i data-lucide="compass"></i></a>
    </div>
  </header>
  ${renderLibrary(index, copy)}`;
}

module.exports = { observatoryNavigation, renderMap };
