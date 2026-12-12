import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync, readdirSync, lstatSync, realpathSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, relative, sep, resolve, basename } from 'node:path';
import { PERSONA_PROVIDER } from './persona-models.mjs';
import { personaContracts, personaIdentity } from './persona-contract.mjs';
import { sameServedOrigin } from './web-ports.mjs';

// These packages determine the engine, model and device identities in a qualifying report.
const sdkPackages = ['e2e', '@e2e-dev/core', '@e2e-dev/web', '@e2e-dev/mobile', 'agent-device', 'ai', '@ai-sdk/openai', '@e2e-dev/decision'];
const manifest = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
export const SDK_PINS = Object.freeze(Object.fromEntries(sdkPackages.map(name => {
  const version = manifest.devDependencies[name];
  if (!/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version)) throw new Error(`Expected an exact SDK pin for ${name}`);
  return [name, version];
})));

export function inspectInstalledSdk(directory) {
  const pins = {};
  for (const name of sdkPackages) {
    try {
      pins[name] = JSON.parse(readFileSync(join(directory, 'node_modules', name, 'package.json'), 'utf8')).version ?? null;
    } catch {
      pins[name] = null;
    }
  }
  return { pins, matches: sdkPackages.every(name => pins[name] === SDK_PINS[name]) };
}

