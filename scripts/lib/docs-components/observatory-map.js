const path = require('node:path');
const { DATA_DIR } = require('../docs-site-config');
const { escapeHtml, readJson } = require('../docs-source-utils');
const { createBlogTitleLookup } = require('../blog-title-lookup');
const { explorationLinks, renderExploreLink } = require('./exploration');
const { mobileMenuLabel } = require('./navigation');
const { catalogKey } = require('../symbol-locales');

// The same geography drives the artwork, light trails and interactive map.
// Points are in thousandths of each painting, independent of the viewport.
const regions = {
  observatory: ['blog.why-we-dream-science', 'blog.rem-sleep-dreams', 'blog.why-we-forget-dreams'],
  forest: ['guide.dictionary', 'symbol.forest', 'symbol.waterfall'],
  ocean: ['blog.recurring-dreams-meaning', 'blog.dream-emotion-regulation-study', 'symbol.whale'],
  isles: ['blog.lucid-dreaming-beginners-guide', 'blog.dream-control-problem-solving', 'blog.false-awakening-dreams'],
  library: ['guide.index', 'blog.dream-journal-guide', 'blog.index'],
};

const icons = { observatory: 'telescope', forest: 'trees', ocean: 'waves', isles: 'moon-star', library: 'book-open' };

const scenes = {
  landscape: { observatory: [640, 242], forest: [209, 364], ocean: [688, 676], isles: [384, 177], library: [895, 296] },
  square: { observatory: [654, 253], forest: [178, 365], ocean: [643, 567], isles: [350, 187], library: [868, 395] },
  portrait: { observatory: [648, 247], forest: [175, 309], ocean: [503, 507], isles: [265, 141], library: [846, 391] },
};

function trails([name, scene]) {
  const [x, y] = scene.observatory;
  const paths = Object.keys(regions).slice(1).map(place => {
    const [endX, endY] = scene[place];
    const bend = place === 'isles' ? -56 : 82;
    const curve = `M ${x} ${y} Q ${(x + endX) / 2} ${(y + endY) / 2 + bend} ${endX} ${endY}`;
    return `<path data-route="${place}" vector-effect="non-scaling-stroke" d="${curve}"/>`;
  });
  return `<svg class="ob-trails ob-${name}" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
    ${paths.join('\n')}
  </svg>`;
}

function coordinates(place) {
  return Object.entries(scenes).map(([name, scene]) => {
    const [x, y] = scene[place];
    return `--${name}-x:${x / 10}%;--${name}-y:${y / 10}%`;
  }).join(';');
}

