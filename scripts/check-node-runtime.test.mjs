import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { runtimeRefusal } from './check-node-runtime.mjs';

const pinned = `v${readFileSync(new URL('../.nvmrc', import.meta.url), 'utf8').trim()}`;

test('only the pinned Node passes, and the refusal says how to rerun', () => {
  assert.equal(runtimeRefusal(pinned, pinned), null);
  const refusal = runtimeRefusal('v26.12.1', 'v26.13.1');
  assert.match(refusal, /Node v26\.13\.1 is required \(\.nvmrc\); this is v26\.12\.1/);
  assert.match(refusal, /mise exec -- npm run verify:pr/);
  // Another patch of the same line is another runtime: the journeys refuse it too.
  assert.notEqual(runtimeRefusal(pinned.replace(/\d+$/, patch => String(Number(patch) + 1)), pinned), null);
});

test('the command exits 0 under the pinned Node and 1 under any other', () => {
  const run = spawnSync(process.execPath, [fileURLToPath(new URL('./check-node-runtime.mjs', import.meta.url))], { encoding: 'utf8' });
  assert.equal(run.status, process.version === pinned ? 0 : 1, run.stderr);
});

// One Node for every place that picks one: a build image or an engines range
// left behind runs another runtime than the checks did.
test('mise, the EAS builds, the CircleCI image and every engines range name the Node of .nvmrc', () => {
  const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  const version = pinned.slice(1);
  const named = {
    'mise.toml': /^node\s*=\s*"([^"]+)"/m.exec(read('mise.toml'))?.[1],
    '.circleci/config.yml': /image:\s*cimg\/node:(\S+)/.exec(read('.circleci/config.yml'))?.[1],
  };
  for (const file of ['eas.json', 'apps/meditation/eas.json']) {
    // A profile builds with its own `node` or the one it inherits: one that leaves
    // the chain builds with the image's default.
    const builds = JSON.parse(read(file)).build ?? {};
    const resolved = (name, seen = []) => (builds[name] === undefined || seen.includes(name) ? undefined
      : builds[name].node ?? (builds[name].extends ? resolved(builds[name].extends, [...seen, name]) : undefined));
    assert.ok(Object.keys(builds).length > 0, `${file} has build profiles`);
    for (const profile of Object.keys(builds)) named[`${file} build.${profile}`] = resolved(profile);
  }
  for (const [where, value] of Object.entries(named)) assert.equal(value, version, where);
  const major = Number(version.split('.')[0]);
  for (const file of ['package.json', 'apps/meditation/package.json', 'apps/site/package.json', 'tools/e2e/package.json', 'tools/expo-agent/package.json']) {
    assert.equal(JSON.parse(read(file)).engines?.node, `>=${version} <${major + 1}`, `${file} engines.node`);
  }
});