export const digest = bytes => createHash('sha256').update(bytes).digest('hex');
// Preserve the former UTF-8 stdout.trim() identity without buffering a whole diff.
// A hash copy marks the last content byte; later whitespace stays provisional.
export async function trackedDiffSha256(root, env = process.env) {
  const child = spawn('git', ['diff', 'HEAD'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const closed = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`git diff failed (${signal ? `signal ${signal}` : `exit ${code}`}).`));
    });
  });
  child.stderr.resume();
  child.stdout.setEncoding('utf8');
  const hashed = (async () => {
    const hash = createHash('sha256');
    let finalHash = hash.copy(), leading = true;
    for await (let chunk of child.stdout) {
      if (leading) { chunk = chunk.trimStart(); leading = chunk.length === 0; }
      const content = chunk.trimEnd();
      if (content.length) { hash.update(content); finalHash = hash.copy(); }
      hash.update(chunk.slice(content.length));
    }
    return finalHash.digest('hex');
  })();
  const [, result] = await Promise.all([closed, hashed]);
  return result;
}
export function writeOnce(file, value) {
  writeFileSync(file, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
}
export function createAttemptOutput(parent, name) {
  mkdirSync(parent, { recursive: true });
  const path = join(parent, name); mkdirSync(path); return path;
}
export function preserveStatus(primary, errors) { return primary || (errors.length ? 3 : 0); }
// Qualifying list/run children run e2e in CI mode: a test.only left from the
// --watch authoring loop fails ONLY_IN_CI (collect/select.js) instead of
// narrowing the run. Every config run.mjs loads sets workers, retries and cache,
// so no other default changes. picocolors colors any CI output; NO_COLOR keeps
// sdk.log plain. The caller's env is copied: run.mjs's worker default reads it.
export const qualifyingSdkEnvironment = env => ({ ...env, CI: '1', NO_COLOR: '1' });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const fail = code => { throw new Error(code); };
export function hashFiles(root, files) {
  return Object.fromEntries([...new Set(files)].sort().map(file => {
    const path = join(root, file);
    try {
      if (lstatSync(path).isSymbolicLink()) fail('SOURCE_SYMLINK');
      return [file, digest(readFileSync(path))];
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return [file, null];
    }
  }));
}
export function directoryFiles(root, prefix, ignored = new Set()) {
  const result = [];
  function walk(path) {
    for (const entry of readdirSync(path, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (ignored.has(entry.name)) continue;
      const full = join(path, entry.name);
      if (entry.isSymbolicLink()) fail('OUTPUT_SYMLINK');
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) result.push(relative(root, full).split(sep).join('/'));
    }
  }
  try { walk(join(root, prefix)); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  return result;
}
export function sourceSnapshot(root, product, native = false) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const revision = git('rev-parse', 'HEAD');
  // The complete Atlas has more than 1 MiB of tracked path names; retain every input.
  const paths = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).split('\0').filter(Boolean);
  // This is the output directory of scripts/build-experience.js, not an input.
  // Its bytes are retained and compared separately; sourceClean is never forged.
  const allowedOutputPrefixes = product === 'site' ? ['docs-src/static/js/experience/'] : [];
  const outputs = paths.filter(file => allowedOutputPrefixes.some(prefix => file.startsWith(prefix)));
  const excludeNative = ['tools/e2e/', 'e2e/', 'doc_web_interne/', 'docs/', 'docs-src/', '.circleci/', '.github/'];
  const inputs = paths.filter(file => !outputs.includes(file)
    && (!native || (!excludeNative.some(prefix => file.startsWith(prefix)) && file !== 'AGENTS.md')));
  return {
    revision, workingTree: git('status', '--porcelain'),
    files: hashFiles(root, inputs), outputs: hashFiles(root, outputs), allowedOutputPrefixes,
    ...(product === 'site' ? { servedOutputs: hashFiles(root, directoryFiles(root, 'docs')) } : {}),
  };
}
export function compareSnapshots(start, end) {
  const sourceStable = start.revision === end.revision && same(start.files, end.files);
  const outputsStable = same(start.outputs, end.outputs) && same(start.servedOutputs, end.servedOutputs);
  return { sourceStable, outputsStable, startRevision: start.revision, endRevision: end.revision,
    sourceClean: !start.workingTree && !end.workingTree, allowedOutputPrefixes: start.allowedOutputPrefixes ?? [] };
}
function artifactBytes(output, artifact) {
  if (typeof artifact.path !== 'string' || artifact.path.startsWith('/') || artifact.path.split(/[\\/]/).includes('..')
    || !/^[a-f0-9]{64}$/.test(artifact.sha256 ?? '') || !Number.isSafeInteger(artifact.size) || artifact.size <= 0)
    fail('ARTIFACT_IDENTITY');
  const base = realpathSync(join(output, 'results'));
  const file = resolve(base, artifact.path);
  const actual = realpathSync(file);
  if (!actual.startsWith(base + sep) || lstatSync(file).isSymbolicLink()) fail('ARTIFACT_PATH');
  const bytes = readFileSync(actual);
  if (bytes.length !== artifact.size || digest(bytes) !== artifact.sha256) fail('ARTIFACT_BYTES');
  return { kind: artifact.kind, path: artifact.path, size: bytes.length, sha256: artifact.sha256 };
}
// Since e2e 0.20 a trace is the test's page, results/<file-title-slug>-<result id head>/trace.md,
// not an attempt artifact. The slug is for reading; the id's 16 hex characters name the result.
function traceDirectory(base, id) {
  if (typeof id !== 'string' || !/^[a-f0-9]{16}/.test(id)) return null;
  const owners = readdirSync(base, { withFileTypes: true }).filter(entry => entry.isDirectory() && entry.name.endsWith(`-${id.slice(0, 16)}`));
  return owners.length === 1 ? owners[0].name : null;
}
function tracePage(output, result) {
  const base = realpathSync(join(output, 'results'));
  const owner = traceDirectory(base, result.id);
  if (!owner) fail('MEDIA_TRACE_MISSING');
  const path = `${owner}/trace.md`, file = join(base, path);
  try { if (lstatSync(file).isSymbolicLink() || !lstatSync(file).isFile()) fail('ARTIFACT_PATH'); }
  catch (error) { if (error.code === 'ENOENT') fail('MEDIA_TRACE_MISSING'); throw error; }
  const bytes = readFileSync(file);
  if (!bytes.length) fail('MEDIA_TRACE_MISSING');
  return { kind: 'trace', path, size: bytes.length, sha256: digest(bytes) };
}
function verifyProvenance(document, options, requirePass = true) {
  const run = document?.run;
  const now = Date.now();
  // The opt-in feature campaign uses real agent calls. Ordinary regressions
  // retain their zero-model-call contract on every platform.
  const personas = options.personaModel !== undefined;
  const usage = run?.usage;
  // A setup failure can precede the first model goal. Its completed SDK cleanup
  // is still provable, while the application verdict continues to require calls.
  const failedBeforeModel = !requirePass && run?.status === 'failed'
    && Number.isSafeInteger(run.exitCode) && run.exitCode > 0
    && usage?.modelTokens === 0 && usage?.maxModelCallsInStep === 0;
  const validUsage = personas
    ? ['web', 'ios', 'android'].includes(options.platform) && !!personaIdentity(options.target, options.platform)
      && typeof options.personaModel === 'string' && !!options.personaModel.trim()
      && (failedBeforeModel || (Number.isSafeInteger(usage?.modelTokens) && usage.modelTokens > 0
        && Number.isSafeInteger(usage?.maxModelCallsInStep) && usage.maxModelCallsInStep >= 1 && usage.maxModelCallsInStep <= 12))
      && Number.isSafeInteger(usage?.maxActionStepsInStep) && usage.maxActionStepsInStep >= 0 && usage.maxActionStepsInStep <= 16
    : usage?.modelTokens === 0 && usage?.maxModelCallsInStep === 0;
  if (document?.schemaVersion !== 'report-1' || !run || typeof run.id !== 'string' || !run.id || run.runner?.version !== SDK_PINS.e2e
    || run.vcs?.commit !== options.revision || (requirePass && (run.exitCode !== 0 || run.status !== 'passed'))
    || run.environment?.runtime !== (options.runtime ?? `node ${process.version}`)
    || !Array.isArray(run.errors) || run.errors.length || !Array.isArray(run.results)
    || !Array.isArray(run.targets) || run.targets.length !== 1
    || run.targets[0].id !== options.target || run.targets[0].platform !== options.platform
    || run.targets[0].engine?.name !== (options.platform === 'web' ? 'web' : 'mobile')
    || (options.platform === 'web' && !sameServedOrigin(options.origin, run.targets[0].baseOrigin))
    || run.targets[0].engine?.version !== SDK_PINS[options.platform === 'web' ? '@e2e-dev/web' : '@e2e-dev/mobile']
    || typeof run.startedAt !== 'string' || typeof run.finishedAt !== 'string'
    || !Number.isFinite(Date.parse(run.startedAt)) || !Number.isFinite(Date.parse(run.finishedAt)) || Date.parse(run.startedAt) < options.startedAt
    || Date.parse(run.startedAt) > now || Date.parse(run.finishedAt) < Date.parse(run.startedAt)
    || Date.parse(run.finishedAt) > now || !validUsage)
    fail('REPORT_PROVENANCE');
  return run;
}
export function verifyNativeCleanup(document, options) {
  const run = verifyProvenance(document, options, false);
  const executed = run.results.filter(result => result.selected && result.attempts?.length);
  if (!executed.length || run.results.some(result => result.selected && result.status !== 'skipped' && !result.attempts?.length)
    || executed.some(result => !Array.isArray(result.attempts) || result.attempts.length !== 1
      || result.attempts[0].cleanup !== 'complete' || !Array.isArray(result.attempts[0].secondaryErrors) || result.attempts[0].secondaryErrors.length)) fail('NATIVE_CLEANUP_UNPROVEN');
  return true;
}
const defined = entries => Object.fromEntries(entries.filter(([, value]) => value !== undefined));
// What the run's test filters judged and left out. A filter that failed or timed out
// (`outcome`) left nothing out, so every candidate ran.
function filterDecisions(run) {
  const changes = run.changes;
  return {
    changes: changes ? defined([['base', changes.base], ['files', changes.files], ['skipped', changes.skipped]]) : null,
    filters: (run.filters ?? []).map(({ name, candidates, excluded, note, outcome }) =>
      defined([['name', name], ['candidates', candidates], ['excluded', excluded], ['note', note], ['outcome', outcome]])),
  };
}
// A web fixture prepares the browser before the first app.open(); no UI step may precede it.
const WEB_SETUP_BEFORE_OPEN = ['browser.route', 'browser.setViewport', 'browser.emulateMedia', 'browser.addInitScript'];
// One result's identity in its run, then what makes a selected, executed result a journey proof:
// verifyReport asks both of every result, verifiedPasses of the passed ones of a red run.
function verifyResultIdentity(result, options) {
  if (typeof result.testId !== 'string' || !result.testId || result.targetId !== options.target
    || result.platform !== options.platform || !Number.isSafeInteger(result.repeat) || result.repeat < 0
    || typeof result.selected !== 'boolean' || !Array.isArray(result.attempts)
    || typeof result.agent !== 'string' || (options.personaModel !== undefined
      ? result.file !== `tests/${personaIdentity(options.target, options.platform)}-personas.${options.platform === 'web' ? 'web' : 'mobile'}.e2e.ts` || !personaContracts[personaIdentity(options.target, options.platform)]?.agents.includes(result.agent)
        || !result.tags?.includes(`persona-${result.agent}`)
      : result.agent !== (options.agent ?? 'default'))) fail('RESULT_IDENTITY');
}
function verifyJourneyProof(result, options, artifacts) {
  // e2e 0.23 test.fail turns an expected failure into `passed`; it never counts as a journey proof.
  if (result.expectedFailure !== undefined || result.attempts.some(attempt => attempt?.expectedFailure !== undefined)) fail('EXPECTED_FAILURE_NOT_PROOF');
  if (result.status !== 'passed' || result.attempts.length !== 1) fail('RESULT_FAILED');
  const attempt = result.attempts[0];
  if (attempt.status !== 'passed' || attempt.index !== 0 || attempt.cleanup !== 'complete'
    || !Array.isArray(attempt.secondaryErrors) || attempt.secondaryErrors.length
    || !Array.isArray(attempt.steps)
    || (options.platform !== 'web' ? attempt.steps[0]?.api !== 'app.open'
      : !attempt.steps.some(step => step.api === 'app.open') || attempt.steps.slice(0, attempt.steps.findIndex(step => step.api === 'app.open')).some(step => !WEB_SETUP_BEFORE_OPEN.includes(step.api)))
    || attempt.steps.some(step => step.status !== 'passed')
    || !Array.isArray(attempt.artifacts)) fail('LIFECYCLE_INCOMPLETE');
  if (options.personaModel !== undefined) {
    const goals = attempt.steps.filter(step => step.api === 'agent.act');
    if (!goals.length || goals.some(step => step.model?.provider !== PERSONA_PROVIDER || step.model?.model !== options.personaModel
      || !Number.isSafeInteger(step.model?.calls) || step.model.calls < 1 || step.model.calls > 12
      || step.cache?.mode === 'self-finalized')) fail('PERSONA_MODEL_UNPROVEN');
    const judgments = attempt.steps.filter(step => ['agent.assert', 'agent.waitFor', 'agent.extract'].includes(step.api));
    if (judgments.some(step => !options.personaJudgeModel || step.model?.provider !== PERSONA_PROVIDER || step.model?.model !== options.personaJudgeModel
      || !Number.isSafeInteger(step.model?.calls) || step.model.calls < 1)) fail('PERSONA_JUDGE_UNPROVEN');
  }
  if (options.video && !attempt.artifacts.some(a => a.kind === 'video')) fail('MEDIA_VIDEO_MISSING');
  for (const artifact of attempt.artifacts) artifacts.push(artifactBytes(options.output, artifact));
  if (options.trace) artifacts.push(tracePage(options.output, result));
}
export function verifyReport(document, options) {
  const run = verifyProvenance(document, options);
  const passed = [], skipped = [], excluded = [], artifacts = [], seen = new Set();
  if (options.collection) {
    const key = row => JSON.stringify([row.file, row.titlePath, row.target ?? row.targetId]);
    const pairs = options.collection.pairs;
    if (!Array.isArray(pairs) || !pairs.length || pairs.some(pair => typeof pair.file !== 'string' || !Array.isArray(pair.titlePath) || !pair.titlePath.length || pair.titlePath.some(title => typeof title !== 'string') || pair.target !== options.target || !['run', 'skip'].includes(pair.disposition)) || new Set(pairs.map(key)).size !== pairs.length) fail('COLLECTION_IDENTITY');
    const selected = run.results.filter(result => result.selected);
    const repeatCount = options.repeatCount ?? 1;
    if (selected.length !== pairs.length * repeatCount) fail('COLLECTION_INCOMPLETE');
    for (const pair of pairs) for (let repeat = 0; repeat < repeatCount; repeat++) {
      const matches = selected.filter(result => key(result) === key(pair) && result.repeat === repeat);
      if (matches.length !== 1 || (pair.disposition === 'skip') !== (matches[0].status === 'skipped')
        || (options.personaModel !== undefined && pair.agent !== matches[0].agent)) fail('COLLECTION_DISPOSITION');
    }
  }
  for (const result of run.results) {
    verifyResultIdentity(result, options);
    const row = { targetId: result.targetId, testId: result.testId, repeat: result.repeat, agent: result.agent };
    const key = JSON.stringify(row);
    if (seen.has(key)) fail('DUPLICATE_RESULT');
    seen.add(key);
    if (!result.selected) { excluded.push(row); continue; }
    if (result.status === 'skipped' && result.attempts.length === 0) { skipped.push(row); continue; }
    verifyJourneyProof(result, options, artifacts);
    passed.push(row);
  }
  if (!passed.length) fail('NO_PASS');
  const summary = run.summary;
  if (summary?.discovered !== run.results.length || summary.selected !== passed.length + skipped.length
    || summary.executed !== passed.length || summary.passed !== passed.length || summary.skipped !== skipped.length
    || summary.failed !== 0 || summary.interrupted !== 0 || summary.flaky !== 0) fail('SUMMARY_INCOMPLETE');
  return { schemaVersion: 1, runId: run.id, target: options.target, context: options.context ?? null,
    startedAt: run.startedAt, finishedAt: run.finishedAt, revision: options.revision,
    runner: run.runner.version, engine: run.targets[0].engine.version, passed, skipped, excluded, artifacts,
    ...filterDecisions(run) };
}
/**
 * The journeys a red run still proves: its own report (verifyProvenance, without the run
 * having to pass) with every result's identity, then each passed result held to what
 * verifyReport asks of one. A result that fails that is left out; a report that fails its
 * provenance or an identity proves none.
 */
