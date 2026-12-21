#!/usr/bin/env node
// Local verification engine of the common delivery rule (regle-commune-livraison v4).
// Each repository pins its own copy in verify-local.config.mjs (ENGINE_SHA256).
//
//   node scripts/verify-local.mjs pr       [--rev <rev>] [--base <rev>] [--force] [--keep] [--external <check>=<evidence>] [--plan [--json]] [--post-status]
//   node scripts/verify-local.mjs release  [--rev <rev>] [--target <name>]... [--force] [--keep] [--external ...] [--plan [--json]]
//   node scripts/verify-local.mjs status   [--rev <rev>] [--json]
//   node scripts/verify-local.mjs proof-block [--rev <rev>]
//   node scripts/verify-local.mjs hook <remote> [<url>]       (pre-push hook; refs on stdin)
//
// pr / release check the commit <rev> (default HEAD) in an isolated git
// worktree, so work in progress is never checked nor disturbed. The proof is
// keyed by the verified git tree and written to
// $(git rev-parse --git-common-dir)/verify-proofs/<tree>.json, shared by every
// worktree of the clone and never committed. Each check has a fingerprint (its
// command, its input files, Node and the package manager): for verify:pr, a
// check whose fingerprint already passed in any proof is reused instead of run
// again, so a merge of a base that did not touch a check's inputs replays
// nothing for it. verify:release reuses nothing: every release check runs on
// the delivered commit, so a publication never rests on an earlier run.
//
// A check declared perBase picks its work from the diff against the merge
// base (changed files, affected tests, touched journeys): its fingerprint also
// holds the TREE of that merge base, never its commit id, since that diff is a
// function of the two trees alone. A check that reads anything of a commit
// beyond its tree (message, author, date, SHA) is perCommit instead.
//
// pr --base <rev> (a stacked PR verified ahead of time against its parent)
// takes its scope from the merge base of <rev> and the commit instead of
// origin/<main>. Such a run is never the commit's proof: it writes
// <tree>.pr-stacked.<sha>.json beside the proofs (never <tree>.json, nor an
// attempt file), which status, proof-block, the hook, --post-status and the
// deploy guard never read. Its passes only feed the pool of passed
// fingerprints (its failures still open a check on the commit, its passes
// never close one): once the parent is merged and origin/<main> has the parent's
// tree, the default run of the commit (or of its rebase, same tree) finds
// every fingerprint passed, reuses them, and writes the proof. If the base
// tree differs, the perBase fingerprints differ and those checks run.
// --base cannot be combined with --external or --post-status, and needs a
// merge base and `stackedBase: true` in the config: the repository's promise
// that each perBase check diffs from VERIFY_LOCAL_MERGE_BASE (below), not from
// origin/<main>. Without it, a check would do other work than its fingerprint says.
//
// deps.mode 'link' links the main checkout's node_modules when the lockfile
// is the same (workspace links point at the copy); a check with install: true
// (a bundler that refuses links) gets a real deps.install first.
//
// Checks run in the isolated copy with VERIFY_LOCAL_KIND, VERIFY_LOCAL_SHA,
// VERIFY_LOCAL_TREE, VERIFY_LOCAL_ROOT (the main checkout),
// VERIFY_LOCAL_COMMON_DIR (the shared git directory, for caches) and, when
// the merge base is known, VERIFY_LOCAL_MERGE_BASE (the commit the scope is
// taken from, which a check that diffs uses instead of origin/<main>; never
// inherited from the caller) set, with
// TMPDIR in a directory of their own removed with the copy, and without the
// GIT_* variables of a hook nor the variables that narrow what a check runs
// (SCOPE_ENV, plus the config's stripEnv). In a PR, a `when` check runs only
// if its paths changed since origin/<main>, or the --base (a docs-only PR skips
// typecheck in a fresh clone). A release runs every shared check, including ones with `when`: on the main
// commit nothing changed since origin/<main>, and a release proves the
// delivered commit. App-only siteWhen exceptions keep the PR scope. In `when`, `inputs`
// and `exclude`, a glob starting with `!` takes files back; the last glob that
// matches a file decides, as in .gitignore.
//
// A `requires` probe runs in the main checkout with VERIFY_LOCAL_KIND,
// VERIFY_LOCAL_SHA (the verified commit) and VERIFY_LOCAL_MERGE_BASE (when
// known) set, so a probe that depends on the diff can judge the verified
// range rather than the checkout's HEAD.
//
// --plan prints what the run would do with each check (run, reused, out of
// scope, cannot run here) and a time from the past runs of the clone, then
// stops: no isolated copy, no run log entry, no proof.
//
// --external <check>=<evidence> stands in only for a specialised check whose
// probe fails here, and never for one whose `requires` says installHere: true
// (what the probe looks for is an install any machine can do, so a failing
// probe means "install it", not "run it elsewhere"). The evidence is "owner-machine: <host> <note> on <SHA>"
// (a run on the owner's machine), or cites a run whose https:// URL starts
// with one of the config's externalSources (the External CI table, section 13
// of the repository's own delivery rule); any other https:// URL,
// and any http:// URL, is refused. It names the full verified head SHA exactly
// once and no other full SHA, so a squash needs its own evidence. It is stored
// verbatim, listed by name, never reused, and checked again by the deploy
// guard against the same config.
//
// Installs, setup and test runs share the machine-wide lock HEAVY_LOCK (flock).
// Only the fixed Node preflight and site collection can run directly outside
// the queue. Neither starts a configured shell command.
// A step killed by a signal counts as failed.
// Consecutive checks with parallel: true share a single supervised/locked
// step. Each keeps its own receipt, reuse, environment and failure result.
// Non-parallel checks are barriers; dependency installs cannot opt in.
//
// --post-status (pr only, opt-in) then posts the result as a GitHub commit
// status (context verify-local/pr, success or failure, a short description)
// with `gh api` on github.com, for the verified commit only. The checkout must
// be clean and at that commit when the run starts (else usage error, nothing
// runs), still be so when it ends, and github.com must already know the commit
// (push it first; a rerun reuses the passed checks), else nothing is posted.
// Success needs exit 0 and a passed proof; a thrown error posts nothing.
// Only the owner/repo of the origin remote and the SHA are sent; never a host,
// path or user.
//
// Exit codes: 0 passed, 1 failed, 2 incomplete (a required specialised check
// could not run here; see --external), 3 passed but --post-status posted
// nothing, 64 usage or configuration error.

import { execFile, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import {
  appendFileSync,
  closeSync,
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const RULE = 'regle-commune-livraison v4';
// 3: --external is guarded (specialised, probe fails, evidence names the
// commit or tree) and never reused; proofs written before that are ignored.
// 4: each proof and run log entry names the sha256 of the engine that wrote
// it; a deploy needs it to equal ENGINE_SHA256 of the config at HEAD.
export const PROOF_FORMAT_VERSION = 4;
export const ENGINE_VERSION = 1;
/** The sha256 of this engine file's own bytes, as it runs. */
export const ENGINE_FILE_SHA256 = createHash('sha256').update(readFileSync(fileURLToPath(import.meta.url))).digest('hex');
export const CONFIG_FILE = 'verify-local.config.mjs';
export const PROOFS_DIR = 'verify-proofs';
const PREFIX = '[verify-local]';
const MAX_PROOF_FILES = 300;

// Variables that pin git to one repository; a check that creates its own
// repositories (hook tests) or runs in another worktree must not inherit them.
const GIT_ENV_KEYS = [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_COMMON_DIR',
  'GIT_PREFIX',
  'GIT_NAMESPACE',
  'GIT_QUARANTINE_PATH',
];

export function cleanGitEnv(env = process.env) {
  const result = { ...env };
  for (const key of GIT_ENV_KEYS) delete result[key];
  return result;
}

class UsageError extends Error {}

// ---------------------------------------------------------------- git

export function createGit(cwd, env = cleanGitEnv()) {
  const run = (args, { input, allowFailure = false, maxBuffer = 256 * 1024 * 1024 } = {}) => {
    const result = spawnSync('git', args, { cwd, env, input, encoding: 'utf8', maxBuffer });
    const ok = !result.error && result.status === 0;
    if (!ok && !allowFailure) {
      const detail = result.error ? result.error.message : (result.stderr || '').trim();
      throw new Error(`git ${args.join(' ')} failed: ${detail}`);
    }
    return ok ? result.stdout.replace(/\n+$/, '') : null;
  };
  return run;
}

function resolveRepository(cwd, env) {
  const git = createGit(cwd, env);
  const root = git(['rev-parse', '--show-toplevel']);
  const rootGit = createGit(root, env);
  const commonDir = path.resolve(root, rootGit(['rev-parse', '--git-common-dir']));
  return { root, commonDir, git: rootGit };
}

// ---------------------------------------------------------------- config

/** Load verify-local.config.mjs as committed at <rev>, so the checks match the commit. */
export async function loadConfig(git, rev, { scratchDir } = {}) {
  const source = git(['show', `${rev}:${CONFIG_FILE}`], { allowFailure: true });
  if (source === null) {
    throw new UsageError(`${CONFIG_FILE} is missing at ${rev}.`);
  }
  const digest = createHash('sha256').update(source).digest('hex').slice(0, 16);
  const dir = scratchDir ?? path.join(git(['rev-parse', '--path-format=absolute', '--git-common-dir']), 'verify-local');
  const file = path.join(dir, `config-${digest}.mjs`);
  if (!existsSync(file)) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, source);
  }
  const loaded = (await import(pathToFileURL(file).href)).default;
  return normaliseConfig(loaded);
}

export function normaliseConfig(raw) {
  if (!raw || typeof raw !== 'object') throw new UsageError(`${CONFIG_FILE} must export a default object.`);
  const checks = (raw.checks ?? []).map((check) => {
    if (!check.name || !check.command) throw new UsageError('every check needs a name and a command.');
    const kinds = check.kinds ?? ['pr', 'release'];
    for (const kind of kinds) {
      if (kind !== 'pr' && kind !== 'release') throw new UsageError(`check ${check.name}: unknown kind ${kind}.`);
    }
    return {
      name: check.name,
      command: check.command,
      kinds,
      inputs: check.inputs ?? null,
      exclude: check.exclude ?? [],
      when: check.when ?? null,
      releaseAlways: Boolean(check.releaseAlways),
      siteWhen: check.siteWhen === true,
      targets: check.targets ?? null,
      perCommit: Boolean(check.perCommit),
      perBase: Boolean(check.perBase),
      specialised: Boolean(check.specialised),
      requires: check.requires ?? null,
      install: Boolean(check.install),
      parallel: check.parallel === true,
      shareBuild: check.shareBuild === true,
      e2eShards: check.e2eShards,
      env: check.env ?? {},
    };
  });
  // https:// URL prefixes of the external CI runs --external may cite, one per
  // workflow of the External CI table (none by default: owner-machine only).
  const externalSources = raw.externalSources ?? [];
  if (!Array.isArray(externalSources)) throw new UsageError('externalSources must be a list of https:// URL prefixes.');
  for (const prefix of externalSources) {
    if (typeof prefix !== 'string' || !/^https:\/\/[^\s/]+\/\S*\/$/.test(prefix) || externalUrlIssue(prefix)) {
      throw new UsageError(`externalSources: ${JSON.stringify(prefix)} must be an https:// URL prefix with a path ending in "/" (for example https://github.com/<owner>/<repo>/actions/runs/).`);
    }
  }
  const names = new Set();
  for (const check of checks) {
    if (check.parallel && check.install) throw new UsageError(`check ${check.name}: parallel checks cannot install dependencies.`);
    if (check.shareBuild && (!check.parallel || Object.keys(check.env).length)) {
      throw new UsageError(`check ${check.name}: shareBuild requires a parallel check without environment overrides.`);
    }
    if (check.e2eShards !== undefined && (!Number.isInteger(check.e2eShards) || check.e2eShards < 2 || check.e2eShards > 32
        || check.parallel || check.kinds.length !== 1 || check.kinds[0] !== 'release')) {
      throw new UsageError('e2eShards requires a serial release check and 2 to 32 shards.');
    }
    if (names.has(check.name)) throw new UsageError(`check ${check.name} is declared twice.`);
    for (const field of ['inputs', 'exclude', 'when']) {
      // A leading `!` has nothing to take back: the list would take no file.
      if (check[field]?.[0]?.startsWith('!')) throw new UsageError(`check ${check.name}: ${field} starts with ${check[field][0]}, which takes back nothing; put a glob that takes files first.`);
    }
    names.add(check.name);
    // A release proof must also prove what a PR proof proves.
    if (check.kinds.includes('pr') && !check.kinds.includes('release')) {
      throw new UsageError(`check ${check.name} runs for pr but not for release; release must include every pr check.`);
    }
  }
  return {
    mainBranch: raw.mainBranch ?? 'main',
    commands: { pr: raw.commands?.pr ?? 'verify:pr', release: raw.commands?.release ?? 'verify:release' },
    deps: {
      mode: raw.deps?.mode ?? 'link',
      lockfile: raw.deps?.lockfile ?? null,
      install: raw.deps?.install ?? null,
      copy: raw.deps?.copy ?? [],
    },
    setup: raw.setup ?? [],
    // The repository's own check scripts (hook installer, lint wrappers…):
    // changing them changes what the checks prove, like the config itself.
    deliveryFiles: raw.deliveryFiles ?? [],
    // Repository variables that narrow what a check runs, stripped like SCOPE_ENV.
    stripEnv: raw.stripEnv ?? [],
    externalSources,
    // Every perBase check takes its diff from VERIFY_LOCAL_MERGE_BASE: pr --base is allowed.
    stackedBase: raw.stackedBase === true,
    checks,
    hook: {
      forbidden: raw.hook?.forbidden ?? DEFAULT_FORBIDDEN,
      allow: raw.hook?.allow ?? [],
      secretAllow: raw.hook?.secretAllow ?? [],
      maxFileBytes: raw.hook?.maxFileBytes ?? 10 * 1024 * 1024,
      checks: raw.hook?.checks ?? [],
    },
  };
}

// ---------------------------------------------------------------- globs

/** Glob to RegExp: `**` crosses directories, `*` and `?` do not, a trailing `/` matches a prefix. */
export function globToRegExp(glob) {
  let pattern = glob.endsWith('/') ? `${glob}**` : glob;
  let out = '';
  for (let i = 0; i < pattern.length; i += 1) {
    const char = pattern[i];
    if (char === '*') {
      if (pattern[i + 1] === '*') {
        const slash = pattern[i + 2] === '/';
        out += slash ? '(?:.*/)?' : '.*';
        i += slash ? 2 : 1;
      } else {
        out += '[^/]*';
      }
    } else if (char === '?') {
      out += '[^/]';
    } else {
      out += char.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp(`^${out}$`);
}

// A fingerprint matches the same configuration globs against every tracked
// path. Keep the compiled patterns for this process, never the matching paths.
const compiledGlobs = new Map();
function compiledGlob(glob) {
  let pattern = compiledGlobs.get(glob);
  if (!pattern) {
    pattern = globToRegExp(glob);
    compiledGlobs.set(glob, pattern);
  }
  return pattern;
}

/**
 * Whether a list of globs takes the file. A glob starting with `!` takes it
 * back, and the last glob that matches decides, as in .gitignore:
 * ['**', '!docs/', 'docs/api.ts'] takes everything but docs/, except docs/api.ts.
 */
export function matchesAny(file, globs) {
  let matched = false;
  for (const glob of globs) {
    const negated = glob.startsWith('!');
    if (negated === matched && compiledGlob(negated ? glob.slice(1) : glob).test(file)) matched = !negated;
  }
  return matched;
}

// ---------------------------------------------------------------- proofs

export function proofsDir(commonDir) {
  return path.join(commonDir, PROOFS_DIR);
}

export function readProof(commonDir, tree, name = `${tree}.json`) {
  const file = path.join(proofsDir(commonDir), name);
  if (!existsSync(file)) return null;
  try {
    const proof = JSON.parse(readFileSync(file, 'utf8'));
    return proof && proof.version === PROOF_FORMAT_VERSION ? proof : null;
  } catch {
    return null;
  }
}

/**
 * The proof to show for commit <sha> of <tree>: the tree's proof when it was
 * written for <sha>, else a run for <sha> recorded beside it (a PR run kept
 * beside a passed release proof of another commit with the same tree, which
 * stays the tree's proof for a deploy), a passed one first. Without either,
 * the tree's proof as it is, whose SHA then differs from <sha>.
 */
export function readProofFor(commonDir, tree, sha) {
  // Status, the proof block and the hook trust only a proof of this engine,
  // as the deploy guard does.
  const ours = (candidate) => (candidate?.engine === ENGINE_FILE_SHA256 ? candidate : null);
  const proof = ours(readProof(commonDir, tree));
  if (proof?.sha === sha) return proof;
  const beside = ['pr', 'release']
    .map((kind) => ours(readProof(commonDir, tree, attemptName(tree, kind, sha))))
    .filter((attempt) => attempt?.sha === sha && attempt.tree === tree)
    .sort((a, b) => Number(b.result === 'passed') - Number(a.result === 'passed'));
  return beside[0] ?? proof;
}

/** The file of a run kept beside the tree's proof: one per commit and kind. */
export function attemptName(tree, kind, sha) {
  return `${tree}.${kind}-attempt.${sha}.json`;
}

/**
 * The file of a pr --base run of <sha>: never the tree's proof nor an attempt
 * (readProofFor reads neither), only a source of passed fingerprints to reuse.
 */
export function stackedName(tree, sha) {
  return `${tree}.pr-stacked.${sha}.json`;
}

/** The run log of commit <sha>: one JSON line per verify run, appended. */
export function runLogName(sha) {
  return `${sha}.runs.jsonl`;
}

/**
 * The entries of the run log of <sha>, oldest first. A line that cannot be
 * read (torn by a crash, corrupt, or not an entry of <sha>) becomes an
 * `unreadable` entry: it counts as a failure of every check (openChecks).
 */
export function readRunLog(commonDir, sha) {
  const file = path.join(proofsDir(commonDir), runLogName(sha));
  if (!existsSync(file)) return [];
  const entries = [];
  readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
    if (!line.trim()) return;
    let entry = null;
    try {
      entry = JSON.parse(line);
    } catch {
      entry = null;
    }
    const valid = entry && typeof entry === 'object' && entry.sha === sha && typeof entry.kind === 'string'
      && typeof entry.result === 'string' && Array.isArray(entry.checks)
      && entry.checks.every((check) => check && typeof check.name === 'string' && typeof check.result === 'string');
    entries.push(valid ? entry : { kind: 'unreadable', sha, result: 'unreadable', line: index + 1, finishedAt: null, checks: [] });
  });
  // A start entry is dropped once its run ended. One that never ended stands
  // for an interrupted run of each check it selected, and counts as the
  // newest entry (it may have died after any later entry) until a later run
  // sees its process gone and records its end there (closeUnended), so only
  // a run after that clears it.
  const ended = new Set(entries.filter((entry) => entry.runId && entry.result !== 'started').map((entry) => entry.runId));
  const unended = entries.filter((entry) => entry.result === 'started' && !ended.has(entry.runId)).map((entry) => ({
    ...entry,
    result: 'interrupted',
    unended: true,
    finishedAt: entry.startedAt,
    checks: (Array.isArray(entry.selected) ? entry.selected : []).filter((name) => typeof name === 'string').map((name) => ({ name, result: 'interrupted' })),
  }));
  return [...entries.filter((entry) => entry.result !== 'started'), ...unended];
}

