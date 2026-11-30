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
