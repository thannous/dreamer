'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { assertBackendTarget, assertNoActiveCronJobs, assertNoExternalSmtpConfig, countLocalMigrationFixtures, normalizeStackStatus, prepareLocalMigrations,
  supabaseCliEnv, supabaseDestroyOption } = require('./backend-e2e-local.cjs');

const local = () => ({
  API_URL: 'http://127.0.0.1:20710', DB_URL: 'postgresql://postgres:postgres@127.0.0.1:32102/postgres',
  ANON_KEY: 'synthetic-public-key', SERVICE_ROLE_KEY: 'synthetic-private-key',
  LOCAL_E2E_STACK: { id: 'a'.repeat(64), runtime: 'native' },
});

// Exercising these mistakes against a real hosted backend would violate the local-only boundary.
test('hosted, ambiguous and unidentified targets fail before any privileged client is created', () => {
  for (const API_URL of ['https://example.supabase.co', 'http://127.0.0.1.example.test:20710',
    'https://127.0.0.1:20710', 'http://localhost:20710', 'http://127.0.0.1:20710/path',
    'http://127.0.0.1:20710?target=remote', 'http://127.0.0.1:8085']) {
    assert.throws(() => assertBackendTarget({ ...local(), API_URL }));
  }
  assert.throws(() => assertBackendTarget({ ...local(), LOCAL_E2E_STACK: undefined }));
  assert.throws(() => assertBackendTarget({ ...local(), LOCAL_E2E_STACK: { id: 'unknown', runtime: 'native' } }));
  assert.throws(() => assertBackendTarget({ ...local(), SERVICE_ROLE_KEY: '' }));
  assert.throws(() => assertBackendTarget({ ...local(), DB_URL: 'postgresql://postgres:postgres@example.test:32102/postgres' }));
});

test('cron safety requires exactly one verified zero count in either CLI output format', () => {
  for (const count of [0, '0']) {
    const rows = [{ active_jobs: count }];
    assertNoActiveCronJobs(rows);
    assertNoActiveCronJobs({ rows });
  }
  for (const rows of [[], [{}], [{ active_jobs: 1 }], [{ active_jobs: null }], [{ active_jobs: false }],
    [{ active_jobs: 0 }, { active_jobs: 1 }]]) {
    assert.throws(() => assertNoActiveCronJobs(rows));
    assert.throws(() => assertNoActiveCronJobs({ rows }));
  }
  assert.throws(() => assertNoActiveCronJobs({}));
});

test('a runtime exposing a non-loopback service cannot qualify as a local-only stack', () => {
  assert.throws(() => normalizeStackStatus({ id: 'a'.repeat(64), runtime: 'native', env: local(),
    endpoints: { 'database.sql': { address: '0.0.0.0' } } }));
});

test('the mail profile only accepts the mailbox advertised by the owned local stack', () => {
  const payload = {
    id: 'a'.repeat(64),
    runtime: 'native',
    env: { ...local(), MAILPIT_URL: 'http://127.0.0.1:23112' },
    endpoints: { 'mailpit.http': { address: '127.0.0.1', port: 23112, protocol: 'http' } },
  };
  assert.equal(normalizeStackStatus(payload, { mail: true }).MAILPIT_URL, payload.env.MAILPIT_URL);
  assert.equal(normalizeStackStatus(payload).MAILPIT_URL, undefined);
  assert.throws(() => normalizeStackStatus({ ...payload, endpoints: {} }, { mail: true }));
  for (const MAILPIT_URL of [local().API_URL, 'https://mail.example.test:23112', 'http://127.0.0.1:23112/path']) {
    assert.throws(() => normalizeStackStatus({ ...payload, env: { ...payload.env, MAILPIT_URL } }, { mail: true }));
  }
});

test('the mail profile refuses external SMTP settings before the local stack starts', () => {
  assert.doesNotThrow(() => assertNoExternalSmtpConfig('[local_smtp]\nenabled = true'));
  assert.doesNotThrow(() => assertNoExternalSmtpConfig('[auth.email.smtp]\nenabled = false'));
  for (const config of [
    '[auth.email.smtp]\nhost = "smtp.example.test"',
    'auth.email.smtp = {enabled = true}',
    '[auth."email".smtp]\nenabled = true',
    '[auth.hook.send_email]\nenabled = true',
    '[auth.email.smtp',
  ]) assert.throws(() => assertNoExternalSmtpConfig(config));
});

