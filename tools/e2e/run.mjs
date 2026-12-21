import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, openSync, closeSync, unlinkSync, writeFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { availableParallelism, homedir, tmpdir } from 'node:os';
import { delimiter, join, resolve, basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectInstalledSdk, digest, trackedDiffSha256, sourceSnapshot, compareSnapshots, verifyReport, verifiedPasses, aggregateReports, siteLocaleMode, verifySiteLocaleMode, verifySiteShards, writeOnce, preserveStatus, qualifyingSdkEnvironment, directoryFiles, hashFiles, createAttemptOutput, verifyEvidenceFiles, verifyNativeCleanup, campaignFailureRecord, failureDigest, startSdkProgress, startHostStallMonitor, HOST_STALL_MS } from './qualification.mjs';
import { normalizeAvdName, appInputs, nativeInputs, binaryInputs, releaseMetadata, verifyLocalBackendBinaryConfig, validateReleaseReceipt, verifyInstalledRelease, runWithInstallDiagnostics, validateBuildCommand, archiveReleaseBinary, agentSession, simulatorIdentity } from './native-release.mjs';
import { dreamerCampaignContexts } from './campaign-contexts.mjs';
import { personaContracts } from './persona-contract.mjs';
import { seedDurations, keepDurations } from './duration-history.mjs';
import { packProfile, verifyPackReceipts } from './site-pack-profile.ts';
import { readNativeBackendState } from './native-backend-state.ts';
import { acquireNativeBackendRunLock, releaseNativeBackendRunLock } from './native-backend-lock.mjs';
import { personaModels, personaEnvironment } from './persona-models.mjs';
import { selectionOwesNothing } from './zones.mjs';
import { acquireSimlock, needsSimlock } from './simlock-native.mjs';
import { nativeDriver, withPrivateDriver } from './native-driver.mjs';
import { webPort } from './web-ports.mjs';
import { REUSE_BEFORE_ENV, REUSE_ENV, REUSED, journeyContext, journeyInputs, passStore, recordPasses } from './journey-passes.mjs';

const cwd = fileURLToPath(new URL('.', import.meta.url));
const root = fileURLToPath(new URL('../../', import.meta.url));
const parameters = process.argv.slice(2);
if (parameters[0] === 'all') {
  if (parameters[1] !== 'web' || ![undefined, 'run'].includes(parameters[2]) || parameters.length > 3)
    throw new Error('The full campaign takes all web [run], without selections.');
  const { runFullCampaign } = await import('./full-campaign.mjs');
  process.exit(await runFullCampaign());
}
if (['mobile', 'inspect', 'mcp'].includes(parameters[0])) {
  const mode = parameters.shift();
  if (!parameters[0] || !['android', 'ios'].includes(parameters[1]))
    throw new Error('Native entry requires an explicit product and android|ios.');
  if (mode !== 'mobile') parameters.splice(2, 0, mode);
}
if (parameters[0] === 'diagnostic-settings') {
  if (!['web', 'android', 'ios'].includes(parameters[1])) throw new Error('Select web, android or ios for the settings diagnostic.');
  parameters.splice(0, 2, 'dreamer', parameters[1], 'diagnostic-settings');
}
const [product = 'dreamer', platform = 'web', command = 'run', ...rawArgs] = parameters;
const diagnostic = command === 'diagnostic-settings';
let releaseFile = process.env.E2E_RELEASE_RECEIPT;
let installRelease = false;
const args = [];
for (let index = 0; index < rawArgs.length; index++) {
  if (rawArgs[index] === '--release-receipt') {
    releaseFile = rawArgs[++index];
    if (!releaseFile || releaseFile.startsWith('-')) throw new Error('Missing Release receipt.');
  } else if (rawArgs[index] === '--install-release') installRelease = true;
  else args.push(rawArgs[index]);
}
if (!['dreamer', 'lucid', 'meditation', 'site', 'backend', 'branch'].includes(product) || !['web', 'android', 'ios'].includes(platform) || !['run', 'list', 'doctor', 'report', 'mcp', 'inspect', 'build', 'collect', 'diagnostic-settings'].includes(command))
  throw new Error('Usage: run.mjs dreamer|lucid|meditation|site|backend|branch web|android|ios [run|list|doctor|mcp|inspect] [e2e flags]');
if (['site', 'backend', 'branch'].includes(product) && platform !== 'web') throw new Error('Site and backend support web only.');
if ((releaseFile || installRelease || command === 'build') && platform === 'web') throw new Error('Release options require a native target.');
if (installRelease && command !== 'run' && !diagnostic) throw new Error('Only a native run or diagnostic can request installation.');
if (diagnostic && (product !== 'dreamer' || args.length > 1 || args.some(flag => !['--agent', '--replay-only', '--extract'].includes(flag))))
  throw new Error('The Dreamer settings diagnostic takes at most one mode: --agent, --replay-only or --extract.');
if (command === 'build' && args.length) throw new Error('Build uses the explicit E2E_BUILD_COMMAND descriptor, without SDK flags.');
if (command === 'collect' && (platform !== 'web' || args.length)) throw new Error('Campaign collection takes one web product and no selections.');
if (command === 'inspect' && (platform === 'web' || args.length)) throw new Error('Inspection takes one native product/platform and no test flags.');
if (command === 'mcp' && args.length) throw new Error('The guarded MCP entry fixes its target and one session; pass no additional flags.');
// `e2e doctor` (0.23) checks that a run can start without starting one; it takes no selection.
const doctorFlags = new Set(['--json', '--check-model', '--headed']);
if (command === 'doctor' && args.some(flag => !doctorFlags.has(flag))) throw new Error('Doctor takes only --json, --check-model and --headed.');
// Selection cannot replace the owned config, device target or evidence directory.
const switches = new Set(['--video', '--trace', '--headed', '--debug', '--no-cache', '--strict-cache', '--pass-with-no-tests']);
const valued = new Set(['--changed-since']);
const selections = new Set(['--grep', '--grep-invert', '--repeat-each', '--tag', '--exclude-tag', '--tag-mode', '--shard']);
// Run-only budgets: a red run stops early, its rest skipped as failure-limit or time-limit.
// `e2e list` takes neither, so they never reach a collection.
const budgets = new Set(['--max-failures', '--max-duration']);
for (let index = 0; !diagnostic && command !== 'doctor' && index < args.length; index++) {
  const flag = args[index];
  if (switches.has(flag)) continue;
  if (!valued.has(flag) && !selections.has(flag) && !budgets.has(flag)) throw new Error(`Unsupported E2E option: ${flag}`);
  const value = args[++index];
  if (!value || value.startsWith('-')) throw new Error(`Invalid E2E value for ${flag}.`);
  if (budgets.has(flag)) {
    if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value)) || (flag === '--max-duration' && Number(value) > 2 ** 31 - 1))
      throw new Error(`Invalid E2E value for ${flag}.`);
    if (command !== 'run') throw new Error(`${flag} applies to a run only.`);
  }
  if (flag === '--changed-since' && !/^[A-Za-z0-9._/~^@-]+$/.test(value)) throw new Error('Invalid changed-since ref.');
  if (flag === '--repeat-each' && (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))))
    throw new Error('Invalid E2E repeat count.');
  // CI splits one campaign context across parallel containers; collect proves the union.
  if (flag === '--shard' && (!/^([1-9]\d*)\/([1-9]\d*)$/.test(value) || Number(value.split('/')[0]) > Number(value.split('/')[1])))
    throw new Error('Invalid E2E shard.');
}
const cli = join(cwd, 'node_modules/e2e/dist/cli/bin.js');
if (!existsSync(cli)) throw new Error('Install with npm run test:testerarmy:setup first.');
// Load the pinned browser matchers before the CLI installs TypeScript hooks.
// Node arguments apply only to the web CLI, never Expo, native or inspection.
const matcherPreload = new URL('./preload-web-matchers.mjs', import.meta.url).href;
const webNodeArgs = platform === 'web' ? ['--import', matcherPreload] : [];
const env = { ...process.env, E2E_PRODUCT: product, E2E_PLATFORM: platform, E2E_TELEMETRY_DISABLED: '1', DO_NOT_TRACK: '1' };
if (product === 'site') env.E2E_SITE_ALL_LOCALES = siteLocaleMode(env.E2E_SITE_ALL_LOCALES);
const nativeJourneys = env.E2E_NATIVE_JOURNEYS === '1' || env.E2E_BUILD_PROFILE === 'local-backend';
if (diagnostic) {
  if (nativeJourneys || env.E2E_PERSONAS === '1' || env.E2E_WEB_CDP_ENDPOINT !== undefined)
    throw new Error('The settings diagnostic uses a fresh mock guest and its own browser or virtual device.');
  env.E2E_SIMLOCK_PHYSICAL = 'never';
}
if (nativeJourneys && (product !== 'dreamer' || platform === 'web' || env.E2E_PERSONAS === '1'))
  throw new Error('Local backend journeys require Dreamer on one owned native QA target.');
