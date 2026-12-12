'use strict';

// Materials follow what's in the picture. The quieter defaults cover new entries
// and keep the same art direction across languages, irrespective of the slug.
const materials = {
  crystal: 'mirror window broken-glass ring gold watch clock key knife',
  pollen: 'bee wasp butterfly fly garden ant frog',
  blossom: 'rose flowers birth wedding kissing crush',
  leaf: 'forest tree path deer fox crow lion pig lizard bear owl wolf bird eagle horse snake monkey rabbit turtle cow elephant',
  water: 'water ocean flood waves river lake beach swimming swimming-pool boat island whale fish shark dolphin jellyfish octopus crocodile drowning tsunami waterfall lighthouse',
  rain: 'storm rain lightning crying tornado',
  wind: 'bicycle airport train-station road street city wind plane train car bus driving running',
  snow: 'snow ice mountain',
  ember: 'desert fire volcano candle sun dragon explosion apocalypse',
  stars: 'stars moon night sky outer-space light flying angel falling rainbow god unicorn alien',
  mist: 'fog clouds tunnel maze cliff tower castle prison attic bat rat mouse ghost shadow cemetery cave hospital basement demon monster zombie death funeral coffin',
};
const bySymbol = new Map(Object.entries(materials).flatMap(([name, ids]) => ids.split(' ').map(id => [id, name])));
const byCategory = { nature: 'mist', celestial: 'stars', people: 'silk', body: 'silk', actions: 'wind', animals: 'dust' };

// Film the same moment on each translation. The seed varies the timing,
// direction and points of light without randomness when the page reopens.
function symbolAtmosphere({ id, category }) {
  const seed = [...id].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 0);
  return { material: bySymbol.get(id) || byCategory[category] || 'dust', seed };
}

module.exports = { symbolAtmosphere };
