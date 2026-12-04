import { spawn, type ChildProcess, type StdioOptions } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { defineService, type Reporter, type Service, type ServiceValue } from 'e2e';
import {
  assertBackendMailTarget, assertBackendTarget, assertNoActiveCronJobs, assertNoExternalSmtpConfig, normalizeStackStatus,
  prepareLocalMigrations, supabaseCli, supabaseCliEnv, supabaseDestroyOption, type BackendStatus,
} from '../../scripts/lib/backend-e2e-local.cjs';

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));

/** The switches the config reads: E2E_BACKEND_MAIL=1 adds the owned mailbox, E2E_BACKEND_QUALIFY_TI528=1 the TI528 cases. */
export function backendSwitches(env: NodeJS.ProcessEnv = process.env) {
  for (const name of ['E2E_BACKEND_MAIL', 'E2E_BACKEND_QUALIFY_TI528'])
    if (env[name] !== undefined && !['0', '1'].includes(env[name]!)) throw new Error(`${name} takes 0 or 1.`);
  return { mail: env.E2E_BACKEND_MAIL === '1', qualifyTi528: env.E2E_BACKEND_QUALIFY_TI528 === '1' };
}

type Run = { cwd: string; env?: NodeJS.ProcessEnv; signal?: AbortSignal; capture?: boolean; onSpawn?: (child: ChildProcess) => void };

/**
 * Runs one command to completion. Its stdout is captured (it may hold local keys) or sent
 * to stderr, never to this process's stdout, which is the protocol channel of `e2e mcp`.
 * An aborted signal stops the command (SIGKILL 10 s after SIGTERM) and rejects with its reason.
 */
function run(binary: string, argv: string[], { cwd, env = process.env, signal, capture = false, onSpawn }: Run) {
  return new Promise<string>((resolve, reject) => {
    if (signal?.aborted) { reject(signal.reason); return; }
    const stdio: StdioOptions = ['ignore', capture ? 'pipe' : 2, 2];
    const child = spawn(binary, argv, { cwd, env, stdio });
    onSpawn?.(child);
    let stdout = '';
    child.stdout?.setEncoding('utf8').on('data', chunk => { stdout += chunk; });
    let escalation: NodeJS.Timeout | undefined;
    const abort = () => {
      child.kill('SIGTERM');
      escalation = setTimeout(() => child.kill('SIGKILL'), 10_000);
    };
    signal?.addEventListener('abort', abort, { once: true });
    const settle = () => { signal?.removeEventListener('abort', abort); clearTimeout(escalation); };
    child.once('error', error => { settle(); reject(error); });
    child.once('close', (code, killed) => {
      settle();
      if (signal?.aborted) reject(signal.reason);
      else if (code !== 0) reject(new Error(`${basename(binary)} ${argv[0]} failed (${code ?? killed})`));
      else resolve(stdout);
    });
  });
}

/**
 * run.mjs adds its matcher preload to NODE_OPTIONS for e2e's own processes. The stack's
 * commands, its guard and TI528 get the caller's value back, as the app does (e2e.config.ts).
 */
function callerEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const { E2E_APP_NODE_OPTIONS: options, E2E_APP_NODE_OPTIONS_PRESENT: present, NODE_OPTIONS, ...rest } = env;
  if (present === undefined) return env;
  return present === '1' ? { ...rest, NODE_OPTIONS: options } : rest;
}

/**
 * The detached guard (backend-stack-guard.mjs) that destroys this stack and removes its
 * workdir when `release` ends its stdin, or when this process dies without releasing.
 * It resolves once the guard listens, so no stack ever starts unguarded.
 */
async function stackGuard(root: string, cli: string, workdir: string, destroyOption: string, env: NodeJS.ProcessEnv) {
  const guard = spawn(process.execPath, [fileURLToPath(new URL('./backend-stack-guard.mjs', import.meta.url)), cli, workdir, destroyOption],
    { cwd: root, env, detached: true, stdio: ['pipe', 'pipe', 'inherit'] });
  let running = true;
  const exited = new Promise<number | null>(resolve => {
    guard.once('error', () => { running = false; resolve(null); });
    guard.once('close', code => { running = false; resolve(code); });
  });
  guard.stdin!.on('error', () => undefined);
  let timer: NodeJS.Timeout | undefined;
  const ready = await Promise.race([
    new Promise<boolean>(resolve => {
      let said = '';
      guard.stdout!.setEncoding('utf8').on('data', chunk => { said += chunk; if (said.includes('ready\n')) resolve(true); });
    }),
    exited.then(() => false),
    new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(false), 10_000); }),
  ]);
  clearTimeout(timer);
  if (!ready) {
    guard.kill('SIGKILL');
    throw new Error('The backend stack guard did not start: no stack was started');
  }
  guard.stdout!.destroy();
  // The guard never keeps this process alive; releasing waits for it explicitly.
  guard.unref();
  (guard.stdin as unknown as { unref?: () => void }).unref?.();
  return {
    send: (line: string) => { if (running) guard.stdin!.write(`${line}\n`); },
    /** Ends the guard's stdin and waits for its destroy; throws if it had died or did not destroy cleanly. */
    release: async () => {
      if (!running) throw new Error(`The backend stack guard exited early (${await exited})`);
      guard.ref();
      guard.stdin!.end();
      const code = await exited;
      if (code !== 0) throw new Error(`The backend stack guard did not destroy cleanly (exit ${code})`);
    },
  };
}

