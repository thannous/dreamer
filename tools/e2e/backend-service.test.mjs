import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { backendStack } from './backend-service.ts';

// The real service against a fake Supabase CLI (E2E_SUPABASE_CLI) and a fixture repository:
// a real stack cannot be made to fail at each step, and a leaked one costs a machine's ports.
const STACK = 'a'.repeat(64);
const FAKE_CLI = `#!/usr/bin/env node
const fs = require('node:fs');
const argv = process.argv.slice(2);
const entry = { argv, pid: process.pid };
if (argv.includes('--file')) entry.sql = fs.readFileSync(argv[argv.indexOf('--file') + 1], 'utf8');
if (argv[0] === 'stack' && argv[1] === 'start') entry.config = fs.readFileSync(argv[argv.indexOf('--workdir') + 1] + '/supabase/config.toml', 'utf8');
fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify(entry) + '\\n');
const mode = process.env.FAKE_MODE ?? '';
if (argv[0] === '--version') console.log('3.4.0');
else if (argv[0] === 'stack' && argv[1] === 'start') {
  if (mode === 'start-hangs') setInterval(() => {}, 1000);
  else console.log(JSON.stringify({ id: '${STACK}', runtime: 'native', env: {
    API_URL: 'http://127.0.0.1:20710', DB_URL: 'postgresql://postgres:postgres@127.0.0.1:32102/postgres',
    ANON_KEY: 'synthetic-public-key', SERVICE_ROLE_KEY: 'synthetic-private-key' },
    endpoints: { api: { address: '127.0.0.1' } } }));
} else if (argv[0] === 'db' && !argv.includes('--file')) console.log(JSON.stringify({ rows: [{ active_jobs: mode === 'cron-active' ? 1 : 0 }] }));
`;

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'noctalia-backend-service-test-'));
  const root = join(dir, 'repo');
  const bin = join(dir, 'bin');
  for (const path of [join(root, 'supabase/migrations'), join(root, 'tools/dev-local'), bin]) mkdirSync(path, { recursive: true });
  writeFileSync(join(root, 'supabase/config.toml'), 'project_id = "fixture"\n[api]\nport = 54321\n[db]\nport = 54322\nsql_paths = ["./seed.sql"]\n[experimental]\nstack = true\n');
  writeFileSync(join(root, 'supabase/migrations/0001_fixture.sql'), 'select 1;\n');
  writeFileSync(join(root, 'tools/dev-local/guest-reset.sql'), 'create function a();\n-- statement\nrevoke a;\n');
  writeFileSync(join(root, 'package.json'), JSON.stringify({ scripts: { 'db:qualify:local': 'node qualify.cjs' } }));
  // The TI528 stand-in records the status it was given and the stack's state at that moment.
  writeFileSync(join(root, 'qualify.cjs'), `const fs = require('node:fs');
fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify({ qualified: JSON.parse(fs.readFileSync(process.env.TI528_LOCAL_STATUS, 'utf8')) }) + '\\n');
process.exitCode = Number(process.env.FAKE_TI528_EXIT ?? 0);\n`);
  const cli = join(bin, 'supabase');
  writeFileSync(cli, FAKE_CLI);
  writeFileSync(join(bin, 'deno'), `#!/bin/sh\necho "{\\"argv\\":[\\"deno\\",\\"$1\\",\\"$2\\",\\"$3\\"]}" >> "$FAKE_LOG"\n`);
  chmodSync(cli, 0o755);
  chmodSync(join(bin, 'deno'), 0o755);
  const log = join(dir, 'calls.jsonl');
  writeFileSync(log, '');
  const saved = Object.fromEntries(['E2E_SUPABASE_CLI', 'E2E_SUPABASE_HOME', 'FAKE_LOG', 'FAKE_MODE', 'FAKE_TI528_EXIT', 'PATH']
    .map(key => [key, process.env[key]]));
  Object.assign(process.env, { E2E_SUPABASE_CLI: cli, E2E_SUPABASE_HOME: join(dir, 'home'), FAKE_LOG: log,
    PATH: `${bin}${delimiter}${process.env.PATH}` });
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
    rmSync(dir, { recursive: true, force: true });
  });
  const calls = () => readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
  const command = (entry, ...words) => words.every((word, index) => entry.argv?.[index] === word);
  const workdir = () => {
    const start = calls().find(entry => command(entry, 'stack', 'start'));
    return start.argv[start.argv.indexOf('--workdir') + 1];
  };
  return { root, calls, command, workdir };
}

