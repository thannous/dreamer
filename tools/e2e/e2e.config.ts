import { defineConfig } from 'e2e';
import { mobile } from '@e2e-dev/mobile';
import { warmedWebEngine, webEngine, webLocale } from './web-engine';
import { fileURLToPath } from 'node:url';
import { managedAppCommand } from './managed-app';
import { createDreamerPersonaAgents } from './dreamer-personas';
import { createCompanionPersonaAgents } from './companion-personas';
import { parcoursTouches } from './zone-filter';
import { backendStack, backendSwitches } from './backend-service';
import { assertTestSupabaseTarget, readTestEnv } from './branch-target';
import { webPort } from './web-ports.mjs';
import { nativeBackendCredentials } from './native-backend-state';

const root = fileURLToPath(new URL('../../', import.meta.url));
const product = process.env.E2E_PRODUCT ?? 'dreamer';
const platform = process.env.E2E_PLATFORM ?? 'web';
const products = ['dreamer', 'lucid', 'meditation', 'site', 'backend', 'branch'];
if (!products.includes(product) || !['web', 'android', 'ios'].includes(platform))
  throw new Error('Select dreamer|lucid|meditation|site|backend|branch and web|android|ios.');
if (['site', 'backend', 'branch'].includes(product) && platform !== 'web') throw new Error('The site and backend have web targets only.');
const native = platform !== 'web';
const nativeJourneys = process.env.E2E_NATIVE_JOURNEYS === '1';
if (nativeJourneys && (!native || product !== 'dreamer' || process.env.E2E_PERSONAS === '1'))
  throw new Error('Native recovery journeys require their dedicated Dreamer local-backend profile.');
const backend = product === 'backend';
const qaEnvironment = backend && process.env.E2E_QA_ENVIRONMENT === '1';
const branch = product === 'branch';
if (branch) assertTestSupabaseTarget(readTestEnv());
// The backend product owns a disposable local Supabase stack as a service: every entry
// (run, explore, mcp, openHost) starts it before the app and destroys it after.
const backendRun = backend ? backendStack(backendSwitches()) : undefined;
const personas = process.env.E2E_PERSONAS === '1';
if (process.env.E2E_PERSONAS !== undefined && !['0', '1'].includes(process.env.E2E_PERSONAS))
  throw new Error('E2E_PERSONAS takes 0 or 1.');
if (personas && !['dreamer', 'lucid', 'meditation'].includes(product)) throw new Error('Personas require an app-specific QA product.');
const output = process.env.E2E_OUTPUT ?? `.e2e/${product}-${platform}`;
const appLog = `${fileURLToPath(new URL('.', import.meta.url))}${output}/app.log`;
// 0 asks e2e for a free port, which it hands the command as {port} (web-ports.mjs).
const port = native ? 0 : webPort(product, process.env);
const bundles: Record<string, string> = { dreamer: 'com.tanuki75.noctalia', lucid: 'com.tanuki75.noctalia.lucid', meditation: 'com.noctalia.meditation' };
const bundleId = nativeJourneys ? 'com.tanuki75.noctalia.qa' : bundles[product];
// Managed app commands inherit only the runner's public environment allowlist.
// Restore the caller's NODE_OPTIONS exactly, including its absence.
const appNodeOptions = process.env.E2E_APP_NODE_OPTIONS_PRESENT === undefined
  ? process.env.NODE_OPTIONS
  : process.env.E2E_APP_NODE_OPTIONS_PRESENT === '1' ? process.env.E2E_APP_NODE_OPTIONS! : undefined;
const device = process.env.E2E_DEVICE;
// Dreamer/Lucid fingerprint compiled profiles in metro.config.js. Keep transforms
// by default; 0 explicitly requests a cold diagnostic. SDK replay stays disabled.
if (process.env.E2E_KEEP_METRO_CACHE !== undefined && !['0', '1'].includes(process.env.E2E_KEEP_METRO_CACHE))
  throw new Error('E2E_KEEP_METRO_CACHE takes 0 or 1.');
const keepMetroCache = process.env.E2E_KEEP_METRO_CACHE !== '0' && product !== 'meditation';
// A phone serial only with the marker run.mjs sets for a Simlock fleet lease (owner decision 2026-11-06).
const fleetLease = process.env.E2E_SIMLOCK_LEASE_ID;
const fleetStateDir = process.env.AGENT_DEVICE_STATE_DIR;
const fleetPhone = platform === 'android' && process.env.E2E_SIMLOCK_PHYSICAL_GRANT === '1'
  && Boolean(fleetLease && fleetStateDir);