type Mail = { ID: string; To: { Address: string }[]; HTML?: string };

async function mailJson<T>(origin: string, path: string): Promise<T> {
  const response = await fetch(new URL(path, origin), { redirect: 'error', signal: AbortSignal.timeout(3000) });
  if (!response.ok) throw new Error(`Local mailbox returned HTTP ${response.status}`);
  return response.json() as Promise<T>;
}

/** The one recovery link this stack's Auth mailed to `recipient`, pointing back at `appOrigin`. */
async function recoveryLink(mailOrigin: string, backendOrigin: string, recipient: string, appOrigin: string) {
  const search = new URL('/api/v1/search', mailOrigin);
  search.searchParams.set('query', `to:${recipient}`);
  const deadline = Date.now() + 20_000;
  do {
    // The fixture creates a fresh account. Any matching message belongs to this attempt.
    const { messages } = await mailJson<{ messages: Mail[] }>(mailOrigin, search.pathname + search.search);
    const matches = (messages ?? []).filter(message => message.To.some(to => to.Address === recipient));
    if (matches.length > 1) throw new Error('The local mailbox received more than one recovery email');
    if (matches.length === 1) {
      const id = matches[0].ID;
      if (!/^[\w-]+$/.test(id)) throw new Error('Invalid local message ID');
      const message = await mailJson<Mail & { HTML: string }>(mailOrigin, `/api/v1/message/${id}`);
      if (!message.To.some(to => to.Address === recipient)) throw new Error('Unexpected recovery recipient');
      const links = Array.from(message.HTML.matchAll(/href=["']([^"']+)["']/gi), match =>
        URL.parse(match[1].replaceAll('&amp;', '&')));
      const valid = links.filter(link => {
        if (!link || link.origin !== backendOrigin || link.pathname !== '/auth/v1/verify' ||
          link.username || link.password || link.hash || link.searchParams.get('type') !== 'recovery' ||
          !link.searchParams.get('token')) return false;
        const callback = URL.parse(link.searchParams.get('redirect_to') ?? '');
        return callback?.origin === appOrigin && callback.pathname === '/auth/reset-password';
      });
      if (valid.length !== 1 || !valid[0]) throw new Error('Expected one recovery link to this local app');
      return valid[0].href;
    }
    await delay(250);
  } while (Date.now() < deadline);
  throw new Error('No recovery email reached the local mailbox');
}

/**
 * How this run's journeys ended, for TI528: `green` when at least one passed and none
 * failed, `red` when one failed or the run errored, stopped or was interrupted (the run
 * fails anyway), `empty` when no journey passed or failed (an `e2e mcp` session, say).
 */
function journeyGate() {
  let passed = 0;
  let red = false;
  const reporter: Reporter = {
    name: 'backend-ti528-gate',
    onEvent(event) {
      if (event.type === 'test-finished') {
        if (event.result.status === 'passed') passed++;
        else if (event.result.status !== 'skipped') red = true;
      } else if (event.type === 'run-error' || event.type === 'run-interrupted' || event.type === 'run-stopped') red = true;
    },
  };
  return { reporter, outcome: () => red ? 'red' as const : passed > 0 ? 'green' as const : 'empty' as const };
}

/**
 * The owned disposable Supabase stack of the backend product, as a TesterArmy service:
 * `e2e run`, `e2e explore`, `e2e mcp` and `openHost` start it before the app and destroy
 * it after. With `qualifyTi528`, the TI528 database cases run on the same stack once every
 * journey passed (`reporter` tells the service), before it is destroyed. `root` is the
 * repository whose Supabase configuration, migrations and scripts it uses.
 */
