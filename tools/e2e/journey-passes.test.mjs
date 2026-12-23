import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PASS_MAX_AGE_MS, REUSED, REUSE_BEFORE_ENV, REUSE_ENV, isJourneyFile, journeyContext, journeyInputs, passLookup, passName, passStore, readPass, recordPasses, withoutPassed } from './journey-passes.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const JOURNEY = 'tools/e2e/tests/dreamer-billing.web.e2e.ts';
const OTHER = 'tools/e2e/tests/dreamer-settings.web.e2e.ts';
const context = { product: 'dreamer', locale: 'en-US', featureSheets: true };

function scratch(t) {
  const root = mkdtempSync(join(tmpdir(), 'journey-passes-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' } }).trim();
  const write = (file, text) => { mkdirSync(dirname(join(root, file)), { recursive: true }); writeFileSync(join(root, file), text); };
  const commit = (message) => { git('add', '-A'); git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', message); return git('rev-parse', 'HEAD'); };
  git('init', '-q');
  write('app/index.tsx', 'app 1');
  write('README.md', 'doc 1');
  write('tools/dev-local/api-server.ts', 'local 1');
  write(JOURNEY, 'billing 1');
  write(OTHER, 'settings 1');
  write('tools/e2e/web-fixtures.ts', 'fixture 1');
  commit('first');
  const base = git('rev-parse', 'HEAD^{tree}');
  const environment = () => ({ VERIFY_LOCAL_KIND: 'pr', VERIFY_LOCAL_TREE: git('rev-parse', 'HEAD^{tree}'), VERIFY_LOCAL_BASE_TREE: base });
  const inputs = () => journeyInputs(root, environment());
  return { root, git, write, commit, inputs, environment };
}

test('a journey\'s inputs are the commit less the documents, the local backend and the other journeys', (t) => {
  const repo = scratch(t);
  const first = repo.inputs();
  const name = (inputs, file = JOURNEY) => passName(inputs, context, file, 'tests/x::title');
  assert.ok(first && name(first));
  // A document or the local development backend: no journey reads them, the passes stand.
  repo.write('README.md', 'doc 2');
  repo.write('tools/dev-local/api-server.ts', 'local 2');
  repo.write('doc_web_interne/docs/new.md', 'guide');
  repo.commit('docs');
  assert.equal(name(repo.inputs()), name(first));
  // The fix of one journey file: that journey runs again, the others keep their pass.
  repo.write(OTHER, 'settings 2');
  repo.commit('one journey');
  const fixed = repo.inputs();
  assert.equal(name(fixed), name(first));
  assert.notEqual(name(fixed, OTHER), name(first, OTHER));
  // The app, a fixture every journey imports, or a new file: every journey runs again.
  for (const [file, text] of [['app/index.tsx', 'app 2'], ['tools/e2e/web-fixtures.ts', 'fixture 2'], ['shared/new.ts', 'new']]) {
    const before = repo.inputs();
    repo.write(file, text);
    repo.commit(file);
    assert.notEqual(name(repo.inputs()), name(before), file);
    assert.notEqual(name(repo.inputs(), OTHER), name(before, OTHER), file);
  }
  // A journey file the commit does not hold has no name.
  assert.equal(name(repo.inputs(), 'tools/e2e/tests/absent.web.e2e.ts'), null);
});

test('only verify:pr\'s clean copy of the commit has inputs to name', (t) => {
  const repo = scratch(t);
  const env = repo.environment();
  assert.ok(journeyInputs(repo.root, env));
  // By hand in a checkout, or in a scratch repository of another tree.
  assert.equal(journeyInputs(repo.root, {}), null);
  assert.equal(journeyInputs(repo.root, { ...env, VERIFY_LOCAL_TREE: 'a'.repeat(40) }), null);
  assert.equal(journeyInputs(repo.root, { ...env, VERIFY_LOCAL_KIND: 'release' }), null);
  assert.equal(journeyInputs(repo.root, { ...env, VERIFY_LOCAL_KIND: undefined }), null);
  // An untracked file, then a modified one: the commit no longer says what ran.
  repo.write('app/untracked.tsx', 'x');
  assert.equal(journeyInputs(repo.root, env), null);
  rmSync(join(repo.root, 'app/untracked.tsx'));
  assert.ok(journeyInputs(repo.root, env));
  repo.write('app/index.tsx', 'edited');
  assert.equal(journeyInputs(repo.root, env), null);
});