/** No verify run lasts this long: an older unended start is over, whatever its pid. */
export const RUN_MAX_MS = 6 * 60 * 60 * 1000;

/**
 * Records, at this point of the log, the end of each run of <sha> that
 * started, never ended and is no longer running (its process on this machine
 * is gone, or it ran elsewhere), as interrupted. A run still running stays
 * unended, so it counts as newer than any run that ends before it.
 */
export function closeUnended(commonDir, sha, at, proofLock = {}) {
  // Under the proof lock, on a fresh read: a run another verifier already
  // closed has an end entry now, so it is never closed twice. Without the
  // lock nothing is closed (the unended start still counts as newest).
  withProofLock(commonDir, () => closeUnendedLocked(commonDir, sha, at), proofLock);
}

function closeUnendedLocked(commonDir, sha, at) {
  let siteOwner;
  for (const entry of readRunLog(commonDir, sha).filter((item) => item.unended)) {
    // This process runs one verify at a time, so its own earlier start is over;
    // past RUN_MAX_MS, a live pid is a recycled one, not the run.
    const running = Number.isInteger(entry.pid) && entry.pid !== process.pid && entry.host === os.hostname()
      && Date.now() - Date.parse(entry.startedAt) < RUN_MAX_MS && processAlive(entry.pid);
    if (running) {
      // Older starts recorded only the selected check names.
      if (entry.kind === 'release' && (entry.targets?.includes('site') || entry.selected?.includes('testerarmy-site'))) {
        siteOwner = entry;
      }
      continue;
    }
    const closed = { ...entry, finishedAt: at, closedBy: 'a later run' };
    delete closed.unended;
    appendRun(commonDir, sha, closed);
  }
  return siteOwner;
}

/** Whether a check result really ran here or came with external evidence (not reused, not out of scope). */
function realResult(check) {
  return check.result !== 'skipped' && !check.reused;
}

/**
 * The open checks of a commit: those whose latest real result in its run
 * log did not pass (failed, killed or unavailable), each with that run. A
 * reused pass, a skip or an out-of-scope check never closes one; only a run
 * that really reruns it and passes. A pass of a pr --base run (`stacked`)
 * never closes one either: its diff may leave out what failed, so only a
 * default run's pass does; its failures still open one. An unreadable line may have held a
 * failure of any check, so it opens every known check (each entry lists the
 * config's checks in `known`; <known> adds the caller's), each until its own
 * real pass. With no known check at all, it stays open as `run-log`.
 */
export function openChecks(log, known = [], engine = ENGINE_FILE_SHA256) {
  const names = new Set(known);
  for (const entry of log) {
    for (const name of Array.isArray(entry.known) ? entry.known : []) if (typeof name === 'string') names.add(name);
    for (const check of entry.checks) names.add(check.name);
  }
  const last = new Map();
  for (const entry of log) {
    if (entry.kind === 'unreadable') {
      const item = { kind: 'unreadable', result: 'unreadable', line: entry.line, finishedAt: null };
      if (!names.size) last.set(RUN_LOG_UNREADABLE, { check: RUN_LOG_UNREADABLE, ...item });
      for (const name of names) last.set(name, { check: name, ...item });
      continue;
    }
    for (const check of entry.checks) {
      // Only a pass logged by <engine> (the pinned one) by a default run
      // closes a check; a result of any engine or run that did not pass
      // still opens it.
      if (!realResult(check) || (check.result === 'passed' && (entry.engine !== engine || entry.stacked))) continue;
      last.set(check.name, { check: check.name, result: check.result, kind: entry.kind, finishedAt: entry.finishedAt });
    }
  }
  return [...last.values()].filter((item) => item.result !== 'passed');
}

/** The open item of an unreadable run log line when no check is known yet. */
export const RUN_LOG_UNREADABLE = 'run-log';

/** "lint (pr failed at <time>), ..." */
function describeOpen(open) {
  return open.map((item) => (item.kind === 'unreadable'
    ? `${item.check} (unreadable run log line ${item.line}, counts as failed)`
    : `${item.check} (${item.kind} ${item.result} at ${item.finishedAt})`)).join(', ');
}

/** The open-check note for status and the hook, or "". */
function openSuffix(open) {
  return open.length ? `; open on this commit: ${describeOpen(open)}` : '';
}

/** The proof lock is taken over after this age; a run waits longer than that. */
export const PROOF_LOCK_STALE_MS = 60000;
export const PROOF_LOCK_WAIT_MS = 90000;

/** A lock token: "<pid> <host> <random>". */
function lockToken() {
  return `${process.pid} ${os.hostname()} ${randomBytes(8).toString('hex')}`;
}

/** Whether process <pid> of this machine is still running. */
function processAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

/**
 * Whether a lock holding <token> is stale. A lock of this machine is stale
 * once its process is gone, and never while it runs (however long it holds
 * it, up to RUN_MAX_MS), so a live holder is never robbed. Another machine's lock, or one
 * whose token cannot be read, is stale after staleMs.
 */
export function lockIsStale(token, mtimeMs, staleMs) {
  const [pid, host] = String(token).split(' ');
  // Past RUN_MAX_MS, a live pid is a recycled one, not the holder.
  if (/^[1-9][0-9]*$/.test(pid ?? '') && host === os.hostname() && Date.now() - mtimeMs < RUN_MAX_MS) return !processAlive(Number(pid));
  return Date.now() - mtimeMs > staleMs;
}

/**
 * Takes over a stale proof lock. One waiter at a time does it, under a
 * takeover lock (created exclusively, itself taken over once stale), and only
 * after reading the lock again there: a waiter never removes a lock other
 * than the stale one it judged. The stale lock is renamed aside (atomic) and
 * checked once more; if it is not the one judged stale, it is put back with
 * link, which never replaces a lock that exists. <onJudged> is a test hook.
 */
export function takeOverStale(lock, staleMs, { onJudged, onGuardJudged } = {}) {
  let seen;
  try {
    seen = readFileSync(lock, 'utf8');
    if (!lockIsStale(seen, statSync(lock).mtimeMs, staleMs)) return;
  } catch {
    return;
  }
  onJudged?.();
  const guard = `${lock}.takeover`;
  try {
    writeFileSync(guard, lockToken(), { flag: 'wx' });
  } catch {
    // A stale guard is removed like a stale lock: renamed aside, checked, and
    // put back if it is not the one judged stale.
    try {
      const seenGuard = readFileSync(guard, 'utf8');
      if (lockIsStale(seenGuard, statSync(guard).mtimeMs, staleMs)) {
        onGuardJudged?.();
        removeIfSame(guard, seenGuard);
      }
    } catch {
      // Gone meanwhile.
    }
    return;
  }
  try {
    let current = null;
    try {
      current = readFileSync(lock, 'utf8');
    } catch {
      return;
    }
    if (current !== seen) return;
    removeIfSame(lock, seen);
  } finally {
    rmSync(guard, { force: true });
  }
}

/** Removes <file> only if it still holds <seen>: renamed aside (atomic), checked, put back with link otherwise. */
function removeIfSame(file, seen) {
  const aside = `${file}.stale.${process.pid}.${randomBytes(4).toString('hex')}`;
  try {
    renameSync(file, aside);
  } catch {
    return;
  }
  let taken = null;
  try {
    taken = readFileSync(aside, 'utf8');
  } catch {
    taken = null;
  }
  if (taken !== seen) {
    try {
      linkSync(aside, file);
    } catch {
      // A new one exists already.
    }
  }
  rmSync(aside, { force: true });
}

/**
 * Runs <fn> holding the short proof lock: a file created exclusively, holding
 * this run's token, so concurrent runs re-read and write the proof state one
 * at a time (no flock needed). A lock older than staleMs is a dead run's and
 * is taken over. Returns { locked: true, value } or, after waitMs (longer than
 * staleMs), { locked: false }.
 */
export function withProofLock(commonDir, fn, { waitMs = PROOF_LOCK_WAIT_MS, staleMs = PROOF_LOCK_STALE_MS } = {}) {
  const dir = proofsDir(commonDir);
  mkdirSync(dir, { recursive: true });
  const lock = path.join(dir, '.proof.lock');
  const token = lockToken();
  const pause = new Int32Array(new SharedArrayBuffer(4));
  const deadline = Date.now() + waitMs;
  for (;;) {
    try {
      writeFileSync(lock, token, { flag: 'wx' });
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    takeOverStale(lock, staleMs);
    if (Date.now() >= deadline) return { locked: false };
    Atomics.wait(pause, 0, 0, 10);
  }
  try {
    return { locked: true, value: fn() };
  } finally {
    try {
      if (readFileSync(lock, 'utf8') === token) rmSync(lock, { force: true });
    } catch {
      // Already gone.
    }
  }
}

/** Appends one entry to the run log of <sha>, on a line of its own. */
function appendRun(commonDir, sha, entry) {
  const file = path.join(proofsDir(commonDir), runLogName(sha));
  let start = '';
  if (existsSync(file)) {
    // A torn last line (a crash mid-append) must not swallow this entry.
    const size = statSync(file).size;
    if (size > 0) {
      const fd = openSync(file, 'r');
      const last = Buffer.alloc(1);
      try {
        readSync(fd, last, 0, 1, size - 1);
      } finally {
        closeSync(fd);
      }
      if (last.toString() !== '\n') start = '\n';
    }
  }
  // Every entry names the engine that wrote it.
  appendFileSync(file, `${start}${JSON.stringify({ ...entry, engine: ENGINE_FILE_SHA256 })}\n`);
}

/** The format version of the proof file of a tree, whatever it is, or null. */
function proofFileVersion(commonDir, tree) {
  const file = path.join(proofsDir(commonDir), `${tree}.json`);
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, 'utf8'))?.version ?? 'unknown';
  } catch {
    return 'unreadable';
  }
}

function listProofs(commonDir) {
  const dir = proofsDir(commonDir);
  if (!existsSync(dir)) return [];
  const proofs = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    try {
      const proof = JSON.parse(readFileSync(path.join(dir, name), 'utf8'));
      // Results are never reused across an engine change.
      if (proof && proof.version === PROOF_FORMAT_VERSION && proof.engine === ENGINE_FILE_SHA256) proofs.push(proof);
    } catch {
      // A torn or foreign file is ignored, never trusted.
    }
  }
  return proofs;
}

