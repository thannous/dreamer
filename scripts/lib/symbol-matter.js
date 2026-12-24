'use strict';
// Matière vivante des tableaux de symboles : lit et contrôle docs-src/config/symbol-matter.json, et en tire ce
// que le moteur (docs-src/symbol-relief) attend. Une fiche y décrit ses deux cadrages : où est le sujet, d'où vient
// la lumière, et quelles zones peintes bougent (eau, nuages, étoffe, flamme…). Les formes `mask` servent à peindre
// les masques (tools/prototypes/symbol-relief/masks.py) ; elles restent hors des pages.
const fs = require('fs');
const path = require('path');
const { VIEWS } = require('./symbol-relief');

const COMMON = ['kind', 'mask', 'feather', 'spread', 'hard'];
// Les matières du moteur et leurs réglages (docs-src/symbol-relief/matter.js) ; le test compare les deux listes.
const MATTER = {
  water: ['horizon', 'center', 'amp', 'scale', 'speed', 'gain', 'shade', 'swell', 'rain'],
  stream: ['heading', 'drift', 'cycle', 'amp', 'scale', 'speed', 'gain'],
  clouds: ['heading', 'drift', 'cycle', 'amp', 'scale', 'speed', 'shade'],
  smoke: ['heading', 'drift', 'cycle', 'amp', 'scale', 'speed', 'shade'],
  fire: ['drift', 'cycle', 'amp', 'scale', 'speed', 'gain'],
  wind: ['heading', 'amp', 'scale', 'speed', 'flutter', 'anchor', 'reach'],
  cloth: ['heading', 'amp', 'scale', 'speed', 'fold', 'anchor', 'reach'],
  swing: ['amp', 'speed', 'phase', 'anchor'],
  wing: ['heading', 'amp', 'speed', 'phase', 'gain', 'anchor'],
  breath: ['amp', 'speed', 'gain', 'anchor'],
  stars: ['gain', 'speed', 'shooting', 'threshold'],
  lamps: ['gain', 'speed', 'halo', 'scale', 'threshold'],
  glow: ['gain', 'speed', 'reach', 'color', 'anchor'],
  storm: ['gain', 'radius'],
  bolt: ['rest', 'gain'],
  mist: ['heading', 'opacity', 'scale', 'speed', 'brightness', 'shade', 'drift', 'threshold'],
  caustics: ['gain', 'scale', 'speed', 'amp'],
  sheen: ['heading', 'gain', 'width', 'period', 'glint'],
  pulse: ['gain', 'reach', 'period', 'threshold', 'anchor'],
};
// Sans attache, ces matières n'ont pas de sens.
const ANCHORED = ['swing', 'wing', 'glow', 'pulse', 'breath'];
const AIR = ['dust', 'pollen', 'fireflies', 'snow', 'rain', 'petals', 'leaves', 'embers', 'sparks', 'bubbles', 'spray'];
const AIR_KEYS = ['kind', 'count', 'size', 'wind', 'z', 'color', 'strength', 'lit', 'from', 'life', 'box'];
const VIEW_KEYS = ['subject', 'focus', 'far', 'light', 'lightGain', 'lightColor', 'amplitude', 'back', 'dofFocus', 'zones', 'air', 'shafts', 'flashes', 'look'];
const SHAFT_KEYS = ['from', 'strength', 'threshold', 'front', 'radius', 'length', 'color'];
const LOOK_KEYS = ['dof', 'band', 'maxBlur', 'bloom', 'bloomAt', 'vignette', 'grain'];
const SHAPES = ['text', 'points', 'box', 'polygon', 'ellipse', 'line', 'luma', 'depth', 'bright'];
const SHAPE_KEYS = [...SHAPES, 'threshold', 'out', 'sam', 'soft', 'op'];
// Le moteur divise par ces réglages.
const DIVISORS = ['speed', 'cycle', 'period', 'width', 'radius', 'reach', 'life', 'length'];
const MASK_ONLY = ['mask', 'feather', 'spread', 'hard'];
// Le rendu des fiches à matière vivante : mise au point, halo, vignette et grain légers.
const MATTER_LOOK = { dof: 1, band: 0.16, maxBlur: 0.45, bloom: 0.5, bloomAt: 0.72, vignette: 0.35, grain: 0.02 };
// Une scène ouverte est une petite image : même rendu, flou plus discret.
const MATTER_SCENE_LOOK = { dof: 0.7, band: 0.2, maxBlur: 0.4, bloom: 0.35, bloomAt: 0.72, vignette: 0.3, grain: 0.015 };

