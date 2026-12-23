'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadSymbolMatter, matterMaps, matterView } = require('./symbol-matter');
const { loadSymbolRelief } = require('./symbol-relief');
const pilots = require('../../docs-src/config/symbol-atlas-pilots.json');
// Read, not required: a change to the catalogue does not relint the scripts (verify-local.config.mjs).
const catalogue = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'data', 'dream-symbols.json'), 'utf8'));

const config = path.join(__dirname, '..', '..', 'docs-src', 'config');
const file = path.join(config, 'symbol-matter.json');
const settings = loadSymbolMatter(file);
const relief = loadSymbolRelief(path.join(config, 'symbol-relief.json'));

function loadEdited(edit) {
  const document = JSON.parse(fs.readFileSync(file, 'utf8'));
  edit(document.symbols);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'symbol-matter-'));
  try {
    fs.writeFileSync(path.join(dir, 'symbol-matter.json'), JSON.stringify(document));
    return loadSymbolMatter(path.join(dir, 'symbol-matter.json'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

it('gives every symbol of the dictionary one relief, by its scene effects or by its matters', () => {
  expect([...Object.keys(settings), ...Object.keys(relief)].sort()).toEqual(catalogue.symbols.map(({ id }) => id).sort());
});

it('reads the depth of the three scenes each page opens', () => {
  for (const [id, symbol] of Object.entries(settings)) {
    if (id === 'tiger') continue; // Its scenes are listed in the generator.
    expect(Object.keys(symbol.scenes).sort()).toEqual(pilots[id].scenes.map((scene) => scene.id).sort());
  }
});

it('keeps the mask recipes out of the pages and asks for a mask only where a matter moves', () => {
  for (const [id, symbol] of Object.entries(settings)) {
    const maps = matterMaps(id, symbol);
    for (const name of ['landscape', 'portrait']) {
      const view = matterView(symbol, name);
      expect(JSON.stringify(view)).not.toMatch(/"(?:mask|feather|spread|hard)"/);
      expect(Boolean(maps.views[name].mask)).toBe(Boolean(symbol[name].zones?.length));
    }
  }
});

it('ships no hidden background with a framing whose depth never uncovers one', () => {
  const id = Object.keys(settings)[0];
  const landscape = { ...settings[id].landscape, back: false };
  const symbol = { ...settings[id], landscape };
  expect(matterMaps(id, symbol).views.landscape).not.toHaveProperty('back');
  expect(matterView(symbol, 'landscape')).not.toHaveProperty('back');
  expect(() => loadEdited((symbols) => { symbols[id].landscape.back = true; })).toThrow(/expected false/);
});

it('refuses a setting the engine would not read', () => {
  const zoned = Object.keys(settings).find((id) => settings[id].landscape.zones?.length);
  expect(() => loadEdited((symbols) => { symbols[zoned].landscape.sharpness = 1; })).toThrow(/unknown key "sharpness"/);
  expect(() => loadEdited((symbols) => { symbols[zoned].landscape.zones[0].kind = 'lava'; })).toThrow(/unknown matter "lava"/);
  expect(() => loadEdited((symbols) => { symbols[zoned].landscape.zones[0].mask = []; })).toThrow(/at least one shape/);
  expect(() => loadEdited((symbols) => { symbols[zoned].portrait.zones = [{ kind: 'swing', mask: [{ box: [0, 0, 1, 1] }] }]; })).toThrow(/missing "anchor"/);
  expect(() => loadEdited((symbols) => { symbols[zoned].landscape.flashes = { box: [0, 0, 1, 1], period: [1, 2] }; })).toThrow(/from 5 to 60/);
  expect(() => loadEdited((symbols) => { delete symbols[zoned].portrait.light; })).toThrow(/missing "light"/);
  // A divisor of zero would not compile in the shader, and the page would lose its relief.
  for (const key of ['speed', 'cycle']) {
    expect(() => loadEdited((symbols) => { symbols[zoned].landscape.zones = [{ kind: 'fire', mask: [{ box: [0, 0, 1, 1] }], [key]: 0 }]; })).toThrow(/from 0\.01 to/);
  }
  expect(() => loadEdited((symbols) => { symbols[zoned].landscape.flashes = { box: [0, 0, 1, 1], period: [7, 16], strength: 500 }; })).toThrow(/from 0 to 2/);
});
