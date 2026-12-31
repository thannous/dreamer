#!/usr/bin/env node
// `npm run verify:pr`, and the pre-push hook: what a few seconds can say about a
// change, on Linux, macOS and Windows alike. Types, lint of the changed files,
// boundaries between the apps, named paths, secrets.
//
// It runs no test and writes no proof. GitHub Actions runs every test and
// decides (scripts/ci-checks.mjs). A check belongs here only if it answers in a
// few seconds; past DEADLINE_MS the others are stopped and left to GitHub.
//
//   node scripts/verify-pr.mjs                     the change since origin/master, uncommitted files included
//   node scripts/verify-pr.mjs hook <remote> <url> the commits of a push (Git gives the refs on stdin)
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { guardCommit, isScanned, refusedFile, secretIn } from './lib/push-guard.mjs';

const PREFIX = '[verify:pr]';
const DEADLINE_MS = 20_000;
const MAIN = 'refs/heads/master';
const TSC = 'node_modules/typescript7/bin/tsc';
const MEDITATION = 'apps/meditation/';
// What `npm run lint` covers in apps/meditation.
const MEDITATION_LINT = ['app', 'components', 'constants', 'content', 'context', 'hooks', 'lib', 'services', 'tests'];

const incremental = (name) => ['--noEmit', '--incremental', '--tsBuildInfoFile', `.cache/tsc/${name}.tsbuildinfo`];

/**
 * The checks a change calls for. `needs` is the folder whose dependencies a
 * check reads, `input` what it reads on stdin, `again` the command that reruns it.
 */
export function planChecks(changed, exists = existsSync) {
  const code = changed.filter((file) => /\.(?:[cm]?js|jsx|tsx?)$/.test(file));
  const compiled = code.length > 0 || changed.some((file) => file.endsWith('.json'));
  const checks = [
    { name: 'tracked files', args: ['scripts/check-repository-hygiene.cjs'], again: 'npm run repository:hygiene' },
    { name: 'named paths', args: ['scripts/check-named-paths.cjs'], again: 'npm run paths:check' },
  ];
  if (compiled) {
    checks.push(
      { name: 'types', args: [TSC, ...incremental('app')], again: 'npm run typecheck:app', routes: true },
      { name: 'types of the tests', args: [TSC, '-p', 'tsconfig.test.json', ...incremental('tests')], again: 'npm run typecheck:tests', routes: true },
    );
  }
  if (compiled || changed.some((file) => file.endsWith('.css'))) {
    checks.push({ name: 'brand colours', args: ['scripts/check-brand-tokens.js', '--all'], again: 'npm run brand:check -- --all' });
  }
  if (code.length) {
    checks.push(
      { name: 'lint', args: ['scripts/check-lint-warnings.js', '--stdin'], input: code.join('\n'), again: 'npm run lint:warnings -- --changed' },
      { name: 'app boundaries', args: ['scripts/check-monorepo-boundaries.js'], again: 'npm run boundaries:check' },
    );
  }
  for (const check of checks) check.needs = '';

  // Meditation has its own dependencies, and builds shared/ too.
  if (compiled && changed.some((file) => file.startsWith(MEDITATION) || file.startsWith('shared/'))) {
    const own = code.filter((file) => file.startsWith(MEDITATION) && exists(file)).map((file) => file.slice(MEDITATION.length))
      .filter((file) => MEDITATION_LINT.some((folder) => file.startsWith(`${folder}/`)));
    // Windows refuses a command line over 32 000 characters.
    const linted = own.join(' ').length < 20_000 ? own : MEDITATION_LINT;
    checks.push({ name: 'Meditation types', args: [TSC, ...incremental('meditation')], cwd: MEDITATION, again: 'npm run typecheck --prefix apps/meditation', needs: MEDITATION });
    checks.push({ name: 'Meditation boundaries', args: ['scripts/check-monorepo-boundaries.js', '--meditation'], again: 'node scripts/check-monorepo-boundaries.js --meditation', needs: MEDITATION });
    if (linted.length) checks.push({ name: 'Meditation lint', args: ['node_modules/eslint/bin/eslint.js', '--quiet', ...linted], cwd: MEDITATION, again: 'npm run lint --prefix apps/meditation', needs: MEDITATION });
  }
  return checks;
}