async function until(condition, what, ms = 10_000) {
  for (const deadline = Date.now() + ms; Date.now() < deadline; await delay(50)) if (condition()) return;
  assert.fail(`Timed out waiting for ${what}`);
}

test('a stopped service destroyed only its own stack and removed its private workdir', { timeout: 30_000 }, async t => {
  const { root, calls, command, workdir } = fixture(t);
  const generator = backendStack({ mail: false, qualifyTi528: false }, root).service.start({ signal: new AbortController().signal });
  const { value } = await generator.next();
  assert.equal(value.origin, 'http://127.0.0.1:20710');
  assert.deepEqual(JSON.parse(readFileSync(value.statusFile, 'utf8')).LOCAL_E2E_STACK, { id: STACK, runtime: 'native' });
  assert.match(readFileSync(value.profile, 'utf8'), /^EXPO_PUBLIC_SUPABASE_URL=http:\/\/127\.0\.0\.1:20710$/m);
  assert.equal(calls().some(entry => command(entry, 'stack', 'destroy')), false);
  assert.equal((await generator.next()).done, true);
  const destroys = calls().filter(entry => command(entry, 'stack', 'destroy'));
  assert.deepEqual(destroys.map(entry => entry.argv), [['stack', 'destroy', '--workdir', workdir(), '--stack', STACK, '--yes']]);
  assert.equal(existsSync(workdir()), false);
});

test('the disposable config and seeding run before the yield: native runtime, no fixed port, guest reset one statement at a time, Deno cache', { timeout: 30_000 }, async t => {
  const { root, calls, command } = fixture(t);
  const generator = backendStack({ mail: false, qualifyTi528: false }, root).service.start({ signal: new AbortController().signal });
  await generator.next();
  try {
    const start = calls().find(entry => command(entry, 'stack', 'start'));
    assert.deepEqual(start.argv.slice(start.argv.indexOf('--runtime'), start.argv.indexOf('--runtime') + 2), ['--runtime', 'native']);
    assert.match(start.argv[start.argv.indexOf('--exclude') + 1], /(^|,)mail(,|$)/);
    assert.equal((start.config.match(/^stack = true$/gm) ?? []).length, 1);
    assert.doesNotMatch(start.config, /^\s*port\s*=/m);
    assert.doesNotMatch(start.config, /project_id = "fixture"/);
    assert.deepEqual(calls().filter(entry => entry.sql !== undefined).map(entry => entry.sql.trim()), ['create function a();', 'revoke a;']);
    assert.deepEqual(calls().filter(entry => entry.argv?.[0] === 'deno').map(entry => entry.argv[3]),
      ['tools/e2e/test-support/native-recovery-api.ts', 'tools/dev-local/api-server.ts']);
  } finally { await generator.next(); }
});

test('a failure after stack start destroys the stack and removes the workdir before the error surfaces', { timeout: 30_000 }, async t => {
  const { root, calls, command, workdir } = fixture(t);
  process.env.FAKE_MODE = 'cron-active';
  const generator = backendStack({ mail: false, qualifyTi528: false }, root).service.start({ signal: new AbortController().signal });
  await assert.rejects(generator.next(), /zero active cron jobs/);
  assert.deepEqual(calls().filter(entry => command(entry, 'stack', 'destroy')).map(entry => entry.argv.at(-2)), [STACK]);
  assert.equal(existsSync(workdir()), false);
});