export function writeProof(commonDir, proof, name = `${proof.tree}.json`) {
  const dir = proofsDir(commonDir);
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  const temporary = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(proof, null, 2)}\n`);
  renameSync(temporary, file);
  pruneProofs(dir);
  return file;
}

function pruneProofs(dir) {
  const files = readdirSync(dir)
    .filter((name) => name.endsWith('.json') || name.endsWith('.runs.jsonl'))
    .map((name) => ({ name, mtime: statSync(path.join(dir, name)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
  for (const { name } of files.slice(MAX_PROOF_FILES)) rmSync(path.join(dir, name), { force: true });
}

/** A passed result for this fingerprint in any proof of the clone. */
function findReusable(proofs, fingerprint) {
  const objectId = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
  for (const proof of proofs) {
    if (!Array.isArray(proof.checks)) continue;
    for (const check of proof.checks) {
      // External evidence names one commit: it is never carried to another proof.
      if (check?.fingerprint !== fingerprint || check.result !== 'passed' || check.external) continue;
      // An intermediate reuse must keep the original timestamp with its
      // revision. Never fill gaps in that record from a different run.
      if (Boolean(check.reused) !== Boolean(check.reusedFrom)) continue;
      const source = check.reused ? check.reusedFrom : proof;
      if (!objectId.test(source.sha) || !objectId.test(source.tree) ||
          typeof source.finishedAt !== 'string' || !Number.isFinite(Date.parse(source.finishedAt))) continue;
      return { sha: source.sha, tree: source.tree, finishedAt: source.finishedAt };
    }
  }
  return null;
}

// Prefer the verified commit's own proof to an older matching input
// encountered first in directory order. A fully warm PR then avoids
// reading the rest of the clone's proofs. Check every fingerprint either way.
function proofLookup(commonDir, tree, sha) {
  const own = readProofFor(commonDir, tree, sha);
  const first = own?.sha === sha && own.tree === tree && own.result === 'passed' ? [own] : [];
  let others;
  return fingerprint => findReusable(first, fingerprint) ?? findReusable(others ??= listProofs(commonDir), fingerprint);
}

// ---------------------------------------------------------------- fingerprints

function packageManagerOf(git, rev, config, env, shell = posixShell(env)) {
  const manifest = git(['show', `${rev}:package.json`], { allowFailure: true });
  let field = null;
  try {
    field = manifest ? JSON.parse(manifest).packageManager ?? null : null;
  } catch {
    field = null;
  }
  if (field) return field;
  // No pinned version: record the one installed.
  const name = config.deps.lockfile === 'pnpm-lock.yaml' ? 'pnpm' : config.deps.lockfile === 'yarn.lock' ? 'yarn' : 'npm';
  return new Promise((resolve) => {
    const child = execFile(shell, ['-c', `${name} --version`], { env, encoding: 'utf8' }, (error, stdout) => {
      resolve(error ? null : `${name}@${stdout.trim()}`);
    });
    child.stdin?.end();
  });
}

export function checkFingerprint({ check, files, tree, sha, environment, baseTree = null }) {
  const hash = createHash('sha256');
  hash.update(JSON.stringify({ engine: ENGINE_VERSION, engineSha256: ENGINE_FILE_SHA256, name: check.name, command: check.command, env: check.env, environment }));
  if (check.e2eShards) hash.update('shards=' + check.e2eShards);
  if (check.shareBuild) hash.update('shareBuild');
  if (check.perCommit) hash.update(`\ncommit ${sha}`);
  // A check that picks its work from the diff against the base (affected
  // packages, changed files) is reused only against a merge base with the
  // same tree: the diff depends on the two trees, not on commit ids.
  if (check.perBase) hash.update(`\nbase-tree ${baseTree ?? 'none'}`);
  if (!check.inputs && check.exclude.length === 0) {
    hash.update(`\ntree ${tree}`);
  } else {
    const include = check.inputs ?? ['**'];
    for (const entry of files) {
      if (matchesAny(entry.path, include) && !matchesAny(entry.path, check.exclude)) {
        hash.update(`\n${entry.mode} ${entry.object} ${entry.path}`);
      }
    }
  }
  return hash.digest('hex');
}

function listTreeFiles(git, sha) {
  const output = git(['ls-tree', '-r', '--full-tree', '-z', sha]);
  return output
    .split('\0')
    .filter(Boolean)
    .map((line) => {
      const tab = line.indexOf('\t');
      const [mode, , object] = line.slice(0, tab).split(' ');
      return { mode, object, path: line.slice(tab + 1) };
    });
}

// ---------------------------------------------------------------- base and scope

function resolveBase(git, config, rev = null) {
  if (rev !== null) {
    // pr --base: a stacked run, never the commit's proof.
    const sha = git(['rev-parse', '--verify', '--quiet', `${rev}^{commit}`], { allowFailure: true });
    if (!sha) throw new UsageError(`--base ${rev}: no such commit.`);
    return { ref: rev, sha, stacked: true };
  }
  const ref = `origin/${config.mainBranch}`;
  const sha = git(['rev-parse', '--verify', '--quiet', `refs/remotes/${ref}^{commit}`], { allowFailure: true });
  return sha ? { ref, sha } : { ref, sha: null };
}

function changedFiles(git, base, sha) {
  if (!base.sha) return null;
  const mergeBase = git(['merge-base', base.sha, sha], { allowFailure: true });
  if (!mergeBase) return null;
  const output = git(['diff', '--name-only', '-z', '--no-renames', mergeBase, sha]);
  return { mergeBase, files: output.split('\0').filter(Boolean) };
}

// ---------------------------------------------------------------- isolated worktree

// Heavy steps (installs, builds, test suites) of every verify run on a machine
// take one machine-wide lock. Only bounded Mac jobs may share it (below).
// VERIFY_LOCAL_HEAVY_LOCK moves the lock file (tests); a step already under
// the lock (the engine's own tests) runs its nested steps without retaking it.
export const HEAVY_LOCK = '/tmp/fleet-verify-heavy.lock';
const HEAVY_LOCK_HELD = 'VERIFY_LOCAL_HEAVY_LOCK_HELD';
const probes = new Map();

/** Whether `program args` runs and exits 0 here, cached per PATH. */
function probeCommand(program, args, env) {
  const key = `${program}\0${env.PATH ?? ''}`;
  if (!probes.has(key)) {
    const probe = spawnSync(program, args, { env, stdio: 'ignore' });
    probes.set(key, !probe.error && probe.status === 0);
  }
  return probes.get(key);
}

const posixShells = new Map();

/**
 * The POSIX shell that runs config commands, which use sh syntax (`VAR=x cmd`,
 * `${VAR:-default}`, `>/dev/null`): /bin/sh, except on Windows, which has
 * none: there it is the sh of the Git for Windows install whose git.exe is on
 * PATH (git is required anyway), or null when there is none. Nothing comes
 * from the environment but PATH: no shell override, no GIT_* variable, no
 * bare `sh`. Only absolute PATH entries count, and a Git root inside one of
 * <repoDirs> (the repository's own directories, see repositoryDirs) is
 * refused, so a PR cannot ship its own "Git". These location rules are the
 * control; probeShell before any step is only a speed bump.
 */
export function posixShell(env = process.env, platform = process.platform, { repoDirs = [], run = spawnSync } = {}) {
  if (platform !== 'win32') return '/bin/sh';
  const pathKey = Object.keys(env).find((key) => key.toUpperCase() === 'PATH');
  const searchPath = pathKey ? env[pathKey] : '';
  const key = JSON.stringify([searchPath, repoDirs]);
  if (run !== spawnSync) return gitForWindowsShell(searchPath, repoDirs, run);
  if (!posixShells.has(key)) posixShells.set(key, gitForWindowsShell(searchPath, repoDirs, run));
  return posixShells.get(key);
}

/**
 * Whether a PATH entry is absolute. On Windows: a drive path (C:\x) or a UNC
 * path (\\server\share), never a relative one (cmd, .\cmd), a drive-relative
 * one (C:x) or a rooted one (\x). Elsewhere (tests of the Windows path): /x.
 */
export function absolutePathEntry(entry, platform = process.platform) {
  if (platform === 'win32') return /^[A-Za-z]:[\\/]/.test(entry) || /^[\\/]{2}[^\\/]/.test(entry);
  return path.posix.isAbsolute(entry);
}

/** The directories of the repository at <root>: its top level, every worktree, the git dir and the common dir. */
export function repositoryDirs(git, root, commonDir) {
  const dirs = [root, commonDir, path.dirname(path.resolve(commonDir))];
  try {
    dirs.push(git(['rev-parse', '--absolute-git-dir']));
  } catch {
    // Not a repository: nothing more to add.
  }
  try {
    for (const line of git(['worktree', 'list', '--porcelain']).split('\n')) {
      if (line.startsWith('worktree ')) dirs.push(line.slice('worktree '.length));
    }
  } catch {
    // No worktree list: the dirs above remain.
  }
  return [...new Set(dirs.filter(Boolean))];
}

/**
 * The real path of <file> (realpathSync.native, without a \\?\ or \\?\UNC\
 * prefix), or null when it does not exist.
 */
function realPath(file) {
  try {
    return windowsLocalPath(realpathSync.native(file));
  } catch {
    return null;
  }
}

/**
 * <file> without a \\?\ or \\?\UNC\ prefix, and with a local admin share
 * (\\localhost\c$\x, \\127.0.0.1\c$\x, \\<this host>\c$\x, \\.\c:\x) spelt as the
 * drive path it names (c:\x), so both spellings compare equal.
 */
export function windowsLocalPath(file) {
  const plain = String(file).replace(/^\\\\\?\\UNC\\/i, '\\\\').replace(/^\\\\\?\\/, '');
  const hosts = ['localhost', '127.0.0.1', '[::1]', os.hostname()].map((host) => host.replace(/[.[\]]/g, '\\$&')).join('|');
  return plain
    .replace(new RegExp(`^[\\\\/]{2}(?:${hosts})[\\\\/]([A-Za-z])\\$(?=[\\\\/]|$)`, 'i'), '$1:')
    .replace(/^[\\/]{2}\.[\\/]([A-Za-z]:)/, '$1');
}

/** Whether <file>, after realpath, is one of <dirs> or inside one (case-insensitive on Windows). */
function insideAny(file, dirs) {
  const fold = (value) => (process.platform === 'win32' ? value.toLowerCase() : value);
  const real = fold(realPath(file) ?? windowsLocalPath(path.resolve(file)));
  return dirs.some((dir) => {
    const relative = path.relative(fold(realPath(dir) ?? windowsLocalPath(path.resolve(dir))), real);
    return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
  });
}

/**
 * The sh.exe of the standard Git for Windows layout around the first git.exe
 * on <searchPath>: <root>/cmd, <root>/bin or <root>/mingw64/bin holds git.exe,
 * its `git --exec-path` (asked with no GIT_* variable) is
 * <root>/mingw64/libexec/git-core, and <root>/bin/sh.exe or
 * <root>/usr/bin/sh.exe exists. A PATH entry inside <repoDirs> is dropped,
 * and git.exe, the root, the exec path and sh.exe must all exist and resolve
 * (realpath) outside them. Anything else is null.
 */
function gitForWindowsShell(searchPath, repoDirs, run) {
  const outside = (file) => realPath(file) !== null && !insideAny(file, repoDirs);
  const found = searchPath.split(';').filter((dir) => absolutePathEntry(dir) && !insideAny(dir, repoDirs))
    .map((dir) => path.join(dir, 'git.exe')).find((file) => existsSync(file));
  if (!found || !outside(found)) return null;
  const git = realPath(found);
  const dir = path.dirname(git);
  const parent = path.dirname(dir);
  const root = /^(cmd|bin)$/i.test(path.basename(dir)) && !/^(mingw64|mingw32|clangarm64|ucrt64)$/i.test(path.basename(parent)) ? parent
    : /^bin$/i.test(path.basename(dir)) ? path.dirname(parent) : null;
  if (!root || !outside(root)) return null;
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name)));
  const exec = run(git, ['--exec-path'], { env: { ...env, PATH: searchPath }, encoding: 'utf8' });
  if (exec.error || exec.status !== 0) return null;
  const execPath = exec.stdout.trim();
  if (!execPath || !outside(execPath)) return null;
  const relative = path.relative(realPath(root), realPath(execPath));
  if (!/^(mingw64|mingw32|clangarm64|ucrt64)[\\/]libexec[\\/]git-core$/i.test(relative)) return null;
  const shell = [path.join(root, 'bin', 'sh.exe'), path.join(root, 'usr', 'bin', 'sh.exe')].find((file) => existsSync(file));
  return shell && outside(shell) ? shell : null;
}

/** A random integer in [min, max]. */
function randomInt(min, max) {
  return min + (randomBytes(4).readUInt32BE(0) % (max - min + 1));
}

/**
 * Sanity probe of <shell>, with a shape a fake cannot pattern-match: a script
 * that prints a random token and a random arithmetic result, then exits with
 * a random code (1 to 200), and another that does the same and exits 0. A
 * shell that does not really run its script fails one of them. Returns
 * { ok, detail }.
 */
export function probeShell(shell, env = process.env, execute = spawnSync) {
  if (!shell) return { ok: false, detail: 'no shell found' };
  const run = (code) => {
    const token = randomBytes(8).toString('hex');
    const [a, b, c] = [randomInt(2, 9999), randomInt(2, 9999), randomInt(2, 9999)];
    const exit = code === 0 ? '' : `; exit ${code}`;
    const result = execute(shell, ['-c', `printf '%s %s\\n' ${token} $((${a}*${b}+${c}))${exit}`], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return {
      status: result.error ? 'error' : result.status,
      ok: !result.error && result.status === code && String(result.stdout).trim() === `${token} ${a * b + c}`,
      echoed: String(result.stdout).trim() === `${token} ${a * b + c}`,
    };
  };
  const code = randomInt(1, 200);
  const failing = run(code);
  const passing = run(0);
  const ok = failing.ok && passing.ok;
  const detail = ok
    ? 'random token, sum and exit code as asked'
    : `refused: exits ${failing.status}/${passing.status} for ${code}/0, answer ${failing.echoed && passing.echoed ? 'right' : 'wrong'}`;
  return { ok, detail };
}

/** The sha256 of a file, or null when it cannot be read (a bare command name). */
function fileHash(file) {
  try {
    return createHash('sha256').update(readFileSync(file)).digest('hex');
  } catch {
    return null;
  }
}

/** Whether the util-linux `flock` command exists here (macOS has none by default). */
export function hasFlock(env = process.env) {
  return probeCommand('flock', ['--version'], env);
}

/** Whether `setpriv --pdeathsig` works here (Linux util-linux only). */
export function hasPdeathsig(env = process.env) {
  return probeCommand('setpriv', ['--pdeathsig', 'KILL', 'true'], env);
}

function plainScript(cwd, script, command) {
  try {
    const { scripts } = JSON.parse(readFileSync(path.join(cwd, 'package.json'), 'utf8'));
    return scripts[script] === command && !scripts['pre' + script] && !scripts['post' + script];
  } catch { return false; }
}

// Classify in the verified copy, using the gate's own diff and selector. The
// original npm command still runs, including its readiness and result checks.
function gateLane(mode, cwd, env) {
  if (env.VERIFY_LOCAL_KIND !== 'pr' || env.E2E_WEB_PORT !== undefined || env.E2E_WEB_CDP_ENDPOINT !== undefined ||
      (env.E2E_WORKERS !== undefined && !/^(?:[1-9]|1[0-2])$/.test(env.E2E_WORKERS))) return null;
  if (!plainScript(cwd, 'test:e2e:' + mode, 'node tools/e2e/pr-gate.mjs ' + mode)) return null;
  const plan = spawnSync(process.execPath, ['tools/e2e/pr-gate.mjs', 'lane', mode], {
    cwd, env, encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'],
  });
  const lane = plan.status === 0 && plan.stdout.trim();
  return lane === 'quick' || lane === 'browser' ? lane : null;
}

function canShare(cwd, env, platform, cores = os.availableParallelism(), ram = os.totalmem()) {
  return platform === 'darwin' && cores >= 16 && ram >= 64 * 2 ** 30 &&
    ['', '0', 'false'].includes(env.CI ?? '') && env.VERIFY_LOCAL_SERIAL !== '1' &&
    !env.VERIFY_LOCAL_HEAVY_LOCK && !env[HEAVY_LOCK_HELD] && /^[0-9a-f]{16}$/.test(env.VERIFY_LOCAL_RUN_ID) &&
    env.TMPDIR === cwd + '.tmp' && env.VERIFY_LOCAL_ROOT && cwd !== env.VERIFY_LOCAL_ROOT;
}

// Keep full parallelism when alone. This hint can race a browser exiting;
// the bounded run still needs the build slot and a fresh pressure sample.
function alongsideBrowser(cwd, env, platform) {
  return env.VERIFY_LOCAL_KIND === 'pr' && canShare(cwd, env, platform)
    && ['browser', 'site'].some(role => holdsBrowserSlot(HEAVY_LOCK + '.noctalia-role-' + role, env));
}

const JEST_CHANGED = 'npm run test:changed -- --watchman=false --filter=./scripts/verified-jest-filter.cjs';
const PR_GATE = /^npm run test:e2e:(parcours|smoke)$/;

// Fail closed on new commands, non-isolated copies, custom ports and budgets.
export function macLane(command, cwd, env, platform, cores, ram) {
  if (!canShare(cwd, env, platform, cores, ram)) return null;
  if (command === 'npm run test:testerarmy:typecheck' &&
      plainScript(cwd, 'test:testerarmy:typecheck', 'npm run typecheck --prefix tools/e2e') &&
      plainScript(path.join(cwd, 'tools/e2e'), 'typecheck', 'node ./node_modules/typescript/bin/tsc --noEmit')) return 'quick';
  const gate = PR_GATE.exec(command);
  if (gate) return gateLane(gate[1], cwd, env);
  if (command === "npm run docs:build && npm run docs:check && npm run test:file -- scripts/verify-local-config.test.js -t 'scopes the site check to every script the site build and check load'" &&
      plainScript(cwd, 'docs:build', 'node ./scripts/docs-build.js') &&
      plainScript(cwd, 'docs:check', 'node ./scripts/docs-check.js') &&
      plainScript(cwd, 'test:file', 'jest --runTestsByPath --runInBand --silent')) return 'build';
  if (/^npm run test:testerarmy:site -- run --shard [1-4]\/4$/.test(command) &&
      env.E2E_SITE_SHARDS === '4' && /^[0-9a-f]{32}$/.test(env.E2E_CAMPAIGN_ID) &&
      /^[1-4]$/.test(env.E2E_WORKERS) && env.E2E_WEB_PORT === undefined && env.E2E_WEB_CDP_ENDPOINT === undefined &&
      plainScript(cwd, 'test:testerarmy:site', 'node tools/e2e/run.mjs site web')) return 'site';
  return null;
}

// Sample actual idle CPU time, not the load average left by a previous build.
export function hasHeadroom(before, after, pressure, required = 6) {
  if (pressure !== '1' || before.length < 16 || after.length !== before.length) return false;
  let total = 0, idle = 0;
  for (const [i, cpu] of after.entries()) {
    for (const key of ['user', 'nice', 'sys', 'irq', 'idle']) {
      const delta = cpu.times[key] - before[i].times[key];
      if (!Number.isFinite(delta) || delta < 0) return false;
      total += delta;
      if (key === 'idle') idle += delta;
    }
  }
  return total > 0 && idle * after.length >= required * total;
}

const MAC_PROBE = `
const { cpus } = require('node:os');
const before = cpus();
Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150);
const after = cpus();
const pressure = require('node:child_process').spawnSync('/usr/sbin/sysctl',
  ['-n', 'kern.memorystatus_vm_pressure_level'], { encoding: 'utf8', timeout: 1500 });
const ready = ${hasHeadroom};
const level = pressure.stdout?.trim();
if (pressure.status !== 0 || !ready(before, after, level, 0)) process.exit(1);
process.exit(ready(before, after, level, process.argv[1] === 'quick' ? 2 : 6) ? 0 : 75);
`;

// A role mutex prevents duplicates. Two interchangeable slots let any
// other heavy role start as soon as either finishes, even if a site
// shard arrived first. A quick check only needs its own role mutex.
// Older shared clients take the legacy build or browser file exclusively.
// A new build and the second slot both exclude a legacy build. Both
// browser roles exclude a legacy shard. Admission serializes load checks.
// The supervisor holds all reservations through process group teardown.
export const MAC_HOLDER = `
set -eu
case "$2" in
  build|quick|browser|site) ;;
  *) exit 1 ;;
esac
exec 6>>"$1.noctalia-role-$2"
flock 6
if [ "$2" != quick ]; then
  exec 5>>"$1.noctalia-build"
  if [ "$2" = build ]; then
    flock -s 5
  else
    exec 4>>"$1.noctalia-browser"
    flock -s 4
  fi
  exec 3>>"$1.noctalia-first"
  exec 7>>"$1.noctalia-second"
  while :; do
    flock -n -E 75 3 && break || [ "$?" = 75 ] || exit 1
    if flock -n -E 75 7; then
      flock -s -n -E 75 5 && break || [ "$?" = 75 ] || exit 1
      flock -u 7
    else
      [ "$?" = 75 ] || exit 1
    fi
    sleep 0.1
  done
fi
exec 8>>"$1.noctalia-admit"
exec 9>>"$1"
owner="\${5:-}"
while :; do
  flock 8
  flock -s 9
  status=0
  "$3" -e "$4" "$2" || status=$?
  if [ "$status" = 75 ]; then
    # A busy CPU sample forbids joining another job. When alone we can
    # start now; each later arrival must pass its own fresh sample.
    flock -u 9
    flock -n -E 75 9 || {
      [ "$?" = 75 ] || exit 1
      flock -u 8
      sleep 0.5
      continue
    }
    flock -s 9
    echo "[verify-local] Mac: starting alone after a busy CPU sample." >&2
  elif [ "$status" != 0 ]; then
    flock -u 9
    flock 9
    owner=''
    echo "[verify-local] Mac: exclusive fleet lock (pressure or unavailable sample)." >&2
    break
  fi
  echo "[verify-local] Mac: shared fleet lock ($2)." >&2
  break
done
exec 8>&-
if [ -n "$owner" ]; then
  exec 8<"$owner"
  flock 8