function loadSymbolMatter(file) {
  const document = JSON.parse(fs.readFileSync(file, 'utf8'));
  const where = path.basename(file);
  const fail = (at, message) => { throw new Error(`Symbol matter (${where}) ${at}: ${message}`); };
  const object = (value, at, keys, required = []) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) fail(at, 'expected an object');
    for (const key of Object.keys(value)) if (!keys.includes(key)) fail(at, `unknown key "${key}"`);
    for (const key of required) if (!Object.hasOwn(value, key)) fail(at, `missing "${key}"`);
    return value;
  };
  const list = (value, at, max) => {
    if (!Array.isArray(value) || value.length > max) fail(at, `expected a list of ${max} at most`);
    return value;
  };
  const number = (value, at, min, max) => {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) fail(at, `expected a number from ${min} to ${max}`);
  };
  const numbers = (value, at, length, min, max) => {
    if (!Array.isArray(value) || value.length !== length) fail(at, `expected ${length} numbers`);
    value.forEach((item, index) => number(item, `${at}[${index}]`, min, max));
  };
  // Réglages numériques d'une zone ou d'un air : un nombre, un point (anchor) ou une couleur.
  const settings = (value, at, skip) => {
    for (const [key, item] of Object.entries(value)) {
      if (skip.includes(key)) continue;
      if (key === 'anchor') numbers(item, `${at}.anchor`, 2, -3, 4);
      else if (key === 'color') numbers(item, `${at}.color`, 3, 0, 2);
      else if (key === 'wind' || key === 'z') numbers(item, `${at}.${key}`, 2, -3, 3);
      else if (key === 'from' || key === 'box') numbers(item, `${at}.${key}`, 4, -0.5, 1.5);
      else number(item, `${at}.${key}`, DIVISORS.includes(key) ? 0.01 : -360, 1000);
    }
  };

  object(document, 'root', ['schema', 'note', 'symbols'], ['symbols']);
  object(document.symbols, 'symbols', Object.keys(document.symbols));
  for (const [id, symbol] of Object.entries(document.symbols)) {
    object(symbol, id, [...Object.keys(VIEWS), 'scenes'], [...Object.keys(VIEWS), 'scenes']);
    for (const name of Object.keys(VIEWS)) {
      const at = `${id}.${name}`;
      const view = object(symbol[name], at, VIEW_KEYS, ['subject', 'focus', 'far', 'light']);
      numbers(view.subject, `${at}.subject`, 2, 0, 1);
      numbers(view.light, `${at}.light`, 2, -0.5, 1.5);
      for (const key of ['focus', 'far', 'dofFocus']) if (Object.hasOwn(view, key)) number(view[key], `${at}.${key}`, 0, 1);
      if (Object.hasOwn(view, 'lightGain')) number(view.lightGain, `${at}.lightGain`, 0, 1.5);
      if (Object.hasOwn(view, 'amplitude')) number(view.amplitude, `${at}.amplitude`, 0.1, 1.3);
      if (Object.hasOwn(view, 'back') && view.back !== false) fail(`${at}.back`, 'expected false, or nothing');
      if (Object.hasOwn(view, 'lightColor')) numbers(view.lightColor, `${at}.lightColor`, 3, 0, 2);
      list(view.zones ?? [], `${at}.zones`, 3).forEach((zone, index) => {
        const here = `${at}.zones[${index}]`;
        if (!Object.hasOwn(MATTER, zone?.kind)) fail(here, `unknown matter "${zone?.kind}"`);
        object(zone, here, [...COMMON, ...MATTER[zone.kind]], ANCHORED.includes(zone.kind) ? ['mask', 'anchor'] : ['mask']);
        settings(zone, here, ['kind', 'mask', 'hard']);
        if (list(zone.mask, `${here}.mask`, 40).length === 0) fail(`${here}.mask`, 'expected at least one shape');
        zone.mask.forEach((shape, rank) => {
          object(shape, `${here}.mask[${rank}]`, SHAPE_KEYS);
          if (SHAPES.filter((key) => Object.hasOwn(shape, key)).length !== 1) fail(`${here}.mask[${rank}]`, 'expected exactly one shape');
          if (Object.hasOwn(shape, 'op') && !['add', 'and', 'not'].includes(shape.op)) fail(`${here}.mask[${rank}]`, `unknown op "${shape.op}"`);
        });
      });
      list(view.air ?? [], `${at}.air`, 3).forEach((air, index) => {
        const here = `${at}.air[${index}]`;
        object(air, here, AIR_KEYS, ['kind']);
        if (!AIR.includes(air.kind)) fail(here, `unknown air "${air.kind}"`);
        settings(air, here, ['kind']);
      });
      if (Object.hasOwn(view, 'shafts')) {
        const { from, ...shafts } = object(view.shafts, `${at}.shafts`, SHAFT_KEYS, ['from']);
        numbers(from, `${at}.shafts.from`, 2, -0.5, 1.5);
        settings(shafts, `${at}.shafts`, []);
      }
      if (Object.hasOwn(view, 'flashes')) {
        const flashes = object(view.flashes, `${at}.flashes`, ['box', 'period', 'strength'], ['box', 'period']);
        numbers(flashes.box, `${at}.flashes.box`, 4, 0, 1);
        // Éclairs espacés : jamais plus d'une décharge toutes les cinq secondes.
        numbers(flashes.period, `${at}.flashes.period`, 2, 5, 60);
        if (Object.hasOwn(flashes, 'strength')) number(flashes.strength, `${at}.flashes.strength`, 0, 2);
      }
      if (Object.hasOwn(view, 'look')) settings(object(view.look, `${at}.look`, LOOK_KEYS), `${at}.look`, []);
    }
    for (const [scene, planes] of Object.entries(object(symbol.scenes, `${id}.scenes`, Object.keys(symbol.scenes)))) {
      numbers(planes, `${id}.scenes.${scene}`, 3, 0, 1);
    }
  }
  return document.symbols;
}

