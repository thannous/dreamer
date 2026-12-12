import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { HEAVY_LOCK, normaliseConfig, releaseTurn, runSerial, runShell } from './verify-local.mjs';
import { fixtureLock } from './test-support/fixture-lock.mjs';

test('scratch checks nest only inside an existing supervised Mac batch', () => {
  const root = 'scratch';
  const own = join(root, 'heavy.lock');
  const parent = { VERIFY_LOCAL_RUN_ID: '1122334455667788', VERIFY_LOCAL_HEAVY_LOCK_HELD: HEAVY_LOCK };
  assert.equal(fixtureLock(root, parent, 'darwin'), HEAVY_LOCK);
  assert.equal(fixtureLock(root, parent, 'linux'), own);
  assert.equal(fixtureLock(root, parent, 'win32'), own);
  for (const env of [{}, { ...parent, VERIFY_LOCAL_RUN_ID: '' },
    { ...parent, VERIFY_LOCAL_HEAVY_LOCK_HELD: undefined }, { ...parent, VERIFY_LOCAL_HEAVY_LOCK: 'other' }]) {
    assert.equal(fixtureLock(root, env, 'darwin'), own);
  }
  const custom = { ...parent, VERIFY_LOCAL_HEAVY_LOCK: 'custom', VERIFY_LOCAL_HEAVY_LOCK_HELD: 'custom' };
  const result = runShell('fixture', {
    cwd: root, platform: 'darwin', shell: '/bin/sh', log() {},
    env: { ...custom, VERIFY_LOCAL_HEAVY_LOCK: fixtureLock(root, custom, 'darwin') },
    flock: () => assert.fail('nested check tried to take another lock'),
    execute(shell, args) {
      assert.deepEqual(args, ['-c', 'fixture']);
      return { status: 7 };
    },
  });
  assert.equal(result.status, 7);
});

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

test('generic sharded commands reacquire the lock for collection with one fresh campaign ID', () => {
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

test('only the fixed site collector runs after teardown without another PR turn or heavy lock', () => {
  const check = { name: 'testerarmy-site', command: 'npm run test:testerarmy:site', e2eShards: 4 };
  for (const [failAt, code] of [[0, 0], [1, 7], [4, 143], [5, 9], [5, 137]]) {
    let turns = 0;
    const calls = [];
    const options = {
      cwd: 'isolated', env: { VERIFY_LOCAL_HEAVY_LOCK: 'machine', E2E_SITE_ALL_LOCALES: '1' },
      platform: 'darwin', shell: '/bin/sh', log() {}, flock: () => true, execute: () => ({ status: 0 }),
      supervise(lock, program, args, { cwd, env }) {
        calls.push(env.E2E_CAMPAIGN_ID);
        assert.equal(cwd, 'isolated');
        assert.equal(env.E2E_SITE_SHARDS, '4');
        assert.equal(env.E2E_SITE_ALL_LOCALES, '1');
        if (calls.length <= 4) {
          assert.equal(lock, 'machine');
          assert.equal(env.VERIFY_LOCAL_HEAVY_LOCK_HELD, lock);
          assert.equal(turns, calls.length);
          assert.deepEqual(args, ['-c', check.command + ' -- run --shard ' + turns + '/4']);
        } else {
          assert.equal(lock, null);
          assert.equal(env.VERIFY_LOCAL_HEAVY_LOCK_HELD, undefined);
          assert.equal(program, process.execPath);
          assert.deepEqual(args, ['tools/e2e/run.mjs', 'site', 'web', 'collect']);
        }
        return { status: calls.length === failAt ? code : 0 };
      },
    };
    const run = runSerial(check, options, () => turns++);
    assert.equal(run.status, code);
    assert.equal(!!run.killed, code > 128);
    assert.equal(calls.length, failAt || 5);
    assert.equal(turns, Math.min(4, calls.length));
    assert.match(calls[0], /^[a-f0-9]{32}$/);
    assert.equal(new Set(calls).size, 1);
  }
});
