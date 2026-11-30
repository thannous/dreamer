// Tests of scripts/verify-local.mjs, the engine of the common delivery rule:
// The deploy guard against the run log: the latest release run, open checks and unreadable lines.
// Each repository keeps and pins its own copy. The engine tests are split by theme
// into scripts/test-verify-local-*.mjs so that `node --test` runs them side by side;
// each test builds its own scratch repository. Run: npm run test:verify-local

import assert from 'node:assert/strict';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';

import { ENGINE_FILE_SHA256, checkReleaseProof, proofBlock, readRunLog, openChecks, RUN_LOG_UNREADABLE, runLogName, status, verify } from './verify-local.mjs';

import { makeRepository } from './test-support/verify-fixture.mjs';

describe('verify:release and the deploy guard', () => {
  test('a deploy needs the latest release run of the commit passed and no open check, whatever the times', async () => {
    const repo = makeRepository();
    repo.env.DB_AVAILABLE = '1';
    const head = repo.commit('site', { 'site/index.html': '<p>ok</p>\n' });
    repo.git(['push', '--quiet', 'origin', 'main']);
    const guard = () => checkReleaseProof({ cwd: repo.work, env: repo.env, fetch: false }).failures;
    const checks = () => guard().map((failure) => failure.check);
    const proofs = path.join(repo.work, '.git', 'verify-proofs');
    const append = (entry) => writeFileSync(path.join(proofs, runLogName(head)), `${JSON.stringify({ sha: head, ...entry })}\n`, { flag: 'a' });
    assert.equal((await verify('release', [], repo.options)).status, 0);
    assert.deepEqual(guard(), []);
    // Pass, then fail: refused.
    assert.equal((await verify('release', [], { ...repo.options, env: { ...repo.env, FAIL_BUILD: '1' } })).status, 1);
    let failures = guard();
    assert.deepEqual(failures.map((failure) => failure.check), ['proof-latest-release', 'proof-open-check']);
    assert.match(failures[0].message, new RegExp(`^the latest release run of ${head} failed at `));
    assert.match(failures[1].message, new RegExp(`^open on ${head}: build \\(release failed at [^)]+\\); a run that really reruns them must pass, then verify:release on HEAD$`));
    // Pass, fail, pass: accepted.
    assert.equal((await verify('release', [], repo.options)).status, 0);
    assert.deepEqual(guard(), []);
    // A failed PR check after the release pass: refused.
    assert.equal((await verify('pr', ['--force'], { ...repo.options, env: { ...repo.env, FAIL_TEST: '1' } })).status, 1);
    assert.deepEqual(checks(), ['proof-open-check']);
    assert.match(guard()[0].message, /: test \(pr failed at /);
    // The next PR run cannot reuse that check: it really reruns it (here it fails again).
    repo.clearRuns();
    assert.equal((await verify('pr', [], { ...repo.options, env: { ...repo.env, FAIL_TEST: '1' } })).status, 1);
    assert.ok(repo.runs().includes('test'), 'the open check ran again, it was not reused');
    assert.deepEqual(checks(), ['proof-open-check']);
    // A reused pass (0 run) never closes it.
    append({ kind: 'pr', result: 'passed', finishedAt: new Date().toISOString(), checks: [{ name: 'lint', result: 'passed', reused: true }, { name: 'test', result: 'passed', reused: true }] });
    assert.deepEqual(checks(), ['proof-open-check']);
    // A real rerun that passes closes it.
    repo.clearRuns();
    assert.equal((await verify('pr', [], repo.options)).status, 0);
    assert.ok(repo.runs().includes('test'));
    assert.deepEqual(guard(), []);
    // No clock: a failed result stamped 2020 is still open, until a real pass after it.
    append({ kind: 'pr', result: 'failed', finishedAt: '2020-01-01T00:01:00.000Z', checks: [{ name: 'lint', result: 'failed' }] });
    assert.deepEqual(checks(), ['proof-open-check']);
    assert.match(guard()[0].message, /lint \(pr failed at 2020-01-01T00:01:00\.000Z\)/);
    assert.equal((await verify('release', [], repo.options)).status, 0);
    assert.deepEqual(guard(), []);
    // Pass, then incomplete: refused.
    assert.equal((await verify('release', [], { ...repo.options, env: { ...repo.env, DB_AVAILABLE: '' } })).status, 2);
    assert.deepEqual(checks(), ['proof-latest-release', 'proof-open-check']);
    // A proof without a run log (an older engine) is refused.
    rmSync(path.join(proofs, runLogName(head)));
    assert.deepEqual(checks(), ['proof-latest-release']);
  });

  for (const [how, spoil] of [
    ['a truncated last line', (text) => `${text}{"kind":"release","sha":"`],
    // Garbage, then a later entry that closes nothing: the garbage is in the middle.
    ['garbage JSON in the middle', (text, sha) => `${text}{not json\n${JSON.stringify({ kind: 'pr', sha, result: 'passed', checks: [] })}\n`],
  ]) test(`${how} in the run log opens every known check, each until its own real pass`, async () => {
    const repo = makeRepository();
    repo.env.DB_AVAILABLE = '1';
    const head = repo.commit('site', { 'site/index.html': '<p>ok</p>\n' });
    repo.git(['push', '--quiet', 'origin', 'main']);
    const guard = () => checkReleaseProof({ cwd: repo.work, env: repo.env, fetch: false }).failures;
    const file = path.join(repo.work, '.git', 'verify-proofs', runLogName(head));
    assert.equal((await verify('release', [], repo.options)).status, 0);
    assert.equal((await verify('pr', [], repo.options)).status, 0);
    assert.deepEqual(guard(), []);
    writeFileSync(file, spoil(readFileSync(file, 'utf8'), head));
    let failures = guard();
    assert.deepEqual(failures.map((failure) => failure.check), ['proof-open-check']);
    assert.match(failures[0].message, new RegExp(`open on ${head}: lint \\(unreadable run log line \\d+, counts as failed\\)`));
    for (const name of ['lint', 'test', 'db', 'site', 'build', 'bundle', 'site-e2e']) assert.ok(failures[0].message.includes(`${name} (unreadable`), name);
    repo.lines.length = 0;
    await status(['--json'], repo.options);
    const shown = JSON.parse(repo.lines.join('\n')).openChecks;
    assert.equal(shown.length, 7);
    assert.ok(shown.every((item) => item.kind === 'unreadable'));
    repo.lines.length = 0;
    await proofBlock([], repo.options);
    assert.match(repo.lines.join('\n'), /^- Open on this commit: lint \(unreadable run log line \d+/m);
    // Nothing is reused after it, and a PR pass does not clear it.
    repo.clearRuns();
    assert.equal((await verify('pr', [], repo.options)).status, 0);
    assert.ok(repo.runs().includes('lint') && repo.runs().includes('test'), `nothing reused: ${repo.runs().join(',')}`);
    assert.deepEqual(guard().map((failure) => failure.check), ['proof-open-check']);
    // A plain release closes what it runs; the target-only checks stay open
    // until a run of their targets. Each entry is on a line of its own even
    // after a torn last line.
    assert.equal((await verify('release', [], repo.options)).status, 0);
    assert.equal(readRunLog(path.join(repo.work, '.git'), head).at(-1).kind, 'release');
    failures = guard();
    assert.deepEqual(failures.map((failure) => failure.check), ['proof-open-check']);
    assert.match(failures[0].message, /: bundle \(unreadable.*site-e2e \(unreadable/);
    assert.equal((await verify('release', ['--target', 'app', '--target', 'site'], repo.options)).status, 0);
    assert.deepEqual(guard(), []);
  });

  test('after an unreadable line, a skipped target-only or `when` check stays open until it really passes', async () => {
    const repo = makeRepository();
    repo.env.DB_AVAILABLE = '1';
    const head = repo.commit('site', { 'site/index.html': '<p>ok</p>\n' });
    repo.git(['push', '--quiet', 'origin', 'main']);
    const guard = (targets = []) => checkReleaseProof({ cwd: repo.work, env: repo.env, fetch: false, targets }).failures;
    const file = path.join(repo.work, '.git', 'verify-proofs', runLogName(head));
    const cut = () => { const text = readFileSync(file, 'utf8'); writeFileSync(file, text.slice(0, text.length - 40)); };
    const openNames = (targets) => {
      const failure = guard(targets).find((item) => item.check === 'proof-open-check');
      return failure ? failure.message : '';
    };
    // Target-only check: target-app pass, target-app fail, then the failure line is cut.
    assert.equal((await verify('release', ['--target', 'app'], repo.options)).status, 0);
    assert.equal((await verify('release', ['--target', 'app'], { ...repo.options, env: { ...repo.env, FAIL_BUNDLE: '1' } })).status, 1);
    cut();
    // A plain release skips bundle: it stays open, and the guard for target app refuses.
    assert.equal((await verify('release', [], repo.options)).status, 0);
    assert.match(openNames(['app']), /\bbundle \((unreadable|release interrupted)/);
    // A real pass of bundle closes it.
    assert.equal((await verify('release', ['--target', 'app', '--target', 'site'], repo.options)).status, 0);
    assert.deepEqual(guard(['app']), []);

    // `when` check: db passes, then fails, then the failure line is cut. A
    // release always runs `when` checks, so the skip comes from a PR run here.
    assert.equal((await verify('release', [], { ...repo.options, env: { ...repo.env, FAIL_DB: '1' } })).status, 1);
    cut();
    repo.clearRuns();
    assert.equal((await verify('pr', [], repo.options)).status, 0);
    assert.ok(!repo.runs().includes('db'), 'the PR run left db out of scope');
    assert.match(openNames([]), /\bdb \((unreadable|release interrupted)/);
    repo.clearRuns();
    assert.equal((await verify('release', ['--target', 'app', '--target', 'site'], repo.options)).status, 0);
    assert.ok(repo.runs().includes('db'));
    assert.deepEqual(guard(['app']), []);
  });

  test('an unreadable line opens each known check; only its own real pass closes it', () => {
    const bad = { kind: 'unreadable', result: 'unreadable', line: 2, finishedAt: null, checks: [] };
    assert.deepEqual(openChecks([bad]).map((item) => item.check), [RUN_LOG_UNREADABLE], 'no check known yet');
    const log = [
      { kind: 'release', result: 'passed', finishedAt: 't1', engine: ENGINE_FILE_SHA256, known: ['a', 'b', 'c', 'd'], checks: [{ name: 'a', result: 'passed' }] },
      bad,
      { kind: 'pr', result: 'passed', finishedAt: 't2', engine: ENGINE_FILE_SHA256, checks: [{ name: 'a', result: 'passed' }, { name: 'b', result: 'passed', reused: true }, { name: 'c', result: 'skipped' }] },
    ];
    assert.deepEqual(openChecks(log).map((item) => item.check), ['b', 'c', 'd']);
    assert.deepEqual(openChecks(log, ['e']).map((item) => item.check).sort(), ['b', 'c', 'd', 'e']);
  });
});