function territory(place, copy, context) {
  const { name: [landmark, theme], question, links: labels } = copy.regions[place];
  const hrefs = regions[place].map(id => id === context.entryId ? '#article' : context.routePath(id));
  const links = hrefs.map((href, i) => `<a href="${escapeHtml(href)}">${escapeHtml(labels[i])}<i data-lucide="arrow-up-right"></i></a>`);
  const pin = `<span class="ob-pin" aria-hidden="true"><i data-lucide="${icons[place]}"></i></span>`;
  // Keep the entire name on the map. The list also previews the question.
  return {
    marker: `<a data-place="${place}" class="ob-place ob-${place}" href="#atlas-${place}" style="${coordinates(place)}"
        aria-labelledby="ob-name-${place}" aria-describedby="ob-hint-${place}">
      <span class="ob-motif" aria-hidden="true"><i></i><i></i><i></i></span>
      ${pin}
      <span class="ob-name" id="ob-name-${place}">${escapeHtml(landmark)} <em>${escapeHtml(theme)}</em></span>
      <span class="ob-hint" id="ob-hint-${place}">${escapeHtml(question)}</span>
    </a>`,
    panel: `<section id="atlas-${place}" class="ob-shelf" aria-labelledby="ob-name-${place}">
      <div class="ob-guides">
        <div class="ob-location" aria-hidden="true">${pin}<span>${escapeHtml(landmark)} ${escapeHtml(theme)}</span></div>
        <h2>${escapeHtml(question)}</h2>
        ${links.join('\n')}
      </div>
    </section>`,
  };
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

function mapPicture(assetVersion) {
  const art = name => `/css/observatory/${name}?v=${assetVersion}`;
  const square = '(min-width: 30rem) and (min-aspect-ratio: 4/5) and (max-aspect-ratio: 5/4)';
  const portrait = '(max-aspect-ratio: 1/1), (width &lt; 30rem)';
  return `<picture>
          <source media="${square}" type="image/avif" srcset="${art('islands.avif')}">
          <source media="${square}" type="image/webp" srcset="${art('islands.webp')}">
          <source media="${portrait}" type="image/avif" srcset="${art('portrait.avif')}">
          <source media="${portrait}" type="image/webp" srcset="${art('portrait.webp')}">
          <source type="image/avif" srcset="${art('archipelago.avif')}">
          <img src="${art('archipelago.webp')}" width="1672" height="941" loading="lazy" decoding="async" alt="">
        </picture>`;
}

function mapToolbar(context, copy) {
  const links = explorationLinks(context, true);
  const home = context.lang === 'en' ? '/' : `/${context.lang}/`;
  return `<nav class="ob-toolbar" aria-label="${mobileMenuLabel(context.lang)}">
      <a class="ob-brand" href="${home}" aria-label="Noctalia">
        <span class="noctalia-brand-mark" aria-hidden="true"></span>
        <span class="noctalia-premium-brand-text">Noctalia</span>
      </a>
      <div class="noctalia-premium-links">${links.map(link => renderExploreLink(link)).join('')}</div>
      <a class="ob-resume" href="#article" aria-label="${copy.read}" data-resume="${copy.resume}" data-read="${copy.read}" data-back="${copy.back}"><span>${copy.read}</span><i data-lucide="arrow-right"></i></a>
      <details class="ob-menu">
        <summary aria-label="${mobileMenuLabel(context.lang)}"><i data-lucide="menu"></i></summary>
        <div class="mobile-menu-surface">${links.map(link => renderExploreLink(link, true)).join('')}</div>
      </details>
    </nav>`;
}

function renderMap(context, copy, assetVersion) {
  const index = library(context);
  const places = Object.keys(regions).map(place => territory(place, copy, context));
  const art = name => `/css/observatory/${name}?v=${assetVersion}`;
  const dictionary = escapeHtml(context.locale.dreamDictionary);
  return `<section class="ob-map" id="atlas" style="${coordinates('observatory')}" aria-label="${copy.atlas}" tabindex="-1">
    ${mapToolbar(context, copy)}
    <div class="ob-orientation">
      <span class="ob-atlas-title"><i data-lucide="compass"></i>${copy.atlas}</span>
      <p id="ob-instruction">${copy.instruction}</p>
    </div>
    <svg class="ob-connection" aria-hidden="true" fill="none"><path pathLength="1"></path></svg>
    <div class="ob-frame">
      <div class="ob-scenery" aria-hidden="true">
        ${mapPicture(assetVersion)}
        <img class="ob-landmark ob-island" style="${coordinates('isles')}" width="520" height="347" src="${art('isle.webp')}" loading="lazy" alt="">
        <img class="ob-landmark ob-tower" style="${coordinates('library')}" width="320" height="377" src="${art('archive.webp')}" loading="lazy" alt="">
        ${Object.entries(scenes).map(trails).join('\n')}
      </div>
      <nav class="ob-places" aria-label="${copy.atlas}" id="ob-destinations">
        ${places.map(p => p.marker).join('\n')}
      </nav>
    </div>
    ${places.map(p => p.panel).join('\n')}
    <div class="ob-tools">
      <div class="ob-switch" hidden>
        <button type="button" aria-controls="ob-destinations" aria-pressed="true" data-view="map"><i data-lucide="map"></i>${copy.map}</button>
        <button type="button" aria-controls="ob-destinations" aria-pressed="false" data-view="list"><i data-lucide="list"></i>${copy.list}</button>
      </div>
      <button type="button" class="ob-find" aria-label="${copy.search}" aria-haspopup="dialog" hidden><i data-lucide="search"></i></button>
      <a class="ob-compass" href="${context.routePath('guide.dictionary')}" aria-label="${dictionary}" title="${dictionary}"><i data-lucide="book-open"></i></a>
    </div>
  </section>
  ${lens()}
  ${renderLibrary(index, copy)}`;
}

module.exports = { observatoryNavigation, mapPicture, renderMap };