if (nativeJourneys) env.E2E_NATIVE_JOURNEYS = '1';
// Local web files run in parallel against the one local server, each attempt in its
// own browser context and storage: half the cores, at most eight. CI keeps e2e's single
// worker and shards; a native target drives its one named device. The resolved count
// reaches the config and the evidence's rerun environment. Backend files share only
// their run's own stack: each test creates its accounts, and limits are per account.
// The branch target keeps one worker: its journeys share persistent test accounts.
if (product === 'branch') env.E2E_WORKERS = '1';
else if (platform === 'web' && env.E2E_WORKERS === undefined)
  env.E2E_WORKERS = String(!['', '0', 'false'].includes(env.CI ?? '') ? 1 : Math.min(8, Math.max(1, Math.floor(availableParallelism() / 2))));
// The PR gate's two switches, for the mock web products only. E2E_FULLY_PARALLEL runs a
// file's journeys side by side: each attempt has its own browser context and storage, and
// no journey file keeps state, a hook or a serial group for another (journey-passes.test.mjs).
// E2E_JOURNEY_REUSE leaves out the journeys that already passed on the same inputs
// (journey-passes.mjs); the cut-off is fixed here so the collection and the run agree.
const mockWebProduct = platform === 'web' && ['dreamer', 'lucid', 'meditation'].includes(product) && env.E2E_PERSONAS !== '1';
for (const name of ['E2E_FULLY_PARALLEL', REUSE_ENV]) {
  if (env[name] !== undefined && !['0', '1'].includes(env[name])) throw new Error(`${name} takes 0 or 1.`);
  if (env[name] === '1' && !mockWebProduct) throw new Error(`${name} applies to the mock web products only.`);
}
const journeyReuse = env[REUSE_ENV] === '1' && command === 'run' && args.includes('--changed-since');
delete env[REUSE_BEFORE_ENV];
if (journeyReuse) env[REUSE_BEFORE_ENV] = String(Date.now());
else delete env[REUSE_ENV];
function cliEnvironment() {
  if (platform !== 'web') return env;
  return {
    ...env,
    E2E_APP_NODE_OPTIONS: env.NODE_OPTIONS ?? '',
    E2E_APP_NODE_OPTIONS_PRESENT: Object.hasOwn(env, 'NODE_OPTIONS') ? '1' : '0',
    // Workers do not retain the CLI's execArgv. Construct this after output and
    // PATH are set; only this process family receives the matcher preload.
    NODE_OPTIONS: `${env.NODE_OPTIONS ?? ''} --import ${JSON.stringify(matcherPreload)}`.trim(),
  };
}
// Object spreading loses process.env's case-insensitive lookup on Windows.
const pathKey = Object.keys(env).find(key => key.toUpperCase() === 'PATH') ?? 'PATH';
env[pathKey] = [dirname(process.execPath), env[pathKey]].join(delimiter);
const pinnedNode = 'v' + readFileSync(new URL('../../.nvmrc', import.meta.url), 'utf8').trim();
if (process.version !== pinnedNode) throw new Error('PINNED_NODE_RUNTIME');
const sdk = env.ANDROID_HOME ?? env.ANDROID_SDK_ROOT ?? (process.platform === 'darwin' ? join(homedir(), 'Library/Android/sdk') : undefined);
if (sdk && existsSync(sdk)) {
  env.ANDROID_HOME = env.ANDROID_SDK_ROOT = sdk;
  env[pathKey] = [join(sdk, 'platform-tools'), join(sdk, 'emulator'), env[pathKey]].join(delimiter);
}
if (command === 'doctor' && platform !== 'web' && !env.E2E_DEVICE)
  throw new Error('Doctor checks the named device: set E2E_DEVICE to a booted simulator or emulator.');
function installedPins() {
  const { pins, matches } = inspectInstalledSdk(cwd);
  if (!matches) throw new Error('INSTALLED_SDK_PINS');
  return pins;
}
// A doctor that says "ready" must mean a run would not refuse the install.
if (command === 'doctor') installedPins();
if (command === 'list' || command === 'doctor') {
  if (platform !== 'web' && !env.E2E_DEVICE) env.E2E_DEVICE = platform === 'android' ? 'emulator-0000' : 'iPhone Simulator';
  const run = () => spawnSync(process.execPath, [...webNodeArgs, cli, command, ...args], { cwd, env: qualifyingSdkEnvironment(env), stdio: 'inherit' });
  const result = command === 'doctor' && platform !== 'web' ? await withPrivateDriver({ cwd, env }, run) : run();
  if (result.error) throw result.error;
  process.exit(result.status ?? 1);
}
if (command === 'report') {
  if (args.length || platform !== 'web') throw new Error('Report takes one web product, without selections.');
  const base = join(cwd, '.e2e', `${product}-web`);
  const latest = existsSync(base) && readdirSync(base).filter(name =>
    ['end.json', 'summary.md', 'report.json'].every(file => existsSync(join(base, name, file))))
    .sort((a, b) => Number(b.split('-')[0]) - Number(a.split('-')[0]))[0];
  if (!latest) throw new Error('No completed TesterArmy run.');
  const path = join(base, latest);
  verifyEvidenceFiles(path);
  console.log(readFileSync(join(path, 'summary.md'), 'utf8'));
  console.log('TesterArmy report: ' + join(path, 'report.json'));
  process.exit(JSON.parse(readFileSync(join(path, 'end.json'), 'utf8')).exitCode === 0 ? 0 : 1);
}
const outputGroup = diagnostic ? `diagnostic-settings/${platform}` : `${product}-${platform}`;
const relativeOutput = `.e2e/${outputGroup}/${Date.now()}-${process.pid}-${randomUUID()}`;
env.E2E_OUTPUT = relativeOutput;
const output = createAttemptOutput(join(cwd, '.e2e', outputGroup), basename(relativeOutput));
const bundle = nativeJourneys ? 'com.tanuki75.noctalia.qa'
  : { dreamer: 'com.tanuki75.noctalia', lucid: 'com.tanuki75.noctalia.lucid', meditation: 'com.noctalia.meditation' }[product];