fi
echo locked
exec cat >/dev/null
`;

/**
 * Supervisor of one step (run by node, argv[1] = JSON [graceMs, lock,
 * program, ...args], lock null for none). With a lock, it first starts a
 * holder, a locking process that waits for the supervisor's
 * pipe to close, in a process group of its own: the step's processes never
 * get the lock's file descriptor, no signal sent to the step group or to the
 * terminal reaches the holder, and the supervisor frees the lock only after
 * the step group is stopped (it kills the holder, and its pipe closes if the
 * supervisor itself dies). Then it starts the step as the leader of its own
 * process group and
 * holds fd 3, a pipe whose other end only this engine holds. The kernel
 * closes that end when the engine exits, however it dies (SIGKILL, OOM), and
 * the supervisor then stops the whole group: SIGTERM, so the step's traps and
 * teardown run (including the stop of a server it started in another
 * session), then SIGKILL to whatever is left once the group is empty or after
 * graceMs. When the step's leader exits, the supervisor stops what it left in
 * the group the same way, then exits with the step's status (128 + n for a
 * signal). INT and TERM are passed on to the group, and HUP and QUIT as TERM. A process that left
 * the group (setsid) is stopped only by the step's own teardown.
 */
export const STEP_SUPERVISOR = `
const { spawn } = require('node:child_process');
const { rmSync, writeSync } = require('node:fs');
const net = require('node:net');
const { constants } = require('node:os');
const [grace, lock, engine, copy, program, ...args] = JSON.parse(process.argv[1]);
let group = null;
let holder = null;
let engineGone = false;
const engineAlive = () => { try { process.kill(engine, 0); return true; } catch (error) { return error.code === 'EPERM'; } };
// Frees the lock (if held), then exits. If the engine died, removes its
// isolated copy first: nobody else will.
const leave = (status) => {
  if (copy.length && (engineGone || !engineAlive())) for (const dir of copy) try { rmSync(dir, { recursive: true, force: true }); } catch {}
  if (!holder || holder.exitCode !== null || holder.signalCode !== null) process.exit(status);
  holder.on('exit', () => process.exit(status));
  try { process.kill(-holder.pid, 'SIGKILL'); } catch { process.exit(status); }
};
let forwarded = false;
let stopping = null;
const signalGroup = (signal) => { if (!group) return false; try { process.kill(-group, signal); return true; } catch { return false; } };
const groupAlive = () => signalGroup(0);
// TERM first, so traps and teardown run (a step may stop a server it started
// in another session), then KILL whatever is left once the group is empty or
// the grace period is over.
const stop = (term, done) => {
  if (stopping) return;
  stopping = done;
  if (term) signalGroup('SIGTERM');
  const deadline = Date.now() + grace;
  const poll = () => {
    if (!groupAlive() || Date.now() >= deadline) { signalGroup('SIGKILL'); stopping(); return; }
    setTimeout(poll, 50);
  };
  poll();
};
const lifeline = new net.Socket({ fd: 3, readable: true, writable: false });
lifeline.on('data', () => {});
const orphaned = () => { engineGone = true; stop(!forwarded, () => leave(137)); };
lifeline.on('end', orphaned);
lifeline.on('error', orphaned);
// HUP (a closed terminal) and QUIT (Ctrl-\\) go on as TERM, the signal step
// teardowns handle; the supervisor itself stays until the group is stopped.
// A signal before the step started (still waiting for the lock) ends the run.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGQUIT']) {
  process.on(signal, () => {
    forwarded = true;
    if (!group) { stopping = () => {}; leave(128 + constants.signals[signal]); return; }
    signalGroup(signal === 'SIGINT' ? 'SIGINT' : 'SIGTERM');
  });
}
const start = () => {
  if (stopping) return;
  const child = spawn(program, args, { stdio: 'inherit', detached: true });
  group = child.pid;
  child.on('error', (error) => { process.stderr.write(String(error.message) + '\\n'); leave(127); });
  child.on('exit', (code, signal) => {
    const status = signal ? 128 + (constants.signals[signal] ?? 1) : (code ?? 1);
    stop(true, () => leave(status));
  });
};
if (lock === null) start();
else {
  const requested = Date.now();
  const [bin, ...argv] = typeof lock === 'string'
    ? ['flock', '-o', lock, '/bin/sh', '-c', 'echo locked; exec cat >/dev/null']
    : ['/bin/sh', '-c', lock.script, 'mac-lock', lock.path, lock.lane, process.execPath, lock.probe, lock.owner];
  holder = spawn(bin, argv, { stdio: ['pipe', 'pipe', 'inherit'], detached: true });
  holder.on('error', (error) => { process.stderr.write(String(error.message) + '\\n'); process.exit(127); });
  let said = '';
  holder.stdout.on('data', data => {
    said += data;
    if (said.includes('locked\\n') && !group) {
      const elapsed = Math.max(0, Date.now() - requested);
      // Separate from the engine lifeline (fd 3) and never passed to the step.
      // A closed timing pipe must not interfere with orphan cleanup.
      try { writeSync(4, String(elapsed)); } catch {}
      if (elapsed >= 100) process.stderr.write('[verify-local] heavy lock acquired after ' + elapsed + ' ms.\\n');
      start();
    }
  });
  holder.on('exit', (code, signal) => {
    // The holder ended before the step started: the lock could not be taken.
    if (!group && !stopping) { process.stderr.write('could not take the lock ' + (lock.path ?? lock) + '\\n'); process.exit(1); }
  });
}
`;

/**
 * Milliseconds a step's group gets between SIGTERM and SIGKILL:
 * VERIFY_LOCAL_STEP_GRACE_MS, clamped to 1 s to 30 s, else 5 s. The floor
 * keeps a step's teardown (a server in another session) from being skipped.
 */
export const STEP_GRACE_MS = 5000;

export function stepGrace(env) {
  const raw = env.VERIFY_LOCAL_STEP_GRACE_MS;
  const value = raw === undefined || String(raw).trim() === '' ? NaN : Number(raw);
  return Number.isFinite(value) && value >= 0 ? Math.min(Math.max(value, 1000), 30000) : STEP_GRACE_MS;
}

/** Runs [program, ...args] as a supervised process group tied to this engine. */
function supervised(lock, program, args, { cwd, env }) {
  const copy = currentCopy ? copyPaths(currentCopy) : [];
  return spawnSync(process.execPath, ['-e', STEP_SUPERVISOR, JSON.stringify([stepGrace(env), lock, process.pid, copy, program, ...args])], {
    cwd,
    env,
    stdio: ['inherit', 'inherit', 'inherit', 'pipe', lock ? 'pipe' : 'ignore'],
  });
}

export function runShell(command, {
  cwd, env, log, shell = posixShell(env), platform = process.platform,
  execute = spawnSync, flock = hasFlock, supervise = supervised, boundedBatch = false, browsing = alongsideBrowser,
}) {
  const sharedJest = command === JEST_CHANGED && env.JEST_CHANGED_SINCE === '' &&
    browsing(cwd, env, platform) && plainScript(cwd, 'test:changed', 'node ./scripts/run-jest-changed.js');
  if (sharedJest) command += ' --maxWorkers=3';
  log(`${PREFIX} $ ${command}`);
  const lock = env.VERIFY_LOCAL_HEAVY_LOCK || HEAVY_LOCK;
  const started = Date.now();
  let result;
  if (env[HEAVY_LOCK_HELD] === lock) {
    result = execute(shell, ['-c', command], { cwd, env, stdio: 'inherit' });
  } else if (platform === 'win32') {
    // Windows has no process groups or flock: the step runs in its sh, unsupervised and without the lock.
    log(`${PREFIX} Windows: this step runs without the lock ${lock} and without a supervised process group.`);
    result = execute(shell, ['-c', command], { cwd, env, stdio: 'inherit' });
  } else if (!flock(env)) {
    log(`${PREFIX} flock is not installed here: this step runs without the lock ${lock}.`);
    result = supervise(null, shell, ['-c', command], { cwd, env });
  } else {
    const lane = sharedJest || boundedBatch ? 'build' : macLane(command, cwd, env, platform);
    const free = execute('flock', [...(lane ? ['-s'] : []), '--nonblock', lock, 'true'], { env, stdio: 'ignore' });
    if (free.error || free.status !== 0) log(`${PREFIX} waiting for lock ${lock} (another heavy check runs on this machine)...`);
    const owner = lane === 'browser' && env.VERIFY_LOCAL_KIND === 'pr' ? cwd + '.owner' : '';
    const reservation = lane ? { path: lock, lane, owner, script: MAC_HOLDER, probe: MAC_PROBE } : lock;
    const stepEnv = { ...env, [HEAVY_LOCK_HELD]: lock };
    if (PR_GATE.test(command)) stepEnv.VERIFY_LOCAL_PR_GATE = lane ?? 'exclusive';
    result = supervise(reservation, shell, ['-c', command], { cwd, env: stepEnv });
  }
  const lockWaitMs = Number(result.output?.[4] ?? 0);
  return { ...stepResult(result, started, log), lockWaitMs };
}

function stepResult(result, started, log) {
  // A step killed by a signal (directly, or through flock as 128 + signal) failed.
  const killed = result.signal ?? (result.status > 128 ? `signal ${result.status - 128}` : null);
  if (killed) log(`${PREFIX} the step was killed (${killed}): it counts as failed.`);
  const status = result.error || result.signal ? 1 : (result.status ?? 1);
  return { status: status === 0 && killed ? 1 : status, durationMs: Date.now() - started, killed };
}

// A PR browser holder locks its existing owner file until teardown. Check
// the descriptor without creating the file: it may disappear at any time.
// Missing or inconclusive signals keep the regular priority policy.
export function holdsBrowserSlot(file, env) {
  let fd;
  try { fd = openSync(file, 'r'); } catch { return false; }
  try {
    return spawnSync('flock', ['-s', '-n', '-E', '75', '3'], {
      env, stdio: ['ignore', 'ignore', 'ignore', fd],
    }).status === 75;
  } finally { closeSync(fd); }
}

// Preserve the two-minute priority budget for competing work. An eligible
// site job can request admission once every live PR is running a browser.
export function releaseTurn(kind, env, log, budgetMs = 120_000) {
  const nested = env[HEAVY_LOCK_HELD] === (env.VERIFY_LOCAL_HEAVY_LOCK || HEAVY_LOCK);
  return (cwd, lane) => {
    if (kind !== 'release' || nested || budgetMs <= 0) return;
    const base = path.dirname(cwd);
    const started = performance.now();
    const waiting = readdirSync(base, { withFileTypes: true })
      .filter(entry => entry.isFile() && entry.name.endsWith('.owner')).map(entry => path.join(base, entry.name));
    const active = file => {
      try {
        const [pid, host, , tag] = readFileSync(file, 'utf8').split(' ');
        return tag === 'pr' && host === os.hostname() && /^[1-9][0-9]*$/.test(pid)
          && Date.now() - statSync(file).mtimeMs < RUN_MAX_MS && processAlive(Number(pid))
          && !((lane === 'build' || lane === 'site') && holdsBrowserSlot(file, env));
      } catch { return false; } // The copy finished or is unreadable. flock still applies.
    };
    if (!waiting.some(active)) return;
    log(PREFIX + ' yielding to a PR before requesting the heavy lock.');
    const pause = new Int32Array(new SharedArrayBuffer(4));
    while (waiting.some(active) && performance.now() - started < budgetMs) {
      Atomics.wait(pause, 0, 0, Math.min(100, budgetMs - (performance.now() - started)));
    }
    const elapsed = Math.round(performance.now() - started);
    budgetMs -= elapsed;
    log(PREFIX + ' yielded ' + elapsed + ' ms outside the heavy lock.');
    return elapsed;
  };
}

// Check the node on PATH just as the subsequent shell steps do. Only the
// two fixed invocations can overlap another run, in their original order.
// Windows and nested runs already run without acquiring another lock.
const RUNTIME_STEPS = [['scripts/check-node-runtime.mjs'], ['--test', 'scripts/check-node-runtime.test.mjs']];
const RUNTIME_COMMAND = RUNTIME_STEPS.map(args => 'node ' + args.join(' ')).join(' && ');

function directRuntime(check, { env, platform = process.platform }) {
  return check.name === 'node-runtime' && check.command === RUNTIME_COMMAND
    && !check.install && !check.parallel && !check.e2eShards && !Object.keys(check.env ?? {}).length
    && platform !== 'win32' && env[HEAVY_LOCK_HELD] !== (env.VERIFY_LOCAL_HEAVY_LOCK || HEAVY_LOCK);
}

function checkRuntime({ cwd, env, log, supervise = supervised }) {
  log(PREFIX + ' $ ' + RUNTIME_COMMAND);
  const started = Date.now();
  let result;
  for (const args of RUNTIME_STEPS) {
    result = stepResult(supervise(null, 'node', args, { cwd, env }), started, log);
    if (result.status !== 0) break;
  }
  return result;
}

// The site collector only inventories tests and validates files in this copy.
// Invoke that fixed entry point directly after the last browser group exits.
// No config command or npm lifecycle hook gets an unlocked shell.
function collectSite({ cwd, env, log, platform = process.platform, execute = spawnSync, supervise = supervised }) {
  const args = ['tools/e2e/run.mjs', 'site', 'web', 'collect'];
  log(PREFIX + ' $ node ' + args.join(' '));
  const started = Date.now();
  const result = platform === 'win32'
    ? execute(process.execPath, args, { cwd, env, stdio: 'inherit' })
    : supervise(null, process.execPath, args, { cwd, env });
  return stepResult(result, started, log);
}

// Two groups of three have their own free ports and evidence, but share
// one exclusive reservation. Keep single-shard admission under pressure, in
// CI, for pinned workers/ports or without the large isolated Mac profile.
function sitePairReady(check, options, env, index, lane) {
  if (lane !== 'site' || check.e2eShards !== 4 || check.env?.E2E_WORKERS !== '4'
      || index % 2 !== 1 || !hasFlock(env)) return false;
  return spawnSync(process.execPath, ['-e', MAC_PROBE, 'site'], {
    cwd: options.cwd, env, stdio: 'ignore', timeout: 2500,
  }).status === 0;
}

// Each group yields to queued PRs and takes the machine lock. The campaign
// still needs its own successful collection before it can earn one proof.
export function runSerial(check, options, giveWay, execute = runShell) {
  if (directRuntime(check, options)) return checkRuntime(options);
  const count = check.e2eShards;
  if (!count) {
    const lane = check.name === 'site' ? macLane(check.command, options.cwd, options.env, options.platform ?? process.platform) : null;
    giveWay(options.cwd, lane);
    return execute(check.command, options);
  }
  const env = { ...options.env, E2E_CAMPAIGN_ID: randomBytes(16).toString('hex'), E2E_SITE_SHARDS: String(count) };
  let durationMs = 0;
  for (let i = 1; i <= count; i++) {
    const command = check.command + ' -- run --shard ' + i + '/' + count;
    const lane = check.name === 'testerarmy-site' ? macLane(command, options.cwd, env, options.platform ?? process.platform) : null;
    if ((options.pairReady ?? sitePairReady)(check, options, env, i, lane)) {
      giveWay(options.cwd);
      options.log(PREFIX + ' site shards ' + i + ' and ' + (i + 1) + ': 3 workers each, one exclusive lock.');
      const started = Date.now();
      const runs = runParallel([i, i + 1].map(n => ({
        name: 'site-' + n, command: check.command + ' -- run --shard ' + n + '/4', env: { E2E_WORKERS: '3' },
      })), { ...options, tmp: env.TMPDIR, fixedEnv: {}, env, execute });
      durationMs += Date.now() - started;
      const failure = runs.find(run => run.status !== 0 || run.killed);
      if (failure) return { ...failure, status: failure.status || 1, durationMs };
      i++;
      continue;
    }
    giveWay(options.cwd, lane);
    const result = execute(command, { ...options, env });
    durationMs += result.durationMs;
    if (result.status !== 0 || result.killed) return { ...result, status: result.status || 1, durationMs };
  }
  const site = check.name === 'testerarmy-site' && check.command === 'npm run test:testerarmy:site';
  if (!site) giveWay(options.cwd);
  const collection = site ? collectSite({ ...options, env }) : execute(check.command + ' -- collect', { ...options, env });
  return { ...collection, status: collection.killed ? collection.status || 1 : collection.status, durationMs: durationMs + collection.durationMs };
}

// One supervised step owns the lock for the entire batch. Its children inherit
// its process group, so the existing signal/orphan cleanup also covers them.
// Each child writes its own receipt: a failed or killed sibling cannot hide it.
const PARALLEL_RUNNER = `
const { spawn } = require('node:child_process');
const { readFileSync, writeFileSync } = require('node:fs');
const file = process.argv[2];
const { shell, checks, fixedEnv, concurrency, order } = JSON.parse(readFileSync(file, 'utf8'));
const run = (check, index) => new Promise((resolve) => {
  const started = Date.now();
  let finished = false;
  const finish = (status, killed = null) => {
    if (finished) return;
    finished = true;
    const result = { status, durationMs: Date.now() - started, killed };
    writeFileSync(file + '.' + index + '.json', JSON.stringify(result));
    resolve(result);
  };
  const child = spawn(shell, ['-c', check.command], {
    env: { ...process.env, ...check.env, ...fixedEnv }, stdio: 'inherit',
  });
  child.on('error', (error) => { process.stderr.write(error.message + '\\n'); finish(1); });
  child.on('exit', (code, signal) => finish(code ?? 1, signal ?? (code > 128 ? 'signal ' + (code - 128) : null)));
});
let next = 0;
const worker = async () => {
  while (next < checks.length) {
    const index = order[next++];
    const result = await run(checks[index], index);
    if (result.status !== 0 || result.killed) process.exitCode = 1;
  }
};
Promise.all(Array.from({ length: concurrency }, worker)).catch(error => { console.error(error); process.exitCode = 1; });
`;

export function runParallel(checks, { cwd, env, fixedEnv, log, shell, tmp, execute = runShell, browsing = alongsideBrowser }) {
  const file = path.join(tmp, `parallel-${randomBytes(8).toString('hex')}`);
  const runner = `${file}.cjs`;
  const boundedBatch = checks.every(check => check.shareBuild) && browsing(cwd, env, process.platform);
  const concurrency = boundedBatch ? Math.min(4, checks.length) : checks.length;
  if (boundedBatch) log(PREFIX + ' PR alongside browser: up to ' + concurrency + ' checks at once in the build slot.');
  // History may only permute launch order. Keep the original indices for
  // receipts, errors and proof entries, even if a long check finishes last.
  const order = checks.map((_, i) => i);
  if (concurrency < checks.length && env.VERIFY_LOCAL_COMMON_DIR) {
    const history = pastDurations(env.VERIFY_LOCAL_COMMON_DIR);
    const estimate = i => history.get(checks[i].name)?.ms ?? 0;
    order.sort((a, b) => estimate(b) - estimate(a));
  }
  writeFileSync(file, JSON.stringify({ shell, checks, fixedEnv, concurrency, order }));
  writeFileSync(runner, PARALLEL_RUNNER);
  const quote = (value) => `'${value.replaceAll("'", "'\\''")}'`;
  const batch = execute(`${quote(process.execPath)} ${quote(runner)} ${quote(file)}`, { cwd, env, log, shell, boundedBatch });
  const results = checks.map((_, index) => {
    try {
      const result = JSON.parse(readFileSync(`${file}.${index}.json`, 'utf8'));
      if (!Number.isInteger(result.status) || !Number.isFinite(result.durationMs)) throw new Error('invalid parallel receipt');
      return result;
    } catch {
      return { status: 1, durationMs: batch.durationMs, killed: batch.killed, missing: true };
    }
  });
  // A supervisor/runner failure still fails the batch even if every child had
  // written a passing receipt just before it happened.
  if (batch.status !== 0 && results.every((result) => result.status === 0 && !result.killed)) {
    results.at(-1).status = batch.status;
    results.at(-1).killed = batch.killed;
  }
  return results;
}

function quiet(command, { cwd, env, shell = posixShell(env) }) {
  const result = spawnSync(shell, ['-c', command], { cwd, env, stdio: 'ignore' });
  return !result.error && result.status === 0;
}

function sameLockfile(git, root, sha, config) {
  if (!config.deps.lockfile) return true;
  const committed = git(['rev-parse', `${sha}:${config.deps.lockfile}`], { allowFailure: true });
  const local = path.join(root, config.deps.lockfile);
  if (!committed || !existsSync(local)) return false;
  return git(['hash-object', local]) === committed;
}

const LOCKFILES = ['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock'];

/**
 * Package directories at <sha> whose node_modules exists in the main checkout.
 * A nested project with its own lockfile is linked only when that lockfile is
 * the same in the checkout.
 */
function linkableNodeModules(files, root, git, log) {
  const blobs = new Map(files.map((entry) => [entry.path, entry.object]));
  const dirs = new Set(['']);
  for (const entry of files) {
    if (entry.path === 'package.json' || entry.path.endsWith('/package.json')) {
      if (entry.path.includes('node_modules/')) continue;
      dirs.add(path.posix.dirname(entry.path) === '.' ? '' : path.posix.dirname(entry.path));
    }
  }
  return [...dirs].filter((dir) => {
    if (!existsSync(path.join(root, dir, 'node_modules'))) return false;
    if (dir === '') return true;
    for (const name of LOCKFILES) {
      const committed = blobs.get(`${dir}/${name}`);
      if (!committed) continue;
      const local = path.join(root, dir, name);
      if (!existsSync(local) || git(['hash-object', local]) !== committed) {
        log(`${PREFIX} ${dir}/node_modules not linked: ${dir}/${name} differs from the checkout.`);
        return false;
      }
    }
    return true;
  });
}

/**
 * Give the isolated copy the main checkout's installed packages without
 * copying them: node_modules becomes a real directory of links to the main
 * checkout's entries. A workspace package link (it resolves inside the
 * repository, outside node_modules) is pointed at the isolated copy instead,
 * so the checks see the verified sources of every workspace package.
 */
export function linkNodeModules(from, to, root, copy) {
  const realRoot = realpathSync(root);
  const realModules = path.join(realRoot, 'node_modules');
  mkdirSync(to, { recursive: true });
  const linkEntry = (source, target) => {
    let destination = source;
    if (lstatSync(source).isSymbolicLink()) {
      let real = null;
      try {
        real = realpathSync(source);
      } catch {
        real = null;
      }
      const relative = real ? path.relative(realRoot, real) : '';
      const insideRepository = real && relative && !relative.startsWith('..') && !path.isAbsolute(relative);
      const insideModules = real && !path.relative(realModules, real).startsWith('..');
      if (insideRepository && !insideModules && !relative.split(path.sep).includes('node_modules')) {
        destination = path.join(copy, relative);
      }
    }
    symlinkSync(destination, target, 'dir');
  };
  for (const name of readdirSync(from)) {
    const source = path.join(from, name);
    const target = path.join(to, name);
    if (name.startsWith('@') && lstatSync(source).isDirectory()) {
      mkdirSync(target, { recursive: true });
      for (const child of readdirSync(source)) linkEntry(path.join(source, child), path.join(target, child));
    } else {
      linkEntry(source, target);
    }
  }
}

export function prepareWorktree({ git, root, sha, files, config, env, log, worktreeRoot, kind, shell = posixShell(env), execute = runShell }) {
  const base = worktreeRoot ?? path.join(os.tmpdir(), 'verify-local');
  mkdirSync(base, { recursive: true });
  sweepStaleCopies(base, log);
  // The owner file names this run; a later run removes the copy once its
  // owner is gone (a SIGKILLed engine and supervisor cannot clean up).
  const dir = claimCopy(base, path.basename(root), lockToken() + (kind === 'pr' ? ' pr' : ''));
  currentCopy = dir;
  git(['worktree', 'prune'], { allowFailure: true });
  git(['worktree', 'add', '--detach', '--quiet', dir, sha]);
  // Its own temporary directory, beside it: caches kept in TMPDIR (Metro,
  // Babel) cannot serve a file built for another copy.
  const tmp = `${dir}.tmp`;
  mkdirSync(tmp, { recursive: true });
  env = { ...env, TMPDIR: tmp, TMP: tmp, TEMP: tmp };

  for (const relative of config.deps.copy) {
    const from = path.join(root, relative);
    if (existsSync(from)) {
      mkdirSync(path.dirname(path.join(dir, relative)), { recursive: true });
      writeFileSync(path.join(dir, relative), readFileSync(from));
    }
  }

  let deps = 'none';
  let linked = [];
  const linkable = config.deps.mode === 'link' && sameLockfile(git, root, sha, config);
  if (linkable) {
    const dirs = linkableNodeModules(files, root, git, log);
    for (const relative of dirs) {
      linkNodeModules(path.join(root, relative, 'node_modules'), path.join(dir, relative, 'node_modules'), root, dir);
    }
    linked = dirs;
    deps = `linked ${dirs.length} node_modules from ${root} (same ${config.deps.lockfile ?? 'lockfile'})`;
  } else if (config.deps.install) {
    const reason = config.deps.mode === 'link' ? `${config.deps.lockfile} differs from ${root}` : 'install mode';
    log(`${PREFIX} installing dependencies in the isolated copy (${reason}).`);
    const installed = execute(config.deps.install, { cwd: dir, env, log, shell });
    if (installed.status !== 0) {
      return { dir, tmp, error: `dependency install failed (${config.deps.install})` };
    }
    deps = `installed with ${config.deps.install} (${Math.round(installed.durationMs / 1000)} s)`;
  }
  log(`${PREFIX} isolated copy ${dir}: ${deps}.`);

  for (const command of config.setup) {
    const result = execute(command, { cwd: dir, env, log, shell });
    if (result.status !== 0) return { dir, tmp, error: `setup step failed (${command})` };
  }
  return { dir, deps, linked, tmp };
}

/** Replace linked node_modules with a real install, for a check that cannot run on links. */
function installInWorktree(worktree, config, env, log, shell, execute) {
  if (!worktree.linked?.length) return null;
  if (!config.deps.install) return 'this check needs a real install, and deps.install is not set';
  for (const relative of worktree.linked) {
    // Only links live in these directories; rm never follows them.
    rmSync(path.join(worktree.dir, relative, 'node_modules'), { recursive: true, force: true });
  }
  worktree.linked = [];
  log(`${PREFIX} installing dependencies in the isolated copy (a check needs a real install).`);
  const installed = execute(config.deps.install, { cwd: worktree.dir, env, log, shell });
  if (installed.status !== 0) return `dependency install failed (${config.deps.install})`;
  worktree.deps = `installed with ${config.deps.install} (${Math.round(installed.durationMs / 1000)} s)`;
  return null;
}

/**
 * The isolated copy of this run (null when none): the supervisor of each
 * step removes it if the engine dies during the step.
 */
let currentCopy = null;

/**
 * Copies of one clone sit at <base>/<name>-<slot>, in the lowest free slot, so
 * a run usually gets the path of the previous one and a check's cache keyed by
 * absolute paths (Jest's) can serve it. Creating the owner file takes the slot;
 * a slot whose copy or .tmp directory is still there (a live run, a kept copy
 * not yet swept) is passed over. TMPDIR is new for every run all the same: the
 * .tmp directory goes with the copy. Past COPY_SLOTS, a random name.
 */
export const COPY_SLOTS = 4;

export function claimCopy(base, name, token = lockToken()) {
  for (let slot = 0; slot < COPY_SLOTS; slot++) {
    const dir = path.join(base, `${name}-${slot}`);
    if (existsSync(dir) || existsSync(`${dir}.tmp`)) continue;
    try {
      writeFileSync(`${dir}.owner`, token, { flag: 'wx' });
      return dir;
    } catch {}
  }
  const dir = path.join(base, `${name}-${randomBytes(3).toString('hex')}`);
  writeFileSync(`${dir}.owner`, token);
  return dir;
}

/** An isolated copy and what sits beside it: its .tmp directory and its owner file. */
function copyPaths(dir) {
  return [dir, `${dir}.tmp`, `${dir}.owner`];
}

/**
 * Removes the isolated copies under <base> left by runs that are gone: an
 * owner file whose process is no longer running (see lockIsStale), or a copy
 * with no owner file (an older engine, or a kept copy) untouched for
 * RUN_MAX_MS.
 */
export function sweepStaleCopies(base, log = () => {}) {
  let names;
  try {
    names = readdirSync(base);
  } catch {
    return [];
  }
  const swept = [];
  for (const name of names) {
    if (name.endsWith('.owner') || name.endsWith('.tmp')) continue;
    const dir = path.join(base, name);
    let stale;
    try {
      const owner = `${dir}.owner`;
      stale = existsSync(owner)
        ? lockIsStale(readFileSync(owner, 'utf8'), statSync(owner).mtimeMs, RUN_MAX_MS)
        : Date.now() - statSync(dir).mtimeMs > RUN_MAX_MS;
    } catch {
      continue;
    }
    if (!stale) continue;
    for (const item of copyPaths(dir)) rmSync(item, { recursive: true, force: true });
    swept.push(dir);
  }
  for (const name of names) {
    // An owner file or .tmp directory whose copy is gone.
    const stem = name.replace(/\.(owner|tmp)$/, '');
    if (stem === name || existsSync(path.join(base, stem))) continue;
    const item = path.join(base, name);
    try {
      const stale = name.endsWith('.owner')
        ? lockIsStale(readFileSync(item, 'utf8'), statSync(item).mtimeMs, RUN_MAX_MS)
        : !existsSync(path.join(base, `${stem}.owner`)) && Date.now() - statSync(item).mtimeMs > RUN_MAX_MS;
      if (stale) rmSync(item, { recursive: true, force: true });
    } catch {}
  }
  if (swept.length) log(`${PREFIX} removed ${swept.length} isolated cop${swept.length === 1 ? 'y' : 'ies'} left by runs that are gone.`);
  return swept;
}

function removeWorktree(git, dir) {
  if (currentCopy === dir) currentCopy = null;
  git(['worktree', 'remove', '--force', dir], { allowFailure: true });
  for (const item of copyPaths(dir)) rmSync(item, { recursive: true, force: true });
  git(['worktree', 'prune'], { allowFailure: true });
}

// ---------------------------------------------------------------- verify

function parseArgs(argv) {
  const options = { rev: 'HEAD', base: null, targets: [], external: {}, force: false, keep: false, json: false, plan: false, postStatus: false, rest: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = () => {
      if (i + 1 >= argv.length) throw new UsageError(`${arg} needs a value.`);
      i += 1;
      return argv[i];
    };
    if (arg === '--rev') options.rev = value();
    else if (arg === '--base') options.base = value();
    else if (arg === '--target') options.targets.push(value());
    else if (arg === '--external') {
      const raw = value();
      const equals = raw.indexOf('=');
      if (equals <= 0 || equals === raw.length - 1) throw new UsageError('--external needs <check>=<evidence>.');
      options.external[raw.slice(0, equals)] = raw.slice(equals + 1);
    } else if (arg === '--force') options.force = true;
    else if (arg === '--keep') options.keep = true;
    else if (arg === '--json') options.json = true;
    else if (arg === '--plan') options.plan = true;
    else if (arg === '--post-status') options.postStatus = true;
    else if (arg === '--') continue;
    else options.rest.push(arg);
  }
  return options;
}

function selectChecks(config, kind, targets) {
  return config.checks.filter((check) => {
    if (!check.kinds.includes(kind)) return false;
    if (!check.targets) return true;
    return kind === 'release' && check.targets.some((target) => targets.includes(target));
  });
}

/**
 * What a run does with a check, decided before anything runs: out of scope (a
 * PR or opted-in app check that changes none of its `when` paths),
 * reused (a PR whose identical inputs passed already, on any tree), external
 * or unavailable (its probe fails here), or run. --plan prints these.
 */
function decideCheck(check, fingerprint, { kind, scope, base, reuse, open, probe, external, targets }) {
  // Without a known base the changed files are unknown: nothing is out of scope.
  // Only explicitly app-specific checks can keep their PR scope on a site-only
  // release. Unknown bases, mixed targets and outstanding failures run in full.
  const scopedSite = kind === 'release' && targets.length === 1 && targets[0] === 'site'
    && check.siteWhen && !open.has(check.name);
  if (check.when && (kind === 'pr' || scopedSite) && scope && !scope.files.some((file) => matchesAny(file, check.when))) {
    return { action: 'skipped', reason: `no change in its paths since ${base.ref}` };
  }
  const reusedFrom = open.has(check.name) ? null : reuse(fingerprint);
  if (reusedFrom) return { action: 'reused', reusedFrom };
  if (check.requires && !probe(check)) {
    if (external[check.name]) return { action: 'external', evidence: external[check.name] };
    return { action: 'unavailable', hint: check.requires.hint ?? 'run it where it can run, then pass --external' };
  }
  return { action: 'run' };
}

/**
 * The median duration of each check over its real passed runs in the proofs
 * of the clone, whatever engine wrote them: an estimate, never a result.
 */
export function pastDurations(commonDir) {
  const dir = proofsDir(commonDir);
  const runs = new Map();
  for (const name of existsSync(dir) ? readdirSync(dir) : []) {
    if (!name.endsWith('.json')) continue;
    let proof;
    try {
      proof = JSON.parse(readFileSync(path.join(dir, name), 'utf8'));
    } catch {
      continue;
    }
    for (const check of Array.isArray(proof?.checks) ? proof.checks : []) {
      if (check?.result !== 'passed' || check.reused || check.external || !Number.isFinite(check.durationMs)) continue;
      runs.set(check.name, [...(runs.get(check.name) ?? []), check.durationMs]);
    }
  }
  return new Map([...runs].map(([name, list]) => {
    const sorted = list.sort((a, b) => a - b);
    return [name, { ms: sorted[Math.floor(sorted.length / 2)], runs: sorted.length }];
  }));
}

const duration = (ms) => {
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, '0')} s`;
};

