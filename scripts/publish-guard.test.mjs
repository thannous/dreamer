// The guard of every production publish (scripts/publish-guard.mjs), on scratch
// repositories and a fake GitHub. Run by the publish-guard check.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { cleanGitEnv, createGit } from './lib/checks.mjs';
import { assertPublishable } from './publish-guard.mjs';

const scratch = mkdtempSync(path.join(os.tmpdir(), 'publish-guard-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

/** A clone whose master is pushed, and a GitHub that knows the runs it is given. */
function checkout() {
  const base = mkdtempSync(path.join(scratch, 'case-'));
  const root = path.join(base, 'work');
  mkdirSync(root);
  const env = {
    ...cleanGitEnv(), GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(base, 'none'),
    GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@noctalia.invalid', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@noctalia.invalid',
  };
  const git = createGit(root, env);
  const commit = (file) => {
    writeFileSync(path.join(root, file), `${file}\n`);
    git(['add', '-A']);
    git(['commit', '--quiet', '-m', file]);
    return git(['rev-parse', 'HEAD']);
  };
  createGit(base, env)(['init', '--quiet', '--bare', '--initial-branch=master', 'origin.git']);
  git(['init', '--quiet', '--initial-branch=master']);
  git(['remote', 'add', 'origin', path.join(base, 'origin.git')]);
  const head = commit('a');
  git(['push', '--quiet', 'origin', 'master']);
  const asked = [];
  const run = (more = {}) => ({ head_sha: head, event: 'push', status: 'completed', conclusion: 'success', created_at: '2026-12-25T10:00:00Z', html_url: 'https://github.test/run', ...more });
  const guard = (runs = [run()], more = {}) => assertPublishable({
    root, git, request: async (url) => { asked.push(url); return { ok: true, json: async () => ({ workflow_runs: runs }) }; }, ...more,
  });
  return { root, git, commit, head, run, guard, asked };
}

test('master, clean, with CI passed on exactly that commit, is accepted', async () => {
  const { git, guard, head, asked } = checkout();
  const accepted = await guard();
  assert.deepEqual([accepted.head, accepted.tree], [head, git(['rev-parse', 'HEAD^{tree}'])]);
  assert.match(accepted.message, new RegExp(`CI passed on ${head}`));
  assert.match(asked[0], new RegExp(`/repos/thannous/dreamer/actions/workflows/ci\\.yml/runs\\?head_sha=${head}&`));
});

test('CI must have passed, in full, in its latest run of that commit', async () => {
  const { guard, run } = checkout();
  const older = run({ created_at: '2026-12-24T10:00:00Z' });
  for (const [runs, reason] of [
    [[], /has not run in full/],
    [[run({ event: 'pull_request' })], /has not run in full/],
    [[run({ head_sha: 'f'.repeat(40) })], /has not run in full/],
    [[run({ status: 'in_progress', conclusion: null })], /still running: https:\/\/github\.test\/run/],
    [[older, run({ conclusion: 'failure' })], /ended with failure/],
    [[older, run({ conclusion: 'cancelled' })], /ended with cancelled/],
  ]) await assert.rejects(guard(runs), reason);
  await guard([run({ event: 'workflow_dispatch' }), run({ created_at: '2026-12-24T10:00:00Z', conclusion: 'failure' })]);
});

test('no answer from GitHub is a refusal', async () => {
  const { guard } = checkout();
  await assert.rejects(guard([], { request: async () => ({ ok: false, status: 403 }) }), /did not say whether CI passed \(HTTP 403\)/);
  await assert.rejects(guard([], { request: async () => { throw new Error('offline'); } }), /did not say whether CI passed \(offline\)/);
  await assert.rejects(guard([], { request: async () => ({ ok: true, json: async () => ({}) }) }), /could not run/);
});

test('a commit that is not origin/master, or a checkout with changes, is refused with every reason', async () => {
  const { root, git, commit, guard, asked } = checkout();
  writeFileSync(path.join(root, 'untracked'), '');
  await assert.rejects(guard(), /noctalia\.app refused: the checkout has uncommitted or untracked files\. There is no override/);
  assert.deepEqual(asked, [], 'GitHub is not asked about a commit that cannot be published');
  const next = commit('b');
  writeFileSync(path.join(root, 'a'), 'changed\n');
  await assert.rejects(guard([]), /is not origin\/master [0-9a-f]{12}; the checkout has uncommitted/);
  git(['checkout', '--quiet', '--', 'a']);
  // The remote moved: only the fetched master counts.
  git(['push', '--quiet', 'origin', 'HEAD:master']);
  git(['checkout', '--quiet', 'HEAD~1']);
  await assert.rejects(guard(), new RegExp(`is not origin/master ${next.slice(0, 12)}`));
  git(['remote', 'set-url', 'origin', path.join(root, 'nowhere')]);
  await assert.rejects(guard(), /origin\/master could not be fetched/);
});

test('a store build may start from a release branch, once CI passed on it', async () => {
  const { commit, guard, run } = checkout();
  const release = commit('release');
  await assert.rejects(guard([run()], { fromMaster: false }), /has not run in full/);
  const accepted = await guard([run({ head_sha: release, event: 'workflow_dispatch' })], { fromMaster: false });
  assert.equal(accepted.head, release);
  assert.doesNotMatch(accepted.message, /origin\/master/);
});

test('what loads the app media needs them published', async () => {
  // The scratch checkout has none: only a publication that loads them minds.
  const { guard } = checkout();
  await guard();
  await assert.rejects(guard(undefined, { app: true }), /refused: .*site-media/);
});

test('the command refuses an option it does not know', () => {
  const script = fileURLToPath(new URL('./publish-guard.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [script, '--force'], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /^Usage: /);
});
