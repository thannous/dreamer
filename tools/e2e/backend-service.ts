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
 * The detached guard (backend-stack-guard.mjs) that destroys this stack and removes its
 * workdir when `release` ends its stdin, or when this process dies without releasing.
 */
function stackGuard(root: string, cli: string, workdir: string, destroyOption: string, env: NodeJS.ProcessEnv) {
  const guard = spawn(process.execPath, [fileURLToPath(new URL('./backend-stack-guard.mjs', import.meta.url)), cli, workdir, destroyOption],
    { cwd: root, env, detached: true, stdio: ['pipe', 'ignore', 'inherit'] });
  const exited = new Promise<number | null>(resolve => {
    guard.once('error', () => resolve(null));
    guard.once('close', code => resolve(code));
  });
  guard.stdin!.on('error', () => undefined);
  // The guard never keeps this process alive; releasing waits for it explicitly.
  guard.unref();
  (guard.stdin as unknown as { unref?: () => void }).unref?.();
  return {
    send: (line: string) => { guard.stdin!.write(`${line}\n`); },
    release: async () => {
      guard.ref();
      guard.stdin!.end();
      const code = await exited;
      if (code !== 0) throw new Error(`The disposable backend stack was not destroyed cleanly (guard exit ${code}); check \`supabase stack list\``);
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

/** Whether every journey of this run passed: the TI528 cases run only after a green campaign. */
function journeyGate() {
  let passed = 0;
  let failed = false;
  const reporter: Reporter = {
    name: 'backend-ti528-gate',
    onEvent(event) {
      if (event.type === 'test-finished') {
        if (event.result.status === 'passed') passed++;
        else if (event.result.status !== 'skipped') failed = true;
      } else if (event.type === 'run-error' || event.type === 'run-interrupted' || event.type === 'run-stopped') failed = true;
    },
  };
  return { reporter, green: () => passed > 0 && !failed };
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
    // 14 s with an empty CLI home (793 MB downloaded), under 1 s to destroy, 4 s for the
    // TI528 cases. Startup leaves room for a slow download; stopping, for an interrupted
    // `stack start` to end (up to 20 s) before the destroy, and for a cold Jest.
    startupTimeout: 180_000,
    shutdownTimeout: qualifyTi528 ? 180_000 : 60_000,
    async *start({ signal }) {
      const cli = supabaseCli(root, process.env);
      const env = supabaseCliEnv(root, process.env);
      const source = readFileSync(join(root, 'supabase/config.toml'), 'utf8');
      if (mail) assertNoExternalSmtpConfig(source);
      const destroyOption = supabaseDestroyOption((await run(cli, ['--version'], { cwd: root, env, signal, capture: true })).trim());
      mkdirSync(env.SUPABASE_HOME, { recursive: true, mode: 0o700 });
      const workdir = mkdtempSync(join(tmpdir(), 'noctalia-backend-e2e-'));
      let guard: ReturnType<typeof stackGuard>;
      try { guard = stackGuard(root, cli, workdir, destroyOption, env); }
      catch (error) { rmSync(workdir, { recursive: true, force: true }); throw error; }
      let failure: unknown;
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
            '--eager', '--output-format', 'json'], { cwd: root, env, signal, capture: true, onSpawn: child => guard.send(`start ${child.pid}`) });
        } finally { guard.send('started'); }
        const status: BackendStatus = normalizeStackStatus(JSON.parse(output), { mail });
        if (status.LOCAL_E2E_STACK.runtime !== 'native') throw new Error('Unexpected local stack runtime');
        guard.send(`stack ${status.LOCAL_E2E_STACK.id}`);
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
          await run('deno', ['cache', '--no-config', api], { cwd: root, signal });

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

        if (gate && (!gate.green() || signal.aborted)) {
          console.error('[backend] TI528 qualification skipped: the journeys did not all pass.');
        } else if (gate) {
          await run(process.execPath, ['--run', 'db:qualify:local'], { cwd: root, env: { ...process.env, TI528_LOCAL_STATUS: statusFile }, signal });
        }
      } catch (error) {
        failure = error;
      } finally {
        // Destroying the stack never depends on `signal`: a forced stop still waits for it.
        try { await guard.release(); }
        catch (cleanup) {
          if (failure === undefined) throw cleanup;
          console.error(`[backend] ${(cleanup as Error).message}`);
        }
      }
      if (failure !== undefined) throw failure;
    },
  });
  return { service, reporter: gate?.reporter };
}

/** The backend service's values as tests and the app's `env` function receive them. */
export type BackendStack = ServiceValue<ReturnType<typeof backendStack>['service'] extends Service<infer Value> ? Value : never>;