test('an abort during stack start stops it, destroys what it started and removes the workdir', { timeout: 30_000 }, async t => {
  const { root, calls, command, workdir } = fixture(t);
  process.env.FAKE_MODE = 'start-hangs';
  const controller = new AbortController();
  const startup = backendStack({ mail: false, qualifyTi528: false }, root).service.start({ signal: controller.signal }).next();
  await until(() => calls().some(entry => command(entry, 'stack', 'start')), 'stack start');
  const start = calls().find(entry => command(entry, 'stack', 'start'));
  t.after(() => { try { process.kill(start.pid, 'SIGKILL'); } catch { /* already stopped */ } });
  controller.abort();
  await assert.rejects(startup, { name: 'AbortError' });
  assert.throws(() => process.kill(start.pid, 0), { code: 'ESRCH' });
  // The stack was never identified: its own workdir names it, never another stack.
  assert.deepEqual(calls().filter(entry => command(entry, 'stack', 'destroy')).map(entry => entry.argv),
    [['stack', 'destroy', '--workdir', workdir(), '--yes']]);
  assert.equal(existsSync(workdir()), false);
});

test('a process that dies holding the service still leaves no stack or workdir behind', { skip: process.platform === 'win32', timeout: 30_000 }, async t => {
  const { root, calls, command, workdir } = fixture(t);
  const owner = spawn(process.execPath, ['--input-type=module', '-e', `
    const { backendStack } = await import(${JSON.stringify(new URL('./backend-service.ts', import.meta.url).href)});
    await backendStack({ mail: false, qualifyTi528: false }, ${JSON.stringify(root)}).service.start({ signal: new AbortController().signal }).next();
    console.log('READY');
    setInterval(() => {}, 1000);
  `], { env: process.env, stdio: ['ignore', 'pipe', 'inherit'] });
  t.after(() => owner.kill('SIGKILL'));
  await new Promise((resolve, reject) => {
    owner.stdout.on('data', chunk => { if (String(chunk).includes('READY')) resolve(); });
    owner.once('exit', () => reject(new Error('The owner exited before the stack was ready')));
  });
  assert.equal(calls().some(entry => command(entry, 'stack', 'destroy')), false);
  owner.kill('SIGKILL');
  await until(() => calls().some(entry => command(entry, 'stack', 'destroy')) && !existsSync(workdir()), 'the guard to destroy');
  assert.deepEqual(calls().filter(entry => command(entry, 'stack', 'destroy')).map(entry => entry.argv.at(-2)), [STACK]);
});

const green = { type: 'test-finished', result: { status: 'passed' } };
test('TI528 runs after green journeys on this stack, before it is destroyed', { timeout: 30_000 }, async t => {
  const { root, calls, command } = fixture(t);
  const { service, reporter } = backendStack({ mail: false, qualifyTi528: true }, root);
  const generator = service.start({ signal: new AbortController().signal });
  const { value } = await generator.next();
  reporter.onEvent(green);
  reporter.onEvent({ type: 'test-finished', result: { status: 'skipped' } });
  await generator.next();
  const qualified = calls().findIndex(entry => entry.qualified);
  assert.ok(qualified >= 0, 'TI528 ran');
  assert.deepEqual(calls()[qualified].qualified, value.status);
  assert.ok(calls().findIndex(entry => command(entry, 'stack', 'destroy')) > qualified);
});

test('TI528 is skipped when a journey failed, and the stack is still destroyed', { timeout: 30_000 }, async t => {
  const { root, calls, command } = fixture(t);
  const { service, reporter } = backendStack({ mail: false, qualifyTi528: true }, root);
  const generator = service.start({ signal: new AbortController().signal });
  await generator.next();
  reporter.onEvent(green);
  reporter.onEvent({ type: 'test-finished', result: { status: 'failed' } });
  await generator.next();
  assert.equal(calls().some(entry => entry.qualified), false);
  assert.equal(calls().filter(entry => command(entry, 'stack', 'destroy')).length, 1);
});

test('a failed TI528 fails the stop after destroying this stack', { timeout: 30_000 }, async t => {
  const { root, calls, command, workdir } = fixture(t);
  process.env.FAKE_TI528_EXIT = '23';
  const { service, reporter } = backendStack({ mail: false, qualifyTi528: true }, root);
  const generator = service.start({ signal: new AbortController().signal });
  await generator.next();
  reporter.onEvent(green);
  await assert.rejects(generator.next(), /node --run failed/);
  assert.deepEqual(calls().filter(entry => command(entry, 'stack', 'destroy')).map(entry => entry.argv.at(-2)), [STACK]);
  assert.equal(existsSync(workdir()), false);
});