function start(check, { root, env, signal }) {
  return new Promise((resolve) => {
    const began = Date.now();
    let output = '';
    const child = spawn(process.execPath, check.args, { cwd: path.join(root, check.cwd ?? ''), env, stdio: ['pipe', 'pipe', 'pipe'], signal, killSignal: 'SIGKILL', windowsHide: true });
    const finish = (status) => resolve({ check, output: output.trim(), seconds: (Date.now() - began) / 1000, state: status === 0 ? 'passed' : signal.aborted ? 'stopped' : 'failed' });
    child.stdout.on('data', (chunk) => { output += chunk; });
    child.stderr.on('data', (chunk) => { output += chunk; });
    child.stdin.on('error', () => {}); // the check ended without reading its input
    child.on('error', (error) => { output += error.name === 'AbortError' ? '' : error.message; finish(1); });
    child.on('close', finish);
    child.stdin.end(check.input ?? '');
  });
}

/** Run checks side by side; those still running at the deadline are stopped. */
export async function runChecks(checks, { root, env, deadline = DEADLINE_MS }) {
  const signal = AbortSignal.timeout(deadline);
  const run = (check) => start(check, { root, env, signal });
  // Both type checks read the route types this one writes.
  const routes = checks.some((check) => check.routes)
    ? run({ name: 'route types', args: ['scripts/generate-shared-route-types.cjs'], again: 'npm run typecheck:app' }) : null;
  const results = await Promise.all(checks.map(async (check) => {
    const before = check.routes ? await routes : null;
    return before && before.state !== 'passed' ? null : run(check);
  }));
  return [...(routes ? [await routes].filter(({ state }) => state !== 'passed') : []), ...results.filter(Boolean)];
}

