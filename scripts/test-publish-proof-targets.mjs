import assert from 'node:assert/strict';
import test from 'node:test';

import { assertSitePublishProof } from './check-site-publish-proof.mjs';
import { SITE, failedChecks, withRepository } from './test-support/site-publish-fixture.mjs';

test('the site publish needs the site target and no app check; a publish that asks for the app target does', async () => {
  await withRepository(async ({ check, engine, env, git, runs, work }) => {
    // The machine cannot run the app check, and a site release never asks for it.
    assert.equal((await engine('release', SITE)).status, 0);
    assert.deepEqual(runs(), ['suite', 'site-e2e']);
    assert.deepEqual((await check()).failures, []);

    assert.deepEqual(failedChecks(await check({ targets: ['app'] })), ['proof-target']);
    await assert.rejects(
      assertSitePublishProof({ root: work, gitEnv: env, label: 'the Vercel web app (dream.noctalia.app)', targets: ['app'] }),
      /refused: the proof does not cover target app\. .*run `npm run verify:release` \(/,
    );
    assert.match((await assertSitePublishProof({ root: work, gitEnv: env })).message, /npm run verify:release:site passed on it/);

    // npm run verify:release is `release --target app`: the same commit's proof then covers both.
    const head = git(['rev-parse', 'HEAD']);
    assert.equal((await engine('release', ['--target', 'app', '--external', `app-e2e=owner-machine: tanuki app-e2e on ${head}`])).status, 0);
    assert.deepEqual(runs(), ['suite', 'site-e2e', 'suite'], 'an app release does not run the site campaign');
    assert.deepEqual((await check({ targets: ['app'] })).failures, []);
    assert.deepEqual((await check()).failures, [], 'the site target stays covered');
    const accepted = await assertSitePublishProof({ root: work, gitEnv: env, targets: ['app'] });
    assert.match(accepted.message, /npm run verify:release passed on it/);
  });
});

test('an app release alone does not unlock the site, and a failed site campaign does not hold back the app', async () => {
  await withRepository(async ({ check, engine, env, git, runs, work }) => {
    const head = git(['rev-parse', 'HEAD']);
    assert.equal((await engine('release', ['--target', 'app', '--external', `app-e2e=owner-machine: tanuki app-e2e on ${head}`])).status, 0);
    assert.deepEqual(runs(), ['suite']);
    assert.deepEqual((await check({ targets: ['app'] })).failures, []);
    assert.deepEqual(failedChecks(await check()), ['proof-target']);
    await assert.rejects(
      assertSitePublishProof({ root: work, gitEnv: env }),
      /refused: the proof does not cover target site\. .*run `npm run verify:release:site` \(/,
    );

    // npm run verify:release:site where the site campaign cannot run: the app proof is kept.
    assert.equal((await engine('release', SITE, { extraEnv: { SITE_E2E_UNAVAILABLE: '1' } })).status, 2);
    assert.deepEqual((await check({ targets: ['app'] })).failures, []);
    assert.deepEqual(failedChecks(await check()), ['proof-latest-release', 'proof-open-check', 'proof-target']);
  });
});

test('an app check left open by an app release does not block the site release that follows it', async () => {
  await withRepository(async ({ check, engine }) => {
    // npm run verify:release where the native Supabase runtime is missing: app-e2e is unavailable.
    assert.equal((await engine('release', ['--target', 'app'])).status, 2);
    assert.deepEqual(failedChecks(await check()), ['proof-passed', 'proof-target'], 'no site release has run yet');
    assert.deepEqual(failedChecks(await check({ targets: ['app'] })), ['proof-passed', 'proof-latest-release', 'proof-open-check']);

    // npm run verify:release:site then passes: the site may publish, the app may not.
    assert.equal((await engine('release', SITE)).status, 0);
    assert.deepEqual((await check()).failures, []);
    assert.deepEqual(failedChecks(await check({ targets: ['app'] })), ['proof-open-check', 'proof-target']);
  });
});

test('an app release left incomplete after a passed site release does not block the site', async () => {
  await withRepository(async ({ check, engine }) => {
    assert.equal((await engine('release', SITE)).status, 0);
    // npm run verify:release where the native Supabase runtime is missing: the passed site proof is
    // kept, and the incomplete app run is now the latest release run.
    assert.equal((await engine('release', ['--target', 'app'])).status, 2);
    assert.deepEqual((await check()).failures, []);
    assert.deepEqual(failedChecks(await check({ targets: ['app'] })), ['proof-latest-release', 'proof-open-check', 'proof-target']);

    // A shared check failed by a later app run still refuses the site.
    assert.equal((await engine('release', ['--target', 'app'], { extraEnv: { SUITE_FAILS: '1' } })).status, 1);
    assert.deepEqual(failedChecks(await check()), ['proof-latest-release', 'proof-open-check']);
  });
});
