/**
 * PR-gate launcher for Dreamer/Lucid/Meditation web journeys.
 * A diff with no web app zone exits 0 without a browser, unless it updates the
 * installed packages (every journey runs) or an OpenAI key lets the decision
 * model judge an unzoned Dreamer app diff.
 * A native-only diff does too: this gate has no emulator. When a zone is touched, a missing
 * pinned Node, e2e install, or Chromium exits 1. verify:pr probes the same
 * condition first and records the check unavailable, so the proof is
 * incomplete instead of passed. On a published master the diff is empty, so a
 * release run launches nothing either.
 */
import { Buffer } from 'node:buffer';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { availableParallelism, cpus } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DECISION_PRODUCTS, decisionEnabled, isDreamerAppPath, isNativeJourney, isSmokeStackPath, isUnzonedJourney, journeysOfChange, updatedProducts, zonesForFiles } from './zones.mjs';
import { dreamerCampaignContexts } from './campaign-contexts.mjs';
import { SDK_PINS } from './qualification.mjs';
import { REUSE_ENV } from './journey-passes.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const PINNED_NODE = 'v' + readFileSync(new URL('../../.nvmrc', import.meta.url), 'utf8').trim();

/** The web product whose campaign holds a changed journey file, if any. A release-only file (UNZONED) has none. */
export function changedJourneyProduct(file) {
  if (!file.startsWith('tools/e2e/tests/') || !file.endsWith('.web.e2e.ts') || isNativeJourney(file) || isUnzonedJourney(file)) return null;
  const name = file.slice('tools/e2e/tests/'.length);
  if (name.includes('/')) return null;
  if (name.startsWith('dreamer')) return 'dreamer';
  if (/^lucid\.([a-z0-9]+\.)?web\.e2e\.ts$/.test(name)) return 'lucid';
  if (name === 'meditation.web.e2e.ts') return 'meditation';
  return null;
}

/**
 * `model`: whether the decision model judges the parcours the zones leave out
 * (an OpenAI key is set). It then sees every Dreamer app diff, named
 * zone or not, for Dreamer and Lucid, which run on the same app code.
 */
export function decideParcours(files, { model = decisionEnabled(process.env) } = {}) {
  const zones = zonesForFiles(files).filter(zone => zone.platform === 'web');
  // A changed journey runs even when no source zone matched: the decision
  // filter keeps it too, so a fixed or retagged journey is proved in the PR.
  // A shared step stands for the journeys that import it.
  const journeyProducts = files.flatMap(journeysOfChange).map(changedJourneyProduct).filter(Boolean);
  const modelProducts = model && files.some(isDreamerAppPath) ? DECISION_PRODUCTS : [];
  // A package update names no zone and can break any screen: every journey runs.
  const packageProducts = updatedProducts(files);
  if (zones.length === 0 && journeyProducts.length === 0 && modelProducts.length === 0 && packageProducts.length === 0) {
    if (files.some(isNativeJourney) && !files.some(isDreamerAppPath)) {
      return {
        launch: false,
        reason: 'PARCOURS SAUTE: seuls des parcours natifs ont change. La porte PR n\'a pas d\'emulateur ni de simulateur, donc ces parcours ne partent pas.',
      };
    }
    return {
      launch: false,
      reason: 'PARCOURS SAUTE: aucune zone declaree ni parcours web modifie dans le diff. Une PR documentation, ou un fichier applicatif sans zone quand OPENAI_API_KEY est absente, ne lance pas de navigateur.',
    };
  }
  return { launch: true, products: [...new Set([...packageProducts, ...zones.map(zone => zone.product), ...journeyProducts, ...modelProducts])] };
}

export function decideSmoke(files) {
  // The parcours selection leaves smoke-tagged tests to this gate, so a changed
  // Dreamer journey also starts it: its smoke tests then run here. So does a
  // change to the stack every journey runs on (dependencies, build config, runner).
  if (!files.some(isDreamerAppPath) && !files.some(isSmokeStackPath) && !files.some(file => changedJourneyProduct(file) === 'dreamer')) {
    return {
      launch: false,
      reason: 'FUMEE SAUTEE: aucun chemin Dreamer (app, components, services, context, hooks, lib, constants), ni dependance, config de build ou runner e2e, ni parcours Dreamer modifie. Une PR documentation, Lucid seule ou Meditation seule ne lance pas cette fumee.',
    };
  }
  return { launch: true, products: ['dreamer'] };
}

