#!/usr/bin/env node
// Écrit data.js pour la page du prototype, à partir des sources du dépôt : cadrages et mouvements
// des deux textures (symbol-atlas-pilots.json), fichiers publiés (symbol-atlas-six-assets.json),
// version des médias (site-media.json), textes du lot et réglages de relief (relief.json).
//
//   node tools/prototypes/symbol-relief/build.mjs            peintures lues sur le CDN
//   node tools/prototypes/symbol-relief/build.mjs --bundle <dossier>
//                                                           copie autonome : page, moteur, cartes
//                                                           et peintures téléchargées dans <dossier>
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const require = createRequire(import.meta.url);
const { atlasSixBox } = require(path.join(root, 'scripts/lib/atlas-motion.js'));
const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));

const pilots = read('docs-src/config/symbol-atlas-pilots.json');
const assets = read('docs-src/config/symbol-atlas-six-assets.json');
const media = read('docs-src/config/site-media.json');
const storage = read('docs-src/config/site-media-storage.json');
const relief = JSON.parse(fs.readFileSync(path.join(here, 'relief.json'), 'utf8'));

const bundleAt = process.argv.indexOf('--bundle');
const bundle = bundleAt === -1 ? null : path.resolve(process.argv[bundleAt + 1] || '');
const cdn = (file) => `${storage.publicOrigin.replace(/\/$/, '')}/releases/${media.release}${file}`;
const largest = (entry) => entry.webp[String(Math.max(...Object.keys(entry.webp).map(Number)))];
const round = (value) => Number(value.toFixed(3));
const VIEWS = { landscape: 'hero', portrait: 'portrait' };
const downloads = [];

function source(id, role) {
  const file = largest(assets[id][role]);
  if (!bundle) return cdn(file);
  const local = `assets/${id}-${role}.webp`;
  downloads.push([cdn(file), local]);
  return local;
}

// Le rôle d'une texture dans la profondeur : où elle se tient et ce qui la masque.
function place(role, layer, view) {
  if (role === 'beyond') return { ...layer, z: round(view.far - 0.16), behind: round(view.far + 0.09), lit: [0.07, 0.17] }; // derrière une vitre
  if (role === 'far') return { ...layer, z: round(view.far), behind: round(view.far + 0.2) };                             // au loin, masquée par le premier plan
  if (role === 'mid') return { ...layer, z: round(view.focus - 0.2), behind: round(view.focus - 0.07) };                  // derrière le sujet
  if (role === 'front') return { ...layer, z: round(view.focus + 0.2) };                                                  // devant le sujet
  if (role === 'attach') return { ...layer, attach: true };                                                              // lumière fixée à la surface
  if (role === 'surface') return { ...layer, attach: true, behind: round(view.focus + 0.14) };                            // fixée à l'eau, masquée par le premier plan
  throw new Error(`Rôle de relief inconnu : ${role}`);
}

const data = {};
for (const [id, settings] of Object.entries(relief.symbols)) {
  const pilot = pilots[id];
  const text = read(`data/symbol-lots/lot-260/symbols/${id}.json`).locales.fr;
  const views = {};
  for (const [name, role] of Object.entries(VIEWS)) {
    const painting = assets[id][role];
    const view = settings[name];
    views[name] = {
      img: source(id, role),
      size: [painting.width, painting.height],
      depth: `depth/${id}-${role}.png`,
      back: `depth/${id}-${role}-back.webp`,
      focus: view.focus,
      far: view.far,
      light: view.light,
      pivot: view.subject,
      layers: pilot.motion.hero[name].map((layer, index) => {
        const texture = assets[id][layer.texture];
        const out = { src: source(id, layer.texture), box: atlasSixBox(layer.place, painting, texture), motion: layer.motion, dur: layer.dur, op: layer.op };
        for (const key of ['move', 'copies', 'blend']) if (layer[key] !== undefined) out[key] = layer[key];
        return place(settings.layers[index], out, view);
      }),
    };
  }
  data[id] = { id, slug: text.slug, name: text.name, intro: text.shortDescription, ask: text.askYourself, portraitPosition: pilot.portraitPosition || '50% 50%', spark: settings.spark, motes: settings.motes, scroll: pilot.motion.parallax ?? 0.4, views };
}

const out = bundle || here;
if (bundle) {
  fs.mkdirSync(path.join(bundle, 'assets'), { recursive: true });
  fs.mkdirSync(path.join(bundle, 'depth'), { recursive: true });
  for (const file of ['index.html', 'symbol-relief.js']) fs.copyFileSync(path.join(here, file), path.join(bundle, file));
  for (const file of fs.readdirSync(path.join(here, 'depth'))) fs.copyFileSync(path.join(here, 'depth', file), path.join(bundle, 'depth', file));
  for (const [url, local] of new Map(downloads)) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${response.status} ${url}`);
    fs.writeFileSync(path.join(bundle, local), Buffer.from(await response.arrayBuffer()));
  }
}
fs.writeFileSync(path.join(out, 'data.js'), `window.RELIEF_DATA = ${JSON.stringify(data, null, 1)};\n`);
console.log(`data.js écrit dans ${out} (${Object.keys(data).join(', ')})${bundle ? `, ${new Set(downloads.map((d) => d[1])).size} peintures et textures téléchargées` : ''}`);
