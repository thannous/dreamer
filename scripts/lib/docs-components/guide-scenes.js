const { landscapePicture } = require('./landing-atlas');
const atlas = require('../../../docs-src/config/symbol-atlas-six-assets.json');
const { siteConfig } = require('../docs-site-config');
const { escapeHtml } = require('../docs-source-utils');
const { catalogKey } = require('../symbol-locales');

const scenes = {
  understand: 'lighthouse',
  science: 'night',
  interpretation: 'mirror',
  journal: 'book',
  emotions: 'heart',
  spirituality: 'path',
  nature: 'tree',
  animals: 'wolf',
  body: 'eyes',
  places: 'castle',
  objects: 'key',
  actions: 'flying',
  people: 'friend',
  celestial: 'stars',
};

function picture(symbol, sizes, className = 'guide-art') {
  const hero = atlas[symbol]?.hero;
  if (!hero) return '';
  const { avif, webp, width, height } = hero;
  // Priority links are small enough for a single rendition, even at high DPI.
  const variants = (images) => sizes
    ? `srcset="${images[400]} 400w, ${images[800]} 800w" sizes="${escapeHtml(sizes)}"`
    : `srcset="${images[400]}"`;
  return `<picture class="${className}">
    <source type="image/avif" ${variants(avif)}>
    <img src="${webp[400]}" ${sizes ? variants(webp) : ''} width="${width}" height="${height}" alt="" loading="lazy" decoding="async">
  </picture>`;
}

function guideArt(key, sizes = '(max-width: 42rem) 100vw, (max-width: 60rem) 50vw, 33vw') {
  return picture(scenes[key], sizes);
}

function priorityArt(href, lang, allSymbols) {
  const prefix = `/${lang}/${siteConfig.symbolsPath[lang]}/`;
  if (!href?.startsWith(prefix)) return '';
  const slug = href.slice(prefix.length).split(/[?#]/)[0].replace(/\/$/, '');
  const locale = catalogKey(lang);
  const symbol = allSymbols.find((entry) => entry[locale]?.slug === slug);
  // The French catalogue calls the falling dream “chute”.
  const id = symbol?.id || (lang === 'fr' && slug === 'tomber' ? 'falling' : null);
  return picture(id);
}

// Preserve the full heading, including the localized way of writing A–Z.
function illuminatedTitle(text) {
  const match = text.match(/(?:de A [aà] Z|A[–‑-]Z|[^ ]+)$/u);
  if (!match || !match.index) return escapeHtml(text);
  return escapeHtml(text.slice(0, match.index)) + '<em>' + escapeHtml(match[0]) + '</em>';
}

// Orbital arcs and a rising tide, aligned with the two different paintings.
// The rings have no hit area. Native links and the search stay in the foreground.
function guideOrbit(dictionary = false) {
  const points = dictionary
    ? [[79, 271, 4], [273, 146, 8], [409, 114, 3], [546, 219, 6], [630, 137, 4]]
    : [[78, 198, 5], [200, 104, 3], [342, 282, 7], [497, 175, 4], [581, 93, 7]];
  const line = dictionary
    ? 'M0 334Q143 227 273 146C436 45 594 178 502 242C435 291 424 127 708 132'
    : 'M-25 168Q76 211 214 270C430 351 568 136 600 38';
  const track = dictionary
    ? '<path d="M66 303Q278 211 379 167Q491 119 621 200T770 183" stroke-dasharray="1 9" stroke-linecap="round"/>'
    : '<ellipse cx="288" cy="174" rx="227" ry="99" transform="rotate(-13 288 174)" stroke-dasharray="1 8" stroke-linecap="round"/>';
  return orbit(points, line, track);
}

// The first spark rises from the open book into a trail of ink.
function blogScene() {
  const trail = orbit(
    [[474, 259, 4], [379, 195, 6], [463, 149, 3], [520, 99, 7], [314, 75, 4]],
    'M474 259C460 218 402 229 379 195C324 114 524 179 520 99C517 28 298 57 194 108',
    '<path d="M474 259Q426 219 479 188C589 121 489 16 226 109" stroke-dasharray="1 8" stroke-linecap="round"/>'
  );
  return `<figure class="page-hero-illustration" aria-hidden="true">
    ${landscapePicture('library', { priority: true })}
  </figure>
  ${trail}`;
}

function orbit(points, line, track) {
  return `<svg class="guide-orbit" aria-hidden="true" focusable="false" viewBox="0 0 720 380" fill="none">
    <g class="guide-arc" stroke="currentColor">
      <path pathLength="1" d="${line}"/>
      ${track}
    </g>
    ${points.map(([x, y, r], i) => `<g transform="translate(${x} ${y}) scale(${r / 8})">
      <path class="guide-glint" style="--star:${i}" fill="currentColor" d="M0 -13Q1 -1 9 0Q1 1 0 13Q-1 1 -9 0Q-1 -1 0 -13"/>
    </g>`).join('')}
  </svg>`;
}

module.exports = { picture, guideArt, priorityArt, guideOrbit, blogScene, illuminatedTitle };
