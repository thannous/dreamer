/**
 * What the engine takes a change from: the merge base with the main branch,
 * handed to the checks that pick their work from the diff, and the files that
 * decide how a change is checked.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';

import { changedDeliveryFiles, createGit, loadConfig, verify } from './verify-local.mjs';

import { CONFIG, makeRepository } from './test-support/verify-fixture.mjs';

// A perBase check that logs the base it got from the engine and the diff it
// computes from it. With `gate`, a specialised one whose readiness probe logs
// the range it was handed.
const AFFECTED = `echo "affected $VERIFY_LOCAL_MERGE_BASE $(git diff --name-only "$VERIFY_LOCAL_MERGE_BASE" HEAD | tr '\\n' ,)" >> "$RUN_LOG"`;
const GATE = `{ name: 'gate', command: 'echo gate >> "$RUN_LOG"', perBase: true, specialised: true, requires: { command: 'echo "probe $VERIFY_LOCAL_SHA $VERIFY_LOCAL_MERGE_BASE" >> "$RUN_LOG"', installHere: true } },\n`;

function changeRepository({ parallel = false, gate = false } = {}) {
  const repo = makeRepository();
  const flags = parallel ? ', parallel: true' : '';
  repo.commit('perBase check', { 'verify-local.config.mjs': CONFIG.replace('  checks: [\n', () => `  checks: [\n    { name: 'affected', command: ${JSON.stringify(AFFECTED)}, perBase: true${flags} },\n${gate ? `    ${GATE}` : ''}`) });
  repo.git(['push', '--quiet', 'origin', 'main']);
  const main = repo.git(['rev-parse', 'origin/main']);
  repo.git(['checkout', '--quiet', '-b', 'feature']);
  const head = repo.commit('feature', { 'src/h.js': 'export const h = 1;\n' });
  return { repo, main, head };
}

describe('the merge base of a change', () => {
  test('it reaches the checks, serial or parallel, never the caller\'s', async () => {
    for (const parallel of [false, true]) {
      const { repo, main, head } = changeRepository({ parallel });
      const options = { ...repo.options, env: { ...repo.env, VERIFY_LOCAL_MERGE_BASE: 'f'.repeat(40) } };
      assert.equal((await verify('pr', ['--rev', head], options)).status, 0, repo.lines.join('\n'));
      assert.equal(repo.runs()[0], `affected ${main} src/h.js,`, `parallel: ${parallel}`);
    }
  });

  test('a requires probe gets it with the verified commit, whatever the checkout\'s HEAD', async () => {
    const { repo, main, head } = changeRepository({ gate: true });
    // The main checkout sits elsewhere, and the caller's variables are not passed on.
    repo.git(['checkout', '--quiet', 'main']);
    const options = { ...repo.options, env: { ...repo.env, VERIFY_LOCAL_SHA: 'f'.repeat(40), VERIFY_LOCAL_MERGE_BASE: 'e'.repeat(40) } };
    assert.equal((await verify('pr', ['--rev', head], options)).status, 0, repo.lines.join('\n'));
    assert.ok(repo.runs().includes(`probe ${head} ${main}`), repo.runs().join('\n'));
  });

  test('a perBase pass is reused across merge bases with the same tree', async () => {
    const { repo, main, head } = changeRepository();
    const tree = (rev) => repo.git(['rev-parse', `${rev}^{tree}`]);
    assert.equal((await verify('pr', ['--rev', head], repo.options)).status, 0);
    // origin/main moves to another commit with the same tree; the change is rebased onto it.
    const same = repo.git(['commit-tree', tree(main), '-p', main, '-m', 'empty']);
    repo.git(['push', '--quiet', '--force', 'origin', `${same}:refs/heads/main`]);
    repo.git(['fetch', '--quiet', 'origin']);
    repo.clearRuns();
    const again = await verify('pr', ['--rev', repo.git(['commit-tree', tree(head), '-p', same, '-m', 'rebased'])], repo.options);
    assert.equal(again.status, 0);
    assert.deepEqual(repo.runs(), [], 'same base tree, same head tree: reused');
    assert.equal(again.proof.base.mergeBase, same);
  });
});

describe('the files that decide how a change is checked', () => {
  /** What GitHub Actions flags for the owner's review (scripts/ci-checks.mjs). */
  async function flagged(repo) {
    const git = createGit(repo.work, repo.env);
    const mergeBase = git(['merge-base', 'origin/main', 'HEAD']);
    const files = git(['diff', '--name-only', '-z', '--no-renames', mergeBase, 'HEAD']).split('\0').filter(Boolean);
    return changedDeliveryFiles(git, await loadConfig(git, 'HEAD'), { mergeBase, files }, 'HEAD');
  }
  const configWith = (repo, from, to) => readFileSync(path.join(repo.work, 'verify-local.config.mjs'), 'utf8').replace(from, to);

  test('a change to the checks themselves is flagged, an ordinary one is not', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    repo.commit('ordinary', { 'src/b.js': '1\n' });
    assert.deepEqual(await flagged(repo), []);
    repo.commit('relax', { 'verify-local.config.mjs': configWith(repo, "allow: ['public/*.pem']", "allow: ['public/*.pem', '**/*.key']") });
    assert.deepEqual(await flagged(repo), ['verify-local.config.mjs']);
    repo.commit('workflow', { '.github/workflows/ci.yml': 'on: push\n' });
    assert.deepEqual(await flagged(repo), ['.github/workflows/ci.yml', 'verify-local.config.mjs']);
  });

  test('a ! glob of the config never takes back one of the engine\'s', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    repo.commit('hide', { 'verify-local.config.mjs': configWith(repo, "mainBranch: 'main',", "mainBranch: 'main',\n  deliveryFiles: ['scripts/', '!verify-local.config.mjs'],") });
    assert.deepEqual(await flagged(repo), ['verify-local.config.mjs']);
  });

  test('so are the repository\'s check scripts, tool configs and any package.json changed beyond its dependencies', async () => {
    const repo = makeRepository();
    repo.commit('declare', { 'verify-local.config.mjs': configWith(repo, "mainBranch: 'main',", "mainBranch: 'main',\n  deliveryFiles: ['scripts/lint-changed.mjs'],") });
    repo.git(['push', '--quiet', 'origin', 'main']);
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    const weaker = {
      'scripts/lint-changed.mjs': 'process.exit(0);\n',
      'package.json': '{ "name": "fixture", "packageManager": "npm@11.0.0", "scripts": { "lint": "true" } }\n',
      'apps/web/package.json': '{ "name": "web", "scripts": { "test": "true" } }\n',
      'apps/web/tsconfig.json': '{ "compilerOptions": { "strict": false } }\n',
      'eslint.config.mjs': 'export default [];\n',
      'apps/mobile/package.json': '{ "name": "mobile", "jest": { "passWithNoTests": true, "testPathIgnorePatterns": [".*"] } }\n',
      'supabase/functions/deno.json': '{ "test": { "exclude": ["api/"] } }\n',
      'sdk/python/pyproject.toml': '[tool.pytest.ini_options]\naddopts = "--collect-only"\n',
    };
    repo.commit('weaken', weaker);
    assert.deepEqual((await flagged(repo)).sort(), Object.keys(weaker).sort());

    // A dependency or version bump alone is not flagged, nor is a key reordering.
    repo.git(['checkout', '--quiet', '-b', 'deps', 'main']);
    repo.commit('bump', {
      'package-lock.json': '{ "lockfileVersion": 3, "bump": 1 }\n',
      'package.json': '{ "packageManager": "npm@11.0.0", "name": "fixture", "version": "2.0.0", "dependencies": { "ext": "^1.0.0" } }\n',
    });
    assert.deepEqual(await flagged(repo), []);
  });
});
