// Tests of scripts/verify-local.mjs, the engine of the common delivery rule:
// verify:release runs and the isolated copy they check (its temporary directory, node_modules, cleanup).
// Each repository keeps and pins its own copy. The engine tests are split by theme
// into scripts/test-verify-local-*.mjs so that `node --test` runs them side by side;
// each test builds its own scratch repository. Run: npm run test:verify-local

import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';

import { attemptName, readProof, readRunLog, runLogName, RUN_MAX_MS, sweepStaleCopies, claimCopy, COPY_SLOTS, verify } from './verify-local.mjs';

import { ENGINE, scratch, makeRepository } from './test-support/verify-fixture.mjs';

describe('verify:release and the deploy guard', () => {
  test('two worktrees qualifying the same site commit admit one owner, even with --force', async () => {
    const repo = makeRepository();
    repo.env.DB_AVAILABLE = '1';
    const config = readFileSync(path.join(repo.work, 'verify-local.config.mjs'), 'utf8')
      .replace('echo lint >> "$RUN_LOG"', 'echo lint >> "$RUN_LOG" && node wait.cjs');
    const head = repo.commit('site', {
      'verify-local.config.mjs': config,
      'wait.cjs': [
        "const done = process.env.RUN_LOG + '.continue';",
        "const deadline = Date.now() + 30000;",
        "while (!require('node:fs').existsSync(done) && Date.now() < deadline)",
        '  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);',
      ].join('\n'),
    });
    const sibling = path.join(repo.base, 'other');
    repo.git(['worktree', 'add', '--quiet', '--detach', sibling, head]);
    const args = [ENGINE, 'release', '--target', 'site'];
    const owner = spawn(process.execPath, args, { cwd: repo.work, env: repo.env, stdio: 'ignore' });
    const finished = once(owner, 'exit');
    const log = () => readRunLog(path.join(repo.work, '.git'), head);
    try {
      for (let i = 0; i < 500 && !repo.runs().length && owner.exitCode === null; i++) {
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      assert.equal(repo.runs()[0], 'lint');
      const duplicate = spawnSync(process.execPath, [...args, '--force'], {
        cwd: sibling, env: repo.env, encoding: 'utf8', timeout: 10000,
      });
      assert.equal(duplicate.status, 75, duplicate.stdout + duplicate.stderr);
      assert.match(duplicate.stdout, new RegExp('already running for ' + head + ' .*PID ' + owner.pid));
      assert.deepEqual(log().map(run => run.pid), [owner.pid]);
      assert.deepEqual(repo.runs(), ['lint']);
    } finally {
      writeFileSync(repo.env.RUN_LOG + '.continue', '');
      await finished;
    }
    assert.equal(owner.exitCode, 0);
    assert.deepEqual(log().map(run => run.result), ['passed']);
    assert.equal((await verify('release', ['--target', 'site'], repo.options)).status, 0);
    assert.deepEqual(log().map(run => run.result), ['passed', 'passed']);
  });

  test('site admission closes a dead owner, ignores app-only starts, and leaves plans read-only', async () => {
    const repo = makeRepository();
    repo.env.DB_AVAILABLE = '1';
    const head = repo.git(['rev-parse', 'HEAD']);
    const common = path.join(repo.work, '.git');
    const dir = path.join(common, 'verify-proofs');
    mkdirSync(dir, { recursive: true });
    const file = path.join(dir, runLogName(head));
    const start = { kind: 'release', sha: head, result: 'started', startedAt: new Date().toISOString(),
      host: os.hostname(), checks: [], selected: ['site-e2e'], targets: ['site'] };
    const dead = spawnSync(process.execPath, ['-e', '']).pid;
    const entries = [{ ...start, runId: 'stale', pid: dead },
      { ...start, runId: 'app', pid: process.ppid, targets: ['app'], selected: ['bundle'] }];
    const original = entries.map(e => JSON.stringify(e) + '\n').join('');
    writeFileSync(file, original);
    const args = ['--target', 'site'];
    assert.equal((await verify('release', [...args, '--plan'], repo.options)).status, 0);
    assert.equal(readFileSync(file, 'utf8'), original);
    assert.equal((await verify('release', args, repo.options)).status, 0);
    const log = readRunLog(common, head);
    assert.equal(log.find(item => item.runId === 'stale').closedBy, 'a later run');
    assert.equal(log.find(item => item.runId === 'app').unended, true);
    assert.equal(log.filter(item => item.result === 'passed').length, 1);
    repo.clearRuns();
    writeFileSync(path.join(dir, '.proof.lock'), 'busy');
    const refused = await verify('release', args, { ...repo.options, proofLock: { waitMs: 100 } });
    assert.equal(refused.status, 1);
    assert.deepEqual(repo.runs(), []);
    assert.ok(readRunLog(common, head).some(item => item.proofLock === 'timeout' && item.result === 'failed'));
  });

  test('release runs every check again, even one the PR proof of the same tree passed, and covers the requested targets', async () => {
    const repo = makeRepository();
    // The release runs the database check too: say the database is up.
    repo.env.DB_AVAILABLE = '1';
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    const head = repo.commit('feature', { 'src/b.js': '1\n' });
    assert.equal((await verify('pr', [], repo.options)).status, 0);
    repo.clearRuns();

    const release = await verify('release', ['--target', 'site'], repo.options);
    assert.equal(release.status, 0);
    assert.deepEqual(repo.runs(), ['lint', 'test', 'db', 'site-check', `build:${head}`, 'site']);
    assert.ok(release.proof.checks.every((check) => !check.reused), 'a release reuses nothing');
    assert.deepEqual(release.proof.targets, ['site']);

    // A PR run on the same tree keeps the release proof.
    await verify('pr', [], repo.options);
    const tree = repo.git(['rev-parse', `${head}^{tree}`]);
    assert.equal(readProof(path.join(repo.work, '.git'), tree).kind, 'release');

    const unknown = spawnSync(process.execPath, [ENGINE, 'release', '--target', 'nope'], { cwd: repo.work, env: repo.env, encoding: 'utf8' });
    assert.equal(unknown.status, 64);
  });

  test('on the main commit, a release runs every check, when ones included, while a PR run has nothing in scope', async () => {
    const repo = makeRepository();
    // The release runs the database check too: say the database is up.
    repo.env.DB_AVAILABLE = '1';
    const head = repo.commit('site', { 'site/index.html': '<p>ok</p>\n' });
    repo.git(['push', '--quiet', 'origin', 'main']);
    const {
  status,
  proof
} = await verify('release', [], repo.options);
    assert.equal(status, 0);
    assert.equal(proof.sha, head);
    assert.equal(proof.checks.find((check) => check.name === 'db').result, 'passed');
    assert.ok(repo.runs().includes('site-check'));
    assert.ok(repo.runs().includes('db'), 'a when check runs at release although nothing changed since origin/main');
    repo.clearRuns();
    await verify('pr', ['--force'], repo.options);
    assert.deepEqual(repo.runs(), ['lint', 'test'], 'a PR run on main has no path in scope');
  });

  test('site-only checks use the delivered diff, never skip an open check and never narrow app releases', async () => {
    const repo = makeRepository();
    const config = readFileSync(path.join(repo.work, 'verify-local.config.mjs'), 'utf8')
      .replace("name: 'db',", "name: 'db', siteWhen: true,");
    repo.commit('site-only', { 'verify-local.config.mjs': config, 'site/index.html': 'ok' });
    repo.git(['push', '--quiet', 'origin', 'main']);
    const run = async (...targets) => {
      const result = await verify('release', targets.flatMap(target => ['--target', target]), repo.options);
      return result.run.checks.find(check => check.name === 'db').result;
    };
    assert.equal(await run('site'), 'skipped');
    assert.equal(await run('app', 'site'), 'unavailable');
    assert.equal(await run('site'), 'unavailable');
    repo.env.DB_AVAILABLE = '1';
    assert.equal(await run('site'), 'passed');
    assert.equal(await run('app'), 'passed');
    repo.commit('mixed', { 'db/file.sql': 'select 1', 'site/index.html': 'changed' });
    assert.equal(await run('site'), 'passed');
    repo.git(['push', '--quiet', 'origin', 'main']);
    assert.equal(await run('site'), 'passed');
  });

  test('checks get a temporary directory of their own, removed with the copy', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    repo.commit('feature', { 'src/b.js': '1\n' });
    const config = readFileSync(path.join(repo.work, 'verify-local.config.mjs'), 'utf8')
      .replace("command: 'echo lint >> \"$RUN_LOG\"'", `command: ${JSON.stringify("node -e \"const f=require('fs'),o=require('os');const t=o.tmpdir();if(!f.existsSync(t))process.exit(1);f.appendFileSync(process.env.RUN_LOG,'lint:'+t+'\\n')\"")} `);
    repo.commit('tmp', { 'verify-local.config.mjs': config });
    assert.equal((await verify('pr', [], repo.options)).status, 0);
    const tmp = repo.runs().find((line) => line.startsWith('lint:')).slice('lint:'.length);
    assert.ok(tmp.startsWith(path.join(repo.base, 'worktrees')), tmp);
    assert.ok(!existsSync(tmp), 'removed with the copy');
  });

  test('a nested project is linked only when its own lockfile is unchanged', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    repo.commit('nested', {
      'apps/a/package.json': '{ "name": "a" }\n',
      'apps/a/package-lock.json': '{ "lockfileVersion": 3, "v": 1 }\n',
      'apps/b/package.json': '{ "name": "b" }\n',
      'apps/b/package-lock.json': '{ "lockfileVersion": 3, "v": 1 }\n',
    });
    for (const app of ['a', 'b']) mkdirSync(path.join(repo.work, 'apps', app, 'node_modules', 'dep'), { recursive: true });
    repo.write('apps/b/package-lock.json', '{ "lockfileVersion": 3, "v": 2 }\n');
    await verify('pr', ['--keep'], repo.options);
    const copy = repo.lines.find((line) => line.includes('isolated copy kept at')).replace(/^.*kept at /, '').replace(/\.$/, '');
    assert.ok(existsSync(path.join(copy, 'apps', 'a', 'node_modules', 'dep')));
    assert.ok(!existsSync(path.join(copy, 'apps', 'b', 'node_modules')));
    assert.ok(repo.lines.some((line) => line.includes('apps/b/node_modules not linked')));
    repo.git(['worktree', 'remove', '--force', copy]);
  });

  test('the package manager version is recorded even without a packageManager field', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    repo.commit('no field', { 'package.json': '{ "name": "fixture" }\n' });
    const { proof } = await verify('pr', [], repo.options);
    assert.match(proof.packageManager ?? '', /^npm@\d+\./);
  });

  test('a release runs again a check whose identical inputs passed on another tree', async () => {
    const repo = makeRepository();
    // The release runs the database check too: say the database is up.
    repo.env.DB_AVAILABLE = '1';
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    repo.commit('feature', { 'src/b.js': '1\n' });
    assert.equal((await verify('pr', [], repo.options)).status, 0);
    repo.commit('docs', { 'docs/readme.md': '# more\n' });
    repo.clearRuns();
    assert.equal((await verify('pr', [], repo.options)).status, 0);
    assert.ok(!repo.runs().includes('lint'), 'a PR reuses lint: its inputs (src/**) did not change');
    repo.clearRuns();
    const release = await verify('release', [], repo.options);
    assert.equal(release.status, 0);
    assert.ok(repo.runs().includes('lint'), 'a release runs lint again');
  });

  test('a failed or incomplete release run never replaces a passed PR proof', async () => {
    const repo = makeRepository();
    // The release runs the database check too: say the database is up.
    repo.env.DB_AVAILABLE = '1';
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    const head = repo.commit('feature', { 'src/b.js': '1\n' });
    assert.equal((await verify('pr', [], repo.options)).status, 0);
    const failing = await verify('release', [], { ...repo.options, env: { ...repo.env, FAIL_BUILD: '1' } });
    assert.equal(failing.status, 1);
    const commonDir = path.join(repo.work, '.git');
    const tree = repo.git(['rev-parse', `${head}^{tree}`]);
    const kept = readProof(commonDir, tree);
    assert.equal(kept.kind, 'pr');
    assert.equal(kept.result, 'passed');
    assert.ok(existsSync(path.join(commonDir, 'verify-proofs', attemptName(tree, 'release', head))));

    repo.clearRuns();
    const passing = await verify('release', [], repo.options);
    assert.equal(passing.status, 0);
    assert.deepEqual(repo.runs(), ['lint', 'test', 'db', 'site-check', `build:${head}`], 'every release check runs again');
    assert.equal(readProof(commonDir, tree).kind, 'release');
  });

  test('a failed run for one more target never replaces a passed release proof', async () => {
    const repo = makeRepository();
    // The release runs the database check too: say the database is up.
    repo.env.DB_AVAILABLE = '1';
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    const head = repo.commit('feature', { 'src/b.js': '1\n' });
    assert.equal((await verify('release', [], repo.options)).status, 0);
    const failing = await verify('release', ['--target', 'site'], { ...repo.options, env: { ...repo.env, FAIL_BUILD: '1' } });
    assert.equal(failing.status, 1, 'the build runs again and fails');
    const commonDir = path.join(repo.work, '.git');
    const tree = repo.git(['rev-parse', `${head}^{tree}`]);
    const kept = readProof(commonDir, tree);
    assert.equal(kept.result, 'passed');
    assert.deepEqual(kept.targets, []);
    assert.ok(existsSync(path.join(commonDir, 'verify-proofs', attemptName(tree, 'release', head))));

    // A passing run for the target extends the proof of the same commit.
    assert.equal((await verify('release', ['--target', 'site'], repo.options)).status, 0);
    assert.deepEqual(readProof(commonDir, tree).targets, ['site']);
  });

  test('a check that needs a real install replaces the linked node_modules first', async () => {
    const repo = makeRepository();
    // The release runs the database check too: say the database is up.
    repo.env.DB_AVAILABLE = '1';
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    repo.commit('feature', { 'src/b.js': '1\n' });
    mkdirSync(path.join(repo.work, 'node_modules', 'ext'), { recursive: true });
    const { status } = await verify('release', ['--target', 'app'], repo.options);
    assert.equal(status, 0);
    const runs = repo.runs();
    assert.deepEqual(runs.slice(runs.indexOf('install')), ['install', 'bundle']);
    assert.ok(runs.indexOf('lint') < runs.indexOf('install'), 'the other checks ran on the links');
    assert.ok(existsSync(path.join(repo.work, 'node_modules', 'ext')), 'the main checkout keeps its packages');
  });
});

