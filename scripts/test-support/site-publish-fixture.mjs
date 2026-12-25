// Each guard test owns its remote, worktree, Git configuration, run log and lock.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after } from 'node:test';
import { fileURLToPath } from 'node:url';

import { SITE_PUBLISH_PROOF_CHECKS, checkSitePublishProof } from '../check-site-publish-proof.mjs';
import { ENGINE_FILE_SHA256, verify } from '../verify-local.mjs';
import { fixtureLock } from './fixture-lock.mjs';

export const guardScript = fileURLToPath(new URL('../check-site-publish-proof.mjs', import.meta.url));

// The scratch config pins the running engine, as this repository's config does.
const SCRATCH_CONFIG = `export const ENGINE_SHA256 = '${ENGINE_FILE_SHA256}';
export default {
  mainBranch: 'master',
  commands: { pr: 'npm run verify:pr', release: 'npm run verify:release' },
  deps: { mode: 'link' },
  externalSources: [],
  checks: [
    { name: 'suite', command: 'echo suite >> "$RUN_LOG" && test -z "$SUITE_FAILS"' },
    // Like testerarmy-site: only in a release of the site target.
    {
      name: 'site-e2e',
      command: 'echo site-e2e >> "$RUN_LOG"',
      kinds: ['release'],
      targets: ['site'],
      specialised: true,
      requires: { command: 'test -z "$SITE_E2E_UNAVAILABLE"', hint: 'run it locally or pass owner-machine evidence' },
    },
    // Like e2e-backend: only in a release of the app target, and never runnable
    // here, so a release that selected it could not pass.
    {
      name: 'app-e2e',
      command: 'echo app-e2e >> "$RUN_LOG"',
      kinds: ['release'],
      targets: ['app'],
      specialised: true,
      requires: { command: 'test -n "$APP_E2E_AVAILABLE"', hint: 'run it where the native Supabase runtime runs or pass owner-machine evidence' },
    },
  ],
};
`;

// verify:pr runs this test in an isolated copy; the scratch repositories must
// not inherit GIT_* variables.
export function withoutGitVariables() {
  return Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
}

// Copy only the initial commit and its bare remote, before any proof, log or
// worktree exists. Every test still pushes and fetches against its own origin.
let template;
after(() => {
  if (template) rmSync(template, { recursive: true, force: true });
});

function initialRepository(env) {
  if (template) return template;
  template = mkdtempSync(path.join(tmpdir(), 'site-publish-template-'));
  const remote = path.join(template, 'remote.git');
  const work = path.join(template, 'work');
  const git = args => execFileSync('git', args, { cwd: work, env });
  execFileSync('git', ['init', '-q', '--bare', '-b', 'master', remote], { env });
  execFileSync('git', ['init', '-q', '-b', 'master', work], { env });
  // The unpinned npm probe has a dedicated case in test-verify-local-release.
  writeFileSync(path.join(work, 'package.json'), '{ "name": "fixture", "packageManager": "npm@11.0.0" }\n');
  writeFileSync(path.join(work, 'verify-local.config.mjs'), SCRATCH_CONFIG);
  writeFileSync(path.join(work, '.gitignore'), 'docs/\n');
  writeFileSync(path.join(work, 'tracked.txt'), 'one\n');
  git(['add', '.']);
  git(['commit', '-q', '-m', 'base']);
  git(['remote', 'add', 'origin', remote]);
  git(['push', '-q', 'origin', 'master']);
  git(['fetch', '-q', 'origin']);
  return template;
}

/** A work clone whose `master` is pushed to a bare `origin`, with helpers that run the real engine on it. */
export async function withRepository(run) {
  const root = mkdtempSync(path.join(tmpdir(), 'dreamer-site-publish-proof-'));
  try {
    const globalConfig = path.join(root, 'gitconfig');
    // Git's own upkeep runs in the background: it would add and remove files while the template is copied.
    writeFileSync(globalConfig, '[gc]\n\tauto = 0\n[maintenance]\n\tauto = false\n');
    const runLog = path.join(root, 'run.log');
    const env = {
      ...withoutGitVariables(),
      GIT_AUTHOR_EMAIL: 'proof@example.test',
      GIT_AUTHOR_NAME: 'Proof Test',
      GIT_COMMITTER_EMAIL: 'proof@example.test',
      GIT_COMMITTER_NAME: 'Proof Test',
      GIT_CONFIG_GLOBAL: globalConfig,
      GIT_CONFIG_NOSYSTEM: '1',
      RUN_LOG: runLog,
      VERIFY_LOCAL_HEAVY_LOCK: fixtureLock(root),
    };
    delete env.SITE_E2E_UNAVAILABLE;
    delete env.APP_E2E_AVAILABLE;
    delete env.SUITE_FAILS;
    const remote = path.join(root, 'remote.git');
    const work = path.join(root, 'work');
    const git = (args, cwd = work) => execFileSync('git', args, { cwd, encoding: 'utf8', env }).trim();
    cpSync(initialRepository(env), root, { recursive: true });
    git(['remote', 'set-url', 'origin', remote]);

    const engine = (kind, args = [], { extraEnv = {} } = {}) =>
      verify(kind, args, { cwd: work, env: { ...env, ...extraEnv }, log: () => {}, worktreeRoot: path.join(root, 'copies') });
    const runs = () => (existsSync(runLog) ? readFileSync(runLog, 'utf8').split('\n').filter(Boolean) : []);
    const check = async ({ cwd = work, fetch = true, targets = ['site'] } = {}) => {
      const result = await checkSitePublishProof({ root: cwd, gitEnv: env, fetch, targets });
      for (const failure of result.failures) {
        assert.ok(SITE_PUBLISH_PROOF_CHECKS.includes(failure.check), `${failure.check} is listed in SITE_PUBLISH_PROOF_CHECKS`);
      }
      return result;
    };
    return await run({ check, engine, env, git, remote, root, runs, work });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

export const failedChecks = (result) => result.failures.map((failure) => failure.check);
// npm run verify:release:site is `release --target site`.
export const SITE = ['--target', 'site'];
