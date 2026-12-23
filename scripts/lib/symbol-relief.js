'use strict';
// Relief des tableaux de symboles (docs-src/static/js/symbol-relief) : lit et contrôle les réglages de
// docs-src/config/symbol-relief.json, et en tire ce que le moteur attend. Les fiches du site
// (generate-symbol-pages.js) et la page du prototype (tools/prototypes/symbol-relief) partagent ce calcul.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { atlasSixBox } = require('./atlas-motion');

// Un réglage par cadrage du héros : le paysage (rôle hero) et le portrait recomposé.
const VIEWS = { landscape: 'hero', portrait: 'portrait' };
// Où une texture du pack se tient dans la profondeur, et ce qui la masque.
const LAYER_ROLES = ['beyond', 'far', 'mid', 'front', 'attach', 'surface'];
const LIFE_KEYS = ['bursts', 'burstK', 'warm', 'sky', 'skyR', 'skyHide', 'water', 'lamps', 'rays', 'flows'];
// Le niveau servi sur le site : l'amplitude et le rendu « Cinéma » choisis par Thanh sur le prototype.
// Les fiches de symbol-relief.json gardent en plus leur rendu d'origine au pixel près (`exact`).
const SITE_LEVEL = { intensity: 2, cine: 1 };
// Une scène ouverte : même rendu, vignette et flou plus légers sur une petite image.
const SCENE_LOOK = { vignette: 0.3, dof: 1.6 };

const round = (value) => Number(value.toFixed(3));

function loadSymbolRelief(file) {
  const document = JSON.parse(fs.readFileSync(file, 'utf8'));
  const where = path.basename(file);
  const fail = (at, message) => { throw new Error(`Symbol relief (${where}) ${at}: ${message}`); };
  const object = (value, at, keys, required = []) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) fail(at, 'expected an object');
    for (const key of Object.keys(value)) if (!keys.includes(key)) fail(at, `unknown key "${key}"`);
    for (const key of required) if (!Object.hasOwn(value, key)) fail(at, `missing "${key}"`);
    return value;
  };
  const number = (value, at, min, max) => {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) fail(at, `expected a number from ${min} to ${max}`);
  };
  const numbers = (value, at, length) => {
    if (!Array.isArray(value) || (length && value.length !== length) || value.some((item) => typeof item !== 'number' || !Number.isFinite(item))) {
      fail(at, length ? `expected ${length} numbers` : 'expected a list of numbers');
    }
  };
  const point = (value, at) => {
    numbers(value, at, 2);
    value.forEach((item, index) => number(item, `${at}[${index}]`, 0, 1));
  };

  object(document, 'root', ['schema', 'note', 'symbols'], ['symbols']);
  object(document.symbols, 'symbols', Object.keys(document.symbols));
  for (const [id, settings] of Object.entries(document.symbols)) {
    object(settings, id, ['layers', ...Object.keys(VIEWS), 'spark', 'motes', 'scenes'], ['layers', ...Object.keys(VIEWS)]);
    if (!Array.isArray(settings.layers) || settings.layers.length !== 2 || settings.layers.some((role) => !LAYER_ROLES.includes(role))) {
      fail(`${id}.layers`, `expected two roles among ${LAYER_ROLES.join(', ')}`);
    }
    for (const name of Object.keys(VIEWS)) {
      const at = `${id}.${name}`;
      const view = object(settings[name], at, ['subject', 'focus', 'farAt', 'far', 'light', 'dofFocus', 'life'], ['subject', 'focus', 'far', 'light']);
      point(view.subject, `${at}.subject`);
      point(view.light, `${at}.light`);
      if (Object.hasOwn(view, 'farAt')) point(view.farAt, `${at}.farAt`);
      number(view.focus, `${at}.focus`, 0, 1);
      number(view.far, `${at}.far`, 0, 1);
      if (view.far >= view.focus) fail(`${at}.far`, 'the far plane must lie behind the focus plane');
      if (Object.hasOwn(view, 'dofFocus')) number(view.dofFocus, `${at}.dofFocus`, 0, 1);
      if (Object.hasOwn(view, 'life')) {
        const life = object(view.life, `${at}.life`, LIFE_KEYS);
        if (Object.hasOwn(life, 'rays')) {
          object(life.rays, `${at}.life.rays`, ['from', 'angle', 'spread', 'strength', 'plane', 'count', 'reach', 'color'], ['from', 'angle', 'plane']);
          number(life.rays.plane, `${at}.life.rays.plane`, 0, 2);
        }
        for (const key of ['bursts', 'lamps']) {
          if (!Object.hasOwn(life, key)) continue;
          if (!Array.isArray(life[key])) fail(`${at}.life.${key}`, 'expected a list');
          life[key].forEach((item, index) => numbers(item, `${at}.life.${key}[${index}]`, 8));
        }
        if (Object.hasOwn(life, 'flows') && (!Array.isArray(life.flows) || life.flows.length > 2)) fail(`${at}.life.flows`, 'expected at most two flows');
      }
    }
    if (Object.hasOwn(settings, 'spark')) numbers(settings.spark, `${id}.spark`, 4);
    if (Object.hasOwn(settings, 'motes')) {
      object(settings.motes, `${id}.motes`, ['density', 'fall', 'alpha', 'radius', 'color'], ['density', 'fall', 'alpha', 'radius', 'color']);
      numbers(settings.motes.color, `${id}.motes.color`, 3);
    }
    if (Object.hasOwn(settings, 'scenes')) {
      object(settings.scenes, `${id}.scenes`, Object.keys(settings.scenes));
      for (const [scene, planes] of Object.entries(settings.scenes)) {
        object(planes, `${id}.scenes.${scene}`, ['focus', 'far'], ['focus', 'far']);
        number(planes.focus, `${id}.scenes.${scene}.focus`, 0, 1);
        number(planes.far, `${id}.scenes.${scene}.far`, 0, 1);
      }
    }
  }
  return document.symbols;
}

