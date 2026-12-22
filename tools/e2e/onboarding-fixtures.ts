// What the onboarding feature-sheet journeys (tests/dreamer-onboarding-features*.web.e2e.ts) share.
// The engine runs each test file on one worker, so these journeys are split into files that run side by side.
import { expect, withDialog } from './web-parity-fixtures';
import type { Locator, Page } from 'playwright/test';

// A told page turns by itself once its scene has played and its sentence has been read. Where
// it does not (reduced motion, a page come back to), its button arrives instead and is pressed.
export async function readToExample(page: Page, feature: string) {
  for (const step of [1, 2, 3]) await turnPage(page, feature, step);
}

/** Waits for the story to reach `step`, pressing the page's button if it is offered one. */
export async function turnPage(page: Page, feature: string, step: number) {
  const next = page.getByTestId('btn.onboarding.story.next');
  const scene = page.getByTestId(`component.onboarding.story.${feature}.${step}`);
  // The last page swaps this button for another one. Without its own limit, a check begun just
  // before the page turned would wait for the button that left, and never look at the scene again.
  await expect.poll(async () => await scene.isVisible() || await next.isEnabled({ timeout: 250 }).catch(() => false),
    { timeout: 20_000 }).toBe(true);
  if (!await scene.isVisible()) await next.click();
  await expect(scene).toBeVisible();
  // What the story showed before fades out under what follows: wait until it has gone, so
  // nothing on the page is there twice.
  await expect(page.getByTestId(`component.onboarding.preview.${feature}`)).toHaveCount(1);
}

const chapters = ['capture', 'connect', 'explore'] as const;
type Chapter = typeof chapters[number];

// The introduction offers a single demo. Its chapter choices live inside the sheet.
export async function startStory(page: Page, feature: Chapter = 'capture') {
  await page.getByTestId('btn.onboarding.intro.next').click();
  await expect(page.getByTestId('component.onboarding.story.capture.0')).toBeVisible();
  if (feature !== 'capture') {
    await page.getByTestId(`btn.onboarding.feature.${feature}`).click();
    await expect(page.getByTestId(`component.onboarding.story.${feature}.0`)).toBeVisible();
  }
}

export async function openDemo(page: Page, feature: Chapter) {
  await startStory(page, feature);
  await readToExample(page, feature);
}

// Closing any chapter takes the reader to the path. Back keeps that choice on this
// visit, so start a fresh visit from the intro before testing the next chapter.
export async function visitEachStory(page: Page, visit: (feature: Chapter) => Promise<void>) {
  for (const feature of chapters) {
    if (feature !== 'capture') {
      await page.reload();
      await expect(page.getByTestId('component.onboarding.intro')).toBeVisible();
      await expect(page.getByText('NOCTALIA', { exact: true })).toHaveCount(0);
    }
    await startStory(page, feature);
    await visit(feature);
    await leaveStories(page);
    await page.getByTestId('btn.onboarding.back').click();
    await expect(page.getByTestId('component.onboarding.intro')).toBeVisible();
    await expect(page.getByTestId('btn.onboarding.intro.next')).toBeEnabled();
  }
}

// Noctalia's reply arrives word by word, spaced by a gap rather than space characters, so
// the DOM text runs the words together; the whole sentence is the reveal's accessible label.
export const reply = (followup: Locator, text: string) => followup.getByLabel(text, { exact: true });

// The Explorer example waits for the reader's answer: Noctalia replies, then the button arrives.
export async function answerExample(page: Page) {
  await page.getByTestId('btn.onboarding.dialogue.home').click();
  await expect(reply(page.getByTestId('component.onboarding.dialogue.followup'), 'What do you miss about that house?')).toBeVisible();
  await expect(page.getByTestId('btn.onboarding.story.continue')).toBeEnabled();
}

// The cross means "I want out": it asks before leaving the introduction for the path.
export async function leaveStories(page: Page) {
  let question = '';
  await withDialog(page, async (dialog) => { question = dialog.message; await dialog.accept(); },
    () => page.getByTestId('btn.onboarding.feature.close').click());
  expect(question).toContain('Leave the demo?');
  await expect(page.getByTestId('sheet.onboarding.feature')).toHaveCount(0);
  await expect(page.getByTestId('component.onboarding.path')).toBeVisible();
}

// Declining the question keeps the reader in the story.
export async function keepReading(page: Page) {
  let question = '';
  await withDialog(page, async (dialog) => { question = dialog.message; await dialog.dismiss(); },
    () => page.getByTestId('btn.onboarding.feature.close').click());
  await expect(page.getByTestId('sheet.onboarding.feature')).toBeVisible();
  return question;
}

export async function expectCloseButton(page: Page) {
  const close = page.getByTestId('btn.onboarding.feature.close');
  await expect(close).toHaveRole('button');
  await expect(close).toHaveAccessibleName('Close');
  // Capture the settled sheet, including its body, rather than a frame mid-open.
  await close.evaluate(async (node) => {
    const drawer = node.closest('[role="dialog"]');
    if (drawer) await Promise.all(drawer.getAnimations().map((animation) => animation.finished.catch(() => {})));
  });
  await expect(close).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Done', exact: true })).toHaveCount(0);
  // Read both rectangles in one frame while the existing drawer animation runs.
  const bounds = await close.evaluate((node) => {
    const button = node.getBoundingClientRect();
    const sheet = document.querySelector('[data-testid="sheet.onboarding.feature"]')!.getBoundingClientRect();
    return { width: button.width, height: button.height, rightInset: sheet.right - button.right, topInset: button.top - sheet.top };
  });
  expect(Math.round(bounds.width)).toBeGreaterThanOrEqual(48);
  expect(Math.round(bounds.height)).toBeGreaterThanOrEqual(48);
  expect(bounds.rightInset).toBeLessThanOrEqual(26);
  expect(bounds.topInset).toBeGreaterThanOrEqual(0);
  expect(bounds.topInset).toBeLessThan(64);
}

export async function openOnboarding({ page }: { page: Page }) {
  await openOnboardingAt(page, { width: 390, height: 844 });
}

export async function openOnboardingAt(page: Page, viewport: { width: number; height: number }) {
  // The default dynamic theme follows local time; fix it for repeatable captures.
  await page.clock.setFixedTime(new Date('2026-10-02T12:00:00+02:00'));
  await page.setViewportSize(viewport);
  await page.goto('/');
  await expect(page.getByTestId('component.onboarding.intro')).toBeVisible();
  // The startup overlay ignores pointer events; wait until it leaves before captures or taps.
  await expect(page.getByText('NOCTALIA', { exact: true })).toHaveCount(0);
}

// Layout position only: offsetTop ignores the button's rise into place and the sheet's own motion.
export const footerOffset = (page: Page, id: string) => page.evaluate((testId) => {
  const top = (node: HTMLElement | null) => {
    let y = 0;
    for (let current = node; current; current = current.offsetParent as HTMLElement | null) y += current.offsetTop;
    return y;
  };
  const sheet = document.querySelector<HTMLElement>('[data-testid="sheet.onboarding.feature"]');
  const button = document.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  return top(button) - top(sheet);
}, id);