function decide(mode, files, options) {
  return mode === 'smoke' ? decideSmoke(files) : decideParcours(files, options);
}

/**
 * The base the diff is taken from: in verify:pr's isolated copy, the merge
 * base the engine scoped the run with (VERIFY_LOCAL_MERGE_BASE, which a
 * `verify:pr --base` run of a stacked PR sets to its parent's), so the
 * journeys picked match the engine's fingerprint. It counts only where HEAD
 * has the verified tree (VERIFY_LOCAL_TREE): elsewhere (by hand, a test's
 * scratch repository, the probe in the main checkout) origin/master, as before.
 */
export function diffBase(root, env = process.env, git = spawnSync) {
  const base = env.VERIFY_LOCAL_MERGE_BASE;
  if (!base || !/^[0-9a-f]{40,64}$/.test(base) || !env.VERIFY_LOCAL_TREE) return 'origin/master';
  const tree = git('git', ['rev-parse', 'HEAD^{tree}'], { cwd: root, encoding: 'utf8' });
  return tree.status === 0 && tree.stdout.trim() === env.VERIFY_LOCAL_TREE ? base : 'origin/master';
}

/**
 * The range a readiness probe judges. verify:pr runs it in the main checkout,
 * whose HEAD need not be the verified commit, and hands it that commit
 * (VERIFY_LOCAL_SHA) and its merge base (VERIFY_LOCAL_MERGE_BASE, a stacked
 * parent's with `verify:pr --base`): the probe then judges the check's own
 * range. Both must be commits of this repository (a test's scratch repository
 * has neither); otherwise HEAD against diffBase(), as before.
 */
export function probeRange(root, env = process.env, git = spawnSync) {
  const commit = (rev) => /^[0-9a-f]{40,64}$/.test(rev ?? '')
    && git('git', ['cat-file', '-e', `${rev}^{commit}`], { cwd: root, encoding: 'utf8' }).status === 0;
  if (commit(env.VERIFY_LOCAL_SHA) && commit(env.VERIFY_LOCAL_MERGE_BASE)) return { since: env.VERIFY_LOCAL_MERGE_BASE, rev: env.VERIFY_LOCAL_SHA };
  return { since: diffBase(root, env, git), rev: 'HEAD' };
}

export function changedFiles(root, git = spawnSync, since = diffBase(root, process.env, git), rev = 'HEAD') {
  const base = git('git', ['merge-base', since, rev], { cwd: root, encoding: 'utf8' });
  if (base.status !== 0) {
    return { error: `merge-base ${since} introuvable. Lancer git fetch origin master avant verify:pr.` };
  }
  const diff = git('git', ['diff', '--name-only', '-z', '--no-renames', base.stdout.trim(), rev], { cwd: root, encoding: 'utf8' });
  if (diff.status !== 0) return { error: (diff.stderr || 'git diff a echoue').trim() };
  return { files: diff.stdout.split('\0').filter(Boolean) };
}

function repoRoot() {
  const result = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: here, encoding: 'utf8' });
  if (result.status !== 0) throw new Error('Pas un depot git.');
  return result.stdout.trim();
}

function loadBrowserRuntime(root) {
  const tools = join(root, 'tools/e2e');
  const read = path => JSON.parse(readFileSync(path, 'utf8'));
  const require = createRequire(join(tools, 'package.json'));
  const engineRequire = createRequire(require.resolve('@e2e-dev/web'));
  const core = engineRequire.resolve('playwright-core/package.json');
  return {
    e2eVersion: read(join(tools, 'node_modules/e2e/package.json')).version,
    webVersion: read(join(tools, 'node_modules/@e2e-dev/web/package.json')).version,
    coreVersion: read(core).version,
    matcherVersion: read(require.resolve('playwright/package.json')).version,
    expectedBrowserVersion: read(join(dirname(core), 'browsers.json')).browsers
      .find(browser => browser.name === 'chromium-headless-shell')?.browserVersion,
    chromium: engineRequire('playwright-core').chromium,
  };
}

