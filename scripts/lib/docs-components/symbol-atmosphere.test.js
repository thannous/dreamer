'use strict';

const manifest = require('../../../data/site-manifest.json');
const packs = require('../../../docs-src/config/symbol-atlas-six-assets.json');
const { atlasSixLayerSrc } = require('../atlas-motion');
const { focusHero, frameSceneLights, sharedTextures, symbolAtmosphere } = require('./symbol-atmosphere');

const symbols = Object.values(manifest.collections.symbols.entries)
  .filter(entry => entry.type === 'symbol')
  .map(entry => ({ id: entry.id.slice('symbol.'.length) }));
const shared = sharedTextures(packs);
const drawings = symbols.map(symbol => symbolAtmosphere(symbol, packs[symbol.id], shared));

it('pairs the winter paintings with their own traces and two registered effects in every framing', () => {
  const { symbols: brief } = require('../../../data/symbol-lots/lot-260/images.json');
  const { symbols: artwork } = require('../../../data/symbol-lots/lot-260/artwork.json');
  const paths = new Map(symbols.map(({ id }, index) => [id, drawings[index].flight]));
  const hashes = new Set();
  expect(Object.keys(artwork).sort()).toEqual(brief.map(s => s.id).sort());
  for (const symbol of brief) {
    const { sceneIds, motion, sources } = artwork[symbol.id];
    paths.set(symbol.id, symbolAtmosphere(symbol, packs[symbol.id], shared).flight);
    expect(sceneIds).toHaveLength(3);
    expect(Object.keys(sources).sort()).toEqual([
      'hero', 'portrait', 'plate', 'layer', 'accent', ...sceneIds.map(id => 'scene-' + id),
    ].sort());
    for (const hash of Object.values(sources)) {
      expect(hash).toMatch(/^[a-f0-9]{64}$/);
      hashes.add(hash);
    }
    const scenes = sceneIds.map(id => motion.scenes[id] ?? motion.thumb);
    for (const pair of [motion.hero.landscape, motion.hero.portrait, motion.plate, ...scenes]) {
      expect(pair.map(layer => layer.texture)).toEqual(['layer', 'accent']);
      expect(pair[0].place.at).not.toEqual(pair[1].place.at);
      expect(pair[0].dur).not.toEqual(pair[1].dur);
      for (const { place } of pair) {
        expect(place.at).toHaveLength(2);
        expect(place.at.every(n => n >= 0 && n <= 1)).toBe(true);
        expect(place.zoom).toBeGreaterThanOrEqual(0.1);
        expect(place.zoom).toBeLessThanOrEqual(4);
      }
    }
  }
  expect(new Set(paths.values()).size).toBe(paths.size);
  expect(hashes.size).toBe(160);
});

it('gives each symbol its own continuous light path and secondary detail in both framings', () => {
  for (const key of ['flight', 'lines']) {
    const paths = drawings.map(d => d[key].replace(/[ ,]+/g, ' '));
    expect(new Set(paths).size).toBe(symbols.length);
  }
  for (const drawing of drawings) {
    expect(drawing.flight).toMatch(/^M[CLQST0-9., -]+$/);
    expect(drawing.lines).toMatch(/^M[MCLQSTZ0-9., -]+$/);
    for (const [x, y, width] of [drawing.landscape, drawing.portrait]) {
      expect(x - width / 2).toBeGreaterThanOrEqual(0);
      expect(x + width / 2).toBeLessThanOrEqual(100);
      expect(width).toBeGreaterThan(0);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(70);
    }
  }
});

it('replaces every reused texture even across roles, leaving unique artwork alone', () => {
  const sources = symbols.flatMap(({ id }, index) => {
    if (!packs[id]) return [];
    return ['layer', 'accent'].map((role, i) => ({
      digest: atlasSixLayerSrc(packs[id][role], 960).split('-').pop(),
      replaced: drawings[index].replace.includes(i === 0 ? 'a' : 'b'),
    }));
  });
  const counts = new Map();
  for (const { digest } of sources) counts.set(digest, (counts.get(digest) || 0) + 1);
  expect(sources.filter(s => s.replaced)).toEqual(sources.filter(s => counts.get(s.digest) > 1));
});

it('bounds large moving surfaces without stretching or moving a registered light', () => {
  const light = { motion: 'pulse', box: [0.2, 0.4, 0.1, 0.2] };
  const flow = { motion: 'flow', copies: 2, box: [-0.1, 0, 1.2, 0.9] };
  const scenes = { landscape: { layers: [light, flow] } };
  focusHero({ atmosphere: { landscape: [34, 30, 42], replace: [] }, surfaces: [{ name: 'hero', scenes }] });
  expect(light.box).toEqual([0.2, 0.4, 0.1, 0.2]);
  expect(flow.box[2]).toBeLessThanOrEqual(0.5);
  expect(flow.box[3] / flow.box[2]).toBeCloseTo(0.75);
  expect(flow.copies).toBe(1);
});

it('separates moving planes with matching bounds and preserves explicit depth', () => {
  const flow = { motion: 'flow', box: [0, 0, 1, 1] };
  const drift = { motion: 'drift', box: [0, 0, 1, 1] };
  const fixed = { ...flow, depth: [0, -0.5] };
  const scenes = {
    landscape: { layers: [flow, drift] },
    portrait: { layers: [fixed, { ...drift }] },
  };
  focusHero({ atmosphere: drawings[0], surfaces: [{ name: 'hero', scenes }] });
  expect(flow.box).toEqual(drift.box);
  expect(flow.depth[0] * drift.depth[0]).toBeLessThan(0);
  expect(Math.abs(flow.depth[1])).toBeGreaterThan(Math.abs(drift.depth[1]));
  expect(fixed.depth).toEqual([0, -0.5]);
});

it('keeps the whale glint inside the thumbnail and expanded scene without cropping other art', () => {
  const box = [0.325, -0.275, 0.55, 0.55];
  const wash = [-0.3, -0.3, 1.6, 1.6];
  const surfaces = ['scene-proche', 'scene-proche-expanded', 'plate'].map(name => ({
    name, scenes: { proche: { layers: [
      { channel: 'a', box }, { channel: 'b', box }, { channel: 'b', box: wash },
    ] } },
  }));
  frameSceneLights({ atmosphere: { replace: ['b'] }, surfaces });
  for (const surface of surfaces) {
    const [original, glint, oversized] = surface.scenes.proche.layers;
    expect(original.box).toEqual(box);
    expect(oversized.box).toEqual(wash);
    expect(glint.box).toEqual(surface.name === 'plate' ? box : [0.325, 0, 0.55, 0.55]);
  }
});
