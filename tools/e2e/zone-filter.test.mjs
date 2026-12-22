import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { decisionVerdict } from './decision-verdict.mjs';
import { PERSONA_ACT_MODEL, PERSONA_ASSERT_MODEL, personaModels, personaEnvironment } from './persona-models.mjs';
import { qualifyingSdkEnvironment } from './qualification.mjs';
// The test ID check joins this file, which verify:pr already runs whenever app code
// changes, instead of a new check or package.json script.
import './test-ids.test.mjs';
import { DEPENDENCIES, RELEVANCE_CHANGED_TEST, RELEVANCE_UNSCORED, RELEVANCE_ZONE, SHARED_JOURNEY_STEPS, UNTOUCHED, UNZONED, ZONES, decisionEnabled, filterIsActive, isDreamerAppPath, isNativeJourney, parcoursExclude, selectionOwesNothing, sentToDecisionModel, unzonedFiles, updatedProducts, widenWithDecision, zonesForFiles } from './zones.mjs';

const billing = { id: 'billing', tags: ['zone-paiement', 'historical-parity'], file: 'tools/e2e/tests/dreamer-billing.web.e2e.ts' };
const billingSmoke = { id: 'billing-smoke', tags: ['smoke', 'zone-paiement'], file: 'tools/e2e/tests/dreamer-billing.web.e2e.ts' };
const journal = { id: 'journal', tags: ['zone-journal'], file: 'tools/e2e/tests/dreamer-journal-filters.web.e2e.ts' };
const capture = { id: 'capture', tags: ['zone-capture'], file: 'tools/e2e/tests/dreamer-capture-editor.web.e2e.ts' };
const other = { id: 'home', tags: ['historical-parity'], file: 'tools/e2e/tests/dreamer-home-editorial.web.e2e.ts' };
const bug = { id: 'bug', tags: ['bugbash'], file: 'tools/e2e/tests/bugbash/example.e2e.ts' };
const suite = [billing, billingSmoke, journal, capture, other, bug];

test('docs and non-app paths select no zone', () => {
  assert.deepEqual(zonesForFiles(['doc_web_interne/docs/README.md', 'AGENTS.md', 'scripts/verify-local.mjs']), []);
  const decision = parcoursExclude(suite, ['doc_web_interne/docs/README.md']);
  assert.equal(decision.note, 'aucun-parcours');
  assert.deepEqual(Object.keys(decision.exclude).sort(), suite.map(row => row.id).sort());
});

test('a journal path keeps the journal parcours and leaves the others out', () => {
  assert.deepEqual(zonesForFiles(['app/journal/[id].tsx']).map(zone => zone.id), ['journal']);
  const decision = parcoursExclude(suite, ['app/journal/[id].tsx']);
  assert.equal(decision.note, 'journal');
  assert.equal(decision.exclude.journal, undefined);
  assert.equal(decision.exclude.billing, 'le diff ne touche pas ce parcours');
  assert.equal(decision.exclude['billing-smoke'], 'la fumée PR joue ce parcours');
  assert.equal(decision.exclude.bug, 'bug bash hors porte PR');
  assert.equal(decision.exclude.home, 'le diff ne touche pas ce parcours');
});

test('ritual and root layout sources select their own parcours when changed alone', () => {
  const journeys = [
    { id: 'exploration', tags: [], file: 'tools/e2e/tests/dreamer-explorer-repertoire.web.e2e.ts' },
    { id: 'navigation', tags: [], file: 'tools/e2e/tests/dreamer-desktop-shell.web.e2e.ts' },
  ];
  for (const [file, zone] of [
    ['app/ritual/[id].tsx', 'exploration'],
    ['apps/dreamer/features/ritual/RitualDetailScreen.tsx', 'exploration'],
    ['app/_layout.tsx', 'navigation'],
    ['apps/dreamer/core/ui/DreamerRootLayout.tsx', 'navigation'],
  ]) {
    const decision = parcoursExclude(journeys, [file]);
    assert.equal(decision.note, zone, file);
    assert.deepEqual(decision.relevance, { [zone]: RELEVANCE_ZONE }, file);
  }
});

test('capture save maps to sauvegarde and journal storage maps to both', () => {
  assert.deepEqual(zonesForFiles(['apps/dreamer/features/capture/save.ts']).map(zone => zone.id), ['sauvegarde']);
  assert.deepEqual(zonesForFiles(['apps/dreamer/features/journal/remote/repository.ts']).map(zone => zone.id).sort(), ['journal', 'sauvegarde']);
});

