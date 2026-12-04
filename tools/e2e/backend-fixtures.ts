import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { test as base, surfaceOf } from '@e2e-dev/web';
import type { BrowserContext, Page, Browser as BrowserSurface } from 'playwright/test';
import { appMediaResponse } from './app-media-fixtures';
import { expect } from './web-parity-fixtures';
import { webEngine } from './web-engine';
import { fileURLToPath } from 'node:url';
import { assertBackendTarget } from '../../scripts/lib/backend-e2e-local.cjs';
import type { BackendStack } from './backend-service';

export const repoRoot = fileURLToPath(new URL('../../', import.meta.url));

const options = { auth: { persistSession: false, autoRefreshToken: false } };
// This worker's copy of the backend service's values, bound by the `backend` worker fixture.
let bound: { stack: BackendStack; admin: SupabaseClient } | undefined;
function current() {
  if (!bound) throw new Error('The backend service is not bound yet: call this inside a test or fixture of backend-fixtures.');
  return bound;
}
const backendOrigin = () => current().stack.origin;
/** The service-role client of this worker, for fixtures and assertions only. */
export const admin = () => current().admin;
export const client = () => createClient(current().stack.status.API_URL, current().stack.status.ANON_KEY, options);
/** Whether this run starts the owned mailbox (E2E_BACKEND_MAIL=1, `--mail`): known when tests are collected. */
export const backendMail = process.env.E2E_BACKEND_MAIL === '1';
export type Account = { id: string; email: string; password: string };

export async function restrictNetwork(context: BrowserContext) {
  // Read once: a late request may reach the handler while the worker is torn down.
  const origin = backendOrigin();
  await context.route('**/*', async route => {
    const requestUrl = new URL(route.request().url());
    if (requestUrl.origin === 'http://127.0.0.1:8085' ||
        (requestUrl.origin === origin && !requestUrl.pathname.startsWith('/functions/'))) {
      return route.continue();
    }
    // The app's CDN paintings come from the committed exports.
    const media = appMediaResponse(requestUrl);
    if (media) return route.fulfill(media);
    // Auth and PostgREST are real. AI, analytics, OAuth and payment traffic are blocked.
    await route.abort();
  });
}

export async function login(page: Page, account: Account) {
  // A second, empty browser context deliberately has no inherited baseURL.
  await page.goto('http://127.0.0.1:8085/', { waitUntil: 'domcontentloaded' });
  await page.getByTestId('btn.onboarding.intro.next').click();
  await page.getByTestId('btn.onboarding.skip').click();
  await expect(page.getByTestId('screen.recording')).toBeVisible();
  await signInFromCapture(page, account);
  await expect(page.getByTestId('screen.recording')).toBeVisible();
  await page.getByTestId('btn.recording.home').or(page.getByTestId('tab.home')).filter({ visible: true }).click();
  await page.getByTestId('btn.header.home.settings').click();
  await page.getByTestId('quick-settings.all').click();
  await expect(page.getByTestId('text.auth.email')).toContainText(account.email);
  await expect(page.getByTestId('screen.subscription.qaLab')).toHaveCount(0);
}

export async function signInFromCapture(page: Page, account: Account) {
  // Continue from the completed onboarding. Reloading here races its async
  // release-notes acknowledgement and can create a modal absent on first launch.
  await page.getByTestId('btn.recording.home').or(page.getByTestId('tab.home')).filter({ visible: true }).click();
  await page.getByTestId('btn.header.home.settings').click();
  await page.getByTestId('quick-settings.all').click();
  await page.getByTestId('settings-account-open-signin').click();
  await page.getByTestId('input.auth.email').fill(account.email);
  await page.getByTestId('input.auth.password').fill(account.password);
  await page.getByTestId('btn.auth.signIn').click();
}

export async function journal(page: Page) {
  const back = page.getByTestId('btn.navigateJournal');
  if (await back.isVisible()) await back.click();
  else {
    const settingsBack = page.getByTestId('settings.back');
    if (await settingsBack.isVisible()) await settingsBack.click();
    const home = page.getByTestId('btn.recording.home');
    if (await home.isVisible()) await home.click();
    await page.getByRole('button', { name: 'Journal', exact: true }).click();
  }
  await expect(page.getByTestId('screen.journal').filter({ visible: true })).toHaveCount(1);
}

