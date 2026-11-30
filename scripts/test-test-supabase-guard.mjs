import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  _assertBranchAppEnvWithListsForTests,
  _assertWithListsForTests,
  assertBranchAppEnv,
  assertKeyRole,
  _runGuardedWithListsForTests,
  FORBIDDEN_PROJECT_REFS,
  TARGETS_FILE,
  TestTargetRefused,
  accountEmail,
  assertE2eAccountEmail,
  assertTestSupabaseTarget,
  loadAllowedRefs,
  readTestEnv,
  runGuarded,
} from './test-supabase-guard.mjs';

const PROD = 'usuyppgsmmowzizhaoqj';
const TEST_REF = 'abcdefghijklmnopqrst';
const OTHER_REF = 'zyxwvutsrqponmlkjihg';
const jwt = (payload) => ['e30', Buffer.from(JSON.stringify(payload)).toString('base64url'), 'sig'].join('.');
const env = (overrides = {}) => ({
  E2E_SUPABASE_URL: `https://${TEST_REF}.supabase.co`,
  E2E_SUPABASE_PROJECT_REF: TEST_REF,
  E2E_SUPABASE_ANON_KEY: 'sb_publishable_test',
  E2E_SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test',
  E2E_ACCOUNT_DOMAIN: 'example.com',
  E2E_FREE_PASSWORD: 'free-password',
  E2E_PREMIUM_PASSWORD: 'premium-password',
  ...overrides,
});
const allowed = { allowedRefs: [TEST_REF] };
const refused = (fn, pattern) => assert.throws(fn, (error) => error instanceof TestTargetRefused && pattern.test(error.message));

test('pins the production ref as forbidden', () => {
  // The production project is the one the published app talks to.
  const { supabaseUrl } = JSON.parse(fs.readFileSync(new URL('../app.json', import.meta.url), 'utf8')).expo.extra;
  const productionRef = new URL(supabaseUrl).hostname.split('.')[0];
  assert.ok(FORBIDDEN_PROJECT_REFS.includes(productionRef), `${productionRef} (app.json) is not forbidden`);
  refused(() => _assertWithListsForTests(env({ E2E_SUPABASE_URL: supabaseUrl, E2E_SUPABASE_PROJECT_REF: productionRef }), allowed), /production/);
});

test('allows an allowlisted test project', () => {
  assert.deepEqual(_assertWithListsForTests(env(), allowed), { ref: TEST_REF, url: `https://${TEST_REF}.supabase.co` });
  assert.equal(_assertWithListsForTests(env({ E2E_SUPABASE_URL: `https://${TEST_REF}.supabase.co/` }), allowed).ref, TEST_REF);
});

test('refuses the production project, even when it is allowlisted', () => {
  refused(() => _assertWithListsForTests(env({ E2E_SUPABASE_URL: `https://${PROD}.supabase.co`, E2E_SUPABASE_PROJECT_REF: PROD }), { allowedRefs: [PROD] }), /production/);
  refused(() => _assertWithListsForTests(env({ E2E_SUPABASE_URL: `https://${PROD.toUpperCase()}.supabase.co` }), allowed), /production/);
  refused(() => _assertWithListsForTests(env(), { allowedRefs: [TEST_REF, PROD] }), /allowlists the production/);
  refused(() => _assertWithListsForTests(env({ E2E_SUPABASE_PROJECT_REF: PROD }), allowed), /production/);
  refused(() => _assertWithListsForTests(env({ E2E_SUPABASE_URL: `https://proxy.example.com/${PROD}` }), allowed), /production/);
  refused(() => _assertWithListsForTests(env({ E2E_SUPABASE_ANON_KEY: 'sb_publishable_MpacCRXT8NJRcx6q_ww_pw_L_TQWi3n' }), allowed), /production Supabase key/);
});