test('every shared/storage source selects sauvegarde, except the key-value store', () => {
  // sauvegarde names its shared/storage entries one by one, so a new file there must be added
  // to the zone or to this list of exceptions: none falls out of the gate unnoticed.
  const notDreamSave = new Set(['shared/storage/keyValueStorage.ts']);
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const sources = readdirSync(join(root, 'shared/storage'), { recursive: true })
    .map(name => `shared/storage/${String(name).split('\\').join('/')}`)
    .filter(file => /\.[jt]sx?$/.test(file) && !/(^|\/)__tests__\//.test(file) && !/\.test\.[^/]+$/.test(file));
  assert.ok(sources.length >= 6, sources.join(', '));
  for (const file of sources) {
    const ids = zonesForFiles([file]).map(zone => zone.id);
    assert.equal(ids.includes('sauvegarde'), !notDreamSave.has(file), `${file}: ${ids}`);
  }
});

test('an unmapped Dreamer component is app code and not a named zone', () => {
  assert.equal(isDreamerAppPath('apps/dreamer/core/ui/Toast.tsx'), true);
  assert.deepEqual(zonesForFiles(['apps/dreamer/core/ui/Toast.tsx']), []);
});

test('Lucid and Meditation stay out of the Dreamer smoke set', () => {
  assert.equal(isDreamerAppPath('apps/lucid/app/lucid/index.tsx'), false);
  assert.equal(isDreamerAppPath('apps/lucid/core/services/storage.ts'), false);
  assert.equal(isDreamerAppPath('apps/meditation/app/index.tsx'), false);
  assert.equal(isDreamerAppPath('apps/lucid/core/theme.ts'), false);
  assert.equal(isDreamerAppPath('shared/design/lucidPalette.ts'), true);
  assert.deepEqual(zonesForFiles(['shared/design/lucidPalette.ts']).map(zone => zone.id), ['lucid']);
  assert.deepEqual(zonesForFiles(['shared/storage/keyValueStorage.ts']).map(zone => zone.id), ['lucid']);
  assert.equal(isDreamerAppPath('app/recording.tsx'), true);
  assert.deepEqual(zonesForFiles(['apps/lucid/core/ui/Atlas.tsx']).map(zone => zone.id), ['lucid']);
  assert.deepEqual(zonesForFiles(['apps/meditation/app/paywall.tsx']).map(zone => zone.id), ['meditation']);
});

test('a native journey is recognised and is not a web zone by itself', () => {
  assert.equal(isNativeJourney('tools/e2e/tests/dreamer.mobile.e2e.ts'), true);
  assert.equal(isNativeJourney('tools/e2e/tests/dreamer-journal-filters.web.e2e.ts'), false);
  assert.deepEqual(zonesForFiles(['tools/e2e/tests/dreamer.mobile.e2e.ts']), []);
});

test('a changed web test file is kept even when no source zone matched', () => {
  const decision = parcoursExclude(suite, ['tools/e2e/tests/dreamer-home-editorial.web.e2e.ts']);
  assert.equal(decision.exclude.home, undefined);
  assert.equal(decision.exclude.capture, 'le diff ne touche pas ce parcours');
});

test('only static skips the diff does not select leave the parcours selection empty', () => {
  // Engine pairs: files relative to tools/e2e, static skips listed whatever the diff.
  const localeSkip = { id: 'backgrounds', tags: ['historical-parity', 'locale-fr-FR'], file: 'tests/dreamer-backgrounds.web.e2e.ts', disposition: 'skip' };
  const journalSkip = { id: 'journal-fr', tags: ['zone-journal', 'locale-fr-FR'], file: 'tests/dreamer-journal-margin.web.e2e.ts', disposition: 'skip' };
  const skips = [localeSkip, journalSkip];
  // A smoke-only journey change: its test is the smoke check's, the skips are untouched.
  assert.equal(selectionOwesNothing(skips, ['tools/e2e/tests/dreamer-capture-save.web.e2e.ts', 'apps/dreamer/core/ui/WhatsNewModal.tsx']), true);
  // A changed locale-only journey is selected but cannot run here: the gate still fails.
  assert.equal(selectionOwesNothing(skips, ['tools/e2e/tests/dreamer-backgrounds.web.e2e.ts']), false);
  // So does a locale-only journey of a zone the diff touches.
  assert.equal(selectionOwesNothing(skips, ['app/journal/[id].tsx']), false);
  assert.equal(selectionOwesNothing([...skips, { ...billing, file: 'tests/dreamer-billing.web.e2e.ts', disposition: 'run' }], []), false);
});

test('a selected static skip is owed only in its own locale', () => {
  const french = { id: 'dictionary-fr', tags: ['locale-fr-FR'], file: 'tests/dreamer-symbol-dictionary.web.e2e.ts', disposition: 'skip' };
  const files = ['tools/e2e/tests/dreamer-symbol-dictionary.web.e2e.ts'];
  assert.equal(selectionOwesNothing([french], files, 'en-US'), true);
  assert.equal(selectionOwesNothing([french], files, 'fr-FR'), false);
  assert.equal(selectionOwesNothing([{ ...french, disposition: 'run' }], files, 'fr-FR'), false);
});

test('journal filter and label dependencies select the journal journeys', () => {
  for (const file of ['apps/dreamer/features/journal/filters.ts', 'apps/dreamer/core/dream/labels.ts', 'apps/dreamer/core/dream/utils.ts', 'apps/dreamer/features/journal/filterLink.ts']) {
    assert.ok(zonesForFiles([file]).some(zone => zone.id === 'journal'), file);
    assert.equal(parcoursExclude([{ id: 'journal-filter', tags: [], file: 'tools/e2e/tests/dreamer-journal-filters.web.e2e.ts' }], [file]).exclude['journal-filter'], undefined, file);
  }
});

test('the zone filter stays inactive unless --changed-since supplied changes', async () => {
  assert.equal(filterIsActive(undefined), false);
  assert.equal(filterIsActive({}), false);
  assert.equal(filterIsActive({ changes: {} }), false);
  assert.equal(filterIsActive({ changes: { files: ['app/recording.tsx'] } }), true);
  // Without changed files the filter keeps every test, before it reads a repository or asks a model.
  const { parcoursTouches } = await import('./zone-filter.ts');
  const candidates = [{ id: 'home', file: 'tests/dreamer-home-editorial.web.e2e.ts', titlePath: ['home'], tags: ['historical-parity'] }];
  const context = { projectRoot: '/nonexistent/noctalia/tools/e2e', signal: new AbortController().signal, log() {}, redact: text => text };
  for (const changes of [undefined, {}, { base: 'base', root: '/nonexistent/noctalia' }]) {
    assert.deepEqual(await parcoursTouches.filter(candidates, { ...context, changes }), { exclude: {} }, JSON.stringify(changes));
  }
});

test('full campaigns leave change-based selection off', async () => {
  const { default: config } = await import(new URL('../../verify-local.config.mjs', import.meta.url).href);
  for (const name of ['testerarmy-dreamer', 'testerarmy-lucid', 'testerarmy-meditation', 'testerarmy-site', 'bugbash-repros']) {
    const check = config.checks.find(entry => entry.name === name);
    assert.equal(check.command.includes('--changed-since'), false, name);
  }
  // That flag is the runner's change-based selection: it checks the ref, then the engine judges the change set.
  const runner = fileURLToPath(new URL('./run.mjs', import.meta.url));
  const env = { ...process.env, OPENAI_API_KEY: undefined, E2E_FULLY_PARALLEL: undefined, E2E_JOURNEY_REUSE: undefined, E2E_PERSONAS: undefined, CI: '1' };
  const refused = spawnSync(process.execPath, [runner, 'dreamer', 'web', 'list', '--changed-since', 'HEAD;true'], { encoding: 'utf8', env });
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /Invalid changed-since ref\./);
  const listed = spawnSync(process.execPath, [runner, 'dreamer', 'web', 'list', '--changed-since', 'HEAD'], { encoding: 'utf8', env });
  assert.equal(listed.status, 0, listed.stderr);
  assert.match(`${listed.stdout}${listed.stderr}`, /changed since [0-9a-f]{7,}/);
});