test('a pass belongs to one journey in one product, language and feature-sheet context', (t) => {
  const inputs = scratch(t).inputs();
  const names = [
    passName(inputs, context, JOURNEY, 'a'),
    passName(inputs, context, JOURNEY, 'b'),
    passName(inputs, { ...context, locale: 'fr-FR' }, JOURNEY, 'a'),
    passName(inputs, { ...context, featureSheets: false }, JOURNEY, 'a'),
    passName(inputs, { ...context, product: 'lucid' }, JOURNEY, 'a'),
  ];
  assert.equal(new Set(names).size, names.length);
  assert.deepEqual(journeyContext({}), { product: 'dreamer', locale: 'en-US', featureSheets: false });
  assert.deepEqual(journeyContext({ E2E_PRODUCT: 'lucid' }), { product: 'lucid', locale: 'fr-FR', featureSheets: false });
  assert.deepEqual(journeyContext({ E2E_WEB_LOCALE: 'de-DE', EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED: 'true' }), { product: 'dreamer', locale: 'de-DE', featureSheets: true });
});

test('the passes the qualification returned are recorded, read back before the cut-off, and forgotten when old', (t) => {
  const repo = scratch(t);
  const inputs = repo.inputs();
  const revision = repo.git('rev-parse', 'HEAD');
  const store = passStore(join(repo.root, '.git'));
  const now = Date.parse('2026-11-30T12:00:00Z');
  const passes = [
    { testId: 'tests/dreamer-billing.web.e2e.ts::pays' },
    { testId: 'tests/dreamer-settings.web.e2e.ts::opens' },
    // A journey file the commit does not hold has no name.
    { testId: 'tests/absent.web.e2e.ts::x' },
  ];
  // No inputs (outside verify:pr's copy), or a run the qualification refused: nothing.
  assert.equal(recordPasses(store, { inputs: null, context, revision, run: 'run-1', passes, now }), 0);
  assert.equal(recordPasses(store, { inputs, context, revision, run: 'run-1', passes: null, now }), 0);
  assert.equal(recordPasses(store, { inputs, context, revision, run: 'run-1', passes, now }), 2);
  const name = passName(inputs, context, JOURNEY, 'tests/dreamer-billing.web.e2e.ts::pays');
  const pass = readPass(store, name, now + 1);
  assert.deepEqual({ revision: pass.revision, run: pass.run, testId: pass.testId, locale: pass.locale }, { revision, run: 'run-1', testId: 'tests/dreamer-billing.web.e2e.ts::pays', locale: 'en-US' });
  // A journey the run did not prove has no pass, and neither has another context.
  assert.equal(readPass(store, passName(inputs, context, JOURNEY, 'tests/dreamer-billing.web.e2e.ts::refunds'), now + 1), null);
  assert.equal(readPass(store, passName(inputs, { ...context, locale: 'fr-FR' }, JOURNEY, 'tests/dreamer-billing.web.e2e.ts::pays'), now + 1), null);
  // A pass recorded after the run's collection started is not read, and its age is counted
  // at that cut-off: the collection and the run, which read it at different times, agree.
  assert.equal(readPass(store, name, now), null);
  assert.ok(readPass(store, name, now + PASS_MAX_AGE_MS));
  assert.equal(readPass(store, name, now + PASS_MAX_AGE_MS + 1), null);
  assert.equal(readPass(store, name, undefined), null);
  // A file under another name, or of another format, is no pass.
  writeFileSync(join(store, `${'c'.repeat(64)}.json`), readFileSync(join(store, `${name}.json`)));
  assert.equal(readPass(store, 'c'.repeat(64), now + 1), null);
  // The next recording removes the files a day past their age, not those a run may still read.
  const stamp = (file, age) => utimesSync(join(store, file), new Date(now - age), new Date(now - age));
  stamp(`${'c'.repeat(64)}.json`, PASS_MAX_AGE_MS + 25 * 60 * 60 * 1000);
  stamp(`${name}.json`, PASS_MAX_AGE_MS + 60_000);
  recordPasses(store, { inputs, context, revision, run: 'run-2', passes: passes.slice(1), now });
  assert.equal(readdirSync(store).includes(`${'c'.repeat(64)}.json`), false);
  assert.equal(readdirSync(store).includes(`${name}.json`), true);
});

