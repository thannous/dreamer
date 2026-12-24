'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const pilots = require('../../docs-src/config/symbol-atlas-pilots.json');
const packs = require('../../docs-src/config/symbol-atlas-six-assets.json');
const { VIEWS, loadSymbolRelief, reliefMaps, reliefView } = require('./symbol-relief');
const { loadSymbolMatter, matterMaps } = require('./symbol-matter');

const file = path.join(__dirname, '..', '..', 'docs-src', 'config', 'symbol-relief.json');
const maps = path.join(__dirname, '..', '..', 'docs-src', 'static', 'js', 'symbol-relief', 'maps');
const settings = loadSymbolRelief(file);

function loadEdited(edit) {
  const document = JSON.parse(fs.readFileSync(file, 'utf8'));
  edit(document.symbols);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'symbol-relief-'));
  const copy = path.join(dir, 'symbol-relief.json');
  fs.writeFileSync(copy, JSON.stringify(document));
  try {
    return loadSymbolRelief(copy);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

it('gives every relief page a pack, its maps and both framings', () => {
  expect(Object.keys(settings).length).toBeGreaterThan(0);
  const used = [];
  for (const [id, relief] of Object.entries(settings)) {
    expect(Object.keys(pilots)).toContain(id);
    const files = reliefMaps(id, relief);
    expect(Object.keys(files.views)).toEqual(Object.keys(VIEWS));
    for (const view of Object.values(files.views)) used.push(view.depth, view.back);
    for (const scene of Object.keys(files.scenes)) expect(pilots[id].scenes.map((entry) => entry.id)).toContain(scene);
    used.push(...Object.values(files.scenes));
  }
  // The pages whose painted matter moves keep their maps in the same folder.
  for (const [id, matter] of Object.entries(loadSymbolMatter(path.join(path.dirname(file), 'symbol-matter.json')))) {
    const files = matterMaps(id, matter);
    used.push(...Object.values(files.views).flatMap((view) => Object.values(view)), ...Object.values(files.scenes));
  }
  // The French reading also animates three borrowed scenes and five related symbols.
  const readings = require('../../docs-src/config/symbol-scene-readings.json');
  for (const [id, locales] of Object.entries(readings)) {
    expect(settings[id]).toBeDefined();
    for (const { scenes, related } of Object.values(locales)) {
      for (const { cover, role } of scenes) {
        expect(packs[cover][role]).toBeDefined();
        if (cover !== id) used.push(cover + '-' + role + '.png');
      }
      for (const { symbol } of related) {
        if (!used.includes(symbol + '-hero.png')) used.push(symbol + '-hero.png');
      }
    }
  }
  expect(fs.readdirSync(maps).sort()).toEqual(used.sort());
});

it('places the two pack textures in the depth of each framing', () => {
  for (const [id, relief] of Object.entries(settings)) {
    for (const name of Object.keys(VIEWS)) {
      const view = reliefView(relief, name, pilots[id], packs[id], (texture) => `/${texture}.webp`);
      expect(view.far).toBeLessThan(view.focus);
      expect(view.pivot).toEqual(relief[name].subject);
      expect(view.layers.map((layer) => layer.src)).toEqual(['/layer.webp', '/accent.webp']);
      for (const layer of view.layers) {
        expect(layer.box).toHaveLength(4);
        expect(layer.attach === true || typeof layer.z === 'number').toBe(true);
      }
      // The rays take their plane between the far plane and the subject; the engine reads a depth.
      if (relief[name].life?.rays) {
        expect(view.life.rays.plane).toBeUndefined();
        expect(view.life.rays.z).toBeGreaterThan(view.far);
      }
    }
  }
});

it('refuses a setting the engine would not read', () => {
  const [id] = Object.keys(settings);
  expect(() => loadEdited((symbols) => { symbols[id].landscape.sharpness = 1; })).toThrow(/unknown key "sharpness"/);
  expect(() => loadEdited((symbols) => { symbols[id].layers = ['front']; })).toThrow(/expected two roles/);
  expect(() => loadEdited((symbols) => { symbols[id].portrait.far = symbols[id].portrait.focus; })).toThrow(/behind the focus plane/);
  expect(() => loadEdited((symbols) => { delete symbols[id].landscape.light; })).toThrow(/missing "light"/);
});
