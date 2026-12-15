import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { assertSitePublishProof } from './check-site-publish-proof.mjs';
import { PROOF_FORMAT_VERSION } from './verify-local.mjs';
import { SITE, failedChecks, withRepository } from './test-support/site-publish-fixture.mjs';

test('a release proof of HEAD = origin/master on a clean checkout passes', async () => {
  await withRepository(async ({ check, engine, env, git, runs, work }) => {
    assert.equal((await engine('release', SITE)).status, 0);
    assert.deepEqual(runs(), ['suite', 'site-e2e']);
    const tree = git(['rev-parse', 'HEAD^{tree}']);
    const proof = JSON.parse(readFileSync(path.join(work, '.git', 'verify-proofs', `${tree}.json`), 'utf8'));
    assert.equal(proof.version, PROOF_FORMAT_VERSION);
    assert.equal(proof.kind, 'release');
    assert.equal(proof.sha, git(['rev-parse', 'HEAD']));

    const result = await check();
    assert.deepEqual(result.failures, []);
    assert.equal(result.ok, true);
    const accepted = await assertSitePublishProof({ root: work, gitEnv: env });
    assert.equal(accepted.head, git(['rev-parse', 'HEAD']));
    assert.equal(accepted.tree, tree);
    assert.match(accepted.message, /OK: HEAD [0-9a-f]{40} is origin\/master/);
  });
});

test('HEAD ahead of origin/master is refused, even with a release proof for it', async () => {
  await withRepository(async ({ check, engine, git, work }) => {
    writeFileSync(path.join(work, 'tracked.txt'), 'local\n');
    git(['commit', '-q', '-am', 'local only']);
    assert.equal((await engine('release', SITE)).status, 0);
    const result = await check();
    assert.deepEqual(failedChecks(result), ['head-is-origin-main']);
    assert.match(result.failures[0].message, /is not origin\/master/);
  });
});

test('the guard fetches master, so a stale origin/master does not hide a newer master', async () => {
  await withRepository(async ({ check, engine, env, git, remote, root }) => {
    assert.equal((await engine('release', SITE)).status, 0);
    const other = path.join(root, 'other');
    execFileSync('git', ['clone', '-q', remote, other], { env });
    writeFileSync(path.join(other, 'tracked.txt'), 'pushed elsewhere\n');
    git(['commit', '-q', '-am', 'newer master'], other);
    git(['push', '-q', 'origin', 'master'], other);
    assert.deepEqual(failedChecks(await check()), ['head-is-origin-main']);
  });
});

test('modified or untracked files are refused, ignored build output is not', async () => {
  await withRepository(async ({ check, engine, work }) => {
    assert.equal((await engine('release', SITE)).status, 0);
    execFileSync('mkdir', ['-p', path.join(work, 'docs')]);
    writeFileSync(path.join(work, 'docs', 'index.html'), '<html></html>\n');
    assert.equal((await check()).ok, true);

    writeFileSync(path.join(work, 'stray.txt'), 'new\n');
    assert.deepEqual(failedChecks(await check()), ['clean-tree']);
    rmSync(path.join(work, 'stray.txt'));

    writeFileSync(path.join(work, 'tracked.txt'), 'two\n');
    assert.deepEqual(failedChecks(await check()), ['clean-tree']);
  });
});

test('a missing proof is refused', async () => {
  await withRepository(async ({ check }) => {
    const result = await check();
    assert.deepEqual(failedChecks(result), ['proof-present']);
    assert.match(result.failures[0].message, /no proof for tree [0-9a-f]{40}/);
  });
});

test('a stale proof (written for another commit of the same tree) is refused', async () => {
  await withRepository(async ({ check, engine, git, work }) => {
    git(['switch', '-q', '-c', 'feature']);
    writeFileSync(path.join(work, 'tracked.txt'), 'feature\n');
    git(['commit', '-q', '-am', 'feature change']);
    assert.equal((await engine('release', SITE)).status, 0);

    const squash = git(['commit-tree', 'HEAD^{tree}', '-p', 'master', '-m', 'squash']);
    git(['switch', '-q', 'master']);
    git(['reset', '-q', '--hard', squash]);
    git(['push', '-q', 'origin', 'master']);
    // The release run was logged for the feature commit, not for the squash.
    assert.deepEqual(failedChecks(await check()), ['proof-matches-head', 'proof-latest-release']);

    assert.equal((await engine('release', SITE)).status, 0);
    assert.deepEqual((await check()).failures, []);
  });
});

test('a proof left from the previous master commit is refused after master moves', async () => {
  await withRepository(async ({ check, engine, git, work }) => {
    assert.equal((await engine('release', SITE)).status, 0);
    writeFileSync(path.join(work, 'tracked.txt'), 'next\n');
    git(['commit', '-q', '-am', 'next master']);
    git(['push', '-q', 'origin', 'master']);
    assert.deepEqual(failedChecks(await check()), ['proof-present']);
  });
});