export function backendStack({ mail, qualifyTi528 }: { mail: boolean; qualifyTi528: boolean }, root = repoRoot) {
  const gate = qualifyTi528 ? journeyGate() : undefined;
  const service = defineService({
    // Measured on Apple silicon (CLI 3.4.0): 5 s to start and seed with cached artifacts,
    // 14 s with an empty CLI home (793 MB downloaded), under 1 s to destroy, about 11 s for
    // the TI528 cases (7 s of them postgrest-js retry backoff). Startup leaves room for a slow download; stopping, for an interrupted
    // `stack start` to end (up to 20 s) before the destroy, and for a cold Jest.
    startupTimeout: 180_000,
    shutdownTimeout: qualifyTi528 ? 180_000 : 60_000,
    async *start({ signal }) {
      const ownEnv = callerEnv(process.env);
      const cli = supabaseCli(root, ownEnv);
      const env = supabaseCliEnv(root, ownEnv);
      const source = readFileSync(join(root, 'supabase/config.toml'), 'utf8');
      if (mail) assertNoExternalSmtpConfig(source);
      const destroyOption = supabaseDestroyOption((await run(cli, ['--version'], { cwd: root, env, signal, capture: true })).trim());
      mkdirSync(env.SUPABASE_HOME, { recursive: true, mode: 0o700 });
      const workdir = mkdtempSync(join(tmpdir(), 'noctalia-backend-e2e-'));
      let guard: Awaited<ReturnType<typeof stackGuard>>;
      try { guard = await stackGuard(root, cli, workdir, destroyOption, env); }
      catch (error) { rmSync(workdir, { recursive: true, force: true }); throw error; }
      let starting = false;
      let stackId: string | undefined;
      let failure: unknown;
      let cleanup: Error | undefined;
      try {
        const target = join(workdir, 'supabase');
        mkdirSync(target, { mode: 0o700 });
        prepareLocalMigrations(join(root, 'supabase/migrations'), join(target, 'migrations'));
        let config = source.replace(/^project_id\s*=.*$/m, `project_id = "noctalia-backend-e2e-disposable-${randomUUID().slice(0, 8)}"`)
          .replace('sql_paths = ["./seed.sql"]', 'sql_paths = []')
          .replaceAll('127.0.0.1:3000', '127.0.0.1:8085')
          // The native stack assigns its own loopback ports; a fixed port is never kept.
          .replace(/^\s*(?:port|shadow_port|inspector_port|smtp_port|pop3_port|vector_port)\s*=.*$/gm, '')
          .replace(/^\s*stack\s*=.*$/gm, '');
        if (mail) config = config.replace(/^additional_redirect_urls\s*=.*$/m,
          'additional_redirect_urls = ["http://127.0.0.1:8085/auth/reset-password"]');
        if (!/^\[experimental\]\s*$/m.test(config)) throw new Error('supabase/config.toml needs an [experimental] table');
        writeFileSync(join(target, 'config.toml'), config.replace(/^\[experimental\]\s*$/m, '[experimental]\nstack = true'), { mode: 0o600 });

        let output: string;
        try {
          output = await run(cli, ['stack', 'start', '--workdir', workdir, '--runtime', 'native',
            '--exclude', mail ? 'realtime,functions,studio,analytics,pooler' : 'realtime,functions,studio,mail,analytics,pooler',
            '--eager', '--output-format', 'json'], { cwd: root, env, signal, capture: true, onSpawn: child => { starting = true; guard.send(`start ${child.pid}`); } });
        } finally { guard.send('started'); }
        const status: BackendStatus = normalizeStackStatus(JSON.parse(output), { mail });
        if (status.LOCAL_E2E_STACK.runtime !== 'native') throw new Error('Unexpected local stack runtime');
        stackId = status.LOCAL_E2E_STACK.id;
        guard.send(`stack ${stackId}`);
        const url = assertBackendTarget(status);
        assertNoActiveCronJobs(JSON.parse(await run(cli, ['db', 'query', '--workdir', workdir,
          'select count(*) as active_jobs from cron.job where active', '--output-format', 'json'], { cwd: root, env, signal, capture: true })));
        // The local-only SQL behind « Nouvel invité » (tools/dev-local/guest-reset.sql), never a
        // migration: the guest journey resets its device on this disposable stack as on dev:local.
        // `db query` takes one command per call, so the statements are split on their marker lines.
        const guestReset = readFileSync(join(root, 'tools/dev-local/guest-reset.sql'), 'utf8');
        for (const [index, statement] of guestReset.split(/^-- statement$/m).entries()) {
          const file = join(workdir, `guest-reset-${index}.sql`);
          writeFileSync(file, statement, { mode: 0o600 });
          try { await run(cli, ['db', 'query', '--workdir', workdir, '--file', file], { cwd: root, env, signal, capture: true }); }
          finally { rmSync(file, { force: true }); }
        }
        // The fixtures start their local APIs with --cached-only: fill Deno's cache first, so a
        // fresh machine runs the suite without a prior Deno check.
        for (const api of ['tools/e2e/test-support/native-recovery-api.ts', 'tools/dev-local/api-server.ts'])
          await run('deno', ['cache', '--no-config', api], { cwd: root, env: ownEnv, signal });

        // Child processes (the recovery and Apple APIs, the TI528 cases) read this private copy.
        const statusFile = join(workdir, 'status.json');
        writeFileSync(statusFile, JSON.stringify(status), { mode: 0o600 });
        const profile = join(workdir, 'expo.env');
        const publicEnv = {
          EXPO_PUBLIC_MOCK_MODE: 'false',
          // Real recovery journeys opt into queued analysis on the owned local stack.
          // Browser functions remain blocked unless their dedicated fixture forwards them.
          EXPO_PUBLIC_ANALYSIS_JOBS_ENABLED: 'true',
          EXPO_PUBLIC_SUPABASE_URL: url.origin,
          EXPO_PUBLIC_SUPABASE_ANON_KEY: status.ANON_KEY,
          EXPO_PUBLIC_API_URL: `${url.origin}/functions/v1/api`,
          EXPO_PUBLIC_REVENUECAT_WEB_KEY: '',
          EXPO_PUBLIC_REVENUECAT_ANDROID_KEY: '',
          EXPO_PUBLIC_REVENUECAT_IOS_KEY: '',
          EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: '',
          EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID: '',
          EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: '',
          // Cloudflare's documented always-pass test site key, so web guests can ask for a session.
          // The browser never reaches Cloudflare: only the guest fixture answers the widget script.
          EXPO_PUBLIC_TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
        };
        writeFileSync(profile, Object.entries(publicEnv).map(([key, value]) => `${key}=${value}`).join('\n') + '\n', { mode: 0o600 });
        const mailOrigin = mail ? assertBackendMailTarget(status).origin : null;

        // Data and one mailbox helper: nothing here lets a test stop or reset the stack.
        yield {
          origin: url.origin,
          status,
          statusFile,
          profile,
          mailOrigin,
          /** The recovery link mailed to `recipient` (with E2E_BACKEND_MAIL=1), polled in Mailpit for 20 s. */
          recoveryLink: (recipient: string, appOrigin: string) => {
            if (!mailOrigin) throw new Error('Start the owned mailbox with E2E_BACKEND_MAIL=1 (npm run test:e2e:backend -- --mail)');
            return recoveryLink(mailOrigin, url.origin, recipient, appOrigin);
          },
        };

        const outcome = gate?.outcome();
        if (gate && (outcome === 'red' || signal.aborted)) {
          // The failed or interrupted run already fails: TI528 adds nothing to it.
          console.error('[backend] TI528 qualification skipped: the journeys did not all pass.');
        } else if (outcome === 'empty') {
          throw new Error('TI528 did not run: E2E_BACKEND_QUALIFY_TI528=1 needs at least one passed journey and none failed');
        } else if (gate) {
          await run(process.execPath, ['--run', 'db:qualify:local'], { cwd: root, env: { ...ownEnv, TI528_LOCAL_STATUS: statusFile }, signal });
        }
      } catch (error) {
        failure = error;
      } finally {
        // Destroying the stack never depends on `signal`: a forced stop still waits for it.
        try { await guard.release(); }
        catch (guardError) {
          // A guard that died or could not destroy: this process destroys what it started.
          const reason = (guardError as Error).message;
          try {
            if (starting) await run(cli, ['stack', 'destroy', '--workdir', workdir, ...(stackId ? [destroyOption, stackId] : []), '--yes'],
              { cwd: root, env, capture: true });
            console.error(`[backend] ${reason}; destroyed local stack ${stackId ?? '(unidentified)'} from the service`);
          } catch (destroyError) {
            cleanup = new Error(`${reason}; destroying local stack ${stackId ?? '(unidentified)'} failed too (${(destroyError as Error).message}): check \`supabase stack list\``);
          } finally { rmSync(workdir, { recursive: true, force: true }); }
        }
      }
      if (failure !== undefined) {
        if (cleanup) console.error(`[backend] ${cleanup.message}`);
        throw failure;
      }
      if (cleanup) throw cleanup;
    },
  });
  return { service, reporter: gate?.reporter };
}

/** The backend service's values as tests and the app's `env` function receive them. */
export type BackendStack = ServiceValue<ReturnType<typeof backendStack>['service'] extends Service<infer Value> ? Value : never>;