export function verifiedPasses(document, options) {
  const run = verifyProvenance(document, options, false);
  const passed = [], seen = new Set();
  for (const result of run.results) {
    verifyResultIdentity(result, options);
    const row = { targetId: result.targetId, testId: result.testId, repeat: result.repeat, agent: result.agent };
    const key = JSON.stringify(row);
    if (seen.has(key)) fail('DUPLICATE_RESULT');
    seen.add(key);
    if (!result.selected || result.status !== 'passed' || result.repeat !== 0) continue;
    try { verifyJourneyProof(result, options, []); } catch { continue; }
    passed.push(row);
  }
  return passed;
}
// Resolve before qualifyingSdkEnvironment forces CI mode for SDK children.
// On the Mac mini, eight competing renderers delayed scene taps enough to
// make the same site journeys slower than four. Respect explicit budgets.
export function webWorkerCount(product, env, cores, host) {
  if (product === 'branch') return '1';
  if (env.E2E_WORKERS !== undefined) return env.E2E_WORKERS;
  if (!['', '0', 'false'].includes(env.CI ?? '')) return '1';
  const limit = host === 'darwin' && product === 'site' && env.E2E_SITE_SHARDS !== undefined ? 4 : 8;
  return String(Math.min(limit, Math.max(1, Math.floor(cores / 2))));
}

