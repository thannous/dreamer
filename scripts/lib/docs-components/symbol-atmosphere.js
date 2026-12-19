'use strict';

const { atlasSixLayerSrc } = require('../atlas-motion');

// [palette, flight, fine lines, landscape placement, portrait placement].
// Each placement is [centre x, centre y, width] in percent of the painted frame.
const drawings = {
  ...require('./symbol-traces/actions'),
  ...require('./symbol-traces/animals'),
  ...require('./symbol-traces/body'),
  ...require('./symbol-traces/celestial'),
  ...require('./symbol-traces/nature'),
  ...require('./symbol-traces/objects'),
  ...require('./symbol-traces/people'),
  ...require('./symbol-traces/places'),
};
const colors = {
  honey: '#ffce75', pearl: '#fff3d4', rose: '#ffadb1', ice: '#a8daff',
  opal: '#8fe8db', lilac: '#c9afff', copper: '#ff9454',
};

// Match by content, even when two packs assigned the same WebP to opposite
// channels. Keep its original URL as a fallback for browsers blocking SVG.
function textureDigest(asset) {
  return atlasSixLayerSrc(asset, 960).split('-').pop();
}

function sharedTextures(packs) {
  const seen = new Set();
  const shared = new Set();
  for (const pack of Object.values(packs)) {
    for (const role of ['layer', 'accent']) {
      const digest = textureDigest(pack[role]);
      if (seen.has(digest)) shared.add(digest);
      seen.add(digest);
    }
  }
  return shared;
}

// Materials follow what's in the picture. The quieter defaults cover new entries
// and keep the same art direction across languages, irrespective of the slug.
const materials = {
  silk: 'dancing wedding-dress party',
  crystal: 'mirror window broken-glass ring gold watch clock key knife jewelry alcohol',
  pollen: 'bee wasp butterfly fly garden ant frog insects',
  blossom: 'rose flowers birth wedding kissing crush period',
  leaf: 'forest tree path deer fox crow lion pig lizard bear owl wolf bird eagle horse snake monkey rabbit turtle cow elephant fruit',
  water: 'water ocean flood waves river lake beach swimming swimming-pool boat island whale fish shark dolphin jellyfish octopus crocodile drowning tsunami waterfall lighthouse urinating cleaning',
  rain: 'storm rain lightning crying tornado',
  wind: 'bicycle airport train-station road street city wind plane train car bus driving running travel smoking',
  snow: 'snow ice mountain christmas',
  ember: 'desert fire volcano candle sun dragon explosion apocalypse fireworks cake',
  stars: 'stars moon night sky outer-space light flying angel falling rainbow god unicorn alien lottery',
  mist: 'fog clouds tunnel maze cliff tower castle prison attic bat rat mouse ghost shadow cemetery cave hospital basement demon monster zombie death funeral coffin bull',
};
const bySymbol = new Map(Object.entries(materials).flatMap(([name, ids]) => ids.split(' ').map(id => [id, name])));
const byCategory = { nature: 'mist', celestial: 'stars', people: 'silk', body: 'silk', actions: 'wind', animals: 'dust' };

// Film the same moment on each translation. The seed varies the timing,
// direction and points of light without randomness when the page reopens.
function symbolAtmosphere({ id, category }, pack, shared) {
  const seed = [...id].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 0);
  const material = bySymbol.get(id) || byCategory[category] || 'dust';
  const [palette, flight, lines, landscape, portrait] = drawings[id] || [];
  const color = colors[palette];
  if (!color || !flight || !lines || !landscape || !portrait) throw new Error('Missing symbol drawing: ' + id);
  const replace = [];
  if (pack) {
    for (const [role, channel] of [['layer', 'a'], ['accent', 'b']]) {
      if (shared.has(textureDigest(pack[role]))) replace.push(channel);
    }
  }
  return { material, seed, color, flight, lines, landscape, portrait, replace };
}

// Limit fill rate on the large opening painting. Leave registered highlights
// and deliberate full-height effects (such as falling) in their original frame.
// The width/height ratio stays that of the source, also in portrait.
function focusHero(config) {
  const { atmosphere, surfaces } = config;
  const hero = surfaces.find(surface => surface.name === 'hero');
  for (const [view, scene] of Object.entries(hero.scenes)) {
    const [x, y, width] = atmosphere[view];
    for (const layer of scene.layers) {
      const [left, top, w, h] = layer.box;
      const custom = atmosphere.replace.includes(layer.channel);
      const tall = view === 'portrait';
      if (layer.depth || (!custom && (w < 0.8 || tall))) continue;
      const sparkle = layer.motion === 'pulse';
      const span = Math.min(w, width / 100 + (sparkle ? 0.04 : 0.15), tall ? 0.84 : 0.5);
      const height = span * h / w;
      const centreX = custom || !sparkle ? x / 100 : left + w / 2;
      const centreY = custom || !sparkle ? y / 100 : top + h / 2;
      const fit = (mid, size) => Math.max(0, Math.min(1 - size, mid - size / 2));
      layer.box = [fit(centreX, span), fit(centreY, height), span, height].map(n => Number(n.toFixed(5)));
      if (layer.motion === 'flow') layer.copies = 1;
      delete layer.blend;
    }
    // When both textures travel, give the finer accent a slower, opposing
    // drift. Identical boxes would otherwise erase the parallax between them.
    const [main, accent] = scene.layers;
    if ([main, accent].every(layer => !layer.depth && layer.motion !== 'pulse')) {
      const direction = atmosphere.seed % 2 === 0 ? 1 : -1;
      main.depth = [direction * 0.021, -0.084];
      accent.depth = [direction * -0.012, -0.032];
    }
  }
}

// A WebP can have transparent margins beyond a vignette. Our replacement
// highlights follow a new path, so the same crop can hide the entire effect.
// Keep both sizes of a scene aligned, retaining intentional oversized washes.
function frameSceneLights({ atmosphere, surfaces }) {
  if (!atmosphere.replace.length) return;
  for (const surface of surfaces) {
    if (!surface.name.startsWith('scene-')) continue;
    for (const scene of Object.values(surface.scenes)) {
      for (const layer of scene.layers) {
        if (!atmosphere.replace.includes(layer.channel)) continue;
        const [x, y, w, h] = layer.box;
        if (w > 1 || h > 1) continue;
        layer.box = [Math.max(0, Math.min(x, 1 - w)), Math.max(0, Math.min(y, 1 - h)), w, h];
      }
    }
  }
}

module.exports = { focusHero, frameSceneLights, sharedTextures, symbolAtmosphere };
