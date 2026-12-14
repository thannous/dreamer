const atlas = require('../../../docs-src/config/symbol-atlas-six-assets.json');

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

module.exports = { regions, readings, foreground };
