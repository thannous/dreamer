// Run scheduling, parallel checks and post-status in the same process.
// Their combined duration balances the PR and pre-push suites.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os, { hostname, tmpdir } from 'node:os';
import path, { join } from 'node:path';
import test, { describe } from 'node:test';
import { HEAVY_LOCK, macLane, hasHeadroom, normaliseConfig, posixShell, releaseTurn, runParallel, runSerial, runShell, runLogName, verify, githubSlug, commitStatusFor, statusRefusal, STATUS_DESCRIPTION_MAX, STATUS_NOT_POSTED } from './verify-local.mjs';
import { fixtureLock } from './test-support/fixture-lock.mjs';
import { CONFIG, makeRepository } from './test-support/verify-fixture.mjs';

test('only bounded commands in isolated large Mac copies can share the fleet lock', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'mac-lanes-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  mkdirSync(join(cwd, 'tools/e2e'), { recursive: true });
  const manifest = (folder, extra = {}) => {
    const scripts = folder ? { typecheck: 'node ./node_modules/typescript/bin/tsc --noEmit' } : {
      'test:testerarmy:typecheck': 'npm run typecheck --prefix tools/e2e',
      'test:testerarmy:site': 'node tools/e2e/run.mjs site web',
      'docs:build': 'node ./scripts/docs-build.js', 'docs:check': 'node ./scripts/docs-check.js',
      'test:file': 'jest --runTestsByPath --runInBand --silent',
    };
    writeFileSync(join(cwd, folder, 'package.json'), JSON.stringify({ scripts: { ...scripts, ...extra } }));
  };
  manifest('');
  manifest('tools/e2e/');
  const env = {
    VERIFY_LOCAL_RUN_ID: 'a'.repeat(16), VERIFY_LOCAL_ROOT: 'source', TMPDIR: cwd + '.tmp',
    E2E_SITE_SHARDS: '4', E2E_WORKERS: '4', E2E_CAMPAIGN_ID: 'b'.repeat(32),
  };
  const shard = 'npm run test:testerarmy:site -- run --shard 2/4';
  const build = "npm run docs:build && npm run docs:check && npm run test:file -- scripts/verify-local-config.test.js -t 'scopes the site check to every script the site build and check load'";
  const lane = (command, extra, platform = 'darwin', cores = 18, gib = 64) =>
    macLane(command, cwd, { ...env, ...extra }, platform, cores, gib * 2 ** 30);
  assert.equal(lane(build), 'build');
  assert.equal(lane(shard), 'site');
  assert.equal(lane('npm run test:testerarmy:typecheck'), 'quick');
  for (const command of [build + ' && other', shard + ' --all', shard.replace('2/4', '2/6'),
    'npm ci', 'npm test', 'npm run test:testerarmy:dreamer', 'npm run test:testerarmy:site -- collect']) {
    assert.equal(lane(command), null, command);
  }
  for (const extra of [{ CI: 'true' }, { VERIFY_LOCAL_SERIAL: '1' }, { TMPDIR: 'shared' },
    { VERIFY_LOCAL_ROOT: cwd }, { VERIFY_LOCAL_RUN_ID: '' }, { VERIFY_LOCAL_HEAVY_LOCK: 'other' }, { E2E_WEB_CDP_ENDPOINT: 'x' },
    { E2E_WORKERS: '5' }, { E2E_SITE_SHARDS: '3' }, { E2E_WEB_PORT: '8081' }, { E2E_CAMPAIGN_ID: '' }]) {
    assert.equal(lane(shard, extra), null);
  }
  assert.equal(lane(build, {}, 'linux'), null);
  assert.equal(lane(build, {}, 'darwin', 12), null);
  assert.equal(lane(build, {}, 'darwin', 18, 32), null);
  for (const [command, key] of [[shard, 'pretest:testerarmy:site'], [build, 'docs:build'], [build, 'postdocs:check'],
    [build, 'test:file'], ['npm run test:testerarmy:typecheck', 'test:testerarmy:typecheck']]) {
    manifest('', { [key]: 'other' });
    assert.equal(lane(command), null);
  }
  manifest('');
  manifest('tools/e2e/', { posttypecheck: 'other' });
  assert.equal(lane('npm run test:testerarmy:typecheck'), null);
});