function read(executable, argv, options = {}) {
  const result = spawnSync(executable, argv, { cwd: root, env, encoding: 'utf8', ...options });
  if (result.error || result.status !== 0) throw result.error ?? new Error(result.stderr || `${executable} failed`);
  return result.stdout.trim();
}
// The change set e2e hands its filters for `--changed-since` (run/changes.js): the working
// tree against the merge base, plus untracked files.
function changedFilesSince(ref) {
  const base = read('git', ['merge-base', ref, 'HEAD']);
  const listed = [read('git', ['diff', '--name-only', '--no-renames', '--no-ext-diff', '-z', base, '--']),
    read('git', ['ls-files', '--others', '--exclude-standard', '--full-name', '-z'])].join('\0');
  return [...new Set(listed.split('\0').filter(file => file !== '' && !file.endsWith('/')))];
}
function webInputIdentity() {
  const sourceFiles = ['e2e.config.ts', 'e2e.bugbash.config.ts', 'dreamer-personas.ts', 'companion-personas.ts', 'persona-contract.mjs', 'lucid-web-fixtures.ts', 'lucid-native-fixtures.ts', 'native-links.ts', 'persona-models.mjs', 'zone-filter.ts', 'zones.mjs', 'decision-verdict.mjs', 'pr-gate.mjs', 'web-engine.ts', 'web-parity-fixtures.ts', 'web-fixtures.ts', 'backend-fixtures.ts', 'branch-target.ts', 'full-campaign.mjs', 'campaign-contexts.mjs', '../../.nvmrc', '../../verify-local.config.mjs', 'preload-web-matchers.mjs', 'run.mjs', 'journeys.ts', 'package.json', 'package-lock.json', 'tsconfig.json',
    'traced-parity-test.ts', 'web-journeys.ts', 'web-ports.mjs', 'journey-passes.mjs', 'app-media-fixtures.ts', 'backend-recovery-fixtures.ts', 'managed-app.ts', 'qualification.mjs',
    ...readdirSync(join(cwd, 'tests')).filter(name => name.endsWith('.web.e2e.ts')).map(name => `tests/${name}`),
  ].sort();
  return Object.fromEntries(sourceFiles.map(path => [path, createHash('sha256').update(readFileSync(join(cwd, path))).digest('hex')]));
}
let lock;
let backendLock;
let reversePort;
let hostStalls = [];
let fd;
let identity;
let primary = 0;
let sourceBefore;
let journeyInputsBefore = null;
let qualifiedPasses = null;
let release;
let requestedSignal;
let installedReady = false;
let installationDiagnostics = null;
let installHandoffStarted = false;
let sdkLaunched = false;
let diagnosticStarted = false;
let sdkExit = null;
let emptySelection = false;
let inspectionStarted = false;
let inspectionClosed = false;
let mcpStarted = false;
let resourceCleanup = 'not-started';
let simlock;
let simlockRelease;
let simlockLost = false;
let simlockPreserveState = false;
let driver;
async function startNativeDriver() {
  if (platform === 'web') return;
  simlockCheckpoint();
  driver = nativeDriver({ cwd, env, leased: Boolean(simlock),
    onSignal: simlock ? undefined : signal => { requestedSignal = signal === 'SIGINT' ? 130 : 143; },
  });
  await driver.start();
  simlockCheckpoint();
}
let interruptActiveChild;
// From the reservation until the SDK child starts, a signal stops the run at the next
// checkpoint, so the device lock, agent-device state and lease are still cleaned up.
const simlockInterrupt = () => { requestedSignal = 130; };
const simlockTerminate = () => { requestedSignal = 143; };
function simlockCheckpoint() {
  if (simlockLost) throw new Error('SIMLOCK_LEASE_LOST_BEFORE_SDK');
  if (requestedSignal) throw new Error(simlock ? 'SIMLOCK_INTERRUPTED' : 'AGENT_INTERRUPTED');
}
// Shape only; identity, digests and profile rules need the device and checkout.
function releaseShape(receipt) {
  if (typeof receipt?.binary?.path !== 'string' || !receipt.binary.path
    || !receipt.profile || typeof receipt.profile !== 'object' || Array.isArray(receipt.profile))
    throw new Error('RELEASE_PROVENANCE');
  return receipt;
}
const secondary = [];
const installationErrorDetails = [];
const startedAt = Date.now();
// The declared origin: port 0 asks for a free port, which the report names as baseOrigin.
const expectedOrigin = platform === 'web' ? `http://127.0.0.1:${webPort(product, env)}` : undefined;
const pins = installedPins();
const campaignId = env.E2E_CAMPAIGN_ID ?? env.CIRCLE_WORKFLOW_JOB_ID ?? null;
const context = () => ({ locale: platform !== 'web' && env.E2E_PERSONAS === '1' ? 'fr-FR' : env.E2E_WEB_LOCALE ?? (product === 'lucid' ? 'fr-FR' : 'en-US'), featureSheets: env.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED === 'true',
  ...(product === 'site' ? { siteAllLocales: env.E2E_SITE_ALL_LOCALES === '1' } : {}),
  ...(env.E2E_PERSONAS === '1' ? { personas: true, ...personaModels(env) } : {}) });