describe('cleanup of the isolated copy', () => {
  const left = (dir) => (existsSync(dir) ? readdirSync(dir) : []);

  test('the copy, its .tmp directory and its owner file are removed after a pass and after a failure', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    repo.commit('feature', { 'src/b.js': '1\n' });
    assert.equal((await verify('pr', [], repo.options)).status, 0);
    assert.deepEqual(left(repo.options.worktreeRoot), []);
    const config = readFileSync(path.join(repo.work, 'verify-local.config.mjs'), 'utf8');
    repo.commit('fail', { 'verify-local.config.mjs': config.replace(`command: 'echo lint >> "$RUN_LOG"'`, `command: 'exit 3'`) });
    assert.notEqual((await verify('pr', [], repo.options)).status, 0);
    assert.deepEqual(left(repo.options.worktreeRoot), []);
  });

  test('consecutive runs check their commit out at the same path', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    repo.commit('feature', { 'src/b.js': '1\n' });
    assert.equal((await verify('pr', [], repo.options)).status, 0);
    repo.commit('more', { 'src/b.js': '2\n' });
    assert.equal((await verify('pr', [], repo.options)).status, 0);
    const copies = repo.lines.map((line) => /isolated copy (\S+): /.exec(line)?.[1]).filter(Boolean);
    assert.equal(copies.length, 2);
    assert.equal(copies[1], copies[0]);
    assert.equal(path.basename(copies[0]), `${path.basename(repo.work)}-0`);
    assert.deepEqual(left(repo.options.worktreeRoot), []);
  });

  test('a copy takes the lowest slot no run holds, past the last slot a random name', () => {
    const base = mkdtempSync(path.join(scratch, 'slots-'));
    assert.equal(path.basename(claimCopy(base, 'repo')), 'repo-0');
    // A live run owns slot 0.
    assert.equal(path.basename(claimCopy(base, 'repo')), 'repo-1');
    // A kept copy keeps its slot without an owner; a slot its run has left is free again.
    mkdirSync(path.join(base, 'repo-1'));
    rmSync(path.join(base, 'repo-1.owner'));
    rmSync(path.join(base, 'repo-0.owner'));
    assert.equal(path.basename(claimCopy(base, 'repo')), 'repo-0');
    // A .tmp directory alone (its copy being removed) also keeps the slot: TMPDIR is never reused.
    mkdirSync(path.join(base, 'repo-2.tmp'));
    assert.equal(path.basename(claimCopy(base, 'repo')), 'repo-3');
    for (let slot = 4; slot < COPY_SLOTS; slot++) claimCopy(base, 'repo');
    assert.match(path.basename(claimCopy(base, 'repo')), /^repo-[0-9a-f]{6}$/);
  });

  test('a later run sweeps copies whose owner is gone, and keeps those of a live run', () => {
    const base = mkdtempSync(path.join(scratch, 'copies-'));
    const dead = spawnSync(process.execPath, ['-e', '']).pid;
    const make = (name, owner) => {
      mkdirSync(path.join(base, name, 'node_modules'), { recursive: true });
      mkdirSync(path.join(base, `${name}.tmp`));
      if (owner) writeFileSync(path.join(base, `${name}.owner`), `${owner} ${os.hostname()} 0123456789abcdef`);
    };
    make('dead-aaaaaa', dead);
    make('live-bbbbbb', process.pid);
    make('legacy-cccccc', null);
    make('fresh-dddddd', null);
    const old = new Date(Date.now() - RUN_MAX_MS - 60_000);
    for (const name of ['legacy-cccccc', 'legacy-cccccc.tmp']) utimesSync(path.join(base, name), old, old);
    const lines = [];
    const swept = sweepStaleCopies(base, (line) => lines.push(line)).map((dir) => path.basename(dir)).sort();
    assert.deepEqual(swept, ['dead-aaaaaa', 'legacy-cccccc']);
    assert.deepEqual(readdirSync(base).sort(), ['fresh-dddddd', 'fresh-dddddd.tmp', 'live-bbbbbb', 'live-bbbbbb.owner', 'live-bbbbbb.tmp']);
    assert.match(lines.join('\n'), /removed 2 isolated copies left by runs that are gone/);
  });
});

