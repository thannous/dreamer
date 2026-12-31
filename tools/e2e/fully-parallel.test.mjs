// E2E_FULLY_PARALLEL: the gate runs the journeys of one file side by side (pr-gate.mjs).
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

// State kept in a file, a beforeAll/afterAll hook or a serial group would tie journeys that
// the gate runs apart, on separate workers.
test('no web journey of the gate imports another, keeps state in its file, or shares a hook or a serial group', () => {
  const directory = join(here, 'tests');
  const journeys = readdirSync(directory).filter(name => name.endsWith('.e2e.ts'));
  const gate = journeys.filter(name => /^(dreamer.*|lucid\.([a-z0-9]+\.)?|meditation\.)web\.e2e\.ts$/.test(name));
  assert.ok(gate.length > 40, 'the gate\'s journeys are still found by name');
  for (const name of journeys) {
    const source = readFileSync(join(directory, name), 'utf8');
    for (const [, specifier] of source.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
      assert.ok(!/\.e2e(\.ts)?$/.test(specifier) && !specifier.startsWith('./'), `${name} imports ${specifier}: move the shared steps out of the journey`);
    }
  }
  for (const name of [...gate, ...journeys.filter(file => /^site.*\.web\.e2e\.ts$/.test(file))]) {
    const source = readFileSync(join(directory, name), 'utf8');
    assert.doesNotMatch(source, /\b(beforeAll|afterAll)\s*\(/, `${name}: a beforeAll/afterAll hook runs once per worker batch under E2E_FULLY_PARALLEL`);
    assert.doesNotMatch(source, /\.serial\b|mode:\s*['"]serial['"]/, `${name}: a serial group`);
    assert.doesNotMatch(source, /^(let|var)\s/m, `${name}: state kept in the file is not shared between workers`);
  }
});

test('the runner refuses the switch outside the mock web products, before it creates any output', t => {
  const runner = join(here, 'run.mjs');
  // `list` keeps a missing refusal harmless: it starts no engine.
  for (const [product, env, refusal] of [
    ['dreamer', { E2E_FULLY_PARALLEL: 'yes' }, /E2E_FULLY_PARALLEL takes 0 or 1/],
    // Backend and branch journeys share accounts or a stack; personas share a model budget.
    ['backend', { E2E_FULLY_PARALLEL: '1' }, /E2E_FULLY_PARALLEL applies to the mock web products only/],
    ['branch', { E2E_FULLY_PARALLEL: '1' }, /E2E_FULLY_PARALLEL applies to the mock web products only/],
    ['site', { E2E_FULLY_PARALLEL: '1' }, /E2E_FULLY_PARALLEL applies to the mock web products only/],
    ['dreamer', { E2E_FULLY_PARALLEL: '1', E2E_PERSONAS: '1' }, /E2E_FULLY_PARALLEL applies to the mock web products only/],
  ]) {
    const result = spawnSync(process.execPath, [runner, product, 'web', 'list'], { encoding: 'utf8', env: { ...process.env, E2E_FULLY_PARALLEL: undefined, E2E_PERSONAS: undefined, ...env } });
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
// gate's products are in every checkout.
test('the runtime profiles of the gate\'s mock products are tracked files', () => {
  const root = join(here, '../..');
  const tracked = execFileSync('git', ['ls-files', '--', '.env.mock', '.env.lucid.mock'], { cwd: root, encoding: 'utf8' }).trim().split('\n').sort();
  assert.deepEqual(tracked, ['.env.lucid.mock', '.env.mock']);
  const scripts = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts;
  assert.match(scripts['start:mock'], /--profile \.env\.mock /);
  assert.match(scripts['start:lucid:mock'], /--profile \.env\.lucid\.mock /);
  const meditation = JSON.parse(readFileSync(join(root, 'apps/meditation/package.json'), 'utf8')).scripts.web;
  assert.doesNotMatch(meditation, /--profile|\.env/);
});