// The UI suite cannot safely prove that an unattended scheduler never calls production.
test('fixture replay neutralizes external URLs and disables schedules without editing source migrations', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'noctalia-local-migrations-test-'));
  try {
    const source = path.join(dir, 'source');
    const target = path.join(dir, 'target');
    fs.mkdirSync(source);
    const sql = "select cron.schedule('remote', '0 3 * * *', $$select net.http_post(url := 'https://example.test/production')$$);\n";
    fs.writeFileSync(path.join(source, 'migration.sql'), sql);
    assert.deepEqual(countLocalMigrationFixtures(source), { neutralizedUrls: 1, disabledSchedules: 1 });
    assert.deepEqual(prepareLocalMigrations(source, target), { neutralizedUrls: 1, disabledSchedules: 1 });
    assert.equal(fs.readFileSync(path.join(source, 'migration.sql'), 'utf8'), sql);
    const fixture = fs.readFileSync(path.join(target, 'migration.sql'), 'utf8');
    assert.equal(fixture.includes('https://example.test'), false);
    assert.match(fixture, /http:\/\/127\.0\.0\.1:9\/local-e2e-disabled/);
    assert.match(fixture, /cron\.alter_job\(job_id := jobid, active := false\)/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the CLI never inherits a SUPABASE_* target, except the documented native database user', () => {
  const env = supabaseCliEnv('/repo', { PATH: '/bin', SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ACCESS_TOKEN: 'token',
    SUPABASE_NATIVE_POSTGRES_USER: 'postgres' });
  assert.equal(env.SUPABASE_URL, undefined);
  assert.equal(env.SUPABASE_ACCESS_TOKEN, undefined);
  assert.equal(env.SUPABASE_NATIVE_POSTGRES_USER, 'postgres');
  assert.equal(env.SUPABASE_HOME, path.join('/repo', 'test-results/backend-e2e-cli-home'));
  assert.equal(env.PATH, '/bin');
});

test('a CLI older than the managed stack is refused; each major names one stack its own way', () => {
  for (const version of ['2.118.9', '1.200.0', 'unknown']) assert.throws(() => supabaseDestroyOption(version), /2\.119\.0 or later/);
  assert.equal(supabaseDestroyOption('2.119.0'), '--stack-id');
  assert.equal(supabaseDestroyOption('3.4.0'), '--stack');
});

// The wrapper only prepares the run: the backend service (tools/e2e/backend-service.ts,
// tested in backend-service.test.mjs) owns the stack.
async function runnerFixture(args, cliVersion = '3.4.0') {
  const { runInNewContext } = require('node:vm');
  const ownedRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'noctalia-backend-runner-test-'));
  const calls = [];
  let failure;
  try {
    fs.mkdirSync(path.join(ownedRoot, 'supabase/migrations'), { recursive: true });
    fs.writeFileSync(path.join(ownedRoot, 'supabase/migrations/0001.sql'),
      "select cron.schedule('remote', '0 3 * * *', $$select net.http_post(url := 'https://example.test/production')$$);\n");
    const spawnSync = (binary, argv, options) => {
      calls.push({ binary, argv: [...argv], env: options.env });
      return { status: 0, stdout: argv[0] === '--version' ? `${cliVersion}\n` : '' };
    };
    const fakeRequire = (name) => {
      if (name === 'node:child_process') return { spawnSync };
      if (name === './lib/backend-e2e-process.cjs') return {
        withOwnedProcess: action => action(async (binary, argv, options) => { calls.push({ binary, argv: [...argv], env: options.env }); }),
      };
      if (name === './lib/backend-e2e-local.cjs') return require('./backend-e2e-local.cjs');
      return require(name);
    };
    try {
      const entry = { exports: {} };
      runInNewContext(fs.readFileSync(path.join(__dirname, '../run-backend-e2e.cjs'), 'utf8'), {
        module: entry, require: fakeRequire, __dirname: path.join(ownedRoot, 'scripts'), console,
        process: { argv: [process.execPath, 'run-backend-e2e.cjs', ...args], execPath: process.execPath,
          platform: process.platform, env: { E2E_BACKEND_MAIL: '1', SUPABASE_URL: 'https://example.supabase.co' } },
      });
      await entry.exports();
    } catch (error) { failure = error; }
    const browser = calls.find(({ argv }) => argv[0] === 'tools/e2e/run.mjs');
    return { calls, failure, browser };
  } finally { fs.rmSync(ownedRoot, { recursive: true, force: true }); }
}