// Playwright's public executablePath names full Chrome, even when its default
// headless launch uses the independently installed headless shell. Probe the
// actual launch and version, so --only-shell stays supported without accepting
// another browser or weakening a missing-runner failure.
export async function probeWebBrowser(root, load = loadBrowserRuntime) {
  let browser;
  let result = { ok: false, code: 'BROWSER_UNAVAILABLE' };
  try {
    const runtime = load(root);
    if (runtime.e2eVersion !== SDK_PINS.e2e || runtime.webVersion !== SDK_PINS['@e2e-dev/web']
      || !runtime.coreVersion || runtime.coreVersion !== runtime.matcherVersion) {
      return { ok: false, code: 'ENGINE_VERSION' };
    }
    if (!runtime.expectedBrowserVersion) return { ok: false, code: 'BROWSER_VERSION' };
    browser = await runtime.chromium.launch({ headless: true, timeout: 10_000 });
    const version = browser.version();
    result = version === runtime.expectedBrowserVersion
      ? { ok: true, version, webVersion: runtime.webVersion, playwrightVersion: runtime.coreVersion }
      : { ok: false, code: 'BROWSER_VERSION' };
  } catch {
    // Do not emit a browser's environment or diagnostic payload in a readiness probe.
  } finally {
    if (browser) {
      try { await browser.close(); }
      catch { result = { ok: false, code: 'BROWSER_CLEANUP' }; }
    }
  }
  return result;
}

export function runnerReady(root) {
  if (process.version !== PINNED_NODE) {
    return { ok: false, reason: `PARCOURS NON JOUE: Node ${PINNED_NODE} est requis (mise exec), celui-ci est ${process.version}.` };
  }
  const cli = join(root, 'tools/e2e/node_modules/e2e/package.json');
  if (!existsSync(cli)) {
    return { ok: false, reason: 'PARCOURS NON JOUE: tools/e2e/node_modules est absent. npm run test:testerarmy:setup && npm run test:testerarmy:browsers.' };
  }
  try {
    const probe = spawnSync(process.execPath, ['--input-type=module', '-e',
      `import { probeWebBrowser } from ${JSON.stringify(import.meta.url)};
       const result = await probeWebBrowser(process.argv[1]);
       console.log(JSON.stringify(result)); process.exitCode = result.ok ? 0 : 1;`, root],
    { encoding: 'utf8', timeout: 15_000, maxBuffer: 64 * 1024 });
    if (probe.status !== 0 || JSON.parse(probe.stdout).ok !== true) {
      return { ok: false, reason: 'PARCOURS NON JOUE: le Chromium headless du moteur epingle ne demarre pas ou sa version differe. npm run test:testerarmy:browsers.' };
    }
  } catch {
    return { ok: false, reason: 'PARCOURS NON JOUE: le moteur web n\'est pas installe. npm run test:testerarmy:setup && npm run test:testerarmy:browsers.' };
  }
  return { ok: true };
}

/** The gate's runs in flight, so a signal reaches them and what they said is not lost. */
const inFlight = new Set();
let signalled = null;
function relaySignals() {
  for (const [signal, status] of [['SIGINT', 130], ['SIGTERM', 143]]) {
    process.once(signal, () => {
      signalled = status;
      // run.mjs relays it to its engine and closes its evidence; the gate waits for that.
      for (const run of inFlight) { try { run.child.kill(signal); } catch { /* already gone */ } }
      if (inFlight.size === 0) process.exit(status);
    });
  }
  // Whatever ends the gate, the output held for a run still in flight is printed.
  process.once('exit', () => { for (const run of inFlight) run.flush('interrompu'); });
}

/**
 * One run of tools/e2e/run.mjs. Its output is held until it ends and printed in
 * one block under its name, so runs that overlap stay readable.
 */
function launch(root, product, extra, environment) {
  return new Promise(resolve => {
    const sheets = product === 'dreamer' ? `, feuilles ${environment.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED === 'true' ? 'actives' : 'inactives'}` : '';
    const said = [];
    const started = Date.now();
    let child;
    const run = {
      flush(state) {
        if (!inFlight.delete(run)) return false;
        process.stdout.write(`--- ${product} ${environment.E2E_WEB_LOCALE}${sheets}: ${state} en ${Math.round((Date.now() - started) / 1000)} s, ${environment.E2E_WORKERS} workers\n${Buffer.concat(said).toString('utf8')}`);
        return true;
      },
    };
    inFlight.add(run);
    const finish = status => {
      if (!run.flush(status === 0 ? 'ok' : `echec (${status})`)) return;
      resolve(status);
      if (signalled !== null && inFlight.size === 0) process.exit(signalled);
    };
    try {
      child = run.child = spawn(process.execPath, ['tools/e2e/run.mjs', product, 'web', 'run', ...extra], {
        cwd: root, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...environment },
      });
    } catch (error) {
      said.push(Buffer.from(`${error.message}\n`));
      finish(1);
      return;
    }
    child.stdout.on('data', chunk => said.push(chunk));
    child.stderr.on('data', chunk => said.push(chunk));
    child.once('error', error => { said.push(Buffer.from(`${error.message}\n`)); finish(1); });
    child.once('close', (code, signal) => finish(code ?? (signal ? 1 : 0)));
  });
}

