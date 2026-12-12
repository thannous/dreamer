import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { normaliseConfig, releaseTurn, runSerial } from './verify-local.mjs';

test('a live PR gets a bounded turn outside the release lock, even with repeated calls', t => {
  const root = mkdtempSync(join(tmpdir(), 'turn-'));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const dir = join(root, 'release');
  const log = [];
  const record = line => log.push(line);
  const marker = join(root, 'other.owner');
  const turn = releaseTurn('release', {}, record, 20);
  for (const token of ['corrupt', '99999999 ' + hostname() + ' nonce pr', process.pid + ' ' + hostname() + ' nonce']) {
    writeFileSync(marker, token);
    turn(dir);
  }
  writeFileSync(marker, process.pid + ' ' + hostname() + ' nonce pr');
  releaseTurn('pr', {}, record)(dir);
  releaseTurn('release', { VERIFY_LOCAL_HEAVY_LOCK: 'busy', VERIFY_LOCAL_HEAVY_LOCK_HELD: 'busy' }, record)(dir);
  assert.deepEqual(log, []);
  turn(dir);
  turn(dir);
  assert.equal(log.filter(line => line.includes('yielding')).length, 1);
});

test('each SDK shard and the final collection reacquire the lock with one fresh campaign ID', () => {
  const check = { name: 'site', command: 'npm run site', kinds: ['release'], e2eShards: 2 };
  for (const invalid of [{ kinds: ['pr', 'release'] }, { parallel: true }, { e2eShards: 1 }, { e2eShards: 2.5 }]) {
    assert.throws(() => normaliseConfig({ checks: [{ ...check, ...invalid }] }), /e2eShards/);
  }
  const ids = new Set();
  for (const failAt of [1, 2, 3, 0]) {
    const calls = [];
    let turns = 0;
    const run = runSerial(check, { cwd: 'isolated', env: { E2E_CAMPAIGN_ID: 'caller' } }, () => turns++, (command, { env }) => {
      calls.push(command);
      assert.equal(turns, calls.length);
      assert.equal(env.E2E_SITE_SHARDS, '2');
      assert.notEqual(env.E2E_CAMPAIGN_ID, 'caller');
      ids.add(env.E2E_CAMPAIGN_ID);
      return { status: calls.length === failAt ? 7 : 0, durationMs: 42 };
    });
    assert.equal(run.status, failAt ? 7 : 0);
    assert.deepEqual(calls, ['npm run site -- run --shard 1/2', 'npm run site -- run --shard 2/2', 'npm run site -- collect'].slice(0, failAt || 3));
    assert.equal(run.durationMs, calls.length * 42);
  }
  assert.equal(ids.size, 4);
});
