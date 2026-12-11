import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
const meditation = new URL('apps/meditation/', root);
const site = new URL('apps/site/', root);
const read = (directory, file) => JSON.parse(readFileSync(new URL(file, directory), 'utf8'));

function declaration(spec, directory) {
  return spec.startsWith('file:') ? new URL(spec.slice(5), directory).href : spec;
}

test('Dreamer, Lucid and Meditation use the same direct dependency versions and shared overrides', () => {
  const rootManifest = read(root, 'package.json');
  const meditationManifest = read(meditation, 'package.json');
  const rootLock = read(root, 'package-lock.json').packages;
  const meditationLock = read(meditation, 'package-lock.json').packages;
  for (const section of ['dependencies', 'devDependencies']) {
    for (const [name, spec] of Object.entries(meditationManifest[section])) {
      const rootSpec = rootManifest[section][name];
      if (!rootSpec) continue;
      assert.equal(declaration(spec, meditation), declaration(rootSpec, root), name);
      assert.equal(meditationLock[`node_modules/${name}`]?.version, rootLock[`node_modules/${name}`]?.version, name);
    }
  }
  for (const [name, override] of Object.entries(meditationManifest.overrides)) {
    if (Object.hasOwn(rootManifest.overrides, name)) assert.deepEqual(override, rootManifest.overrides[name], name);
  }
});

test('the root-installed site and standalone site have the same direct dependency graph', () => {
  const { dependencies, name } = read(site, 'package.json');
  const rootLock = read(root, 'package-lock.json').packages;
  const siteLock = read(site, 'package-lock.json').packages;
  const packagedSite = `node_modules/${name}`;
  assert.deepEqual(rootLock[packagedSite]?.dependencies, dependencies);
  for (const dependency of Object.keys(dependencies)) {
    const path = `node_modules/${dependency}`;
    const packaged = rootLock[`${packagedSite}/${path}`] ?? rootLock[path];
    assert.equal(packaged?.version, siteLock[path]?.version, dependency);
  }
});