// Read only the two IndexedDB records for the fixture account, independently of the UI.
export async function localJournal(page: Page, accountId: string) {
  return page.evaluate(async id => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('gemini_dream_journal');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const store = db.transaction('storage').objectStore('storage');
      const read = <T>(key: string) => new Promise<T[]>((resolve, reject) => {
        const request = store.get('gemini_dream_journal_' + key + ':user:' + id);
        request.onsuccess = () => resolve(JSON.parse(request.result ?? '[]'));
        request.onerror = () => reject(request.error);
      });
      const [pending, dreams] = await Promise.all([
        read<{ id: string; clientRequestId: string }>('pending_mutations'),
        read<{ clientRequestId: string; remoteId?: number; revisionId?: string; transcript: string }>('remote_dreams_cache'),
      ]);
      return { pending, dreams };
    } finally { db.close(); }
  }, accountId);
}

// Every backend test binds the service's values first: the stack the runner started for this run.
const serviceTest = base.extend<{}, { backend: BackendStack }>({
  backend: [async ({ services }, provide) => {
    const stack = services.backend as BackendStack | undefined;
    if (!stack) throw new Error('The backend service is missing: run the backend product (E2E_PRODUCT=backend, npm run test:e2e:backend).');
    const url = assertBackendTarget(stack.status);
    bound = { stack, admin: createClient(url.href, stack.status.SERVICE_ROLE_KEY, options) };
    // Never unbound: the SDK tears worker fixtures down before the browser, whose route
    // handlers and late callbacks may still read it. The next worker binds its own.
    await provide(stack);
  }, { scope: 'worker', auto: true }],
});

const contextTest = serviceTest.extend<{ context: BrowserContext }>({
  context: [async ({ app, backend, browser }, provide) => {
    await browser.route('**/*', async route => {
      const requestUrl = new URL(route.request.url);
      if (requestUrl.origin === 'http://127.0.0.1:8085' ||
          (requestUrl.origin === backend.origin && !requestUrl.pathname.startsWith('/functions/'))) await route.continue();
      else await route.abort();
    });
    await browser.setViewport({ width: 1280, height: 720 });
    await app.open();
    const context = surfaceOf(webEngine)!.context() as unknown as BrowserContext;
    try { await provide(context); }
    finally { await app.screenshot('backend-outcome'); }
  }, { auto: true }],
});
// API security assertions share the guarded app lifecycle without provisioning
// the three journal accounts used only by browser journeys.
export const apiTest = contextTest;
const pageTest = contextTest.extend<{ page: Page; browserSurface: BrowserSurface }>({
  page: async ({ context, app }, provide) => {
    const page = context.pages()[0];
    page.setDefaultTimeout(20_000);
    const goto = page.goto;
    page.goto = (path, options) => goto.call(page, new URL(path, app.baseUrl!).href, options);
    try { await provide(page); } finally { page.goto = goto; }
  },
  browserSurface: async ({ context }, provide) => {
    const browser = context.browser();
    if (!browser) throw new Error('Backend journeys require the SDK-owned browser.');
    await provide(browser);
  },
});
export const test = pageTest.extend<{ accounts: { free: Account; other: Account; plus: Account } }>({
  accounts: async ({ context }, provide) => {
    await restrictNetwork(context);
    const created: Account[] = [];
    try {
      for (const tier of ['free', 'free', 'plus']) {
        const email = `e2e-${randomUUID()}@example.test`;
        const password = `E2e!${randomUUID()}`;
        const result = await admin().auth.admin.createUser({ email, password, email_confirm: true });
        if (result.error) throw result.error;
        const account = { id: result.data.user.id, email, password };
        created.push(account);
        if (tier === 'plus') {
          const entitlement = await admin().rpc('apply_subscription_state_update', {
            p_user_id: account.id, p_tier: 'plus', p_is_active: true,
            p_source: 'local-e2e-fixture', p_source_event_id: randomUUID(),
          });
          if (entitlement.error) throw entitlement.error;
        }
      }
      await provide({ free: created[0], other: created[1], plus: created[2] });
    } finally {
      for (const account of created) {
        const dreams = await admin().from('dreams').delete().eq('user_id', account.id);
        if (dreams.error) throw dreams.error;
        const result = await admin().auth.admin.deleteUser(account.id);
        if (result.error) throw result.error;
      }
    }
  },
});

export { expect };
