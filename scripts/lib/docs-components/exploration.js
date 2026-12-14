const { pageId } = require('./context');
const { escapeHtml } = require('../docs-source-utils');
const { picture } = require('./guide-scenes');
const atlas = require('./observatory-copy');
const { readings, regions } = require('./atlas-readings');

const reader = regions.observatory[0];

function section(id) {
  if (/^(symbol(Category)?\.|guide\.dictionary$)/.test(id)) return 'dictionary';
  if (id.startsWith('guide.') || id.startsWith('blog.')) return 'understand';
}

function mapFragment(id, current) {
  const place = readings.get(id);
  if (place) return place === 'observatory' ? '#atlas' : `#atlas-${place}`;
  if (current === 'dictionary') return '#atlas-forest';
  if (id.startsWith('guide.')) return '#atlas-library';
  if (/^blog\.lucid-/.test(id)) return '#atlas-isles';
  if (/^blog\.(anxiety-|dreams-mental)/.test(id)) return '#atlas-ocean';
  return '#atlas';
}

// The questions on the guide index also lead to the full article archive.
// Editions without an atlas keep the two direct reading destinations.
function explorationLinks(context) {
  const { locale, lang, routePath, hasRoute } = context;
  const id = pageId(context) || '';
  const current = section(id);
  const links = [
    ['understand', 'guide.index', 'library'],
    ['dictionary', 'guide.dictionary', 'key'],
    ['map', reader, 'lighthouse'],
  ];
  return links.filter(([key, target]) => hasRoute(target, lang) && (key !== 'map' || atlas[lang]))
    .map(([key, target, art]) => {
      const map = key === 'map';
      const local = map && id === reader;
      const href = local ? '#atlas' : routePath(target) + (map ? mapFragment(id, current) : '');
      return {
        key, art, href, local,
        label: locale.explore[key],
        hint: locale.explore[key + 'Hint'],
        current: key === current ? (id === target ? 'page' : 'location') : null,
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
      <i data-lucide="arrow-up-right" aria-hidden="true"></i>
    </a>`;
  }
  if (key === 'map') {
    return `<a ${attrs} class="noctalia-nav-map" aria-label="${text}"><i data-lucide="compass" aria-hidden="true"></i><span>${text}</span></a>`;
  }
  return `<a ${attrs}>${text}</a>`;
}

module.exports = { explorationLinks, renderExploreLink };
