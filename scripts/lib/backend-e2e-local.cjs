'use strict';
const fs = require('node:fs');
const path = require('node:path');

function assertBackendTarget(status) {
  const url = new URL(status.API_URL);
  const stack = status.LOCAL_E2E_STACK;
  const managed = stack && /^[a-f0-9]{64}$/.test(stack.id) && stack.runtime === 'native';
  const port = Number(url.port);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.username || url.password ||
      url.pathname !== '/' || url.search || url.hash ||
      // Only an identified native stack qualifies (the fixed-port supplied VM mode was removed).
      !managed || port < 20000 || port > 32767 ||
      typeof status.ANON_KEY !== 'string' || !status.ANON_KEY.trim() ||
      typeof status.SERVICE_ROLE_KEY !== 'string' || !status.SERVICE_ROLE_KEY.trim()) {
    throw new Error('Backend E2E requires an identified disposable loopback API, never a hosted backend');
  }
  const db = new URL(status.DB_URL);
  const dbPort = Number(db.port);
  if (db.protocol !== 'postgresql:' || db.hostname !== '127.0.0.1' || db.pathname !== '/postgres' ||
      db.search || db.hash || dbPort < 20000 || dbPort > 32767 || dbPort === port) {
    throw new Error('Managed backend E2E requires a separate loopback database port');
  }
  return url;
}

/** Parse the entire configuration; unknown/ambiguous SMTP shapes fail closed. */
function assertNoExternalSmtpConfig(source) {
  let config;
  try { config = require('smol-toml').parse(source); }
  catch { throw new Error('Backend email E2E requires parseable TOML configuration'); }
  const mailTransports = [config.auth?.email?.smtp, config.auth?.hook?.send_email];
  if (mailTransports.some(settings => settings !== undefined &&
    (Object.prototype.toString.call(settings) !== '[object Object]' || settings.enabled !== false))) {
    throw new Error('Backend email E2E refuses external SMTP or a custom send-email hook');
  }
}

function assertBackendMailTarget(status) {
  const api = assertBackendTarget(status);
  const mail = new URL(status.MAILPIT_URL);
  const port = Number(mail.port);
  const dbPort = Number(new URL(status.DB_URL).port);
  if (mail.protocol !== 'http:' || mail.hostname !== '127.0.0.1' || mail.username || mail.password ||
      mail.pathname !== '/' || mail.search || mail.hash || port < 20000 || port > 32767 ||
      port === Number(api.port) || port === dbPort) {
    throw new Error('Backend email E2E requires the distinct owned loopback Mailpit endpoint');
  }
  return mail;
}

function normalizeStackStatus(payload, options = {}) {
  const status = {
    API_URL: payload.env?.API_URL,
    DB_URL: payload.env?.DB_URL,
    ANON_KEY: payload.env?.ANON_KEY,
    SERVICE_ROLE_KEY: payload.env?.SERVICE_ROLE_KEY,
    LOCAL_E2E_STACK: { id: payload.id, runtime: payload.runtime },
  };
  assertBackendTarget(status);
  for (const endpoint of Object.values(payload.endpoints ?? {})) {
    if (endpoint.address !== '127.0.0.1') throw new Error('Local stack has a non-loopback endpoint');
  }
  if (options.mail) {
    status.MAILPIT_URL = payload.env?.MAILPIT_URL;
    const mail = assertBackendMailTarget(status);
    const advertised = Object.entries(payload.endpoints ?? {}).some(([name, endpoint]) =>
      /mail|inbucket/i.test(name) && endpoint.address === mail.hostname &&
      Number(endpoint.port) === Number(mail.port) && endpoint.protocol === 'http');
    if (!advertised) throw new Error('Mailpit endpoint is not advertised by this local stack');
  }
  return status;
}

function assertNoActiveCronJobs(result) {
  const rows = Array.isArray(result) ? result : result?.rows;
  const count = rows?.[0]?.active_jobs;
  if (!Array.isArray(rows) || rows.length !== 1 || (count !== 0 && count !== '0')) {
    throw new Error('Local stack must report zero active cron jobs');
  }
}

/** Rewrites the `.sql` files of `dir` in place (`write`), or only counts what it would change. */
function localMigrationFixtures(dir, write) {
  let neutralizedUrls = 0;
  let disabledSchedules = 0;
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.sql')) continue;
    const fullPath = path.join(dir, file);
    let sql = fs.readFileSync(fullPath, 'utf8');
    // Fixture copies only: historical reconciliation jobs contain a production URL.
    // Neutralize it before replay, even though a fresh local Vault has no credential.
    sql = sql.replace(/https?:\/\/[^'\s]+/g, () => {
      neutralizedUrls++;
      return 'http://127.0.0.1:9/local-e2e-disabled';
    });
    if (sql.includes('cron.schedule(')) {
      disabledSchedules++;
      sql += '\n-- Disposable backend E2E: disable scheduled work before this migration commits.\n' +
        'select cron.alter_job(job_id := jobid, active := false) from cron.job where active;\n';
    }
    if (write) fs.writeFileSync(fullPath, sql, { mode: 0o600 });
  }
  return { neutralizedUrls, disabledSchedules };
}

function prepareLocalMigrations(source, target) {
  fs.cpSync(source, target, { recursive: true });
  return localMigrationFixtures(target, true);
}

/** What prepareLocalMigrations changes in the fixture copies, for the run's evidence. */
function countLocalMigrationFixtures(source) {
  return localMigrationFixtures(source, false);
}

/** The Supabase CLI a backend run uses: E2E_SUPABASE_CLI, else the pinned one. */
function supabaseCli(root, env) {
  return env.E2E_SUPABASE_CLI || path.join(root, 'node_modules/.bin/supabase');
}

// Supabase documents this one for root runs of the native runtime; other SUPABASE_* settings are dropped.
const KEPT_SUPABASE_ENV = ['SUPABASE_NATIVE_POSTGRES_USER'];

/** The CLI's environment: no inherited SUPABASE_* target, a private home, no telemetry. */
function supabaseCliEnv(root, env) {
  return {
    ...Object.fromEntries(Object.entries(env).filter(([key]) => !key.startsWith('SUPABASE_') || KEPT_SUPABASE_ENV.includes(key))),
    SUPABASE_HOME: env.E2E_SUPABASE_HOME || path.join(root, 'test-results/backend-e2e-cli-home'),
    SUPABASE_EXPERIMENTAL_STACK: '1',
    DO_NOT_TRACK: '1',
  };
}

/** Refuses a CLI older than the managed stack; returns the option that names one stack to destroy. */
function supabaseDestroyOption(cliVersion) {
  const version = /^(\d+)\.(\d+)\.(\d+)/.exec(cliVersion);
  if (!version || Number(version[1]) < 2 || (Number(version[1]) === 2 && Number(version[2]) < 119)) {
    throw new Error('The managed local stack requires Supabase CLI 2.119.0 or later');
  }
  return Number(version[1]) >= 3 ? '--stack' : '--stack-id';
}

module.exports = { KEPT_SUPABASE_ENV, assertBackendTarget, assertBackendMailTarget, assertNoExternalSmtpConfig, assertNoActiveCronJobs,
  countLocalMigrationFixtures, normalizeStackStatus, prepareLocalMigrations, supabaseCli, supabaseCliEnv, supabaseDestroyOption };