function repository(cwd, env) {
  const git = (args) => {
    const result = spawnSync('git', args, { cwd, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    return result.status === 0 ? result.stdout : null;
  };
  const lines = (args) => (git(args) ?? '').split('\0').filter(Boolean);
  return { git, lines };
}

/** The files changed since the branch left master; null without a master to compare with. */
function changedFiles({ git, lines }, committedOnly) {
  const base = git(['merge-base', 'HEAD', 'origin/master'])?.trim();
  if (!base) return null;
  const diff = lines(['diff', '-z', '--name-only', '--no-renames', base, ...(committedOnly ? ['HEAD'] : [])]);
  return [...new Set([...diff, ...(committedOnly ? [] : lines(['ls-files', '-z', '--others', '--exclude-standard']))])].sort();
}

function inspectFiles(root, files) {
  return files.flatMap((file) => {
    const stat = statSync(path.join(root, file), { throwIfNoEntry: false });
    if (!stat?.isFile()) return [];
    const refused = refusedFile(file, stat.size);
    if (refused) return [`${file}: ${refused}`];
    const secret = isScanned(file, stat.size) && secretIn(readFileSync(path.join(root, file), 'utf8'));
    return secret ? [`${file}: looks like it holds a secret (${secret})`] : [];
  });
}

const tail = (text, count = 40) => text.split('\n').slice(-count).map((line) => `    ${line}`).join('\n');

/** The commits a push sends that the remote does not have yet. */
function newCommits(git, refs, remote) {
  return refs.split('\n').map((line) => line.trim().split(/\s+/)).filter((parts) => parts.length === 4).flatMap(([, local, target, known]) => {
    if (/^0+$/.test(local) || local === known) return [];
    const sha = git(['rev-parse', '--verify', '--quiet', `${local}^{commit}`])?.trim();
    return sha && git(['rev-list', '--max-count=1', sha, '--not', `--remotes=${remote}`])?.trim() !== '' ? [{ sha, target }] : [];
  });
}

export async function main(args, { cwd = process.cwd(), env: outer = process.env, stdin = () => readFileSync(0, 'utf8'), log = console.log, error = console.error, plan = planChecks, deadline } = {}) {
  const hook = args[0] === 'hook';
  if (args.length && !hook) {
    error('Usage: npm run verify:pr (no option). It checks the change since origin/master in a few seconds; GitHub Actions runs the tests.');
    return 2;
  }
  const began = Date.now();
  // Git gives its hooks the variables of the repository being pushed; a check may read another one.
  const env = Object.fromEntries(Object.entries(outer).filter(([key]) => !/^GIT_(?:DIR|WORK_TREE|INDEX_FILE|PREFIX|COMMON_DIR|OBJECT_DIRECTORY|NAMESPACE)$/.test(key)));
  const root = repository(cwd, env).git(['rev-parse', '--show-toplevel'])?.trim();
  if (!root) { error(`${PREFIX} not in a Git repository.`); return 2; }
  const repo = repository(root, env);

  const problems = [];
  const notRun = [];
  let files = null;
  let blocking = true;
  if (hook) {
    const remote = args[1] ?? 'origin';
    const pushes = newCommits(repo.git, stdin(), remote);
    if (!pushes.length) { log(`${PREFIX} nothing new to send; no check run.`); return 0; }
    for (const { sha, target } of pushes) {
      problems.push(...guardCommit({ root, git: (command) => repo.git(command) ?? '', sha, remote }));
      if (target === MAIN) problems.push(`${sha.slice(0, 12)} goes straight to master: push a branch and open a pull request, which GitHub Actions checks`);
    }
    // The other checks read the checkout: they say something of the push only when it is what is checked out.
    if (pushes.some(({ sha }) => sha === repo.git(['rev-parse', 'HEAD'])?.trim())) files = changedFiles(repo, true);
    blocking = !repo.git(['status', '--porcelain'])?.trim();
  } else {
    files = changedFiles(repo, false);
    if (!files) { error(`${PREFIX} no origin/master to compare with: run git fetch origin master.`); return 2; }
    if (!files.length) { log(`${PREFIX} no change since origin/master.`); return 0; }
    problems.push(...inspectFiles(root, files));
  }

  const planned = files?.length ? plan(files, (file) => existsSync(path.join(root, file))) : [];
  const missing = new Set(planned.map(({ needs }) => needs).filter((folder) => !existsSync(path.join(root, folder, 'node_modules'))));
  for (const folder of missing) {
    notRun.push(`${planned.filter(({ needs }) => needs === folder).map(({ name }) => name).join(', ')}: dependencies are not installed (npm ci${folder ? ` --prefix ${folder.slice(0, -1)}` : ''})`);
  }
  const results = await runChecks(planned.filter(({ needs }) => !missing.has(needs)), { root, env, deadline });
  const stopped = results.filter(({ state }) => state === 'stopped');
  if (stopped.length) notRun.push(`${stopped.map(({ check }) => check.name).join(', ')}: stopped, too long for this check; GitHub Actions runs them`);
  const failed = results.filter(({ state }) => state === 'failed');

  for (const { check, output } of failed) error(`${PREFIX} ${check.name} failed. Run it alone: ${check.again}\n${tail(output)}`);
  for (const problem of problems) error(`${PREFIX} ${problem}`);
  for (const line of notRun) log(`${PREFIX} not run: ${line}`);

  const seconds = ((Date.now() - began) / 1000).toFixed(1);
  const passed = results.filter(({ state }) => state === 'passed').map(({ check }) => check.name);
  if (problems.length || (failed.length && blocking)) {
    error(`${PREFIX} ${hook ? 'push refused' : 'failed'} in ${seconds} s.`);
    return 1;
  }
  if (failed.length) log(`${PREFIX} pushed all the same: uncommitted changes may be the cause. GitHub Actions decides.`);
  log(`${PREFIX} ${failed.length ? 'done' : 'passed'} in ${seconds} s: ${['secrets', ...passed].join(', ')}. The tests run in GitHub Actions.`);
  return !hook && missing.size ? 1 : 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
