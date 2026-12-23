import { test as base, surfaceOf } from '@e2e-dev/web';
import type { Browser, DialogHandler } from '@e2e-dev/web';
import { expect as e2eExpect } from 'e2e';
import type { Page, BrowserContext } from 'playwright/test';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { webEngine, webLocale } from './web-engine';
import { guardNetwork } from './web-fixtures';

// Keep the matcher library out of the test module bundler, as in SkillCodex's
// existing baseline adapter. Resolve this isolated package's pinned version.
const matchers: typeof import('playwright/test') = createRequire(import.meta.url)('playwright/test');
// Keep the migrated journeys’ 15-second assertion deadline.
export const expect = matchers.expect.configure({ timeout: 15_000 });

export type ParityInfo = {
  outputPath(name: string): string;
  attach(name: string, artifact: { body: string | Buffer; contentType: string }): Promise<void>;
};

type Fixtures = { page: Page; context: BrowserContext };
const ownedBrowsers = new WeakMap<Page, Browser>();

/**
 * From the opened onboarding to the screen after it: past the introduction and, with
 * feature sheets, out of the three stories "Commencer" tells first (the cross moves on).
 */
export async function leaveOnboarding(page: Page) {
  await page.getByTestId('btn.onboarding.intro.next').click();
  if (process.env.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED === 'true') {
    await withDialog(page, 'accept', () => page.getByTestId('btn.onboarding.feature.close').click());
  }
  await page.getByTestId('btn.onboarding.skip').click();
}

export type MockProfile = 'new' | 'existing' | 'plus';

/** From Today, a guest signs in with one of the mock profiles and lands back on Capture. */
export async function signInFromToday(page: Page, profile: MockProfile) {
  await page.getByTestId('btn.header.home.settings').click();
  await page.getByTestId('quick-settings.all').click();
  await page.getByTestId('settings-account-open-signin').click();
  // The sheet takes 300 ms to rise. On a busy machine a click pressed on the way is released
  // under another button, and signs nobody in.
  await page.getByTestId('settings-account-sheet').evaluate(async content => {
    const rising: Animation[] = [];
    for (let node: Element | null = content; node; node = node.parentElement) rising.push(...node.getAnimations());
    await Promise.allSettled(rising.map(({ finished }) => finished));
  });
  await page.getByTestId(`btn.mockProfile.${profile}`).click();
  await expect(page.getByTestId('screen.recording')).toBeVisible();
}

/** Route a historical page's dialog through its SDK-owned attempt. */
export async function withDialog(page: Page, handler: DialogHandler, action: () => Promise<unknown>) {
  const browser = ownedBrowsers.get(page);
  if (!browser) throw new Error('Dialog requires an owned TesterArmy page.');
  const unsubscribe = await browser.onDialog(handler);
  try { await action(); } finally { await unsubscribe(); }
}
/**
 * While the capture seal is struck, the journal asks whether to analyse a new dream when an
 * analysis is available (not for a guest's first dream, analysed at once, nor without allowance).
 * The seal holds until the question is answered.
 */
export async function answerSeal(page: Page, answer: 'now' | 'later') {
  const question = page.getByTestId(answer === 'now' ? 'btn.dreamCaptureSeal.readNow' : 'btn.dreamCaptureSeal.readLater');
  await expect(question).toBeVisible();
  await question.click();
}
/**
 * A new illustration is painted in the seal's window, then leaves it for the plate at the top
 * of the page once the seal is on the screen; the plate's picture opens it whole.
 */
export async function expectIllustrationOnPlate(page: Page) {
  await page.getByTestId('component.dreamDetail.savedMoment').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('btn.journal.illustration.expand')).toBeVisible();
}
/**
 * Waits until the capture draft holding `text` is kept where a reload reads it back. The web
 * journeys run the mock services with persistence, which keep the draft in localStorage under
 * their own prefix. The screen no longer announces the saved draft.
 */
export async function expectCaptureDraftSaved(page: Page, text: string) {
  await expect.poll(() => page.evaluate(() => (
    localStorage.getItem('noctalia_mock_dogfood_v1:gemini_dream_journal_recording_transcript:guest')
  )), { message: 'capture draft kept for a reload' }).toContain(text);
}
type Body = (fixtures: Fixtures, info: ParityInfo) => Promise<void>;
type Hook = (fixtures: Fixtures) => Promise<void>;

type Options = { locale?: string; viewport?: { width: number; height: number }; reducedMotion?: 'reduce' | 'no-preference'; contextOptions?: { reducedMotion?: 'reduce' | 'no-preference' }; timezoneId?: 'Europe/Paris'; tags?: readonly string[] };
type Extra = { tags?: readonly string[] };