test('the filter leaves a passed journey out with its reason, and never brings a journey back', () => {
  const decision = { exclude: { smoke: 'la fumée PR joue ce parcours' }, relevance: { a: 1, b: 0.75 }, note: 'paiement' };
  const tests = [{ id: 'a', file: JOURNEY }, { id: 'b', file: JOURNEY }, { id: 'smoke', file: JOURNEY }];
  const out = withoutPassed(decision, tests, test => (test.id === 'b' ? null : { revision: 'abcdef0123456789' }));
  assert.deepEqual(out.exclude, { smoke: 'la fumée PR joue ce parcours', a: `${REUSED} (abcdef012345)` });
  assert.deepEqual(out.relevance, { b: 0.75 });
  assert.equal(out.note, `paiement; 1 parcours ${REUSED}`);
  // Nothing passed before: the zones' answer, untouched.
  assert.equal(withoutPassed(decision, tests, () => null), decision);
});

test('the lookup is off unless the gate asked for it, with the runner\'s cut-off, in verify:pr\'s copy', (t) => {
  const repo = scratch(t);
  const revision = repo.git('rev-parse', 'HEAD');
  const now = Date.now();
  const testId = 'tests/dreamer-billing.web.e2e.ts::pays';
  recordPasses(passStore(join(repo.root, '.git')), { inputs: repo.inputs(), context, revision, run: 'r', passes: [{ testId }], now: now - 1000 });
  const env = { ...repo.environment(), [REUSE_ENV]: '1', [REUSE_BEFORE_ENV]: String(now) };
  assert.equal(passLookup(repo.root, context, env)({ id: testId, file: JOURNEY }).revision, revision);
  assert.equal(passLookup(repo.root, context, env)({ id: 'tests/dreamer-billing.web.e2e.ts::other', file: JOURNEY }), null);
  assert.equal(passLookup(repo.root, context, { ...env, [REUSE_ENV]: '0' }), null);
  assert.equal(passLookup(repo.root, context, { ...env, VERIFY_LOCAL_FORCE: '1' }), null);
  assert.equal(passLookup(repo.root, context, { ...env, [REUSE_BEFORE_ENV]: undefined }), null);
  assert.equal(passLookup(repo.root, context, { ...env, VERIFY_LOCAL_TREE: undefined }), null);
  // A release reuses no check, and no journey either.
  assert.equal(passLookup(repo.root, context, { ...env, VERIFY_LOCAL_KIND: 'release' }), null);
  assert.equal(passLookup(repo.root, context, { ...env, [REUSE_BEFORE_ENV]: String(now - 5000) })({ id: testId, file: JOURNEY }), null);
});

test('individual passes follow the verified base tree and never a missing comparison', (t) => {
  const repo = scratch(t);
  const testId = 'tests/dreamer-billing.web.e2e.ts::pays';
  const key = inputs => passName(inputs, context, JOURNEY, testId);
  const original = repo.inputs();
  repo.write('README.md', 'a second base');
  repo.commit('base advanced');
  const env = repo.environment();
  const changed = journeyInputs(repo.root, { ...env, VERIFY_LOCAL_BASE_TREE: env.VERIFY_LOCAL_TREE });
  assert.equal(key(repo.inputs()), key(original));
  assert.notEqual(key(changed), key(original));
  for (const base of [undefined, '', 'not-a-tree']) {
    assert.equal(journeyInputs(repo.root, { ...env, VERIFY_LOCAL_BASE_TREE: base }), null);
  }
});