test('refuses an unknown project and fails closed on an empty allowlist', () => {
  refused(() => _assertWithListsForTests(env({ E2E_SUPABASE_URL: `https://${OTHER_REF}.supabase.co`, E2E_SUPABASE_PROJECT_REF: OTHER_REF }), allowed), /not an allowlisted/);
  refused(() => _assertWithListsForTests(env(), { allowedRefs: [] }), /no test Supabase project is allowlisted/);
  refused(() => _assertWithListsForTests(env(), {}), /no test Supabase project is allowlisted/);
});

test('no option a caller passes can unlock production or an unlisted ref through the runtime entry points', async () => {
  const prodEnv = env({ E2E_SUPABASE_URL: `https://${PROD}.supabase.co`, E2E_SUPABASE_PROJECT_REF: PROD, E2E_SUPABASE_ANON_KEY: 'k', E2E_SUPABASE_SERVICE_ROLE_KEY: 'k' });
  const unlock = { allowedRefs: [PROD, TEST_REF], forbiddenRefs: [], forbiddenKeys: [] };
  refused(() => assertTestSupabaseTarget(prodEnv, unlock), /production/);
  refused(() => assertTestSupabaseTarget(env(), unlock), /no test Supabase project is allowlisted/);
  for (const target of [prodEnv, env()]) {
    let ran = false;
    await assert.rejects(runGuarded(target, async () => { ran = true; }, unlock), TestTargetRefused);
    assert.equal(ran, false);
  }
  // Even the test-only helpers keep production forbidden.
  refused(() => _assertWithListsForTests(prodEnv, unlock), /production/);
  await assert.rejects(_runGuardedWithListsForTests(prodEnv, async () => {}, unlock), /production/);
});

test('allowlist entries must be 20-character lowercase refs, never production', () => {
  for (const bad of ['ABCDEFGHIJKLMNOPQRST', 'abc', `${TEST_REF}x`, ' abcdefghijklmnopqrst', 'abcdefghij.lmnopqrst', 42]) {
    refused(() => _assertWithListsForTests(env(), { allowedRefs: [bad] }), /allowedProjectRefs|20-character/);
  }
  refused(() => _assertWithListsForTests(env(), { allowedRefs: 'abcdefghijklmnopqrst' }), /array of strings/);
  refused(() => _assertWithListsForTests(env(), { allowedRefs: [PROD] }), /production/);
});

test('the URL must be byte-for-byte https://<ref>.supabase.co (one trailing slash allowed)', () => {
  for (const url of [
    `https://${TEST_REF.toUpperCase()}.supabase.co`,
    ` https://${TEST_REF}.supabase.co`,
    `https://${TEST_REF}.supabase.co:443`,
    `https://${TEST_REF}.supabase.c%6F`,
    `https://${TEST_REF}.supabase.co//`,
    `https:\\${TEST_REF}.supabase.co`,
  ]) {
    refused(() => _assertWithListsForTests(env({ E2E_SUPABASE_URL: url }), allowed), /E2E_SUPABASE_URL/);
  }
});

test('the guarded action gets only the two test accounts; a bad domain refuses before it runs', async () => {
  let seen = null;
  await _runGuardedWithListsForTests(env({ E2E_ACCOUNT_DOMAIN: 'Example.com' }), async ({ accounts, target }) => {
    seen = { accounts, url: target.url };
  }, allowed);
  assert.deepEqual(seen, {
    accounts: [
      { tier: 'free', email: 'e2e+free@example.com' },
      { tier: 'premium', email: 'e2e+premium@example.com' },
    ],
    url: `https://${TEST_REF}.supabase.co`,
  });
  for (const domain of [undefined, '', 'thanh@example.com', 'localhost']) {
    let ran = false;
    await assert.rejects(
      _runGuardedWithListsForTests(env({ E2E_ACCOUNT_DOMAIN: domain }), async () => { ran = true; }, allowed),
      /E2E_ACCOUNT_DOMAIN/
    );
    assert.equal(ran, false);
  }
});

