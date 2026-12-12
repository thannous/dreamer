// Tests of scripts/verify-local.mjs, the engine of the common delivery rule:
// The pre-push hook. The post-status cases run alongside the scheduling tests.
// Each repository keeps and pins its own copy. The engine tests are split by theme
// into scripts/test-verify-local-*.mjs so that `node --test` runs them side by side;
// each test builds its own scratch repository. Run: npm run test:verify-local

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';

import { cleanGitEnv, prePush, readBlobs, readBlobSizes, runLogName, verify } from './verify-local.mjs';

import { ENGINE, scratch, makeRepository } from './test-support/verify-fixture.mjs';

describe('pre-push hook', () => {
  const ZERO = '0'.repeat(40);

  function hookRun(repo, stdin) {
    const output = [];
    return prePush('origin', stdin, { cwd: repo.work, env: repo.env, log: (line) => output.push(line), error: (line) => output.push(line) })
      .then((result) => ({ ...result, output: output.join('\n') }));
  }

  test('a branch deletion or commits the remote already has run nothing', async () => {
    const repo = makeRepository();
    const head = repo.git(['rev-parse', 'HEAD']);
    const deletion = await hookRun(repo, `(delete) ${ZERO} refs/heads/old ${head}\n`);
    assert.equal(deletion.status, 0);
    assert.match(deletion.output, /nothing new/);
    const known = await hookRun(repo, `refs/heads/copy ${head} refs/heads/copy ${ZERO}\n`);
    assert.equal(known.status, 0);
    assert.match(known.output, /nothing new/);
    const same = await hookRun(repo, `refs/heads/main ${head} refs/heads/main ${head}\n`);
    assert.equal(same.status, 0);
    assert.match(same.output, /nothing new/);
  });

  test('blocks forbidden files, secrets and oversized files, allows examples', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    const fake = ['AKIA', 'ABCDEFGHIJKLMNOP'].join('');
    const sha = repo.commit('bad', {
      'apps/web/.env': 'TOKEN=1\n',
      'apps/web/.env.example': 'TOKEN=\n',
      'CLAUDE.local.md': 'local instructions\n',
      'apps/web/.claude/settings.local.json': '{}\n',
      'public/cert.pem': 'public certificate\n',
      'src/config.js': `const key = "${fake}";\n`,
      'assets/big.bin': Buffer.alloc(2 * 1024 * 1024, 1),
    });
    const result = await hookRun(repo, `refs/heads/feature ${sha} refs/heads/feature ${ZERO}\n`);
    assert.equal(result.status, 1);
    assert.match(result.output, /apps\/web\/\.env: forbidden/);
    assert.match(result.output, /CLAUDE\.local\.md: forbidden/);
    assert.match(result.output, /apps\/web\/\.claude\/settings\.local\.json: forbidden/);
    assert.doesNotMatch(result.output, /\.env\.example/);
    assert.doesNotMatch(result.output, /cert\.pem/);
    assert.match(result.output, /src\/config\.js: looks like a AWS access key/);
    assert.match(result.output, /assets\/big\.bin: 2\.0 MB/);
  });

  test('blocks a secret, a forbidden file or an oversized file that a later pushed commit removes again', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    const fake = ['AKIA', 'ABCDEFGHIJKLMNOP'].join('');
    repo.commit('leak', {
      'apps/web/.env': 'TOKEN=1\n',
      'src/config.js': `const key = "${fake}";\n`,
      'assets/big.bin': Buffer.alloc(2 * 1024 * 1024, 1),
    });
    repo.git(['rm', '--quiet', 'apps/web/.env', 'assets/big.bin']);
    const sha = repo.commit('clean up', { 'src/config.js': 'const key = process.env.KEY;\n' });
    // The pushed tip is clean, but the first commit travels with it.
    const result = await hookRun(repo, `refs/heads/feature ${sha} refs/heads/feature ${ZERO}\n`);
    assert.equal(result.status, 1, result.output);
    assert.match(result.output, /apps\/web\/\.env: forbidden file .*\(in an earlier pushed commit/);
    assert.match(result.output, /src\/config\.js: looks like a AWS access key \(in an earlier pushed commit/);
    assert.match(result.output, /assets\/big\.bin: 2\.0 MB.*\(in an earlier pushed commit/);
  });

  test('the file checks fail closed when git cannot size the pushed versions', () => {
    assert.equal(readBlobSizes(path.join(scratch, 'no-such-repository'), cleanGitEnv(), ['b'.repeat(40)]), null);
    assert.equal(readBlobSizes('.', cleanGitEnv(), ['b'.repeat(40)], () => ({ status: 0, stdout: `${'b'.repeat(40)} missing\n` })), null);
  });

  test('a feature push requires a passed proof and no open check', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    const sha = repo.commit('feature', { 'src/b.js': '1\n' });
    const line = `refs/heads/feature ${sha} refs/heads/feature ${ZERO}\n`;
    const before = await hookRun(repo, line);
    assert.equal(before.status, 1, before.output);
    assert.match(before.output, /no proof yet; run npm run verify:pr before pushing\./);
    await verify('pr', [], repo.options);
    const afterProof = await hookRun(repo, line);
    assert.equal(afterProof.status, 0, afterProof.output);
    assert.match(afterProof.output, /pr proof passed/);
    assert.doesNotMatch(afterProof.output, /open/);
    // A check of the same commit that is open shows on the hook line.
    assert.equal((await verify('release', [], { ...repo.options, env: { ...repo.env, DB_AVAILABLE: '1', FAIL_BUILD: '1' } })).status, 1);
    const afterFailure = await hookRun(repo, line);
    assert.equal(afterFailure.status, 1, afterFailure.output);
    assert.match(afterFailure.output, /pr proof passed .*; open on this commit: build \(release failed at /);
  });

  test('a multi-ref push checks each new tip even when another ref passed', async () => {
    const repo = makeRepository();
    const first = repo.commit('first', { 'src/b.js': '1\n' });
    const second = repo.commit('second', { 'src/c.js': '1\n' });
    const refs = `HEAD ${second} refs/heads/feature ${ZERO}\nHEAD~ ${first} refs/heads/draft ${ZERO}\n`;
    assert.equal((await verify('pr', [], repo.options)).status, 0);
    const blocked = await hookRun(repo, refs);
    assert.equal(blocked.status, 1, blocked.output);
    assert.match(blocked.output, /goes to draft without a proof/);
    assert.equal((await verify('pr', ['--rev', first], repo.options)).status, 0);
    const passed = await hookRun(repo, refs);
    assert.equal(passed.status, 0, passed.output);
  });

  test('an incomplete proof blocks a draft until a full check passes', async () => {
    const repo = makeRepository();
    const sha = repo.commit('database', { 'db/change.sql': 'select 1;\n' });
    const refs = `HEAD ${sha} refs/heads/draft ${ZERO}\n`;
    assert.equal((await verify('pr', [], { ...repo.options, env: { ...repo.env, DB_AVAILABLE: '' } })).status, 2);
    const blocked = await hookRun(repo, refs);
    assert.equal(blocked.status, 1, blocked.output);
    assert.match(blocked.output, /proof that is incomplete/);
    assert.equal((await verify('pr', [], { ...repo.options, env: { ...repo.env, DB_AVAILABLE: '1' } })).status, 0);
    assert.equal((await hookRun(repo, refs)).status, 0);
  });

  test('an amended commit with the same tree needs its own run and intact evidence', async () => {
    const repo = makeRepository();
    const first = repo.commit('first', { 'src/b.js': '1\n' });
    assert.equal((await verify('pr', [], repo.options)).status, 0);
    repo.git(['commit', '--amend', '--quiet', '-m', 'amended']);
    const sha = repo.git(['rev-parse', 'HEAD']);
    const refs = `HEAD ${sha} refs/heads/feature ${ZERO}\n`;
    const blocked = await hookRun(repo, refs);
    assert.equal(blocked.status, 1, blocked.output);
    assert.equal((await verify('pr', [], repo.options)).status, 0);
    assert.equal((await hookRun(repo, refs)).status, 0);
    // Both tips were verified. The second verification must not evict the first.
    const both = await hookRun(repo, refs + `other ${first} refs/heads/other ${ZERO}\n`);
    assert.equal(both.status, 0, both.output);
    rmSync(path.join(repo.work, '.git', 'verify-proofs', runLogName(sha)));
    assert.equal((await hookRun(repo, refs)).status, 1);
  });

  test('a push to the main branch needs a passed proof and no open check', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    const sha = repo.commit('feature', { 'src/b.js': '1\n' });
    const toMain = `refs/heads/feature ${sha} refs/heads/main ${ZERO}\n`;

    const unproven = await hookRun(repo, toMain);
    assert.equal(unproven.status, 1, unproven.output);
    assert.match(unproven.output, /goes to main without a proof; run npm run verify:pr on it first/);

    assert.equal((await verify('pr', [], { ...repo.options, env: { ...repo.env, FAIL_TEST: '1' } })).status, 1);
    const failed = await hookRun(repo, toMain);
    assert.equal(failed.status, 1, failed.output);
    assert.match(failed.output, /goes to main with(out a proof| a proof that is failed| a check still open)/);

    assert.equal((await verify('pr', [], repo.options)).status, 0);
    const proven = await hookRun(repo, toMain);
    assert.equal(proven.status, 0, proven.output);

    // A later run that fails on this commit reopens it.
    assert.equal((await verify('release', [], { ...repo.options, env: { ...repo.env, DB_AVAILABLE: '1', FAIL_BUILD: '1' } })).status, 1);
    const reopened = await hookRun(repo, toMain);
    assert.equal(reopened.status, 1, reopened.output);
    assert.match(reopened.output, /goes to main with/);
  });

  test('the secret scan fails closed when git cannot read the blobs', () => {
    assert.equal(readBlobs(path.join(scratch, 'no-such-repository'), cleanGitEnv(), [{ file: 'a', object: 'b'.repeat(40) }]), null);
  });

  for (const mode of ['fail', 'short']) {
    test(`the hook blocks a push when cat-file ${mode === 'fail' ? 'fails' : 'answers short'}`, async () => {
      const repo = makeRepository();
      repo.git(['checkout', '--quiet', '-b', 'feature']);
      const fake = ['AKIA', 'ABCDEFGHIJKLMNOP'].join('');
      const sha = repo.commit('key', { 'src/config.js': `${'// padding\n'.repeat(20)}const key = "${fake}";\n` });
      const output = [];
      const result = await prePush('origin', `refs/heads/feature ${sha} refs/heads/feature ${ZERO}\n`, {
        cwd: repo.work, env: repo.env,
        readObjects: (root, env, entries) => readBlobs(root, env, entries, () => ({
          status: mode === 'fail' ? 1 : 0,
          stdout: Buffer.from(entries[0].object + ' blob 900\nshort'),
        })), log: (line) => output.push(line), error: (line) => output.push(line),
      });
      assert.equal(result.status, 1, output.join('\n'));
      assert.match(output.join('\n'), /secret scan did not run/);
    });
  }

  test('a real git push runs the hook in under 10 seconds, or ten no-op hook pushes on a loaded machine', async () => {
    const repo = makeRepository();
    // Outside the work tree, so switching branches never touches the hook being swapped.
    const hooks = path.join(path.dirname(repo.work), 'hooks');
    mkdirSync(hooks, { recursive: true });
    const hook = path.join(hooks, 'pre-push');
    repo.git(['config', 'core.hooksPath', hooks]);
    // The same push with a hook that only starts Node measures what this machine needs right
    // now for a push and one Node process, so a loaded machine stretches the budget instead
    // of failing the test.
    const timedPush = async (branch) => {
      repo.git(['checkout', '--quiet', '-b', branch, 'main']);
      repo.commit(branch, { [`src/${branch}.js`]: '1\n' });
      assert.equal((await verify('pr', [], repo.options)).status, 0);
      const started = Date.now();
      const result = spawnSync('git', ['push', '--quiet', 'origin', branch], { cwd: repo.work, env: repo.env, encoding: 'utf8' });
      return { result, elapsed: Date.now() - started };
    };
    writeFileSync(hook, `#!/bin/sh\nexec "${process.execPath}" -e ""\n`, { mode: 0o755 });
    const baseline = await timedPush('baseline');
    assert.equal(baseline.result.status, 0, baseline.result.stderr);

    writeFileSync(hook, `#!/bin/sh\nexec "${process.execPath}" "${ENGINE}" hook "$@"\n`, { mode: 0o755 });
    const { result, elapsed } = await timedPush('feature');
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout + result.stderr, /fast checks passed/);
    // 10 s on an idle machine; on a loaded one, ten times what the no-op hook push took.
    const budget = Math.max(10_000, 10 * baseline.elapsed);
    assert.ok(elapsed < budget, `hook push took ${elapsed} ms (budget ${budget} ms; no-op hook push ${baseline.elapsed} ms)`);
  });
});