// Both rendering modes list the same journeys. Neither the inventory nor a
// successful run alone can prove that every translated layout was rendered.
export function siteLocaleMode(value = '0') {
  if (value !== '0' && value !== '1') throw new Error('E2E_SITE_ALL_LOCALES takes 0 or 1.');
  return value;
}

export function verifySiteLocaleMode(evidence, mode) {
  if (evidence.context?.siteAllLocales !== (mode === '1')
    || evidence.rerunEnvironment?.E2E_SITE_ALL_LOCALES !== mode) fail('SITE_LOCALE_MODE_CHANGED');
}

// The SDK cuts contiguous slices, often within one file. Seen reports alone
// cannot establish the expected inventory if a shard was lost altogether.
export function verifySiteShards(shards, count, inventory) {
  const key = pair => JSON.stringify([pair.id, pair.file, pair.titlePath, pair.target, pair.agent]);
  const pending = new Set(inventory.map(key));
  if (!Number.isInteger(count) || count < 2 || count !== shards.length || !pending.size
    || pending.size !== inventory.length || inventory.some(pair => pair.disposition !== 'run' || pair.target !== 'site-web')) fail('SITE_INVENTORY');
  const indices = new Set();
  for (const { shard, command, pairs } of shards) {
    if (shard?.total !== count || !Number.isInteger(shard.index) || shard.index < 1 || shard.index > count
      || indices.has(shard.index) || !pairs.length
      || !same(command, ['node', 'tools/e2e/run.mjs', 'site', 'web', 'run', '--shard', shard.index + '/' + count])) fail('SITE_SHARD_IDENTITY');
    indices.add(shard.index);
    for (const pair of pairs) {
      if (pair.disposition !== 'run' || !pending.delete(key(pair))) fail('SITE_SHARD_COVERAGE');
    }
  }
  if (pending.size) fail('SITE_SHARD_COVERAGE');
}