if (native && (!device || (platform === 'android' && !fleetPhone && !/^emulator-\d+$/.test(device))))
  throw new Error('Name an explicit emulator/simulator with E2E_DEVICE; a phone comes only from a Simlock fleet lease.');
// TesterArmy treats an arbitrary device string as a model name. Pass the leased
// phone's serial as a deviceId so the engine selects it by identity.
const nativeDevice = fleetPhone && fleetLease && fleetStateDir && device ? {
  name: 'Simlock fleet phone',
  acquire: async () => ({ id: fleetLease, deviceId: device, client: { stateDir: fleetStateDir } }),
  release: async () => {
    // run.mjs already owns the lease and releases it after recording cleanup.
  },
} : device;
// run.mjs resolves the web worker count and records it; a native target drives its one device.
const requestedWorkers = process.env.E2E_WORKERS;
if (requestedWorkers !== undefined && (native || !/^[1-9]\d?$/.test(requestedWorkers)))
  throw new Error('E2E_WORKERS takes 1-99 web workers; native runs use one device.');
const workers = branch ? 1 : Number(requestedWorkers ?? 1);
if (personas && workers !== 1) throw new Error('Bound the persona pilot with E2E_WORKERS=1.');
// The PR gate runs a file's journeys side by side (run.mjs validates the switch).
// The site's contiguous shards can mostly consist of a single file.
// Each journey owns its browser context. Keep the existing worker budget.
const fullyParallel = !native && !personas && (product === 'site'
  ? process.env.E2E_SITE_SHARDS !== undefined
  : process.env.E2E_FULLY_PARALLEL === '1' && ['dreamer', 'lucid', 'meditation'].includes(product));
const appRoot = product === 'meditation' ? `${root}apps/meditation` : root;
const managedCommand = !native && product !== 'site'
  ? managedAppCommand(appRoot, branch ? 'start:branch-e2e' : backend ? 'start:backend-e2e' : product === 'meditation' ? 'web' : product === 'lucid' ? 'start:lucid:mock' : 'start:mock') : null;

const appEnv = {
  ...(appNodeOptions === undefined ? {} : { NODE_OPTIONS: appNodeOptions }),
  // Isolated validation links node_modules from the primary checkout.
  // Metro's lazy URLs cannot resolve those external paths (Markdown WASM);
  // bundle the real modules eagerly so the same journeys work in both trees.
  EXPO_NO_METRO_LAZY: '1',
  CI: '1',
  ...(qaEnvironment ? { NOCTALIA_DREAMER_QA_BUILD: '1' } : {}),
  ...(branch || backend ? {} : {
    EXPO_PUBLIC_MOCK_MODE: 'true', EXPO_PUBLIC_MOCK_AUDIO: 'true', EXPO_PUBLIC_MOCK_PERSISTENCE: 'true',
  }),
  ...(product === 'meditation' && !personas ? { EXPO_PUBLIC_MOCK_WORLD_SALES: 'true' } : {}),
  EXPO_PUBLIC_PERFORMANCE_TRACING: process.env.EXPO_PUBLIC_PERFORMANCE_TRACING === 'true' ? 'true' : 'false',
  ...(product === 'meditation' ? {} : {
    NOCTALIA_APP_VARIANT: product === 'lucid' ? 'lucid' : 'noctalia',
    EXPO_PUBLIC_APP_VARIANT: product === 'lucid' ? 'lucid' : 'noctalia',
  }),
  // The opt-in control changes copy only in the mock Dreamer web journey.
  ...(product === 'dreamer' && !backend && !native && process.env.EXPO_PUBLIC_RECAP_COPY === 'control'
    ? { EXPO_PUBLIC_RECAP_COPY: 'control' } : {}),
  // Backend journeys take the direct onboarding path, as their evidence records.
  ...(product === 'dreamer' || backend ? {
    EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED: process.env.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED === 'true' ? 'true' : 'false',
  } : {}),
};