// Le rôle d'une texture dans la profondeur : où elle se tient et ce qui la masque.
function place(role, layer, view) {
  if (role === 'beyond') return { ...layer, z: round(view.far - 0.16), behind: round(view.far + 0.09), lit: [0.07, 0.17] }; // derrière une vitre
  if (role === 'far') return { ...layer, z: round(view.far), behind: round(view.far + 0.2) };                             // au loin, masquée par le premier plan
  if (role === 'mid') return { ...layer, z: round(view.focus - 0.2), behind: round(view.focus - 0.07) };                  // derrière le sujet
  if (role === 'front') return { ...layer, z: round(view.focus + 0.2) };                                                  // devant le sujet
  if (role === 'attach') return { ...layer, attach: true };                                                              // lumière fixée à la surface
  if (role === 'surface') return { ...layer, attach: true, behind: round(view.focus + 0.14) };                            // fixée à l'eau, masquée par le premier plan
  throw new Error(`Symbol relief: unknown layer role ${role}`);
}

// Scène vivante d'un cadrage : les rayons prennent leur plan entre le fond et le sujet.
function life(view) {
  if (!view.life) return undefined;
  const { rays, ...rest } = view.life;
  if (!rays) return rest;
  const { plane, ...ray } = rays;
  return { ...rest, rays: { ...ray, z: round(view.far + (view.focus - view.far) * plane) } };
}

// Les fichiers de cartes d'un symbole : profondeur et fond prolongé de chaque cadrage, profondeur de chaque scène.
function reliefMaps(id, settings) {
  const views = {};
  for (const [name, role] of Object.entries(VIEWS)) views[name] = { depth: `${id}-${role}.png`, back: `${id}-${role}-back.webp` };
  const scenes = {};
  for (const scene of Object.keys(settings.scenes || {})) scenes[scene] = `${id}-scene-${scene}.png`;
  return { views, scenes };
}

// Le réglage d'un cadrage tel que le moteur le lit, sans ses adresses : plans, lumière, scène vivante et les
// deux textures du pack placées dans la profondeur (mêmes boîtes et mouvements que le moteur commun).
function reliefView(settings, name, pilot, assets, layerSrc) {
  const view = settings[name];
  const painting = assets[VIEWS[name]];
  return {
    focus: view.focus,
    far: view.far,
    light: view.light,
    pivot: view.subject,
    dofFocus: view.dofFocus,
    life: life(view),
    layers: pilot.motion.hero[name].map((layer, index) => {
      const out = { src: layerSrc(layer.texture), box: atlasSixBox(layer.place, painting, assets[layer.texture]), motion: layer.motion, dur: layer.dur, op: layer.op };
      for (const key of ['move', 'copies', 'blend']) if (layer[key] !== undefined) out[key] = layer[key];
      return place(settings.layers[index], out, view);
    }),
  };
}

// Le moteur servi : un seul dossier, au nom de son empreinte, à côté des cartes (scripts/build-symbol-relief.js).
function reliefEngine(dir) {
  const engines = fs.readdirSync(dir).filter((name) => /^[a-f0-9]{12}$/.test(name));
  if (engines.length !== 1) throw new Error(`Symbol relief: expected one engine in ${dir}, found ${engines.join(', ') || 'none'}`);
  const hash = crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, engines[0], 'symbol-relief.js'))).digest('hex').slice(0, 12);
  if (hash !== engines[0]) throw new Error(`Symbol relief: symbol-relief.js hashes to ${hash}, not ${engines[0]}: run npm run docs:build:relief`);
  return engines[0];
}

module.exports = { reliefEngine, VIEWS, SITE_LEVEL, SCENE_LOOK, loadSymbolRelief, reliefMaps, reliefView };
