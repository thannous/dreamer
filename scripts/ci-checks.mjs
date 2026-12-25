#!/usr/bin/env node
// GitHub Actions decides whether a pull request can merge. This script is its
// whole logic (.github/workflows/ci.yml only installs and calls it), and
// verify-local.config.mjs stays the one list of checks and of the paths that
// start them.
//
//   node scripts/ci-checks.mjs plan [--full]            which checks this commit needs, by lane
//   node scripts/ci-checks.mjs run [--full] <check>...  run them in this checkout
//
// A pull request runs the checks its diff touches and the whole Jest suite, on
// the merge of its head with master. master runs every shared release check (--full): it catches two
// pull requests that pass alone and break together, while nobody waits for it.
//
// The team works on Linux, macOS and Windows, and none is the reference. The
// lanes without a browser run on the three: always on master, and on a pull
// request that touches the tooling, where a system difference comes from.
//
// `run` is also how to reproduce a red check on any machine. Every check goes
// to its end, so one run names every failure.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCOPE_ENV, changedDeliveryFiles, cleanGitEnv, createGit, loadConfig, matchesAny, posixShell } from './verify-local.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * One runner each, with only the installs its checks need. A runner costs a
 * checkout and an install, and the account runs 20 jobs at once over every open
 * pull request: a short check joins a lane, it does not get its own.
 */
export const LANES = {
  checks: { portable: true },
  tests: { portable: true, checks: ['verify-local-engine', 'site-publish-guard', 'jest-full', 'time-budgets'] },
  meditation: { portable: true, checks: ['meditation', 'dependency-security-meditation'] },
  edge: { checks: ['edge-functions'] },
  site: { checks: ['site', 'dependency-security-site', 'dependency-security-documentation'] },
  journeys: { checks: ['parcours-touches', 'smoke-journeys'] },
};

/** Linux is pinned, as it decides alone for most changes; the others follow what the team's machines run. */
export const RUNNERS = { linux: 'ubuntu-24.04', macos: 'macos-latest', windows: 'windows-latest' };

/** What a system cannot run yet, and why: a debt to pay back, never a way around a failing test. */
export const NOT_YET = {
  windows: { 'testerarmy-tooling': 'the fake Simlock of its device lease tests is a shell launcher' },
};

/** What a system difference comes from: a pull request that touches it runs its portable lanes on the three systems. */
export const TOOLING = [
  'scripts/', 'tools/', '!tools/e2e/tests/', '.githooks/', '.github/workflows/', 'verify-local.config.mjs',
  'package.json', 'package-lock.json', '.npmrc', '.nvmrc', '.gitattributes', 'mise.toml', 'patches/',
  'jest.*', 'vitest.*', 'babel.config.js', 'apps/meditation/package.json', 'apps/meditation/package-lock.json', '!**/*.md',
];

/** What runs the checks: a change here is tried on all of them, as on master. */
export const PIPELINE = ['.github/workflows/ci.yml', 'scripts/ci-checks.mjs'];

/** What a check needs beyond its `requires`: the Jest suite lists the tests of every package and runs a Deno entry. */
const ALSO = { e2e: ['jest-full'], meditation: ['jest-full'], deno: ['jest-full', 'reflection-launchers'] };

/** The installs of a lane, from what its checks require (`requires` in verify-local.config.mjs). */
export const INSTALLS = {
  // Deno resolves its own packages: the Edge checks need nothing from npm.
  root: (check) => check.name !== 'edge-functions',
  e2e: (check) => requires(check, 'tools/e2e/node_modules') || requires(check, 'pr-gate.mjs probe') || ALSO.e2e.includes(check.name),
  meditation: (check) => requires(check, 'apps/meditation/node_modules') || requires(check, 'pr-gate.mjs probe') || ALSO.meditation.includes(check.name),
  documentation: (check) => requires(check, 'doc_web_interne/docs/node_modules'),
  site: (check) => requires(check, 'apps/site/node_modules'),
  chromium: (check) => requires(check, 'pr-gate.mjs probe'),
  deno: (check) => requires(check, 'deno --version') || ALSO.deno.includes(check.name),
  // The published images docs:build downloads, unless a cache holds them.
  media: (check) => check.name === 'site',
};
const requires = (check, text) => check.requires?.command.includes(text) ?? false;

/** The lane of a check. One no lane names goes with the short ones, so a new check always runs. */
export function laneOf(name) {
  return Object.keys(LANES).find((lane) => LANES[lane].checks?.includes(name)) ?? 'checks';
}

const touches = (files, globs) => files.some((file) => matchesAny(file, globs));

/** Whether a check is only Jest suites of the root package, which jest-full runs anyway. */
export const onlyJest = (check) => /^npm run test:(?:file|changed) -- [^&|;]*$/.test(check.command);

/**
 * The checks of a run: those the changed files touch, or every shared release
 * check. Always with the whole Jest suite: it takes two minutes, and its tests
 * read files no import leads to, so a selection from the diff lets some break.
 */
export function selectChecks(checks, files, full) {
  return checks.filter((check) => {
    if (check.name === 'jest-full') return true;
    if (check.targets || onlyJest(check)) return false;
    return full ? check.kinds.includes('release') : check.kinds.includes('pr') && (!check.when || touches(files, check.when));
  });
}