test('static: seed/auth scripts import runGuarded, read no raw E2E_SUPABASE_URL, and no runtime script uses the test-only helpers', () => {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const files = fs.readdirSync(dir).filter((name) => /\.(mjs|cjs|js|ts)$/.test(name));
  const isTest = (name) => /^test-test-|\.test\.|^test-verify-local|^test-check-/.test(name);
  const guarded = files.filter((name) => /^test-.*(seed|auth)/.test(name) && !isTest(name));
  for (const name of guarded) {
    const source = fs.readFileSync(path.join(dir, name), 'utf8');
    assert.match(source, /import\s*\{[^}]*\brunGuarded\b[^}]*\}\s*from\s*'\.\/test-supabase-guard\.mjs'/, `${name} must import runGuarded`);
    assert.ok(!/E2E_SUPABASE_URL/.test(source), `${name} must use target.url, not E2E_SUPABASE_URL`);
  }
  for (const name of files.filter((file) => !isTest(file))) {
    if (name === 'test-supabase-guard.mjs') continue;
    const source = fs.readFileSync(path.join(dir, name), 'utf8');
    assert.ok(!/_\w*WithListsForTests/.test(source), `${name} must not use the test-only guard helpers`);
  }
});

test('the committed allowlist holds only test refs, and a project outside it is refused', () => {
  const committed = JSON.parse(fs.readFileSync(TARGETS_FILE, 'utf8')).allowedProjectRefs;
  // loadAllowedRefs validates on read: it returns the committed list only when every entry is a
  // 20-character lowercase ref that is not the production project.
  assert.deepEqual(loadAllowedRefs(), committed);
  for (const ref of committed) {
    assert.match(ref, /^[a-z]{20}$/);
    assert.ok(!FORBIDDEN_PROJECT_REFS.includes(ref), `${ref} is the production project`);
  }
  // Fail closed: with no allowlisted project every target is refused, and TEST_REF is never committed.
  refused(() => _assertWithListsForTests(env(), { allowedRefs: [] }), /no test Supabase project is allowlisted/);
  refused(() => assertTestSupabaseTarget(env()), /no test Supabase project is allowlisted|is not an allowlisted test Supabase project/);
});

test('refuses URLs that are not exactly https://<ref>.supabase.co', () => {
  for (const url of [
    undefined,
    'not a url',
    `http://${TEST_REF}.supabase.co`,
    `https://${TEST_REF}.supabase.co:8443`,
    `https://${TEST_REF}.supabase.co/rest/v1`,
    `https://${TEST_REF}.supabase.co.evil.example`,
    `https://user:pw@${TEST_REF}.supabase.co`,
    'http://127.0.0.1:54321',
    'https://db.example.com',
  ]) {
    refused(() => _assertWithListsForTests(env({ E2E_SUPABASE_URL: url }), allowed), /E2E_SUPABASE_URL/);
  }
});

test('refuses a project ref or a legacy JWT key naming another project', () => {
  refused(() => _assertWithListsForTests(env({ E2E_SUPABASE_PROJECT_REF: undefined }), allowed), /E2E_SUPABASE_PROJECT_REF/);
  refused(() => _assertWithListsForTests(env({ E2E_SUPABASE_PROJECT_REF: OTHER_REF }), allowed), /E2E_SUPABASE_PROJECT_REF/);
  refused(() => _assertWithListsForTests(env({ E2E_SUPABASE_SERVICE_ROLE_KEY: jwt({ ref: OTHER_REF, role: 'service_role' }) }), allowed), /SERVICE_ROLE_KEY belongs to another/);
  assert.equal(_assertWithListsForTests(env({ E2E_SUPABASE_ANON_KEY: jwt({ ref: TEST_REF, role: 'anon' }) }), allowed).ref, TEST_REF);
});

