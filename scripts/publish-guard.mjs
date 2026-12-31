#!/usr/bin/env node
// What stands between a commit and production: GitHub Actions ran every check on
// exactly that commit, and passed. The site (docs:deploy:prod), the web app
// (web:deploy:prod), an over-the-air update and a store build all ask here first.
//
//   node scripts/publish-guard.mjs            the site: HEAD is the fetched origin/master, clean, and CI passed on it
//   node scripts/publish-guard.mjs --update   an over-the-air update: the same, and the app's media are published
//   node scripts/publish-guard.mjs --build    a store build: CI passed on HEAD, wherever its branch is
//
// CI runs in full on master, or on any branch with `gh workflow run ci.yml --ref <branch>`.
// The run of a pull request does not count: it runs only what the change touches.
// There is no override.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createGit } from './lib/checks.mjs';

const { missingFromAppReceipt, verifyAppLocal } = createRequire(import.meta.url)('./lib/app-media.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PREFIX = '[publish-guard]';
const RUNS = 'https://api.github.com/repos/thannous/dreamer/actions/workflows/ci.yml/runs';
const FULL_RUNS = ['push', 'workflow_dispatch'];

/** What CI says of a commit: null when its latest full run passed, else why it does not count. */
async function ciProblem(sha, request) {
  let runs;
  try {
    // The repository is public: no token to hold, none to leak.
    const response = await request(`${RUNS}?head_sha=${sha}&per_page=100`, { headers: { accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(20_000) });
    if (!response.ok) return `GitHub did not say whether CI passed (HTTP ${response.status})`;
    runs = (await response.json()).workflow_runs;
  } catch (error) {
    return `GitHub did not say whether CI passed (${error.message})`;
  }
  const [latest] = runs.filter((run) => run.head_sha === sha && FULL_RUNS.includes(run.event))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  if (!latest) return `CI has not run in full on ${sha.slice(0, 12)}. Merge it into master, or start it: gh workflow run ci.yml --ref <branch>`;
  if (latest.status !== 'completed') return `CI is still running: ${latest.html_url}`;
  return latest.conclusion === 'success' ? null : `CI ended with ${latest.conclusion}: ${latest.html_url}`;
}

function checkoutProblems(git, head) {
  const problems = [];
  if (git(['fetch', '--quiet', 'origin', 'master'], { allowFailure: true }) === null) problems.push('origin/master could not be fetched');
  const master = git(['rev-parse', '--verify', '--quiet', 'refs/remotes/origin/master'], { allowFailure: true });
  if (head !== master) problems.push(`HEAD ${head.slice(0, 12)} is not origin/master ${master?.slice(0, 12) ?? '(unknown)'}`);
  if (git(['status', '--porcelain', '--untracked-files=all'])) problems.push('the checkout has uncommitted or untracked files');
  return problems;
}

/** The CDN keeps a 404 for hours: a painting the app asks for before its upload stays missing long after it. */
function mediaProblems(root) {
  try {
    verifyAppLocal(root);
    const missing = missingFromAppReceipt(root);
    return missing.length ? [`${missing.length} app media are not published: npm run docs:media -- app-upload, then app-verify, and commit the receipt`] : [];
  } catch (error) {
    return [error.message];
  }
}

/**
 * Resolves with { head, tree, message } for a commit that may be published, or
 * throws the refusal, which names every problem. `app`: what is published loads
 * the app's media. `fromMaster: false`: a store build, whose own command checks
 * the checkout (scripts/mobile-release.js), may start from a release branch.
 */
export async function assertPublishable({ label = 'noctalia.app', app = false, fromMaster = true, root = ROOT, git = createGit(root), request = fetch } = {}) {
  let problems;
  let head;
  try {
    head = git(['rev-parse', '--verify', 'HEAD^{commit}']);
    problems = [...(fromMaster ? checkoutProblems(git, head) : []), ...(app ? mediaProblems(root) : [])];
    // GitHub is asked only about a commit that could be published.
    const ci = problems.length ? null : await ciProblem(head, request);
    if (ci) problems.push(ci);
  } catch (error) {
    problems = [`the guard could not run (${error.message})`];
  }
  if (problems.length) throw new Error(`${PREFIX} ${label} refused: ${problems.join('; ')}. There is no override.`);
  return {
    head, tree: git(['rev-parse', `${head}^{tree}`]),
    message: `${PREFIX} OK: ${fromMaster ? 'HEAD is origin/master, the checkout is clean, and ' : ''}CI passed on ${head}.`,
  };
}

const PUBLICATIONS = {
  '--update': { label: 'an over-the-air update', app: true },
  '--build': { label: 'a store build', app: true, fromMaster: false },
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const at = args.indexOf('--root');
  const root = at < 0 ? ROOT : path.resolve(args.splice(at, 2)[1] ?? '');
  try {
    if (args.length > 1 || (args.length && !PUBLICATIONS[args[0]])) throw new Error('Usage: publish-guard.mjs [--update | --build] [--root <checkout>]');
    console.log((await assertPublishable({ ...PUBLICATIONS[args[0]], root })).message);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