// Keep historical CSS, clock, accessibility and geometry assertions on the
// pinned web engine. TesterArmy owns attempts, isolation, tracing and reports;
// no second Playwright runner or model/provider is involved.
export function createParityTest(initial: Options = {}) {
  let options = initial;
  let hooks: Hook[] = [];
  let skipped = false;
  let running = false;
  const register = (title: string, extraOrBody: Extra | Body, maybeBody?: Body) => {
  const extra = typeof extraOrBody === 'function' ? undefined : extraOrBody;
  const body = typeof extraOrBody === 'function' ? extraOrBody : maybeBody;
  if (!body) throw new Error(`Missing body for ${title}`);
  const active = { ...options };
  const setup = [...hooks];
  const locale = active.locale ?? 'en-US';
  const skip = skipped || (locale !== webLocale ? `Requires the real ${locale} browser context; run E2E_WEB_LOCALE=${locale} with --tag locale-${locale}` : false);
  const parity = base.extend<{ page: Page }>({
    page: async ({ app, browser }, provide) => {
      const serviceRequests = await guardNetwork(browser, app);
      await browser.setViewport(active.viewport ?? { width: 1280, height: 720 });
      await app.open();
      const page = surfaceOf(webEngine)!.page() as unknown as Page;
      ownedBrowsers.set(page, browser);
      page.setDefaultTimeout(30_000);
      // Historical journeys predate the one-time AI permission dialog; give it up front.
      await browser.addInitScript(() => window.localStorage.setItem('noctalia.aiConsent.v3', 'granted'));
      // The engine resolves app URLs itself; its raw page has no baseURL.
      // Preserve the historical relative goto contract on this attempt only.
      const goto = page.goto;
      page.goto = (url, options) => goto.call(page, new URL(url, app.baseUrl!).href, options);
      const reducedMotion = active.reducedMotion ?? active.contextOptions?.reducedMotion;
      if (reducedMotion) await browser.emulateMedia({ reducedMotion });
      try { await provide(page); }
      finally {
        ownedBrowsers.delete(page);
        page.goto = goto;
        // Soft collection is closed by teardown: this fails the attempt like any expect.
        e2eExpect(serviceRequests, 'No real billing/backend request is allowed').toEqual([]);
      }
    },
  });
  // A fresh locale campaign compiles its first Expo client bundle in app.open.
  // Linux measured 57 seconds before the body. Give the attempt the existing
  // 180-second launch budget, retaining 30-second actions and 15-second assertions.
  const tags = [...new Set(['historical-parity', `locale-${locale}`, ...(active.tags ?? []), ...(extra?.tags ?? [])])];
  return parity(title, { skip, timeout: 180_000, tags }, async ({ page, app }) => {
    const captures: string[] = [];
    const folder = join(process.env.E2E_OUTPUT!, 'parity-artifacts', `${createHash('sha256').update(title).digest('hex').slice(0, 12)}-${Date.now()}`);
    mkdirSync(folder, { recursive: true });
    const info: ParityInfo = {
      outputPath(name) { const path = join(folder, name); captures.push(path); return path; },
      async attach(name, artifact) {
        const path = info.outputPath(`${name}.${artifact.contentType === 'image/png' ? 'png' : 'json'}`);
        writeFileSync(path, artifact.body);
      },
    };
    try {
      running = true;
      const fixtures = { page, context: page.context() };
      await info.attach('browser-context', { contentType: 'application/json', body: JSON.stringify({ requestedLocale: locale, actual: await page.evaluate(() => ({ language: navigator.language, intlLocale: Intl.DateTimeFormat().resolvedOptions().locale, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, width: innerWidth, height: innerHeight })) }, null, 2) });
      for (const hook of setup) await hook(fixtures);
      await body(fixtures, info);
      await app.screenshot('parity-final');
    }
    finally { running = false; writeFileSync(join(folder, 'artifacts.json'), JSON.stringify(captures, null, 2) + '\n'); }
  });
  };
  return Object.assign(register, {
    use(next: Options) { options = { ...options, ...next }; },
    beforeEach(hook: Hook) { hooks.push(hook); },
    describe(title: string, body: () => void) {
      base.describe(title, () => {
        const previous = { options, hooks: [...hooks], skipped };
        try { body(); } finally { options = previous.options; hooks = previous.hooks; skipped = previous.skipped; }
      });
    },
    skip(condition: boolean, reason?: string) {
      if (running) base.skip(condition, reason);
      else if (condition) skipped = true;
    },
  });
}