async function execute(executable, argv, logName, childEnv = env, workdir = cwd) {
  // After an interrupt on a leased device, no further SDK child starts.
  if (simlock && (requestedSignal || simlockLost)) return requestedSignal ?? 3;
  const logFd = logName ? openSync(join(output, logName), 'wx') : undefined;
  const child = spawn(executable, argv, { cwd: workdir, env: childEnv, stdio: logFd === undefined ? 'inherit' : ['ignore', logFd, logFd], detached: process.platform !== 'win32' });
  // Locally the liveness line goes to a terminal only: a write to a closed pipe
  // (`… | head`) fails later as an unhandled EPIPE and would end the wrapper mid-run.
  const stopProgress = startSdkProgress(child, {
    enabled: platform === 'web' && command === 'run' && logName === 'sdk.log' && (env.CIRCLECI === 'true' || process.stdout.isTTY === true),
    write: message => console.log(message), onError: () => secondary.push('CI_PROGRESS_WRITE_FAILED'),
  });
  const relay = signal => {
    try {
      if (process.platform === 'win32') child.kill(signal);
      else process.kill(-child.pid, signal);
    }
    catch (error) { if (error.code !== 'ESRCH') throw error; }
  };
  const interrupt = () => { requestedSignal = 130; relay('SIGINT'); };
  const terminate = () => { requestedSignal = 143; relay('SIGTERM'); };
  const interruptForLeaseLoss = () => relay('SIGTERM');
  interruptActiveChild = interruptForLeaseLoss;
  process.on('SIGINT', interrupt);
  process.on('SIGTERM', terminate);
  try {
    return await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('close', (code, signal) => resolve(requestedSignal ?? (simlockLost ? 3 : code ?? (signal === 'SIGTERM' ? 143 : signal ? 130 : 1))));
    });
  } finally {
    stopProgress();
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', terminate);
    if (interruptActiveChild === interruptForLeaseLoss) interruptActiveChild = undefined;
    if (logFd !== undefined) closeSync(logFd);
  }
}
async function buildRelease() {
  const require = createRequire(import.meta.url);
  const buildEnv = { ...env, CI: '1', EXPO_NO_DOTENV: '1' };
  const appRoot = product === 'meditation' ? join(root, 'apps/meditation') : root;
  const profileFile = buildEnv.E2E_BUILD_ENV_FILE;
  const backend = nativeJourneys ? readNativeBackendState() : null;
  if (backend) {
    if (profileFile || buildEnv.EAS_BUILD === 'true') throw new Error('Local backend is only an isolated local QA build.');
    const profileValues = Object.fromEntries(readFileSync(backend.profilePath, 'utf8').trim().split('\n').map(line => {
      const equal = line.indexOf('='); return [line.slice(0, equal), line.slice(equal + 1)];
    }));
    if (profileValues.EXPO_PUBLIC_SUPABASE_URL !== backend.proxy.origin
      || profileValues.EXPO_PUBLIC_SUPABASE_ANON_KEY !== backend.status.ANON_KEY
      || profileValues.EXPO_PUBLIC_API_URL !== `${backend.proxy.origin}/functions/v1/api`)
      throw new Error('Local backend build profile differs from the owned stack.');
    Object.assign(buildEnv, profileValues, { NOCTALIA_DREAMER_QA_BUILD: '1',
      EXPO_PUBLIC_NATIVE_QA_AUDIO: 'true', EXPO_PUBLIC_ANALYSIS_JOBS_ENABLED: 'true',
      EXPO_PUBLIC_SUPABASE_FUNCTION_JWT: backend.status.ANON_KEY });
  }
  if (profileFile) {
    if (!['.env.mock', '.env.lucid.mock'].includes(profileFile) || (product === 'dreamer' && profileFile !== '.env.mock') || (product === 'lucid' && profileFile !== '.env.lucid.mock') || product === 'meditation') throw new Error('Unknown build environment profile.');
    require(join(root, 'scripts/expo-safe-runner.js')).loadEnvProfile(profileFile, { cwd: root, env: buildEnv });
  }
  buildEnv.NOCTALIA_APP_VARIANT = buildEnv.EXPO_PUBLIC_APP_VARIANT = product === 'dreamer' ? 'noctalia' : product;
  const buildCommand = JSON.parse(buildEnv.E2E_BUILD_COMMAND ?? 'null');
  validateBuildCommand(buildCommand, platform);
  if (!buildEnv.E2E_RELEASE_BINARY) throw new Error('E2E_RELEASE_BINARY must identify the output APK or Simulator .app.');
  if (platform === 'android') require(join(root, 'scripts/build-android-release-local.js')).assertAndroidJava17(buildEnv);
  if (platform === 'android' && (!sdk || !existsSync(join(sdk, 'platform-tools/adb')) || !existsSync(join(sdk, 'build-tools')))) throw new Error('ANDROID_SDK_MISSING');
  if (platform === 'ios') {
    for (const flag of ['-workspace', '-project']) {
      const index = buildCommand.indexOf(flag);
      if (index >= 0 && !existsSync(resolve(appRoot, buildCommand[index + 1] ?? ''))) throw new Error('IOS_PROJECT_MISSING');
    }
  }
  const native = nativeInputs(root, product, platform); // Existing project/Pods required. No implicit prebuild.
  const source = appInputs(root, product);
  const profile = {
    name: buildEnv.E2E_BUILD_PROFILE,
    mock: buildEnv.EXPO_PUBLIC_MOCK_MODE === 'true', persistence: buildEnv.EXPO_PUBLIC_MOCK_PERSISTENCE === 'true',
    audioMock: buildEnv.EXPO_PUBLIC_MOCK_AUDIO === 'true', featureSheets: buildEnv.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED !== 'false',
    categorizationDelayMs: Number(buildEnv.EXPO_PUBLIC_MOCK_CATEGORIZATION_DELAY_MS ?? 0),
    ...(backend ? { nativeQaAudio: true, backend: { origin: backend.proxy.origin,
      stackId: backend.status.LOCAL_E2E_STACK.id, anonKeySha256: digest(backend.status.ANON_KEY) } } : {}),
  };
  if (!['production-apk', 'mock-persistent', 'local-backend', 'lucid-mock', 'meditation-local'].includes(profile.name)
    || !Number.isSafeInteger(profile.categorizationDelayMs)
    || (product === 'lucid' && profile.name !== 'lucid-mock') || (product === 'meditation' && profile.name !== 'meditation-local')
    || (product === 'dreamer' && !['production-apk', 'mock-persistent', 'local-backend'].includes(profile.name))
    || (profile.name === 'local-backend' && (!backend || profile.mock || profile.persistence || profile.audioMock))
    || (profile.name === 'production-apk' && profile.mock)
    || (profile.name === 'mock-persistent' && (!profile.mock || !profile.persistence))
    || (profile.name === 'lucid-mock' && !profile.mock)
    || (profile.categorizationDelayMs !== 0 && (!profile.mock || !profile.persistence || profile.categorizationDelayMs < 20000 || profile.categorizationDelayMs > 60000)))
    throw new Error('Invalid explicit Release profile.');
  writeOnce(join(output, 'build-start.json'), { source, nativeInputDigest: native.digest, nativeInputs: native.files,
    buildCommand, profile, environmentSha256: digest(JSON.stringify(Object.entries(buildEnv).filter(([key]) => key.startsWith('EXPO_PUBLIC_') || key.startsWith('NOCTALIA_')).sort())) });
  primary = await execute(process.execPath, [join(appRoot, 'node_modules/expo/bin/cli'), 'install', '--check'], 'dependencies-check.log', buildEnv, appRoot);
  if (primary !== 0) return;
  const workdir = basename(buildCommand[0]) === 'gradlew' ? join(appRoot, 'android') : appRoot;
  primary = await execute(buildCommand[0], buildCommand.slice(1), 'build.log', buildEnv, workdir);
  if (primary !== 0) return;
  if (source.inputDigest !== appInputs(root, product).inputDigest || native.digest !== nativeInputs(root, product, platform).digest)
    throw new Error('BUILD_INPUTS_CHANGED');
  const path = resolve(root, buildEnv.E2E_RELEASE_BINARY);
  const readBuild = (executable, argv) => read(executable, argv, { env: buildEnv, cwd: appRoot });
  const metadata = releaseMetadata(path, platform, buildEnv, readBuild);
  if (metadata.bundle !== bundle || (product === 'lucid' && platform === 'ios' && !metadata.signed)) throw new Error('BUILD_PROFILE_IDENTITY');
  release = { schemaVersion: 1, kind: 'noctalia-native-release', product, platform, bundle,
    configuration: 'Release', buildExitCode: 0, startedAt: new Date(startedAt).toISOString(), finishedAt: new Date().toISOString(),
    buildCommand, source, nativeInputDigest: native.digest, nativeInputs: native.files, profile,
    binary: { ...archiveReleaseBinary(path, platform, output), ...metadata } };
  if (backend) verifyLocalBackendBinaryConfig({ binaryPath: release.binary.path, platform, profile, read: readBuild,
    record: proof => writeOnce(join(output, 'embedded-public-config.json'), { binarySha256: release.binary.sha256, ...proof }) });
  writeOnce(join(output, 'release.json'), release);
  console.log('Release receipt: ' + join(output, 'release.json'));
}
function collectCampaign() {
  if (!campaignId || !/^[a-zA-Z0-9_-]{8,128}$/.test(campaignId)) throw new Error('A unique E2E_CAMPAIGN_ID is required for collection.');
  const base = join(cwd, '.e2e', `${product}-web`);
  const reports = [];
  const shards = [];
  const siteShards = product === 'site' && env.E2E_SITE_SHARDS !== undefined;
  const required = new Map();
  const diagnostics = [];
  for (const name of readdirSync(base)) {
    const path = join(base, name);
    if (!existsSync(join(path, 'evidence.json'))) continue;
    const evidence = JSON.parse(readFileSync(join(path, 'evidence.json'), 'utf8'));
    if (evidence.campaignId !== campaignId || evidence.command[4] !== 'run') continue;
    try {
      verifyEvidenceFiles(path);
      if (product === 'site') verifySiteLocaleMode(evidence, env.E2E_SITE_ALL_LOCALES);
      const runStart = JSON.parse(readFileSync(join(path, 'source-start.json'), 'utf8'));
      const runEnd = JSON.parse(readFileSync(join(path, 'source-end.json'), 'utf8'));
      if (!compareSnapshots(runStart, runEnd).sourceStable || !compareSnapshots(runStart, sourceBefore).sourceStable) throw new Error('CAMPAIGN_INPUTS_CHANGED');
      if (siteShards && (!compareSnapshots(runStart, sourceBefore).outputsStable
        || !compareSnapshots(runStart, runEnd).outputsStable
        || JSON.stringify(evidence.context) !== JSON.stringify(context())
        || JSON.stringify(evidence.pins) !== JSON.stringify(pins)
        || evidence.rerunEnvironment?.E2E_SITE_SHARDS !== env.E2E_SITE_SHARDS
        || evidence.requestedMedia.trace !== true || evidence.repeatCount !== 1)) throw new Error('SITE_SHARD_INPUTS_CHANGED');
      if (evidence.origin !== expectedOrigin) throw new Error('CAMPAIGN_ORIGIN_CHANGED');
      if (evidence.revision !== sourceBefore.revision || !existsSync(join(path, 'end.json'))) throw new Error('Campaign provenance incomplete.');
      const end = JSON.parse(readFileSync(join(path, 'end.json'), 'utf8'));
      if (end.exitCode !== 0 || !end.stability?.sourceStable || !end.stability.outputsStable) throw new Error('Campaign contains a refused run.');
      const proof = JSON.parse(readFileSync(join(path, 'qualification.json'), 'utf8'));
      if (proof.revision !== evidence.revision || !proof.passed) throw new Error('Campaign qualification missing.');
      const report = JSON.parse(readFileSync(join(path, 'report.json'), 'utf8'));
      const collection = JSON.parse(readFileSync(join(path, 'collection.json'), 'utf8'));
      // Compare only runnable pairs here, exactly as runSdk did. The full
      // site inventory is independently collected below, without --shard.
      if (siteShards) collection.pairs = collection.pairs.filter(pair => pair.disposition !== 'filtered');
      const checked = verifyReport(report, { target: `${product}-web`, platform: 'web', revision: sourceBefore.revision,
        startedAt: Date.parse(evidence.startedAt), output: path, context: evidence.context, origin: evidence.origin,
        video: evidence.requestedMedia.video, trace: evidence.requestedMedia.trace,
        collection, repeatCount: evidence.repeatCount });
      if (JSON.stringify(checked) !== JSON.stringify(proof)) throw new Error('Campaign proof differs from report.');
      if (siteShards) {
        const receipts = readdirSync(path).filter(name => /^symbol-pages-.*\.json$/.test(name))
          .map(name => JSON.parse(readFileSync(join(path, name), 'utf8')));
        const visits = report.run.results.filter(row => row.selected && row.file.startsWith('tests/site-packs-'))
          .map(row => row.attempts[0].steps.find(step => step.api === 'app.open')?.label);
        shards.push({ shard: report.run.shard, command: evidence.command, pairs: collection.pairs, receipts, visits });
      }
      reports.push(checked);
      for (const row of report.run.results) required.set(JSON.stringify([row.targetId, row.testId, row.agent]), { targetId: row.targetId, testId: row.testId, agent: row.agent });
    } catch (error) { diagnostics.push(campaignFailureRecord(path, error)); }
  }
  if (!reports.length) diagnostics.push({ qualified: false, code: 'NO_CURRENT_QUALIFIED_REPORTS' });
  if (product === 'dreamer') {
    for (const { locale, featureSheets } of dreamerCampaignContexts) {
      if (!reports.some(proof => proof.context?.locale === locale && proof.context?.featureSheets === featureSheets)) diagnostics.push({ qualified: false, code: 'CAMPAIGN_CONTEXT_MISSING', context: { locale, featureSheets } });
    }
  }
  if (siteShards && !diagnostics.length) {
    const inventory = JSON.parse(read(process.execPath, [...webNodeArgs, cli, 'list', '--reporter', 'json'],
      { cwd, env: qualifyingSdkEnvironment(cliEnvironment()) }));
    verifySiteShards(shards, Number(env.E2E_SITE_SHARDS), inventory.pairs);
    const pages = verifyPackReceipts(shards, sourceBefore.servedOutputs);
    console.log('Dictionary: ' + pages + ' generated pages checked exactly once across the symbol groups.');
    console.log('Site campaign: ' + shards.length + ' shards, ' + inventory.pairs.length + ' journeys covered exactly once.');
  }
  let aggregate;
  if (!diagnostics.length) {
    try { aggregate = aggregateReports(reports, [...required.values()]); }
    catch { diagnostics.push({ qualified: false, code: 'CAMPAIGN_UNION_INCOMPLETE' }); }
  }
  if (diagnostics.length) {
    writeOnce(join(output, 'campaign-incomplete.json'), { schemaVersion: 1, campaignId, revision: sourceBefore.revision, qualified: false, diagnostics });
    throw new Error('CAMPAIGN_INCOMPLETE');
  }
  const release = env.VERIFY_LOCAL_SITE_RELEASE;
  if (siteShards && release) {
    if (digest(JSON.stringify(sourceBefore.servedOutputs)) !== readFileSync(join(release, 'docs.sha256'), 'utf8'))
      throw new Error('The browser campaign did not exercise the structurally checked site.');
    const { retainStage } = createRequire(import.meta.url)('../../scripts/lib/site-release.js');
    retainStage(env.VERIFY_LOCAL_ROOT, join(release, 'public'), readFileSync(join(release, 'staging.sha256'), 'utf8'));
  }
  writeOnce(join(output, 'campaign.json'), { campaignId, revision: sourceBefore.revision, ...aggregate });
}
// The last report of a run with no selection, and e2e's timings history beside it
// (duration-history.mjs), are kept in the clone's git directory, shared by every
// worktree (verify:release runs in one).
function durationHistory() {
  try { return join(read('git', ['rev-parse', '--path-format=absolute', '--git-common-dir']), 'verify-cache', 'e2e-durations', `${product}-${platform}.report.json`); }
  catch { return null; }
}
async function runSdk() {
  // The auth script rejects production and unlisted targets before any request.
  // Sessions stay in ignored .auth/; their tokens never enter SDK step arguments.
  if (product === 'branch') read(process.execPath, ['scripts/test-auth-setup.mjs']);
  const collectionArgs = [];
  let repeatCount = 1;
  let changedSince = null;
  const passWithNoTests = args.includes('--pass-with-no-tests');
  for (let index = 0; index < args.length; index++) {
    if (args[index] === '--repeat-each') repeatCount = Number(args[++index]);
    else if (args[index] === '--changed-since') { changedSince = args[index + 1]; collectionArgs.push(args[index], args[++index]); }
    else if (args[index] === '--pass-with-no-tests') collectionArgs.push(args[index]);
    else if (selections.has(args[index])) collectionArgs.push(args[index], args[++index]);
    else if (budgets.has(args[index])) index++;
  }
  const collection = JSON.parse(read(process.execPath, [...webNodeArgs, cli, 'list', ...collectionArgs, '--reporter', 'json'], { cwd, env: qualifyingSdkEnvironment(cliEnvironment()) }));
  const runnable = (collection.pairs ?? []).filter(pair => pair.disposition === 'run' || pair.disposition === 'skip');
  const reused = (collection.pairs ?? []).filter(pair => pair.disposition === 'filtered' && pair.reason?.startsWith(REUSED)).length;
  if (reused) console.log(`${reused} parcours ${REUSED} (${context().locale}${product === 'dreamer' ? `, feuilles ${context().featureSheets ? 'actives' : 'inactives'}` : ''}): non rejoues.`);
  // Static skips from another locale do not block this context. A selected
  // journey skipped in its own locale still runs and fails NO_PASS, unless this
  // context's journeys already passed on the same inputs: the run that proved
  // them had the same skips beside its passes, and nothing is left to run.
  const nothingToRun = !runnable.some(pair => pair.disposition === 'run');
  if (!runnable.length || (passWithNoTests && changedSince && ((reused > 0 && nothingToRun)
    || selectionOwesNothing(runnable, changedFilesSince(changedSince), platform === 'web' ? context().locale : undefined)))) {
    if (passWithNoTests) {
      emptySelection = true;
      console.log('Aucun test selectionne: le moteur n\'est pas lance.');
      return;
    }
    throw new Error('No selected pairs.');
  }
  writeOnce(join(output, 'collection.json'), collection);
  const history = durationHistory();
  seedDurations(history, output);
  await startNativeDriver();
  sdkLaunched = true;
  const stopStallMonitor = startHostStallMonitor();
  try {
    primary = await execute(process.execPath, [...webNodeArgs, cli, 'run', ...args], 'sdk.log', qualifyingSdkEnvironment(cliEnvironment()));
    sdkExit = primary;
  }
  // A budgeted run can stop before the slow files, so its timings are no duration history.
  finally { hostStalls = stopStallMonitor(); keepDurations(history, collectionArgs.length > 0 || args.some(arg => budgets.has(arg)), output); }
  if (primary === 0) {
    const report = JSON.parse(readFileSync(join(output, 'report.json'), 'utf8'));
    const proof = verifyReport(report, { target: `${product}-${platform}`, platform, revision: sourceBefore.revision,
      startedAt, output, context: context(), origin: expectedOrigin, video: args.includes('--video'), trace: true, collection: { ...collection, pairs: runnable }, repeatCount,
      ...(env.E2E_PERSONAS === '1' ? personaModels(env) : {}) });
    writeOnce(join(output, 'qualification.json'), proof);
    qualifiedPasses = proof.passed;
    // The SDK's own warning stays in sdk.log. A superset still qualifies; only the console says so.
    for (const filter of proof.filters.filter(entry => entry.outcome))
      console.error(`Filter ${filter.name} ${filter.outcome}: it left nothing out, so every candidate ran.`);
  }
  return primary;
}
async function runDiagnostic() {
  await startNativeDriver();
  diagnosticStarted = true;
  primary = await execute(process.execPath, [join(cwd, 'manual/dreamer-settings.ts'), ...args], 'core.log');
  return primary;
}