export default defineConfig({
  projectId: `noctalia-${product}`,
  services: { backend: backendRun?.service },
  tests: nativeJourneys ? ['tests/dreamer-essential-capture.mobile.e2e.ts', 'tests/dreamer-voice.mobile.e2e.ts', 'tests/dreamer-sync-account.mobile.e2e.ts', 'tests/dreamer-recovery.mobile.e2e.ts']
    : branch ? 'tests/branch.web.e2e.ts'
      : qaEnvironment ? 'tests/qa-environment.web.e2e.ts'
      : backend ? 'tests/backend-*.web.e2e.ts' : personas ? `tests/${product}-personas.${native ? 'mobile' : 'web'}.e2e.ts`
    : process.env.E2E_BUGBASH === '1' && product === 'dreamer' && !native
      ? ['tests/dreamer*.web.e2e.ts', 'tests/bugbash/**/*.e2e.ts']
      : product === 'dreamer' && !native ? 'tests/dreamer*.web.e2e.ts'
      // Unsharded site runs still use one worker per file.
      : product === 'site' ? 'tests/site*.web.e2e.ts'
      // Lucid's web journeys sit in several files so the web workers run them side by side.
      : product === 'lucid' && !native ? 'tests/lucid.*web.e2e.ts'
      // Dreamer's native journeys sit in one file per Release profile they need (dreamer.billing.mobile...).
      : product === 'dreamer' ? 'tests/dreamer.*mobile.e2e.ts' : `tests/${product}.${native ? 'mobile' : 'web'}.e2e.ts`,
  ...(personas ? { agents: product === 'dreamer' ? createDreamerPersonaAgents(
    process.env.E2E_PERSONA_MODEL?.trim() || process.env.E2E_PERSONA_ACT_MODEL?.trim() || undefined,
    process.env.E2E_PERSONA_JUDGE_MODEL?.trim() || undefined,
    native ? 'fr-FR' : webLocale,
  ) : createCompanionPersonaAgents(product as 'lucid' | 'meditation',
    process.env.E2E_PERSONA_MODEL?.trim() || process.env.E2E_PERSONA_ACT_MODEL?.trim() || undefined,
    process.env.E2E_PERSONA_JUDGE_MODEL?.trim() || undefined,
  ) } : {}),
  filters: [parcoursTouches],
  ...(nativeJourneys ? { credentials: nativeBackendCredentials() } : {}),
  targets: [{
    name: `${product}-${platform}`,
    engine: native
      ? mobile({ platform: platform as 'android' | 'ios', device: nativeDevice, videoTouches: false,
        // run.mjs names one agent-device session per device; iOS sheets and fades outlast the
        // default 500 ms the engine gives a control that came with the last action.
        session: process.env.E2E_AGENT_SESSION, transition: platform === 'ios' ? 800 : undefined })
      : product === 'site' ? webEngine : warmedWebEngine,
    app: native ? { bundleId, environment: 'test' as const } : {
      url: `http://127.0.0.1:${port}`,
      environment: 'test' as const,
      // Static Expo routes compile during the first request; probe Metro without
      // repeatedly starting SSR bundles. app.open() and the journey verify the UI.
      ...(product !== 'site' ? { readyUrl: 'http://127.0.0.1:{port}/status' } : {}),
      // Keep readiness cheap; the repository's Node preview server serves the real
      // images concurrently without Python HTTP/1.0 connection resets on macOS.
      ...(product === 'site' ? { readyUrl: 'http://127.0.0.1:{port}/robots.txt' } : {}),
      command: product === 'site' ? {
        executable: process.execPath, args: ['--run', 'serve:docs', '--', '--port={port}', '--host=127.0.0.1'], cwd: root,
        startupTimeout: 180_000, log: appLog,
      } : {
        executable: managedCommand!.executable,
        args: [...managedCommand!.args, ...(product === 'meditation' ? [] : ['--web']), ...(keepMetroCache ? [] : ['--clear']), '--port', '{port}'],
        cwd: appRoot,
        // The backend app reads its Expo profile from the stack its service started.
        env: backend ? ({ services }) => ({ ...appEnv, E2E_BACKEND_PROFILE: services.backend!.profile }) : appEnv,
        startupTimeout: 180_000, log: appLog,
      },
    },
  }],
  // app.open/restart use config.timeout, capped by the remaining test budget.
  workers, fullyParallel, retries: 0, timeout: personas ? 240_000 : (backend || product === 'meditation') && !native ? 180_000 : 120_000, assertionTimeout: 30_000,
  launchTimeout: 180_000, output,
  // Every engine writes a trace page per test (results/<test>/trace.md); each pass keeps one as evidence.
  reporters: ['list', 'markdown', 'junit', ...(backendRun?.reporter ? [backendRun.reporter] : [])], trace: 'on', cache: 'off',
});
