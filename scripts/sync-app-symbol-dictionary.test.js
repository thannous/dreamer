const fs = require('fs');

const { buildAppDictionary, OUTPUTS } = require('./sync-app-symbol-dictionary');

// The app bundles data/app/ while the site keeps editing data/dream-symbols*.json.
// A dictionary edit without a re-sync would ship stale text in the app only.
test('the app copy of the symbol dictionary matches its sources', () => {
  const built = buildAppDictionary();
  for (const key of Object.keys(OUTPUTS)) {
    expect(fs.readFileSync(OUTPUTS[key], 'utf8')).toBe(built[key]);
  }
});

test('the web gallery offers only published encodings of the same portrait at the same crop', () => {
  const { atlas, portraits } = buildAppDictionary();
  const { symbols, base } = JSON.parse(atlas);
  const gallery = JSON.parse(portraits);
  const assets = new Map(require('../docs-src/config/site-media.json').files.map(([file, bytes]) => ['/' + file, bytes]));
  let webpBytes = 0;
  let avifBytes = 0;
  expect(gallery.base).toBe(base);
  expect(Object.keys(gallery.symbols)).toEqual(Object.keys(symbols));
  for (const [id, { portrait }] of Object.entries(symbols)) {
    const { webp, avif, position } = gallery.symbols[id];
    expect(webp).toEqual(portrait.files);
    expect(position).toBe(portrait.position);
    expect(Object.keys(avif)).toEqual(Object.keys(webp));
    for (const file of [...Object.values(webp), ...Object.values(avif)]) {
      expect(assets.has(`${base}/${id}/${file}`)).toBe(true);
    }
    for (const width of Object.keys(webp)) {
      webpBytes += assets.get(`${base}/${id}/${webp[width]}`);
      avifBytes += assets.get(`${base}/${id}/${avif[width]}`);
    }
  }
  expect(avifBytes).toBeLessThan(webpBytes);
  expect(portraits.length).toBeLessThan(atlas.length / 6);
});