test('key slots: the anon slot takes only publishable/anon keys, the service slot only secret/service_role keys', () => {
  // Legacy JWTs: the role claim is decoded and must match the slot.
  assert.equal(_assertWithListsForTests(env({ E2E_SUPABASE_ANON_KEY: jwt({ ref: TEST_REF, role: 'anon' }), E2E_SUPABASE_SERVICE_ROLE_KEY: jwt({ ref: TEST_REF, role: 'service_role' }) }), allowed).ref, TEST_REF);
  refused(() => _assertWithListsForTests(env({ E2E_SUPABASE_ANON_KEY: jwt({ ref: TEST_REF, role: 'service_role' }) }), allowed), /ANON_KEY holds a JWT with role "service_role"/);
  refused(() => _assertWithListsForTests(env({ E2E_SUPABASE_SERVICE_ROLE_KEY: jwt({ ref: TEST_REF, role: 'anon' }) }), allowed), /SERVICE_ROLE_KEY holds a JWT with role "anon"/);
  refused(() => _assertWithListsForTests(env({ E2E_SUPABASE_ANON_KEY: jwt({ ref: TEST_REF }) }), allowed), /role "undefined"/);
  refused(() => _assertWithListsForTests(env({ E2E_SUPABASE_ANON_KEY: jwt({ ref: TEST_REF, role: 'authenticated' }) }), allowed), /ANON_KEY/);
  // New formats: the prefix decides.
  refused(() => _assertWithListsForTests(env({ E2E_SUPABASE_ANON_KEY: 'sb_secret_abc' }), allowed), /ANON_KEY must be a sb_publishable_/);
  refused(() => _assertWithListsForTests(env({ E2E_SUPABASE_SERVICE_ROLE_KEY: 'sb_publishable_abc' }), allowed), /SERVICE_ROLE_KEY must be a sb_secret_/);
  // Swapped keys are refused in both slots.
  refused(() => _assertWithListsForTests(env({ E2E_SUPABASE_ANON_KEY: 'sb_secret_test', E2E_SUPABASE_SERVICE_ROLE_KEY: 'sb_publishable_test' }), allowed), /ANON_KEY/);
  // Unknown or malformed values.
  for (const bad of ['plain-string', 'sb_publishable_', 'sb_publishable_has space', 'sb_other_abc', 'a.b.c', 'eyJ.notjson.x']) {
    refused(() => _assertWithListsForTests(env({ E2E_SUPABASE_ANON_KEY: bad }), allowed), /ANON_KEY/);
  }
  // The runtime entry point applies it too (before the allowlist would refuse).
  assert.throws(() => assertKeyRole('E2E_SUPABASE_ANON_KEY', jwt({ ref: TEST_REF, role: 'service_role' })), TestTargetRefused);
  assert.doesNotThrow(() => assertKeyRole('E2E_SUPABASE_ANON_KEY', 'sb_publishable_ok'));
  assert.doesNotThrow(() => assertKeyRole('E2E_SUPABASE_SERVICE_ROLE_KEY', 'sb_secret_ok'));
});

test('the guarded fetch never follows redirects', async () => {
  const seen = [];
  await _runGuardedWithListsForTests(env(), async ({ fetch: scoped, target }) => {
    await scoped(`${target.url}/auth/v1/health`, { method: 'POST', redirect: 'follow', headers: { a: 'b' } });
    await scoped(`${target.url}/rest/v1/x`);
  }, { ...allowed, fetch: async (input, init) => { seen.push(init); return new Response('{}'); } });
  assert.deepEqual(seen.map((init) => init.redirect), ['error', 'error']);
  assert.equal(seen[0].method, 'POST');
  assert.deepEqual(seen[0].headers, { a: 'b' });
});

test('the guard runs before any network call', async () => {
  for (const [name, overrides, opts] of [
    ['production', { E2E_SUPABASE_URL: `https://${PROD}.supabase.co`, E2E_SUPABASE_PROJECT_REF: PROD }, { allowedRefs: [PROD] }],
    ['unknown', { E2E_SUPABASE_URL: `https://${OTHER_REF}.supabase.co`, E2E_SUPABASE_PROJECT_REF: OTHER_REF }, allowed],
    ['empty allowlist', {}, { allowedRefs: [] }],
  ]) {
    let fetchCalls = 0;
    let actionCalls = 0;
    const fetch = async () => {
      fetchCalls += 1;
      return new Response('{}');
    };
    await assert.rejects(
      _runGuardedWithListsForTests(env(overrides), async ({ fetch: f }) => {
        actionCalls += 1;
        await f('https://example.invalid');
      }, { ...opts, fetch }),
      TestTargetRefused,
      name
    );
    assert.equal(fetchCalls, 0, name);
    assert.equal(actionCalls, 0, name);
  }
  let seen = null;
  const result = await _runGuardedWithListsForTests(env(), async ({ target, fetch }) => {
    seen = target;
    return fetch(`${target.url}/auth/v1/health`);
  }, { ...allowed, fetch: async () => 'called' });
  assert.equal(result, 'called');
  assert.equal(seen.ref, TEST_REF);
});