test('SDK collection keeps unfiltered journeys and refuses a focused test in the PR environment', t => {
  const project = mkdtempSync(join(tmpdir(), 'noctalia-e2e-selection-'));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  const modules = fileURLToPath(new URL('./node_modules/', import.meta.url));
  symlinkSync(modules, join(project, 'node_modules'), 'junction');
  const sdk = join(modules, 'e2e');
  const { bin } = JSON.parse(readFileSync(join(sdk, 'package.json'), 'utf8'));
  writeFileSync(join(project, 'e2e.config.ts'), `
    import { web } from '@e2e-dev/web';
    import { writeFileSync } from 'node:fs';
    export default {
      tests: '*.e2e.ts',
      targets: [{ name: 'web', engine: web(), app: { url: 'http://localhost:1' } }],
      filters: [{ name: 'probe', filter() { writeFileSync('filter-called', 'yes'); return { exclude: {} }; } }],
    };
  `);
  const fixture = join(project, 'selection.e2e.ts');
  const source = "import { test } from '@e2e-dev/web';\ntest('normal', async () => {});\n";
  writeFileSync(fixture, source);
  const collect = () => spawnSync(process.execPath, [join(sdk, bin.e2e), 'list', '--reporter', 'json'], {
    cwd: project, encoding: 'utf8', env: qualifyingSdkEnvironment({ ...process.env, CI: 'false' }),
  });
  const normal = collect();
  assert.equal(normal.status, 0, normal.stderr);
  assert.deepEqual(JSON.parse(normal.stdout).pairs.map(pair => pair.title), ['normal']);
  assert.equal(existsSync(join(project, 'filter-called')), false);
  writeFileSync(fixture, source + "test.only('focused', async () => {});\n");
  const focused = collect();
  assert.notEqual(focused.status, 0);
  assert.match(focused.stderr, /ONLY_IN_CI/);
});

test('the decision model only takes back parcours the zones left out as untouched', () => {
  const zones = parcoursExclude(suite, ['app/journal/[id].tsx']);
  assert.equal(zones.exclude.home, UNTOUCHED);
  assert.equal(zones.exclude.capture, UNTOUCHED);
  // The model keeps `home`, leaves `capture` out, and its answer about smoke or bug bash would not count.
  const widened = widenWithDecision(zones, { exclude: { capture: '4% likely affected', 'billing-smoke': '1% likely affected' }, note: '1 call, 9.1k tokens, $0.0004' });
  assert.equal(widened.exclude.journal, undefined);
  assert.equal(widened.exclude.home, undefined);
  assert.equal(widened.exclude.capture, `${UNTOUCHED} (modele : 4% likely affected)`);
  assert.equal(widened.exclude['billing-smoke'], 'la fumée PR joue ce parcours');
  assert.equal(widened.exclude.bug, 'bug bash hors porte PR');
  assert.equal(widened.note, 'journal; modele : 2 parcours hors zone repris; 1 call, 9.1k tokens, $0.0004');
});

