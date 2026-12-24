'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const esbuild = require('../apps/site/dependencies')('esbuild');
const { bundleSymbolRelief } = require('./build-symbol-relief');
const { MATTER, AIR } = require('./lib/symbol-matter');

const root = path.resolve(__dirname, '..');
const served = path.join(root, 'docs-src', 'static', 'js', 'symbol-relief');
const source = path.join(root, 'docs-src', 'symbol-relief');

it('tracks one relief engine, built from its sources and named after its hash', async () => {
  const engines = fs.readdirSync(served).filter((name) => name !== 'maps');
  const { code, hash } = await bundleSymbolRelief();
  expect(engines).toEqual([hash]);
  const tracked = fs.readFileSync(path.join(served, hash, 'symbol-relief.js'));
  expect(crypto.createHash('sha256').update(tracked).digest('hex').slice(0, 12)).toBe(hash);
  expect(tracked.equals(code)).toBe(true);
});

const engine = async (name) => {
  const result = await esbuild.build({ entryPoints: [path.join(source, name)], bundle: true, format: 'cjs', write: false, tsconfigRaw: {} });
  const module = { exports: {} };
  new Function('module', 'exports', result.outputFiles[0].text)(module, module.exports);
  return module.exports;
};

// Flat areas of a depth map are smoothed. A lamp post is narrower than the window: averaged with
// the sky beside it, it caved in and split in two as soon as the painting shifted.
it('smooths a depth map without hollowing out a narrow post', async () => {
  const { prepare } = await engine('depth.js');
  const [width, height, near, far] = [96, 48, 199, 3];
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) pixels[(y * width + x) * 4] = x >= 38 && x < 58 ? near + (x % 3) : far + (x % 2);
  }
  const { data } = prepare(pixels, width, height);
  const row = [...data.subarray(24 * width, 25 * width)].map((value) => value * 255);
  for (let x = 38; x < 58; x += 1) expect(Math.abs(row[x] - near - 1)).toBeLessThan(2);
  for (const x of [5, 20, 75, 90]) expect(Math.abs(row[x] - far)).toBeLessThan(2);
  // The twenty winter pages keep the smoothing they were tuned with.
  expect(prepare(pixels, width, height, true).data[24 * width + 43] * 255).toBeLessThan(near - 5);
});

// The settings are checked before the build, the engine reads them in the browser: both know the same matters.
it('accepts exactly the matters and airs the engine can paint', async () => {
  const { MATTER: matters } = await engine('matter.js');
  expect(Object.keys(MATTER).sort()).toEqual(Object.keys(matters).sort());
  for (const [kind, { defaults }] of Object.entries(matters)) {
    // `anchor` and its `reach` have no default: a zone without them moves as a whole.
    expect(MATTER[kind].filter((key) => !['anchor', 'reach'].includes(key)).sort()).toEqual(Object.keys(defaults).filter((key) => key !== 'reach').sort());
  }
  expect([...AIR].sort()).toEqual(Object.keys((await engine('air.js')).AIR).sort());
});