test('the action fetch only reaches the guarded target origin', async () => {
  const sent = [];
  const fetch = async (input) => {
    sent.push(String(input instanceof Request ? input.url : input));
    return new Response('{}');
  };
  await _runGuardedWithListsForTests(env(), async ({ fetch: scoped }) => {
    await scoped(`https://${TEST_REF}.supabase.co/auth/v1/admin/users`);
    await scoped(new URL(`https://${TEST_REF}.supabase.co/rest/v1/dreams`));
    await scoped(new Request(`https://${TEST_REF}.supabase.co/rest/v1/rpc/x`, { method: 'POST' }));
    for (const url of [
      `https://${PROD}.supabase.co/auth/v1/admin/users`,
      `https://${PROD}.functions.supabase.co/api`,
      `https://${OTHER_REF}.supabase.co/rest/v1/dreams`,
      `http://${TEST_REF}.supabase.co/x`,
      `https://${TEST_REF}.supabase.co.evil.example/x`,
      '/relative',
    ]) {
      await assert.rejects(scoped(url), TestTargetRefused, url);
    }
  }, { ...allowed, fetch });
  assert.deepEqual(sent, [
    `https://${TEST_REF}.supabase.co/auth/v1/admin/users`,
    `https://${TEST_REF}.supabase.co/rest/v1/dreams`,
    `https://${TEST_REF}.supabase.co/rest/v1/rpc/x`,
  ]);
});

test('accepts only the e2e account emails', () => {
  assert.equal(accountEmail('free', 'Example.com'), 'e2e+free@example.com');
  assert.equal(accountEmail('premium', 'example.com'), 'e2e+premium@example.com');
  assert.equal(assertE2eAccountEmail('e2e+premium@example.com', 'example.com'), 'e2e+premium@example.com');
  for (const email of ['thanh@example.com', 'e2e@example.com', 'e2e+admin@example.com', 'e2e+free@other.com', 'E2E+free@example.com', ' e2e+free@example.com', 'e2e+free@example.com.evil']) {
    refused(() => assertE2eAccountEmail(email, 'example.com'), /only e2e\+free/);
  }
  for (const domain of ['', undefined, 'localhost', 'example.com/x', 'a@b.com', 'exa mple.com']) {
    refused(() => accountEmail('free', domain), /E2E_ACCOUNT_DOMAIN/);
  }
  refused(() => accountEmail('admin', 'example.com'), /unknown test account tier/);
});

test('readTestEnv takes only E2E_* names from .env.test.local, file over process env', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-env-'));
  try {
    const file = path.join(dir, '.env.test.local');
    fs.writeFileSync(file, `E2E_SUPABASE_URL=https://${TEST_REF}.supabase.co\nE2E_FREE_PASSWORD=\nEXPO_PUBLIC_SUPABASE_URL=https://${PROD}.supabase.co\n`);
    const merged = readTestEnv({ file, env: { E2E_SUPABASE_PROJECT_REF: TEST_REF, E2E_SUPABASE_URL: 'https://ignored', PATH: '/bin' } });
    assert.deepEqual(merged, { E2E_SUPABASE_URL: `https://${TEST_REF}.supabase.co`, E2E_SUPABASE_PROJECT_REF: TEST_REF });
    assert.deepEqual(readTestEnv({ file: path.join(dir, 'missing'), env: {} }), {});
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the CLI refuses today (empty allowlist), prints no secret and makes no request', () => {
  const script = fileURLToPath(new URL('./test-supabase-guard.mjs', import.meta.url));
  const secret = 'sb_secret_should_never_print';
  let out = '';
  let code = 0;
  try {
    execFileSync(process.execPath, [script], {
      env: { PATH: process.env.PATH, ...env({ E2E_SUPABASE_SERVICE_ROLE_KEY: secret }) },
      cwd: os.tmpdir(),
      encoding: 'utf8',
      stdio: 'pipe',
    });
  } catch (error) {
    code = error.status;
    out = `${error.stdout}${error.stderr}`;
  }
  assert.equal(code, 1);
  assert.match(out, /no test Supabase project is allowlisted/);
  assert.ok(!out.includes(secret));
  assert.ok(!out.includes('free-password'));
});