test('kept parcours carry a relevance so the likeliest run first, and a left-out one has none', () => {
  const zones = parcoursExclude(suite, ['app/journal/[id].tsx']);
  assert.equal(zones.relevance.journal, RELEVANCE_ZONE);
  assert.equal(zones.relevance.home, undefined);
  const changedFile = suite.find(test => test.id === 'home').file;
  assert.equal(parcoursExclude(suite, [changedFile]).relevance.home, RELEVANCE_CHANGED_TEST);
  // The model's score for a parcours it brings back; none, or one out of range, is the middle band.
  const scored = widenWithDecision(zones, { exclude: {}, relevance: { home: 0.31, capture: 7 } });
  assert.equal(scored.relevance.journal, RELEVANCE_ZONE);
  assert.equal(scored.relevance.home, 0.31);
  assert.equal(scored.relevance.capture, RELEVANCE_UNSCORED);
  assert.equal(scored.relevance['billing-smoke'], undefined);
  for (const score of Object.values(scored.relevance)) assert.ok(score >= 0 && score <= 1);
});

test('a package update keeps every journey of the apps it serves, and the touched zones still run first', () => {
  const lucid = { id: 'lucid', tags: ['zone-lucid'], file: 'tools/e2e/tests/lucid.sleep.web.e2e.ts' };
  const meditation = { id: 'meditation', tags: ['zone-meditation'], file: 'tools/e2e/tests/meditation.web.e2e.ts' };
  const release = { id: 'release', tags: ['historical-parity'], file: 'tools/e2e/tests/dreamer-release-story.web.e2e.ts' };
  const german = { id: 'german', tags: ['locale-de-DE'], file: 'tools/e2e/tests/dreamer-locale-de.web.e2e.ts' };
  const all = [...suite, lucid, meditation, release, german];
  const root = parcoursExclude(all, ['package-lock.json', 'app/journal/[id].tsx'], 'en-US');
  // Smoke and bug bash keep their own checks, another language its own pass, Meditation its own packages.
  assert.deepEqual(Object.keys(root.exclude).sort(), ['billing-smoke', 'bug', 'german', 'meditation']);
  assert.equal(root.exclude.meditation, UNTOUCHED);
  assert.equal(root.relevance.journal, RELEVANCE_ZONE);
  assert.equal(root.relevance.release, RELEVANCE_UNSCORED);
  assert.match(root.note, /^dependances,journal/);
  // The engine and its browser serve the three apps.
  assert.equal(parcoursExclude(all, ['tools/e2e/package-lock.json']).exclude.meditation, undefined);
  assert.deepEqual(updatedProducts(['package.json', 'patches.md', 'apps/site/package-lock.json']), []);
  for (const path of Object.keys(DEPENDENCIES)) assert.ok(existsSync(fileURLToPath(new URL(`../../${path}`, import.meta.url))), path);
});

test('the files no zone names are those a web screen may load, the unknown ones included', () => {
  const unzoned = [
    'data/app/dream-symbols.json', 'index.ts', 'shared/i18n/locales/fr.ts', 'metro.config.js', 'scripts/metro-native-stubs.js',
    'docs-src/static/img/dreams/ocean.webp',
    // Lucid has a zone for it, the Dreamer screens that use it have none.
    'shared/ui/BottomSheet.tsx', 'tools/e2e/lucid-web-fixtures.ts', 'a-new-folder/screen.tsx',
  ];
  const known = [
    'app/journal/[id].tsx', 'apps/lucid/core/theme.ts', 'shared/ui/__tests__/BottomSheet.test.tsx', 'shared/README.md',
    'supabase/migrations/1.sql', 'docs-src/site.css', 'scripts/verify-local.mjs', 'apps/site/page.js', 'apps/meditation/App.tsx',
    'tools/e2e/tests/dreamer-billing.web.e2e.ts', '.eas/workflows/build.yml', 'data/symbol-lots/lot.json',
  ];
  assert.deepEqual(unzonedFiles([...unzoned, ...known]), unzoned);
});