test('PR gates share only with a bounded budget, known entry point and unambiguous in-copy plan', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'mac-gate-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  mkdirSync(join(cwd, 'tools/e2e'), { recursive: true });
  const write = code => writeFileSync(join(cwd, 'tools/e2e/pr-gate.mjs'), code);
  write("if (process.argv[2] !== 'lane') process.exit(1); console.log(process.argv[3] === 'smoke' ? 'quick' : 'browser');");
  const manifest = extra => writeFileSync(join(cwd, 'package.json'), JSON.stringify({ scripts: {
    'test:e2e:parcours': 'node tools/e2e/pr-gate.mjs parcours',
    'test:e2e:smoke': 'node tools/e2e/pr-gate.mjs smoke', ...extra,
  } }));
  const lane = (name, env) => macLane('npm run test:e2e:' + name, cwd, {
    VERIFY_LOCAL_RUN_ID: 'a'.repeat(16), VERIFY_LOCAL_ROOT: 'source', VERIFY_LOCAL_KIND: 'pr', TMPDIR: cwd + '.tmp', ...env,
  }, 'darwin', 18, 64 * 2 ** 30);
  assert.equal(lane('smoke'), null);
  manifest();
  assert.equal(lane('parcours'), 'browser');
  assert.equal(lane('smoke', { E2E_WORKERS: '12' }), 'quick');
  for (const extra of [{ VERIFY_LOCAL_KIND: 'release' }, { E2E_WEB_PORT: '8081' }, { E2E_WEB_CDP_ENDPOINT: 'x' },
    { E2E_WORKERS: '0' }, { E2E_WORKERS: '13' }, { CI: 'true' }, { VERIFY_LOCAL_SERIAL: '1' }]) {
    assert.equal(lane('smoke', extra), null);
  }
  for (const key of ['test:e2e:smoke', 'pretest:e2e:smoke', 'posttest:e2e:smoke']) {
    manifest({ [key]: 'other' });
    assert.equal(lane('smoke'), null);
  }
  manifest();
  for (const code of ["console.log('quick'); process.exit(1)", "console.log('quick browser')", '']) {
    write(code);
    assert.equal(lane('smoke'), null);
  }
});

test('sharing needs normal memory pressure and six idle CPU equivalents or two for quick checks', () => {
  const sample = (user, idle) => Array.from({ length: 18 }, () => ({ times: { user, idle, nice: 0, sys: 0, irq: 0 } }));
  const start = sample(10, 10);
  assert.equal(hasHeadroom(start, sample(110, 60), '1'), true);
  assert.equal(hasHeadroom(start, sample(111, 59), '1'), false);
  assert.equal(hasHeadroom(start, sample(90, 20), '1', 2), true);
  assert.equal(hasHeadroom(start, sample(91, 19), '1', 2), false);
  for (const pressure of [undefined, '', '0', '2', '4']) assert.equal(hasHeadroom(start, sample(10, 160), pressure), false);
  for (const end of [[], start, sample(9, 160), sample(NaN, 160)]) assert.equal(hasHeadroom(start, end, '1'), false);
});

test('only the pinned changed-test command can reduce workers alongside browsers, preserving the filter and failures', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'mac-jest-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const command = 'npm run test:changed -- --watchman=false --filter=./scripts/verified-jest-filter.cjs';
  const run = (requested, browsing, shared, extra = {}) => {
    writeFileSync(join(cwd, 'package.json'), JSON.stringify({ scripts: {
      'test:changed': 'node ./scripts/run-jest-changed.js', ...extra,
    } }));
    const result = runShell(requested, {
      cwd, env: { JEST_CHANGED_SINCE: '' }, shell: '/bin/sh', platform: 'darwin', log() {},
      execute: () => ({ status: 0 }), flock: () => true, browsing: () => browsing,
      supervise(lock, program, args) {
        assert.equal(shared ? lock.lane : lock, shared ? 'build' : HEAVY_LOCK);
        assert.deepEqual(args, ['-c', requested + (shared ? ' --maxWorkers=3' : '')]);
        return { status: 7 };
      },
    });
    assert.equal(result.status, 7);
  };
  run(command, true, true);
  run(command, false, false);
  run(command + ' && other', true, false);
  run(command, true, false, { 'pretest:changed': 'other' });
});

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
  assert.ok(turn(dir) >= 20);
  turn(dir);
  assert.equal(log.filter(line => line.includes('yielding')).length, 1);
});

const runtime = {
  name: 'node-runtime',
  command: 'node scripts/check-node-runtime.mjs && node --test scripts/check-node-runtime.test.mjs',
};