export function aggregateReports(proofs, required) {
  const key = row => JSON.stringify([row.targetId, row.testId, row.agent]);
  const union = new Map();
  for (const proof of proofs) for (const row of proof.passed) {
    const id = key(row);
    const current = union.get(id) ?? { targetId: row.targetId, testId: row.testId, agent: row.agent, contexts: [] };
    current.contexts.push({ runId: proof.runId, context: proof.context, repeat: row.repeat }); union.set(id, current);
  }
  const missing = required.filter(row => !union.has(key(row)));
  if (missing.length) fail('UNION_UNCOVERED');
  return { schemaVersion: 1, passed: [...union.values()], required,
    runs: proofs.map(proof => ({ runId: proof.runId, context: proof.context, target: proof.target,
      passed: proof.passed, skipped: proof.skipped, excluded: proof.excluded })) };
}

export function verifyEvidenceFiles(output) {
  const declared = JSON.parse(readFileSync(join(output, 'files.json'), 'utf8'));
  const actual = hashFiles(output, directoryFiles(output, '.').filter(file => !['files.json', 'end.json'].includes(file)));
  if (!same(declared, actual)) fail('EVIDENCE_CHANGED');
}

// This is an incomplete-evidence receipt, never a qualifying report or union.
export function campaignFailureRecord(output, error) {
  const required = ['evidence.json', 'source-start.json', 'source-end.json', 'collection.json', 'report.json', 'qualification.json', 'end.json', 'files.json'];
  const retained = {}, unavailable = [];
  for (const name of [...required, 'sdk.log', 'app.log', 'summary.md', 'junit.xml']) {
    try {
      const file = join(output, name), stat = lstatSync(file);
      if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('UNSAFE_FILE');
      const bytes = readFileSync(file); retained[name] = { bytes: bytes.length, sha256: digest(bytes) };
    } catch (cause) { unavailable.push({ file: name, code: cause.code === 'ENOENT' ? 'MISSING' : 'UNREADABLE' }); }
  }
  const read = name => { try { return retained[name] ? JSON.parse(readFileSync(join(output, name), 'utf8')) : null; } catch { return null; } };
  const report = read('report.json')?.run, end = read('end.json');
  const summaryKeys = ['discovered', 'selected', 'executed', 'passed', 'failed', 'interrupted', 'flaky', 'skipped'];
  const summary = report?.summary && summaryKeys.every(key => Number.isSafeInteger(report.summary[key]) && report.summary[key] >= 0)
    ? Object.fromEntries(summaryKeys.map(key => [key, report.summary[key]])) : null;
  const exit = value => Number.isInteger(value) && value >= 0 && value <= 255 ? value : null;
  const code = error?.code ?? error?.message;
  return { directory: basename(output), qualified: false,
    code: typeof code === 'string' && /^[A-Z][A-Z_]+$/.test(code) ? code : 'CAMPAIGN_VERIFICATION_FAILED',
    missingProof: required.filter(name => !retained[name]), retained, unavailable,
    sdkStatus: ['passed', 'failed', 'interrupted'].includes(report?.status) ? report.status : 'unknown',
    sdkExitCode: exit(report?.exitCode), wrapperPrimaryExitCode: exit(end?.primaryExitCode), summary };
}