test('an app file loads nothing from the folders set aside as outside the web apps, unless a zone names it', () => {
  const root = fileURLToPath(new URL('../..', import.meta.url));
  // Imports and required images, by alias or by relative path.
  const loaded = execFileSync('git', ['grep', '-oE', "['\"](@|\\.\\.?)/[^'\"]+['\"]", '--', 'app', 'shared', 'apps/dreamer', 'apps/lucid', 'index.ts',
    ':!*.test.*', ':!*__tests__*'], { cwd: root, encoding: 'utf8' }).trim().split('\n').map(line => {
    const [from, found] = line.split(/:(?=['"])/);
    const path = found.slice(1, -1);
    return path.startsWith('@/') ? path.slice(2) : posix.join(posix.dirname(from), path);
  });
  const files = [...new Set(loaded)].flatMap(path => ['', '.ts', '.tsx', '.js', '/index.ts'].map(end => path + end))
    .filter(file => existsSync(join(root, file)) && !statSync(join(root, file)).isDirectory());
  for (const file of ['supabase/functions/api/lib/selfHarmSupport.ts', 'docs-src/static/img/starmap/door-160w.webp']) assert.ok(files.includes(file), file);
  assert.deepEqual(files.filter(file => zonesForFiles([file]).length === 0 && !unzonedFiles([file]).includes(file)), []);
});

test('the painted titles select the contrast journey', () => {
  for (const file of ['apps/dreamer/core/ui/NoctaliaScreenHeader.tsx', 'apps/dreamer/features/journal/ui/JournalTabHeader.tsx'])
    assert.ok(zonesForFiles([file]).some(zone => zone.tests.includes('tools/e2e/tests/dreamer-backgrounds.web.e2e.ts')), file);
});

test('the decision model is off without an OpenAI key and is OpenAI\'s decision model', async t => {
  assert.equal(decisionEnabled({}), false);
  assert.equal(decisionEnabled({ OPENAI_API_KEY: ' ' }), false);
  assert.equal(decisionEnabled({ OPENAI_API_KEY: 'sk-test' }), true);
  // With that key, the real filter's request: OpenAI's Decisions API, the key, the pinned model.
  // Offline: fetch is stubbed and refuses, as a network failure would.
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'decision-model-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], { cwd: root, encoding: 'utf8' }).trim();
  git('init', '-q');
  mkdirSync(join(root, 'tests'));
  mkdirSync(join(root, 'app'));
  writeFileSync(join(root, 'tests/home.web.e2e.ts'), "test('home', async () => {});\n");
  writeFileSync(join(root, 'app/index.tsx'), 'export const v = 1;\n');
  git('add', '.');
  git('commit', '-q', '-m', 'base');
  const base = git('rev-parse', 'HEAD');
  writeFileSync(join(root, 'app/index.tsx'), 'export const v = 2;\n');
  git('commit', '-qam', 'change');
  const asked = [{ id: 'home', file: 'tests/home.web.e2e.ts', titlePath: ['home'], tags: [] }];
  const context = { projectRoot: root, changes: { base, root, files: ['app/index.tsx'] }, signal: new AbortController().signal, log() {}, redact: text => text };
  const requests = [];
  const saved = { fetch: globalThis.fetch, key: process.env.OPENAI_API_KEY };
  globalThis.fetch = async (url, init) => {
    requests.push([String(url), new Headers(init?.headers).get('authorization'), JSON.parse(init.body).model]);
    throw new Error('offline');
  };
  process.env.OPENAI_API_KEY = 'sk-test';
  try {
    await assert.rejects(decisionVerdict(asked, context), /offline/);
  } finally {
    globalThis.fetch = saved.fetch;
    if (saved.key === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = saved.key;
  }
  assert.deepEqual(requests, [['https://api.openai.com/v1/decisions', 'Bearer sk-test', 'gpt-6-luna']]);
});

test('internal docs and Markdown stay out of the model\'s diff; app code and lockfiles stay in', () => {
  assert.equal(sentToDecisionModel('doc_web_interne/docs/security/audit.example.json'), false);
  assert.equal(sentToDecisionModel('specs/a.md'), false);
  assert.equal(sentToDecisionModel('package-lock.json'), true);
  assert.equal(sentToDecisionModel('apps/dreamer/core/ui/Toast.tsx'), true);
});

test('the zone filter keeps the zones when the model is off or cannot answer', async () => {
  const { parcoursTouches } = await import('./zone-filter.ts');
  const root = '/nonexistent/noctalia';
  const candidates = [
    { id: 'journal', file: 'tests/dreamer-journal-filters.web.e2e.ts', titlePath: ['journal'], tags: ['zone-journal'] },
    { id: 'home', file: 'tests/dreamer-home-editorial.web.e2e.ts', titlePath: ['home'], tags: ['historical-parity'] },
  ];
  const context = {
    projectRoot: `${root}/tools/e2e`, changes: { base: 'base', root, files: ['app/journal/[id].tsx'] },
    signal: new AbortController().signal, log() {}, redact: text => text,
  };
  const saved = process.env.OPENAI_API_KEY;
  try {
    delete process.env.OPENAI_API_KEY;
    assert.deepEqual(await parcoursTouches.filter(candidates, context), { exclude: { home: UNTOUCHED }, relevance: { journal: RELEVANCE_ZONE }, note: 'journal' });
    // With a key, a model that cannot even start (here: no repository) leaves the zones' answer, and says so.
    process.env.OPENAI_API_KEY = 'sk-test';
    const fallback = await parcoursTouches.filter(candidates, context);
    assert.deepEqual(fallback.exclude, { home: UNTOUCHED });
    assert.deepEqual(fallback.relevance, { journal: RELEVANCE_ZONE });
    assert.match(fallback.note, /^journal; modele indisponible \(.+\), zones seules$/);
    // Nothing left out as untouched: nothing to ask.
    assert.deepEqual(await parcoursTouches.filter(candidates.slice(0, 1), context), { exclude: {}, relevance: { journal: RELEVANCE_ZONE }, note: 'journal' });
  } finally {
    if (saved === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = saved;
  }
});

test('persona actions and judgments default to the qualified Sol model', async () => {
  const { createDreamerPersonaAgents } = await import('./dreamer-personas.ts');
  const { createCompanionPersonaAgents } = await import('./companion-personas.ts');
  // The agents the config builds with no model override, called as e2e.config.ts calls them.
  for (const agents of [createDreamerPersonaAgents(), createCompanionPersonaAgents('lucid'), createCompanionPersonaAgents('meditation')]) {
    for (const [name, agent] of Object.entries(agents)) {
      assert.deepEqual([agent.model.provider, agent.model.modelId, agent.judge.modelId], ['chatgpt.responses', 'gpt-6.2-sol', 'gpt-6.2-sol'], name);
    }
  }
  // The models run.mjs hands the config by default are the same, and a separate judge reaches the judgments only.
  assert.deepEqual(personaModels({}), { personaModel: 'gpt-6.2-sol', personaJudgeModel: 'gpt-6.2-sol' });
  const judged = Object.values(createDreamerPersonaAgents('act-model', 'judge-model'))[0];
  assert.deepEqual([judged.model.modelId, judged.judge.modelId], ['act-model', 'judge-model']);
});

test('seven smoke journeys carry the smoke tag and a zone tag', () => {
  // The engine's resolved tags (collectedWebTests below): which tests carry smoke, and their zones.
  const zoneTags = new Set(ZONES.flatMap(zone => zone.tags));
  const smoke = collectedWebTests('dreamer').filter(pair => pair.tags.includes('smoke'))
    .map(pair => [pair.file, pair.title, pair.tags.filter(tag => zoneTags.has(tag))])
    .sort((a, b) => `${a[0]} ${a[1]}`.localeCompare(`${b[0]} ${b[1]}`));
  assert.deepEqual(smoke, [
    ['tests/dreamer-billing.web.e2e.ts', 'mock monthly purchase unlocks Plus through the paywall', ['zone-paiement']],
    ['tests/dreamer-capture-save.web.e2e.ts', 'capture keeps its draft after a storage failure, then saves it once across reload', ['zone-sauvegarde']],
    ['tests/dreamer-forgot-password.web.e2e.ts', 'a forgotten password asks for a valid email, then confirms the link without saying whether the account exists', ['zone-connexion']],
    ['tests/dreamer-journal-filters.web.e2e.ts', 'the bar keeps the favorite dreams or those left to deepen, and a second tap shows every dream again', ['zone-journal']],
    ['tests/dreamer-journeys.web.e2e.ts', 'free user saves a dream and finds the exact story in the journal', ['zone-sauvegarde']],
    ['tests/dreamer-journeys.web.e2e.ts', 'guest can start a first dream from onboarding', ['zone-capture']],
    ['tests/dreamer-journeys.web.e2e.ts', 'guest keeps the same draft when switching capture modes', ['zone-capture']],
  ]);
});

// The engine's own collection, with no browser and no app: each test with its resolved
// tags, describe and fixture levels included. A source scan cannot tell which test a tag is on.
function collectedWebTests(product) {
  // Each product's own default locale: other-locale tests are still listed, as skips.
  const inherited = { ...process.env };
  delete inherited.E2E_WEB_LOCALE;
  const result = spawnSync(process.execPath, ['--import', './preload-web-matchers.mjs', 'node_modules/e2e/dist/cli/bin.js', 'list', '--reporter', 'json'], {
    cwd: fileURLToPath(new URL('.', import.meta.url)), encoding: 'utf8',
    env: { ...inherited, E2E_PRODUCT: product, E2E_PLATFORM: 'web', E2E_PERSONAS: '0', E2E_BUGBASH: '0',
      E2E_TELEMETRY_DISABLED: '1', DO_NOT_TRACK: '1', CI: '1', NO_COLOR: '1' },
  });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout).pairs;
}

test('every web journey is reachable by a zone, or kept release-only with a reason', () => {
  const zoneTags = new Set(ZONES.flatMap(zone => zone.tags));
  const listed = new Set(ZONES.flatMap(zone => zone.tests));
  const files = new Set();
  for (const product of ['dreamer', 'lucid', 'meditation']) {
    for (const pair of collectedWebTests(product)) {
      const file = `tools/e2e/${pair.file}`;
      if (!/^tools\/e2e\/tests\/(dreamer|lucid|meditation)[^/]*\.web\.e2e\.ts$/.test(file)) continue;
      files.add(file);
      if (listed.has(file) || Object.hasOwn(UNZONED, file)) continue;
      // Smoke tests run in their own gate and bug-bash repros in verify:release; the parcours
      // selects a test of an unlisted file only through one of its zone tags.
      assert.ok(pair.tags.some(tag => tag === 'smoke' || tag === 'bugbash' || zoneTags.has(tag)),
        `${pair.file} › ${pair.title}: no zone reaches it; tag it with its zone or list the file in UNZONED`);
    }
  }
  assert.ok(files.size > 40);
  for (const [file, reason] of Object.entries(UNZONED)) {
    assert.ok(existsSync(new URL(`../../${file}`, import.meta.url)), file);
    assert.ok(reason.trim(), file);
    assert.equal(listed.has(file), false, `${file} must be zoned or listed in UNZONED, not both`);
  }
  // A renamed journey must not silently drop out of its zone.
  for (const file of listed) assert.ok(existsSync(new URL(`../../${file}`, import.meta.url)), file);
});

test('changes in behavioral owners select their journeys without selecting unrelated billing', () => {
  const cases = [
    ['apps/dreamer/features/capture/conversation/useCaptureConversation.ts', 'dreamer-capture-chat.web.e2e.ts'],
    ['apps/dreamer/features/capture/useCaptureSave.ts', 'dreamer-capture-save.web.e2e.ts'],
    ['apps/dreamer/features/capture/draft/useRecordingDraftScope.ts', 'dreamer-capture-save.web.e2e.ts'],
    ['apps/dreamer/features/chat/useDreamChatSend.ts', 'dreamer-reflection-context.web.e2e.ts'],
    ['apps/dreamer/features/chat/send.ts', 'dreamer-chat-category.web.e2e.ts'],
    ['apps/dreamer/features/chat/ui/MessagesList.tsx', 'dreamer-plus-channels.web.e2e.ts'],
    ['apps/dreamer/core/speech/nativeRecognition.ts', 'dreamer-system-speech.web.e2e.ts'],
    ['shared/auth/auth.web.ts', 'dreamer-forgot-password.web.e2e.ts'],
    // The reset-password route body, moved out of app/auth/.
    ['shared/auth/ui/ResetPasswordRoute.tsx', 'dreamer-forgot-password.web.e2e.ts'],
    ['shared/network/supabase.ts', 'dreamer-security-url.web.e2e.ts'],
    ['app/symbol-detail/[id].tsx', 'dreamer-symbol-links.web.e2e.ts'],
    ['app/moon-letter.tsx', 'dreamer-moon-letter.web.e2e.ts'],
    ['apps/dreamer/features/recap/moonLetter.ts', 'dreamer-moon-letter.web.e2e.ts'],
    ['apps/dreamer/features/recap/weeklyRecap.ts', 'dreamer-weekly-recap.web.e2e.ts'],
    ['apps/dreamer/features/recap/WeeklyRecapScreen.tsx', 'dreamer-weekly-recap.web.e2e.ts'],
    ['apps/dreamer/features/guides/reading.ts', 'dreamer-guide-progress.web.e2e.ts'],
    ['apps/dreamer/features/guides/GuideReadingHost.tsx', 'dreamer-guide-progress.web.e2e.ts'],
    ['apps/dreamer/features/analysis/AnalysisReadingModal.tsx', 'dreamer-reflection-context.web.e2e.ts'],
    ['apps/dreamer/features/guides/GuideReadingHost.tsx', 'dreamer-dream-guides.web.e2e.ts', 'fr-FR'],
    ['app/settings.tsx', 'dreamer-settings.web.e2e.ts', 'fr-FR'],
    ['apps/dreamer/features/journal/share/DreamShareSheet.tsx', 'dreamer-web-share.web.e2e.ts'],
    ['apps/dreamer/features/journal/ui/DreamPersonalNotes.tsx', 'dreamer-personal-notes.web.e2e.ts'],
    ['apps/dreamer/core/dream/personalNotes.ts', 'dreamer-personal-notes.web.e2e.ts'],
    ['apps/dreamer/features/analysis/preview.ts', 'dreamer-analysis-preview.web.e2e.ts'],
    ['app/(tabs)/journal.tsx', 'dreamer-native-large-text-polish.web.e2e.ts', 'fr-FR'],
    ['apps/dreamer/core/web/browserAlert.ts', 'dreamer-web-dialogs.web.e2e.ts'],
    ['apps/dreamer/features/home/TodayHero.tsx', 'dreamer-home-editorial.web.e2e.ts'],
    ['apps/dreamer/features/trends/TrendsSky.tsx', 'dreamer-trends-editorial.web.e2e.ts'],
    ['apps/dreamer/features/onboarding/state.ts', 'dreamer-onboarding-features.web.e2e.ts'],
    ['apps/dreamer/core/navigation/DesktopSidebar.tsx', 'dreamer-desktop-shell.web.e2e.ts'],
    ['shared/ui/DreamerBackground.tsx', 'dreamer-backgrounds.web.e2e.ts', 'fr-FR'],
  ];
  for (const [source, file, locale] of cases) {
    // A French-only journey is selected in its own French context.
    const expected = { id: 'expected', file: `tools/e2e/tests/${file}`, tags: locale ? [`locale-${locale}`] : [] };
    const selection = parcoursExclude([expected, billing, bug], [source], locale);
    assert.equal(selection.exclude.expected, undefined, source);
    assert.ok(selection.exclude.billing, source);
    assert.ok(selection.exclude.bug, source);
  }
  for (const source of ['shared/subscription/useSubscription.ts', 'shared/subscription/internal/useSubscriptionExpiryTimer.ts', 'apps/dreamer/features/quota/useQuota.ts',
    'shared/subscription/revenuecat.ts', 'shared/subscription/errors.ts']) {
    assert.equal(parcoursExclude([billing], [source]).exclude.billing, undefined, source);
  }
});

test('release-sensitive Dreamer sources select the journeys that exercise them', () => {
  const cases = [
    ['shared/auth/appleAuth.ts', 'dreamer-forgot-password.web.e2e.ts'],
    ['apps/dreamer/core/notifications/real.ts', 'dreamer-settings.web.e2e.ts'],
    ['apps/dreamer/core/notifications/reminderOptIn.ts', 'dreamer-settings.web.e2e.ts'],
    ['apps/dreamer/core/speech/permissionActivity.ts', 'dreamer-capture-chat.web.e2e.ts'],
    ['apps/dreamer/features/analysis/ai/index.ts', 'dreamer-reflection-context.web.e2e.ts'],
    ['apps/dreamer/features/analysis/ai/real.ts', 'dreamer-ai-consent.web.e2e.ts'],
    ['apps/dreamer/features/journal/analysis.ts', 'dreamer-analysis-preview.web.e2e.ts'],
    ['apps/dreamer/features/journal/analysis.ts', 'dreamer-guest-limits.web.e2e.ts'],
  ];
  for (const [source, file] of cases) {
    const expected = { id: 'expected', file: `tools/e2e/tests/${file}`, tags: [] };
    assert.equal(parcoursExclude([expected, bug], [source]).exclude.expected, undefined, `${source} -> ${file}`);
  }
});

test('a unit test or snapshot next to app code selects no zone and is not app code', () => {
  for (const file of ['shared/subscription/__tests__/useSubscription.test.tsx', 'apps/dreamer/core/dream/__tests__/utils.test.ts',
    'apps/dreamer/features/journal/ui/__tests__/__snapshots__/DreamCard.test.tsx.snap', 'apps/meditation/app/__tests__/index.test.tsx']) {
    assert.deepEqual(zonesForFiles([file]), [], file);
    assert.equal(isDreamerAppPath(file), false, file);
  }
  // Both apps use the subscription (ADR-003): its change selects Dreamer's payment zone and Lucid's.
  assert.deepEqual(zonesForFiles(['shared/subscription/useSubscription.ts']).map(zone => zone.id), ['paiement', 'lucid']);
});

test('a changed release-only journey file is not a parcours the PR gate owes', () => {
  for (const file of Object.keys(UNZONED)) {
    const broad = { id: 'broad', tags: [], file };
    const decision = parcoursExclude([broad], [file]);
    assert.equal(decision.exclude.broad, UNTOUCHED, file);
    assert.equal(decision.note, 'aucun-parcours', file);
  }
});

test('the guest account row selects the journey that opens account creation from it', () => {
  const row = { id: 'row', tags: ['zone-connexion'], file: 'tools/e2e/tests/dreamer-journeys.web.e2e.ts' };
  assert.equal(parcoursExclude([row], ['apps/dreamer/features/settings/GuestAccountRow.tsx']).exclude.row, undefined);
});

test('a French-only selected journey runs in French rather than becoming an English skipped pass', () => {
  const french = { id: 'letter', file: 'tools/e2e/tests/dreamer-moon-letter.web.e2e.ts', tags: ['locale-fr-FR'] };
  const files = ['app/moon-letter.tsx'];
  assert.ok(parcoursExclude([french], files, 'en-US').exclude.letter);
  assert.equal(parcoursExclude([french], files, 'fr-FR').exclude.letter, undefined);
  assert.ok(parcoursExclude([french], ['app/paywall.tsx'], 'fr-FR').exclude.letter);
});

test('the rerun environment preserves both effective models, including judge overrides', () => {
  const env = { E2E_PERSONA_ACT_MODEL: 'actor', E2E_PERSONA_JUDGE_MODEL: 'judge' };
  assert.deepEqual(personaModels(personaEnvironment(env)), personaModels(env));
  assert.equal(personaModels({ ...env, E2E_PERSONA_MODEL: ' override ' }).personaModel, 'override');
  assert.deepEqual(personaModels({ E2E_PERSONA_MODEL: ' ', E2E_PERSONA_JUDGE_MODEL: ' ' }),
    { personaModel: PERSONA_ACT_MODEL, personaJudgeModel: PERSONA_ASSERT_MODEL });
});

test('the decision model cannot revive a journey in the wrong locale', () => {
  const french = { id: 'fr-capture', tags: ['zone-capture', 'locale-fr-FR'], file: 'tools/e2e/tests/dreamer-capture-editor.web.e2e.ts' };
  const zones = parcoursExclude([french], ['app/recording.tsx'], 'en-US');
  assert.equal(zones.exclude[french.id], 'ce parcours appartient à un autre contexte de langue');
  assert.equal(widenWithDecision(zones, { exclude: {} }).exclude[french.id], zones.exclude[french.id]);
});

test('each shared journey step lists exactly the gated web journeys that import it, and a change to it runs them', () => {
  const tests = new URL('./tests/', import.meta.url);
  const journeys = readdirSync(tests).filter(name => name.endsWith('.web.e2e.ts'));
  for (const [step, listed] of Object.entries(SHARED_JOURNEY_STEPS)) {
    const module = step.slice('tools/e2e/'.length).replace(/\.ts$/, '');
    const importers = journeys.filter(name => readFileSync(new URL(name, tests), 'utf8').includes(`from '../${module}'`))
      .map(name => `tools/e2e/tests/${name}`).filter(file => !Object.hasOwn(UNZONED, file)).sort();
    assert.deepEqual([...listed].sort(), importers, step);
    const journey = { id: 'shared', tags: [], file: listed[0] };
    assert.equal(parcoursExclude([journey], [step]).exclude.shared, undefined, step);
  }
});

test('the lucid zone names every Lucid web journey file the config and the gate select', () => {
  const dir = fileURLToPath(new URL('./tests/', import.meta.url));
  const files = readdirSync(dir).filter(name => /^lucid\.([a-z0-9]+\.)?web\.e2e\.ts$/.test(name)).map(name => `tools/e2e/tests/${name}`).sort();
  assert.ok(files.length > 1);
  assert.deepEqual([...ZONES.find(zone => zone.id === 'lucid').tests].sort(), files);
});

// A journey raises a `restore` flag before it changes a device-wide setting; only the
// afterEach hook puts the setting back when the journey fails or times out.
test('every native journey file that uses the restore flags registers the restore hook', () => {
  const dir = fileURLToPath(new URL('./tests/', import.meta.url));
  const using = readdirSync(dir).filter(name => name.endsWith('.e2e.ts'))
    .filter(name => /\brestore\b[^;]*from '\.\.\/dreamer-native-fixtures'/.test(readFileSync(dir + name, 'utf8')));
  assert.ok(using.length > 0);
  for (const name of using) assert.match(readFileSync(dir + name, 'utf8'), /^afterEach\(restoreDeviceSettings\);$/m, name);
});
