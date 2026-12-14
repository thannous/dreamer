const { pageId } = require('./context');
const { escapeHtml } = require('../docs-source-utils');
const { picture } = require('./guide-scenes');
const atlas = require('./observatory-copy');
const { readings, regions } = require('./atlas-readings');

const reader = regions.observatory[0];

function section(id) {
  if (/^(symbol(Category)?\.|guide\.dictionary$)/.test(id)) return 'dictionary';
  if (id.startsWith('guide.')) return 'guides';
  if (id.startsWith('blog.')) return 'articles';
}

function mapFragment(id, current) {
  const place = readings.get(id);
  if (place) return place === 'observatory' ? '#atlas' : `#atlas-${place}`;
  if (current === 'dictionary') return '#atlas-forest';
  if (current === 'guides') return '#atlas-library';
  if (/^blog\.lucid-/.test(id)) return '#atlas-isles';
  if (/^blog\.(anxiety-|dreams-mental)/.test(id)) return '#atlas-ocean';
  return '#atlas';
}

// The same four destinations, order and localized labels on each surface.
// Some editions have the dictionary and guides but no articles or map.
function explorationLinks(context, onMap = false) {
  const { locale, lang, routePath, hasRoute } = context;
  const id = pageId(context) || '';
  const current = section(id);
  const links = [
    ['articles', 'blog.index', 'library'],
    ['guides', 'guide.index', 'path'],
    ['dictionary', 'guide.dictionary', 'key'],
    ['map', reader, 'lighthouse'],
  ];
  return links.filter(([key, target]) => hasRoute(target, lang) && (key !== 'map' || atlas[lang]))
    .map(([key, target, art]) => {
      const map = key === 'map';
      const local = map && id === reader;
      const href = local ? '#atlas' : routePath(target) + (map ? mapFragment(id, current) : '');
      const active = onMap ? map : key === current;
      return {
        key, art, href, local: local && !onMap,
        label: map ? atlas[lang].atlas : locale.explore[key],
        hint: locale.explore[key + 'Hint'],
        current: active ? (id === target ? 'page' : 'location') : null,
      };
    });
}

function renderExploreLink(link, mobile = false) {
  const { key, href, label, hint, art, current, local } = link;
  const selected = current ? ` aria-current="${current}"` : '';
  const attrs = `href="${escapeHtml(href)}" data-explore="${key}"${selected}${local ? ' data-open-atlas' : ''}`;
  const text = escapeHtml(label);
  if (mobile) {
    return `<a ${attrs} class="noctalia-destination" aria-label="${text}">
      ${picture(art, null, 'noctalia-medallion')}
      <span>${text}<small>${escapeHtml(hint)}</small></span>
      <i data-lucide="arrow-right" aria-hidden="true"></i>
    </a>`;
  }
  if (key === 'map') {
    return `<a ${attrs} class="noctalia-nav-map" aria-label="${text}"><i data-lucide="compass" aria-hidden="true"></i><span>${text}</span></a>`;
  }
  return `<a ${attrs}>${text}</a>`;
}

module.exports = { explorationLinks, renderExploreLink };