test('the fixed runtime check uses PATH under supervision before queuing any heavy work', () => {
  for (const [first, second] of [[0, 0], [1, 0], [143, 0], [0, 7], [0, 137]]) {
    const calls = [];
    const options = {
      cwd: 'isolated', env: { VERIFY_LOCAL_HEAVY_LOCK: 'machine', PATH: 'pinned' }, platform: 'darwin',
      log() {}, flock: () => assert.fail('runtime tried to take the heavy lock'),
      supervise(lock, program, args, { cwd, env }) {
        assert.equal(lock, null);
        assert.equal(program, 'node');
        assert.equal(cwd, options.cwd);
        assert.deepEqual(env, options.env);
        calls.push(args);
        return { status: calls.length === 1 ? first : second };
      },
    };
    const run = runSerial(runtime, options, () => assert.fail('runtime queued behind a PR'));
    assert.deepEqual(calls, [
      ['scripts/check-node-runtime.mjs'],
      ['--test', 'scripts/check-node-runtime.test.mjs'],
    ].slice(0, first ? 1 : 2));
    assert.equal(run.status, first || second);
    assert.equal(Boolean(run.killed), run.status > 128);
  }
});

test('modified runtime commands, nested checks and Windows keep their usual scheduling', () => {
  for (const [change, platform = 'linux', env = {}] of [
    [{ name: 'other' }], [{ command: runtime.command + ' && echo extra' }],
    [{ install: true }], [{ parallel: true }], [{ env: { NODE_OPTIONS: 'custom' } }],
    [{}, 'win32'], [{}, 'darwin', { VERIFY_LOCAL_HEAVY_LOCK_HELD: HEAVY_LOCK }],
  ]) {
    const calls = [];
    const check = { ...runtime, ...change };
    const run = runSerial(check, { cwd: 'isolated', platform, env }, cwd => calls.push(cwd), command => {
      calls.push(command);
      return { status: 7 };
    });
    assert.deepEqual(calls, ['isolated', check.command]);
    assert.equal(run.status, 7);
  }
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

test('site pairs share a reservation, wait for both receipts and refuse a failed or missing sibling', t => {
  const tmp = mkdtempSync(join(tmpdir(), 'site-pairs-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const check = { name: 'testerarmy-site', command: 'npm run test:testerarmy:site', e2eShards: 4 };
  for (const fault of ['none', 'missing', 'failed', 'killed']) {
    const shards = [];
    let turns = 0, collected = 0;
    const run = runSerial(check, {
      cwd: tmp, env: { TMPDIR: tmp }, shell: '/bin/sh', platform: 'darwin', log() {}, pairReady: () => true,
      supervise() { collected++; return { status: 0 }; },
    }, () => turns++, (command, { env }) => {
      const file = command.split("'").at(-2);
      const batch = JSON.parse(readFileSync(file, 'utf8'));
      assert.equal(batch.concurrency, 2);
      assert.equal(env.E2E_SITE_SHARDS, '4');
      batch.checks.forEach((item, index) => {
        shards.push(item.command);
        assert.equal(item.env.E2E_WORKERS, '3');
        if (index && fault === 'missing') return;
        writeFileSync(file + '.' + index + '.json', JSON.stringify({
          durationMs: 42, status: index && fault === 'failed' ? 1 : 0, killed: index && fault === 'killed' ? 'SIGTERM' : null,
        }));
      });
      return { status: 0, durationMs: 45 };
    });
    const pass = fault === 'none';
    assert.equal(run.status, pass ? 0 : 1);
    assert.equal(collected, pass ? 1 : 0);
    assert.equal(turns, pass ? 2 : 1);
    assert.deepEqual(shards, (pass ? [1, 2, 3, 4] : [1, 2]).map(i => check.command + ' -- run --shard ' + i + '/4'));
  }
});

describe('parallel checks', () => {
  test('only opt-in batches are limited while browsing and every queued check still gets a receipt', t => {
    const dir = mkdtempSync(join(tmpdir(), 'mac-batch-'));
    t.after(() => rmSync(dir, { force: true, recursive: true }));
    const checks = Array.from({ length: 6 }, (_, index) => ({ name: 'job' + index, shareBuild: true, command: 'exit ' + (index === 0 ? 9 : 0) }));
    mkdirSync(join(dir, 'verify-proofs'));
    writeFileSync(join(dir, 'verify-proofs', 'history.json'), JSON.stringify({ checks: [
      { name: 'job3', result: 'passed', durationMs: 120 },
      { name: 'job5', result: 'passed', durationMs: 180 },
      { name: 'job2', result: 'passed', durationMs: 999, reused: true },
      { name: 'job4', result: 'failed', durationMs: 888 },
    ] }));
    for (const [jobs, browsing, bounded] of [[checks, true, true], [checks, false, false],
      [[...checks, { command: 'exit 0' }], true, false], [Array(13).fill(checks[1]), true, true]]) {
      const tmp = mkdtempSync(join(dir, 'run-'));
      const shell = posixShell(process.env);
      const result = runParallel(jobs, {
        tmp, shell, env: { ...process.env, VERIFY_LOCAL_COMMON_DIR: dir }, fixedEnv: {}, cwd: tmp, log() {}, browsing: () => browsing,
        execute(command, options) {
          assert.equal(options.boundedBatch, bounded);
          const file = readdirSync(tmp).find(name => /^parallel-[a-f0-9]+$/.test(name));
          const { concurrency, order } = JSON.parse(readFileSync(join(tmp, file)));
          assert.equal(concurrency, bounded ? 4 : jobs.length);
          assert.deepEqual(order, bounded && jobs === checks ? [5, 3, 0, 1, 2, 4] : jobs.map((_, i) => i));
          return spawnSync(shell, ['-c', command], { cwd: tmp, encoding: 'utf8' });
        },
      });
      assert.deepEqual(result.map(run => run.status), jobs.map(job => job === checks[0] ? 9 : 0));
      assert.ok(result.every(run => !run.missing && !run.killed));
    }
    for (const invalid of [{}, { parallel: true, env: { EXTRA: '1' } }]) {
      assert.throws(() => normaliseConfig({ checks: [{ name: 'x', command: 'true', shareBuild: true, ...invalid }] }), /shareBuild/);
    }
  });

  const parallelConfig = (lint, testCommand) => CONFIG
    .replace(`{ name: 'lint', command: 'echo lint >> "$RUN_LOG"', inputs: ['src/**'] }`,
      () => `{ name: 'lint', command: ${JSON.stringify(lint)}, inputs: ['src/**'], parallel: true, env: { ONLY_LINT: 'yes' } }`)
    .replace(`{ name: 'test', command: 'echo test >> "$RUN_LOG" && grep -q ok src/a.js && test -z "$GIT_DIR" && test -z "$FAIL_TEST"' }`,
      () => `{ name: 'test', command: ${JSON.stringify(testCommand)}, parallel: true, env: { ONLY_TEST: 'yes' } }`);

  test('checks really overlap, keep their own environment and have individual receipts', async () => {
    const repo = makeRepository();
    // Each waits for its sibling: sequential execution cannot pass. The bound
    // avoids hanging on a scheduler regression; no performance threshold here.
    const wait = (other) => `n=0; until test -f "$RUN_LOG.${other}"; do n=$((n+1)); test "$n" -lt 100 || exit 9; sleep 0.05; done; `;
    repo.commit('parallel', { 'verify-local.config.mjs': parallelConfig(
      `touch "$RUN_LOG.lint"; ${wait('test')}test "$ONLY_LINT" = yes && test -z "$ONLY_TEST" && echo lint >> "$RUN_LOG"`,
      `touch "$RUN_LOG.test"; ${wait('lint')}test "$ONLY_TEST" = yes && test -z "$ONLY_LINT" && echo test >> "$RUN_LOG"`,
    ) });
    const {
  status,
  proof
} = await verify('pr', [], repo.options);
    assert.equal(status, 0, repo.lines.join('\n'));
    assert.ok(Number.isInteger(proof.wait.heavyLockMs) && proof.wait.heavyLockMs >= 0);
    assert.equal(proof.wait.prYieldMs, 0);
    assert.ok(repo.lines.some(line => line.includes(proof.wait.heavyLockMs + ' ms acquiring the heavy lock')));
    assert.deepEqual(repo.runs().sort(), ['lint', 'test']);
    for (const name of ['lint', 'test']) {
      const check = proof.checks.find((entry) => entry.name === name);
      assert.equal(check.result, 'passed');
      assert.ok(check.durationMs >= 0);
    }
    assert.equal(repo.lines.filter((line) => line.includes('one heavy step')).length, 1);
  });

  test('a failing child keeps its passing sibling, stops later checks, and reruns the failure', async () => {
    const repo = makeRepository();
    repo.commit('parallel', { 'site/index.html': 'site', 'verify-local.config.mjs': parallelConfig(
      'echo lint >> "$RUN_LOG"; test -z "$FAIL_TEST"', 'echo test >> "$RUN_LOG"',
    ) });
    const failed = await verify('pr', [], { ...repo.options, env: { ...repo.env, FAIL_TEST: '1' } });
    assert.equal(failed.status, 1);
    assert.equal(failed.proof.checks.find((entry) => entry.name === 'lint').result, 'failed');
    assert.equal(failed.proof.checks.find((entry) => entry.name === 'test').result, 'passed');
    assert.ok(!repo.runs().includes('site-check'), 'the serial stage after the batch cannot run');
    repo.clearRuns();
    const retry = await verify('pr', [], repo.options);
    assert.equal(retry.status, 0);
    assert.deepEqual(repo.runs(), ['lint', 'site-check']);
    assert.equal(retry.proof.checks.find((entry) => entry.name === 'test').reused, true);
  });

  test('a killed child fails even when its sibling passes', async () => {
    const repo = makeRepository();
    repo.commit('parallel kill', { 'verify-local.config.mjs': parallelConfig('kill -KILL $$', 'echo test >> "$RUN_LOG"') });
    const {
  status,
  proof
} = await verify('pr', [], repo.options);
    assert.equal(status, 1);
    assert.equal(proof.checks.find((entry) => entry.name === 'test').result, 'passed');
    assert.match(proof.checks.find((entry) => entry.name === 'lint').reason, /killed/);
  });

  test('--plan counts consecutive parallel checks as their longest one', async () => {
    const repo = makeRepository();
    repo.commit('parallel', { 'verify-local.config.mjs': parallelConfig('sleep 1; echo lint >> "$RUN_LOG"', 'echo test >> "$RUN_LOG"') });
    assert.equal((await verify('pr', [], repo.options)).status, 0);
    const { plan } = await verify('pr', ['--plan', '--force'], repo.options);
    const [lint, test] = plan.checks;
    assert.deepEqual([lint.action, lint.parallel, test.action, test.parallel], ['run', true, 'run', true]);
    assert.ok(lint.estimateMs >= 1000);
    assert.equal(plan.estimateMs, Math.max(lint.estimateMs, test.estimateMs));
  });

  test('parallel checks cannot mutate the shared dependency installation', () => {
    assert.throws(() => normaliseConfig({ checks: [{ name: 'install', command: 'npm ci', parallel: true, install: true }] }), /parallel checks cannot install/);
  });

});

describe('verify:pr --post-status', () => {
  // gh is never run: a fake records each call and answers like gh would.
  // `calls` holds the status POSTs, `lookups` the "does github.com know the
  // commit" requests that come first.
  const ok = { status: 0, stdout: '', stderr: '' };
  const fakeGh = ({ post = ok, known = ok } = {}) => {
    const calls = [];
    const lookups = [];
    const execute = (program, args) => {
      if (args.includes('POST')) {
        calls.push({ program, args });
        return post;
      }
      lookups.push({ program, args });
      return known;
    };
    return { calls, lookups, execute };
  };
  const field = (call, name) => call.args.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1);
  const githubRepository = () => {
    const repo = makeRepository();
    repo.git(['config', 'remote.origin.url', 'https://github.com/acme/fixture.git']);
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    return repo;
  };
  const withLint = (command) => CONFIG.replace(`{ name: 'lint', command: 'echo lint >> "$RUN_LOG"', inputs: ['src/**'] }`,
    () => `{ name: 'lint', command: ${JSON.stringify(command)}, inputs: ['src/**'] }`);

  test('the owner/repo comes from a github.com URL only, credentials never kept', () => {
    assert.equal(githubSlug('https://github.com/thannous/dreamer.git'), 'thannous/dreamer');
    assert.equal(githubSlug('https://github.com/thannous/dreamer'), 'thannous/dreamer');
    assert.equal(githubSlug('git@github.com:thannous/dreamer.git'), 'thannous/dreamer');
    assert.equal(githubSlug('ssh://git@github.com/thannous/dreamer.git'), 'thannous/dreamer');
    assert.equal(githubSlug('https://x-access-token:abc@github.com/thannous/dreamer.git'), 'thannous/dreamer');
    for (const url of ['https://gitlab.com/a/b.git', 'https://github.com.evil.example/a/b', '/srv/origin.git', 'https://github.com/a/b/c', '', null]) {
      assert.equal(githubSlug(url), null, String(url));
    }
  });

  test('state mapping: success only for a pass; a failure or an incomplete run is a failure', () => {
    const sha = 'a'.repeat(40);
    const proof = { result: 'passed', checks: [
      { name: 'lint', result: 'passed', durationMs: 5 }, { name: 'test', result: 'passed', reused: true }, { name: 'db', result: 'skipped' },
    ] };
    assert.deepEqual(commitStatusFor('pr', { status: 0, proof }, sha), {
      state: 'success', context: 'verify-local/pr', description: 'verify:pr passed on aaaaaaaaaaaa: 1 ran, 1 reused, 1 out of scope',
    });
    // The run of this invocation wins over a kept earlier proof.
    const run = { result: 'passed', checks: [{ name: 'lint', result: 'passed', reused: true }, { name: 'test', result: 'passed', reused: true }] };
    assert.equal(commitStatusFor('pr', { status: 0, proof, run }, sha).description, 'verify:pr passed on aaaaaaaaaaaa: 0 ran, 2 reused, 0 out of scope');
    assert.equal(commitStatusFor('pr', { status: 0, proof, run: { ...run, result: 'failed' } }, sha).state, 'failure', 'a kept passed proof never makes a failed run a success');
    const failed = commitStatusFor('pr', { status: 1, proof: { checks: [{ name: 'lint', result: 'passed' }, { name: 'test', result: 'failed' }] } }, sha);
    assert.equal(failed.state, 'failure');
    assert.equal(failed.description, 'verify:pr failed on aaaaaaaaaaaa: test');
    const incomplete = commitStatusFor('pr', { status: 2, proof: { checks: [{ name: 'db', result: 'unavailable' }] } }, sha);
    assert.equal(incomplete.state, 'failure');
    assert.equal(incomplete.description, 'verify:pr incomplete on aaaaaaaaaaaa: could not run here: db');
    assert.equal(commitStatusFor('pr', { status: 1, proof: null }, sha).description, 'verify:pr failed on aaaaaaaaaaaa: no proof written');
    // Exit 0 alone is not enough: success needs a passed proof too.
    assert.equal(commitStatusFor('pr', { status: 0, proof: null }, sha).state, 'failure');
    assert.equal(commitStatusFor('pr', { status: 0, proof: { result: 'failed', checks: [{ name: 'lint', result: 'failed' }] } }, sha).state, 'failure');
    assert.equal(commitStatusFor('pr', { status: 0, proof: { result: 'incomplete', checks: [] } }, sha).state, 'failure');
    const long = commitStatusFor('pr', { status: 1, proof: { checks: Array.from({ length: 40 }, (_, i) => ({ name: `check-${i}`, result: 'failed' })) } }, sha);
    assert.equal(long.description.length, STATUS_DESCRIPTION_MAX);
    assert.ok(long.description.endsWith('...'));
  });

  test('the checkout must be at the verified commit and clean', () => {
    const sha = 'b'.repeat(40);
    assert.equal(statusRefusal({ head: sha, dirty: 0 }, sha), null);
    assert.match(statusRefusal({ head: 'c'.repeat(40), dirty: 0 }, sha), /not at the verified bbbbbbbbbbbb/);
    assert.match(statusRefusal({ head: sha, dirty: 2 }, sha), /has changes \(2 paths\)/);
    assert.match(statusRefusal({ head: sha, dirty: null }, sha), /git status failed/);
  });

  test('a pass of the clean HEAD posts success for that exact SHA, with only owner/repo and the SHA', async () => {
    const repo = githubRepository();
    const sha = repo.commit('feature', { 'src/b.js': 'export const b = 1;\n' });
    const gh = fakeGh();
    const result = await verify('pr', ['--post-status'], { ...repo.options, postStatusExecute: gh.execute });
    assert.equal(result.status, 0, repo.lines.join('\n'));
    assert.equal(result.proof.sha, sha);
    assert.equal(gh.calls.length, 1);
    const [call] = gh.calls;
    assert.equal(call.program, 'gh');
    assert.deepEqual(call.args.slice(0, 6), ['api', '--hostname', 'github.com', '-X', 'POST', `repos/acme/fixture/statuses/${sha}`], 'github.com explicitly, whatever GH_HOST says');
    assert.deepEqual(gh.lookups.map((lookup) => lookup.args.slice(0, 4)), [['api', '--hostname', 'github.com', `repos/acme/fixture/commits/${sha}`]], 'the commit is looked up on github.com first');
    assert.equal(field(call, 'state'), 'success');
    assert.equal(field(call, 'context'), 'verify-local/pr');
    assert.match(field(call, 'description'), new RegExp(`^verify:pr passed on ${sha.slice(0, 12)}: `));
    assert.ok(!call.args.join(' ').includes(os.hostname()), 'no host name is sent');
    assert.ok(!call.args.join(' ').includes(repo.base), 'no local path is sent');
    assert.equal(result.commitStatus.state, 'success');
  });

  test('a fully reused rerun posts its own counts, not those of the kept proof', async () => {
    const repo = githubRepository();
    const sha = repo.commit('feature', { 'src/b.js': 'export const b = 1;\n' });
    const first = await verify('pr', [], repo.options);
    assert.equal(first.status, 0, repo.lines.join('\n'));
    repo.clearRuns();
    const gh = fakeGh();
    const rerun = await verify('pr', ['--post-status'], { ...repo.options, postStatusExecute: gh.execute });
    assert.equal(rerun.status, 0, repo.lines.join('\n'));
    assert.deepEqual(repo.runs(), [], 'nothing ran again');
    assert.ok(repo.lines.some((line) => line.includes('the proof is unchanged')), 'the earlier proof is kept');
    assert.equal(rerun.proof.finishedAt, first.proof.finishedAt, 'proof is still the first run');
    assert.equal(field(gh.calls[0], 'state'), 'success');
    assert.equal(field(gh.calls[0], 'description'), `verify:pr passed on ${sha.slice(0, 12)}: 0 ran, 2 reused, 2 out of scope`);
    assert.ok(repo.lines.some((line) => line.includes('passed: 0 run, 2 reused, 2 out of scope.')), 'the same counts as the summary line');
  });

  test('a failed run posts failure and keeps its exit status', async () => {
    const repo = githubRepository();
    repo.commit('break', { 'src/a.js': 'nope\n' });
    const gh = fakeGh();
    const result = await verify('pr', ['--post-status'], { ...repo.options, postStatusExecute: gh.execute });
    assert.equal(result.status, 1);
    assert.equal(field(gh.calls[0], 'state'), 'failure');
    assert.match(field(gh.calls[0], 'description'), /: test$/);
  });

  test('a dirty checkout or another commit than HEAD is refused before anything runs', async () => {
    const repo = githubRepository();
    const sha = repo.commit('feature', { 'src/b.js': 'export const b = 1;\n' });
    const gh = fakeGh();
    repo.write('scratch.txt', 'untracked\n');
    await assert.rejects(verify('pr', ['--post-status'], { ...repo.options, postStatusExecute: gh.execute }), /has changes \(1 path\); commit or stash first, nothing runs/);
    rmSync(path.join(repo.work, 'scratch.txt'));
    await assert.rejects(verify('pr', ['--post-status', '--rev', 'HEAD^'], { ...repo.options, postStatusExecute: gh.execute }), new RegExp(`at ${sha.slice(0, 12)}, not at the verified`));
    assert.deepEqual(repo.runs(), [], 'no check ran');
    assert.equal(gh.calls.length, 0);
    assert.equal(existsSync(path.join(repo.work, '.git', 'verify-proofs', runLogName(sha))), false, 'no run was logged');
  });

  test('a checkout that changes or moves during the run posts nothing, and a pass then exits 3', async () => {
    const repo = githubRepository();
    repo.commit('dirty during run', { 'verify-local.config.mjs': withLint('echo lint >> "$RUN_LOG" && touch "$VERIFY_LOCAL_ROOT/late.txt"') });
    const gh = fakeGh();
    const dirty = await verify('pr', ['--post-status'], { ...repo.options, postStatusExecute: gh.execute });
    assert.equal(dirty.status, STATUS_NOT_POSTED, repo.lines.join('\n'));
    assert.equal(dirty.proof.result, 'passed', 'the proof itself stands');
    assert.ok(repo.lines.some((line) => /no commit status posted for [0-9a-f]{12}: the checkout has changes \(1 path\) at the end of the run/.test(line)), repo.lines.join('\n'));
    rmSync(path.join(repo.work, 'late.txt'));

    repo.commit('moves during run', { 'verify-local.config.mjs': withLint('echo lint >> "$RUN_LOG" && git -C "$VERIFY_LOCAL_ROOT" checkout --quiet main') });
    const moved = await verify('pr', ['--post-status', '--force'], { ...repo.options, postStatusExecute: gh.execute });
    assert.equal(moved.status, STATUS_NOT_POSTED, repo.lines.join('\n'));
    assert.ok(repo.lines.some((line) => /not at the verified [0-9a-f]{12} at the end of the run/.test(line)), repo.lines.join('\n'));
    assert.equal(gh.calls.length, 0);
  });

  test('a gh failure posts nothing, exits 3 after a pass, and never prints what gh said', async () => {
    const repo = githubRepository();
    repo.commit('feature', { 'src/b.js': 'export const b = 1;\n' });
    const gh = fakeGh({ post: { status: 1, stdout: '{"creator":{"login":"someone"}}', stderr: 'gh: Not Found (HTTP 404) secret-detail' } });
    const result = await verify('pr', ['--post-status'], { ...repo.options, postStatusExecute: gh.execute });
    assert.equal(result.status, STATUS_NOT_POSTED);
    assert.equal(gh.calls.length, 1);
    const text = repo.lines.join('\n');
    assert.match(text, /no commit status posted for [0-9a-f]{12}: gh api exited 1 \(HTTP 404\)/);
    assert.ok(!text.includes('secret-detail') && !text.includes('someone'), 'gh output stays out of the log');
  });

  test('a killed check or a run that throws never posts success', async () => {
    const repo = githubRepository();
    repo.commit('killed', { 'verify-local.config.mjs': withLint('kill -KILL $$') });
    const gh = fakeGh();
    const killed = await verify('pr', ['--post-status'], { ...repo.options, postStatusExecute: gh.execute });
    assert.equal(killed.status, 1);
    assert.equal(gh.calls.length, 1);
    assert.equal(field(gh.calls[0], 'state'), 'failure');
    assert.match(field(gh.calls[0], 'description'), /failed on [0-9a-f]{12}: lint$/);

    repo.commit('broken config', { 'verify-local.config.mjs': 'export default { checks: [ { name: 1 } ] };\n' });
    const thrown = fakeGh();
    await assert.rejects(verify('pr', ['--post-status'], { ...repo.options, postStatusExecute: thrown.execute }));
    assert.equal(thrown.calls.length, 0, 'a run that throws posts nothing');
  });

  test('a commit github.com does not know yet posts nothing, and says to push then run again', async () => {
    const repo = githubRepository();
    const sha = repo.commit('feature', { 'src/b.js': 'export const b = 1;\n' });
    const gh = fakeGh({ known: { status: 1, stdout: '', stderr: 'gh: No commit found for SHA (HTTP 422)' } });
    const result = await verify('pr', ['--post-status'], { ...repo.options, postStatusExecute: gh.execute });
    assert.equal(result.status, STATUS_NOT_POSTED);
    assert.equal(result.proof.result, 'passed', 'the proof itself stands');
    assert.equal(gh.lookups.length, 1);
    assert.equal(gh.calls.length, 0, 'no status POST');
    assert.ok(repo.lines.some((line) => line.includes(`no commit status posted for ${sha.slice(0, 12)}: github.com does not know the commit yet (gh api exited 1 (HTTP 422)); push it, then run again`)), repo.lines.join('\n'));
  });

  test('pr only, never with --plan, and only for a github.com origin; without the flag nothing is posted', async () => {
    const repo = githubRepository();
    repo.commit('feature', { 'src/b.js': 'export const b = 1;\n' });
    const gh = fakeGh();
    const options = { ...repo.options, postStatusExecute: gh.execute };
    await assert.rejects(verify('release', ['--post-status'], options), /applies to pr only/);
    await assert.rejects(verify('pr', ['--post-status', '--plan'], options), /--plan posts no status/);
    repo.git(['config', 'remote.origin.url', '/srv/origin.git']);
    await assert.rejects(verify('pr', ['--post-status'], options), /needs a github.com origin remote/);
    const plain = await verify('pr', [], options);
    assert.equal(plain.status, 0);
    assert.equal(plain.commitStatus, undefined);
    assert.equal(gh.calls.length, 0);
  });
});