/**
 * A systemic break (Metro or app crash) fails every journey at its assertion
 * timeout; each gate run stops after this many failures and skips the rest.
 */
export const GATE_MAX_FAILURES = '3';

/**
 * The cores nothing is using right now, from two readings of the CPU counters.
 * The load average would not do: it still counts the checks verify:pr ran just
 * before the gate.
 */
export async function idleCores(sampleMs = 1000, read = cpus, wait = ms => new Promise(resolve => setTimeout(resolve, ms))) {
  const snapshot = () => read().map(cpu => ({ idle: cpu.times.idle, total: Object.values(cpu.times).reduce((sum, time) => sum + time, 0) }));
  const before = snapshot();
  await wait(sampleMs);
  return snapshot().reduce((free, cpu, index) => {
    const total = cpu.total - (before[index]?.total ?? cpu.total);
    return free + (total > 0 ? (cpu.idle - before[index].idle) / total : 0);
  }, 0);
}

/**
 * How many web workers the gate may run at once, over all its runs: one per
 * idle core, at most twelve and at most the cores less two, so that a journey
 * is not starved of CPU and does not miss the app's own timed sequences.
 * Measured on the 18-core Mac mini: sixteen workers were no faster than twelve.
 * Whatever the load, never fewer than half the cores (at most eight), nor than
 * four from four cores up. That floor wins over the idle cores: with two workers a
 * 4-core machine stays 43 % idle, because a journey often waits for the screen
 * (the same 36 journeys, none failing: 456 s with one worker, 249 s with two,
 * 187 s with three, 160 s with four). E2E_WORKERS, when the caller sets it, is
 * the budget; with one worker the runs follow one another.
 */
export function gateBudget(idle, cores = availableParallelism(), env = process.env) {
  if (env.E2E_WORKERS !== undefined) {
    if (!/^[1-9]\d?$/.test(env.E2E_WORKERS)) throw new Error('E2E_WORKERS takes 1-99 web workers.');
    return Number(env.E2E_WORKERS);
  }
  const floor = cores < 4 ? 1 : Math.min(8, Math.max(4, Math.floor(cores / 2)));
  return Math.max(floor, Math.min(12, cores - 2, Math.round(idle)));
}

/**
 * The gate's runs in two lanes that share the budget, each run on its own
 * Metro and port. The first run, the English Dreamer pass that holds most
 * journeys, has a lane and three quarters of the workers to itself. The other
 * runs (French, German, sheets off, Lucid, Meditation) follow one another in
 * the second lane on the last quarter: together they play about a quarter of
 * the journeys. A single run takes the whole budget.
 * @template T
 * @param {readonly T[]} runs
 * @returns {{ run: T, workers: number }[][]}
 */
export function gateLanes(runs, budget) {
  // One run, or one worker: a single lane, nothing overlaps.
  if (runs.length <= 1 || budget < 2) return runs.length ? [runs.map(run => ({ run, workers: Math.max(1, budget) }))] : [];
  const side = Math.max(1, Math.round(budget / 4));
  return [[{ run: runs[0], workers: Math.max(1, budget - side) }], runs.slice(1).map(run => ({ run, workers: side }))];
}

export function gateContexts(mode, product) {
  const contexts = mode === 'parcours' && product === 'dreamer' ? dreamerCampaignContexts
    : [{ locale: product === 'lucid' ? 'fr-FR' : 'en-US', featureSheets: false, args: [] }];
  return contexts.map(({ locale, featureSheets, args }) => ({
    args,
    environment: { E2E_PERSONAS: '0', E2E_BUGBASH: '0', E2E_WEB_LOCALE: locale,
      EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED: String(featureSheets),
      // A file's journeys side by side; the parcours also leave out what already passed on the same inputs.
      E2E_FULLY_PARALLEL: '1', ...(mode === 'parcours' ? { [REUSE_ENV]: '1' } : {}) },
  }));
}