test('a pass needs its original journey, context and recorded source revision', (t) => {
  const repo = scratch(t);
  const store = passStore(join(repo.root, '.git'));
  const now = Date.now();
  const id = 'tests/dreamer-billing.web.e2e.ts::pays';
  const stale = repo.git('rev-parse', 'HEAD');
  repo.write(JOURNEY, 'billing 2');
  repo.commit('change this journey');
  const revision = repo.git('rev-parse', 'HEAD');
  const inputs = repo.inputs();
  recordPasses(store, { inputs, context, revision, run: 'run-1', passes: [{ testId: id }], now: now - 1000 });
  const file = join(store, passName(inputs, context, JOURNEY, id) + '.json');
  const pass = JSON.parse(readFileSync(file, 'utf8'));
  repo.write(OTHER, 'fixed elsewhere');
  repo.commit('change another journey');
  const env = { ...repo.environment(), [REUSE_ENV]: '1', [REUSE_BEFORE_ENV]: String(now) };
  const lookup = passLookup(repo.root, context, env);
  const journey = { id, file: JOURNEY };
  assert.equal(lookup(journey).revision, revision);
  for (const mutation of [
    { revision: undefined }, { revision: [revision] }, { revision: 'f'.repeat(40) }, { revision: stale },
    { baseTree: undefined }, { run: '' },
    { testId: id + 'x' }, { product: 'lucid' }, { locale: 'fr-FR' }, { featureSheets: false },
  ]) {
    writeFileSync(file, JSON.stringify({ ...pass, ...mutation }));
    assert.equal(lookup(journey), null, JSON.stringify(mutation));
  }
});

