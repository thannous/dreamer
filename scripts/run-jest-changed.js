'use strict';

const { spawnSync } = require('node:child_process');

function git(args) {
  const result = spawnSync('git', args, { encoding: 'utf8' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed. Fetch origin/master before validating.\n${result.stderr || ''}`);
  }
  return result.stdout.trim();
}

// The base of the diff: the one scripts/ci-checks.mjs gives (CI_CHECKS_MERGE_BASE),
// where HEAD has the tree it was given for (CI_CHECKS_TREE); elsewhere origin/master.
function diffBase(env, gitImpl) {
  const base = env.CI_CHECKS_MERGE_BASE;
  if (!base || !/^[0-9a-f]{40,64}$/.test(base) || !env.CI_CHECKS_TREE) return 'origin/master';
  let tree = null;
  try {
    tree = gitImpl(['rev-parse', 'HEAD^{tree}']);
  } catch {}
  return tree === env.CI_CHECKS_TREE ? base : 'origin/master';
}

function resolveChangedSince(env = process.env, gitImpl = git) {
  const configuredBase = env.JEST_CHANGED_SINCE?.trim();
  if (configuredBase) return configuredBase;
  // The base the pull request checks report. Never silently fall back to HEAD on a clean,
  // already committed branch.
  return gitImpl(['merge-base', 'HEAD', diffBase(env, gitImpl)]);
}

// Jest relates no test to the lockfile or to a patch, although an update can
// break any of them: such a change runs the whole suite.
function updatesPackages(base, gitImpl = git) {
  return gitImpl(['diff', '--name-only', base, '--', 'package-lock.json', 'patches/']) !== '';
}

function buildJestArgs(argv = [], env = process.env, gitImpl = git) {
  const base = resolveChangedSince(env, gitImpl);
  return [
    ...(updatesPackages(base, gitImpl) ? [] : [`--changedSince=${base}`]),
    '--passWithNoTests',
    '--silent',
    ...argv,
  ];
}

function runJestChanged({
  argv = process.argv.slice(2),
  env = process.env,
  execPath = process.execPath,
  jestBin = require.resolve('jest/bin/jest'),
  spawnSyncImpl = spawnSync,
  gitImpl = git,
} = {}) {
  const result = spawnSyncImpl(execPath, [jestBin, ...buildJestArgs(argv, env, gitImpl)], {
    env,
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  return Number.isInteger(result.status) ? result.status : 1;
}

if (require.main === module) {
  try {
    process.exitCode = runJestChanged();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

module.exports = { buildJestArgs, resolveChangedSince, runJestChanged, updatesPackages };
