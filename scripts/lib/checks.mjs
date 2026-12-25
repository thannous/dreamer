// What scripts/ci-checks.mjs needs around the list of checks
// (ci-checks.config.mjs): git, globs, the shell its commands run in, and the
// files that decide how a change is checked. Node modules only.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const CONFIG_FILE = 'ci-checks.config.mjs';

// Variables that pin git to one repository: a check that creates its own must not inherit them.
const GIT_ENV = /^GIT_(?:DIR|WORK_TREE|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|COMMON_DIR|PREFIX|NAMESPACE|QUARANTINE_PATH)$/;

/** Variables that narrow what a check runs: a caller's value never reaches it. */
export const SCOPE_ENV = ['JEST_CHANGED_SINCE', 'TURBO_SCM_BASE', 'TURBO_SCM_HEAD', 'CI_BASE_REVISION', 'GITHUB_BASE_SHA'];

export function cleanGitEnv(env = process.env) {
  return Object.fromEntries(Object.entries(env).filter(([name]) => !GIT_ENV.test(name)));
}

/** Runs git in a directory: its output, or an error with what git said (null when a failure is allowed). */
export function createGit(cwd, env = cleanGitEnv()) {
  return (args, { allowFailure = false } = {}) => {
    const result = spawnSync('git', args, { cwd, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    if (!result.error && result.status === 0) return result.stdout.replace(/\n+$/, '');
    if (allowFailure) return null;
    throw new Error(`git ${args.join(' ')} failed: ${result.error ? result.error.message : (result.stderr || '').trim()}`);
  };
}

const KEYS = new Set(['name', 'command', 'when', 'masterOnly', 'byHand', 'parallel', 'requires', 'env']);

/** Refuses a list that would leave a check out without a word: an unknown key, a name used twice, a scope that takes nothing. */
export function assertChecks(checks) {
  const names = new Set();
  for (const check of checks) {
    if (!check.name || !check.command) throw new Error('every check needs a name and a command.');
    if (names.has(check.name)) throw new Error(`check ${check.name} is declared twice.`);
    names.add(check.name);
    const unknown = Object.keys(check).filter((key) => !KEYS.has(key));
    if (unknown.length) throw new Error(`check ${check.name}: unknown key ${unknown.join(', ')}.`);
    if (check.when && (!check.when.length || check.when[0].startsWith('!'))) {
      throw new Error(`check ${check.name}: \`when\` must start with a glob that takes files.`);
    }
  }
  return checks;
}

/** The configuration of a checkout. */
export async function loadConfig(root) {
  const { default: config } = await import(pathToFileURL(path.join(root, CONFIG_FILE)).href);
  assertChecks(config.checks);
  return config;
}

/** Glob to RegExp: `**` crosses directories, `*` and `?` do not, a trailing `/` matches a prefix. */
export function globToRegExp(glob) {
  const pattern = glob.endsWith('/') ? `${glob}**` : glob;
  let out = '';
  for (let i = 0; i < pattern.length; i += 1) {
    const char = pattern[i];
    if (char === '*' && pattern[i + 1] === '*') {
      const slash = pattern[i + 2] === '/';
      out += slash ? '(?:.*/)?' : '.*';
      i += slash ? 2 : 1;
    } else if (char === '*') out += '[^/]*';
    else if (char === '?') out += '[^/]';
    else out += char.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${out}$`);
}

const compiled = new Map();
function compiledGlob(glob) {
  if (!compiled.has(glob)) compiled.set(glob, globToRegExp(glob));
  return compiled.get(glob);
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

/**
 * The shell that runs the commands, which use sh syntax: /bin/sh, or on Windows
 * the sh of Git for Windows, three folders above what git calls its exec path
 * (<root>/mingw64/libexec/git-core). Null when there is none.
 */
export function posixShell(env = process.env, platform = process.platform, run = spawnSync) {
  if (platform !== 'win32') return '/bin/sh';
  const git = run('git', ['--exec-path'], { env, encoding: 'utf8' });
  if (git.error || git.status !== 0) return null;
  const root = path.win32.resolve(git.stdout.trim(), '../../..');
  return [path.win32.join(root, 'bin', 'sh.exe'), path.win32.join(root, 'usr', 'bin', 'sh.exe')].find((file) => existsSync(file)) ?? null;
}

/**
 * Files that define how a change is checked, for the owner's review: the list
 * of checks, what runs it, and the settings of the tools (a weaker lint, type
 * or test setting passes more). `deliveryFiles` of the configuration adds its own.
 */
const DELIVERY_FILES = [
  CONFIG_FILE, 'scripts/ci-checks.mjs', 'scripts/lib/checks.mjs', 'scripts/verify-pr.mjs', 'scripts/lib/push-guard.mjs',
  '.github/workflows/**', '.githooks/**',
  '**/eslint.config.*', '**/tsconfig*.json', '**/jest.config.*', '**/jest.setup.*', '**/babel.config.*',
  '**/vitest*.config.*', '**/vitest.setup.*', '**/e2e*.config.*', '**/deno.json', '**/deno.jsonc',
];

const DEPENDENCY_FIELDS = ['version', 'dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies', 'peerDependenciesMeta', 'bundledDependencies', 'bundleDependencies'];

/** Whether a package.json differs beyond its version and dependencies: its scripts and tool settings decide what the checks run. */
function manifestChanged(git, from, to, file) {
  const sorted = (_, value) => (value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value);
  const read = (rev) => {
    const manifest = JSON.parse(git(['show', `${rev}:${file}`], { allowFailure: true }) || '{}');
    for (const field of DEPENDENCY_FIELDS) delete manifest[field];
    return JSON.stringify(manifest, sorted);
  };
  try {
    return read(from) !== read(to);
  } catch {
    return true; // unreadable: for the owner to see
  }
}

/** The changed files that decide how the change is checked. A `!` glob of the configuration never takes back one listed here. */
export function changedDeliveryFiles(git, config, files, from, to) {
  const isManifest = (file) => /(?:^|\/)package\.json$/.test(file);
  return files.filter((file) => matchesAny(file, DELIVERY_FILES) || matchesAny(file, config.deliveryFiles ?? [])
    || (isManifest(file) && manifestChanged(git, from, to, file)));
}