// What the two gate switches rest on. A journey file imported by another would be an input of
// that other journey; state kept in a file, a beforeAll/afterAll hook or a serial group would
// tie journeys that the gate now runs apart, on separate workers.
test('no web journey of the gate imports another journey, keeps state in its file, or shares a hook or a serial group', () => {
  const directory = join(here, 'tests');
  const journeys = readdirSync(directory).filter(name => isJourneyFile(`tools/e2e/tests/${name}`));
  const gate = journeys.filter(name => /^(dreamer.*|lucid\.([a-z0-9]+\.)?|meditation\.)web\.e2e\.ts$/.test(name));
  assert.ok(gate.length > 40, 'the gate\'s journeys are still found by name');
  for (const name of journeys) {
    const source = readFileSync(join(directory, name), 'utf8');
    for (const [, specifier] of source.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
      assert.ok(!/\.e2e(\.ts)?$/.test(specifier) && !specifier.startsWith('./'), `${name} imports ${specifier}: a journey file is an input of itself only`);
    }
  }
  for (const name of [...gate, ...journeys.filter(file => /^site.*\.web\.e2e\.ts$/.test(file))]) {
    const source = readFileSync(join(directory, name), 'utf8');
    assert.doesNotMatch(source, /\b(beforeAll|afterAll)\s*\(/, `${name}: a beforeAll/afterAll hook runs once per worker batch under E2E_FULLY_PARALLEL`);
    assert.doesNotMatch(source, /\.serial\b|mode:\s*['"]serial['"]/, `${name}: a serial group`);
    assert.doesNotMatch(source, /^(let|var)\s/m, `${name}: state kept in the file is not shared between workers`);
  }
});

test('the runner refuses either switch outside the mock web products, before it creates any output', t => {
  const runner = join(here, 'run.mjs');
  // `list` keeps a missing refusal harmless: it starts no engine.
  for (const [product, env, refusal] of [
    ['dreamer', { E2E_FULLY_PARALLEL: 'yes' }, /E2E_FULLY_PARALLEL takes 0 or 1/],
    ['dreamer', { [REUSE_ENV]: 'true' }, /E2E_JOURNEY_REUSE takes 0 or 1/],
    // Backend and branch journeys share accounts or a stack; personas share a model budget.
    ['backend', { E2E_FULLY_PARALLEL: '1' }, /E2E_FULLY_PARALLEL applies to the mock web products only/],
    ['branch', { [REUSE_ENV]: '1' }, /E2E_JOURNEY_REUSE applies to the mock web products only/],
    ['site', { E2E_FULLY_PARALLEL: '1' }, /E2E_FULLY_PARALLEL applies to the mock web products only/],
    ['dreamer', { E2E_FULLY_PARALLEL: '1', E2E_PERSONAS: '1' }, /E2E_FULLY_PARALLEL applies to the mock web products only/],
  ]) {
    const result = spawnSync(process.execPath, [runner, product, 'web', 'list'], { encoding: 'utf8', env: { ...process.env, E2E_FULLY_PARALLEL: undefined, [REUSE_ENV]: undefined, E2E_PERSONAS: undefined, ...env } });
    assert.notEqual(result.status, 0, JSON.stringify(env));
    assert.match(result.stderr, refusal);
  }
  // The config applies the switch to those products only, whatever the environment says:
  // the SDK loads it through a wrapper that records the fullyParallel it resolved.
  const probe = mkdtempSync(join(tmpdir(), 'fully-parallel-'));
  t.after(() => rmSync(probe, { recursive: true, force: true }));
  writeFileSync(join(probe, 'e2e.config.ts'), `import { writeFileSync } from 'node:fs';
import config from ${JSON.stringify(pathToFileURL(join(here, 'e2e.config.ts')).href)};
writeFileSync(process.env.FULLY_PARALLEL_PROBE, JSON.stringify(config.fullyParallel));
export default config;
`);
  const resolved = (env) => {
    const out = join(probe, 'resolved.json');
    rmSync(out, { force: true });
    // The listing itself refuses the wrapper (its project root holds no app log): only the load counts.
    spawnSync(process.execPath, ['--import', './preload-web-matchers.mjs', 'node_modules/e2e/dist/cli/bin.js', 'list', '--config', join(probe, 'e2e.config.ts'), '--reporter', 'json'], {
      cwd: here, encoding: 'utf8',
      env: { ...process.env, E2E_FULLY_PARALLEL: undefined, E2E_WORKERS: undefined, E2E_PERSONAS: '0', E2E_PLATFORM: 'web', E2E_BUGBASH: '0', E2E_TELEMETRY_DISABLED: '1', DO_NOT_TRACK: '1', CI: '1', FULLY_PARALLEL_PROBE: out, ...env },
    });
    return JSON.parse(readFileSync(out, 'utf8'));
  };
  for (const product of ['dreamer', 'lucid', 'meditation']) assert.equal(resolved({ E2E_PRODUCT: product, E2E_FULLY_PARALLEL: '1' }), true, product);
  assert.equal(resolved({ E2E_PRODUCT: 'dreamer' }), false, 'without the switch');
  assert.equal(resolved({ E2E_PRODUCT: 'site', E2E_FULLY_PARALLEL: '1' }), false, 'site');
  assert.equal(resolved({ E2E_PRODUCT: 'site', E2E_SITE_SHARDS: '4' }), true, 'sharded site');
  assert.equal(resolved({ E2E_PRODUCT: 'dreamer', E2E_FULLY_PARALLEL: '1', E2E_PERSONAS: '1' }), false, 'personas');
  assert.equal(resolved({ E2E_PRODUCT: 'dreamer', E2E_FULLY_PARALLEL: '1', E2E_PLATFORM: 'android', E2E_DEVICE: 'emulator-5554' }), false, 'native');
});

// The mock app reads its profile from the checkout (scripts/expo-safe-runner.js falls back to
// the primary checkout only for a profile the worktree lacks). Tracked, the profiles of the
// gate's products are in the isolated copy and in every journey's inputs.
test('the runtime profiles of the gate\'s mock products are tracked files, hence inputs of every journey', () => {
  const root = join(here, '../..');
  const tracked = execFileSync('git', ['ls-files', '--', '.env.mock', '.env.lucid.mock'], { cwd: root, encoding: 'utf8' }).trim().split('\n').sort();
  assert.deepEqual(tracked, ['.env.lucid.mock', '.env.mock']);
  const scripts = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts;
  assert.match(scripts['start:mock'], /--profile \.env\.mock /);
  assert.match(scripts['start:lucid:mock'], /--profile \.env\.lucid\.mock /);
  const meditation = JSON.parse(readFileSync(join(root, 'apps/meditation/package.json'), 'utf8')).scripts.web;
  assert.doesNotMatch(meditation, /--profile|\.env/);
});
