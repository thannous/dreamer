'use strict';

// ci-checks.config.mjs: the checks must exist, start for every file they read,
// and retain the former CircleCI validation portfolio. The frozen list below
// prevents an edit from silently dropping that coverage.

const { exec, execFile, execFileSync, spawnSync } = require('node:child_process');
const { appendFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { promisify } = require('node:util');

const ROOT = path.resolve(__dirname, '..');
const CHECKS = pathToFileURL(path.join(ROOT, 'scripts/lib/checks.mjs')).href;
const execFileAsync = promisify(execFile);

// The config is an ES module; Jest runs this project without ESM support.
const config = JSON.parse(execFileSync(process.execPath, [
  '--input-type=module',
  '-e',
  `const { default: config } = await import(${JSON.stringify(pathToFileURL(path.join(ROOT, 'ci-checks.config.mjs')).href)});
   process.stdout.write(JSON.stringify(config));`,
], { encoding: 'utf8' }));

const scriptsOf = (file) => JSON.parse(readFileSync(path.join(ROOT, file), 'utf8')).scripts;

const tracked = () => execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }).trim().split('\n');

/** The files a scope leaves out, by the matcher of ci-checks (an ES module). */
function outside(globs, files) {
  return outsideBatch([{ globs, files }])[0];
}