/**
 * --plan: what verify would do with each check, without an isolated copy, a
 * run log entry or a proof. The time is the median of past runs; consecutive
 * parallel checks count as their longest one.
 */
function planRun({ kind, sha, tree, base, scope, selected, decisions, durations, json, log }) {
  const checks = [];
  let estimateMs = 0;
  let step = 0;
  const flush = () => {
    estimateMs += step;
    step = 0;
  };
  for (const check of selected) {
    if (!check.parallel) flush();
    const { decision } = decisions.get(check.name);
    const item = { name: check.name, action: decision.action };
    if (decision.reason) item.reason = decision.reason;
    if (decision.reusedFrom) item.reusedFrom = decision.reusedFrom;
    if (decision.hint) item.reason = `\`${check.requires.command}\` failed here: ${decision.hint}`;
    if (decision.action === 'run') {
      item.parallel = check.parallel;
      const past = durations.get(check.name);
      if (past) {
        Object.assign(item, { estimateMs: past.ms, pastRuns: past.runs });
        if (check.parallel) step = Math.max(step, past.ms);
        else estimateMs += past.ms;
      }
    }
    checks.push(item);
  }
  flush();
  const count = (action) => checks.filter((item) => item.action === action).length;
  const untimed = checks.filter((item) => item.action === 'run' && item.estimateMs === undefined).map((item) => item.name);
  const plan = {
    kind, sha, tree, base: { ref: base.ref, sha: base.sha, mergeBase: scope?.mergeBase ?? null },
    changedFiles: scope ? scope.files.length : null, checks, estimateMs, untimed,
  };
  if (json) {
    log(JSON.stringify(plan, null, 2));
    return { status: 0, plan };
  }
  log(`${PREFIX} plan only: nothing runs, no proof is written. ${scope ? `${scope.files.length} file${scope.files.length === 1 ? '' : 's'} changed since the merge base.` : 'Changes since the base unknown: every check is in scope.'}`);
  for (const item of checks) {
    let what;
    if (item.action === 'run') {
      const time = item.estimateMs === undefined ? 'no earlier run to time it' : `about ${duration(item.estimateMs)}, median of ${item.pastRuns} run${item.pastRuns === 1 ? '' : 's'}`;
      what = `runs (${time}${item.parallel ? ', parallel step' : ''})`;
    } else if (item.action === 'skipped') what = `out of scope (${item.reason})`;
    else if (item.action === 'reused') what = `reused (same inputs passed on ${item.reusedFrom.sha.slice(0, 12)})`;
    else if (item.action === 'external') what = 'cannot run here, --external evidence given';
    else what = `cannot run here (${item.reason})`;
    log(`${PREFIX}   ${item.name}: ${what}`);
  }
  const unavailable = count('unavailable');
  log(`${PREFIX} plan: ${count('run')} to run, ${count('reused')} reused, ${count('skipped')} out of scope${count('external') ? `, ${count('external')} external` : ''}${unavailable ? `, ${unavailable} cannot run here` : ''}; `
    + `about ${duration(estimateMs)} of checks${untimed.length ? ` plus ${untimed.join(', ')} (never timed here)` : ''}, without the isolated copy and its setup.`);
  return { status: 0, plan };
}

const HEX40 = /(?<![0-9a-f])[0-9a-f]{40}(?![0-9a-f])/gi;

const HTTPS_URL = /https:\/\/\S+/gi;

/**
 * Why an https:// URL cannot be compared with an externalSources prefix, or
 * null when it can: it must parse, with no user info, no port other than the
 * default, no query or fragment, no backslash, and no dot segment, raw or
 * percent-encoded in any case (nor an encoded separator), so that the parsed
 * URL is the URL as written and a prefix cannot be escaped.
 */