// Les fichiers d'un symbole : profondeur, fond prolongé et masque des matières de chaque cadrage, profondeur des scènes.
// Un cadrage à pente bornée (`back: false`) ne découvre rien : il n'a pas de fond prolongé.
function matterMaps(id, settings) {
  const views = {};
  for (const [name, role] of Object.entries(VIEWS)) {
    views[name] = { depth: `${id}-${role}.avif` };
    if (settings[name].back !== false) views[name].back = `${id}-${role}-back.avif`;
    if (settings[name].zones?.length) views[name].mask = `${id}-${role}-matter.avif`;
  }
  const scenes = {};
  for (const scene of Object.keys(settings.scenes)) scenes[scene] = `${id}-scene-${scene}.avif`;
  return { views, scenes };
}

// Un cadrage tel que le moteur le lit : les recettes de masques n'y sont plus, le rendu commun est complété.
function matterView(settings, name) {
  const { zones, look, back: _back, ...view } = settings[name];
  if (zones?.length) view.zones = zones.map((zone) => Object.fromEntries(Object.entries(zone).filter(([key]) => !MASK_ONLY.includes(key))));
  if (look) view.look = { ...MATTER_LOOK, ...look };
  return view;
}

module.exports = { MATTER, AIR, MATTER_LOOK, MATTER_SCENE_LOOK, loadSymbolMatter, matterMaps, matterView };