try {
  sourceBefore = sourceSnapshot(root, product);
  if (journeyReuse) journeyInputsBefore = journeyInputs(root, env);
  if (needsSimlock({ platform, command: diagnostic ? 'run' : command, env })) {
    if (!releaseFile || !existsSync(resolve(releaseFile)))
      throw new Error('An existing E2E_RELEASE_RECEIPT is required before reserving a Simlock device.');
    const candidate = releaseShape(JSON.parse(readFileSync(resolve(releaseFile), 'utf8')));
    if (diagnostic && candidate.profile.name !== 'mock-persistent') throw new Error('DIAGNOSTIC_MOCK_RELEASE_REQUIRED');
    process.on('SIGINT', simlockInterrupt);
    process.on('SIGTERM', simlockTerminate);
    simlock = await acquireSimlock({
      platform, env, bundle, shimDirectory: join(cwd, 'simlock-bin'),
      onSignal: signal => { requestedSignal = signal === 'SIGINT' ? 130 : 143; },
      onLoss: () => { simlockLost = true; secondary.push('SIMLOCK_LEASE_LOST'); interruptActiveChild?.(); },
    });
    writeOnce(join(output, 'simlock-lease.json'), simlock.evidence);
    // The pooled QA device is reset after every lease; install the identified Release.
    installRelease = true;
  }
  const device = env.E2E_DEVICE;
  let binary = null;
  let deviceIdentity = null;
  if (platform !== 'web' && command !== 'build') {
    if (!device) throw new Error('E2E_DEVICE must name a dedicated emulator or iOS Simulator.');
    if (platform === 'android') {
      // A phone only through a fleet lease (owner decision 2026-11-06); never a named serial.
      const fleetPhone = env.E2E_SIMLOCK_PHYSICAL_GRANT === '1' && Boolean(simlock) && !/^emulator-/.test(device);
      if (!fleetPhone && !/^emulator-\d+$/.test(device)) throw new Error('A phone is used only when Simlock leases it from the fleet. Select an emulator serial.');
      if (read('adb', ['-s', device, 'get-state']) !== 'device') throw new Error('Android target is not ready.');
      let name;
      if (fleetPhone) name = read('adb', ['-s', device, 'shell', 'getprop', 'ro.product.model']);
      else {
        const rawAvd = read('adb', ['-s', device, 'emu', 'avd', 'name']);
        writeFileSync(join(output, 'avd-raw.txt'), rawAvd, { flag: 'wx' });
        if (normalizeAvdName(rawAvd) !== (env.E2E_AVD_NAME ?? 'Pixel_9_API_37')) throw new Error('Unrelated Android AVD refused.');
        name = normalizeAvdName(rawAvd);
      }
      if (read('adb', ['-s', device, 'shell', 'getprop', 'sys.boot_completed']) !== '1') throw new Error('Android target is not booted.');
      const property = key => read('adb', ['-s', device, 'shell', 'getprop', key]);
      deviceIdentity = { id: device, name, osVersion: property('ro.build.version.release'), model: property('ro.product.model'), physical: fleetPhone };
    } else {
      deviceIdentity = simulatorIdentity(JSON.parse(read('xcrun', ['simctl', 'list', 'devices', 'available', '--json'])).devices, device);
    }
    identity = deviceIdentity.id;
    // The SDK, the lock and the evidence name the resolved device, never a Simulator name
    // that another device can take; its own agent-device session keeps parallel runs apart.
    env.E2E_DEVICE = identity;
    env.E2E_AGENT_SESSION = agentSession(platform, identity);
    lock = join(tmpdir(), `noctalia-testerarmy-${createHash('sha256').update(identity).digest('hex')}.lock`);
    fd = openSync(lock, 'wx');
    writeFileSync(fd, JSON.stringify({ pid: process.pid, product, platform, device: identity }));
    if (!releaseFile) throw new Error('E2E_RELEASE_RECEIPT is required; create it through the explicit native build command.');
    release = releaseShape(JSON.parse(readFileSync(resolve(releaseFile), 'utf8')));
    if (diagnostic && (deviceIdentity.physical || release.profile.name !== 'mock-persistent')) throw new Error('DIAGNOSTIC_MOCK_RELEASE_REQUIRED');
    if (nativeJourneys) {
      const backend = readNativeBackendState();
      if (release.profile.name !== 'local-backend' || release.profile.backend?.origin !== backend.proxy.origin
        || release.profile.backend?.stackId !== backend.status.LOCAL_E2E_STACK.id
        || release.profile.backend?.anonKeySha256 !== digest(backend.status.ANON_KEY))
        throw new Error('Release does not belong to the live disposable backend.');
      // Device ownership alone cannot protect the shared accounts and outage control.
      backendLock = acquireNativeBackendRunLock({ stackId: backend.status.LOCAL_E2E_STACK.id,
        product, platform, device: identity });
      env.E2E_NATIVE_QA_AUDIO = String(release.profile.nativeQaAudio === true);
      if (platform === 'android') {
        const port = new URL(backend.proxy.origin).port;
        if (read('adb', ['-s', identity, 'reverse', '--list']).split('\n').some(line => line.includes(`tcp:${port}`))) {
          // A phone keeps a mapping left by a run that lost its lease; this exclusive lease proves it stale.
          if (!deviceIdentity?.physical) throw new Error('Existing Android reverse mapping belongs to another invocation.');
          read('adb', ['-s', identity, 'reverse', '--remove', `tcp:${port}`]);
        }
        read('adb', ['-s', identity, 'reverse', `tcp:${port}`, `tcp:${port}`]);
        reversePort = port;
      }
    }
    const artifact = binaryInputs(release.binary.path, platform);
    validateReleaseReceipt(release, { product, platform, bundle, inputDigest: appInputs(root, product).inputDigest,
      nativeInputDigest: nativeInputs(root, product, platform).digest, binaryDigest: artifact.sha256 });
    if (nativeJourneys) verifyLocalBackendBinaryConfig({ binaryPath: release.binary.path, platform, profile: release.profile, read,
      record: proof => writeOnce(join(output, 'embedded-public-config.json'), { binarySha256: artifact.sha256, ...proof }) });
    if (env.E2E_PERSONAS === '1' && release.profile.name !== personaContracts[product]?.profile)
      throw new Error('Native personas require the identified product-specific QA Release.');
    binary = release.binary;
    writeOnce(join(output, 'release-used.json'), release);
    if (Object.hasOwn(env, 'EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED')
      && (env.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED === 'true') !== release.profile.featureSheets)
      throw new Error('Test onboarding flag differs from compiled Release profile.');
    env.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED = String(release.profile.featureSheets);
    env.E2E_NATIVE_MOCK_MODE = String(release.profile.mock);
    env.E2E_NATIVE_MOCK_PERSISTENCE = String(release.profile.persistence);
    env.E2E_NATIVE_MOCK_CATEGORIZATION_MS = String(release.profile.categorizationDelayMs);
    if (command !== 'run' && !diagnostic) {
      writeOnce(join(output, 'installed-start.json'), verifyInstalledRelease({ receipt: release, device: identity, output, read }));
      installedReady = true;
    }
  }
  if (product === 'site' && command !== 'list' && !existsSync(join(root, 'docs/en/index.html')))
    throw new Error('Build the generated site with npm run docs:build before running.');
  const diffSha256 = await trackedDiffSha256(root, env);
  if (product === 'site') Object.assign(sourceBefore, packProfile(sourceBefore));
  writeOnce(join(output, 'source-start.json'), sourceBefore);
  writeOnce(join(output, 'evidence.json'), {
    startedAt: new Date(startedAt).toISOString(), product, platform, device: env.E2E_DEVICE ?? null, deviceIdentity, bundle, binary,
    campaignId, pins, origin: expectedOrigin, repeatCount: args.includes('--repeat-each') ? Number(args[args.indexOf('--repeat-each') + 1]) : 1, context: context(), requestedMedia: { video: args.includes('--video'), trace: true },
    revision: read('git', ['rev-parse', 'HEAD']), workingTree: read('git', ['status', '--porcelain']),
    trackedDiffSha256: diffSha256,
    command: ['node', 'tools/e2e/run.mjs', product, platform, command, ...args, ...(releaseFile ? ['--release-receipt', resolve(releaseFile)] : []), ...(installRelease ? ['--install-release'] : [])],
    rerunEnvironment: platform === 'web' ? { E2E_WEB_LOCALE: context().locale, EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED: String(context().featureSheets), E2E_WEB_PORT: new URL(expectedOrigin).port, E2E_WORKERS: env.E2E_WORKERS, E2E_FULLY_PARALLEL: env.E2E_FULLY_PARALLEL === '1' ? '1' : null, E2E_KEEP_METRO_CACHE: env.E2E_KEEP_METRO_CACHE === '1' ? '1' : null,
      ...(product === 'site' ? { E2E_SITE_ALL_LOCALES: env.E2E_SITE_ALL_LOCALES } : {}),
      ...(product === 'site' && env.E2E_SITE_SHARDS ? { E2E_SITE_SHARDS: env.E2E_SITE_SHARDS } : {}),
      ...(env.E2E_PERSONAS === '1' ? personaEnvironment(env) : {}) } : { ...(simlock
        ? { E2E_SIMLOCK_BIN: env.E2E_SIMLOCK_BIN, E2E_SIMLOCK_MODEL: env.E2E_SIMLOCK_MODEL ?? null,
          E2E_SIMLOCK_OS: env.E2E_SIMLOCK_OS ?? null, E2E_SIMLOCK_TIMEOUT_SECONDS: env.E2E_SIMLOCK_TIMEOUT_SECONDS ?? null,
          E2E_SIMLOCK_NO_WAIT: env.E2E_SIMLOCK_NO_WAIT ?? null, E2E_SIMLOCK_PHYSICAL: env.E2E_SIMLOCK_PHYSICAL ?? null }
        : { E2E_DEVICE: env.E2E_DEVICE ?? null, E2E_AVD_NAME: env.E2E_AVD_NAME ?? 'Pixel_9_API_37' }),
      ...(env.E2E_PERSONAS === '1' ? personaEnvironment(env) : {}),
      ...(nativeJourneys ? { E2E_NATIVE_JOURNEYS: '1', E2E_NATIVE_BACKEND_MANIFEST: env.E2E_NATIVE_BACKEND_MANIFEST,
        E2E_NATIVE_QA_AUDIO: env.E2E_NATIVE_QA_AUDIO, E2E_NATIVE_RECOVERY_PORT: env.E2E_NATIVE_RECOVERY_PORT ?? '31284' } : {}) },
    ...(platform === 'web' ? {
      webInputsSha256: webInputIdentity(),
      webLocale: env.E2E_WEB_LOCALE ?? (product === 'lucid' ? 'fr-FR' : 'en-US'),
      onboardingFeatureSheets: env.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED === 'true',
      playwrightVersion: JSON.parse(readFileSync(join(cwd, 'node_modules/playwright/package.json'), 'utf8')).version,
      nodeOptionsRestored: Object.hasOwn(env, 'NODE_OPTIONS') ? 'original value' : 'absent',
    } : {}),
    release: release ? { receipt: resolve(releaseFile ?? join(output, 'release.json')), buildSource: release.source.revision, profile: release.profile } : null,
    services: nativeJourneys ? 'owned local Auth/Postgres, real native storage and handlers; deterministic model transport, recorded system speech input; no physical microphone or Store proof'
      : product === 'backend' ? 'owned local Supabase Auth/Postgres/PostgREST; no external AI, OAuth or payment'
      : product === 'branch' ? 'allowlisted persistent Supabase test branch; guarded existing shared test accounts'
      : platform === 'web' && product !== 'site' ? 'mock services; local real UI' : 'identified local Release / generated site',
    ...(product === 'backend' ? { backend: { runtime: env.E2E_BACKEND_RUNTIME, cliVersion: env.E2E_BACKEND_CLI_VERSION,
      migrationFixtures: JSON.parse(env.E2E_BACKEND_MIGRATION_FIXTURES ?? '{}'), rerun: env.E2E_BACKEND_RERUN } } : {}),
  });
  if (command === 'build') {
    await buildRelease();
  } else if (command === 'collect') {
    collectCampaign();
  } else if (command === 'inspect') {
    const deviceCli = join(cwd, 'node_modules/agent-device/bin/agent-device.mjs');
    const session = `noctalia-inspect-${process.pid}-${Date.now()}`;
    const target = ['--session', session, '--platform', platform, platform === 'android' ? '--serial' : '--udid', identity];
    let status = 1;
    try {
      inspectionStarted = true;
      status = await execute(process.execPath, [deviceCli, 'open', bundle, '--foreground', ...target], 'open.txt');
      if (status === 0) {
        const logging = await execute(process.execPath, [deviceCli, 'logs', 'clear', '--restart', ...target], 'logs-start.txt');
        if (logging === 0) {
          status = await execute(process.execPath, [deviceCli, 'open', bundle, '--relaunch', '--foreground', ...target], 'relaunch.txt');
          await execute(process.execPath, [deviceCli, 'logs', 'path', ...target], 'logs-path.txt');
        }
        if (status === 0) status = await execute(process.execPath, [deviceCli, 'snapshot', '-i', ...target], 'screen.txt');
        // A failed snapshot needs the same driver's screenshot for diagnosis.
        // Preserve its failure even when the screenshot succeeds.
        const screenshotStatus = await execute(process.execPath, [deviceCli, 'screenshot', join(output, 'screen.png'), ...target], 'screenshot.txt');
        if (status === 0) status = screenshotStatus;
      }
    } finally {
      primary = status;
      try {
        const closed = await execute(process.execPath, [deviceCli, 'close', ...target], 'close.txt');
        inspectionClosed = closed === 0;
        if (primary === 0 && closed !== 0) primary = closed;
      } catch { secondary.push('INSPECTION_CLOSE'); }
      writeOnce(join(output, 'inspection.json'), { session, status: preserveStatus(primary, secondary), purpose: 'UI inspection; no assertions, reset, install or model call' });
      console.log(`Inspection evidence: tools/e2e/${relativeOutput}`);
    }
  } else {
    if (command === 'mcp') {
      await startNativeDriver();
      mcpStarted = true;
      primary = await execute(process.execPath, [...webNodeArgs, cli, command, '--target', `${product}-${platform}`, '--max-sessions', '1'], undefined, cliEnvironment());
    } else if (platform === 'web') await (diagnostic ? runDiagnostic : runSdk)();
    else {
      simlockCheckpoint();
      installHandoffStarted = true;
      installationDiagnostics = await runWithInstallDiagnostics({
      install: installRelease ? async () => {
        if (platform === 'android') read('adb', ['-s', identity, 'install', '-r', release.binary.path]);
        else read('xcrun', ['simctl', 'install', identity, release.binary.path]);
      } : undefined,
      verifyInstalled: async () => {
        writeOnce(join(output, 'installed-start.json'), verifyInstalledRelease({ receipt: release, device: identity, output, read }));
        installedReady = true;
      },
      launch: async () => {
        simlockCheckpoint();
        if (!diagnostic) return runSdk();
        if (!installedReady) throw new Error('DIAGNOSTIC_RELEASE_UNVERIFIED');
        return runDiagnostic();
      }, onDiagnostic: (code, error) => {
        secondary.push(code); installationErrorDetails.push({ code, message: error instanceof Error ? error.message.slice(0, 4096) : 'Non-Error diagnostic' });
      },
      });
    }
  }
} catch (error) {
  if (primary === 0) primary = 3;
  secondary.push(error.code ?? error.message ?? 'QUALIFICATION_REFUSED');
  console.error(error.message);
} finally {
  // Every final check and lock operation is independent. Persistence failure
  // cannot prevent cleanup or replace the original SDK failure/signal.
  const attempt = (code, body) => { try { return body(); } catch { secondary.push(code); return undefined; } };
  if (reversePort) attempt('ANDROID_REVERSE_CLEANUP', () => read('adb', ['-s', identity, 'reverse', '--remove', `tcp:${reversePort}`]));
  if (installedReady || installHandoffStarted) attempt('INSTALLED_END_REFUSED', () => writeOnce(join(output, 'installed-end.json'), verifyInstalledRelease({ receipt: release, device: identity, output, read })));
  const end = attempt('SOURCE_END_REFUSED', () => sourceSnapshot(root, product));
  const stability = sourceBefore && end ? compareSnapshots(sourceBefore, end) : null;
  if (stability && (!stability.sourceStable || !stability.outputsStable)) secondary.push('SOURCE_OR_OUTPUT_CHANGED');
  if (end) attempt('SOURCE_END_PERSISTENCE', () => writeOnce(join(output, 'source-end.json'), end));
  // The journeys this run proved, for a later gate run on the same inputs: those the
  // qualification accepted, or for a red run its green journeys held to the same rules. A
  // run whose report the qualification refused records none. A cache: its failure changes
  // no verdict. Only when the sources did not move under the run.
  if (journeyReuse && sdkLaunched && stability?.sourceStable && stability.outputsStable) {
    try {
      const after = journeyInputs(root, env);
      const report = JSON.parse(readFileSync(join(output, 'report.json'), 'utf8'));
      const passes = sdkExit === 0 ? qualifiedPasses : verifiedPasses(report, { target: `${product}-${platform}`, platform,
        revision: sourceBefore.revision, startedAt, output, origin: expectedOrigin, trace: true });
      if (journeyInputsBefore && after?.common === journeyInputsBefore.common) {
        recordPasses(passStore(read('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'])), {
          inputs: after, context: journeyContext(env), revision: sourceBefore.revision, run: report.run.id, passes,
        });
      }
    } catch { /* No report, one the qualification refuses, or an unwritable store: nothing is recorded. */ }
  }
  if (platform !== 'web' && sdkLaunched) {
    resourceCleanup = attempt('NATIVE_CLEANUP_UNPROVEN', () => verifyNativeCleanup(JSON.parse(readFileSync(join(output, 'report.json'), 'utf8')), {
      target: `${product}-${platform}`, platform, revision: sourceBefore.revision, startedAt,
      ...(env.E2E_PERSONAS === '1' ? personaModels(env) : {}),
    })) ? 'complete' : 'unproven';
  } else if (inspectionStarted) {
    resourceCleanup = inspectionClosed ? 'complete' : 'unproven';
    if (!inspectionClosed) secondary.push('NATIVE_CLEANUP_UNPROVEN');
  } else if (mcpStarted) {
    resourceCleanup = 'unproven'; secondary.push('NATIVE_MCP_CLEANUP_UNPROVEN');
  } else if (diagnosticStarted) {
    resourceCleanup = attempt('CORE_CLEANUP_UNPROVEN', () => {
      const { error, cleanup } = JSON.parse(readFileSync(join(output, 'diagnostic.json'), 'utf8'));
      if (error) console.error(`Dreamer settings diagnostic: ${error}`);
      if (!cleanup || Object.values(cleanup).includes('failed')) throw new Error('CORE_CLEANUP_UNPROVEN');
      return 'complete';
    }) ?? 'unproven';
  }
  if (driver) {
    try {
      const stopped = driver.stop();
      writeOnce(join(output, simlock ? 'simlock-agent-cleanup.json' : 'agent-cleanup.json'), { status: stopped.status,
        stdout: stopped.stdout?.slice(-4096) ?? '', stderr: stopped.stderr?.slice(-4096) ?? '', error: stopped.error?.message ?? null });
      if (stopped.error || stopped.status !== 0) throw new Error('AGENT_CLEANUP');
    } catch (error) {
      simlockPreserveState = true; resourceCleanup = 'unproven';
      secondary.push(simlock ? 'SIMLOCK_AGENT_CLEANUP_UNPROVEN' : 'AGENT_CLEANUP_UNPROVEN');
      console.error(`${error.message}; retained state: ${driver.stateDir}`);
    }
  }
  if (backendLock) attempt('BACKEND_LOCK_RELEASE', () => releaseNativeBackendRunLock(backendLock));
  if (fd !== undefined) {
    attempt('LOCK_CLOSE', () => closeSync(fd));
    attempt('LOCK_OWNERSHIP', () => {
      const owner = JSON.parse(readFileSync(lock, 'utf8'));
      if (owner.pid !== process.pid || owner.product !== product || owner.device !== env.E2E_DEVICE) throw new Error('Foreign lock.');
      // Owner decision 2026-10-06: process completion releases this wrapper's
      // own lock even when SDK resources remain unproven. Keep that diagnostic.
      unlinkSync(lock);
    });
  }
  if (simlock) {
    try {
      simlockRelease = await simlock.release({ preserveState: simlockPreserveState });
      writeOnce(join(output, 'simlock-release.json'), simlockRelease);
    } catch (error) {
      secondary.push('SIMLOCK_RELEASE_UNPROVEN');
      console.error(error.message);
    }
  }
  process.off('SIGINT', simlockInterrupt);
  process.off('SIGTERM', simlockTerminate);
  if (hostStalls.length) {
    // A failed run during a host stall stays failed; the code says why, so it is rerun on a
    // quiet host instead of being read as an app regression. A passed run is left as it is.
    if ((requestedSignal ?? primary) !== 0) secondary.push('HOST_STALL');
    console.error(`Host stall: this machine stopped running processes for ${hostStalls.map(stall => `${Math.round(Math.max(stall.wallGapMs, stall.monotonicGapMs) / 1000)} s (resumed ${stall.resumedAt})`).join(', ')}; heartbeat gap over ${HOST_STALL_MS / 1000} s. Attempt deadlines spent in it are not the app's.`);
  }
  attempt('MANIFEST_PERSISTENCE', () => writeOnce(join(output, 'files.json'), hashFiles(output, directoryFiles(output, '.'))));
  attempt('END_PERSISTENCE', () => writeOnce(join(output, 'end.json'), {
    finishedAt: new Date().toISOString(), primaryExitCode: requestedSignal ?? primary,
    exitCode: preserveStatus(requestedSignal ?? primary, secondary), sdkLaunched, installedReady, installationDiagnostics, installationErrorDetails, stability,
    applicationQualified: command === 'run' && !emptySelection && preserveStatus(requestedSignal ?? primary, secondary) === 0,
    ownerDecision: '2026-10-06-install-hash-diagnostic-and-release-own-wrapper-lock',
    secondaryErrors: secondary, resourceCleanup, lockReleased: lock ? !existsSync(lock) : true,
    ...(simlock ? { simlock: { ...simlock.evidence, released: Boolean(simlockRelease),
      ...(simlockPreserveState ? { retainedStateDirectory: env.AGENT_DEVICE_STATE_DIR } : {}) } } : {}),
    ...(backendLock ? { backendLockReleased: !existsSync(backendLock.path) } : {}), hostStalls,
  }));
  const finalExit = preserveStatus(requestedSignal ?? primary, secondary);
  process.exitCode = finalExit;
  if (finalExit !== 0) {
    // verify:pr deletes its isolated copy, sdk.log and traces included, so the terminal
    // keeps what failed: codes and places only, to stderr, never into the sealed output.
    if (sdkLaunched) {
      try { for (const line of failureDigest(JSON.parse(readFileSync(join(output, 'report.json'), 'utf8')), { output, startedAt })) console.error(line); }
      catch { /* No report of this run: the exit line still names the failure. */ }
    }
    const coded = secondary.filter(code => typeof code === 'string' && /^[A-Z][A-Z0-9_]+$/.test(code));
    const uncoded = secondary.length - coded.length;
    console.error(`E2E exit ${finalExit}: sdk=${sdkExit ?? 'not launched'}; wrapper=${coded.join(',') || 'none'}${uncoded ? ` (+${uncoded} uncoded)` : ''}`);
    // verify:pr and verify:release[:site] run here from an isolated copy they delete at the end;
    // both release scripts share the kind, so the note names them rather than guess the target.
    if (env.VERIFY_LOCAL_SHA) {
      const command = env.VERIFY_LOCAL_KIND === 'release' ? 'verify:release (or verify:release:site)' : 'verify:pr';
      console.error(`E2E note: ${command} removes its isolated copy when it ends; keep it with VERIFY_LOCAL_KEEP_FAILED=1 or the same npm run command with -- --keep, or rerun this check in the main checkout.`);
    }
  }
  console.log('E2E evidence: ' + output);
}
