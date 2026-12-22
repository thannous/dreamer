import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GATE_MAX_FAILURES, changedFiles, decideParcours, decideSmoke, diffBase, gateBudget, gateContexts, gateLanes, idleCores, probeRange, runGate, probeWebBrowser } from './pr-gate.mjs';
import { REUSE_ENV } from './journey-passes.mjs';
import { SDK_PINS } from './qualification.mjs';
import { DEPENDENCIES, SMOKE_STACK, UNZONED, parcoursExclude, selectionOwesNothing } from './zones.mjs';

// A fixed budget: the tests do not sample the machine's idle cores.
const gate = (mode, root, files, ready, options = {}, execute) => runGate(mode, root, files, ready, { budget: 8, ...options }, execute);

test('docs-only and non-app diffs skip both gates', () => {
  const files = ['doc_web_interne/docs/README.md', 'AGENTS.md', 'specs/noctalia-lucid-trainer.md'];
  assert.equal(decideParcours(files).launch, false);
  assert.match(decideParcours(files).reason, /PARCOURS SAUTE/);
  assert.equal(decideSmoke(files).launch, false);
  assert.match(decideSmoke(files).reason, /FUMEE SAUTEE/);
});

test('light admission runs the selector again and cannot admit a newly required browser', async () => {
  for (const mode of ['parcours', 'smoke']) {
    let runs = 0;
    const execute = () => { runs++; return 0; };
    const ready = { get ok() { assert.fail('Chromium readiness started on the light slot'); } };
    const options = { noBrowser: true, model: true };
    assert.equal(await gate(mode, '.', ['README.md'], ready, options, execute), 0);
    assert.equal(await gate(mode, '.', ['apps/dreamer/core/ui/Toast.tsx'], ready, options, execute), 1);
    assert.equal(runs, 0);
  }
});

test('a Dreamer recording change runs parcours and smoke on web', () => {
  const files = ['app/recording.tsx', 'README.md'];
  assert.deepEqual(decideParcours(files, { model: false }).products, ['dreamer']);
  assert.deepEqual(decideSmoke(files).products, ['dreamer']);
});

test('an unmapped component runs smoke only', () => {
  const files = ['apps/dreamer/core/ui/Toast.tsx'];
  assert.equal(decideParcours(files, { model: false }).launch, false);
  assert.equal(decideSmoke(files).launch, true);
});

