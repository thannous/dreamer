// Tests of scripts/verify-local.mjs, the engine of the common delivery rule:
// verify:pr: globs, parallel checks and the PR run itself (reuse, --plan, --external evidence, environment).
// Each repository keeps and pins its own copy. The engine tests are split by theme
// into scripts/test-verify-local-*.mjs so that `node --test` runs them side by side;
// each test builds its own scratch repository. Run: npm run test:verify-local

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';

import { PROOF_FORMAT_VERSION, attemptName, checkFingerprint, normaliseConfig, externalEvidenceIssue, globToRegExp, matchesAny, pastDurations, writeProof, verify } from './verify-local.mjs';

import { ENGINE, CONFIG, makeRepository } from './test-support/verify-fixture.mjs';

describe('globs', () => {
  test('** crosses directories, * does not, a trailing slash is a prefix', () => {
    assert.ok(globToRegExp('src/**').test('src/a/b.js'));
    assert.ok(globToRegExp('**/.env').test('.env'));
    assert.ok(globToRegExp('**/.env').test('apps/web/.env'));
    assert.ok(!globToRegExp('src/*.js').test('src/a/b.js'));
    assert.ok(globToRegExp('db/').test('db/migrations/1.sql'));
    assert.ok(!globToRegExp('db/').test('dbx/1.sql'));
  });

  test('a ! glob takes files back, and the last glob that matches a file decides', () => {
    const scope = ['**', '!docs/', 'docs/api.ts', '!**/*.md'];
    assert.ok(matchesAny('src/a.ts', scope));
    assert.ok(!matchesAny('docs/guide.txt', scope));
    assert.ok(matchesAny('docs/api.ts', scope));
    assert.ok(!matchesAny('src/README.md', scope));
    assert.ok(!matchesAny('src/a.ts', ['!docs/']), 'negations alone take nothing');
    for (const field of ['when', 'inputs', 'exclude']) {
      assert.throws(() => normaliseConfig({ checks: [{ name: 'x', command: 'true', [field]: ['!docs/', '**'] }] }), /takes back nothing/);
    }
  });
});

