'use strict';

const { symbols } = require('../../../data/dream-symbols.json');
const packs = require('../../../docs-src/config/symbol-atlas-six-assets.json');
const { atlasSixLayerSrc } = require('../atlas-motion');
const { focusHero, sharedTextures, symbolAtmosphere } = require('./symbol-atmosphere');

const shared = sharedTextures(packs);
const drawings = symbols.map(symbol => symbolAtmosphere(symbol, packs[symbol.id], shared));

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