/**
 * The matrix of the workflow: one entry per lane with something to run, and per
 * system it runs on. On a pull request, Linux runs the whole Jest suite and the
 * two others the tests the diff selects: they take twice the time.
 */
export function planLanes(selected, { full = false, everySystem = full } = {}) {
  return Object.entries(LANES).flatMap(([lane, { portable }]) => {
    const systems = portable && everySystem ? Object.keys(RUNNERS) : ['linux'];
    return systems.flatMap((system) => {
      const checks = selected.filter((check) => laneOf(check.name) === lane && !NOT_YET[system]?.[check.name]);
      if (!checks.length) return [];
      return [{
        name: system === 'linux' ? lane : `${lane} (${system})`,
        runner: RUNNERS[system],
        checks: checks.map(({ name }) => (name === 'jest-full' && !full && system !== 'linux' ? 'jest-changed' : name)).join(' '),
        ...Object.fromEntries(Object.entries(INSTALLS).map(([install, needs]) => [install, checks.some(needs)])),
      }];
    });
  });
}

/**
 * What the diff is taken from. In Actions HEAD is a merge commit, of the pull
 * request into master or of master itself: its first parent is the base, and a
 * two-commit checkout is enough. Elsewhere, the merge base with master.
 */
export function baseOf(git, mainBranch, env) {
  if (env.GITHUB_ACTIONS === 'true') return git(['rev-parse', '--verify', 'HEAD^1^{commit}']);
  return git(['merge-base', `refs/remotes/origin/${mainBranch}`, 'HEAD']);
}

const plain = (output) => output.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '');

/**
 * What a reader or an agent needs first of a failed check, without colours: the
 * lines from the first suite Jest fails (FAIL) or from the failures node --test
 * lists (✖ failing tests), else the last ones.
 */
export function excerpt(output, lines = 60) {
  const all = plain(output).trimEnd().split(/\r?\n/);
  const first = all.findIndex((line) => /^FAIL .*\.test\.|^✖ failing tests/.test(line));
  return (first < 0 ? all.slice(-lines) : all.slice(first, first + lines)).join('\n');
}

const seconds = (ms) => `${Math.round(ms / 1000)} s`;

/** The shortest command that replays a failure: only the suites that failed, for the whole Jest suite. */
export function reproduce({ name, output }, full = false) {
  const suites = name === 'jest-full' ? [...new Set([...plain(output).matchAll(/^FAIL (?:\w+ )?(\S+\.test\.\w+)/gm)].map(([, file]) => file))] : [];
  if (suites.length) return `npm run test:file -- ${suites.join(' ')}`;
  return `node scripts/ci-checks.mjs run ${full ? '--full ' : ''}${name}`;
}

/** The job summary: every result, then what each failure says and the command that replays it. */
export function summary(results, full = false) {
  const rows = results.map(({ name, status, ms }) => `| ${name} | ${status === 0 ? 'passed' : '**failed**'} | ${seconds(ms)} |`);
  const failures = results.filter(({ status }) => status !== 0).map(({ name, output }) => {
    const text = excerpt(output);
    const fence = '`'.repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map(([run]) => run.length + 1)));
    return `### ${name}\n\nReplay: \`${reproduce({ name, output }, full)}\`\n\n${fence}text\n${text}\n${fence}`;
  });
  return ['| Check | Result | Time |', '| --- | --- | --- |', ...rows, '', ...failures].join('\n');
}

/** A workflow command: one line, whatever the message holds. */
export function annotation(level, title, message) {
  const escape = (text) => text.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
  return `::${level} title=${escape(title).replaceAll(':', '%3A').replaceAll(',', '%2C')}::${escape(message)}`;
}

/** Appends to one of the files GitHub Actions names in the environment. */
function publish(file, text) {
  if (file) appendFileSync(file, `${text}\n`);
}

/** Runs `work` over `items`, at most `size` at once, and keeps their order. */
export async function pool(items, size, work) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index]);
    }
  }));
  return results;
}