describe('node_modules of the isolated copy', () => {
  test('links installed packages and points workspace links at the isolated copy', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    repo.commit('workspace', {
      'packages/ws/package.json': '{ "name": "@fixture/ws" }\n',
      'packages/ws/index.js': 'module.exports = "verified";\n',
    });
    mkdirSync(path.join(repo.work, 'node_modules', 'ext'), { recursive: true });
    writeFileSync(path.join(repo.work, 'node_modules', 'ext', 'index.js'), 'module.exports = 1;\n');
    mkdirSync(path.join(repo.work, 'node_modules', '@fixture'), { recursive: true });
    symlinkSync('../../packages/ws', path.join(repo.work, 'node_modules', '@fixture', 'ws'));
    // The checkout's workspace source differs from the commit being verified.
    repo.write('packages/ws/index.js', 'module.exports = "work in progress";\n');

    await verify('pr', ['--keep'], repo.options);
    const kept = repo.lines.find((line) => line.includes('isolated copy kept at'));
    const copy = kept.replace(/^.*kept at /, '').replace(/\.$/, '');
    assert.ok(lstatSync(path.join(copy, 'node_modules', 'ext')).isSymbolicLink());
    assert.equal(
      realpathSync(readlinkSync(path.join(copy, 'node_modules', 'ext'))),
      realpathSync(path.join(repo.work, 'node_modules', 'ext')),
    );
    assert.equal(
      readFileSync(path.join(copy, 'node_modules', '@fixture', 'ws', 'index.js'), 'utf8'),
      'module.exports = "verified";\n',
    );
    assert.deepEqual(repo.runs().filter((line) => line === 'install'), [], 'same lockfile: nothing installed');
    repo.git(['worktree', 'remove', '--force', copy]);
  });

  test('installs when the lockfile of the commit differs from the checkout', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    repo.commit('deps', { 'package-lock.json': '{ "lockfileVersion": 3, "packages": {} }\n' });
    mkdirSync(path.join(repo.work, 'node_modules'), { recursive: true });
    repo.write('package-lock.json', '{ "lockfileVersion": 3 }\n');
    assert.equal((await verify('pr', [], repo.options)).status, 0);
    assert.equal(repo.runs()[0], 'install');
  });
});