/**
 * Every run goes to its end, whatever the others give: a red journey in one
 * language no longer hides the next ones, so one gate run names every red
 * journey, and the passes beside it are kept (journey-passes.mjs). The status
 * is the first failed run's, in the order the runs are listed.
 */
export async function runGate(mode, root, files, ready, options = {}, execute = launch) {
  const decision = decide(mode, files, options);
  if (!decision.launch) {
    console.log(decision.reason);
    return 0;
  }
  // A stale admission must neither start a browser in the light slot nor
  // turn a required journey into a pass. Readiness itself starts Chromium.
  if (options.noBrowser) {
    console.error('Selection modifiee apres admission. Relancer la verification avec le verrou navigateur.');
    return 1;
  }
  ready ??= runnerReady(root);
  if (!ready.ok) {
    console.error(ready.reason);
    return 1;
  }
  const shared = [...(mode === 'smoke'
    ? ['--tag', 'smoke', '--exclude-tag', 'bugbash']
    : ['--changed-since', options.since ?? diffBase(root), '--exclude-tag', 'smoke', '--exclude-tag', 'bugbash', '--pass-with-no-tests']),
  '--max-failures', GATE_MAX_FAILURES];
  // The source filter remains active in each context. A French-only parcours
  // must execute in French, not count as covered by an English skipped result.
  const runs = decision.products.flatMap(product => gateContexts(mode, product).map(context => ({ product, context })));
  const idle = options.budget === undefined ? await idleCores() : null;
  const budget = options.budget ?? gateBudget(idle);
  if (idle !== null) console.log(`${runs.length} passage(s), ${budget} workers en tout (${idle.toFixed(1)} coeurs libres sur ${availableParallelism()}).`);
  const cancelled = options.cancelled ?? (() => signalled !== null);
  const statuses = new Map();
  const lanes = gateLanes(runs, budget);
  await Promise.all(lanes.map(async lane => {
    for (const { run, workers } of lane) {
      // Stopped (SIGINT, SIGTERM): the runs in flight end, no queued one starts.
      if (cancelled()) { statuses.set(run, 130); continue; }
      // A run that cannot start is a red run; the others still go to their end.
      try {
        statuses.set(run, await execute(root, run.product, [...shared, ...run.context.args], {
          ...run.context.environment, E2E_WORKERS: String(workers), VERIFY_LOCAL_PR_LANES: String(lanes.length),
        }));
      } catch (error) {
        console.error(error.message);
        statuses.set(run, 1);
      }
    }
  }));
  return runs.map(run => statuses.get(run)).find(status => status !== 0) ?? 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const mode = process.argv[2];
  if (!['parcours', 'smoke', 'probe', 'lane'].includes(mode)) {
    console.error('Usage: pr-gate.mjs parcours|smoke|{probe|lane} parcours|smoke');
    process.exitCode = 2;
  } else {
    const which = mode === 'probe' || mode === 'lane' ? process.argv[3] : mode;
    if (which !== 'parcours' && which !== 'smoke') {
      console.error('Usage: pr-gate.mjs {probe|lane} parcours|smoke');
      process.exitCode = 2;
    } else {
      const root = repoRoot();
      // A probe judges the verified range; a gate run, the checkout it runs in.
      const { since, rev } = mode === 'probe' ? probeRange(root) : { since: diffBase(root), rev: 'HEAD' };
      const diff = changedFiles(root, spawnSync, since, rev);
      if (diff.error) {
        console.error(diff.error);
        process.exitCode = 1;
      } else if (mode === 'lane') {
        console.log(decide(which, diff.files).launch ? 'browser' : 'quick');
      } else if (mode === 'probe') {
        const decision = decide(which, diff.files);
        if (!decision.launch) process.exitCode = 0;
        else {
          const ready = runnerReady(root);
          if (!ready.ok) {
            console.error(ready.reason);
            process.exitCode = 1;
          }
        }
      } else {
        relaySignals();
        try {
          process.exitCode = await runGate(which, root, diff.files, undefined,
            { since, noBrowser: process.env.VERIFY_LOCAL_PR_GATE === 'quick' });
        }
        catch (error) { console.error(error.message); process.exitCode = 2; }
      }
    }
  }
}
