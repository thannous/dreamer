/**
 * Journeys the PR gate already passed on the same inputs, kept so that a rerun
 * plays only what changed. verify:pr reuses a whole check whose inputs passed;
 * this is the same rule one level down, for the parcours check alone: after a
 * red journey is fixed in its own file, the journeys that passed beside it are
 * not replayed.
 *
 * A pass counts only for the inputs it ran on:
 *   - the tree of the merge base used by this PR gate;
 *   - every tracked file of the commit except documents, the local development
 *     backend (what the gate's fingerprint leaves out too) and the other
 *     journey files, which no journey imports (journey-passes.test.mjs);
 *   - the journey's own file;
 *   - the product, the browser language and the feature-sheet switch.
 * An edit to the app, to a fixture, to the runner, to a package or to this
 * file changes the first digest, so every journey runs again. Only verify:pr's
 * isolated copy of the commit has inputs to name (VERIFY_LOCAL_KIND is pr and
 * VERIFY_LOCAL_TREE its tree): a run by hand in a checkout, with its ignored local files, or a copy
 * with an uncommitted or untracked file, reuses nothing and records nothing.
 *
 * The store is in the clone's git directory, beside the proofs. A pass it holds
 * was a real run of the pinned runner on that commit that the qualification
 * accepted (verifyReport, or verifiedPasses for the green journeys of a red
 * run). verify:release never reads or writes it: only a verify:pr run
 * (VERIFY_LOCAL_KIND) has inputs to name, as a release reuses no check.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The gate sets it for its parcours runs; run.mjs fixes the cut-off the filter reads. */
export const REUSE_ENV = 'E2E_JOURNEY_REUSE';
export const REUSE_BEFORE_ENV = 'E2E_JOURNEY_REUSE_BEFORE';
export const REUSED = 'déjà réussi sur les mêmes entrées';
const VERSION = 2;
const OBJECT_ID = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const JOURNEYS = 'tools/e2e/tests/';
/** A pass older than this is forgotten: the store stays small and a stale machine state ages out. */
export const PASS_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

const sha256 = text => createHash('sha256').update(text).digest('hex');

/** A journey file: its own digest, not part of the common one. */
export function isJourneyFile(file) {
  return file.startsWith(JOURNEYS) && file.endsWith('.e2e.ts');
}

/** What no journey reads: the gate's fingerprint (E2E_GATE_READS) leaves the same paths out. */
export function isOutsideJourneyInputs(file) {
  return /\.mdx?$/i.test(file) || ['doc_web_interne/', 'marketing/', 'specs/', 'tools/dev-local/'].some(root => file.startsWith(root));
}

/**
 * The inputs of the checkout's journeys, or null when they cannot be named by
 * the commit alone (outside verify:pr's copy, or with a modified, staged or
 * untracked file).
 * @returns {{ common: string, journeys: Map<string, string>, baseTree: string } | null}
 */
export function journeyInputs(root, env = process.env, git = spawnSync) {
  const baseTree = env.VERIFY_LOCAL_BASE_TREE;
  if (typeof baseTree !== 'string' || !OBJECT_ID.test(baseTree)) return null;
  const run = args => git('git', args, { cwd: root, encoding: 'utf8' });
  const head = run(['rev-parse', 'HEAD^{tree}']);
  if (env.VERIFY_LOCAL_KIND !== 'pr' || head.status !== 0 || !env.VERIFY_LOCAL_TREE || head.stdout.trim() !== env.VERIFY_LOCAL_TREE) return null;
  const status = run(['status', '--porcelain', '-z', '--untracked-files=all']);
  if (status.status !== 0 || status.stdout !== '') return null;
  return committedInputs(root, git, 'HEAD', baseTree);
}

function committedInputs(root, git, revision, baseTree) {
  const tree = git('git', ['ls-tree', '-r', '-z', `${revision}^{commit}`], {
    cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024,
  });
  if (tree.status !== 0) return null;
  const journeys = new Map();
  const common = createHash('sha256').update(`base ${baseTree}\0`);
  for (const entry of tree.stdout.split('\0')) {
    if (!entry) continue;
    const tab = entry.indexOf('\t');
    const [mode, , object] = entry.slice(0, tab).split(' ');
    const file = entry.slice(tab + 1);
    if (isOutsideJourneyInputs(file)) continue;
    if (isJourneyFile(file)) journeys.set(file, object);
    else common.update(`${mode} ${object} ${file}\0`);
  }
  return { common: common.digest('hex'), journeys, baseTree };
}

/**
 * The name of a pass: one journey, in one context, on its inputs.
 * @param {{ common: string, journeys: Map<string, string> }} inputs
 * @param {{ product: string, locale: string, featureSheets: boolean }} context
 * @param {string} file repository-relative path of the journey file
 * @param {string} testId the runner's stable id (`<file>::<titles>`)
 */
export function passName(inputs, context, file, testId) {
  const own = inputs.journeys.get(file);
  if (!own) return null;
  return sha256(JSON.stringify([VERSION, inputs.common, own, context.product, context.locale, Boolean(context.featureSheets), testId]));
}

/**
 * The context a web run's journeys belong to, as run.mjs records it in its evidence.
 * @param {Record<string, string | undefined>} env
 */