test('with the decision model, any Dreamer app diff lets it judge the Dreamer and Lucid parcours', () => {
  assert.deepEqual(decideParcours(['apps/dreamer/core/ui/Toast.tsx'], { model: true }).products, ['dreamer', 'lucid']);
  assert.deepEqual(decideParcours(['app/journal/[id].tsx'], { model: true }).products, ['dreamer', 'lucid']);
  // Lucid-only and Meditation paths keep their own zone; docs and native journeys still launch nothing.
  assert.deepEqual(decideParcours(['apps/lucid/app/lucid/index.tsx'], { model: true }).products, ['lucid']);
  assert.deepEqual(decideParcours(['apps/meditation/app/index.tsx'], { model: true }).products, ['meditation']);
  assert.equal(decideParcours(['doc_web_interne/docs/README.md', 'AGENTS.md'], { model: true }).launch, false);
  assert.equal(decideParcours(['tools/e2e/tests/dreamer.mobile.e2e.ts'], { model: true }).launch, false);
  // The key turns it on.
  const saved = process.env.OPENAI_API_KEY;
  try {
    process.env.OPENAI_API_KEY = 'test-key';
    assert.equal(decideParcours(['apps/dreamer/core/ui/Toast.tsx']).launch, true);
    process.env.OPENAI_API_KEY = '  ';
    assert.equal(decideParcours(['apps/dreamer/core/ui/Toast.tsx']).launch, false);
  } finally {
    if (saved === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = saved;
  }
});

test('a package update runs the journeys of every app it serves, with or without the decision model', () => {
  for (const model of [false, true]) {
    assert.deepEqual(decideParcours(['package.json', 'package-lock.json'], { model }).products, ['dreamer', 'lucid']);
    assert.deepEqual(decideParcours(['patches/expo+59.0.5.patch'], { model }).products, ['dreamer', 'lucid']);
    // #700: the browser and the engine changed, no app path did.
    assert.deepEqual(decideParcours(['tools/e2e/package.json', 'tools/e2e/package-lock.json'], { model }).products, ['dreamer', 'lucid', 'meditation']);
    // A script line of package.json updates no package; Meditation's own lockfile is in its zone.
    assert.equal(decideParcours(['package.json'], { model }).launch, false);
    assert.deepEqual(decideParcours(['apps/meditation/package-lock.json'], { model }).products, ['meditation']);
    assert.equal(decideParcours(['doc_web_interne/docs/package-lock.json', 'apps/site/package-lock.json'], { model }).launch, false);
  }
});

test('verify:pr reaches the parcours gate for every package update the gate replays', async () => {
  const { default: config } = await import('../../verify-local.config.mjs');
  const { when } = config.checks.find(check => check.name === 'parcours-touches');
  for (const path of Object.keys(DEPENDENCIES)) assert.ok(when.includes(path), path);
});

test('a parcours proof made without the key is not reused once the key turns the model on', async () => {
  const { decisionEnabled } = await import('./zones.mjs');
  const saved = process.env.OPENAI_API_KEY;
  const envOf = async (key, tag) => {
    if (key === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = key;
    // A fresh module instance reads the environment again.
    const { default: config } = await import(`${new URL('../../verify-local.config.mjs', import.meta.url).href}?${tag}`);
    return config.checks.find(check => check.name === 'parcours-touches').env;
  };
  try {
    for (const [key, tag] of [[undefined, 'none'], ['  ', 'blank'], ['sk-test', 'set']]) {
      const env = await envOf(key, tag);
      assert.deepEqual(env, { E2E_DECISION_FILTER: decisionEnabled({ OPENAI_API_KEY: key }) ? 'on' : 'off' }, tag);
      assert.equal(JSON.stringify(env).includes('sk-test'), false);
    }
  } finally {
    if (saved === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = saved;
  }
});

test('an empty English selection does not fail the gate, and the changed French journey still runs', async () => {
  const file = 'tools/e2e/tests/dreamer-symbol-dictionary.web.e2e.ts';
  const pair = { id: 'fr-dictionary', tags: ['locale-fr-FR'], file: 'tests/dreamer-symbol-dictionary.web.e2e.ts' };
  const visited = [];
  const execute = (_root, _product, _args, env) => {
    visited.push(env.E2E_WEB_LOCALE);
    const disposition = env.E2E_WEB_LOCALE === 'fr-FR' ? 'run' : 'skip';
    return disposition === 'run' || selectionOwesNothing([{ ...pair, disposition }], [file], env.E2E_WEB_LOCALE) ? 0 : 1;
  };
  assert.equal(await gate('parcours', '/tmp', [file], { ok: true }, { model: false }, execute), 0);
  assert.ok(visited.includes('fr-FR'));
  const stillSkipped = (_root, _product, _args, env) =>
    selectionOwesNothing([{ ...pair, disposition: 'skip' }], [file], env.E2E_WEB_LOCALE) ? 0 : 1;
  assert.equal(await gate('parcours', '/tmp', [file], { ok: true }, { model: false }, stillSkipped), 1);
});

test('a model-judged diff without the runner fails like a touched zone', async () => {
  const missing = { ok: false, reason: 'PARCOURS NON JOUE: Chromium absent' };
  assert.equal(await gate('parcours', '/tmp', ['apps/dreamer/core/ui/Toast.tsx'], missing, { model: false }), 0);
  assert.equal(await gate('parcours', '/tmp', ['apps/dreamer/core/ui/Toast.tsx'], missing, { model: true }), 1);
});

test('a native-only diff skips instead of failing', () => {
  const files = ['tools/e2e/tests/dreamer.mobile.e2e.ts'];
  const decision = decideParcours(files);
  assert.equal(decision.launch, false);
  assert.match(decision.reason, /emulateur/);
  assert.equal(decideSmoke(files).launch, false);
});

test('a change to the stack every journey runs on starts the smoke set, docs and unrelated tooling do not', () => {
  for (const file of ['.nvmrc', 'package-lock.json', 'patches/expo+58.0.23.patch', 'app.json', 'tools/e2e/package.json',
    'tools/e2e/e2e.config.ts', 'tools/e2e/web-journeys.ts', 'tools/e2e/traced-parity-test.ts']) {
    assert.deepEqual(decideSmoke([file]).products, ['dreamer'], file);
  }
  for (const file of ['README.md', 'tools/e2e/README.md', 'tools/dev-local/manifest.mts', 'scripts/verify-local-config.test.js']) {
    assert.equal(decideSmoke([file]).launch, false, file);
  }
});

test('Lucid and Meditation do not start the Dreamer smoke set', () => {
  assert.equal(decideSmoke(['apps/lucid/app/lucid/index.tsx']).launch, false);
  assert.deepEqual(decideParcours(['apps/lucid/app/lucid/index.tsx']).products, ['lucid']);
  assert.equal(decideSmoke(['apps/meditation/app/index.tsx']).launch, false);
  assert.deepEqual(decideParcours(['apps/meditation/app/index.tsx']).products, ['meditation']);
});

test('a missing runner fails only when a web zone would actually run', async () => {
  const missing = { ok: false, reason: 'PARCOURS NON JOUE: Chromium absent' };
  assert.equal(await gate('parcours', '/tmp', ['AGENTS.md'], missing), 0);
  assert.equal(await gate('parcours', '/tmp', ['tools/e2e/tests/dreamer.mobile.e2e.ts'], missing), 0);
  assert.equal(await gate('smoke', '/tmp', ['doc_web_interne/docs/README.md'], missing), 0);
  assert.equal(await gate('parcours', '/tmp', ['app/recording.tsx'], missing), 1);
  assert.equal(await gate('smoke', '/tmp', ['apps/dreamer/core/ui/Toast.tsx'], missing), 1);
});

test('a change to a shared journey step runs the journeys that import it', async () => {
  const { matchesAny } = await import(new URL('../../scripts/verify-local.mjs', import.meta.url).href);
  const { PARCOURS_WHEN } = await import(new URL('../../verify-local.config.mjs', import.meta.url).href);
  for (const step of ['tools/e2e/web-journeys.ts', 'tools/e2e/traced-parity-test.ts', 'tools/e2e/onboarding-fixtures.ts']) {
    assert.equal(matchesAny(step, PARCOURS_WHEN), true, step);
    assert.deepEqual(decideParcours([step], { model: false }).products, ['dreamer'], step);
  }
});

test('verify:pr reaches the smoke check for every path of the stack the smoke gate watches', async () => {
  const { matchesAny } = await import(new URL('../../scripts/verify-local.mjs', import.meta.url).href);
  const { SMOKE_WHEN } = await import(new URL('../../verify-local.config.mjs', import.meta.url).href);
  for (const entry of SMOKE_STACK) {
    const file = entry.endsWith('/') ? `${entry}sample.ts` : entry;
    assert.equal(matchesAny(file, SMOKE_WHEN), true, file);
    assert.deepEqual(decideSmoke([file]).products, ['dreamer'], file);
  }
});

test('verify:pr scopes skip docs and keep the named app paths', async () => {
  const { matchesAny } = await import(new URL('../../scripts/verify-local.mjs', import.meta.url).href);
  const { SMOKE_WHEN, PARCOURS_WHEN } = await import(new URL('../../verify-local.config.mjs', import.meta.url).href);
  assert.equal(matchesAny('doc_web_interne/docs/README.md', SMOKE_WHEN), false);
  assert.equal(matchesAny('doc_web_interne/docs/README.md', PARCOURS_WHEN), false);
  assert.equal(matchesAny('AGENTS.md', SMOKE_WHEN), false);
  assert.equal(matchesAny('app/recording.tsx', SMOKE_WHEN), true);
  assert.equal(matchesAny('apps/dreamer/features/capture/save.ts', SMOKE_WHEN), true);
  assert.equal(matchesAny('apps/lucid/app/lucid/index.tsx', SMOKE_WHEN), false);
  assert.equal(matchesAny('apps/meditation/app/index.tsx', SMOKE_WHEN), false);
  assert.equal(matchesAny('app/journal/[id].tsx', PARCOURS_WHEN), true);
  assert.equal(matchesAny('tools/e2e/zones.mjs', PARCOURS_WHEN), true);
  assert.equal(matchesAny('tools/e2e/pr-gate.mjs', PARCOURS_WHEN), true);
  // Unit tests next to app code skip both checks; the gate's own tests still reach parcours.
  for (const file of ['apps/dreamer/core/dream/__tests__/utils.test.ts', 'shared/subscription/__tests__/useSubscription.test.tsx',
    'apps/dreamer/features/journal/ui/__tests__/__snapshots__/DreamCard.test.tsx.snap', 'apps/meditation/app/__tests__/index.test.tsx']) {
    assert.equal(matchesAny(file, SMOKE_WHEN), false, file);
    assert.equal(matchesAny(file, PARCOURS_WHEN), false, file);
  }
  assert.equal(matchesAny('tools/e2e/pr-gate.test.mjs', PARCOURS_WHEN), true);
  assert.equal(matchesAny('tools/e2e/zone-filter.test.mjs', PARCOURS_WHEN), true);
  assert.equal(matchesAny('tools/e2e/tests/dreamer-billing.web.e2e.ts', SMOKE_WHEN), true);
});

test('a changed web journey runs its campaign even without a source zone', () => {
  assert.deepEqual(decideParcours(['tools/e2e/tests/dreamer-billing.web.e2e.ts']).products, ['dreamer']);
  assert.deepEqual(decideParcours(['tools/e2e/tests/lucid.web.e2e.ts']).products, ['lucid']);
  // Lucid's web journeys sit in several files; its persona pilot is not one of them.
  assert.deepEqual(decideParcours(['tools/e2e/tests/lucid.sleep.web.e2e.ts']).products, ['lucid']);
  assert.equal(decideParcours(['tools/e2e/tests/lucid-personas.web.e2e.ts']).launch, false);
  assert.deepEqual(decideParcours(['tools/e2e/tests/meditation.web.e2e.ts']).products, ['meditation']);
  // Native, bug bash, backend and support files are not web journeys of these campaigns.
  for (const file of ['tools/e2e/tests/dreamer.mobile.e2e.ts', 'tools/e2e/tests/bugbash/example.e2e.ts',
    'tools/e2e/tests/backend-sync.web.e2e.ts', 'tools/e2e/zones.mjs']) {
    assert.equal(decideParcours([file]).launch, false, file);
  }
});

test('an edit to a release-only journey file starts neither gate; the release campaign runs it', () => {
  const files = Object.keys(UNZONED);
  assert.ok(files.length > 0);
  for (const file of files) {
    assert.equal(decideParcours([file], { model: false }).launch, false, file);
    assert.equal(decideSmoke([file]).launch, false, file);
  }
  // With a zone touched in the same diff, the zone's journeys run, not the release-only file.
  const release = { id: 'broad', tags: [], file: files[0] };
  assert.equal(parcoursExclude([release], [files[0], 'app/journal/[id].tsx']).exclude.broad, 'le diff ne touche pas ce parcours');
});

test('unit tests and snapshots under the app folders start neither gate', () => {
  const files = ['apps/dreamer/core/dream/__tests__/utils.test.ts', 'shared/subscription/__tests__/useSubscription.test.tsx',
    'apps/dreamer/features/journal/ui/__tests__/__snapshots__/DreamCard.test.tsx.snap'];
  assert.equal(decideParcours(files, { model: true }).launch, false);
  assert.equal(decideSmoke(files).launch, false);
  // The source next to them still starts both.
  assert.equal(decideSmoke(['shared/subscription/useSubscription.ts']).launch, true);
  // Both apps use the subscription (ADR-003): its change runs Dreamer's payment zone and Lucid's.
  assert.deepEqual(decideParcours(['shared/subscription/useSubscription.ts'], { model: false }).products, ['dreamer', 'lucid']);
});

test('verify:pr reaches the gate for every web journey the gate would run', async () => {
  const { matchesAny } = await import(new URL('../../scripts/verify-local.mjs', import.meta.url).href);
  const { PARCOURS_WHEN } = await import(new URL('../../verify-local.config.mjs', import.meta.url).href);
  const { readdirSync } = await import('node:fs');
  // The engine skips parcours-touches when no path matches, before the gate runs:
  // each journey the gate launches must also be in the check's scope.
  const journeys = readdirSync(new URL('./tests/', import.meta.url))
    .map(name => `tools/e2e/tests/${name}`)
    .filter(file => decideParcours([file], { model: false }).launch);
  assert.ok(journeys.includes('tools/e2e/tests/lucid.web.e2e.ts'));
  assert.ok(journeys.includes('tools/e2e/tests/meditation.web.e2e.ts'));
  assert.ok(journeys.includes('tools/e2e/tests/dreamer-home-editorial.web.e2e.ts'));
  for (const file of journeys) assert.equal(matchesAny(file, PARCOURS_WHEN), true, file);
});

test('a changed smoke journey runs in the smoke check, which verify:pr reaches', async () => {
  const { matchesAny } = await import(new URL('../../scripts/verify-local.mjs', import.meta.url).href);
  const { SMOKE_WHEN } = await import(new URL('../../verify-local.config.mjs', import.meta.url).href);
  const { parcoursExclude } = await import('./zones.mjs');
  const file = 'tools/e2e/tests/dreamer-capture-save.web.e2e.ts';
  // The parcours selection leaves its smoke test out by design...
  const smokeTest = { id: 'save', tags: ['capture-save', 'smoke', 'zone-sauvegarde'], file };
  assert.equal(parcoursExclude([smokeTest], [file]).exclude.save, 'la fumée PR joue ce parcours');
  // ...so the smoke check must be in scope and launch for that diff alone.
  assert.equal(matchesAny(file, SMOKE_WHEN), true);
  assert.deepEqual(decideSmoke([file]).products, ['dreamer']);
  // Lucid and Meditation journeys carry no smoke tag and do not start it.
  assert.equal(decideSmoke(['tools/e2e/tests/lucid.web.e2e.ts']).launch, false);
  assert.equal(matchesAny('tools/e2e/tests/meditation.web.e2e.ts', SMOKE_WHEN), false);
});

test('parcours launch each real language/feature context with the diff filter, no model and no personas', async () => {
  const calls = [];
  const execute = (_root, product, args, environment) => { calls.push({ product, args, environment }); return 0; };
  assert.equal(await gate('parcours', '/unused', ['app/moon-letter.tsx'], { ok: true }, { model: false }, execute), 0);
  assert.deepEqual(calls.map(call => call.environment.E2E_WEB_LOCALE), ['en-US', 'fr-FR', 'de-DE', 'en-US']);
  for (const call of calls) {
    assert.equal(call.environment.E2E_PERSONAS, '0');
    assert.ok(call.args.includes('--changed-since'));
    assert.ok(call.args.includes('--pass-with-no-tests'));
    assert.equal(call.args[call.args.indexOf('--max-failures') + 1], GATE_MAX_FAILURES);
  }
  assert.equal(calls[3].environment.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED, 'false');
  assert.equal(await gate('parcours', '/unused', ['apps/dreamer/features/quota/useQuota.ts'], { ok: true }, { model: false }, () => 3), 3);
});

test('a red run stops none of the others, and the first red one in the listed order gives the status', async () => {
  // A shared path selects Dreamer's four contexts and Lucid's one.
  const started = [];
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const name = (product, environment) => `${product} ${environment.E2E_WEB_LOCALE} ${environment.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED} x${environment.E2E_WORKERS}`;
  const execute = async (_root, product, _args, environment) => {
    started.push(name(product, environment));
    if (environment.E2E_WEB_LOCALE === 'en-US' && environment.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED === 'true') await held;
    return environment.E2E_WEB_LOCALE === 'fr-FR' && product === 'dreamer' ? 4 : product === 'lucid' ? 5 : 0;
  };
  const running = gate('parcours', '/unused', ['shared/subscription/plans.ts'], { ok: true }, { model: false, budget: 12 }, execute);
  await new Promise(resolve => setImmediate(resolve));
  // The English pass is still running on its lane; the second lane went through every other
  // run, past the red French one, on the last quarter of the workers.
  assert.deepEqual(started, ['dreamer en-US true x9', 'dreamer fr-FR true x3', 'dreamer de-DE true x3', 'dreamer en-US false x3', 'lucid fr-FR false x3']);
  release();
  assert.equal(await running, 4);
});

test('the gate\'s runs share a worker budget that follows the machine\'s idle cores', async () => {
  // The Mac mini: 12 when it has room, then one worker per idle core, the former 8 once it is loaded.
  assert.deepEqual([18, 12, 11, 10, 9, 8, 5, 0].map(idle => gateBudget(idle, 18, {})), [12, 12, 11, 10, 9, 8, 8, 8]);
  // A smaller machine keeps two cores free, down to half its cores.
  assert.deepEqual([10, 6, 0].map(idle => gateBudget(idle, 10, {})), [8, 6, 5]);
  assert.deepEqual([8, 5, 0].map(idle => gateBudget(idle, 8, {})), [6, 5, 4]);
  // From four cores up the floor is four workers, whatever the load: English on three, the other passes on one.
  assert.deepEqual([6, 0].map(idle => gateBudget(idle, 6, {})), [4, 4]);
  assert.deepEqual([4, 0].map(idle => gateBudget(idle, 4, {})), [4, 4]);
  assert.deepEqual([3, 2, 1].map(cores => gateBudget(cores, cores, {})), [1, 1, 1]);
  assert.deepEqual(gateLanes(['en', 'fr'], 4).map(lane => lane[0].workers), [3, 1]);
  assert.equal(gateBudget(64, 64, {}), 12);
  // The caller's own count is the budget, held to what the runner accepts.
  assert.equal(gateBudget(18, 18, { E2E_WORKERS: '2' }), 2);
  for (const refused of ['0', '', 'abc', '100', '1.5']) assert.throws(() => gateBudget(18, 18, { E2E_WORKERS: refused }), /E2E_WORKERS takes 1-99/, refused);
  // One worker: the runs follow one another on a single lane.
  assert.deepEqual(gateLanes(['en', 'fr', 'de'], 1), [[{ run: 'en', workers: 1 }, { run: 'fr', workers: 1 }, { run: 'de', workers: 1 }]]);
  // Idle cores: what each core left unused between two readings, whatever the load average says.
  const readings = [
    [{ times: { user: 100, nice: 0, sys: 0, idle: 100, irq: 0 } }, { times: { user: 0, nice: 0, sys: 0, idle: 50, irq: 0 } }],
    [{ times: { user: 175, nice: 0, sys: 0, idle: 125, irq: 0 } }, { times: { user: 0, nice: 0, sys: 0, idle: 150, irq: 0 } }],
  ];
  assert.equal(await idleCores(1, () => readings.shift(), async () => {}), 1.25);
  // A counter that did not move is a core that gave nothing.
  const still = [{ times: { user: 1, nice: 0, sys: 0, idle: 1, irq: 0 } }];
  assert.equal(await idleCores(1, () => still, async () => {}), 0);
  // One run takes it all; several split it, the first run on three quarters.
  assert.deepEqual(gateLanes(['smoke'], 12), [[{ run: 'smoke', workers: 12 }]]);
  assert.deepEqual(gateLanes(['en', 'fr', 'de'], 12), [[{ run: 'en', workers: 9 }], [{ run: 'fr', workers: 3 }, { run: 'de', workers: 3 }]]);
  assert.deepEqual(gateLanes(['en', 'fr'], 8).map(lane => lane[0].workers), [6, 2]);
  assert.deepEqual(gateLanes(['lucid', 'meditation'], 2).map(lane => lane[0].workers), [1, 1]);
  assert.deepEqual(gateLanes([], 12), []);
});

test('a run that cannot start is red and stops none of the others', async () => {
  const seen = [];
  const execute = async (_root, product, _args, environment) => {
    seen.push(`${product} ${environment.E2E_WEB_LOCALE}`);
    if (environment.E2E_WEB_LOCALE === 'de-DE') throw new Error('spawn failed');
    return 0;
  };
  assert.equal(await gate('parcours', '/unused', ['shared/subscription/plans.ts'], { ok: true }, { model: false }, execute), 1);
  assert.equal(seen.length, 5);
});

test('a stopped gate lets its runs in flight end and starts none of the queued ones', async () => {
  const started = [];
  let stopped = false;
  const execute = async (_root, product, _args, environment) => {
    started.push(`${product} ${environment.E2E_WEB_LOCALE}`);
    // The signal arrives while the English and French runs are in flight.
    if (environment.E2E_WEB_LOCALE === 'fr-FR') stopped = true;
    return stopped ? 130 : 0;
  };
  const status = await gate('parcours', '/unused', ['shared/subscription/plans.ts'], { ok: true }, { model: false, cancelled: () => stopped }, execute);
  assert.deepEqual(started, ['dreamer en-US', 'dreamer fr-FR']);
  assert.equal(status, 130);
});

test('the gate plays a file\'s journeys side by side, and only the parcours leave out what already passed', () => {
  for (const { environment } of [...gateContexts('parcours', 'dreamer'), ...gateContexts('parcours', 'lucid'), ...gateContexts('parcours', 'meditation')]) {
    assert.equal(environment.E2E_FULLY_PARALLEL, '1');
    assert.equal(environment[REUSE_ENV], '1');
  }
  const [smoke] = gateContexts('smoke', 'dreamer');
  assert.equal(smoke.environment.E2E_FULLY_PARALLEL, '1');
  // The smoke run has no --changed-since: its filter is inactive and it replays every time.
  assert.equal(smoke.environment[REUSE_ENV], undefined);
});

test('smoke runs the tagged Dreamer journeys once, without bug bash, and stops a systemic break early', async () => {
  const calls = [];
  const execute = (_root, product, args) => { calls.push({ product, args }); return 1; };
  assert.equal(await gate('smoke', '/unused', ['app/recording.tsx'], { ok: true }, {}, execute), 1);
  assert.deepEqual(calls, [{ product: 'dreamer', args: ['--tag', 'smoke', '--exclude-tag', 'bugbash', '--max-failures', GATE_MAX_FAILURES] }]);
  assert.ok(Number(GATE_MAX_FAILURES) >= 1);
});

test('Metro shares its budget across concurrent lanes for both single and queued contexts', async () => {
  for (const [mode, budget, lanes] of [['smoke', 12, 1], ['parcours', 8, 2], ['parcours', 1, 1]]) {
    const calls = [];
    const execute = (_root, _product, _args, environment) => { calls.push(environment); return 0; };
    const status = await gate(mode, '/unused', ['apps/dreamer/core/ui/Toast.tsx'], { ok: true }, { model: true, budget }, execute);
    assert.equal(status, 0);
    assert.equal(calls.length, mode === 'smoke' ? 1 : 5);
    for (const env of calls) assert.equal(env.VERIFY_LOCAL_PR_LANES, String(lanes));
  }
});

test('model selection retains Dreamer language passes and the Lucid campaign', async () => {
  const calls = [];
  const execute = (_root, product, args, environment) => { calls.push({ product, args, environment }); return 0; };
  assert.equal(await gate('parcours', '/unused', ['apps/dreamer/core/ui/Toast.tsx'], { ok: true }, { model: true }, execute), 0);
  assert.deepEqual(calls.map(call => call.product), ['dreamer', 'dreamer', 'dreamer', 'dreamer', 'lucid']);
  assert.deepEqual(calls.slice(0, 4).map(call => call.environment.E2E_WEB_LOCALE), ['en-US', 'fr-FR', 'de-DE', 'en-US']);
  for (const call of calls) {
    assert.equal(call.environment.E2E_PERSONAS, '0');
    assert.equal(call.environment.E2E_BUGBASH, '0');
    assert.ok(call.args.includes('--changed-since'));
  }
});

function browserRuntime(overrides = {}) {
  const closed = [];
  const browser = { version: () => '158.0.8127.18', close: async () => { closed.push(true); } };
  const runtime = {
    e2eVersion: SDK_PINS.e2e, webVersion: SDK_PINS['@e2e-dev/web'],
    coreVersion: '1.65.0', matcherVersion: '1.65.0', expectedBrowserVersion: '158.0.8127.18',
    chromium: { launch: async options => {
      assert.deepEqual(options, { headless: true, timeout: 10_000 });
      return browser;
    } }, ...overrides,
  };
  return { runtime, browser, closed };
}

test('browser readiness accepts the installed headless engine and closes it', async () => {
  const { runtime, closed } = browserRuntime();
  assert.deepEqual(await probeWebBrowser('/unused', () => runtime), {
    ok: true, version: '158.0.8127.18', webVersion: SDK_PINS['@e2e-dev/web'], playwrightVersion: '1.65.0',
  });
  assert.equal(closed.length, 1);
});

test('browser readiness rejects a missing shell instead of passing its metadata', async () => {
  const { runtime } = browserRuntime({ chromium: { launch: async () => { throw new Error('ENOENT'); } } });
  assert.deepEqual(await probeWebBrowser('/unused', () => runtime), { ok: false, code: 'BROWSER_UNAVAILABLE' });
});

test('browser readiness rejects a foreign SDK or mismatched engine and matcher before launching', async () => {
  for (const mismatch of [{ e2eVersion: '0.0.0' }, { webVersion: '0.0.0' }, { matcherVersion: '1.0.0' }]) {
    let launched = false;
    const { runtime } = browserRuntime({ ...mismatch, chromium: { launch: async () => { launched = true; } } });
    assert.deepEqual(await probeWebBrowser('/unused', () => runtime), { ok: false, code: 'ENGINE_VERSION' });
    assert.equal(launched, false);
  }
});

test('browser readiness rejects a browser version from another build and still closes it', async () => {
  const { runtime, closed } = browserRuntime({ expectedBrowserVersion: '155.0.0.0' });
  assert.deepEqual(await probeWebBrowser('/unused', () => runtime), { ok: false, code: 'BROWSER_VERSION' });
  assert.equal(closed.length, 1);
});

test('browser readiness refuses a failed browser cleanup', async () => {
  const { runtime, browser } = browserRuntime();
  browser.close = async () => { throw new Error('cleanup failed'); };
  assert.deepEqual(await probeWebBrowser('/unused', () => runtime), { ok: false, code: 'BROWSER_CLEANUP' });
});

test('a Markdown file under an app folder starts no journey and no Meditation check', async () => {
  // No bundle loads it: before this, editing apps/meditation/AGENTS.md ran the Meditation
  // checks and its seven web journeys.
  const { matchesAny } = await import(new URL('../../scripts/verify-local.mjs', import.meta.url).href);
  const config = await import(new URL('../../verify-local.config.mjs', import.meta.url).href);
  const meditation = config.default.checks.find(check => check.name === 'meditation');
  for (const file of ['apps/meditation/AGENTS.md', 'apps/meditation/store/privacy.md', 'apps/dreamer/features/badges/README.md',
    'apps/dreamer/core/mock-data/README.md', 'apps/lucid/README.md', 'shared/ui/README.mdx']) {
    assert.equal(decideParcours([file], { model: true }).launch, false, file);
    assert.equal(decideSmoke([file]).launch, false, file);
    assert.equal(matchesAny(file, config.PARCOURS_WHEN), false, file);
    assert.equal(matchesAny(file, config.SMOKE_WHEN), false, file);
    assert.equal(matchesAny(file, meditation.when), false, file);
    assert.equal(matchesAny(file, meditation.inputs), false, file);
  }
  // Code beside those documents still starts everything it started.
  assert.equal(matchesAny('apps/meditation/app/index.tsx', meditation.when), true);
  assert.equal(matchesAny('apps/meditation/package.json', meditation.when), true);
  assert.equal(matchesAny('apps/meditation/app/index.tsx', config.PARCOURS_WHEN), true);
  assert.equal(matchesAny('apps/dreamer/features/badges/BadgeGrid.tsx', config.SMOKE_WHEN), true);
  assert.equal(matchesAny('apps/dreamer/core/mock-data/generators.ts', config.SMOKE_WHEN), true);
  // In a mixed diff the document adds no product to what the code selects.
  assert.deepEqual(decideParcours(['apps/lucid/app/lucid/index.tsx', 'apps/meditation/AGENTS.md'], { model: false }).products, ['lucid']);
  assert.deepEqual(decideParcours(['apps/meditation/app/index.tsx', 'apps/meditation/AGENTS.md'], { model: false }).products, ['meditation']);
});

test('the diff starts at verify:pr\'s merge base in its isolated copy, at origin/master anywhere else', async () => {
  const base = 'a'.repeat(40);
  const calls = [];
  const git = (tree) => (_command, args) => {
    calls.push(args);
    if (args[0] === 'rev-parse') return tree === null ? { status: 128, stdout: '' } : { status: 0, stdout: `${tree}\n` };
    if (args[0] === 'merge-base') return { status: 0, stdout: `${args[1]}\n` };
    return { status: 0, stdout: 'app/index.tsx\0' };
  };
  const copy = { VERIFY_LOCAL_MERGE_BASE: base, VERIFY_LOCAL_TREE: 'tree' };
  assert.equal(diffBase('/copy', copy, git('tree')), base, 'HEAD has the verified tree: the engine\'s base');
  assert.equal(diffBase('/copy', {}, git('tree')), 'origin/master', 'by hand');
  assert.equal(diffBase('/other', copy, git('other tree')), 'origin/master', 'a scratch repository of a test');
  assert.equal(diffBase('/unused', copy, git(null)), 'origin/master', 'not a repository');
  assert.equal(diffBase('/copy', { ...copy, VERIFY_LOCAL_MERGE_BASE: 'origin/main' }, git('tree')), 'origin/master', 'only a commit id');
  // The diff and the journeys' --changed-since use that same base.
  calls.length = 0;
  assert.deepEqual(changedFiles('/copy', git('tree'), base), { files: ['app/index.tsx'] });
  assert.deepEqual(calls[0], ['merge-base', base, 'HEAD']);
  const runs = [];
  await gate('parcours', '/copy', ['app/moon-letter.tsx'], { ok: true }, { model: false, since: base }, (_root, _product, args) => { runs.push(args); return 0; });
  assert.ok(runs.length > 0 && runs.every(args => args[args.indexOf('--changed-since') + 1] === base));
});

test('a readiness probe judges the verified commit against the engine\'s merge base, not the checkout\'s HEAD', () => {
  const [parent, child] = ['a'.repeat(40), 'c'.repeat(40)];
  const known = new Set([parent, child]);
  // A stacked child that changes only a gate test, over a parent that changes a capture screen.
  const diffs = { [`${parent}..${child}`]: 'tools/e2e/pr-gate.test.mjs\0', 'master..HEAD': 'app/recording.tsx\0tools/e2e/pr-gate.test.mjs\0' };
  const git = (_command, args) => {
    if (args[0] === 'cat-file') return { status: known.has(args[2].replace('^{commit}', '')) ? 0 : 1, stdout: '' };
    if (args[0] === 'rev-parse') return { status: 0, stdout: 'checkout tree\n' };
    if (args[0] === 'merge-base') return { status: 0, stdout: `${args[1] === 'origin/master' ? 'master' : args[1]}\n` };
    return { status: 0, stdout: diffs[`${args[4]}..${args[5]}`] ?? '' };
  };
  const env = { VERIFY_LOCAL_SHA: child, VERIFY_LOCAL_MERGE_BASE: parent, VERIFY_LOCAL_TREE: 'verified tree' };
  const range = probeRange('/main-checkout', env, git);
  assert.deepEqual(range, { since: parent, rev: child });
  const files = changedFiles('/main-checkout', git, range.since, range.rev).files;
  assert.deepEqual(files, ['tools/e2e/pr-gate.test.mjs']);
  assert.equal(decideParcours(files, { model: false }).launch, false, 'no browser journey: the probe needs no browser');
  // Before: HEAD of the main checkout against origin/master, which includes the parent's screen.
  const before = changedFiles('/main-checkout', git, 'origin/master', 'HEAD').files;
  assert.equal(decideParcours(before, { model: false }).launch, true);
  // Without both commits (by hand, a test's scratch repository): HEAD against diffBase(), as before.
  assert.deepEqual(probeRange('/scratch', { ...env, VERIFY_LOCAL_SHA: 'd'.repeat(40) }, git), { since: 'origin/master', rev: 'HEAD' });
  assert.deepEqual(probeRange('/scratch', {}, git), { since: 'origin/master', rev: 'HEAD' });
});