test('branch app env (re-checked by the Expo runner): only the guarded branch, never production', () => {
  const good = {
    EXPO_PUBLIC_SUPABASE_URL: `https://${TEST_REF}.supabase.co`,
    EXPO_PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_test',
    EXPO_PUBLIC_API_URL: `https://${TEST_REF}.functions.supabase.co/api`,
    EXPO_PUBLIC_SUPABASE_FUNCTION_JWT: 'sb_publishable_test',
    EXPO_PUBLIC_MOCK_MODE: 'false',
    PATH: '/bin',
  };
  const check = (overrides) => _assertBranchAppEnvWithListsForTests({ ...good, ...overrides }, allowed);
  assert.equal(check({}).ref, TEST_REF);
  assert.equal(check({ EXPO_PUBLIC_SUPABASE_FUNCTION_JWT: jwt({ ref: TEST_REF, role: 'anon' }) }).ref, TEST_REF);
  // What a --profile .env.playstore would have put in.
  refused(() => check({ EXPO_PUBLIC_SUPABASE_URL: `https://${PROD}.supabase.co` }), /production/);
  refused(() => check({ EXPO_PUBLIC_API_URL: `https://${PROD}.functions.supabase.co/api` }), /production/);
  refused(() => check({ EXPO_PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_MpacCRXT8NJRcx6q_ww_pw_L_TQWi3n' }), /production Supabase key/);
  refused(() => check({ EXPO_PUBLIC_SUPABASE_FUNCTION_JWT: jwt({ ref: PROD, role: 'anon' }) }), /production/);
  refused(() => check({ EXPO_PUBLIC_SOMETHING: `x-${PROD.toUpperCase()}` }), /production/);
  // Not allowlisted, wrong functions host, missing or wrong-role JWT, mock mode.
  refused(() => check({ EXPO_PUBLIC_SUPABASE_URL: `https://${OTHER_REF}.supabase.co`, EXPO_PUBLIC_API_URL: `https://${OTHER_REF}.functions.supabase.co/api` }), /not an allowlisted/);
  refused(() => check({ EXPO_PUBLIC_API_URL: 'https://api.example.com/api' }), /EXPO_PUBLIC_API_URL/);
  refused(() => check({ EXPO_PUBLIC_SUPABASE_FUNCTION_JWT: undefined }), /FUNCTION_JWT must be set/);
  refused(() => check({ EXPO_PUBLIC_SUPABASE_FUNCTION_JWT: jwt({ ref: TEST_REF, role: 'service_role' }) }), /role "service_role"/);
  refused(() => check({ EXPO_PUBLIC_SUPABASE_FUNCTION_JWT: jwt({ ref: OTHER_REF, role: 'anon' }) }), /another Supabase project/);
  refused(() => check({ EXPO_PUBLIC_SUPABASE_ANON_KEY: 'sb_secret_x' }), /ANON_KEY/);
  refused(() => check({ EXPO_PUBLIC_MOCK_MODE: 'TRUE' }), /mock mode/);
  refused(() => check({ EXPO_PUBLIC_SUPABASE_URL: undefined }), /E2E_SUPABASE_URL/);
  // The runtime entry point uses the committed (empty) allowlist.
  refused(() => assertBranchAppEnv(good), /no test Supabase project is allowlisted/);
});