// Keep each comparison separate, but load the matcher once per batch.
function outsideBatch(scopes) {
  // Passing the full inventory through execFileSync's stdin can stall on macOS.
  const dir = mkdtempSync(path.join(tmpdir(), 'noctalia-verify-globs-'));
  try {
    const input = path.join(dir, 'scope.json');
    writeFileSync(input, JSON.stringify(scopes));
    const results = JSON.parse(execFileSync(process.execPath, [
      '--input-type=module', '-e',
      `import { readFileSync } from 'node:fs';
       import { matchesAny } from ${JSON.stringify(CHECKS)};
       const scopes = JSON.parse(readFileSync(process.argv[1], 'utf8'));
       const results = scopes.map(({ globs, files }) => files.filter((file) => !matchesAny(file, globs)));
       process.stdout.write(JSON.stringify(results));`,
      input,
    ], { encoding: 'utf8', maxBuffer: 64 << 20 }));
    if (results.length !== scopes.length || results.some((row) => !Array.isArray(row))) throw new Error('Incomplete scope results');
    return results;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const checkNamed = (name) => config.checks.find((check) => check.name === name);

async function typecheckInputs(project, files, run = execFileAsync) {
  const tsc = path.join(ROOT, 'node_modules/typescript7/bin/tsc');
  const args = [tsc, '-p', project, '--listFilesOnly', '--pretty', 'false', '--locale', 'en'];
  const { stdout } = await run(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 })
    .catch((error) => {
      // On a fresh checkout tsc can report a missing generated declaration
      // and still list the program. No other error can stand in for a list.
      const generated = project === 'tsconfig.test.json' ? '.expo/types/noctalia-router.d.ts' : 'expo-env.d.ts';
      const diagnostics = (error.stdout ?? '').split(/\r?\n/).filter((line) => /\berror TS\d+:/.test(line));
      const missing = /error TS6053: File '(.+)' not found\.$/.exec(diagnostics[0] ?? '');
      if (error.code === 1 && !error.signal && !error.killed && !error.stderr && diagnostics.length === 1
          && missing && path.resolve(ROOT, missing[1]) === path.join(ROOT, generated)) return error;
      const detail = diagnostics[0] || error.stderr || error.message;
      throw new Error(`tsc --listFilesOnly for ${project} failed (${error.signal ?? error.code}): ${detail}`, { cause: error });
    });
  const read = stdout.split('\n').map((line) => path.relative(ROOT, line.trim()).split(path.sep).join('/')).filter((file) => files.has(file));
  if (!read.length) throw new Error(`tsc --listFilesOnly for ${project} listed no tracked files`);
  return read;
}

const WINDOWS_DENO_RECORDER = `
const childProcess = require('node:child_process');
const realSpawnSync = childProcess.spawnSync;
let denoCalls = 0;
childProcess.spawnSync = function (command, args, options) {
  if (command !== 'deno') return realSpawnSync.apply(this, arguments);
  denoCalls += 1;
  fs.writeFileSync(path.join(process.env.SCOPE_READS_DIR, process.pid + '-' + denoCalls + '.deno'), args.map((arg) => arg + '\\0').join(''));
  const env = { ...(options.env || process.env) };
  delete env.NODE_OPTIONS;
  if (process.env.SCOPE_NODE_OPTIONS_SET) env.NODE_OPTIONS = process.env.SCOPE_NODE_OPTIONS;
  return realSpawnSync.call(this, command, args, { ...options, env });
};
syncBuiltinESMExports();
`;

// Records, in each Node process, the repository files that repository code
// reads (a tool reading for itself, such as Jest's haste map, does not count).
const READ_RECORDER = `'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const { syncBuiltinESMExports } = require('node:module');
const root = process.env.SCOPE_READS_ROOT;
const reads = new Set();
function record(target) {
  if (target instanceof URL) target = fileURLToPath(target);
  if (typeof target !== 'string') return;
  const relative = path.relative(root, path.resolve(target));
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative) || relative.split(path.sep)[0] === 'node_modules') return;
  const file = relative.split(path.sep).join('/');
  // An earlier tool-only read is not evidence that repository code read it.
  if (reads.has(file)) return;
  const limit = Error.stackTraceLimit;
  Error.stackTraceLimit = 100;
  const stack = new Error().stack.split('\\n').slice(3);
  Error.stackTraceLimit = limit;
  if (stack.some((line) => line.includes(root + path.sep) && !line.includes(path.sep + 'node_modules' + path.sep))) {
    reads.add(file);
  }
}
for (const [owner, names] of [[fs, ['readFileSync', 'readFile', 'openSync', 'open', 'readdirSync', 'readdir', 'createReadStream']],
  [fs.promises, ['readFile', 'open', 'readdir']]]) {
  for (const name of names) {
    const original = owner[name];
    owner[name] = function (target, ...rest) { record(target); return original.call(this, target, ...rest); };
  }
}
syncBuiltinESMExports();
process.on('exit', () => fs.writeFileSync(path.join(process.env.SCOPE_READS_DIR, process.pid + '.reads'), [...reads].join('\\n')));
`;

// Every command the CircleCI portfolio ran before validation moved here (PR
// #418, master 3e93154). Frozen: a release must keep running each of them.
// Left out: the dependency installs, the CircleCI-only Jest timing history and
// the tests of the pipeline's own change classifier, removed with it.
const FORMER_CI_STEPS = [
  'deno check', 'deno test',
  'npm run boundaries:check', 'npm run dependencies:check', 'npm run docs:build', 'npm run docs:check',
  'npm run lint', 'npm run lint:scripts', 'npm run test:analysis-authorization:db', 'npm run test:changed',
  'npm run test:e2e:backend', 'npm run test:fast', 'npm run test:file', 'npm run test:testerarmy:guards',
  'npm run test:testerarmy:site', 'npm run test:testerarmy:typecheck', 'npm run typecheck',
  'npm run typecheck:app', 'npm run typecheck:tests',
  'scripts/check-db-contract.test.js', 'scripts/check-monorepo-boundaries.js',
  'scripts/dream-images-auth-user-policy-migration.test.js', 'scripts/guest-chat-route-contract.test.js',
  'scripts/guest-qa-passport-migration.test.js', 'scripts/interpretation-entitlement-migration.test.js',
  'scripts/mobile-release.js', 'scripts/product-analytics-migration.test.js',
  'scripts/product-analytics-schema-parity.test.js',
];

describe('ci-checks.config.mjs', () => {
  it('starts a check of the tooling for every file it loads and for a new Node, package set or command', () => {
    // A module their tests import but their list misses would let a pull request skip the check.
    const { existsSync, statSync } = require('node:fs');
    const MODULE = /\.(?:[cm]?js|tsx?)$/;
    const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+)['"](\.{1,2}\/[^'"]+)['"]/g;
    const resolve = (from, specifier) => {
      const base = path.posix.normalize(path.posix.join(path.posix.dirname(from), specifier));
      const candidates = [base, ...['.js', '.mjs', '.cjs', '.ts', '.tsx', '.json'].map((extension) => base + extension), `${base}/index.js`, `${base}/index.ts`];
      return candidates.find((candidate) => existsSync(path.join(ROOT, candidate)) && statSync(path.join(ROOT, candidate)).isFile()) ?? null;
    };
    const files = tracked();
    const scopedChecks = ['publish-guard', 'test-supabase-guard', 'backend-runner-guards', 'release-simulators', 'atlas-tools', 'iphone-sandbox-guards', 'reflection-launchers'].map(checkNamed);
    // The files each check names one by one (a whole-folder glob is read as text, not imported).
    const modules = files.filter((file) => MODULE.test(file));
    const unnamed = outsideBatch(scopedChecks.map(({ when }) => ({
      globs: when.filter((glob) => !glob.includes('**') && !glob.endsWith('/')), files: modules,
    })));
    const comparisons = [];
    for (const [index, { name, when }] of scopedChecks.entries()) {
      const excluded = new Set(unnamed[index]);
      const roots = modules.filter((file) => !excluded.has(file));
      expect({ name, roots: roots.length > 0 }).toEqual({ name, roots: true });
      const seen = new Set(roots);
      const queue = [...roots];
      while (queue.length) {
        const file = queue.pop();
        for (const [, specifier] of readFileSync(path.join(ROOT, file), 'utf8').matchAll(SPECIFIER)) {
          const target = resolve(file, specifier);
          if (target && !seen.has(target)) {
            seen.add(target);
            if (MODULE.test(target)) queue.push(target);
          }
        }
      }
      comparisons.push({ name, globs: when, files: [...seen] });
      // Besides the files: Node, the packages and the command.
      comparisons.push({ name, globs: when, files: ['.nvmrc', 'mise.toml', 'package.json', 'package-lock.json', 'ci-checks.config.mjs'] });
    }
    comparisons.push({ name: 'test-supabase-guard', globs: checkNamed('test-supabase-guard').when, files: ['jest.config.js', 'jest.setup.ts', 'babel.config.js'] });
    const missing = outsideBatch(comparisons);
    for (const [index, { name }] of comparisons.entries()) {
      expect({ name, missing: missing[index] }).toEqual({ name, missing: [] });
    }
    // Every pull request runs these, whatever it changes (jest-changed only stands in for jest-full).
    const always = config.checks.filter((check) => !check.when && !check.masterOnly && !check.byHand).map((check) => check.name);
    expect(always).toEqual(['node-runtime', 'repository-hygiene', 'boundaries', 'source-contracts', 'migration-grants', 'jest-full', 'jest-changed']);
  }, 120000);

  it('flags any EAS workflow, eas.json or release guard edit as a delivery check change', () => {
    const files = [
      '.eas/workflows/android-release-qualification.yml',
      '.eas/workflows/android-release-smoke.yml',
      '.eas/workflows/on-demand.yml',
      '.eas/workflows/new/nested.yaml',
      'eas.json',
      'scripts/check-android-release-ref.js',
      'scripts/check-android-release-gates.js',
    ];
    expect(outside(config.deliveryFiles, files)).toEqual([]);
  });

  it('checks named paths and platform siblings on every change', () => {
    // A moved file or an export added to one sibling fails no compiler, unit test or journey start.
    const contracts = config.checks.find((check) => check.name === 'source-contracts');
    expect(contracts).toBeDefined();
    for (const key of ['when', 'masterOnly', 'byHand']) expect(contracts[key]).toBeUndefined();
    expect(contracts.command).toBe('npm run paths:check && npm run siblings:check && npm run test:source-contracts && node --test scripts/eslint-noctalia-rules.test.cjs scripts/architecture-contract.test.mjs scripts/spec-contracts.test.mjs scripts/lib/mobile-publication.test.cjs');
    const scripts = scriptsOf('package.json');
    expect(scripts['paths:check']).toBe('node scripts/check-named-paths.cjs');
    expect(scripts['siblings:check']).toBe('node scripts/check-platform-siblings.cjs');
    expect(scripts['test:source-contracts']).toBe('node --test scripts/check-named-paths.test.cjs scripts/check-platform-siblings.test.cjs');
    for (const file of ['scripts/check-named-paths.cjs', 'scripts/check-named-paths.test.cjs',
      'scripts/check-platform-siblings.cjs', 'scripts/check-platform-siblings.test.cjs']) {
      expect(config.deliveryFiles).toContain(file);
    }
  });

  it('enforces index hygiene on every change and retains the complete warning scope', () => {
    // UI assertions cannot notice a newly tracked private file or a skipped CLI gate.
    const hygiene = config.checks.find((check) => check.name === 'repository-hygiene');
    expect(hygiene).toBeDefined();
    for (const key of ['when', 'masterOnly', 'byHand']) expect(hygiene[key]).toBeUndefined();
    expect(hygiene.command).toBe('npm run repository:hygiene && npm run test:repository-hygiene');
    const scripts = scriptsOf('package.json');
    expect(scripts.lint).toBe('npm run brand:check && npm run lint:warnings');
    expect(scripts['lint:warnings']).toBe('node scripts/check-lint-warnings.js');
    expect(scripts['repository:hygiene']).toBe('node scripts/check-repository-hygiene.cjs');
    expect(scripts['test:repository-hygiene']).toBe('node --test scripts/check-repository-hygiene.test.cjs');
    for (const file of ['scripts/lint-warnings-baseline.json',
      'scripts/check-lint-warnings.js', 'scripts/check-repository-hygiene.cjs']) {
      expect(config.deliveryFiles).toContain(file);
    }
  });

  it('checks the grants of new public tables on every change', () => {
    // A migration creating a public table without explicit grants only fails once deployed (42501).
    const check = config.checks.find((entry) => entry.name === 'migration-grants');
    expect(check).toBeDefined();
    for (const key of ['when', 'masterOnly', 'byHand']) expect(check[key]).toBeUndefined();
    expect(check.command).toBe('npm run migrations:grants && npm run test:migration-grants');
    const scripts = scriptsOf('package.json');
    expect(scripts['migrations:grants']).toBe('node scripts/check-migration-grants.cjs');
    expect(scripts['test:migration-grants']).toBe('node --test scripts/check-migration-grants.test.cjs');
    expect(config.deliveryFiles).toEqual(expect.arrayContaining(['scripts/check-migration-grants.cjs', 'scripts/check-migration-grants.test.cjs']));
  });

  it('names only npm scripts that exist in the package each command runs in', () => {
    const packages = { root: scriptsOf('package.json'), meditation: scriptsOf('apps/meditation/package.json') };
    const missing = [];
    for (const check of config.checks) {
      // `cd apps/meditation` moves every later command of the chain into that package.
      const [rootPart, meditationPart = ''] = check.command.split('cd apps/meditation');
      for (const [where, part] of [['root', rootPart], ['meditation', meditationPart]]) {
        for (const [, script] of part.matchAll(/npm run ([\w:-]+)/g)) {
          if (!Object.hasOwn(packages[where], script)) missing.push(`${check.name}: ${where} has no "${script}"`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('keeps every step of the former CircleCI portfolio, once', () => {
    const commands = config.checks.map((check) => check.command).join('\n');
    expect(FORMER_CI_STEPS.filter((step) => !commands.includes(step))).toEqual([]);
    for (const step of ['node scripts/mobile-release.js verify --app all', 'node --test scripts/ci-checks.test.mjs']) {
      expect({ step, runs: commands.split(step).length - 1 }).toEqual({ step, runs: 1 });
    }
  });

  it('runs the browser gates on a pull request, and leaves the campaigns to a machine', () => {
    // A missing browser on a touched zone is a failure, not a green pass.
    for (const [name, probe] of [['parcours-touches', 'probe parcours'], ['smoke-journeys', 'probe smoke']]) {
      const check = checkNamed(name);
      for (const key of ['masterOnly', 'byHand']) expect(check[key]).toBeUndefined();
      expect(check.requires.command).toBe(`node tools/e2e/pr-gate.mjs ${probe}`);
    }
    // The site campaign drives the docs/ that a build left.
    const scripts = scriptsOf('package.json');
    expect(checkNamed('testerarmy-site').command).toBe('npm run test:testerarmy:site');
    expect(scripts['test:testerarmy:site']).toBe('node tools/e2e/run.mjs site web');
    // The campaigns start from the whole list of journeys, in the four contexts of Dreamer.
    expect(checkNamed('testerarmy-dreamer').command.match(/run\.mjs dreamer web run/g)).toHaveLength(4);
  });

  it('e2e-backend needs the native Supabase runtime, never Docker, and really runs the journeys', () => {
    const check = config.checks.find((entry) => entry.name === 'e2e-backend');
    expect(check.command).toBe('npm run test:e2e:backend -- --mail --qualify-ti528');
    expect(check.requires.command).toBe('node scripts/check-native-supabase-runtime.cjs');
    expect(check.requires.hint).toContain('needs Linux glibc>=2.35 (WSL2 on Windows) or macOS 14+ Apple silicon');
    expect(JSON.stringify(config.checks.map((entry) => entry.requires?.command ?? ''))).not.toMatch(/docker|podman/i);
    expect(scriptsOf('package.json')['test:e2e:backend']).toBe('node ./scripts/run-backend-e2e.cjs');
  });

  it('keeps the former pre-push suite on a pull request', () => {
    const pr = config.checks.filter((check) => !check.masterOnly && !check.byHand);
    const commands = pr.map((check) => check.command).join('\n');
    for (const script of ['typecheck:app', 'typecheck:tests', 'lint', 'lint:scripts', 'test:changed', 'docs:build', 'docs:check']) {
      expect(commands).toMatch(new RegExp(`npm run ${script}(?![\\w:-])`));
    }
    expect(pr.find((check) => check.command.includes('docs:build')).when).toEqual(expect.arrayContaining(['docs-src/', 'data/']));
  });

  it('scopes the site check to every script the site build and check load', () => {
    // A script left out would let a pull request skip the site check
    // after changing what the build runs. strace found the list; this walk of
    // relative requires and spawned scripts keeps it complete.
    const site = config.checks.find((check) => check.name === 'site');
    const { existsSync, statSync } = require('node:fs');
    const isFile = (file) => existsSync(file) && statSync(file).isFile();
    const seen = new Set();
    const visit = (file) => {
      const relative = path.relative(ROOT, file).split(path.sep).join('/');
      if (seen.has(relative) || !isFile(file)) return;
      seen.add(relative);
      const source = readFileSync(file, 'utf8');
      for (const [, spec] of source.matchAll(/(?:require\(|from\s+|import\()\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
        const base = path.resolve(path.dirname(file), spec);
        const found = [base, `${base}.js`, `${base}.cjs`, `${base}.mjs`, `${base}.json`, path.join(base, 'index.js')].find(isFile);
        if (found) visit(found);
      }
      // runNodeScript('scripts/x.js') and path.join(ROOT_DIR, 'scripts', 'x.js').
      for (const [, name] of source.matchAll(/['"`](?:\.\/)?scripts\/([\w./-]+\.(?:c|m)?js)['"`]/g)) visit(path.join(ROOT, 'scripts', name));
      for (const [, name] of source.matchAll(/['"]scripts['"]\s*,\s*['"]([\w.-]+\.(?:c|m)?js)['"]/g)) visit(path.join(ROOT, 'scripts', name));
    };
    visit(path.join(ROOT, 'scripts/docs-build.js'));
    visit(path.join(ROOT, 'scripts/docs-check.js'));
    expect(seen.size).toBeGreaterThan(50);
    expect(outside(site.when, [...seen])).toEqual([]);
  });

  // The compiler inventories and the DB read recorder are independent.
  // Only these two cases overlap. Jest still reports each result separately.
  it.concurrent('scopes both typechecks to every tracked file the two tsc programs read', async () => {
    // A file tsc reads but TYPESCRIPT leaves out would let a PR changing only
    // that file skip both typechecks.
    const files = new Set(tracked());
    // Two independent lists. Drain both children even if either command fails.
    const read = (await runListings([
      () => typecheckInputs('tsconfig.json', files),
      () => typecheckInputs('tsconfig.test.json', files),
    ])).flat();
    expect(read.length).toBeGreaterThan(500);
    for (const name of ['typecheck-app', 'typecheck-tests']) {
      const check = checkNamed(name);
      expect({ name, outside: outside(check.when, [...new Set(read)]) }).toEqual({ name, outside: [] });
    }
  }, 60000);

  it('requires a usable list from each tsc project even when generated types are absent', async () => {
    const files = new Set(['app.ts']);
    const listing = path.join(ROOT, 'app.ts') + '\n';
    for (const [project, declaration] of [['tsconfig.json', 'expo-env.d.ts'], ['tsconfig.test.json', '.expo/types/noctalia-router.d.ts']]) {
      const diagnostic = `error TS6053: File '${path.join(ROOT, declaration)}' not found.\n`;
      const fail = (overrides) => async () => {
        throw Object.assign(new Error('tsc failed'), { code: 1, stdout: diagnostic + listing, ...overrides });
      };
      await expect(typecheckInputs(project, files, fail({}))).resolves.toEqual(['app.ts']);
      await expect(typecheckInputs(project, files, async () => ({ stdout: '' }))).rejects.toThrow(project);
      for (const error of [
        { stdout: diagnostic }, { stdout: diagnostic + 'error TS1234: invalid config\n' + listing },
        { stdout: diagnostic.replace(path.basename(declaration), 'other.d.ts') + listing },
        { signal: 'SIGTERM' }, { code: 'ENOENT' }, { code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' },
      ]) await expect(typecheckInputs(project, files, fail(error))).rejects.toThrow(project);
    }
  });

  it('scopes lint and lint-scripts to every file their import graph reaches', () => {
    // lint --changed lints a changed file and every file importing it, through
    // re-exports: a file outside a lint scope must reach no file it lints.
    const { lintScope } = require('./check-lint-warnings');
    const files = tracked();
    const read = (file) => readFileSync(path.join(ROOT, file), 'utf8');
    for (const [name, linted] of [['lint', () => true], ['lint-scripts', (file) => file.startsWith('scripts/')]]) {
      const check = checkNamed(name);
      const reached = lintScope({ changed: outside(check.when, files), files, read });
      expect({ name, reached: reached && reached.filter(linted) }).toEqual({ name, reached: [] });
    }
  });

  it('scopes react-compiler to every file it compiles and to what can change them all', () => {
    const { BASELINE, WHOLE_SCOPE, isSource } = require('./check-react-compiler.cjs');
    const check = checkNamed('react-compiler');
    expect(outside(check.when, [...tracked().filter(isSource), ...WHOLE_SCOPE, BASELINE, 'scripts/check-react-compiler.test.cjs'])).toEqual([]);
  });

  it('runs admission regressions for admission migrations and Edge functions', () => {
    const check = checkNamed('db-contracts');
    expect(check.command).toContain('&& npm run test:analysis-admission:db');
    expect(scriptsOf('package.json')['test:analysis-admission:db']).toBe('node scripts/verify-analysis-admission.mjs');
    expect(outside(check.when, [
      'supabase/migrations/20261025160000_refund_failed_text_analysis.sql',
      'supabase/migrations/20261025185137_deduplicate_analysis_admission_retries.sql',
      'supabase/functions/api/services/aiAdmission.ts',
      'scripts/verify-analysis-admission.mjs',
    ])).toEqual([]);
  });

  it.concurrent('scopes db-contracts to every tracked file its tests read', async () => {
    // These tests read migrations and sources as files, which no import graph
    // shows: they run here with every file they read recorded.
    const check = checkNamed('db-contracts');
    const dir = mkdtempSync(path.join(tmpdir(), 'noctalia-db-reads-'));
    try {
      writeFileSync(path.join(dir, 'recorder.cjs'), READ_RECORDER);
      await promisify(exec)(check.command, {
        cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20,
        env: { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --require ${JSON.stringify(path.join(dir, 'recorder.cjs'))}`, SCOPE_READS_ROOT: ROOT, SCOPE_READS_DIR: dir },
      });
      const files = new Set(tracked());
      const dirs = new Set([...files].flatMap((file) => file.split('/').slice(0, -1).map((_, index, parts) => parts.slice(0, index + 1).join('/'))));
      const reads = new Set(readdirSync(dir).filter((name) => name.endsWith('.reads'))
        .flatMap((name) => readFileSync(path.join(dir, name), 'utf8').split('\n'))
        // A directory listed stands for every file it holds.
        .flatMap((file) => (files.has(file) ? [file] : dirs.has(file) ? [`${file}/`] : [])));
      expect([...reads].filter((file) => file.startsWith('supabase/migrations/')).length).toBeGreaterThan(0);
      expect(outside(check.when, [...reads])).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 180000);

  it('scopes reflection-launchers to every file its tests read and every module Deno runs for them', () => {
    // A test there runs a Deno entry: a `deno` first on PATH records each call,
    // and `deno info` gives the local modules of each entry run.
    const check = checkNamed('reflection-launchers');
    const windows = process.platform === 'win32';
    const realDeno = windows ? 'deno' : execFileSync('sh', ['-c', 'command -v deno'], { encoding: 'utf8' }).trim();
    const dir = mkdtempSync(path.join(tmpdir(), 'noctalia-launcher-reads-'));
    try {
      writeFileSync(path.join(dir, 'recorder.cjs'), READ_RECORDER);
      // Deno honours NODE_OPTIONS: it gets the caller's, without the recorder.
      writeFileSync(path.join(dir, 'deno'), [
        '#!/bin/sh', `printf '%s\\0' "$@" > "$SCOPE_READS_DIR/$$.deno"`,
        'if [ -n "$SCOPE_NODE_OPTIONS_SET" ]; then export NODE_OPTIONS="$SCOPE_NODE_OPTIONS"; else unset NODE_OPTIONS; fi',
        `exec ${shellQuote(realDeno)} "$@"`, '',
      ].join('\n'), { mode: 0o755 });
      // Windows starts no shell script by name: there the same record is made where the tests start Deno.
      if (windows) appendFileSync(path.join(dir, 'recorder.cjs'), WINDOWS_DENO_RECORDER);
      const run = spawnSync(check.command, {
        cwd: ROOT, shell: true, encoding: 'utf8', maxBuffer: 64 << 20,
        env: {
          ...process.env, PATH: `${dir}${path.delimiter}${process.env.PATH}`,
          SCOPE_NODE_OPTIONS: process.env.NODE_OPTIONS ?? '', SCOPE_NODE_OPTIONS_SET: process.env.NODE_OPTIONS === undefined ? '' : '1',
          NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --require ${JSON.stringify(path.join(dir, 'recorder.cjs'))}`, SCOPE_READS_ROOT: ROOT, SCOPE_READS_DIR: dir,
        },
      });
      expect({ status: run.status, output: run.status === 0 ? '' : `${run.stdout}${run.stderr}` }).toEqual({ status: 0, output: '' });
      const files = new Set(tracked());
      const reads = new Set(readdirSync(dir).filter((name) => name.endsWith('.reads'))
        .flatMap((name) => readFileSync(path.join(dir, name), 'utf8').split('\n')).filter((file) => files.has(file)));
      const calls = readdirSync(dir).filter((name) => name.endsWith('.deno'))
        .map((name) => readFileSync(path.join(dir, name), 'utf8').split('\0').slice(0, -1));
      const entries = new Set(calls.filter((args) => args[0] === 'run').map((args) => args.slice(1).find((arg) => !arg.startsWith('-'))));
      expect(entries.size).toBeGreaterThan(0);
      for (const args of calls) {
        for (const arg of args.filter((entry) => entry.startsWith('--allow-read='))) {
          for (const file of arg.slice('--allow-read='.length).split(',')) if (files.has(file)) reads.add(file);
        }
      }
      for (const entry of entries) {
        const graph = JSON.parse(execFileSync(realDeno, ['info', '--no-lock', '--json', entry], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }));
        for (const { specifier } of graph.modules) {
          if (!specifier.startsWith('file:')) continue;
          const file = toRelative(fileURLToPath(specifier));
          if (files.has(file) && !file.split('/').includes('node_modules')) reads.add(file);
        }
      }
      expect(outside(check.when, [...reads])).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60000);

  it('runs benchmark contracts for a change to any benchmark manifest alone', () => {
    // These manifests can change the canonical command or browser version
    // without touching CI YAML. A browser journey cannot detect a skipped guard.
    expect(outside(checkNamed('ci-contracts').when, ['package.json', 'tools/e2e/package.json', 'tools/e2e/package-lock.json'])).toEqual([]);
  });

  it('checks each independent security graph when only its manifest or lockfile changes', () => {
    // A root-only success cannot detect a vulnerable independent installation.
    const projects = [
      ['root', ''],
      ['meditation', 'apps/meditation'],
      ['documentation', 'doc_web_interne/docs'],
      ['site', 'apps/site'],
    ];
    for (const [project, directory] of projects) {
      const check = checkNamed(`dependency-security${project === 'root' ? '' : `-${project}`}`);
      const files = ['package.json', 'package-lock.json'].map((file) => (directory ? `${directory}/${file}` : file));
      expect({ project, scope: check.env.DEPENDENCY_SECURITY_PROJECT, missing: outside(check.when, files) }).toEqual({ project, scope: project, missing: [] });
    }
  });

  it('typechecks TesterArmy on every change to the journeys', () => {
    const check = checkNamed('testerarmy-typecheck');
    expect(check.command).toBe('npm run test:testerarmy:typecheck');
    expect(checkNamed('testerarmy-tooling')).toMatchObject({ command: 'npm run test:testerarmy:guards', masterOnly: true, requires: check.requires });
    expect(outside(check.when, [
      'tools/e2e/tests/site.web.e2e.ts', 'tools/e2e/tests/nested/new.ts', 'tools/e2e/manual/probe.ts',
      'tools/e2e/site-fixtures.ts', 'tools/e2e/tsconfig.json', 'tools/e2e/package.json', 'tools/e2e/package-lock.json',
      'package.json', 'package-lock.json', '.nvmrc', 'mise.toml', 'ci-checks.config.mjs',
      'tools/e2e/README.md', 'docs-src/static/css/theme.css',
    ])).toEqual(['tools/e2e/README.md', 'docs-src/static/css/theme.css']);
  });

  it('runs the writers, Jest and the browsers one at a time, the site build last', () => {
    // The browser gates need the clean checkout, before docs:build rewrites tracked files
    // that lint-scripts reads.
    for (const name of ['node-runtime', 'jest-full', 'jest-changed', 'meditation', 'edge-functions', 'parcours-touches', 'smoke-journeys', 'site']) {
      expect({ name, parallel: Boolean(checkNamed(name).parallel) }).toEqual({ name, parallel: false });
    }
    const alone = config.checks.filter((check) => !check.parallel && !check.masterOnly && !check.byHand).map((check) => check.name);
    expect(alone[0]).toBe('node-runtime');
    expect(alone.slice(-3)).toEqual(['parcours-touches', 'smoke-journeys', 'site']);
    // The selector tests judge the same diff as the journeys it selects.
    const { when, env } = checkNamed('parcours-touches');
    expect(checkNamed('parcours-contracts')).toMatchObject({ when, env });
  });

  it('discovers every tracked Edge test in local and coverage commands', () => {
    // UI journeys cannot detect a worker suite silently omitted by a Deno path.
    const edgeTests = execFileSync('git', ['ls-files', '--', 'supabase/functions'], {
      cwd: ROOT, encoding: 'utf8',
    }).trim().split('\n')
      .filter((file) => file.endsWith('.test.ts'))
      .map((file) => file.slice('supabase/functions/'.length));
    expect(edgeTests.length).toBeGreaterThan(0);
    const commands = {
      local: config.checks.find((check) => check.name === 'edge-functions').command,
      coverage: scriptsOf('package.json')['test:coverage:edge'],
    };
    for (const [runner, command] of Object.entries(commands)) {
      const invocations = [...command.replace(/\\\r?\n/g, ' ').matchAll(/\bdeno test ([^;&\n]+)/g)];
      expect(invocations.length).toBeGreaterThan(0);
      const roots = invocations.flatMap(([, argumentsText]) =>
        argumentsText.trim().split(/\s+/).filter((argument) => !argument.startsWith('-'))
      );
      const omitted = edgeTests.filter((file) => !roots.some((root) =>
        file === root || file.startsWith(`${root.replace(/\/$/, '')}/`)
      ));
      expect({ runner, omitted }).toEqual({ runner, omitted: [] });
    }
  });
});

// ---- Every test file runs somewhere: a file no runner
// collects stays green while its code drifts red. The guard reads the check
// commands as ci-checks runs them (through npm scripts, `cd` and runner
// scripts) and asks Jest, vitest and the e2e CLI what those invocations collect.

// Deliberately collected by no check. Each entry needs its reason; the guard
// fails on an entry that no longer exists or that a check now collects.
const UNCOLLECTED = {};

// Journeys that no verification check runs, by design, per campaign: the
// journeys (globs under tools/e2e), the command that runs them (null: none in the
// repository) and why. `listed`: run.mjs command lines, as that command starts
// them, that the guard asks the e2e CLI about, to check that they select every
// journey the entry accepts; left out where the config refuses to load without a
// live stack, a test project or an owner's approval. The guard fails on an entry
// that accepts no journey, or whose command is no npm script nor file.
const UNCHECKED_JOURNEYS = {
  'Dreamer native Release suites': {
    journeys: ['tests/dreamer.mobile.e2e.ts', 'tests/dreamer.{billing,categorization,collection,reset-links}.mobile.e2e.ts'],
    runBy: 'npm run release:simulators',
    // Its mock and production suites (run.mjs sets E2E_NATIVE_MOCK_MODE from the Release receipt).
    listed: ['ios', 'android'].flatMap((platform) => [
      `E2E_NATIVE_MOCK_MODE=true node tools/e2e/run.mjs dreamer ${platform} run --exclude-tag contextual-backgrounds`,
      `E2E_NATIVE_MOCK_MODE=false node tools/e2e/run.mjs dreamer ${platform} run`,
    ]),
    reason: 'Release builds installed on leased simulators and emulators, run before a mobile Store submission (AGENTS.md): no check builds a native app',
  },
  'Dreamer native recovery journeys': {
    journeys: ['tests/dreamer-{essential-capture,voice,sync-account,recovery}.mobile.e2e.ts'],
    runBy: 'npm run release:simulators -- --suites backend',
    reason: 'the local-backend suite of the simulator campaign, on a QA Release build and its own local stack; e2e.config.ts loads them only beside that stack',
  },
  'Dreamer native personas': {
    journeys: ['tests/dreamer-personas.mobile.e2e.ts'],
    runBy: 'npm run release:simulators -- --personas',
    listed: ['E2E_NATIVE_MOCK_MODE=true E2E_PERSONAS=1 node tools/e2e/run.mjs dreamer ios run --tag personas'],
    reason: 'model-driven personas on the saved model login (npm run test:testerarmy:login), on simulator Release builds',
  },
  'Dreamer native visual captures': {
    journeys: ['tests/dreamer.{backgrounds,scroll}.mobile.e2e.ts'],
    runBy: 'npm run test:testerarmy:mobile -- dreamer ios --tag contextual-backgrounds',
    listed: [
      'E2E_NATIVE_MOCK_MODE=true node tools/e2e/run.mjs dreamer ios run --tag contextual-backgrounds',
      'E2E_SCROLL_DOGFOOD=synthetic200 node tools/e2e/run.mjs dreamer ios run --tag framerate',
    ],
    reason: 'the light and dark background matrices and the 200-dream scroll dogfood, reviewed on their own by hand on a mock Release (doc_web_interne/docs/tests-simulateurs.md): the simulator campaign leaves them out',
  },
  'Lucid and Meditation native': {
    journeys: ['tests/{lucid,meditation}.mobile.e2e.ts', 'tests/{lucid,meditation}-personas.mobile.e2e.ts'],
    runBy: 'npm run test:testerarmy:mobile -- lucid ios',
    listed: ['lucid', 'meditation'].flatMap((product) => ['0', '1'].map((personas) => `E2E_PERSONAS=${personas} node tools/e2e/run.mjs mobile ${product} ios`)),
    reason: 'by hand on an owned simulator or emulator with the app installed (meditation, android and E2E_PERSONAS=1 alike): the simulator campaign builds Dreamer only',
  },
  'Personas on the web': {
    journeys: ['tests/*-personas.web.e2e.ts'],
    runBy: 'npm run test:testerarmy:all',
    listed: ['dreamer', 'lucid', 'meditation'].map((product) => `E2E_PERSONAS=1 node tools/e2e/run.mjs ${product} web run --tag personas`),
    reason: 'model-driven personas on the saved model login (npm run test:testerarmy:login), in the full campaign: no proof spends model calls',
  },
  'QA environment switch': {
    journeys: ['tests/qa-environment.web.e2e.ts'],
    runBy: 'npm run test:e2e:backend',
    listed: ['E2E_QA_ENVIRONMENT=1 node tools/e2e/run.mjs backend web run'],
    reason: 'opt-in QA development build with a disposable backend; the ordinary backend campaign uses the standard app profile',
  },
  'Branch journeys': {
    journeys: ['tests/branch.web.e2e.ts'],
    runBy: 'npm run test:e2e:branch',
    reason: 'signs in the persistent accounts of the shared test Supabase project (doc_web_interne/docs/test-login.md); e2e.config.ts loads it only with that project\'s credentials',
  },
  'Bug bash explore': {
    journeys: ['tests/bugbash.setup.e2e.ts'],
    runBy: 'npm run test:bugbash:prerelease',
    reason: 'the setup of the model-driven explore (e2e.bugbash.config.ts) run before an app release; the repro tests under tests/bugbash run in bugbash-repros',
  },
  'Owner iPhone Apple sandbox': {
    journeys: ['tests/dreamer.iphone-sandbox.e2e.ts'],
    runBy: 'node tools/e2e/run-iphone-sandbox-local.mjs',
    reason: 'Apple sandbox purchases on the owner\'s iPhone, with the owner\'s approval (doc_web_interne/docs/revenuecat-qa-workflow.md)',
  },
  'Owner iPhone dogfood': {
    journeys: ['tests/dreamer.iphone-dogfood.e2e.ts'],
    runBy: null,
    reason: 'no repository command runs it: the e2e CLI with e2e.iphone-dogfood.config.ts, by hand, on the owner\'s approved iPhone with the candidate loaded',
  },
  'Native performance': {
    journeys: ['tests/dreamer.{main-pages-performance,native-performance}.e2e.ts'],
    runBy: null,
    reason: 'no repository command runs it: the e2e CLI with e2e.native-performance.config.ts, by hand, on an owner-approved phone with an installed Release',
  },
};

/** Whether a command names an npm script of the root package or a file it runs with node. */
function commandExists(command) {
  const words = shellCommands(command)[0].filter((word) => !/^[A-Za-z_]\w*=/.test(word));
  if (words[0] === 'npm' && words[1] === 'run') return Object.hasOwn(scriptsOf('package.json'), words[2]);
  return words[0] === 'node' && isFile(path.join(ROOT, words[1]));
}

const SOURCE_FILE = /\.[cm]?[jt]sx?$/;
// Named like a test here: *.test.*, *.spec.*, *.e2e.*, __tests__/, Deno's *_test.*, scripts' test-*.
const TEST_NAME = /(?:^|\/)__tests__\/|\.(?:test|spec|e2e)\.[cm]?[jt]sx?$|_test\.[cm]?[jt]sx?$|(?:^|\/)test-[^/]*$/;
const NODE_TEST = /(?:\bfrom\s*|\brequire\(\s*)['"]node:test['"]/;
const DENO_TEST = /\bDeno\.test\s*\(/;
// A test file registers cases; a tool named test-*.mjs or a fixture importing `after` does not.
const REGISTERS = /(?:^|[^.\w$])(?:describe|suite|it|test)(?:\.\w+)*\s*\(|\bDeno\.test\s*\(/m;
// Deno's default test file names, for a folder `deno test` is given.
const DENO_TEST_NAME = /(?:^|\/)(?:[^/]*[._])?test\.(?:ts|tsx|mts|js|mjs|jsx)$/;
const RELATIVE_IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+)['"](\.{1,2}\/[^'"]+)['"]/g;
// A file that hands files to Node's test runner: it spawns Node with an argument list opening on --test.
const SPAWNS_NODE_TEST = /\[\s*['"]--test['"]/;
// Such a file that finds its test files by pattern answers --list with the ones it hands over.
const LISTS_ITS_FILES = /['"]--list['"]/;
const PATH_LITERAL = /['"`]((?:\.{0,2}\/)?[\w@.-][\w@./-]*\.[cm]?[jt]sx?)['"`]/g;
// Node options that take the next word as their value.
const NODE_VALUE_OPTIONS = new Set(['-r', '--require', '--import', '--loader', '--experimental-loader', '--env-file', '--test-reporter', '--test-reporter-destination', '--test-name-pattern', '--test-concurrency']);

const toRelative = (file) => path.relative(ROOT, file).split(path.sep).join('/');
const isFile = (file) => statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;
const isDirectory = (file) => statSync(file, { throwIfNoEntry: false })?.isDirectory() ?? false;
const shellQuote = (word) => `'${word.replaceAll("'", "'\"'\"'")}'`;

/** The tracked files and the untracked ones git does not ignore: a test is caught before its commit. */
function workingFiles() {
  return execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 })
    .split('\0').filter((file) => file && isFile(path.join(ROOT, file)));
}

/** The simple commands of a shell line, as word lists (quotes joined, operators and groups dropped). */
function shellCommands(line) {
  const commands = [[]];
  let word = null;
  let quote = null;
  const end = () => { if (word !== null) commands.at(-1).push(word); word = null; };
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quote) {
      if (char === quote) quote = null; else word += char;
    } else if (char === "'" || char === '"') {
      quote = char;
      word ??= '';
    } else if (/\s/.test(char)) {
      end();
    } else if (';|&'.includes(char)) {
      end();
      commands.push([]);
      if (line[index + 1] === char) index += 1;
    } else {
      word = (word ?? '') + char;
    }
  }
  end();
  return commands.map((words) => words.filter((entry) => !['{', '}', '(', ')'].includes(entry))).filter((words) => words.length);
}

const E2E_DIR = path.join(ROOT, 'tools/e2e');
const E2E_RUNNER = 'tools/e2e/run.mjs';
const STARTS_E2E_RUNNER = /['"`]tools\/e2e\/run\.mjs['"`]/;
// run.mjs options that narrow what a run selects, and its other options that take a value.
const E2E_SELECTIONS = new Set(['--grep', '--grep-invert', '--tag', '--exclude-tag', '--tag-mode']);
const E2E_VALUED = new Set(['--changed-since', '--max-failures', '--max-duration', '--repeat-each', '--shard', '--release-receipt']);

/** The e2e run `node tools/e2e/run.mjs <parameters>` starts, read as run.mjs reads them; null when it runs no test. */
function e2eRun(parameters, env) {
  const words = [...parameters];
  if (['mobile', 'inspect', 'mcp'].includes(words[0]) && words.shift() !== 'mobile') return null;
  const [product = 'dreamer', platform = 'web', command = 'run', ...rest] = words;
  if (command !== 'run') return null;
  // A shard or a repeat runs part or more of the same selection: left out.
  const args = [];
  for (let index = 0; index < rest.length; index += 1) {
    if (E2E_SELECTIONS.has(rest[index])) args.push(rest[index], rest[index + 1]);
    if (E2E_SELECTIONS.has(rest[index]) || E2E_VALUED.has(rest[index])) index += 1;
  }
  const native = env.E2E_BUILD_PROFILE === 'local-backend' ? { E2E_NATIVE_JOURNEYS: '1' } : {};
  return { config: 'e2e.config.ts', env: { ...env, ...native, E2E_PRODUCT: product, E2E_PLATFORM: platform }, args };
}

/** The products the PR gate can launch for some change, each in its contexts, by the gate's own decisions. */
function gateRuns(mode, env) {
  if (mode !== 'parcours' && mode !== 'smoke') return [];
  const gate = pathToFileURL(path.join(E2E_DIR, 'pr-gate.mjs')).href;
  const launched = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e',
    `import { decideParcours, decideSmoke, gateContexts } from ${JSON.stringify(gate)};
     import { execFileSync } from 'node:child_process';
     const [mode, root] = process.argv.slice(1);
     const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 }).trim().split('\\n');
     const decision = mode === 'smoke' ? decideSmoke(files) : decideParcours(files, { model: true });
     process.stdout.write(JSON.stringify((decision.products ?? []).flatMap((product) => gateContexts(mode, product).map(({ args, environment }) => ({ product, args, environment })))));`,
    mode, ROOT], { encoding: 'utf8', maxBuffer: 64 << 20 }));
  return launched.map(({ product, args, environment }) => e2eRun([product, 'web', 'run', ...args], { ...env, ...environment }));
}

// Scripts that start tools/e2e/run.mjs themselves, and the runs each starts for
// its arguments. The guard fails on a script a check runs that starts run.mjs
// and is missing here.
const E2E_LAUNCHERS = {
  // Its own tag selections are left out: its parcours and smoke runs share the
  // journeys of a product between them.
  'tools/e2e/pr-gate.mjs': (args, env) => gateRuns(args[0], env),
  // One backend run on the local stack the script starts, with a mailbox for --mail.
  'scripts/run-backend-e2e.cjs': (args, env) => [{
    ...e2eRun(['backend', 'web', 'run', ...args.filter((arg) => arg !== '--mail')], env), mail: args.includes('--mail'),
  }],
};

// Share the existing six slots across all runners. Retain the command order
// and drain the children before a listing error escapes the verification copy.
async function runListings(tasks) {
  let next = 0;
  const results = [];
  const workers = await Promise.allSettled(Array.from({ length: Math.min(6, tasks.length) }, async () => {
    while (next < tasks.length) {
      const index = next++;
      results[index] = await tasks[index]();
    }
  }));
  for (const worker of workers) if (worker.status === 'rejected') throw worker.reason;
  return results;
}

async function listSelections(tools, runs) {
  // The backend config starts its stack only as a service of a run, never for a listing;
  // `--mail` reaches it as E2E_BACKEND_MAIL, which decides the mailbox journey's skip.
  const base = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('E2E_') && name !== 'NODE_OPTIONS'));
  const list = async ([key, { config, env, args, mail }]) => {
    const web = env.E2E_PLATFORM === 'web';
    const listing = await execFileAsync(process.execPath, [
      ...(web ? ['--import', './preload-web-matchers.mjs'] : []), 'node_modules/e2e/dist/cli/bin.js', 'list', '--config', config, ...args,
      // A run that selects nothing is an answer here, not a failure.
      '--pass-with-no-tests', '--reporter', 'json',
    ], {
      cwd: E2E_DIR, encoding: 'utf8', maxBuffer: 64 << 20,
      env: {
        ...base, E2E_TELEMETRY_DISABLED: '1', DO_NOT_TRACK: '1',
        // As `run.mjs list`: a stand-in device names the native target.
        ...(web ? {} : { E2E_DEVICE: env.E2E_PLATFORM === 'android' ? 'emulator-0000' : 'iPhone Simulator' }),
        ...(env.E2E_PRODUCT === 'backend' ? { E2E_BACKEND_MAIL: mail ? '1' : '0' } : {}),
        ...env,
      },
    }).catch((error) => { throw new Error(`e2e list --config ${config} ${args.join(' ')} with ${JSON.stringify(env)} failed:\n${error.stdout}${error.stderr}`); });
    const pairs = JSON.parse(listing.stdout).pairs ?? [];
    return [key, new Set(pairs.filter((pair) => pair.disposition === 'run').map((pair) => toRelative(path.resolve(E2E_DIR, pair.file))))];
  };
  const unique = new Map(runs.map((run) => [JSON.stringify(run), run]));
  const results = await runListings([
    ...tools.map(([tool, invocation]) => async () => [tool, await listedBy(tool, invocation)]),
    ...Array.from(unique, (entry) => () => list(entry)),
  ]);
  return { files: results.slice(0, tools.length), selections: new Map(results.slice(tools.length)) };
}

/** What one check command hands to each test runner, following npm scripts and `cd`. */
function runnerInvocations(command, cwd, found = { node: new Set(), deno: [], jest: [], vitest: [], scripts: new Set(), e2e: [], launches: [] }, depth = 0, env = {}) {
  if (depth > 8) throw new Error(`npm scripts nest too deeply under: ${command}`);
  for (let words of shellCommands(command)) {
    // Assignments reach the command and what it runs: an e2e run's selection reads them.
    const assigned = { ...env };
    for (; words.length && /^[A-Za-z_]\w*=/.test(words[0]); words = words.slice(1)) {
      assigned[words[0].slice(0, words[0].indexOf('='))] = words[0].slice(words[0].indexOf('=') + 1);
    }
    if (words[0] === 'npx') words = words.slice(1);
    const [program, ...args] = words;
    if (program === 'cd') {
      cwd = path.resolve(cwd, args[0] ?? ROOT);
    } else if (program === 'npm') {
      let name = null;
      let prefix = cwd;
      let extra = [];
      const [action, ...rest] = args;
      if (action === 'test' || action === 't') name = 'test';
      else if (action !== 'run' && action !== 'run-script') continue;
      for (let index = 0; index < rest.length; index += 1) {
        if (rest[index] === '--') { extra = rest.slice(index + 1); break; }
        if (rest[index] === '--prefix') prefix = path.resolve(cwd, rest[++index]);
        else if (!rest[index].startsWith('-') && name === null) name = rest[index];
      }
      const scripts = JSON.parse(readFileSync(path.join(prefix, 'package.json'), 'utf8')).scripts ?? {};
      // A missing script fails 'names only npm scripts that exist in the package each command runs in'.
      if (Object.hasOwn(scripts, name)) runnerInvocations([scripts[name], ...extra.map(shellQuote)].join(' '), prefix, found, depth + 1, assigned);
    } else if (program === 'node') {
      let index = 0;
      let test = false;
      for (; index < args.length && args[index].startsWith('-'); index += 1) {
        if (args[index] === '--test') test = true;
        if (NODE_VALUE_OPTIONS.has(args[index])) index += 1;
      }
      if (test) {
        for (const file of args.slice(index)) if (isFile(path.resolve(cwd, file))) found.node.add(toRelative(path.resolve(cwd, file)));
      } else if (args[index] && isFile(path.resolve(cwd, args[index]))) {
        const script = toRelative(path.resolve(cwd, args[index]));
        found.scripts.add(script);
        const parameters = args.slice(index + 1);
        // `run.mjs all web` is the full campaign, which starts run.mjs itself.
        if (script === E2E_RUNNER && parameters[0] === 'all') found.launches.push({ script: 'tools/e2e/full-campaign.mjs', args: parameters.slice(1), env: assigned });
        else if (script === E2E_RUNNER) found.e2e.push(e2eRun(parameters, assigned));
        else found.launches.push({ script, args: parameters, env: assigned });
      }
    } else if (program === 'deno' && args[0] === 'test') {
      const targets = args.slice(1).filter((word) => !word.startsWith('-'));
      found.deno.push(...(targets.length ? targets : ['.']).map((target) => path.resolve(cwd, target)));
    } else if (program === 'jest') {
      found.jest.push({ cwd, args });
    } else if (program === 'vitest') {
      found.vitest.push({ cwd, args: args[0] === 'run' ? args.slice(1) : args });
    }
  }
  return found;
}

/** The runner's own answer: the files a Jest or vitest invocation collects. */
async function listedBy(tool, { cwd, args }) {
  const local = (bin) => [path.join(cwd, 'node_modules', bin), path.join(ROOT, 'node_modules', bin)].find(isFile);
  const [bin, list] = tool === 'jest'
    ? [local('jest/bin/jest.js'), [...args, '--listTests', '--json']]
    : [local('vitest/vitest.mjs'), ['list', '--filesOnly', '--json', ...args]];
  const run = await execFileAsync(process.execPath, [bin, ...list], { cwd, encoding: 'utf8', maxBuffer: 64 << 20 })
    .catch((error) => { throw new Error(`${tool} ${list.join(' ')} (in ${toRelative(cwd) || '.'}) failed:\n${error.stdout}${error.stderr}`, { cause: error }); });
  const listed = JSON.parse(run.stdout.slice(run.stdout.indexOf('[')));
  return listed.map((entry) => toRelative(typeof entry === 'string' ? entry : entry.file));
}

/** Every test file (file → source), what collects each (file → how), and the kinds of collection seen. */
async function testCollection(checks, campaignRuns = []) {
  const files = workingFiles();
  const sources = new Map();
  const read = (file) => {
    if (!sources.has(file)) sources.set(file, readFileSync(path.join(ROOT, file), 'utf8'));
    return sources.get(file);
  };
  const tests = new Map();
  for (const file of files.filter((entry) => SOURCE_FILE.test(entry))) {
    const source = read(file);
    if ((TEST_NAME.test(file) || NODE_TEST.test(source) || DENO_TEST.test(source)) && REGISTERS.test(source)) tests.set(file, source);
  }
  const collected = new Map();
  const kinds = new Set();
  const take = (file, kind, how = kind) => {
    kinds.add(kind);
    if (!collected.has(file)) collected.set(file, how);
  };
  const found = { node: new Set(), deno: [], jest: [], vitest: [], scripts: new Set(), e2e: [], launches: [] };
  for (const check of checks) runnerInvocations(check.command, ROOT, found);
  for (const file of found.node) take(file, 'node --test');
  for (const target of found.deno) {
    const relative = toRelative(target);
    const taken = isDirectory(target) ? files.filter((file) => (!relative || file.startsWith(`${relative}/`)) && DENO_TEST_NAME.test(file)) : [relative];
    for (const file of taken) take(file, 'deno test');
  }
  const asked = new Set();
  const tools = [];
  for (const [tool, invocations] of [['jest', found.jest], ['vitest', found.vitest]]) {
    for (const invocation of invocations) {
      const { cwd, args } = invocation;
      if (tool === 'jest' && args.includes('--runTestsByPath')) {
        for (const file of args) if (isFile(path.resolve(cwd, file))) take(toRelative(path.resolve(cwd, file)), 'jest --runTestsByPath');
        continue;
      }
      const key = JSON.stringify([tool, cwd, args]);
      if (asked.has(key)) continue;
      asked.add(key);
      tools.push([tool, invocation]);
    }
  }
  // A journey runs when a check starts an e2e run, itself or through a launcher, whose listing selects it.
  const runs = found.e2e.filter(Boolean);
  for (const { script, args, env } of found.launches) {
    if (Object.hasOwn(E2E_LAUNCHERS, script)) runs.push(...E2E_LAUNCHERS[script](args, env).filter(Boolean));
    else if (isFile(path.join(ROOT, script)) && STARTS_E2E_RUNNER.test(read(script))) {
      throw new Error(`a check runs ${script}, which starts ${E2E_RUNNER}: add the runs it starts to E2E_LAUNCHERS (scripts/ci-checks-config.test.js)`);
    }
  }
  const { files: listings, selections } = await listSelections(tools, [...runs, ...campaignRuns]);
  for (const [tool, entries] of listings) for (const file of entries) take(file, tool);
  // A file that spawns `node --test` runs the test files it names; a file Node runs
  // as a test runs the test files it imports.
  const runByNode = new Set([...found.node, ...found.scripts]);
  const queue = [...collected.keys(), ...found.scripts];
  const seen = new Set();
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file) || !SOURCE_FILE.test(file) || !isFile(path.join(ROOT, file))) continue;
    seen.add(file);
    const source = read(file);
    const reached = [];
    if (SPAWNS_NODE_TEST.test(source)) {
      for (const [, literal] of source.matchAll(PATH_LITERAL)) {
        for (const base of [ROOT, path.dirname(path.join(ROOT, file))]) reached.push(toRelative(path.resolve(base, literal)));
      }
      if (LISTS_ITS_FILES.test(source)) reached.push(...JSON.parse(execFileSync(process.execPath, [file, '--list'], { cwd: ROOT, encoding: 'utf8' })));
    }
    if (runByNode.has(file)) {
      for (const [, specifier] of source.matchAll(RELATIVE_IMPORT)) {
        const base = path.resolve(path.dirname(path.join(ROOT, file)), specifier);
        const target = [base, ...['.js', '.mjs', '.cjs', '.ts', '.mts', '.cts'].map((extension) => base + extension)].find(isFile);
        if (target) reached.push(toRelative(target));
      }
    }
    for (const target of reached.filter((entry) => isFile(path.join(ROOT, entry)))) {
      runByNode.add(target);
      if (tests.has(target)) take(target, `run by ${file}`);
      queue.push(target);
    }
  }
  // The extra campaign listings only verify exceptions. They never give a
  // journey credit for running in a check.
  for (const run of runs) {
    for (const file of selections.get(JSON.stringify(run))) take(file, 'e2e list', `the e2e ${run.env.E2E_PRODUCT} ${run.env.E2E_PLATFORM} run`);
  }
  return { tests, collected, kinds, selections };
}

/** Where a test file of this kind gets collected. */
function whereToWire(file, source) {
  if (/\.e2e\.[cm]?[jt]sx?$/.test(file)) return 'select it in the `tests` of tools/e2e/e2e.config.ts for a product and platform a check runs (`node tools/e2e/run.mjs <product> <platform>`), or list its campaign in UNCHECKED_JOURNEYS';
  if (DENO_TEST.test(source)) return 'move it under a folder that a `deno test` of edge-functions names (EDGE_CHECKS in ci-checks.config.mjs)';
  if (NODE_TEST.test(source)) return 'add it to a `node --test` command of a check in ci-checks.config.mjs (or of the package.json script that check runs), or import it from a test file one collects';
  if (/\.perf\.test\./.test(file)) return 'move it under tests/perf, which the time-budgets check runs with vitest';
  if (file.startsWith('apps/meditation/')) return 'move it under apps/meditation/tests, which apps/meditation/jest.config.js collects';
  return 'move it under a root of a root Jest project whose testMatch takes it (jest.config.node.js, jest.config.journal.js, jest.config.expo.js)';
}

describe('test collection', () => {
  it('limits concurrent listings, keeps their order and propagates failures after the other workers finish', async () => {
    let active = 0;
    let peak = 0;
    const jobs = Array.from({ length: 14 }, (_, index) => async () => {
      active += 1;
      peak = Math.max(peak, active);
      await Promise.resolve();
      if (index % 2 === 0) await Promise.resolve();
      active -= 1;
      return index;
    });
    expect(await runListings(jobs)).toEqual([...jobs.keys()]);
    expect(peak).toBe(6);
    const error = new Error('listing failed');
    let finished = false;
    await expect(runListings([
      async () => { throw error; },
      async () => { await new Promise((resolve) => setTimeout(resolve, 0)); finished = true; },
    ])).rejects.toBe(error);
    expect(finished).toBe(true);
  });

  it('collects every test file in a check, save the listed exceptions', async () => {
    // Jest runs whole on every change: a test file added anywhere, or a command
    // that stops naming one, fails here.
    const campaigns = Object.entries(UNCHECKED_JOURNEYS);
    const runsOf = (listed) => listed.flatMap((command) => runnerInvocations(command, ROOT).e2e.filter(Boolean));
    const campaignRuns = campaigns.flatMap(([, { listed = [] }]) => runsOf(listed));
    const { tests, collected, kinds, selections } = await testCollection(config.checks, campaignRuns);
    // Each runner is in reach: an empty answer would let every file through or none.
    for (const kind of ['node --test', 'deno test', 'jest', 'jest --runTestsByPath', 'vitest', 'e2e list']) {
      expect({ kind, collects: kinds.has(kind) }).toEqual({ kind, collects: true });
    }
    // The journeys no check runs that a campaign of UNCHECKED_JOURNEYS accepts.
    const accepted = new Map([...tests.keys()].filter((file) => file.startsWith('tools/e2e/') && !collected.has(file)).flatMap((file) => {
      const campaign = campaigns.find(([, { journeys }]) => journeys.some((glob) => path.matchesGlob(file.slice('tools/e2e/'.length), glob)));
      return campaign ? [[file, campaign[0]]] : [];
    }));
    const orphans = [...tests.keys()].filter((file) => !collected.has(file) && !accepted.has(file) && !Object.hasOwn(UNCOLLECTED, file))
      .map((file) => `${file} is collected by no check: ${whereToWire(file, tests.get(file))}, or list it in UNCOLLECTED (scripts/ci-checks-config.test.js) with its reason`);
    expect(orphans).toEqual([]);
    const stale = Object.keys(UNCOLLECTED).flatMap((file) => {
      if (!tests.has(file)) return [`${file} is in UNCOLLECTED but is no test file of the working tree: remove the entry`];
      if (collected.has(file)) return [`${file} is in UNCOLLECTED but ${collected.get(file)} collects it: remove the entry`];
      return [];
    });
    for (const [campaign, { runBy, listed }] of campaigns) {
      const mine = [...accepted].filter(([, owner]) => owner === campaign).map(([file]) => file);
      if (!mine.length) stale.push(`${campaign} in UNCHECKED_JOURNEYS accepts no journey that no check runs: remove the entry`);
      if (runBy !== null && !commandExists(runBy)) stale.push(`${campaign} in UNCHECKED_JOURNEYS names \`${runBy}\`, which is no npm script of package.json nor a file`);
      const selected = new Set(runsOf(listed ?? []).flatMap((run) => [...selections.get(JSON.stringify(run))]));
      for (const file of listed ? mine.filter((entry) => !selected.has(entry)) : []) stale.push(`${file} is accepted by ${campaign} in UNCHECKED_JOURNEYS, whose listed runs do not select it`);
    }
    expect(stale).toEqual([]);
  }, 120000);

  it('counts a journey only for an e2e run the given checks start', async () => {
    // A journey file on disk is no proof: dropping the check that runs a campaign orphans its journeys.
    const journeys = async (checks, campaigns) => [...(await testCollection(checks, campaigns)).collected.keys()].filter((file) => file.startsWith('tools/e2e/tests/'));
    expect(await journeys([])).toEqual([]);
    const campaign = e2eRun(['site', 'web', 'run'], {});
    expect(await journeys([], [campaign])).toEqual([]);
    const site = await journeys([checkNamed('testerarmy-site')]);
    expect(site.length).toBeGreaterThan(0);
    expect(site.filter((file) => !path.matchesGlob(file, 'tools/e2e/tests/site*.web.e2e.ts'))).toEqual([]);
  }, 60000);
});
