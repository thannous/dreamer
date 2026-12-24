#!/usr/bin/env node
'use strict';

// Publishes the Supabase server (database migrations and Edge Functions) of
// production. What production runs is read first, and a publish that would erase
// code or migrations master does not have is refused.
//
// Not an npm script on purpose: @expo/fingerprint hashes the scripts of
// package.json, so adding one cuts the installed apps from over-the-air updates.

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const { createCleanCopy, vercelEnv } = require('./web-deploy');

const ROOT_DIR = path.resolve(__dirname, '..');
const PROJECT_REF = 'usuyppgsmmowzizhaoqj';
const API_URL = `https://api.supabase.com/v1/projects/${PROJECT_REF}`;
const CLI_ENTRY = path.join('node_modules', 'supabase', 'dist', 'supabase.js');
const USAGE = `Usage: node scripts/server-deploy.js <action>

plan                 Reads production and prints what a publish of HEAD would
                     change. Writes nothing.
prod                 Applies the pending migrations, then publishes every Edge
                     Function of supabase/config.toml. HEAD must be the fetched
                     origin/master with a passed npm run verify:release.
  --functions-first  Publishes the functions before the migrations: for a
                     migration that removes or renames what the old code uses.
  --include-older    Accepts pending migrations older than the newest applied one.
rollback <sha> [function...]
                     Publishes the functions of an earlier master commit again,
                     all of them or the ones named. Never touches the database.

Set SUPABASE_ACCESS_TOKEN in the environment; never commit it. Every publish
first saves the functions production runs under .git/server-deploys/.`;

function parseArgs(argv) {
  const [action, ...rest] = argv;
  if (action === '-h' || action === '--help') return { action: 'help' };
  const flags = new Set(rest.filter((value) => value.startsWith('-')));
  const names = rest.filter((value) => !value.startsWith('-'));
  const allowed = action === 'prod' || action === 'plan' ? ['--functions-first', '--include-older'] : [];
  const unknown = [...flags].filter((flag) => !allowed.includes(flag));
  if (!['plan', 'prod', 'rollback'].includes(action) || unknown.length) throw new Error(USAGE);
  if (action !== 'rollback' && names.length) throw new Error(USAGE);
  if (action === 'rollback' && !/^[0-9a-f]{7,40}$/i.test(names[0] ?? '')) throw new Error('A rollback needs the commit to go back to.');
  return {
    action,
    commit: action === 'rollback' ? names[0] : 'HEAD',
    only: action === 'rollback' ? names.slice(1) : [],
    functionsFirst: flags.has('--functions-first'),
    includeOlder: flags.has('--include-older'),
  };
}

