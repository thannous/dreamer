const atlas = require('../../../docs-src/config/symbol-atlas-six-assets.json');

const icons = { observatory: 'telescope', forest: 'trees', ocean: 'waves', isles: 'moon-star', library: 'book-open' };

const regions = {
  observatory: ['blog.why-we-dream-science', 'blog.rem-sleep-dreams', 'blog.why-we-forget-dreams'],
  forest: ['guide.dictionary', 'blog.dream-meanings', 'guide.most-common-dream-symbols'],
  ocean: ['blog.recurring-dreams-meaning', 'blog.dream-emotion-regulation-study', 'blog.stop-nightmares-guide'],
  isles: ['blog.lucid-dreaming-beginners-guide', 'blog.dream-control-problem-solving', 'blog.false-awakening-dreams'],
  library: ['guide.index', 'blog.dream-journal-guide', 'blog.index'],
};

const readings = new Map(Object.entries(regions).flatMap(([place, ids]) => ids.map(id => [id, place])));

// Only the transparent foreground belongs to the place. The background
// comes from the chosen reading, including its responsive crops.
const layers = {
  observatory: 'stars', forest: 'tree', ocean: 'waves', isles: 'flying', library: 'library',
};

function foreground(place) {
  return atlas[layers[place]].layer.webp[960];
}

// The menu and the reading rail always return to the same part of the map.
function territoryFor(id) {
  if (readings.has(id)) return readings.get(id);
  if (/^(symbol(Category)?\.|guide\.dictionary$)/.test(id)) return 'forest';
  if (/^(guide\.|blog\.(dream-journal|how-to-remember|night-waking))/.test(id)) return 'library';
  if (/^blog\.(lucid-|dream-incubation)/.test(id)) return 'isles';
  if (/^blog\.(anxiety-|dreams-mental|stress-|heat-stress|back-to-school-nightmares|climate-)/.test(id)) return 'ocean';
  if (/^blog\.(.*-meaning|dreams-about-|dream-interpretation|pregnancy-|precognitive-)/.test(id)) return 'forest';
  return 'observatory';
}

module.exports = { regions, readings, foreground, icons, territoryFor };
