const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { CONFIGS, GUIDES, INSTRUCTION_BUDGET, overBudget, checkNamedPaths, configPaths, exists, guidePaths, indexOf } = require('./check-named-paths.cjs');

// A path left behind by a file move breaks nothing a journey or a unit test can
// see: the guide still reads well and the build still starts.
const index = indexOf([
  'AGENTS.md', 'GLOSSARY.md', 'global.css', 'metro.config.js',
  'apps/meditation/AGENTS.md', 'apps/meditation/lib/env.ts', 'apps/meditation/services/audioService/index.ts',
  'doc_web_interne/docs/repository-operations.md', 'scripts/lib/release-plan.js', 'scripts/metro-native-stubs.js',
  'shared/design/noctaliaPalette.ts', 'shared/network/http.ts', 'shared/auth/auth.ts', 'shared/auth/auth.web.ts',
]);
const documents = { 'doc_web_interne/docs/repository-operations.md': '# Operations\n\n## Local validation and CI\n' };
const read = (file) => documents[file] ?? '';
const named = (problems) => problems.map((problem) => problem.named);

test('a guide may name tracked files, folders, modules, globs and what Git ignores on purpose', () => {
  const guide = [
    'See [operations](doc_web_interne/docs/repository-operations.md#local-validation-and-ci) and [the terms](GLOSSARY.md).',
    'Requests use `shared/network/http.ts`; the palette is `shared/design/noctaliaPalette.ts`; code lives in `shared/`.',
    'The sign-in module is `shared/auth/auth`, its siblings `shared/auth/*.ts`.',
    'Generated: `docs/`, `outputs/run/report.json`, `tools/e2e/node_modules/e2e/skills/e2e/`, `.agents/skills/<name>/SKILL.md`.',
    'Not paths: `verify-local/pr`, `origin/master`, `@e2e-dev/web`, `core/`, `npm run verify:pr`, `--no-verify`, `~/Projects`.',
  ].join('\n');
  assert.deepEqual(guidePaths('AGENTS.md', guide, index, read), []);
});

test('a guide that names a moved file, a missing heading or a vanished folder is refused', () => {
  const guide = [
    'The palette is `constants/noctaliaPalette.ts` and Lucid uses `routes/lucid/`.',
    'See [operations](doc_web_interne/docs/repository-operations.md#no-such-heading) and [the layout](doc_web_interne/docs/layout.md).',
  ].join('\n');
  assert.deepEqual(named(guidePaths('AGENTS.md', guide, index, read)).sort(), [
    'constants/noctaliaPalette.ts', 'doc_web_interne/docs/layout.md',
    'doc_web_interne/docs/repository-operations.md#no-such-heading', 'routes/lucid/',
  ]);
});

test('a nested guide resolves a path from its own folder or from the repository root', () => {
  const guide = 'Environment: `lib/env.ts`; audio: `services/audioService`; palette: `../../shared/design/noctaliaPalette.ts`; root: `shared/network/http.ts`.';
  assert.deepEqual(guidePaths('apps/meditation/AGENTS.md', guide, index, read), []);
  // The stale path this check was written for (the palette moved to shared/design/).
  assert.deepEqual(named(guidePaths('apps/meditation/AGENTS.md', 'From `../../constants/noctaliaPalette.ts`.', index, read)),
    ['../../constants/noctaliaPalette.ts']);
});

test('a configuration file is refused for a literal path the index does not hold', () => {
  const config = "const stubs = ['shared/auth/auth.ts', 'shared/auth/gone.ts', 'react-native/Libraries/x'];\nrequire('./lib/release-plan');\nrequire('./lib/missing');";
  assert.deepEqual(named(configPaths('scripts/mobile-release.js', config, index)), ['shared/auth/gone.ts', './lib/missing']);
  // Where './x' literals are module specifiers inside node_modules, only repository paths count.
  assert.deepEqual(named(configPaths('scripts/metro-native-stubs.js', config, index, { relative: false })), ['shared/auth/gone.ts']);
});

test('a stylesheet must find what it reads, not what it excludes', () => {
  const css = "@source './shared';\n@source './routes';\n@source not './.claude';\n@source not './MAQUETTE';";
  assert.deepEqual(named(configPaths('global.css', css, index)), ['./routes']);
});

test('a glob exists when it matches a tracked file, a module when one of its files is tracked', () => {
  assert.equal(exists(index, 'shared/**/*.ts'), true);
  assert.equal(exists(index, 'shared/**/*.sql'), false);
  assert.equal(exists(index, 'apps/meditation/services/audioService'), true);
  assert.equal(exists(index, 'apps/meditation/services/videoService'), false);
});

test('this repository names only paths it tracks, and the command line says so', () => {
  const root = path.resolve(__dirname, '..');
  assert.deepEqual(checkNamedPaths(root), []);
  assert.equal(GUIDES[0], 'AGENTS.md');
  assert.ok(GUIDES.includes('doc_web_interne/docs/repository-operations.md'));
  assert.ok(CONFIGS.some((config) => config.file === 'tools/e2e/zones.mjs'));
  const run = spawnSync(process.execPath, [path.join(__dirname, 'check-named-paths.cjs')], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /Named paths passed/);
});

test('a configuration file that left the index is reported instead of skipped', () => {
  const root = path.resolve(__dirname, '..');
  const problems = checkNamedPaths(root, { guides: [], configs: [{ file: 'scripts/no-such-config.js' }] });
  assert.equal(problems.length, 1);
  assert.match(problems[0].reason, /not tracked/);
});

test('the guide every session loads is refused past its byte budget, counted in bytes', () => {
  assert.equal(overBudget('é'.repeat(INSTRUCTION_BUDGET / 2)), false);
  assert.equal(overBudget(`${'é'.repeat(INSTRUCTION_BUDGET / 2)}.`), true);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'named-paths-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: root });
    fs.writeFileSync(path.join(root, 'AGENTS.md'), `# Guide\n\n${'One more rule. '.repeat(INSTRUCTION_BUDGET / 10)}\n`);
    execFileSync('git', ['add', 'AGENTS.md'], { cwd: root });
    const problems = checkNamedPaths(root, { guides: ['AGENTS.md', 'GONE.md'], configs: [] });
    assert.deepEqual(problems.map((problem) => problem.file), ['AGENTS.md', 'GONE.md']);
    assert.match(problems[0].reason, /byte budget/);
    assert.match(problems[1].reason, /guide not tracked/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('skills and design links are checked from the index without a second catalog', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'named-skills-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: root });
    const skill = '.agents/skills/release';
    fs.mkdirSync(path.join(root, skill), { recursive: true });
    fs.writeFileSync(path.join(root, skill, 'SKILL.md'), '[gates](gates.md)');
    fs.writeFileSync(path.join(root, skill, 'gates.md'), '[run](gone.md)');
    fs.mkdirSync(path.join(root, 'specs'));
    fs.writeFileSync(path.join(root, 'specs/adr.md'), 'Old `app/gone.ts`. [policy](removed.md)');
    execFileSync('git', ['add', '-f', skill, 'specs/adr.md'], { cwd: root });
    const problems = checkNamedPaths(root, { guides: [], configs: [] });
    assert.deepEqual(problems.map(p => p.named), ['gone.md', 'removed.md']);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