// What a red run's terminal keeps, since verify:pr deletes its copy and sdk.log with it.
// A message, title, candidate or app log can quote the user's text, so a line holds
// a code, a test file:line or a path, and never the evidence line callers search for.
const DIGEST_CODE = /^[A-Z][A-Z0-9_]*$/;
export function failureDigest(document, { output, startedAt, limit = 20 }) {
  try {
    const run = document?.run;
    if (document?.schemaVersion !== 'report-1' || run?.runner?.version !== SDK_PINS.e2e
      || !(Date.parse(run.startedAt) >= startedAt) || !Array.isArray(run.results)) return [];
    const coded = code => typeof code === 'string' && DIGEST_CODE.test(code);
    const place = source => typeof source?.file === 'string' && Number.isSafeInteger(source.line) ? `${source.file}:${source.line}` : null;
    const results = join(output, 'results');
    const trace = id => {
      try {
        const owner = traceDirectory(results, id);
        const file = owner && join(results, owner, 'trace.md');
        return file && lstatSync(file).isFile() ? file : null;
      } catch { return null; }
    };
    // A run stopped by --max-failures interrupts the tests other workers were running.
    const failed = [], interrupted = [], skips = { 'failure-limit': 0, 'time-limit': 0 };
    for (const result of run.results) {
      if (Object.hasOwn(skips, result?.skip?.cause)) skips[result.skip.cause]++;
      if (result?.selected !== true || !['failed', 'timed-out', 'interrupted'].includes(result.status)) continue;
      const attempt = Array.isArray(result.attempts) ? result.attempts.at(-1) : undefined;
      const line = `E2E ${result.status}: ${place(attempt?.error?.source) ?? place(result.source) ?? 'unknown source'}`
        + ` ${coded(attempt?.error?.code) ? attempt.error.code : 'NO_ERROR_CODE'} trace=${trace(result.id) ?? 'no trace page'}`;
      (result.status === 'interrupted' ? interrupted : failed).push(line);
    }
    const tail = [];
    if (skips['failure-limit'] || skips['time-limit']) tail.push(`E2E skipped: ${skips['failure-limit']} failure-limit, ${skips['time-limit']} time-limit`);
    const errors = Array.isArray(run.errors) ? run.errors.map(error => error?.code) : [];
    const known = errors.filter(coded);
    if (errors.length) tail.push(`E2E run errors: ${known.join(',') || 'none coded'}${errors.length > known.length ? ` (+${errors.length - known.length} uncoded)` : ''}`);
    try { if (lstatSync(join(output, 'summary.md')).isFile()) tail.push(`E2E summary: ${join(output, 'summary.md')}`); } catch { /* No summary page. */ }
    const listed = [...failed, ...interrupted];
    const room = Math.max(1, limit - tail.length);
    const shown = listed.length > room ? [...listed.slice(0, room - 1), `E2E … +${listed.length - room + 1} more in report.json`] : listed;
    return [...shown, ...tail].filter(line => !line.includes('E2E evidence:'));
  } catch { return []; }
}

