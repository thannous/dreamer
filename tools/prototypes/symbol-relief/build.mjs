#!/usr/bin/env node
// Monte le banc de réglage du relief dans un dossier, à partir des sources du site : la page (index.html),
// le moteur et les cartes servis par le site (docs-src/static/js/symbol-relief), les réglages
// (docs-src/config/symbol-relief.json, lus par scripts/lib/symbol-relief.js comme pour les fiches), les
// cadrages et mouvements des deux textures (symbol-atlas-pilots.json), les peintures publiées
// (symbol-atlas-six-assets.json, version des médias de site-media.json) et la fiche du symbole telle que le
// site la publie : textes du lot, titres de rubriques et scènes de l'atlas, symboles associés.
//
//   node tools/prototypes/symbol-relief/build.mjs --bundle <dossier> [--symbols <id,id,…>]
//       copie autonome : page, moteur, cartes, data.js et peintures téléchargées dans <dossier>
//       --symbols limite le banc aux symboles nommés (par défaut, tous ceux des réglages)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const require = createRequire(import.meta.url);
const { VIEWS, loadSymbolRelief, reliefMaps, reliefView } = require(path.join(root, 'scripts/lib/symbol-relief.js'));
const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));

const pilots = read('docs-src/config/symbol-atlas-pilots.json');
const assets = read('docs-src/config/symbol-atlas-six-assets.json');
const media = read('docs-src/config/site-media.json');
const storage = read('docs-src/config/site-media-storage.json');
const relief = loadSymbolRelief(path.join(root, 'docs-src/config/symbol-relief.json'));
// Le moteur vit dans un dossier au nom de son empreinte, à côté des cartes.
const served = path.join(root, 'docs-src/static/js/symbol-relief');
const engines = fs.readdirSync(served).filter((name) => fs.existsSync(path.join(served, name, 'symbol-relief.js')));
if (engines.length !== 1) throw new Error(`Un seul moteur attendu dans ${path.relative(root, served)}, trouvé : ${engines.join(', ') || 'aucun'}`);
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
if (bundleAt === -1 || !process.argv[bundleAt + 1]) throw new Error('Usage : node tools/prototypes/symbol-relief/build.mjs --bundle <dossier> [--symbols <id,id,…>]');
const bundle = path.resolve(process.argv[bundleAt + 1]);
const symbolsAt = process.argv.indexOf('--symbols');
const chosen = symbolsAt === -1 ? Object.keys(relief) : String(process.argv[symbolsAt + 1] || '').split(',').filter(Boolean);
if (!chosen.length) throw new Error('--symbols attend une liste d\'identifiants séparés par des virgules');
for (const id of chosen) if (!relief[id]) throw new Error(`Pas de réglage de relief pour « ${id} » dans docs-src/config/symbol-relief.json`);
const cdn = (file) => `${storage.publicOrigin.replace(/\/$/, '')}/releases/${media.release}${file}`;
const largest = (entry) => entry.webp[String(Math.max(...Object.keys(entry.webp).map(Number)))];
const downloads = [];

function source(id, role) {
  const local = `assets/${id}-${role}.webp`;
  downloads.push([cdn(largest(assets[id][role])), local]);
  return local;
}

// La fiche, dans l'ordre et avec les titres de la page publiée (generate-symbol-pages.js, renderAtlasArticle).
function sheet(id, entry, pilot, settings, maps) {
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
    return { id: scene.id, label: scene.variation, img: source(id, `scene-${scene.id}`), question, text: meaning.slice(question.length).trim(), ...(relief ? { depth: `maps/${maps.scenes[scene.id]}`, ...relief } : {}) };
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
const copied = [];
for (const id of chosen) {
  const settings = relief[id];
  const pilot = pilots[id];
  const entry = read(`data/symbol-lots/lot-260/symbols/${id}.json`);
  const text = entry.locales.fr;
  const maps = reliefMaps(id, settings);
  copied.push(...Object.values(maps.views).flatMap((view) => [view.depth, view.back]), ...Object.values(maps.scenes));
  const views = {};
  for (const [name, role] of Object.entries(VIEWS)) {
    const painting = assets[id][role];
    views[name] = {
      img: source(id, role),
      size: [painting.width, painting.height],
      depth: `maps/${maps.views[name].depth}`,
      back: `maps/${maps.views[name].back}`,
      ...reliefView(settings, name, pilot, assets[id], (texture) => source(id, texture)),
    };
  }
  data[id] = { id, slug: text.slug, name: text.name, sheet: sheet(id, entry, pilot, settings, maps), portraitPosition: pilot.portraitPosition || '50% 50%', spark: settings.spark, motes: settings.motes, scroll: pilot.motion.parallax ?? 0.4, views };
}

fs.mkdirSync(path.join(bundle, 'assets'), { recursive: true });
fs.mkdirSync(path.join(bundle, 'maps'), { recursive: true });
fs.copyFileSync(path.join(here, 'index.html'), path.join(bundle, 'index.html'));
fs.copyFileSync(path.join(served, engines[0], 'symbol-relief.js'), path.join(bundle, 'symbol-relief.js'));
for (const file of copied) fs.copyFileSync(path.join(served, 'maps', file), path.join(bundle, 'maps', file));
const wanted = new Map(downloads.map(([url, local]) => [local, url]));
for (const [local, url] of wanted) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  fs.writeFileSync(path.join(bundle, local), Buffer.from(await response.arrayBuffer()));
}
fs.writeFileSync(path.join(bundle, 'data.js'), `window.RELIEF_DATA = ${JSON.stringify(data, null, 1)};\n`);
console.log(`Banc écrit dans ${bundle} (${Object.keys(data).join(', ')}), ${wanted.size} peintures et textures`);
