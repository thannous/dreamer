import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { assertReleaseBuildProof, assertSitePublishProof, assertUpdatePublishProof, formatRefusal } from './check-site-publish-proof.mjs';
import { SITE, failedChecks, guardScript, withRepository, withoutGitVariables } from './test-support/site-publish-fixture.mjs';

test('a store build needs the app release proof of the commit that is checked out, on any branch', async () => {
  await withRepository(async ({ engine, env, git, work }) => {
    // The prepared release commit is still on its release branch.
    git(['checkout', '--quiet', '-b', 'release/3.9.0']);
    writeFileSync(path.join(work, 'tracked.txt'), 'release\n');
    git(['commit', '--quiet', '-am', 'prepare 3.9.0']);
    const head = git(['rev-parse', 'HEAD']);

    await assert.rejects(assertReleaseBuildProof({ root: work, gitEnv: env }), /store build refused: no proof for tree [0-9a-f]{40}.*Run `npm run verify:release` on HEAD/);
    // The site proof and a pr proof are not the app release proof.
    assert.equal((await engine('pr')).status, 0);
    await assert.rejects(assertReleaseBuildProof({ root: work, gitEnv: env }), /store build refused/);
    assert.equal((await engine('release', SITE)).status, 0);
    await assert.rejects(assertReleaseBuildProof({ root: work, gitEnv: env }), /does not cover target app/);

    assert.equal((await engine('release', ['--target', 'app'], { extraEnv: { APP_E2E_AVAILABLE: '1' } })).status, 0);
    const accepted = await assertReleaseBuildProof({ root: work, gitEnv: env });
    assert.equal(accepted.head, head);
    assert.match(accepted.message, /npm run verify:release passed on HEAD/);

    // The command line used by scripts/mobile-release.js.
    const cli = spawnSync(process.execPath, [guardScript, '--build', '--root', work], { env, encoding: 'utf8' });
    assert.equal(cli.status, 0, cli.stderr);

    // The next commit has no proof of its own.
    writeFileSync(path.join(work, 'tracked.txt'), 'later\n');
    git(['commit', '--quiet', '-am', 'later']);
    await assert.rejects(assertReleaseBuildProof({ root: work, gitEnv: env }), /store build refused/);
    assert.equal(spawnSync(process.execPath, [guardScript, '--build', '--root', work], { env, encoding: 'utf8' }).status, 1);
  });
});

test('an over-the-air update publishes only origin/master with the app release proof, never a release branch', async () => {
  await withRepository(async ({ engine, env, git, work }) => {
    const appRelease = () => engine('release', ['--target', 'app'], { extraEnv: { APP_E2E_AVAILABLE: '1' } });
    // A release-proven branch is enough for a store build, not for an update of installed apps.
    git(['checkout', '--quiet', '-b', 'feature/screen']);
    writeFileSync(path.join(work, 'tracked.txt'), 'unmerged screen\n');
    git(['commit', '--quiet', '-am', 'unmerged screen']);
    assert.equal((await appRelease()).status, 0);
    await assertReleaseBuildProof({ root: work, gitEnv: env });
    await assert.rejects(assertUpdatePublishProof({ root: work, gitEnv: env }), /over-the-air update of the Noctalia store builds refused.*is not origin\/master/s);
    assert.equal(spawnSync(process.execPath, [guardScript, '--update', '--root', work], { env, encoding: 'utf8' }).status, 1);

    git(['checkout', '--quiet', 'master']);
    await assert.rejects(assertUpdatePublishProof({ root: work, gitEnv: env }), /refused/);
    assert.equal((await engine('release', SITE)).status, 0);
    await assert.rejects(assertUpdatePublishProof({ root: work, gitEnv: env }), /does not cover target app/);
    assert.equal((await appRelease()).status, 0);
    const accepted = await assertUpdatePublishProof({ root: work, gitEnv: env });
    assert.equal(accepted.head, git(['rev-parse', 'HEAD']));
    const cli = spawnSync(process.execPath, [guardScript, '--update', '--root', work], { env, encoding: 'utf8' });
    assert.equal(cli.status, 0, cli.stderr);
  });
});

test('a pr proof never unlocks a production publish', async () => {
  await withRepository(async ({ check, engine }) => {
    assert.equal((await engine('pr')).status, 0);
    // A pr run is not a release run, so the run log has no release run either.
    assert.deepEqual(failedChecks(await check()), ['proof-kind', 'proof-latest-release', 'proof-target']);
  });
});

test('an incomplete release is refused until the missing check has owner-machine evidence', async () => {
  await withRepository(async ({ check, engine, git }) => {
    const unavailable = { extraEnv: { SITE_E2E_UNAVAILABLE: '1' } };
    assert.equal((await engine('release', SITE, unavailable)).status, 2);
    // The incomplete release run is the latest one, and its missing check stays open.
    assert.deepEqual(failedChecks(await check()), ['proof-passed', 'proof-latest-release', 'proof-open-check']);

    const head = git(['rev-parse', 'HEAD']);
    assert.equal((await engine('release', [...SITE, '--external', `site-e2e=owner-machine: tanuki site-e2e on ${head}`], unavailable)).status, 0);
    assert.deepEqual((await check()).failures, []);
  });
});

test('there is no override: no environment variable lets a refused publish through', async () => {
  await withRepository(async ({ env, work }) => {
    const extra = {
      SITE_PUBLISH_PROOF_OVERRIDE: 'rollback',
      SHAPIER_DEPLOY_PROOF_OVERRIDE: 'rollback',
      DEPLOY_PROOF_OVERRIDE: 'rollback',
      FORCE: '1',
    };
    const refused = spawnSync(process.execPath, [guardScript, '--root', work], { encoding: 'utf8', env: { ...env, ...extra } });
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /production publish of noctalia\.app refused: no proof for tree [0-9a-f]{40}/);
    assert.match(refused.stderr, /npm run verify:release/);
    assert.match(refused.stderr, /There is no override\./);
    assert.equal(refused.stderr.trim().split('\n').length, 1, 'the refusal is one paragraph');
    await assert.rejects(assertSitePublishProof({ root: work, gitEnv: { ...env, ...extra } }), /refused: no proof/);
    assert.doesNotMatch(readFileSync(guardScript, 'utf8'), /process\.env\.[A-Z_]*OVERRIDE|--force|--override/);
  });
});

test('the refusal names the publish target it guards', async () => {
  await withRepository(async ({ env, work }) => {
    await assert.rejects(
      assertSitePublishProof({ root: work, gitEnv: env, label: 'the Vercel web app (dream.noctalia.app)' }),
      /production publish of the Vercel web app \(dream\.noctalia\.app\) refused: no proof/,
    );
  });
});

test('the refusal message names every failure', () => {
  const message = formatRefusal({ failures: [{ check: 'clean-tree', message: 'the checkout has changes (2 paths)' }, { check: 'proof-present', message: 'no proof for tree abc' }] });
  assert.match(message, /the checkout has changes \(2 paths\); no proof for tree abc/);
});

test('outside a git checkout the guard refuses', async () => {
  const plain = mkdtempSync(path.join(tmpdir(), 'dreamer-site-publish-no-git-'));
  try {
    const result = spawnSync(process.execPath, [guardScript, '--root', plain], {
      encoding: 'utf8',
      env: { ...withoutGitVariables(), GIT_CEILING_DIRECTORIES: path.dirname(plain) },
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /refused: the guard could not run/);
  } finally {
    rmSync(plain, { recursive: true, force: true });
  }
});