// A whole-host stall (VM snapshot or pause, memory reclaim) stops every process at
// once; on resume the attempt deadline has expired, so the next step fails in ms
// on a page that is fine (2026-10-19: app.open "took" 4m39s, then a tap failed
// after 47 ms, at the box's "virtual machine fork" resume). The wrapper is idle
// on async I/O while the SDK runs, so its 1 s heartbeat only falls 30 s behind
// when the host itself did not run. Diagnostic only: it never changes a result.
export const HOST_STALL_MS = 30_000;
export function startHostStallMonitor({ intervalMs = 1_000, stallMs = HOST_STALL_MS, now = Date.now,
  monotonic = () => performance.now(), setTimer = setInterval, clearTimer = clearInterval } = {}) {
  const stalls = [];
  let lastWall = now(), lastMonotonic = monotonic(), stopped = false;
  const timer = setTimer(() => {
    const wall = now(), mono = monotonic();
    const wallGapMs = Math.round(wall - lastWall), monotonicGapMs = Math.round(mono - lastMonotonic);
    if (Math.max(wallGapMs, monotonicGapMs) - intervalMs >= stallMs) {
      stalls.push({ resumedAt: new Date(wall).toISOString(), wallGapMs, monotonicGapMs });
    }
    lastWall = wall; lastMonotonic = mono;
  }, intervalMs);
  timer?.unref?.();
  return () => {
    if (!stopped) { stopped = true; clearTimer(timer); }
    return stalls.map(stall => ({ ...stall }));
  };
}
// run.mjs enables this for its own web SDK child when its stdout is a terminal (or on CircleCI).
// No SDK/app output is forwarded, and a live process is not claimed to make progress.
export function startSdkProgress(child, { enabled, write, onError = () => {}, now = Date.now, setTimer = setInterval, clearTimer = clearInterval }) {
  if (!enabled) return () => {};
  const start = now(); let stopped = false;
  const stop = () => { if (stopped) return; stopped = true; clearTimer(timer); child.off('close', stop); };
  const timer = setTimer(() => {
    if (stopped || child.exitCode !== null || child.signalCode !== null) return;
    try { write(`E2E SDK running: elapsed=${Math.max(0, Math.floor((now() - start) / 1000))}s; log=sdk.log`); }
    catch { try { onError(); } finally { stop(); } }
  }, 60_000);
  timer?.unref?.(); child.once('close', stop); return stop;
}