export function journeyContext(env) {
  const product = env.E2E_PRODUCT ?? 'dreamer';
  return {
    product, locale: env.E2E_WEB_LOCALE ?? (product === 'lucid' ? 'fr-FR' : 'en-US'),
    featureSheets: env.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED === 'true',
  };
}

export function passStore(commonDir) {
  return join(commonDir, 'verify-cache', 'e2e-journey-passes');
}

/** The pass recorded under `name` before the cut-off `before` (ms) and no older than the limit then, or null. */
export function readPass(store, name, before) {
  try {
    const pass = JSON.parse(readFileSync(join(store, `${name}.json`), 'utf8'));
    const at = Date.parse(pass.recordedAt);
    // Its age is counted at the cut-off, not at the reading: the collection and the run agree.
    if (pass.version !== VERSION || pass.name !== name || !Number.isFinite(at) || !(at < before) || before - at > PASS_MAX_AGE_MS) return null;
    return pass;
  } catch { return null; }
}

/**
 * Records journeys a run proved, each under its name. `passes` come from the
 * qualification alone: the rows verifyReport returned for a run that passed, or
 * verifiedPasses (qualification.mjs) for the passed journeys of a red run. A
 * run whose report the qualification refused records nothing.
 * @param {{ testId: string }[]} passes the runner's ids, `tests/<file>::<titles>`
 * @returns {number} how many were recorded
 */
export function recordPasses(store, { inputs, context, passes, revision, run, now = Date.now() }) {
  if (!inputs || !Array.isArray(passes) || typeof revision !== 'string' || !OBJECT_ID.test(revision) ||
      typeof run !== 'string' || !run.trim()) return 0;
  let recorded = 0;
  for (const { testId } of passes) {
    const name = passName(inputs, context, `tools/e2e/${String(testId).split('::')[0]}`, testId);
    if (!name) continue;
    if (recorded === 0) mkdirSync(store, { recursive: true });
    const file = join(store, `${name}.json`);
    writeFileSync(`${file}.${process.pid}`, JSON.stringify({
      version: VERSION, name, testId, ...context, baseTree: inputs.baseTree, revision, run, recordedAt: new Date(now).toISOString(),
    }));
    renameSync(`${file}.${process.pid}`, file);
    recorded += 1;
  }
  if (recorded) prunePasses(store, now);
  return recorded;
}

function prunePasses(store, now) {
  try {
    for (const name of readdirSync(store)) {
      const file = join(store, name);
      // A day past the limit: a run in progress may still be reading a pass at its cut-off.
      try { if (now - statSync(file).mtimeMs > PASS_MAX_AGE_MS + 24 * 60 * 60 * 1000) unlinkSync(file); } catch {}
    }
  } catch {}
}

/**
 * The filter's answer with the journeys already passed left out.
 * @param {{ exclude: Record<string, string>, relevance?: Record<string, number>, note?: string }} decision
 * @param {readonly { id: string, file: string }[]} tests `file` repository-relative
 * @param {(test: { id: string, file: string }) => { revision: string } | null} lookup
 */
export function withoutPassed(decision, tests, lookup) {
  const exclude = { ...decision.exclude };
  const relevance = { ...decision.relevance };
  let reused = 0;
  for (const test of tests) {
    if (exclude[test.id] !== undefined) continue;
    const pass = lookup(test);
    if (!pass) continue;
    exclude[test.id] = `${REUSED} (${String(pass.revision).slice(0, 12)})`;
    delete relevance[test.id];
    reused += 1;
  }
  if (!reused) return decision;
  return { ...decision, exclude, relevance, note: [decision.note, `${reused} parcours ${REUSED}`].filter(Boolean).join('; ') };
}

/** The lookup the filter uses: null unless the gate asked for reuse and the inputs are the commit's. */
export function passLookup(root, context, env = process.env, git = spawnSync) {
  if (env[REUSE_ENV] !== '1' || env.VERIFY_LOCAL_FORCE === '1') return null;
  const before = Number(env[REUSE_BEFORE_ENV]);
  if (!Number.isFinite(before) || before <= 0) return null;
  const inputs = journeyInputs(root, env, git);
  if (!inputs) return null;
  const common = git('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: root, encoding: 'utf8' });
  if (common.status !== 0) return null;
  const store = passStore(common.stdout.trim());
  // Verify each source commit only once per lookup. A missing commit or a
  // stale record is a cache miss, so the runner executes the test.
  const sources = new Map();
  return test => {
    const name = passName(inputs, context, test.file, test.id);
    const pass = name ? readPass(store, name, before) : null;
    if (!pass || pass.testId !== test.id || pass.baseTree !== inputs.baseTree ||
        pass.product !== context.product || pass.locale !== context.locale || pass.featureSheets !== context.featureSheets ||
        typeof pass.revision !== 'string' || !OBJECT_ID.test(pass.revision) || typeof pass.run !== 'string' || !pass.run.trim()) return null;
    if (!sources.has(pass.revision)) {
      sources.set(pass.revision, committedInputs(root, git, pass.revision, inputs.baseTree));
    }
    const source = sources.get(pass.revision);
    return source && passName(source, context, test.file, test.id) === name ? pass : null;
  };
}