test('an ordinary run hands the browser journeys to the runner with the evidence it records, and no switch on', async () => {
  const result = await runnerFixture([]);
  assert.equal(result.failure, undefined);
  assert.deepEqual(result.browser.argv, ['tools/e2e/run.mjs', 'backend', 'web', 'run']);
  assert.equal(result.calls.filter(({ argv }) => argv[0] === 'tools/e2e/run.mjs').length, 1);
  assert.equal(result.calls.some(({ argv }) => argv[0] === 'stack'), false);
  // An E2E_BACKEND_MAIL left in the caller's shell does not start a mailbox the command did not ask for.
  assert.equal(result.browser.env.E2E_BACKEND_MAIL, '0');
  assert.equal(result.browser.env.E2E_BACKEND_QUALIFY_TI528, '0');
  assert.equal(result.browser.env.E2E_BACKEND_RUNTIME, 'native');
  assert.equal(result.browser.env.E2E_BACKEND_CLI_VERSION, '3.4.0');
  assert.deepEqual(JSON.parse(result.browser.env.E2E_BACKEND_MIGRATION_FIXTURES), { neutralizedUrls: 1, disabledSchedules: 1 });
  assert.equal(result.browser.env.E2E_BACKEND_RERUN, 'mise exec -- npm run test:e2e:backend');
  assert.equal(result.calls.find(({ argv }) => argv[0] === '--version').env.SUPABASE_URL, undefined);
});

test('--mail and --qualify-ti528 reach the service as its switches, and the rerun repeats them', async () => {
  const result = await runnerFixture(['--runtime', 'native', '--qualify-ti528', '--mail', '--tag', 'auth-mail']);
  assert.equal(result.failure, undefined);
  assert.deepEqual(result.browser.argv, ['tools/e2e/run.mjs', 'backend', 'web', 'run', '--tag', 'auth-mail']);
  assert.equal(result.browser.env.E2E_BACKEND_MAIL, '1');
  assert.equal(result.browser.env.E2E_BACKEND_QUALIFY_TI528, '1');
  assert.equal(result.browser.env.E2E_BACKEND_RERUN,
    "mise exec -- npm run test:e2e:backend -- '--runtime' 'native' '--qualify-ti528' '--mail' '--tag' 'auth-mail'");
});

test('a CLI below the managed stack floor is refused before the browser journeys start', async () => {
  const result = await runnerFixture([], '2.118.0');
  assert.match(result.failure?.message ?? '', /2\.119\.0 or later/);
  assert.equal(result.browser, undefined);
});

for (const runtime of ['docker', 'podman']) test(`--runtime ${runtime} is refused before starting a process`, async () => {
  const result = await runnerFixture(['--runtime', runtime]);
  assert.match(result.failure?.message ?? '', /accepts only native/);
  assert.equal(result.calls.length, 0);
});

test('--qualify-ti528 refuses --pass-with-no-tests, which would pass without running TI528', async () => {
  const result = await runnerFixture(['--qualify-ti528', '--tag', 'none', '--pass-with-no-tests']);
  assert.match(result.failure?.message ?? '', /cannot pass with no tests/);
  assert.equal(result.calls.length, 0);
});

// The supplied VM mode ran the CLI's default container stack in a VM; it is gone with Docker.
for (const args of [
  ['--prepare-only'],
  ['--status-file', '/unowned-status.json'],
  ['--runtime', 'native', '--qualify-ti528', '--prepare-only'],
  ['--qualify-ti528', '--status-file', '/unowned-status.json'],
]) test(`removed VM mode option in ${args.join(' ')} is refused before starting a process`, async () => {
  const result = await runnerFixture(args);
  assert.match(result.failure?.message ?? '', /removed with the Docker VM mode/);
  assert.equal(result.calls.length, 0);
});

test('the former VM port 56321 is no longer an accepted backend target', () => {
  // An otherwise valid identified stack: only the API port is wrong.
  assert.throws(() => assertBackendTarget({ ...local(), API_URL: 'http://127.0.0.1:56321' }),
    /requires an identified disposable loopback API/);
});