function git(rootDir, ...args) {
  const result = spawnSync('git', args, { cwd: rootDir, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`git ${args[0]} failed: ${String(result.stderr || '').trim()}`);
  return result.stdout.trim();
}

/** The access token leaves this process's environment: only the calls to Supabase receive it. */
function takeToken(env) {
  const token = env.SUPABASE_ACCESS_TOKEN?.trim();
  delete env.SUPABASE_ACCESS_TOKEN;
  if (!token) throw new Error('SUPABASE_ACCESS_TOKEN is missing.');
  return token;
}

/** The functions a commit publishes: { slug: verify_jwt }. Each must be declared, or it would go out with other access rules. */
function declaredFunctions(source) {
  const config = fs.readFileSync(path.join(source, 'supabase', 'config.toml'), 'utf8');
  const declared = {};
  for (const [, slug, verify] of config.matchAll(/^\[functions\."?([\w-]+)"?\]\s*\nverify_jwt\s*=\s*(true|false)\s*$/gm)) declared[slug] = verify === 'true';
  const root = path.join(source, 'supabase', 'functions');
  const present = fs.readdirSync(root).filter((name) => fs.existsSync(path.join(root, name, 'index.ts'))).sort();
  if (present.join() !== Object.keys(declared).sort().join()) {
    throw new Error(`supabase/config.toml must declare verify_jwt for exactly the functions of supabase/functions (found ${present.join(', ')}; declared ${Object.keys(declared).join(', ')}).`);
  }
  return declared;
}

const localMigrations = (source) => fs.readdirSync(path.join(source, 'supabase', 'migrations'))
  .filter((name) => /^\d{14}_.*\.sql$/.test(name)).sort();

/** Where a published file sits in the repository. Its name depends on what published it. */
function repositoryPath(slug, name, entrypoint) {
  const strip = (value) => value.replace(/^file:\/\//, '').replace(/^\/tmp\/user_fn_[^/]+\/source\//, '');
  // The CLI: .../supabase/functions/api/index.ts, or api/index.ts when the function uses only its own folder.
  // The dashboard editor: from the entrypoint's folder.
  const known = /(?:^|\/)functions\/(.+)$/.exec(name)?.[1]
    ?? (entrypoint.includes(`functions/${slug}/`) && strip(name).startsWith(`${slug}/`) ? strip(name) : undefined);
  const from = (value) => path.posix.join('/', slug, slug, slug, value);
  const file = known ?? path.posix.join(slug, path.posix.relative(path.posix.dirname(from(strip(entrypoint))), from(strip(name))));
  // Also a guard: these names become paths when the source is saved.
  if (file.split('/').includes('..')) throw new Error(`unexpected file name ${name}`);
  return `supabase/functions/${file}`;
}

/** What production runs: applied migrations, and each function with its source files. */
async function readProduction(token, slugs, { fetch = globalThis.fetch } = {}) {
  const get = async (route, accept = 'application/json') => {
    const response = await fetch(`${API_URL}${route}`, { headers: { Authorization: `Bearer ${token}`, Accept: accept }, signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`Supabase answered ${response.status} to ${route}`);
    return response;
  };
  const [migrations, functions] = await Promise.all([
    get('/database/migrations').then((response) => response.json()),
    get('/functions').then((response) => response.json()),
  ]);
  const live = await Promise.all(functions.map(async ({ slug, version, status, verify_jwt: verifyJwt, entrypoint_path: entrypoint }) => {
    if (!slugs.includes(slug)) return { slug, version, status, verifyJwt, files: null };
    const response = await get(`/functions/${slug}/body`, 'multipart/form-data');
    const raw = Buffer.from(await response.arrayBuffer());
    const files = {};
    try {
      for (const part of (await new Response(raw, { headers: response.headers }).formData()).values()) {
        if (typeof part === 'string') continue;
        files[repositoryPath(slug, part.name, entrypoint ?? 'index.ts')] = Buffer.from(await part.arrayBuffer()).toString('utf8').replace(/\r\n/g, '\n');
      }
      if (!Object.keys(files).length) throw new Error('no file returned');
    } catch (error) {
      return { slug, version, status, verifyJwt, files: null, raw, unreadable: error.message };
    }
    return { slug, version, status, verifyJwt, files };
  }));
  return { migrations: migrations.map(({ version, name }) => `${version}_${name}`), functions: live };
}

const blobId = (content) => crypto.createHash('sha1').update(`blob ${Buffer.byteLength(content)}\0${content}`).digest('hex');

/** Every version of every server file that master, or the commit to publish, ever held. */
function knownBlobs(rootDir, commit) {
  const listed = git(rootDir, 'rev-list', '--objects', commit, 'origin/master', '--', 'supabase/functions');
  return new Set(listed.split('\n').map((line) => line.slice(0, 40)));
}

/** Compares production with a clean copy of the commit. */
function compare({ source, declared, live, known }) {
  const local = localMigrations(source);
  const versionOf = (name) => name.slice(0, 14);
  const applied = new Set(live.migrations.map(versionOf));
  const newest = [...applied].sort().at(-1) ?? '';
  const pending = local.filter((name) => !applied.has(versionOf(name)));
  const readLocal = (file) => {
    const full = path.join(source, file);
    return fs.existsSync(full) ? fs.readFileSync(full, 'utf8').replace(/\r\n/g, '\n') : null;
  };
  return {
    pending,
    older: pending.filter((name) => versionOf(name) < newest),
    foreignMigrations: live.migrations.filter((name) => !local.some((file) => versionOf(file) === versionOf(name))),
    functions: Object.entries(declared).map(([slug, verifyJwt]) => {
      const current = live.functions.find((item) => item.slug === slug);
      const files = Object.entries(current?.files ?? {});
      return {
        slug,
        version: current?.version ?? null,
        verifyJwt,
        accessChanges: Boolean(current) && current.verifyJwt !== verifyJwt,
        active: current?.status === 'ACTIVE',
        unreadable: current?.unreadable ?? null,
        changed: files.filter(([file, content]) => readLocal(file) !== content).map(([file]) => file),
        unmerged: files.filter(([, content]) => !known.has(blobId(content))).map(([file]) => file),
      };
    }),
    untouched: live.functions.filter((item) => !(item.slug in declared)).map((item) => item.slug),
  };
}

function describe(comparison) {
  const list = (names) => names.map((name) => `\n    ${name}`).join('');
  return [
    `Migrations to apply: ${comparison.pending.length || 'none'}${list(comparison.pending.map((name) => (comparison.older.includes(name) ? `${name} (older than the newest applied one)` : name)))}`,
    ...comparison.functions.map((item) => {
      const source = item.unreadable ? 'source unreadable' : item.changed.length ? `${item.changed.length} file(s) change` : 'same source';
      const state = item.version === null ? 'new' : `version ${item.version}, ${source}`;
      return `${item.slug}: ${state}${item.accessChanges ? `, verify_jwt becomes ${item.verifyJwt}` : ''}`;
    }),
    ...(comparison.untouched.length ? [`Not in this repository, left alone: ${comparison.untouched.join(', ')}`] : []),
  ].join('\n  ');
}

/** Why a publish of this commit must not start. */
function refusals(comparison, { includeOlder }) {
  const reasons = [];
  if (comparison.foreignMigrations.length) {
    reasons.push(`Production has migrations this commit does not: ${comparison.foreignMigrations.join(', ')}. Merge them into master first.`);
  }
  for (const { slug, unmerged, unreadable } of comparison.functions) {
    if (unreadable) reasons.push(`The source of ${slug} in production cannot be compared with master (${unreadable}).`);
    if (unmerged.length) reasons.push(`Production runs a version of ${slug} that was never on master, which this publish would erase: ${unmerged.join(', ')}. Merge it first.`);
  }
  if (comparison.older.length && !includeOlder) {
    reasons.push(`${comparison.older.join(', ')}: older than the newest applied migration. Check that they still apply after it, then add --include-older.`);
  }
  return reasons;
}

/** Keeps what production ran before a publish, beside the release proofs, for the next rollback. */
function saveProduction(rootDir, { action, commit, live, comparison, now = new Date() }) {
  const common = git(rootDir, 'rev-parse', '--path-format=absolute', '--git-common-dir');
  const dir = path.join(common, 'server-deploys', `${now.toISOString().replace(/[:.]/g, '-')}-${commit.slice(0, 8)}`);
  for (const { slug, files, raw } of live.functions) {
    if (raw) {
      fs.mkdirSync(path.join(dir, slug), { recursive: true });
      fs.writeFileSync(path.join(dir, slug, 'body.multipart'), raw);
    }
    for (const [file, content] of Object.entries(files ?? {})) {
      const target = path.join(dir, slug, file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, content);
    }
  }
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'report.json'), `${JSON.stringify({
    action, commit, at: now.toISOString(), appliedBefore: live.migrations,
    versionsBefore: Object.fromEntries(live.functions.map((item) => [item.slug, item.version])),
    migrations: action === 'rollback' ? [] : comparison.pending,
  }, null, 2)}\n`);
  return dir;
}

function checkCli(rootDir) {
  const pinned = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')).devDependencies.supabase;
  const installed = JSON.parse(fs.readFileSync(path.join(rootDir, 'node_modules', 'supabase', 'package.json'), 'utf8')).version;
  if (installed !== pinned) throw new Error(`Supabase CLI ${installed} is installed instead of ${pinned}: run npm ci.`);
  return path.join(rootDir, CLI_ENTRY);
}

function runCli(entry, args, { cwd, env }) {
  const result = spawnSync(process.execPath, [entry, ...args], { cwd, env, stdio: 'inherit' });
  if (result.status !== 0) throw new Error(`supabase ${args.slice(0, 2).join(' ')} failed (${result.signal ?? result.status}).`);
}

async function guardProductionPublish() {
  const { assertSitePublishProof } = await import('./check-site-publish-proof.mjs');
  return assertSitePublishProof({ root: ROOT_DIR, label: 'the Supabase server', targets: ['app'] });
}

const contains = (rootDir, commit, ancestor) =>
  spawnSync('git', ['merge-base', '--is-ancestor', ancestor, commit], { cwd: rootDir }).status === 0;

/** The full SHA of a commit that was on master. */
function masterCommit(rootDir, ref) {
  git(rootDir, 'fetch', '--quiet', 'origin', 'master');
  const commit = git(rootDir, 'rev-parse', '--verify', `${ref}^{commit}`);
  if (!contains(rootDir, 'origin/master', commit)) {
    throw new Error(`${ref} was never on master: a rollback goes back to a published commit.`);
  }
  return commit;
}

async function main(argv = process.argv.slice(2), deps = {}) {
  const {
    rootDir = ROOT_DIR, env = process.env, log = console.log, guard = guardProductionPublish,
    production = readProduction, cli = checkCli, run = runCli,
  } = deps;
  const options = parseArgs(argv);
  if (options.action === 'help') return log(USAGE);
  const token = takeToken(env);

  let commit;
  let behind = false;
  if (options.action === 'prod') {
    const accepted = await guard();
    log(accepted.message);
    commit = accepted.head;
  } else if (options.action === 'rollback') commit = masterCommit(rootDir, options.commit);
  else {
    git(rootDir, 'fetch', '--quiet', 'origin', 'master');
    commit = git(rootDir, 'rev-parse', 'HEAD');
    behind = !contains(rootDir, commit, 'origin/master');
  }

  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'noctalia-server-'));
  try {
    const source = createCleanCopy(commit, { rootDir, parentDir: temp });
    const all = declaredFunctions(source);
    const missing = options.only.filter((slug) => !(slug in all));
    if (missing.length) throw new Error(`${missing.join(', ')}: not a function of ${commit.slice(0, 8)}.`);
    const declared = options.only.length ? Object.fromEntries(options.only.map((slug) => [slug, all[slug]])) : all;
    const slugs = Object.keys(declared);
    const known = knownBlobs(rootDir, commit);
    const live = await production(token, slugs);
    const comparison = compare({ source, declared, live, known });

    if (options.action === 'rollback') {
      log(`Rollback of ${slugs.join(', ')} to ${commit}. The database stays as it is.`);
      const unreadable = comparison.functions.filter((item) => item.unreadable).map((item) => item.slug);
      if (unreadable.length) log(`Saved as received, without its file names: ${unreadable.join(', ')}.`);
      if (comparison.foreignMigrations.length) log(`Applied since that commit, and kept:\n    ${comparison.foreignMigrations.join('\n    ')}`);
    } else {
      log(`Production compared with ${commit}:\n  ${describe(comparison)}`);
      if (behind) return log('This checkout is behind origin/master: update it, then run plan again. Nothing was written.');
      const reasons = refusals(comparison, options);
      if (options.action === 'plan') return log(reasons.length ? `A publish would be refused:\n- ${reasons.join('\n- ')}` : 'A publish would be accepted. Nothing was written.');
      if (reasons.length) throw new Error(`publish refused, nothing was written:\n- ${reasons.join('\n- ')}`);
    }

    const entry = cli(rootDir);
    log(`What production ran is saved in ${saveProduction(rootDir, { action: options.action, commit, live, comparison })}`);

    const { VERCEL_CLI_USE_NATIVE_BINARY: _vercelOnly, ...allowed } = vercelEnv(env);
    const context = { cwd: source, env: { ...allowed, SUPABASE_ACCESS_TOKEN: token, SUPABASE_HOME: path.join(temp, 'cli-home'), DO_NOT_TRACK: '1' } };
    const steps = [{ name: 'functions', args: ['functions', 'deploy', ...slugs, `--remote=${PROJECT_REF}`, '--use-api', '--yes'] }];
    if (options.action === 'prod' && comparison.pending.length) {
      const migrations = { name: 'migrations', args: ['db', 'push', `--remote=${PROJECT_REF}`, '--skip-vault', '--yes', ...(comparison.older.length ? ['--include-all'] : [])] };
      steps.splice(options.functionsFirst ? 1 : 0, 0, migrations);
    }
    const done = [];
    for (const step of steps) {
      try {
        run(entry, step.args, context);
      } catch (error) {
        throw new Error(`${error.message} Published before it: ${done.join(', ') || 'nothing'}. Part of the ${step.name} may be live: run plan, then the same command again.`);
      }
      done.push(step.name);
    }

    // The CLI's word is not enough: read production again.
    const after = compare({ source, declared, live: await production(token, slugs), known });
    const wrong = [
      ...(options.action === 'prod' ? after.pending.map((name) => `${name} is not applied`) : []),
      ...after.functions.filter((item) => item.unreadable || item.changed.length || item.accessChanges || !item.active).map((item) => `${item.slug} does not run this commit`),
    ];
    if (wrong.length) throw new Error(`published, but production does not match ${commit}: ${wrong.join('; ')}.`);
    log(`Production runs ${commit}: ${after.functions.map((item) => `${item.slug} v${item.version}`).join(', ')}.`);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`[server-deploy] ${error.message || error}`);
    process.exit(1);
  });
}

module.exports = { PROJECT_REF, compare, declaredFunctions, knownBlobs, main, parseArgs, readProduction, refusals };