export function externalUrlIssue(raw) {
  const text = String(raw);
  if (text.includes('\\')) return 'it has a backslash';
  if (/%(2e|2f|5c)/i.test(text)) return 'it has a percent-encoded dot or path separator';
  if (text.includes('%')) return 'it has percent-encoding (a run URL needs none)';
  let url;
  try {
    url = new URL(text);
  } catch {
    return 'it is not a valid URL';
  }
  if (url.protocol !== 'https:') return 'it is not an https:// URL';
  const authority = text.replace(/^https:\/\//i, '').split(/[/?#]/)[0];
  if (url.username || url.password || authority.includes('@')) return 'it has user info';
  if (url.port !== '') return `it has a non-default port (${url.port})`;
  if (url.hostname.endsWith('.')) return 'its host ends with a dot';
  if (url.search || url.hash || /[?#]/.test(text)) return 'it has a query or fragment';
  const rawPath = text.replace(/^https:\/\/[^/]*/i, '');
  if (rawPath.split('/').some((segment) => segment === '.' || segment === '..')) return 'it has a dot segment';
  if (rawPath.includes('//')) return 'it has an empty path segment';
  return null;
}

/**
 * Where a clean URL sits against a prefix: 'run' when it has the same origin
 * and at least one path segment after the prefix path (on a segment
 * boundary), 'bare' when it is the prefix itself (it cites no run), else null.
 */
function underSource(raw, prefix) {
  const url = new URL(raw);
  const source = new URL(prefix);
  if (url.origin !== source.origin) return null;
  const base = source.pathname.endsWith('/') ? source.pathname : `${source.pathname}/`;
  if (url.pathname === source.pathname || url.pathname === base) return 'bare';
  return url.pathname.startsWith(base) ? 'run' : null;
}
const OWNER_MACHINE = /^owner-machine: \S+ \S.*? on [0-9a-f]{40}$/;

/**
 * Why external evidence cannot stand for this commit, or null when it can.
 * `sources` is the config's externalSources: https:// URL prefixes of the
 * external CI runs this repository accepts (none by default). The evidence
 * starts with `owner-machine:` (a fixed keyword: a run on the machine that ran
 * the check, named as <host>) or cites a run
 * under a listed source; every https:// URL in it is under a listed source,
 * and it has no http:// URL. It names the full verified head SHA exactly
 * once, in lowercase as git prints it, with no other full SHA (any 40-hex
 * run in any case counts as another SHA, an uppercase copy of the head too): "owner-machine: <host> <note> on <sha>". A
 * squash with the same tree is another commit: it reruns the check or cites
 * evidence for its own SHA.
 */
export function externalEvidenceIssue(_git, evidence, sha, _tree, sources = []) {
  const text = typeof evidence === 'string' ? evidence : '';
  const commit = String(sha);
  const example = `"owner-machine: <host> <note> on ${commit}"`;
  if (/http:\/\//i.test(text)) return `it contains an http:// URL; cite ${example}`;
  const urls = text.match(HTTPS_URL) ?? [];
  if (urls.length && sources.length) {
    for (const url of urls) {
      const issue = externalUrlIssue(url);
      if (issue) return `${url} is refused: ${issue}`;
    }
  }
  const bare = urls.find((url) => !externalUrlIssue(url) && sources.some((prefix) => underSource(url, prefix) === 'bare'));
  if (bare) return `${bare} cites no run: name the run under the listed source`;
  const unlisted = urls.find((url) => !sources.some((prefix) => !externalUrlIssue(url) && underSource(url, prefix) === 'run'));
  if (unlisted) {
    return sources.length
      ? `${unlisted} is not under an external CI source of externalSources in ${CONFIG_FILE} (${sources.join(', ')})`
      : `${unlisted} is not accepted: externalSources in ${CONFIG_FILE} lists no external CI (External CI: none), so cite ${example}`;
  }
  if (!/^owner-machine:\s*\S/.test(text) && urls.length === 0) {
    return `it neither starts with "owner-machine:" nor cites a run of a listed external CI source; cite ${example}`;
  }
  // Every 40-hex run, in any case, is a SHA; only the head as git prints it
  // (lowercase) is the verified commit, compared without case folding.
  const hashes = text.match(HEX40) ?? [];
  const other = hashes.find((found) => found !== commit);
  if (other) {
    return other.toLowerCase() === commit
      ? `it names ${other}, the verified commit in another case; cite it in lowercase as ${commit}`
      : `it names ${other}, which is not the verified commit ${commit}`;
  }
  if (hashes.length === 0) return `it does not name the verified commit ${commit} in full`;
  if (hashes.length > 1) return `it names the verified commit ${hashes.length} times; name it once`;
  // Owner-machine evidence has exactly this shape: a host token, a free-text
  // note, and " on <full head SHA>" at the end.
  if (text.startsWith('owner-machine:') && !OWNER_MACHINE.test(text)) {
    return `owner-machine evidence must read exactly ${example} (a host, a note, then " on " and the full SHA at the end)`;
  }
  return null;
}

/** The externalSources of the config committed at HEAD, for a deploy guard. */
export async function loadExternalSources({ cwd = process.cwd(), env = cleanGitEnv() } = {}) {
  const { git } = resolveRepository(cwd, env);
  return (await loadConfig(git, 'HEAD')).externalSources;
}

// ---------------------------------------------------------------- commit status

export const STATUS_CONTEXT_PREFIX = 'verify-local/';
// GitHub keeps at most 140 characters of a status description.
export const STATUS_DESCRIPTION_MAX = 140;
/** Exit code of a passed run whose --post-status posted nothing. */
export const STATUS_NOT_POSTED = 3;

/** owner/repo of a GitHub remote URL, or null. The URL itself is never logged. */
export function githubSlug(url) {
  const match = /^(?:https:\/\/(?:[^@/\s]+@)?github\.com\/|ssh:\/\/git@github\.com\/|git@github\.com:)([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/.exec(url ?? '');
  return match ? `${match[1]}/${match[2]}` : null;
}

/** The commit status of a verify result: success only for exit status 0. */
export function commitStatusFor(kind, { status, proof, run }, sha) {
  // This invocation's own record, never a kept earlier proof (a rerun that
  // reuses every check keeps the old proof, whose counts are not this run's).
  const current = run ?? proof;
  // Success only for exit 0 with a passed run: anything else is a failure.
  if (status === 0 && current?.result !== 'passed') status = 1;
  const checks = Array.isArray(current?.checks) ? current.checks : [];
  const names = (result) => checks.filter((check) => check.result === result).map((check) => check.name);
  const head = `verify:${kind} ${status === 0 ? 'passed' : status === 2 ? 'incomplete' : 'failed'} on ${sha.slice(0, 12)}`;
  let detail;
  if (status === 0) {
    // The same counts as the run's own summary line.
    const ran = checks.filter((check) => check.durationMs !== undefined).length;
    const reused = checks.filter((check) => check.reused).length;
    detail = `${ran} ran, ${reused} reused, ${names('skipped').length} out of scope`;
  } else if (status === 2) {
    detail = `could not run here: ${names('unavailable').join(', ') || 'see the local run'}`;
  } else {
    detail = names('failed').join(', ') || (current ? 'see the local run' : 'no proof written');
  }
  const description = `${head}: ${detail}`;
  return {
    state: status === 0 ? 'success' : 'failure',
    context: `${STATUS_CONTEXT_PREFIX}${kind}`,
    description: description.length > STATUS_DESCRIPTION_MAX ? `${description.slice(0, STATUS_DESCRIPTION_MAX - 3)}...` : description,
  };
}

/** Where the checkout stands: its HEAD commit and how many paths differ. */
function checkoutState(git) {
  const head = git(['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'], { allowFailure: true }) ?? null;
  const changes = git(['status', '--porcelain=v1', '--untracked-files=all'], { allowFailure: true });
  return { head, dirty: changes === null ? null : changes ? changes.split('\n').length : 0 };
}

/** Why the status of <sha> cannot be posted from this checkout, or null. */
export function statusRefusal(state, sha) {
  if (state.head !== sha) return `the checkout is at ${state.head ? state.head.slice(0, 12) : 'no commit'}, not at the verified ${sha.slice(0, 12)}`;
  if (state.dirty === null) return 'git status failed, so the checkout cannot be shown clean';
  if (state.dirty) return `the checkout has changes (${state.dirty} path${state.dirty === 1 ? '' : 's'})`;
  return null;
}

const ghFailure = (result) => {
  if (result.error) return `gh could not start (${result.error.code ?? 'error'})`;
  const http = /HTTP (\d{3})/.exec(`${result.stderr ?? ''}`);
  return `gh api exited ${result.status}${http ? ` (HTTP ${http[1]})` : ''}`;
};

/**
 * Posts <commitStatus> for <sha> with `gh api` on github.com, once github.com
 * knows the commit. Returns { posted, reason }. gh's own output (it names the
 * account) is never printed. The host is explicit, whatever GH_HOST says.
 */
export function postCommitStatus({ slug, sha, commitStatus, cwd, env, execute = spawnSync }) {
  const options = { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] };
  const known = execute('gh', ['api', '--hostname', 'github.com', `repos/${slug}/commits/${sha}`, '--silent'], options);
  if (known.error || known.status !== 0) {
    return { posted: false, reason: `github.com does not know the commit yet (${ghFailure(known)}); push it, then run again (passed checks are reused)` };
  }
  const result = execute('gh', [
    'api', '--hostname', 'github.com', '-X', 'POST', `repos/${slug}/statuses/${sha}`,
    '-f', `state=${commitStatus.state}`,
    '-f', `context=${commitStatus.context}`,
    '-f', `description=${commitStatus.description}`,
    '--silent',
  ], options);
  if (result.error || result.status !== 0) return { posted: false, reason: ghFailure(result) };
  return { posted: true, reason: null };
}

/**
 * pr / release. With --post-status, the run of the checkout's clean HEAD is
 * followed by its GitHub commit status (see the header).
 */
export async function verify(kind, argv = [], options = {}) {
  const parsed = parseArgs(argv);
  if (!parsed.postStatus) return runVerify(kind, argv, options);
  if (kind !== 'pr') throw new UsageError('--post-status applies to pr only.');
  if (parsed.plan) throw new UsageError('--plan posts no status.');
  if (parsed.base !== null) throw new UsageError('--post-status: a --base run is never the commit\'s proof, so it posts no status.');
  // postStatusExecute: test seam only (the JS API, never the CLI or the environment).
  const { cwd = process.cwd(), env = cleanGitEnv(), log = (line) => console.log(line), postStatusExecute = spawnSync } = options;
  const { root, git } = resolveRepository(cwd, env);
  const sha = git(['rev-parse', '--verify', `${parsed.rev}^{commit}`]);
  const slug = githubSlug(git(['config', '--get', 'remote.origin.url'], { allowFailure: true }));
  if (!slug) throw new UsageError('--post-status needs a github.com origin remote.');
  const before = statusRefusal(checkoutState(git), sha);
  if (before) throw new UsageError(`--post-status: ${before}; commit or stash first, nothing runs.`);
  const result = await runVerify(kind, argv, options);
  const after = statusRefusal(checkoutState(git), sha);
  const notPosted = (reason) => {
    log(`${PREFIX} --post-status: no commit status posted for ${sha.slice(0, 12)}: ${reason}.`);
    return { ...result, status: result.status === 0 ? STATUS_NOT_POSTED : result.status, commitStatus: null };
  };
  if (after) return notPosted(`${after} at the end of the run`);
  const commitStatus = commitStatusFor(kind, result, sha);
  const outcome = postCommitStatus({ slug, sha, commitStatus, cwd: root, env, execute: postStatusExecute });
  if (!outcome.posted) return notPosted(outcome.reason);
  log(`${PREFIX} --post-status: ${commitStatus.context} ${commitStatus.state} posted on ${slug}@${sha.slice(0, 12)}.`);
  return { ...result, commitStatus };
}

async function runVerify(kind, argv = [], {
  cwd = process.cwd(),
  env = cleanGitEnv(),
  log = (line) => console.log(line),
  worktreeRoot,
  now = () => new Date(),
  proofLock = {},
  // Test seam only (the JS API, never the CLI or the environment).
  shell: shellOverride,
  shellProbeFn = probeShell,
} = {}) {
  const options = parseArgs(argv);
  if (options.rest.length) throw new UsageError(`unknown argument ${options.rest[0]}.`);
  if (options.plan && options.keep) throw new UsageError('--plan makes no isolated copy to keep.');
  if (options.base !== null && kind !== 'pr') throw new UsageError('--base applies to pr only.');
  if (options.base !== null && Object.keys(options.external).length) throw new UsageError('--external names the verified commit\'s proof; a --base run writes none.');
  // --plan --json prints the plan alone.
  const report = log;
  if (options.plan && options.json) log = () => {};
  const { root, commonDir, git } = resolveRepository(cwd, env);
  const sha = git(['rev-parse', '--verify', `${options.rev}^{commit}`]);
  const tree = git(['rev-parse', `${sha}^{tree}`]);
  const config = await loadConfig(git, sha, { scratchDir: path.join(commonDir, 'verify-local') });
  // A base for "changed since" or an affected range set by the caller would
  // narrow what a check runs: the checks never see it. A check that needs one
  // declares it in its own env.
  const narrowing = [...new Set([...SCOPE_ENV, ...config.stripEnv])].filter((name) => env[name] !== undefined);
  if (narrowing.length) {
    env = { ...env };
    for (const name of narrowing) delete env[name];
    log(`${PREFIX} ignored ${narrowing.join(', ')} from the environment: they narrow what a check runs.`);
  }
  // The engine's own, set below from the scope it computes, never the caller's.
  if (env.VERIFY_LOCAL_MERGE_BASE !== undefined) {
    env = { ...env };
    delete env.VERIFY_LOCAL_MERGE_BASE;
  }
  const targets = [...new Set(options.targets)].sort();
  const knownTargets = new Set(config.checks.flatMap((check) => check.targets ?? []));
  for (const target of targets) {
    if (!knownTargets.has(target)) throw new UsageError(`unknown target ${target} (known: ${[...knownTargets].join(', ') || 'none'}).`);
  }
  if (kind === 'pr' && targets.length) throw new UsageError('--target applies to release only.');

  // The shell of every step: /bin/sh (Git for Windows' sh on Windows), never
  // from the environment, and only if it really runs a script.
  const shell = shellOverride ?? posixShell(env, process.platform, { repoDirs: process.platform === 'win32' ? repositoryDirs(git, root, commonDir) : [] });
  if (!shell) {
    log(`${PREFIX} no sh.exe of Git for Windows next to the git.exe on PATH (<git>/bin/sh.exe or <git>/usr/bin/sh.exe, from an absolute PATH entry, outside this repository): install Git for Windows; no check runs and no proof is written.`);
    return { status: 1, proof: null };
  }
  const shellProbe = shellProbeFn(shell, env);
  if (!shellProbe.ok) {
    log(`${PREFIX} the shell ${shell} failed its sanity probe (${shellProbe.detail}): no check runs and no proof is written.`);
    return { status: 1, proof: null };
  }
  const shellRecord = { path: shell, probe: shellProbe.detail };
  const startedAt = now().toISOString();
  if (options.base !== null && !config.stackedBase) {
    throw new UsageError(`--base needs stackedBase: true in ${CONFIG_FILE}, once every perBase check takes its diff from VERIFY_LOCAL_MERGE_BASE.`);
  }
  // The actual package manager answers while Git reads the trees and the
  // verifier reads prior proofs. Its answer still enters every fingerprint.
  const packageManager = packageManagerOf(git, sha, config, env, shell);
  const base = resolveBase(git, config, options.base);
  // At the published tip, diffing master against itself would hide a mixed
  // app + site merge. Use the delivered change, including the first parent's
  // tree in perBase fingerprints. No parent means no path-based exclusions.
  const delivered = kind === 'release' && targets.length === 1 && targets[0] === 'site'
    && base.sha === sha && config.checks.some(check => check.siteWhen);
  const scopeBase = delivered ? {
    ref: sha.slice(0, 12) + '^1', sha: git(['rev-parse', '--verify', '--quiet', sha + '^1'], { allowFailure: true }),
  } : base;
  const scope = changedFiles(git, scopeBase, sha);
  if (base.stacked && !scope) throw new UsageError(`--base ${base.ref}: no merge base with ${sha}.`);
  // What a perBase check's diff depends on: the tree of the merge base.
  const baseTree = scope ? git(['rev-parse', `${scope.mergeBase}^{tree}`]) : null;
  // The checks that diff use the engine's merge base, not origin/<main>.
  const scopeEnv = { VERIFY_LOCAL_SITE_RELEASE: '', VERIFY_LOCAL_BASE_TREE: baseTree ?? '' };
  if (scope) scopeEnv.VERIFY_LOCAL_MERGE_BASE = scope.mergeBase;
  const files = listTreeFiles(git, sha);
  // A release reuses nothing: every release check runs on the delivered commit.
  const reuse = options.force || kind === 'release' ? () => null : proofLookup(commonDir, tree, sha);
  const lockfile = config.deps.lockfile;
  const environment = {
    node: process.version,
    packageManager: await packageManager,
    lockfile: lockfile ? (files.find((entry) => entry.path === lockfile)?.object
      ?? git(['rev-parse', `${sha}:${lockfile}`], { allowFailure: true })) : null,
    // A result reused only from a run in the same shell (path and bytes).
    shell: { path: shell, sha256: fileHash(shell) },
  };
  const command = config.commands[kind];
  log(`${PREFIX} ${options.plan ? 'plan of ' : ''}${command} on ${sha} (tree ${tree.slice(0, 12)}, base ${base.ref} ${base.sha ? base.sha.slice(0, 12) : 'unknown'}).`);

  // --external stands in for a specialised check that cannot run here, and
  // only with evidence for this exact head commit. Anything else writes no proof.
  const selected = selectChecks(config, kind, targets);
  // The probe runs in the main checkout, before any isolated copy exists. It
  // gets the verified commit and the merge base, so a probe that depends on
  // the diff judges the same range as the check (not the checkout's HEAD).
  const probes = new Map();
  const probeEnv = { ...env, ...scopeEnv, VERIFY_LOCAL_KIND: kind, VERIFY_LOCAL_SHA: sha };
  const probe = (check) => {
    if (!probes.has(check.name)) probes.set(check.name, quiet(check.requires.command, { cwd: root, env: probeEnv, shell }));
    return probes.get(check.name);
  };
  for (const [name, evidence] of Object.entries(options.external)) {
    const check = selected.find((candidate) => candidate.name === name);
    if (!check) throw new UsageError(`--external ${name}: no such ${kind} check.`);
    if (!check.specialised || !check.requires) {
      throw new UsageError(`--external ${name}: only a specialised check with a requires probe can come from elsewhere; run it here.`);
    }
    if (check.requires.installHere) {
      throw new UsageError(`--external ${name}: what its probe needs can be installed on this machine, so its result never comes from elsewhere; ${check.requires.hint ?? 'install it and run the check here'}.`);
    }
    const issue = externalEvidenceIssue(git, evidence, sha, tree, config.externalSources);
    if (issue) throw new UsageError(`--external ${name}: evidence refused, ${issue}.`);
    if (probe(check)) throw new UsageError(`--external ${name}: this machine can run it (\`${check.requires.command}\` succeeds); run it here instead.`);
  }

  // A check that is open on this commit (its latest real result here did not
  // pass) is never reused: only a run that really reruns it can close it.
  const openItems = openChecks(readRunLog(commonDir, sha), config.checks.map((check) => check.name));
  const open = new Set(openItems.map((item) => item.check));
  const decisions = new Map(selected.map((check) => {
    const fingerprint = checkFingerprint({ check, files, tree, sha, environment, baseTree });
    const entry = { name: check.name, command: check.command, fingerprint, specialised: check.specialised };
    if (check.targets) entry.targets = check.targets;
    return [check.name, { entry, decision: decideCheck(check, fingerprint, { kind, scope, base: scopeBase, reuse, open, probe, targets, external: options.external }) }];
  }));
  if (options.plan) return planRun({ kind, sha, tree, base, scope, selected, decisions, durations: pastDurations(commonDir), json: options.json, log: report });

  // A start entry first: a run that never ends (killed, OOM) counts as an
  // interrupted run of every check it selected, so it is never a pass.
  const runId = randomBytes(8).toString('hex');
  // Fresh names for the two Jest reports in this copy's private temporary directory.
  scopeEnv.VERIFY_LOCAL_RUN_ID = runId;
  // Count each acquired lock once, including setup and installs. A parallel
  // batch takes one lock and a sharded campaign takes one per browser group.
  const wait = { heavyLockMs: 0, prYieldMs: 0 };
  const turn = releaseTurn(kind, env, log);
  const giveWay = (dir, lane) => { wait.prYieldMs += turn(dir, lane) ?? 0; };
  const runStep = (command, options) => {
    const step = runShell(command, options);
    wait.heavyLockMs += step.lockWaitMs;
    return step;
  };
  mkdirSync(proofsDir(commonDir), { recursive: true });
  const start = {
    kind, sha, tree, runId, result: 'started', startedAt, pid: process.pid, host: os.hostname(), shell: shellRecord, known: config.checks.map((check) => check.name),
    targets, selected: selected.map((check) => check.name), checks: [],
  };
  if (kind === 'release' && targets.includes('site')) {
    // One checkout owns the timestamped artifact. Elect it atomically in the
    // common Git directory before creating a worktree or taking a fleet slot.
    // A competing invocation must neither open checks nor authorize a deploy.
    const admission = withProofLock(commonDir, () => {
      const owner = closeUnendedLocked(commonDir, sha, startedAt);
      if (!owner) appendRun(commonDir, sha, start);
      return owner;
    }, proofLock);
    if (!admission.locked) {
      // As on a timeout at completion, a previous pass cannot authorize a
      // deployment after this failed attempt. No checks actually ran.
      appendRun(commonDir, sha, { ...start, finishedAt: now().toISOString(), result: 'failed', proofLock: 'timeout' });
      log(PREFIX + ' could not reserve the site release under the proof lock. No checks started. This run counts as failed.');
      return { status: 1, proof: null };
    }
    if (admission.value) {
      const { pid, startedAt: since, runId: id } = admission.value;
      log(`${PREFIX} site release already running for ${sha} (run ${id}, PID ${pid}, since ${since}). No second run started. Wait for its result and publish only from its checkout.`);
      return { status: 75, proof: null };
    }
  } else {
    closeUnended(commonDir, sha, startedAt, proofLock);
    appendRun(commonDir, sha, start);
  }
  const results = [];
  let worktree = null;
  let failed = false;
  let incomplete = false;
  let pending = [];
  const finishParallel = () => {
    if (pending.length === 0) return;
    const fixedEnv = { ...worktree.env, ...scopeEnv, VERIFY_LOCAL_KIND: kind, VERIFY_LOCAL_SHA: sha, VERIFY_LOCAL_TREE: tree };
    log(`${PREFIX} parallel: ${pending.map(({ check }) => check.name).join(', ')} (one heavy step).`);
    giveWay(worktree.dir);
    const runs = runParallel(pending.map(({ check }) => ({ name: check.name, command: check.command, env: check.env, shareBuild: check.shareBuild })), {
      cwd: worktree.dir, tmp: worktree.tmp, env: { ...env, ...fixedEnv }, fixedEnv, log, shell, execute: runStep,
    });
    pending.forEach(({ entry }, index) => {
      const run = runs[index];
      const passed = run.status === 0 && !run.killed;
      Object.assign(entry, { result: passed ? 'passed' : 'failed', durationMs: run.durationMs });
      if (run.missing) entry.reason = 'parallel check did not write a completion receipt';
      else if (run.killed) entry.reason = `killed (${run.killed})`;
      log(`${PREFIX} ${entry.name}: ${passed ? 'passed' : `failed (exit ${run.status})`} in ${Math.round(run.durationMs / 1000)} s.`);
      if (!passed) failed = true;
    });
    pending = [];
  };

  try {
    for (const check of selected) {
      // Only consecutive opt-in checks overlap. Everything else is a barrier,
      // including dependency installs, builds, and checks after a failed batch.
      if (!check.parallel) finishParallel();
      if (failed) break;
      const { entry, decision } = decisions.get(check.name);
      if (decision.action === 'skipped') {
        results.push({ ...entry, result: 'skipped', reason: decision.reason });
        log(`${PREFIX} ${check.name}: out of scope (${decision.reason}).`);
        continue;
      }
      if (decision.action === 'reused') {
        results.push({ ...entry, result: 'passed', reused: true, reusedFrom: decision.reusedFrom });
        log(`${PREFIX} ${check.name}: reused (same inputs passed on ${decision.reusedFrom.sha.slice(0, 12)}).`);
        continue;
      }
      if (decision.action === 'external') {
        results.push({ ...entry, result: 'passed', external: decision.evidence });
        log(`${PREFIX} ${check.name}: cannot run here, passed elsewhere (${decision.evidence}).`);
        continue;
      }
      if (decision.action === 'unavailable') {
        incomplete = true;
        results.push({ ...entry, result: 'unavailable', reason: `\`${check.requires.command}\` failed here: ${decision.hint}` });
        log(`${PREFIX} ${check.name}: cannot run here (\`${check.requires.command}\` failed). ${decision.hint}.`);
        continue;
      }

      if (!worktree) {
        // Checks may keep caches (Turbo, ESLint) in the shared git directory.
        const shared = { VERIFY_LOCAL_COMMON_DIR: commonDir, VERIFY_LOCAL_ROOT: root };
        worktree = prepareWorktree({ git, root, sha, files, config, kind, env: { ...env, ...shared }, log, worktreeRoot, shell, execute: runStep });
        worktree.env = { ...shared, TMPDIR: worktree.tmp, TMP: worktree.tmp, TEMP: worktree.tmp };
        if (worktree.error) {
          failed = true;
          results.push({ ...entry, result: 'failed', reason: worktree.error });
          log(`${PREFIX} ${worktree.error}.`);
          break;
        }
      }
      if (check.install) {
        const installError = installInWorktree(worktree, config, { ...env, ...worktree.env }, log, shell, runStep);
        if (installError) {
          failed = true;
          results.push({ ...entry, result: 'failed', reason: installError });
          log(`${PREFIX} ${installError}.`);
          break;
        }
      }
      if (check.parallel) {
        const resultEntry = { ...entry, result: 'failed' };
        results.push(resultEntry);
        pending.push({ check, entry: resultEntry });
        continue;
      }
      const siteRelease = kind === 'release' && targets.includes('site')
        && ['site', 'testerarmy-site'].includes(check.name) ? path.join(worktree.tmp, 'site-release') : '';
      const run = runSerial(check, {
        cwd: worktree.dir,
        env: {
          ...env, ...check.env, ...worktree.env, ...scopeEnv, VERIFY_LOCAL_KIND: kind, VERIFY_LOCAL_SHA: sha, VERIFY_LOCAL_TREE: tree,
          VERIFY_LOCAL_SITE_RELEASE: siteRelease,
          // A forced run or an open check must also bypass the journey-level lookup.
          VERIFY_LOCAL_FORCE: options.force || open.has(check.name) ? '1' : '0',
        },
        log,
        shell,
      }, giveWay, runStep);
      if (run.status === 0 && siteRelease && check.name === 'testerarmy-site') {
        const receipt = path.join(siteRelease, 'staging.sha256');
        const digest = existsSync(receipt) && readFileSync(receipt, 'utf8');
        if (/^[0-9a-f]{64}$/.test(digest)) entry.siteArtifact = digest;
        else {
          log(PREFIX + ' missing or invalid site artifact receipt.');
          run.status = 1;
        }
      }
      const passed = run.status === 0;
      results.push({ ...entry, result: passed ? 'passed' : 'failed', durationMs: run.durationMs, ...(run.killed ? { reason: `killed (${run.killed})` } : {}) });
      log(`${PREFIX} ${check.name}: ${passed ? 'passed' : `failed (exit ${run.status})`} in ${Math.round(run.durationMs / 1000)} s.`);
      if (!passed) {
        failed = true;
        break;
      }
    }
    finishParallel();
  } finally {
    if (worktree?.dir) {
      if (options.keep || (failed && process.env.VERIFY_LOCAL_KEEP_FAILED === '1')) {
        // Without an owner, a later run removes it once it is RUN_MAX_MS old.
        rmSync(`${worktree.dir}.owner`, { force: true });
        currentCopy = null;
        log(`${PREFIX} isolated copy kept at ${worktree.dir}.`);
      } else {
        removeWorktree(git, worktree.dir);
      }
    }
  }

  const result = failed ? 'failed' : incomplete ? 'incomplete' : 'passed';
  log(`${PREFIX} wait: ${wait.heavyLockMs} ms acquiring the heavy lock, ${wait.prYieldMs} ms yielding to PRs.`);
  const proof = {
    version: PROOF_FORMAT_VERSION,
    engine: ENGINE_FILE_SHA256,
    rule: RULE,
    kind,
    sha,
    tree,
    // Always true: the checks ran on the committed tree of <sha>, in an
    // isolated copy, never on a working tree.
    clean: true,
    result,
    startedAt,
    finishedAt: now().toISOString(),
    wait,
    command,
    node: environment.node,
    packageManager: environment.packageManager,
    shell: shellRecord,
    base: { ref: base.ref, sha: base.sha, mergeBase: scope?.mergeBase ?? null, tree: baseTree },
    // A --base run: never the commit's proof (see the header).
    ...(base.stacked ? { stacked: true } : {}),
    targets: kind === 'release' ? targets : [],
    checks: results,
  };

  // Every run is appended to the commit's run log, and the tree's proof is
  // re-read and written, under the short proof lock, so concurrent runs never
  // lose a result. A passed proof is never replaced by a weaker one (a run
  // that fails or is incomplete, or a PR run over a release proof): such a run
  // is kept beside it as <tree>.<kind>-attempt.<sha>.json, unless a passed run
  // of the same kind is already there; the run log keeps every result anyway.
  // A rerun on the same merge base that only reused this tree's own results
  // leaves the proof as it is. A pr --base run writes only its own file.
  const entry = {
    kind, sha, tree, runId, result, targets: proof.targets, startedAt, finishedAt: proof.finishedAt, wait, shell: shellRecord,
    ...(base.stacked ? { stacked: base.ref } : {}),
    known: config.checks.map((check) => check.name),
    checks: results.map((check) => ({ name: check.name, result: check.result, ...(check.reused ? { reused: true } : {}), ...(check.external ? { external: true } : {}) })),
  };
  const locked = withProofLock(commonDir, () => {
    if (base.stacked) {
      // Never the tree's proof: only a source of passed fingerprints.
      appendRun(commonDir, sha, entry);
      log(`${PREFIX} a --base run is not this commit's proof; once origin/${config.mainBranch} has the tree of ${base.ref}, ${command} on this tree reuses its passes.`);
      return { proofFile: writeProof(commonDir, proof, stackedName(tree, sha)), kept: null };
    }
    const existing = readProof(commonDir, tree);
    const existingPassed = existing?.result === 'passed';
    const weaker = existingPassed && (result !== 'passed' || (kind === 'pr' && existing.kind === 'release'));
    const nothingNew = existingPassed && result === 'passed' && existing.kind === kind && existing.sha === sha
      && existing.base?.mergeBase === proof.base.mergeBase
      && (kind === 'pr' || targets.every((target) => (existing.targets ?? []).includes(target)))
      && results.every((check) => check.result === 'skipped' || (check.reused && check.reusedFrom?.tree === tree));
    const dir = proofsDir(commonDir);
    appendRun(commonDir, sha, entry);
    if (weaker) {
      const beside = attemptName(tree, kind, sha);
      if (result !== 'passed' && readProof(commonDir, tree, beside)?.result === 'passed') {
        log(`${PREFIX} the passed ${kind} run of this commit is kept; this ${kind} run (${result}) is in its run log.`);
        return { proofFile: path.join(dir, runLogName(sha)), kept: existing };
      }
      log(`${PREFIX} the passed ${existing.kind} proof of this tree is kept; this ${kind} run (${result}) is recorded beside it.`);
      return { proofFile: writeProof(commonDir, proof, beside), kept: existing };
    }
    if (nothingNew) {
      log(`${PREFIX} every check had already passed on this tree; the proof is unchanged.`);
      return { proofFile: path.join(dir, `${tree}.json`), kept: existing };
    }
    // Two tips can share a tree. Keep the displaced tip's proof for pushes.
    // A deploy still reads only the current release proof for the tree.
    if (existingPassed && existing.engine === ENGINE_FILE_SHA256 && existing.tree === tree
      && existing.sha !== sha && /^[a-f0-9]{40}$/.test(existing.sha) && ['pr', 'release'].includes(existing.kind)) {
      writeProof(commonDir, existing, attemptName(tree, existing.kind, existing.sha));
    }
    if (kind === 'release' && existing?.kind === 'release' && existingPassed && existing.sha === sha && result === 'passed') {
      proof.targets = [...new Set([...existing.targets, ...targets])].sort();
      const names = new Set(results.map((check) => check.name));
      proof.checks = [...results, ...existing.checks.filter((check) => !names.has(check.name))];
    }
    return { proofFile: writeProof(commonDir, proof), kept: null };
  }, proofLock);
  if (!locked.locked) {
    // Never a pass without the lock: the result still goes to the run log
    // (an append is one write), the proof is left as it is, and the run fails.
    appendRun(commonDir, sha, { ...entry, result: result === 'passed' ? 'failed' : result, proofLock: 'timeout' });
    log(`${PREFIX} the proof lock ${path.join(proofsDir(commonDir), '.proof.lock')} is still held after ${Math.round((proofLock.waitMs ?? PROOF_LOCK_WAIT_MS) / 1000)} s: this ${result} run is in the run log, the proof is unchanged, and the run counts as failed. Rerun it.`);
    return { status: 1, proof: null };
  }
  const { proofFile, kept } = locked.value;
  const ran = results.filter((check) => check.durationMs !== undefined).length;
  const reused = results.filter((check) => check.reused).length;
  log(`${PREFIX} ${result}: ${ran} run, ${reused} reused, ${results.filter((check) => check.result === 'skipped').length} out of scope. ${base.stacked ? 'Stacked run (not a proof)' : 'Proof'}: ${proofFile}.`);
  if (incomplete && !failed) {
    log(`${PREFIX} incomplete: run the unavailable checks on a machine that can run them (or a listed external CI, on demand), then rerun with --external <check>=<evidence> from the machine that ran the check.`);
  }
  // proof: the tree's proof as it now stands (an earlier one when kept);
  // run: what this invocation itself did.
  return { status: failed ? 1 : incomplete ? 2 : 0, proof: kept ?? proof, run: proof };
}

// ---------------------------------------------------------------- deploy guard

/** Every check of checkReleaseProof, in order (deploy guards list them). */
export const RELEASE_PROOF_CHECKS = Object.freeze([
  'head-is-origin-main',
  'clean-tree',
  'proof-present',
  'proof-kind',
  'proof-passed',
  'proof-matches-head',
  'proof-latest-release',
  'proof-open-check',
  'proof-target',
  'proof-external',
]);

/**
 * Release proof a deploy of HEAD needs: HEAD is origin/<main>, the checkout is
 * clean, and a passed release proof exists for this exact commit and tree
 * (and for every requested target). Returns the list of failures.
 */
export function checkReleaseProof({ cwd = process.cwd(), env = cleanGitEnv(), targets = [], fetch = true, mainBranch = 'main', externalSources = [] } = {}) {
  const { commonDir, git } = resolveRepository(cwd, env);
  const failures = [];
  const head = git(['rev-parse', '--verify', 'HEAD^{commit}']);
  if (fetch) {
    if (git(['fetch', '--quiet', 'origin', `+refs/heads/${mainBranch}:refs/remotes/origin/${mainBranch}`], { allowFailure: true }) === null) {
      failures.push({ check: 'head-is-origin-main', message: `git fetch origin ${mainBranch} failed` });
    }
  }
  const main = git(['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${mainBranch}^{commit}`], { allowFailure: true });
  if (!main) failures.push({ check: 'head-is-origin-main', message: `origin/${mainBranch} does not exist in this clone` });
  else if (main !== head) failures.push({ check: 'head-is-origin-main', message: `HEAD ${head} is not origin/${mainBranch} ${main}` });
  const dirty = git(['status', '--porcelain=v1', '--untracked-files=all']);
  if (dirty) failures.push({ check: 'clean-tree', message: `the checkout has changes (${dirty.split('\n').length} paths)` });
  const tree = git(['rev-parse', 'HEAD^{tree}']);
  const proof = readProof(commonDir, tree);
  if (!proof) {
    const older = proofFileVersion(commonDir, tree);
    failures.push({
      check: 'proof-present',
      message: older === null
        ? `no proof for tree ${tree}; run verify:release on HEAD`
        : `the proof for tree ${tree} has format ${older}, older than ${PROOF_FORMAT_VERSION}; run verify:release on HEAD again`,
    });
  } else {
    // The proof and the latest release run must come from the engine pinned
    // at HEAD, and the running engine must be that one too.
    const configSource = git(['show', `HEAD:${CONFIG_FILE}`], { allowFailure: true }) ?? '';
    const pinned = /ENGINE_SHA256\s*=\s*['"`]([0-9a-f]{64})['"`]/.exec(configSource)?.[1] ?? null;
    if (!pinned) failures.push({ check: 'proof-engine', message: `${CONFIG_FILE} at HEAD pins no ENGINE_SHA256` });
    else {
      if (ENGINE_FILE_SHA256 !== pinned) failures.push({ check: 'proof-engine', message: `the running engine is ${ENGINE_FILE_SHA256.slice(0, 12)}, but HEAD pins ${pinned.slice(0, 12)}; deploy with the engine of HEAD` });
      if (proof.engine !== pinned) failures.push({ check: 'proof-engine', message: `the proof was written by engine ${proof.engine ? String(proof.engine).slice(0, 12) : '(none)'}, not ${pinned.slice(0, 12)} pinned at HEAD; run verify:release on HEAD again` });
    }
    if (proof.kind !== 'release') failures.push({ check: 'proof-kind', message: `the proof is a ${proof.kind} proof; only a release proof unlocks a deploy` });
    if (proof.result !== 'passed') failures.push({ check: 'proof-passed', message: `the proof result is ${proof.result}` });
    if (proof.sha !== head) failures.push({ check: 'proof-matches-head', message: `the proof was written for ${proof.sha}, not HEAD ${head}; run verify:release on HEAD (identical checks are reused)` });
    // The run log of HEAD, in the order runs ended: its latest release run must
    // have passed with every check really run, and no check may be open (its
    // latest real result failed, was killed or unavailable), whatever the times.
    const runs = readRunLog(commonDir, head);
    const latest = runs.filter((entry) => entry.kind === 'release').at(-1);
    if (!latest) failures.push({ check: 'proof-latest-release', message: `no release run of ${head} in its run log; run verify:release on HEAD` });
    else if (latest.engine !== pinned) {
      failures.push({ check: 'proof-latest-release', message: `the latest release run of ${head} was logged by engine ${latest.engine ? String(latest.engine).slice(0, 12) : '(none)'}, not the one pinned at HEAD; run verify:release on HEAD again` });
    } else if (latest.result !== 'passed' || latest.checks.some((check) => check.reused)) {
      failures.push({ check: 'proof-latest-release', message: `the latest release run of ${head} ${latest.result === 'passed' ? 'reused results' : latest.result} at ${latest.finishedAt}; run verify:release on HEAD again` });
    }
    const open = openChecks(runs, [], pinned ?? ENGINE_FILE_SHA256);
    if (open.length) failures.push({ check: 'proof-open-check', message: `open on ${head}: ${describeOpen(open)}; a run that really reruns them must pass, then verify:release on HEAD` });
    for (const target of targets) {
      if (!(proof.targets ?? []).includes(target)) failures.push({ check: 'proof-target', message: `the proof does not cover target ${target}` });
    }
    for (const check of proof.checks ?? []) {
      if (!check.external) continue;
      const issue = !check.specialised
        ? 'only a specialised check can come from elsewhere'
        : externalEvidenceIssue(git, String(check.external), proof.sha, proof.tree, externalSources);
      if (issue) failures.push({ check: 'proof-external', message: `${check.name}: ${issue}` });
    }
  }
  return { head, tree, proof, failures };
}

// ---------------------------------------------------------------- status and PR block

function countChecks(proof) {
  const counts = { run: 0, reused: 0, skipped: 0, external: 0 };
  for (const check of proof.checks ?? []) {
    if (check.result === 'skipped') counts.skipped += 1;
    else if (check.external) counts.external += 1;
    else if (check.reused) counts.reused += 1;
    else if (check.durationMs !== undefined) counts.run += 1;
  }
  return `${counts.run} run, ${counts.reused} reused, ${counts.skipped} out of scope${counts.external ? `, ${counts.external} external` : ''}`;
}

function externalEvidence(proof) {
  return (proof.checks ?? []).filter((check) => check.external).map((check) => `${check.name} (${check.external})`);
}

function describeProof(proof) {
  const external = externalEvidence(proof);
  return `${proof.kind} proof ${proof.result} (${countChecks(proof)}) on ${proof.sha.slice(0, 12)} at ${proof.finishedAt}${external.length ? `; external: ${external.join('; ')}` : ''}`;
}

export async function status(argv = [], { cwd = process.cwd(), env = cleanGitEnv(), log = (line) => console.log(line) } = {}) {
  const options = parseArgs(argv);
  const { commonDir, git } = resolveRepository(cwd, env);
  const sha = git(['rev-parse', '--verify', `${options.rev}^{commit}`]);
  const tree = git(['rev-parse', `${sha}^{tree}`]);
  const proof = readProofFor(commonDir, tree, sha);
  const open = openChecks(readRunLog(commonDir, sha));
  if (options.json) log(JSON.stringify(proof ? { ...proof, openChecks: open } : null, null, 2));
  else log(`${PREFIX} tree ${tree.slice(0, 12)}: ${proof ? describeProof(proof) : 'no proof yet'}${openSuffix(open)}.`);
  return { status: 0, proof };
}

export async function proofBlock(argv = [], { cwd = process.cwd(), env = cleanGitEnv(), log = (line) => console.log(line) } = {}) {
  const options = parseArgs(argv);
  const { commonDir, git } = resolveRepository(cwd, env);
  const sha = git(['rev-parse', '--verify', `${options.rev}^{commit}`]);
  const tree = git(['rev-parse', `${sha}^{tree}`]);
  const proof = readProofFor(commonDir, tree, sha);
  if (!proof) {
    log(`${PREFIX} no proof for tree ${tree}; run verify:pr first.`);
    return { status: 1 };
  }
  const config = await loadConfig(git, sha);
  const checks = proof.checks ?? [];
  const specialisedRun = checks.filter((check) => check.specialised && check.result === 'passed')
    .map((check) => (check.external ? `${check.name} (${check.external})` : check.name));
  const specialisedOut = checks.filter((check) => check.specialised && check.result === 'skipped').map((check) => check.name);
  const specialisedMissing = checks.filter((check) => check.specialised && check.result === 'unavailable').map((check) => check.name);
  const base = resolveBase(git, config);
  const replayed = checks.filter((check) => check.durationMs !== undefined).map((check) => check.name);
  const reusedOther = checks.filter((check) => check.reused && check.reusedFrom?.tree !== tree).map((check) => check.name);
  let integration;
  if (proof.base?.sha && base.sha && proof.base.sha !== base.sha) {
    integration = `base moved since the proof (${proof.base.sha.slice(0, 12)} -> ${base.sha.slice(0, 12)}): merge it and rerun ${proof.command}`;
  } else if (reusedOther.length) {
    integration = `base ${base.ref} ${(base.sha ?? '').slice(0, 12)}; checks replayed: ${replayed.join(', ') || 'none'}; reused from an identical earlier input: ${reusedOther.join(', ')}`;
  } else {
    integration = `base unchanged (${base.ref} ${(base.sha ?? '').slice(0, 12)})`;
  }
  // A pass is bound to the asked commit's own run log: its latest run must
  // have passed, with no open check, whatever proof its tree has.
  const runs = readRunLog(commonDir, sha);
  const open = openChecks(runs);
  const latest = runs.at(-1);
  const notPassed = !latest ? `no run of this commit; the proof is for ${proof.sha}`
    : open.length ? 'checks open on this commit'
      : latest.result !== 'passed' ? `its latest run is ${latest.kind} ${latest.result}` : null;
  const passed = proof.result === 'passed' && !notPassed;
  const lines = [
    '## Local proof',
    `- Commands: \`${proof.command}\``,
    `- Commit SHA: \`${sha}\``,
    `- Result: ${proof.result === 'passed' && notPassed ? `not passed (${notPassed})` : proof.result}, ${proof.kind} proof (${countChecks(proof)})`,
    `- Tree (\`git rev-parse <sha>^{tree}\`): \`${proof.tree}\``,
    `- Specialised checks (database, browser, mobile, corpus): run: ${specialisedRun.join(', ') || 'none'} / out of scope: ${specialisedOut.join(', ') || 'none'}${specialisedMissing.length ? ` / still needed: ${specialisedMissing.join(', ')}` : ''}`,
    `- Integration: ${integration}`,
  ];
  const external = externalEvidence(proof);
  if (external.length) lines.push(`- External evidence: ${external.join('; ')}`);
  if (open.length) lines.push(`- Open on this commit: ${describeOpen(open)}; a run that really reruns them must pass`);
  // A PR can change its own checks or hook rules: say so, for the owner's review.
  const scope = changedFiles(git, base, sha);
  // Two lists: a `!` glob of the config never takes back one of the engine's.
  const delivery = (scope?.files ?? []).filter((file) => matchesAny(file, DELIVERY_FILES) || matchesAny(file, config.deliveryFiles));
  // Every package.json the PR changes, root and workspaces: its scripts are
  // what the checks run, and it can hold tool config (jest, eslintConfig,
  // prettier, babel). Only a dependency or version change goes unflagged.
  for (const manifest of (scope?.files ?? []).filter((file) => file === 'package.json' || file.endsWith('/package.json'))) {
    if (!manifest.includes('node_modules/') && manifestChanged(git, scope.mergeBase, sha, manifest)) delivery.push(manifest);
  }
  if (delivery.length) lines.push(`- Delivery checks changed: ${delivery.join(', ')} (needs the owner's review)`);
  log(lines.join('\n'));
  return { status: passed ? 0 : 1, proof };
}

// ---------------------------------------------------------------- pre-push hook

/** Fields of a package.json that only pick dependencies; the lockfile is in every fingerprint. */
const MANIFEST_DEPENDENCY_FIELDS = [
  'version',
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'peerDependenciesMeta',
  'optionalDependencies',
  'bundleDependencies',
  'bundledDependencies',
];

/** A JSON value with its object keys sorted, so key order alone is no change. */
function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/**
 * Whether a package.json differs between two commits outside its dependency
 * and version fields: scripts and tool config (jest, eslintConfig, prettier,
 * babel, browserslist, workspaces) decide what the checks run. A file that
 * cannot be parsed counts as changed.
 */
function manifestChanged(git, from, to, manifest = 'package.json') {
  const fields = (rev) => {
    const text = git(['show', `${rev}:${manifest}`], { allowFailure: true });
    try {
      const json = text ? JSON.parse(text) : {};
      for (const field of MANIFEST_DEPENDENCY_FIELDS) delete json[field];
      return canonicalJson(json);
    } catch {
      return null;
    }
  };
  const before = fields(from);
  const after = fields(to);
  return before === null || after === null || before !== after;
}

/**
 * Files that define how a repository is checked; changing them needs the
 * owner's review: the engine, its config and hook, and the configs of the
 * tools the checks run (a weaker lint, type or test config passes more).
 */
export const DELIVERY_FILES = [
  CONFIG_FILE,
  'scripts/verify-local.mjs',
  'scripts/test-verify-local.mjs',
  '.githooks/**',
  'turbo.json',
  '**/eslint.config.*',
  '**/.eslintrc*',
  '**/tsconfig*.json',
  '**/jest.config.*',
  '**/vitest*.config.*',
  '**/playwright*.config.*',
  '**/babel.config.*',
  '**/.prettierrc*',
  '**/prettier.config.*',
  '**/.prettierignore',
  '**/.eslintignore',
  '**/.babelrc*',
  '**/jest.setup.*',
  '**/jest.resolver.*',
  '**/vitest.setup.*',
  '**/vitest.workspace.*',
  '**/e2e*.config.*',
  '**/pnpm-workspace.yaml',
  '**/deno.json',
  '**/deno.jsonc',
  '**/pyproject.toml',
  '**/pytest.ini',
  '**/tox.ini',
  '**/setup.cfg',
];

/**
 * Variables that narrow what a check runs: a "changed since" base (Jest via
 * scripts/run-jest-changed.js), Turbo's --affected range, a CI base revision.
 * A verify run strips them from the caller's environment.
 */
export const SCOPE_ENV = ['JEST_CHANGED_SINCE', 'TURBO_SCM_BASE', 'TURBO_SCM_HEAD', 'CI_BASE_REVISION', 'GITHUB_BASE_SHA'];

export const DEFAULT_FORBIDDEN = [
  '**/.env',
  '**/.env.*',
  '**/CLAUDE.local.md',
  '**/settings.local.json',
  '**/*.pem',
  '**/*.p12',
  '**/*.pfx',
  '**/*.jks',
  '**/*.keystore',
  '**/id_rsa',
  '**/id_ed25519',
  '**/service-account*.json',
];
const DEFAULT_ALLOWED_ENV = ['**/.env.example', '**/.env.*.example', '**/.env.sample', '**/.env.template'];

const SECRET_PATTERNS = [
  { name: 'private key', pattern: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/ },
  { name: 'AWS access key', pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'GitHub token', pattern: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{60,}\b/ },
  { name: 'Slack token', pattern: /\bxox[abprs]-[A-Za-z0-9-]{10,}/ },
  { name: 'Stripe live key', pattern: /\b(?:sk|rk)_live_[A-Za-z0-9]{20,}/ },
  { name: 'Anthropic key', pattern: /\bsk-ant-[A-Za-z0-9_-]{20,}/ },
  { name: 'OpenAI key', pattern: /\bsk-(?:proj-)?[A-Za-z0-9_-]{40,}/ },
];

const NULL_ID = /^0+$/;

/** Read many blobs with one `git cat-file --batch`; null when git cannot. */
export function readBlobs(root, env, entries, execute = spawnSync) {
  if (entries.length === 0) return [];
  const input = `${entries.map((entry) => entry.object).join('\n')}\n`;
  const result = execute('git', ['cat-file', '--batch'], { cwd: root, env, input, maxBuffer: 512 * 1024 * 1024 });
  if (result.error || result.status !== 0) return null;
  const output = result.stdout;
  const blobs = [];
  let offset = 0;
  for (const entry of entries) {
    const newline = output.indexOf(0x0a, offset);
    if (newline < 0) return null;
    // "<object> blob <size>", then the content and a newline: anything else
    // (missing object, wrong object or type, short output) fails closed.
    const [object, type, sizeText, extra] = output.subarray(offset, newline).toString('utf8').split(' ');
    const size = Number(sizeText);
    if (object !== entry.object || type !== 'blob' || extra !== undefined || !Number.isInteger(size) || size < 0) return null;
    const end = newline + 1 + size;
    if (end + 1 > output.length || output[end] !== 0x0a) return null;
    blobs.push({ file: entry.file, content: output.subarray(newline + 1, end).toString('utf8') });
    offset = end + 1;
  }
  return blobs;
}

/** Sizes of blobs by id, or null when git cannot answer for every one of them (fails closed). */
export function readBlobSizes(root, env, objects, execute = spawnSync) {
  if (objects.length === 0) return new Map();
  const result = execute('git', ['cat-file', '--batch-check'], { cwd: root, env, input: `${objects.join('\n')}\n`, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.error || result.status !== 0) return null;
  const sizes = new Map();
  for (const line of result.stdout.split('\n').filter(Boolean)) {
    const [object, type, sizeText, extra] = line.split(' ');
    const size = Number(sizeText);
    if (type !== 'blob' || extra !== undefined || !Number.isInteger(size) || size < 0) return null;
    sizes.set(object, size);
  }
  return objects.every((object) => sizes.has(object)) ? sizes : null;
}

/** Fast checks of what a push sends. Never runs a heavy suite. */
export async function prePush(remote, stdinText, {
  cwd = process.cwd(),
  env = cleanGitEnv(),
  log = (line) => console.log(line),
  error = (line) => console.error(line),
  now = () => Date.now(),
  readObjects = readBlobs,
} = {}) {
  const started = now();
  const { root, commonDir, git } = resolveRepository(cwd, env);
  const refs = stdinText.split('\n').map((line) => line.trim().split(/\s+/)).filter((parts) => parts.length === 4);
  const pushes = [];
  for (const [localRef, localSha, remoteRef, remoteSha] of refs) {
    if (NULL_ID.test(localSha) || localSha === remoteSha) continue;
    const commit = git(['rev-parse', '--verify', '--quiet', `${localSha}^{commit}`], { allowFailure: true });
    if (!commit) continue; // a tag on a non-commit object
    const fresh = git(['rev-list', '--max-count=1', commit, '--not', `--remotes=${remote}`], { allowFailure: true });
    if (fresh === '') continue;
    pushes.push({ localRef, remoteRef, sha: commit });
  }
  if (pushes.length === 0) {
    log(`${PREFIX} pre-push: nothing new to send; no check run.`);
    return { status: 0 };
  }

  let config = null;
  try {
    config = await loadConfig(git, pushes[0].sha);
  } catch (loadError) {
    config = normaliseConfig({});
    log(`${PREFIX} pre-push: ${loadError.message} Default fast checks only.`);
  }
  const problems = [];
  const head = git(['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'], { allowFailure: true });

  for (const push of pushes) {
    // Every version of a file the new commits add or change (a merge counts
    // against its first parent), not only the one left in the pushed commit:
    // a key added and removed again within one push still travels in its history.
    const raw = git(['log', '--no-renames', '--diff-filter=AMT', '--raw', '--no-abbrev', '--format=', '-z', '-m', '--first-parent',
      '--max-count=300', push.sha, '--not', `--remotes=${remote}`], { allowFailure: true }) ?? '';
    const tokens = raw.split('\0');
    const versions = new Map();
    for (let index = 0; index < tokens.length - 1; index += 1) {
      const meta = tokens[index].replace(/^\n+/, '');
      if (!meta.startsWith(':')) continue;
      const [, mode, , object] = meta.split(' ');
      const file = tokens[index + 1];
      index += 1;
      // A submodule entry names a commit of another repository, not a blob.
      if (!file || mode === '160000' || NULL_ID.test(object)) continue;
      versions.set(`${object}\0${file}`, { file, object });
    }
    if (versions.size === 0) continue;
    const tip = new Map();
    const listing = git(['ls-tree', '-r', '-z', '--full-tree', push.sha]);
    for (const line of listing.split('\0').filter(Boolean)) {
      const tab = line.indexOf('\t');
      const [, type, object] = line.slice(0, tab).trim().split(/\s+/);
      if (type === 'blob') tip.set(line.slice(tab + 1), object);
    }
    const sizes = readBlobSizes(root, env, [...new Set([...versions.values()].map((version) => version.object))]);
    if (sizes === null) {
      problems.push(`could not size the ${versions.size} pushed file versions (git cat-file --batch-check failed), so the file checks did not run`);
      continue;
    }
    const reported = new Set();
    const report = (file, object, message) => {
      // Removing the file in a later commit does not take it out of what is pushed.
      const where = tip.get(file) === object ? '' : ' (in an earlier pushed commit: a later commit does not remove it from the history)';
      const line = `${file}: ${message}${where}`;
      if (!reported.has(line)) problems.push(line);
      reported.add(line);
    };
    const toScan = [];
    for (const { file, object } of versions.values()) {
      const size = sizes.get(object);
      const allowed = matchesAny(file, [...DEFAULT_ALLOWED_ENV, ...config.hook.allow]);
      if (!allowed && matchesAny(file, config.hook.forbidden)) {
        report(file, object, `forbidden file (secrets and keys stay out of git; allow it in ${CONFIG_FILE} hook.allow if it is public)`);
        continue;
      }
      if (config.hook.maxFileBytes && size > config.hook.maxFileBytes) {
        report(file, object, `${(size / 1024 / 1024).toFixed(1)} MB, over the ${(config.hook.maxFileBytes / 1024 / 1024).toFixed(0)} MB limit of ${CONFIG_FILE}`);
        continue;
      }
      if (size <= 2 * 1024 * 1024 && !matchesAny(file, config.hook.secretAllow)) toScan.push({ file, object, size });
    }
    const blobs = readObjects(root, env, toScan);
    if (blobs === null || blobs.length !== toScan.length) {
      problems.push(`could not read the ${toScan.length} pushed files (git cat-file --batch failed), so the secret scan did not run`);
      continue;
    }
    blobs.forEach(({ file, content }, position) => {
      if (content.includes('\0')) return;
      const found = SECRET_PATTERNS.find(({ pattern }) => pattern.test(content));
      if (found) report(file, toScan[position].object, `looks like a ${found.name}`);
    });
  }

  const hookShell = posixShell(env, process.platform, { repoDirs: process.platform === 'win32' ? repositoryDirs(git, root, commonDir) : [] });
  const hookProbe = config.hook.checks.length ? probeShell(hookShell, env) : { ok: true };
  if (!hookProbe.ok) problems.push(`the shell ${hookShell ?? '(none: no sh.exe of Git for Windows next to the git.exe on PATH)'} failed its sanity probe (${hookProbe.detail}); the hook checks cannot run`);
  for (const check of hookProbe.ok ? config.hook.checks : []) {
    if (pushes.some((push) => push.sha !== head)) {
      log(`${PREFIX} pre-push: ${check.name} skipped (it reads the checkout, and the pushed commit is not HEAD).`);
      continue;
    }
    const result = spawnSync(hookShell, ['-c', check.command], { cwd: root, env, encoding: 'utf8' });
    if (result.error || result.status !== 0) {
      problems.push(`${check.name} failed:\n${`${result.stdout ?? ''}${result.stderr ?? ''}`.trim()}`);
    }
  }

  for (const push of pushes) {
    const tree = git(['rev-parse', `${push.sha}^{tree}`]);
    // readProofFor can fall back to another commit on the same tree for display.
    // Rerunning verify:pr can reuse that work and establish this tip's own proof.
    const candidate = readProofFor(commonDir, tree, push.sha);
    const proof = candidate?.sha === push.sha && candidate.tree === tree && !candidate.stacked ? candidate : null;
    const runs = readRunLog(commonDir, push.sha);
    const open = openChecks(runs);
    const latest = runs.findLast((run) => !run.stacked);
    const destination = `${push.sha.slice(0, 12)} goes to ${push.remoteRef.replace(/^refs\/heads\//, '')}`;
    log(proof
      ? `${PREFIX} pre-push: ${push.localRef} ${push.sha.slice(0, 12)}: ${describeProof(proof)}${openSuffix(open)}.`
      : `${PREFIX} pre-push: ${push.localRef} ${push.sha.slice(0, 12)}: no proof yet; run ${config.commands.pr} before pushing.`);
    if (!proof) problems.push(`${destination} without a proof; run ${config.commands.pr} on it first`);
    else if (proof.result !== 'passed') problems.push(`${destination} with a proof that is ${proof.result}; ${config.commands.pr} must pass on it first`);
    else if (open.length) problems.push(`${destination} with a check still open (${describeOpen(open)}); a run that really reruns it must pass first`);
    else if (latest?.engine !== ENGINE_FILE_SHA256 || latest.tree !== tree || latest.result !== 'passed') {
      problems.push(`${destination} without a current passed run in its log; rerun ${config.commands.pr}`);
    }
  }

  const seconds = ((now() - started) / 1000).toFixed(1);
  if (problems.length) {
    error(`${PREFIX} pre-push: blocked in ${seconds} s:`);
    for (const problem of problems) error(`  - ${problem}`);
    return { status: 1, problems };
  }
  log(`${PREFIX} pre-push: fast checks passed in ${seconds} s.`);
  return { status: 0, problems };
}

// ---------------------------------------------------------------- CLI

function readStdin() {
  try {
    return readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

export async function main(argv = process.argv.slice(2)) {
  const [mode, ...rest] = argv;
  try {
    if (mode === 'pr' || mode === 'release') return (await verify(mode, rest)).status;
    if (mode === 'status') return (await status(rest)).status;
    if (mode === 'proof-block') return (await proofBlock(rest)).status;
    if (mode === 'hook') return (await prePush(rest[0] ?? 'origin', readStdin())).status;
    throw new UsageError('usage: verify-local.mjs <pr|release|status|proof-block|hook> [options]');
  } catch (caught) {
    console.error(`${PREFIX} ${caught.message}`);
    return caught instanceof UsageError ? 64 : 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main();
}
