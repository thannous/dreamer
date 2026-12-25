// Tests of scripts/verify-local.mjs, the engine of the common delivery rule:
// The proof block and the deploy guard against proofs: open checks, release and PR proofs of one tree, delivery files.
// Each repository keeps and pins its own copy. The engine tests are split by theme
// into scripts/test-verify-local-*.mjs so that `node --test` runs them side by side;
// each test builds its own scratch repository. Run: npm run test:verify-local

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';

import { PROOF_FORMAT_VERSION, ENGINE_FILE_SHA256, attemptName, checkReleaseProof, loadExternalSources, readProof, readRunLog, windowsLocalPath, runLogName, stepGrace, status, verify } from './verify-local.mjs';

import { ENGINE, makeRepository } from './test-support/verify-fixture.mjs';

describe('verify:release and the deploy guard', () => {
  test('Windows: an admin-share spelling of a local path compares as its drive path', () => {
    for (const [given, wanted] of [
      ['\\\\localhost\\c$\\repo', 'c:\\repo'],
      ['\\\\127.0.0.1\\C$\\repo', 'C:\\repo'],
      [`\\\\${os.hostname()}\\d$\\x`, 'd:\\x'],
      ['\\\\?\\UNC\\localhost\\c$\\x', 'c:\\x'],
      ['\\\\?\\C:\\x', 'C:\\x'],
      ['\\\\.\\c:\\x', 'c:\\x'],
      ['\\\\server\\c$\\x', '\\\\server\\c$\\x'],
      ['\\\\localhost\\share\\x', '\\\\localhost\\share\\x'],
    ]) assert.equal(windowsLocalPath(given), wanted, given);
  });

  test('a failed release that is the first run of a commit stays open under a later PR pass', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    const head = repo.commit('feature', { 'src/b.js': '1\n' });
    assert.equal((await verify('release', [], { ...repo.options, env: { ...repo.env, DB_AVAILABLE: '1', FAIL_BUILD: '1' } })).status, 1);
    assert.equal((await verify('pr', [], repo.options)).status, 0);
    repo.lines.length = 0;
    await status([], repo.options);
    assert.match(repo.lines.join('\n'), /pr proof passed .*; open on this commit: build \(release failed at /);
    repo.git(['checkout', '--quiet', 'main']);
    repo.git(['reset', '--quiet', '--hard', head]);
    repo.git(['push', '--quiet', 'origin', 'main']);
    const failures = checkReleaseProof({ cwd: repo.work, env: repo.env, fetch: false }).failures.map((failure) => failure.check);
    assert.deepEqual(failures, ['proof-kind', 'proof-latest-release', 'proof-open-check']);
  });

  test('a PR pass that ends while a release fails on the same commit does not erase the failure', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    const config = readFileSync(path.join(repo.work, 'verify-local.config.mjs'), 'utf8');
    const flag = path.join(repo.base, 'go');
    // The PR run's lint waits (when asked) until the release run is over.
    const head = repo.commit('wait', {
      'src/b.js': '1\n',
      'verify-local.config.mjs': config.replace(`command: 'echo lint >> "$RUN_LOG"'`, () => `command: 'if [ -n "$WAIT_FLAG" ]; then touch "$WAIT_FLAG.started"; while [ ! -f "$WAIT_FLAG" ]; do sleep 0.05; done; fi; echo lint >> "$RUN_LOG"'`),
    });
    const pr = spawn(process.execPath, [ENGINE, 'pr'], {
      cwd: repo.work,
      env: { ...repo.env, WAIT_FLAG: flag, VERIFY_LOCAL_HEAVY_LOCK: path.join(repo.base, 'pr.lock') },
      stdio: 'ignore',
    });
    const exited = new Promise((resolve) => pr.on('exit', resolve));
    try {
      for (let i = 0; i < 400 && !existsSync(`${flag}.started`); i += 1) await new Promise((resolve) => setTimeout(resolve, 50));
      assert.ok(existsSync(`${flag}.started`), 'the PR run is in its lint step');
      assert.equal((await verify('release', [], { ...repo.options, env: { ...repo.env, DB_AVAILABLE: '1', FAIL_BUILD: '1' } })).status, 1);
      writeFileSync(flag, '');
      assert.equal(await exited, 0, 'the PR run passed');
    } finally {
      pr.kill('SIGKILL');
    }
    const runs = readRunLog(path.join(repo.work, '.git'), head);
    assert.deepEqual(runs.map((entry) => `${entry.kind} ${entry.result}`), ['release failed', 'pr passed']);
    repo.lines.length = 0;
    await status(['--json'], repo.options);
    const shown = JSON.parse(repo.lines.join('\n'));
    assert.equal(shown.kind, 'pr');
    assert.deepEqual(shown.openChecks.map((item) => `${item.check} ${item.kind} ${item.result}`), ['build release failed']);
  });

  test('a deploy needs a release proof for HEAD = origin/main; a PR proof or another commit is refused', async () => {
    const repo = makeRepository();
    // The release runs the database check too: say the database is up.
    repo.env.DB_AVAILABLE = '1';
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    const head = repo.commit('feature', { 'src/b.js': '1\n' });
    assert.equal((await verify('release', [], repo.options)).status, 0);

    // Squash-merge: main gets a new commit with the same tree.
    const tree = repo.git(['rev-parse', `${head}^{tree}`]);
    const squash = repo.git(['commit-tree', tree, '-p', 'main', '-m', 'squash']);
    repo.git(['checkout', '--quiet', 'main']);
    repo.git(['reset', '--quiet', '--hard', squash]);
    repo.git(['push', '--quiet', 'origin', 'main']);

    const before = checkReleaseProof({ cwd: repo.work, env: repo.env, fetch: false });
    assert.deepEqual(before.failures.map((failure) => failure.check), ['proof-matches-head', 'proof-latest-release']);

    repo.clearRuns();
    assert.equal((await verify('release', [], repo.options)).status, 0);
    assert.deepEqual(repo.runs(), ['lint', 'test', 'db', 'site-check', `build:${squash}`], 'every release check runs again on the delivered commit');
    assert.deepEqual(checkReleaseProof({ cwd: repo.work, env: repo.env, fetch: false }).failures, []);
    assert.deepEqual(
      checkReleaseProof({ cwd: repo.work, env: repo.env, fetch: false, targets: ['site'] }).failures.map((failure) => failure.check),
      ['proof-target'],
    );

    // A PR proof never unlocks a deploy.
    const next = repo.commit('next', { 'src/c.js': '1\n' });
    repo.git(['push', '--quiet', 'origin', 'main']);
    assert.equal((await verify('pr', [], repo.options)).status, 0);
    const refused = checkReleaseProof({ cwd: repo.work, env: repo.env, fetch: false });
    assert.equal(refused.head, next);
    assert.deepEqual(refused.failures.map((failure) => failure.check), ['proof-kind', 'proof-latest-release']);

    repo.write('dirty.txt', 'x\n');
    assert.ok(checkReleaseProof({ cwd: repo.work, env: repo.env, fetch: false }).failures.some((failure) => failure.check === 'clean-tree'));
  });

  test('the deploy guard refuses a forged external entry and a proof of an older format', async () => {
    const repo = makeRepository();
    const head = repo.git(['rev-parse', 'HEAD']);
    const tree = repo.git(['rev-parse', 'HEAD^{tree}']);
    const commonDir = path.join(repo.work, '.git');
    const forged = (version, external) => ({
      version, engine: ENGINE_FILE_SHA256, rule: 'regle-commune-livraison v2', kind: 'release', sha: head, tree, clean: true, result: 'passed',
      startedAt: 'x', finishedAt: 'x', command: 'x', node: process.version, packageManager: null, targets: [],
      checks: [{ name: 'test', result: 'passed', external, specialised: false }],
    });
    mkdirSync(path.join(commonDir, 'verify-proofs'), { recursive: true });
    const file = path.join(commonDir, 'verify-proofs', `${tree}.json`);
    // Its run log says the release passed, so only the proof itself is judged here.
    const logLine = (engine) => `${JSON.stringify({ kind: 'release', sha: head, tree, result: 'passed', finishedAt: 'x', engine, checks: [{ name: 'test', result: 'passed', external: true }] })}\n`;
    writeFileSync(path.join(commonDir, 'verify-proofs', runLogName(head)), logLine(ENGINE_FILE_SHA256));

    writeFileSync(file, JSON.stringify(forged(2, 'x')));
    const older = checkReleaseProof({ cwd: repo.work, env: repo.env, fetch: false }).failures;
    assert.deepEqual(older.map((failure) => failure.check), ['proof-present']);
    assert.match(older[0].message, new RegExp(`has format 2, older than ${PROOF_FORMAT_VERSION}`));

    // Format 3 (the previous engine's) is refused for a deploy.
    writeFileSync(file, JSON.stringify(forged(3, undefined)));
    const v3 = checkReleaseProof({ cwd: repo.work, env: repo.env, fetch: false }).failures;
    assert.deepEqual(v3.map((failure) => failure.check), ['proof-present']);
    assert.match(v3[0].message, /has format 3, older than 4/);
    // A v4 proof, or a run log entry, from another engine (or none) is refused.
    const other = 'f'.repeat(64);
    const guardChecks = () => checkReleaseProof({ cwd: repo.work, env: repo.env, fetch: false }).failures;
    writeFileSync(file, JSON.stringify({ ...forged(PROOF_FORMAT_VERSION, undefined), engine: other }));
    assert.deepEqual(guardChecks().map((failure) => failure.check), ['proof-engine']);
    assert.match(guardChecks()[0].message, /written by engine ffffffffffff, not .* pinned at HEAD/);
    const {
  engine,
  ...noEngine
} = forged(PROOF_FORMAT_VERSION, undefined);
    assert.equal(engine, ENGINE_FILE_SHA256);
    writeFileSync(file, JSON.stringify(noEngine));
    assert.deepEqual(guardChecks().map((failure) => failure.check), ['proof-engine']);
    writeFileSync(file, JSON.stringify(forged(PROOF_FORMAT_VERSION, undefined)));
    writeFileSync(path.join(commonDir, 'verify-proofs', runLogName(head)), logLine(other));
    assert.deepEqual(guardChecks().map((failure) => failure.check), ['proof-latest-release'], 'a run logged by another engine');
    writeFileSync(path.join(commonDir, 'verify-proofs', runLogName(head)), logLine(ENGINE_FILE_SHA256));
    assert.deepEqual(guardChecks(), [], 'a fresh v4 proof of the pinned engine is accepted');

    writeFileSync(file, JSON.stringify(forged(PROOF_FORMAT_VERSION, 'x')));
    assert.deepEqual(checkReleaseProof({ cwd: repo.work, env: repo.env, fetch: false }).failures.map((failure) => failure.check), ['proof-external']);

    // A specialised external entry is checked against the repository's own externalSources.
    const proofWith = (external) => ({ ...forged(PROOF_FORMAT_VERSION, external), checks: [{ name: 'db', result: 'passed', external, specialised: true }] });
    const failuresOf = (external, externalSources) => {
      writeFileSync(file, JSON.stringify(proofWith(external)));
      return checkReleaseProof({ cwd: repo.work, env: repo.env, fetch: false, externalSources }).failures.map((failure) => failure.check);
    };
    assert.deepEqual(failuresOf(`owner-machine: tanuki pgTAP on ${head}`), []);
    assert.deepEqual(failuresOf(`owner-machine:x ${head}`), ['proof-external'], 'the deploy guard checks the owner-machine shape too');
    assert.deepEqual(failuresOf(`owner-machine: tanuki pgTAP on ${head.toUpperCase()}`), ['proof-external'], 'an uppercase head alone is refused at deploy');
    assert.deepEqual(failuresOf(`https://ci.example/run/1 on ${head.toUpperCase()}`, ['https://ci.example/run/']), ['proof-external'], 'an uppercase head alone is refused at deploy');
    assert.deepEqual(failuresOf(`https://ci.example/run/1 on ${head}`), ['proof-external'], 'no listed source by default');
    assert.deepEqual(failuresOf(`https://ci.example/run/1 on ${head}`, await loadExternalSources({ cwd: repo.work, env: repo.env })), []);
    assert.deepEqual(failuresOf(`https://other.example/run/1 on ${head}`, ['https://ci.example/run/']), ['proof-external']);
  });

  test('the TERM to KILL grace of a step is 5 s by default, clamped to 1 s to 30 s', () => {
    assert.equal(stepGrace({}), 5000);
    for (const [value, expected] of [['', 5000], [' ', 5000], ['abc', 5000], ['-1', 5000], ['Infinity', 5000], ['0', 1000], ['999', 1000], ['1000', 1000], ['2500', 2500], ['30000', 30000], ['99999999', 30000]]) {
      assert.equal(stepGrace({ VERIFY_LOCAL_STEP_GRACE_MS: value }), expected, JSON.stringify(value));
    }
  });

  test('a PR head with the tree of an earlier release proof gets its own proof, and the release proof stays for a deploy', async () => {
    const repo = makeRepository();
    repo.env.DB_AVAILABLE = '1';
    const released = repo.commit('site', { 'site/index.html': '<p>ok</p>\n' });
    repo.git(['push', '--quiet', 'origin', 'main']);
    assert.equal((await verify('release', [], repo.options)).status, 0);
    // Another commit with the same tree (a squash or a rebase) as the PR head.
    const tree = repo.git(['rev-parse', `${released}^{tree}`]);
    const head = repo.git(['commit-tree', tree, '-p', released, '-m', 'same tree']);
    repo.git(['checkout', '--quiet', '-b', 'feature', head]);
    assert.equal((await verify('pr', [], repo.options)).status, 0);
    assert.ok(repo.lines.some((line) => line.includes('the passed release proof of this tree is kept')), repo.lines.join('\n'));
    repo.lines.length = 0;
    await status([], repo.options);
    assert.ok(repo.lines.some((line) => line.includes(`pr proof passed`) && line.includes(head.slice(0, 12))), repo.lines.join('\n'));
    // The tree's proof is still the release proof of the released commit: a
    // deploy of that commit passes, a deploy of the PR head does not.
    assert.equal(readProof(path.join(repo.work, '.git'), tree).sha, released);
    assert.ok(checkReleaseProof({ cwd: repo.work, env: repo.env, fetch: false }).failures.some((failure) => failure.check === 'head-is-origin-main'));
    repo.git(['checkout', '--quiet', 'main']);
    assert.deepEqual(checkReleaseProof({ cwd: repo.work, env: repo.env, fetch: false }).failures, []);
    repo.git(['checkout', '--quiet', 'feature']);
    // A second PR commit on the same tree keeps its own run: neither overwrites the other.
    const second = repo.git(['commit-tree', tree, '-p', released, '-m', 'same tree again']);
    repo.git(['checkout', '--quiet', '-b', 'second', second]);
    assert.equal((await verify('pr', [], repo.options)).status, 0);
    for (const commit of [head, second]) {
      assert.ok(existsSync(path.join(repo.work, '.git', 'verify-proofs', attemptName(tree, 'pr', commit))));
    }
  });
});
