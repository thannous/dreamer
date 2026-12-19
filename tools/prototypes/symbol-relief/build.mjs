#!/usr/bin/env node
// Écrit data.js pour la page du prototype, à partir des sources du dépôt : cadrages et mouvements
// des deux textures (symbol-atlas-pilots.json), fichiers publiés (symbol-atlas-six-assets.json),
// version des médias (site-media.json), réglages de relief (relief.json) et la fiche du symbole telle
// que le site la publie : textes du lot, titres de rubriques et scènes de l'atlas, symboles associés.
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
const site = read('docs-src/config/site.config.json');
const words = read('docs-src/static/data/symbol-i18n.json').fr;
const atlas = read('docs-src/config/symbol-atlas-locales.json');
const catalog = new Map(read('data/dream-symbols.json').symbols.map((entry) => [entry.id, entry.fr]));
const pageOf = (id) => `https://noctalia.app/fr/${site.symbolsPath.fr}/${catalog.get(id).slug}`;
// La ponctuation française garde ses espaces insécables, comme sur le site.
const french = (text) => String(text).replace(/ ([:;?!»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
// Les renvois [[s:id|texte]] du lot deviennent des liens vers la fiche publiée.
const linked = (html) => french(html).replace(/\[\[s:([a-z0-9-]+)\|([^\]]+)\]\]/g, (match, id, label) => (catalog.has(id) ? `<a href="${pageOf(id)}">${label}</a>` : label));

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

// Scène vivante d'un cadrage : les rayons prennent leur plan entre le fond et le sujet.
function life(view) {
  if (!view.life) return undefined;
  const { rays, ...rest } = view.life;
  if (!rays) return rest;
  const { plane, ...ray } = rays;
  return { ...rest, rays: { ...ray, z: round(view.far + (view.focus - view.far) * plane) } };
}

// La fiche, dans l'ordre et avec les titres de la page publiée (generate-symbol-pages.js, renderAtlasArticle).
function sheet(id, entry, pilot, settings) {
  const text = entry.locales.fr;
  const copy = atlas.copy.fr;
  const [opening, ...reading] = text.p.map(linked);
  const scenes = pilot.scenes.map((scene) => {
    const variation = text.variations.find(([title]) => title === scene.variation);
    if (!variation) throw new Error(`${id} : la variante « ${scene.variation} » manque`);
    // Comme sur le site : la question qui ouvre la carte à part, puis toutes ses phrases.
    const meaning = french(variation[1]);
    const first = meaning.search(/[.?!](\s|$)/);
    const question = first !== -1 && meaning[first] === '?' ? meaning.slice(0, first + 1) : '';
    const relief = (settings.scenes || {})[scene.id];
    return { id: scene.id, label: scene.variation, img: source(id, `scene-${scene.id}`), question, text: meaning.slice(question.length).trim(), ...(relief ? { depth: `depth/${id}-scene-${scene.id}.png`, ...relief } : {}) };
  });
  return {
    kicker: words.dream_symbol,
    category: words.category_names[entry.category],
    title: `${words.h1_prefix} ${text.name}`,
    lead: french(text.shortDescription),
    plate: source(id, 'plate'),
    titles: {
      index: copy.navLabel, meaning: french(words.section_interpretation), scenes: copy.scenes.title, questions: words.section_ask_yourself,
      reading: copy.continuationTitle, variations: words.section_variations, faq: words.section_faq, further: words.section_learn_more, related: words.section_related_symbols,
    },
    scenesHint: copy.scenes.hint,
    scenesChosen: `${copy.scenes.chosen}${copy.chosenSeparator}`,
    opening,
    reading,
    scenes,
    ask: text.askYourself.map(french),
    variations: text.variations.map(([title, body]) => [french(title), french(body)]),
    faq: text.faq.map(([question, answer]) => [french(question), french(answer)]),
    related: entry.relatedSymbols.filter((other) => catalog.has(other)).map((other) => ({ name: catalog.get(other).name, href: pageOf(other) })),
    back: words.back_to_dictionary,
  };
}

const data = {};
for (const [id, settings] of Object.entries(relief.symbols)) {
  const pilot = pilots[id];
  const entry = read(`data/symbol-lots/lot-260/symbols/${id}.json`);
  const text = entry.locales.fr;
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
      dofFocus: view.dofFocus,
      life: life(view),
      layers: pilot.motion.hero[name].map((layer, index) => {
        const texture = assets[id][layer.texture];
        const out = { src: source(id, layer.texture), box: atlasSixBox(layer.place, painting, texture), motion: layer.motion, dur: layer.dur, op: layer.op };
        for (const key of ['move', 'copies', 'blend']) if (layer[key] !== undefined) out[key] = layer[key];
        return place(settings.layers[index], out, view);
      }),
    };
  }
  data[id] = { id, slug: text.slug, name: text.name, sheet: sheet(id, entry, pilot, settings), portraitPosition: pilot.portraitPosition || '50% 50%', spark: settings.spark, motes: settings.motes, scroll: pilot.motion.parallax ?? 0.4, views };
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