function execute(shell, check, { root, env, hear }) {
  return new Promise((resolve) => {
    const started = Date.now();
    const said = [];
    const keep = (chunk) => { said.push(chunk); hear?.(chunk); };
    const child = spawn(shell, ['-c', check.command], { cwd: root, env: { ...env, ...check.env }, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    child.once('error', (error) => keep(Buffer.from(`${error.message}\n`)));
    child.once('close', (code, signal) => {
      if (signal) keep(Buffer.from(`killed by ${signal}\n`));
      resolve({ name: check.name, status: code ?? 1, ms: Date.now() - started, output: Buffer.concat(said).toString('utf8') });
    });
  });
}

/** The commit, its config and what it changes. A change to the pipeline is judged in full. */
async function read(asked, { root, env }) {
  const git = createGit(root, env);
  const config = await loadConfig(git, 'HEAD');
  const base = baseOf(git, config.mainBranch, env);
  const files = git(['diff', '--name-only', '-z', '--no-renames', base, 'HEAD']).split('\0').filter(Boolean);
  return { git, config, base, files, full: asked || touches(files, PIPELINE) };
}

async function plan(asked, { root, env, write }) {
  const { git, config, base, files, full } = await read(asked, { root, env });
  const selected = selectChecks(config.checks, files, full);
  const lanes = planLanes(selected, { full, everySystem: full || touches(files, TOOLING) });
  const text = [
    `Changed files: ${files.length} since ${base.slice(0, 12)}. Checks: ${selected.length}${full ? ' (all the shared ones)' : ''}. Runners: ${lanes.length}.`,
    '', '| Runner | Checks |', '| --- | --- |',
    ...lanes.map((lane) => `| ${lane.name} | ${lane.checks.replaceAll(' ', ', ')} |`),
  ].join('\n');
  write(`${text}\n`);
  publish(env.GITHUB_STEP_SUMMARY, text);
  publish(env.GITHUB_OUTPUT, `lanes=${JSON.stringify(lanes)}\nmode=${full ? '--full' : ''}`);
  // A pull request can weaken the checks that judge it: say so to whoever merges.
  const delivery = asked ? [] : changedDeliveryFiles(git, config, { mergeBase: base, files }, 'HEAD');
  if (delivery.length) write(`${annotation('warning', 'Checks changed', `This pull request changes what verifies it, for the owner to review: ${delivery.join(', ')}`)}\n`);
  return 0;
}

async function run(names, full, { root, env, write }) {
  const { git, config, base } = await read(full, { root, env });
  const checks = config.checks.filter((check) => names.includes(check.name));
  const unknown = names.filter((name) => !checks.some((check) => check.name === name));
  if (unknown.length || !checks.length) {
    write(`Unknown check: ${unknown.join(', ') || '(none given)'}. Known: ${config.checks.map((check) => check.name).join(', ')}.\n`);
    return 64;
  }
  const shell = posixShell(env);
  if (!shell) {
    write('No POSIX shell: on Windows, install Git for Windows.\n');
    return 1;
  }
  // Its own directory, so two replays side by side never clear each other's files.
  const tmp = realpathSync.native(mkdtempSync(path.join(env.RUNNER_TEMP || os.tmpdir(), 'ci-checks-')));
  const shared = {
    ...env, TMPDIR: tmp, TMP: tmp, TEMP: tmp,
    VERIFY_LOCAL_KIND: full ? 'release' : 'pr', VERIFY_LOCAL_ROOT: root,
    VERIFY_LOCAL_COMMON_DIR: git(['rev-parse', '--path-format=absolute', '--git-common-dir']), VERIFY_LOCAL_RUN_ID: randomBytes(8).toString('hex'),
    VERIFY_LOCAL_SHA: git(['rev-parse', 'HEAD']), VERIFY_LOCAL_TREE: git(['rev-parse', 'HEAD^{tree}']), VERIFY_LOCAL_MERGE_BASE: base,
  };
  // Nothing inherited may narrow what a check runs.
  for (const name of [...SCOPE_ENV, ...config.stripEnv]) delete shared[name];
  const attempt = async (check, hear) => {
    // A missing install is a failure here, never a skip.
    if (check.requires && spawnSync(shell, ['-c', check.requires.command], { cwd: root, env: shared, stdio: 'ignore' }).status !== 0) {
      const output = `\`${check.requires.command}\` failed: ${check.requires.hint ?? 'a prerequisite is missing'}\n`;
      hear?.(output);
      return { name: check.name, status: 1, ms: 0, output };
    }
    return execute(shell, check, { root, env: shared, hear });
  };
  const report = (result) => {
    write(`::endgroup::\n${result.status === 0 ? 'passed' : `FAILED (${result.status})`} ${result.name} in ${seconds(result.ms)}\n`);
    if (result.status !== 0) write(`${annotation('error', result.name, `${excerpt(result.output, 15)}\nReplay: ${reproduce(result, full)}`)}\n`);
    return result;
  };
  try {
    const together = checks.filter((check) => check.parallel);
    const results = await pool(together, Math.max(2, os.availableParallelism()), async (check) => {
      const result = await attempt(check);
      write(`::group::${check.name}\n${result.output}`);
      return report(result);
    });
    // The others fill the machine, or write files a neighbour reads.
    for (const check of checks.filter((candidate) => !candidate.parallel)) {
      write(`::group::${check.name}\n`);
      results.push(report(await attempt(check, write)));
    }
    publish(env.GITHUB_STEP_SUMMARY, summary(results, full));
    return results.some(({ status }) => status !== 0) ? 1 : 0;
  } finally {
    rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  }
}

export async function main(argv, { root = ROOT, env = cleanGitEnv(), write = (text) => process.stdout.write(text) } = {}) {
  const [mode, ...rest] = argv;
  const full = rest.includes('--full');
  const names = rest.filter((argument) => argument !== '--full');
  if (mode === 'plan' && !names.length) return plan(full, { root, env, write });
  if (mode === 'run' && !names.some((name) => name.startsWith('-'))) return run(names, full, { root, env, write });
  write('Usage: ci-checks.mjs plan [--full] | run [--full] <check>...\n');
  return 64;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