describe('parallel checks', () => {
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

describe('verify:pr', () => {
  test('checks the commit in an isolated copy and writes a proof keyed by tree', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    const sha = repo.commit('feature', { 'src/b.js': 'export const b = 1;\n' });
    // Work in progress is neither checked nor disturbed.
    repo.write('src/a.js', 'broken\n');
    repo.write('scratch.txt', 'untracked\n');

    const {
  status,
  proof
} = await verify('pr', [], repo.options);
    assert.equal(status, 0);
    assert.deepEqual(repo.runs(), ['lint', 'test']);
    const tree = repo.git(['rev-parse', `${sha}^{tree}`]);
    assert.equal(proof.tree, tree);
    assert.equal(proof.sha, sha);
    for (const field of ['version', 'sha', 'clean', 'startedAt', 'finishedAt', 'command', 'node', 'tree', 'kind', 'checks', 'packageManager']) {
      assert.ok(field in proof, `proof has ${field}`);
    }
    assert.equal(proof.version, PROOF_FORMAT_VERSION);
    assert.equal(proof.kind, 'pr');
    assert.equal(proof.clean, true);
    assert.equal(proof.packageManager, 'npm@11.0.0');
    assert.equal(proof.command, 'npm run verify:pr');
    const commonDir = path.join(repo.work, '.git');
    assert.ok(existsSync(path.join(commonDir, 'verify-proofs', `${tree}.json`)));
    assert.equal(readFileSync(path.join(repo.work, 'src/a.js'), 'utf8'), 'broken\n');
    assert.equal(repo.git(['worktree', 'list']).split('\n').length, 1, 'the isolated copy is removed');
    // The committed config is loaded from the clone's own git directory, whatever the current directory.
    assert.ok(existsSync(path.join(commonDir, 'verify-local')), 'config copy kept in the shared git directory');
    assert.equal(proof.checks.find((check) => check.name === 'db').result, 'skipped');
  });

  test('a squash of an up-to-date branch reuses the proof without running anything', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    repo.commit('one', { 'src/b.js': '1\n' });
    const head = repo.commit('two', { 'src/b.js': '2\n' });
    assert.equal((await verify('pr', [], repo.options)).status, 0);
    repo.clearRuns();

    // The squash commit has another SHA but the same tree.
    const tree = repo.git(['rev-parse', `${head}^{tree}`]);
    const squash = repo.git(['commit-tree', tree, '-p', 'origin/main', '-m', 'squash']);
    const {
  status,
  proof
} = await verify('pr', ['--rev', squash], repo.options);
    assert.equal(status, 0);
    assert.deepEqual(repo.runs(), []);
    assert.ok(proof.checks.filter((check) => check.result === 'passed').every((check) => check.reused));
  });

  test('after the base moves, only checks whose inputs changed run again', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    repo.commit('feature', { 'src/b.js': '1\n' });
    assert.equal((await verify('pr', [], repo.options)).status, 0);

    // main moves with a docs-only change, then the branch merges it.
    repo.git(['checkout', '--quiet', 'main']);
    repo.commit('docs', { 'docs/readme.md': '# changed\n' });
    repo.git(['push', '--quiet', 'origin', 'main']);
    repo.git(['checkout', '--quiet', 'feature']);
    repo.git(['merge', '--quiet', '--no-edit', 'main']);
    repo.clearRuns();

    const {
  status,
  proof
} = await verify('pr', [], repo.options);
    assert.equal(status, 0);
    assert.deepEqual(repo.runs(), ['test'], 'lint (src/** only) is reused, test (whole tree) runs');
    assert.equal(proof.checks.find((check) => check.name === 'lint').reused, true);
  });

  test('a specialised check runs only when its inputs change, and can come from elsewhere', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    const sha = repo.commit('migration', { 'db/1.sql': 'select 1;\n' });

    const missing = await verify('pr', [], repo.options);
    assert.equal(missing.status, 2, 'incomplete when the database cannot run here');
    assert.equal(missing.proof.result, 'incomplete');
    assert.equal(missing.proof.checks.find((check) => check.name === 'db').result, 'unavailable');

    const evidence = `owner-machine: tanuki pgTAP on ${sha}`;
    const external = await verify('pr', ['--external', `db=${evidence}`], repo.options);
    assert.equal(external.status, 0);
    const db = external.proof.checks.find((check) => check.name === 'db');
    assert.equal(db.result, 'passed');
    assert.equal(db.external, evidence);

    repo.clearRuns();
    const local = await verify('pr', ['--force'], { ...repo.options, env: { ...repo.env, DB_AVAILABLE: '1' } });
    assert.equal(local.status, 0);
    assert.deepEqual(repo.runs(), ['lint', 'test', 'db']);
  });

  test('--plan says what each check would do, with past times, and runs nothing', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    repo.commit('feature', { 'src/b.js': '1\n' });
    assert.equal((await verify('pr', [], repo.options)).status, 0);
    // Outside src/, so lint can be reused; test reads the whole tree.
    repo.commit('notes', { 'notes.txt': '1\n' });
    repo.clearRuns();
    const proofs = path.join(repo.work, '.git', 'verify-proofs');
    const before = readdirSync(proofs).sort();
    repo.lines.length = 0;

    const { status, plan } = await verify('pr', ['--plan'], repo.options);
    assert.equal(status, 0);
    assert.deepEqual(repo.runs(), []);
    assert.deepEqual(readdirSync(proofs).sort(), before, 'no proof, no run log entry');
    assert.equal(repo.git(['worktree', 'list']).split('\n').length, 1, 'no isolated copy');
    assert.deepEqual(plan.checks.map(({ name, action }) => [name, action]), [['lint', 'reused'], ['test', 'run'], ['db', 'skipped'], ['site', 'skipped']]);
    assert.equal(plan.checks[1].pastRuns, 1);
    assert.equal(plan.estimateMs, plan.checks[1].estimateMs);
    assert.match(repo.lines.join('\n'), /test: runs \(about \d+ s, median of 1 run\)/);
    assert.match(repo.lines.join('\n'), /db: out of scope \(no change in its paths since origin\/main\)/);
    assert.match(repo.lines.at(-1), /plan: 1 to run, 1 reused, 2 out of scope; about \d+ s of checks/);

    // A release reuses nothing and runs every check; a probe that fails here shows.
    const release = await verify('release', ['--plan'], repo.options);
    assert.deepEqual(release.plan.checks.map(({ name, action }) => [name, action]), [['lint', 'run'], ['test', 'run'], ['db', 'unavailable'], ['site', 'run'], ['build', 'run']]);
    assert.match(release.plan.checks[2].reason, /start the database/);
    assert.deepEqual(release.plan.untimed, ['site', 'build'], 'never run here: no time to give');

    repo.lines.length = 0;
    const json = await verify('pr', ['--plan', '--json'], repo.options);
    assert.equal(repo.lines.length, 1, 'the plan alone');
    assert.deepEqual(JSON.parse(repo.lines[0]), json.plan);
    await assert.rejects(verify('pr', ['--plan', '--keep'], repo.options), /no isolated copy to keep/);
    assert.deepEqual(repo.runs(), []);
    assert.deepEqual(readdirSync(proofs).sort(), before);
  });

  test('the time of a check is the median of its real passed runs, whatever engine wrote them', () => {
    const commonDir = mkdtempSync(path.join(os.tmpdir(), 'verify-durations-'));
    const proof = (tree, checks) => writeProof(commonDir, { version: 1, engine: 'older', tree, checks });
    proof('a', [{ name: 'x', result: 'passed', durationMs: 3000 }, { name: 'y', result: 'failed', durationMs: 9000 }]);
    proof('b', [{ name: 'x', result: 'passed', durationMs: 1000 }, { name: 'y', result: 'passed', reused: true, durationMs: 9000 }]);
    proof('c', [{ name: 'x', result: 'passed', durationMs: 2000 }, { name: 'y', result: 'passed', external: 'owner-machine: elsewhere' }]);
    writeFileSync(path.join(commonDir, 'verify-proofs', 'torn.json'), '{');
    assert.deepEqual([...pastDurations(commonDir)], [['x', { ms: 2000, runs: 3 }]]);
    rmSync(commonDir, { recursive: true, force: true });
  });

  test('without a known base, a check limited by when runs rather than being skipped', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    repo.commit('feature', { 'src/b.js': '1\n' });
    // No origin/main (a fresh clone of another remote, or a missing fetch):
    // the changed files are unknown, so nothing is out of scope.
    repo.git(['update-ref', '-d', 'refs/remotes/origin/main']);

    const {
  status,
  proof
} = await verify('pr', [], { ...repo.options, env: { ...repo.env, DB_AVAILABLE: '1' } });
    assert.equal(status, 0);
    assert.deepEqual(repo.runs(), ['lint', 'test', 'db', 'site-check']);
    assert.equal(proof.base.sha, null);
    assert.ok(proof.checks.every((check) => check.result !== 'skipped'));
  });

  test('--external is refused for a check whose probe only needs an install on this machine', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    const probe = `requires: { command: 'test -n "$DB_AVAILABLE"'`;
    assert.ok(CONFIG.includes(probe));
    const sha = repo.commit('migration', {
      'db/1.sql': 'select 1;\n',
      'verify-local.config.mjs': CONFIG.replace(probe, `requires: { installHere: true, command: 'test -n "$DB_AVAILABLE"'`),
    });

    await assert.rejects(
      verify('pr', ['--external', `db=owner-machine: tanuki pgTAP on ${sha}`], repo.options),
      /can be installed on this machine, so its result never comes from elsewhere/,
    );
    // Without it the proof is incomplete until the install is done here.
    assert.equal((await verify('pr', [], repo.options)).status, 2);
    assert.equal((await verify('pr', [], { ...repo.options, env: { ...repo.env, DB_AVAILABLE: '1' } })).status, 0);
  });

  test('--external only stands in for a specialised check that cannot run here, with evidence for this head', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    const sha = repo.commit('migration', { 'db/1.sql': 'select 1;\n' });
    const tree = repo.git(['rev-parse', `${sha}^{tree}`]);

    await assert.rejects(verify('pr', ['--external', `lint=https://ci.example/1 on ${sha}`], repo.options), /only a specialised check/);
    await assert.rejects(verify('pr', ['--external', `nope=https://ci.example/1 on ${sha}`], repo.options), /no such pr check/);
    const unknown = spawnSync(process.execPath, [ENGINE, 'pr', '--external', `lint=https://ci.example/1 on ${sha}`], { cwd: repo.work, env: repo.env, encoding: 'utf8' });
    assert.equal(unknown.status, 64);

    // Evidence must give an https location and name the verified head SHA exactly once.
    const other = repo.git(['rev-parse', 'origin/main']);
    for (const [evidence, reason] of [
      [`https://app.circleci.com/pipelines/github/o/r/42 on ${sha}`, /not under an external CI source/],
      ['https://ci.example/run/42', /does not name the verified commit/],
      [`https://ci.example/run/42 on ${sha.slice(0, 12)}`, /does not name the verified commit/],
      [`owner-machine: pc on ${sha.slice(0, 7)}`, /does not name the verified commit/],
      [`owner-machine: pc on ${sha}, log https://paste.example/1`, /not under an external CI source/],
      [`CircleCI pipeline 42 on ${sha}`, /neither starts with "owner-machine:"/],
      [`owner laptop on ${sha}`, /neither starts with "owner-machine:"/],
      [`http://ci.example/run?sha=${sha}`, /http:\/\/ URL/],
      [`https://ci.example/run/1 on ${tree}`, /which is not the verified commit/],
      [`https://ci.example/run/1 on ${other}`, new RegExp(`names ${other}`)],
      [`https://ci.example/run/1 on ${sha}, see ${other.toUpperCase()}`, /which is not the verified commit/],
      [`https://ci.example/run/1 on ${sha} ${sha}`, /2 times/],
    ]) {
      await assert.rejects(verify('pr', ['--force', '--external', `db=${evidence}`], repo.options), reason, evidence);
    }

    // The head SHA counts only in lowercase, as git prints it: an uppercase head alone is refused.
    await assert.rejects(
      verify('pr', ['--force', '--external', `db=https://ci.example/run/2 on ${sha.toUpperCase()}`], repo.options),
      /the verified commit in another case/,
    );
    await assert.rejects(
      verify('pr', ['--force', '--external', `db=owner-machine: tanuki pgTAP on ${sha.toUpperCase()}`], repo.options),
      /the verified commit in another case/,
    );
    // The lowercase head passes; a same-tree squash needs its own evidence.
    const evidence = `https://ci.example/run/2 on ${sha}`;
    assert.equal((await verify('pr', ['--force', '--external', `db=${evidence}`], repo.options)).status, 0);
    const squash = repo.git(['commit-tree', tree, '-p', 'origin/main', '-m', 'squash']);
    await assert.rejects(
      verify('pr', ['--rev', squash, '--force', '--external', `db=${evidence}`], repo.options),
      /which is not the verified commit/,
    );
    assert.equal((await verify('pr', ['--rev', squash, '--force', '--external', `db=https://ci.example/run/3 on ${squash}`], repo.options)).status, 0);

    // When the check can run here, --external is refused: run it.
    await assert.rejects(
      verify('pr', ['--force', '--external', `db=https://ci.example/run/4 on ${sha}`], { ...repo.options, env: { ...repo.env, DB_AVAILABLE: '1' } }),
      /can run it/,
    );
  });

  test('evidence rule: owner-machine or a listed external CI source, and the full head SHA once', () => {
    const sha = '0123456789abcdef0123456789abcdef01234567';
    const other = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    const listed = ['https://github.com/o/r/actions/runs/'];
    // Default config (External CI: none): the owner machine only.
    assert.equal(externalEvidenceIssue(null, `owner-machine: tanuki pgTAP 42 passed on ${sha}`, sha), null);
    // The head counts only in lowercase; an uppercase or mixed-case copy is another SHA.
    const mixed = sha.slice(0, 20) + sha.slice(20).toUpperCase();
    assert.match(externalEvidenceIssue(null, `owner-machine: tanuki pgTAP on ${sha.toUpperCase()}`, sha) ?? '', /the verified commit in another case/);
    assert.match(externalEvidenceIssue(null, `owner-machine: tanuki pgTAP on ${mixed}`, sha) ?? '', /the verified commit in another case/);
    assert.match(externalEvidenceIssue(null, `https://github.com/o/r/actions/runs/7 on ${sha.toUpperCase()}`, sha, null, listed) ?? '', /the verified commit in another case/);
    assert.match(externalEvidenceIssue(null, `owner-machine: tanuki pgTAP ${sha.toUpperCase()} on ${sha}`, sha) ?? '', /the verified commit in another case/);
    // Exactly "owner-machine: <host> <note> on <sha>": a host token, a note, and " on <sha>" at the end.
    for (const evidence of [
      `owner-machine:x ${sha}`,
      `owner-machine: tanuki ${sha}`,
      `owner-machine: tanuki on ${sha}`,
      `owner-machine:  tanuki pgTAP on ${sha}`,
      `owner-machine:tanuki pgTAP on ${sha}`,
      `owner-machine: tanuki pgTAP on ${sha} (passed)`,
      `owner-machine: tanuki pgTAP at ${sha}`,
      `owner-machine: tanuki pgTAP on\t${sha}`,
    ]) {
      assert.match(externalEvidenceIssue(null, evidence, sha) ?? '', /must read exactly "owner-machine: <host> <note> on /, evidence);
    }
    assert.match(externalEvidenceIssue(null, `Owner-Machine: tanuki pgTAP on ${sha}`, sha) ?? '', /neither starts with "owner-machine:"/);
    assert.match(externalEvidenceIssue(null, `owner-machine: tanuki pgTAP on ${sha.slice(0, 39)}`, sha) ?? '', /does not name the verified commit/);
    assert.match(externalEvidenceIssue(null, `https://github.com/o/r/actions/runs/7 on ${sha}`, sha) ?? '', /External CI: none/);
    assert.match(externalEvidenceIssue(null, `owner laptop on ${sha}`, sha) ?? '', /neither starts with "owner-machine:"/);
    assert.match(externalEvidenceIssue(null, `see owner-machine: pc on ${sha}`, sha) ?? '', /neither starts with "owner-machine:"/);
    assert.match(externalEvidenceIssue(null, `owner-machine: pc on ${sha.slice(0, 12)}`, sha) ?? '', /does not name the verified commit/);
    assert.match(externalEvidenceIssue(null, `owner-machine: pc on ${other}`, sha) ?? '', new RegExp(`names ${other}`));
    assert.match(externalEvidenceIssue(null, `owner-machine: pc on ${sha}, mirror http://ci.example/1`, sha) ?? '', /http:\/\/ URL/);
    // A listed source passes; any other https URL, or a lookalike prefix, does not.
    assert.equal(externalEvidenceIssue(null, `https://github.com/o/r/actions/runs/7 on ${sha}`, sha, null, listed), null);
    assert.match(externalEvidenceIssue(null, `https://github.com/o/r-fork/actions/runs/7 on ${sha}`, sha, null, listed) ?? '', /not under an external CI source/);
    assert.match(externalEvidenceIssue(null, `https://ci.example/run/7 on ${sha}`, sha, null, listed) ?? '', /not under an external CI source/);
    assert.match(externalEvidenceIssue(null, `http://github.com/o/r/actions/runs/7 on ${sha}`, sha, null, listed) ?? '', /http:\/\/ URL/);
    assert.match(externalEvidenceIssue(null, 'https://github.com/o/r/actions/runs/7', sha, null, listed) ?? '', /does not name the verified commit/);
    assert.match(externalEvidenceIssue(null, `https://github.com/o/r/actions/runs/7 on ${sha.slice(0, 7)}`, sha, null, listed) ?? '', /does not name the verified commit/);
    assert.match(externalEvidenceIssue(null, `https://github.com/o/r/actions/runs/7 on ${sha}, see ${other.toUpperCase()}`, sha, null, listed) ?? '', /which is not the verified commit/);
    assert.match(externalEvidenceIssue(null, `https://github.com/o/r/actions/runs/7 on ${sha} ${sha}`, sha, null, listed) ?? '', /2 times/);
  });

  test('an https:// URL is under a listed source only after parsing: no dot segment, user info, port, query or fragment', () => {
    const sha = 'c'.repeat(40);
    const listed = ['https://github.com/thannous/shapier/'];
    const issue = (url) => externalEvidenceIssue(null, `${url} on ${sha}`, sha, null, listed);
    assert.equal(issue('https://github.com/thannous/shapier/actions/runs/42'), null, 'a listed URL passes');
    assert.equal(issue('https://GitHub.com/thannous/shapier/actions/runs/42'), null, 'the host compares in any case');
    assert.equal(issue('https://github.com:443/thannous/shapier/actions/runs/42'), null, 'the default port is the same origin');
    const refused = [
      ['https://github.com/thannous/shapier/../other/42', /dot segment/],
      ['https://github.com/thannous/shapier/./42', /dot segment/],
      ['https://github.com/thannous/shapier/%2e%2e/other/42', /percent-encoded dot/],
      ['https://github.com/thannous/shapier/%2E%2E/other/42', /percent-encoded dot/],
      ['https://github.com/thannous/shapier/%2e./other/42', /percent-encoded dot/],
      ['https://github.com/thannous/shapier/x%2Fother', /percent-encoded dot or path separator/],
      ['https://github.com/thannous/shapier\\..\\other/42', /backslash/],
      ['https://user@github.com/thannous/shapier/actions/runs/42', /user info/],
      ['https://github.com@evil.example/thannous/shapier/actions/runs/42', /user info/],
      ['https://github.com:8443/thannous/shapier/actions/runs/42', /non-default port \(8443\)/],
      ['https://github.com/thannous/shapier/actions/runs/42?next=/other', /query or fragment/],
      ['https://github.com/thannous/shapier/actions/runs/42#../../other', /query or fragment/],
      ['https://github.com/thannous/shapier-evil/actions/runs/42', /not under an external CI source/],
      ['https://github.com/thannous/shapier', /not under an external CI source/],
      ['https://github.com.evil.example/thannous/shapier/actions/runs/42', /not under an external CI source/],
      // A URL must cite a run: not the bare source, no empty segment, no encoding.
      ['https://github.com/thannous/shapier/', /cites no run/],
      ['https://github.com/thannous/shapier//', /empty path segment/],
      ['https://github.com/thannous/shapier/actions/runs//', /empty path segment/],
      ['https://github.com/thannous/shapier/actions/runs//evil', /empty path segment/],
      ['https://github.com/thannous/shapier/actions/runs/%20', /percent-encoding/],
      ['https://github.com./thannous/shapier/actions/runs/42', /host ends with a dot/],
    ];
    // Whitespace ends the URL: what is left is the bare source.
    assert.match(issue('https://github.com/thannous/shapier/ actions/runs/42') ?? '', /cites no run/);
    for (const [url, reason] of refused) assert.match(issue(url) ?? '', reason, url);
    // A source in the config must itself be a clean URL.
    const base = { checks: [{ name: 'a', command: 'true' }] };
    for (const bad of ['https://github.com/o/r/../x/', 'https://u@github.com/o/r/', 'https://github.com:8443/o/r/', 'https://github.com/o/r/?x/', 'https://github.com/o/%2e%2e/', 'https://github.com./a/', 'https://github.com/a//b/', 'https://github.com/a%20b/']) {
      assert.throws(() => normaliseConfig({ ...base, externalSources: [bad] }), /externalSources/, bad);
    }
  });

  test('externalSources must be https:// URL prefixes with a path ending in /', () => {
    const base = { checks: [{ name: 'a', command: 'true' }] };
    assert.deepEqual(normaliseConfig(base).externalSources, []);
    assert.deepEqual(normaliseConfig({ ...base, externalSources: ['https://github.com/o/r/actions/runs/'] }).externalSources, ['https://github.com/o/r/actions/runs/']);
    for (const bad of ['http://ci.example/run/', 'https://ci.example', 'https://ci.example/', 'https://ci.example/run', 'ci.example/run/', 42]) {
      assert.throws(() => normaliseConfig({ ...base, externalSources: [bad] }), /externalSources/, String(bad));
    }
    assert.throws(() => normaliseConfig({ ...base, externalSources: 'https://ci.example/run/' }), /externalSources/);
  });

  test('external evidence is never reused by another proof', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    const sha = repo.commit('migration', { 'db/1.sql': 'select 1;\n' });
    assert.equal((await verify('pr', ['--external', `db=https://ci.example/run/1 on ${sha}`], repo.options)).status, 0);
    // A squash has the same tree, so every other check is reused, but not the evidence.
    const tree = repo.git(['rev-parse', `${sha}^{tree}`]);
    const squash = repo.git(['commit-tree', tree, '-p', 'origin/main', '-m', 'squash']);
    const again = await verify('pr', ['--rev', squash], repo.options);
    assert.equal(again.status, 2, 'incomplete: the evidence for the first commit is not carried over');
    // The passed proof of the tree is kept; the incomplete run is recorded beside it.
    const attempt = JSON.parse(readFileSync(path.join(repo.work, '.git', 'verify-proofs', attemptName(tree, 'pr', squash)), 'utf8'));
    assert.equal(attempt.sha, squash);
    assert.equal(attempt.checks.find((check) => check.name === 'db').result, 'unavailable');
  });

  test('a check that picks its work from the base is reused only against a merge base with the same tree', () => {
    const check = { name: 'affected', command: 'x', env: {}, inputs: null, exclude: [], perCommit: false, perBase: true };
    const args = { check, files: [], tree: 't', sha: 's', environment: {} };
    assert.notEqual(checkFingerprint({ ...args, baseTree: 'a' }), checkFingerprint({ ...args, baseTree: 'b' }));
    assert.equal(checkFingerprint({ ...args, baseTree: 'a' }), checkFingerprint({ ...args, sha: 'other commit', baseTree: 'a' }), 'commit ids play no part');
    const plain = { ...check, perBase: false };
    assert.equal(checkFingerprint({ ...args, check: plain, baseTree: 'a' }), checkFingerprint({ ...args, check: plain, baseTree: 'b' }));
    // A result is reused only from a run in the same shell.
    assert.notEqual(checkFingerprint({ ...args, check: plain, environment: { shell: { path: '/bin/sh', sha256: 'a' } } }), checkFingerprint({ ...args, check: plain, environment: { shell: { path: '/bin/sh', sha256: 'b' } } }), 'same path, other bytes');
  });

  test('a check killed by a signal fails and is never passed', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    const config = readFileSync(path.join(repo.work, 'verify-local.config.mjs'), 'utf8');
    repo.commit('killed', { 'verify-local.config.mjs': config.replace(`command: 'echo lint >> "$RUN_LOG"'`, () => `command: 'kill -KILL $$'`) });
    const {
  status,
  proof
} = await verify('pr', [], repo.options);
    assert.equal(status, 1);
    assert.equal(proof.result, 'failed');
    const lint = proof.checks.find((check) => check.name === 'lint');
    assert.equal(lint.result, 'failed');
    assert.match(lint.reason ?? '', /killed/);
    assert.ok(repo.lines.some((line) => line.includes('counts as failed')), repo.lines.join('\n'));
  });

  test('a failed check fails the run, stops it, and is never reused', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    repo.commit('break', { 'src/a.js': 'nope\n' });
    const first = await verify('pr', [], repo.options);
    assert.equal(first.status, 1);
    assert.equal(first.proof.result, 'failed');
    repo.clearRuns();
    const second = await verify('pr', [], repo.options);
    assert.equal(second.status, 1);
    assert.deepEqual(repo.runs(), ['test'], 'lint is reused, the failed test runs again');
  });

  test('checks run without the GIT_* variables of a hook', () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    repo.commit('feature', { 'src/b.js': '1\n' });
    const result = spawnSync(process.execPath, [ENGINE, 'pr'], {
      cwd: repo.work,
      env: { ...repo.env, GIT_DIR: path.join(repo.work, '.git'), GIT_INDEX_FILE: path.join(repo.work, '.git', 'index') },
      encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stdout + result.stderr);
  });

  test('variables that narrow what a check runs are stripped from the environment', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    const config = readFileSync(path.join(repo.work, 'verify-local.config.mjs'), 'utf8')
      .replace("mainBranch: 'main',", "mainBranch: 'main',\n  stripEnv: ['MY_SCOPE'],")
      .replace(
        "command: 'echo lint >> \"$RUN_LOG\"'",
        "command: 'echo \"lint:${JEST_CHANGED_SINCE-unset}:${TURBO_SCM_HEAD-unset}:${MY_SCOPE-unset}:${TURBO_SCM_BASE-unset}\" >> \"$RUN_LOG\"', env: { TURBO_SCM_BASE: 'origin/main' }",
      );
    repo.commit('scope', { 'verify-local.config.mjs': config });
    const narrowed = { JEST_CHANGED_SINCE: 'HEAD', TURBO_SCM_HEAD: 'HEAD', TURBO_SCM_BASE: 'HEAD', MY_SCOPE: 'x' };
    const { status } = await verify('pr', [], { ...repo.options, env: { ...repo.env, ...narrowed } });
    assert.equal(status, 0);
    // A check's own env still applies: here it sets TURBO_SCM_BASE itself.
    assert.ok(repo.runs().includes('lint:unset:unset:unset:origin/main'), repo.runs().join('\n'));
    assert.ok(repo.lines.some((line) => line.includes('ignored JEST_CHANGED_SINCE, TURBO_SCM_BASE, TURBO_SCM_HEAD, MY_SCOPE from the environment')));
  });
});
