// Historical UI assertions, run on the public TesterArmy web surface.
import type { Locator } from 'playwright/test';
import { createParityTest, expect } from '../web-parity-fixtures';
import { expectCloseButton, keepReading, leaveStories, openDemo, openOnboarding, readToExample, startStory, turnPage, visitEachStory } from '../onboarding-fixtures';
const test = createParityTest();
const defaultFeatureTest = createParityTest();

test.use({ timezoneId: 'Europe/Paris' });
defaultFeatureTest.use({ timezoneId: 'Europe/Paris' });

test.beforeEach(openOnboarding);
defaultFeatureTest.beforeEach(openOnboarding);

test('the opening screen leads directly to writing without a story or path selection', async ({ page }) => {
  await expect(page.getByTestId('component.onboarding.intro')).toContainText('A few words are enough to start.');
  await expect(page.getByTestId('btn.onboarding.skip')).toHaveAccessibleName('Skip');
  await expect(page.getByText(/^01\s*\/\s*02$/)).toHaveCount(0);
  await expect(page.getByTestId('component.onboarding.introSignals')).toHaveCount(0);
  await expect(page.getByTestId(/^btn\.onboarding\.feature\./)).toHaveCount(0);
  const write = page.getByTestId('btn.onboarding.intro.write');
  await expect(write).toContainText('Write my dream');
  await write.click();
  await expect(page.getByTestId('input.dreamTranscript')).toHaveAttribute('placeholder', 'What do you remember? Even one detail is enough…');
  await expect(page.getByTestId('sheet.onboarding.feature')).toHaveCount(0);
});
// This OFF-only case is excluded during collection before an ON bundle opens.
defaultFeatureTest.skip(process.env.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED === 'true', 'The feature flag is enabled for this bundle.');
defaultFeatureTest('feature sheets stay disabled when switched off while onboarding and privacy remain usable', async ({ page }, testInfo) => {
  await expect(page.getByTestId('btn.onboarding.intro.next')).toContainText('Choose an activity');
  await expect(page.getByTestId(/^btn\.onboarding\.feature\./)).toHaveCount(0);
  await expect(page.getByTestId('sheet.onboarding.feature')).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('feature-sheets-disabled.png') });
  await page.getByTestId('btn.onboarding.privacy').click();
  await expect(page.getByTestId('sheet.onboarding.privacy')).toBeVisible();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByTestId('sheet.onboarding.privacy')).toHaveCount(0);
  await page.getByTestId('btn.onboarding.intro.next').click();
  await expect(page.getByTestId('component.onboarding.path')).toBeVisible();
  await expect(page.getByTestId('sheet.onboarding.feature')).toHaveCount(0);
});

test('the chosen path is announced as selected and survives a return to the introduction', async ({ page }) => {
  await page.getByTestId('btn.onboarding.intro.next').click();
  // The demo opens on the first visit when enabled.
  if (process.env.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED === 'true') await leaveStories(page);
  const memory = page.getByTestId('btn.onboarding.path.memory');
  await memory.click();
  await expect(memory).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('btn.onboarding.path.analyze')).toHaveAttribute('aria-checked', 'false');
  await page.getByTestId('btn.onboarding.back').click();
  await expect(page.getByTestId('component.onboarding.intro')).toBeVisible();
  // The stories are told once: returning to the introduction goes straight back to the path.
  await page.getByTestId('btn.onboarding.intro.next').click();
  await expect(memory).toHaveAttribute('aria-checked', 'true');
});

test('the welcome and path remain inside the viewport without off-canvas horizontal overflow', async ({ page }, testInfo) => {
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await expect.poll(overflow).toBeLessThanOrEqual(1);
  await page.getByTestId('btn.onboarding.intro.next').click();
  // The demo opens on the first visit when enabled.
  if (process.env.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED === 'true') await leaveStories(page);
  await page.getByTestId('btn.onboarding.path.memory').click();
  await expect(page.getByTestId('btn.onboarding.path.memory')).toHaveAttribute('aria-checked', 'true');
  await expect.poll(overflow).toBeLessThanOrEqual(1);
  const position = await page.getByTestId('screen.onboarding').boundingBox();
  expect(position!.x).toBeGreaterThanOrEqual(0);
  await page.screenshot({ path: testInfo.outputPath('path-within-viewport.png') });
});

test.describe('feature sheet previews', () => {
  test.skip(process.env.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED !== 'true', 'Feature sheets are switched off for this bundle.');

  for (const theme of ['light', 'dark'] as const) {
    // Product change (owner, 2026-10-10): the cross means leaving the introduction. It asks
    // first, and leaving goes on to the path instead of back to the introduction.
    test(`each story's top-right cross asks before leaving the introduction in ${theme} theme`, async ({ page }, testInfo) => {
      if (theme === 'dark') {
        await page.clock.setFixedTime(new Date('2026-10-02T23:00:00+02:00'));
        await page.reload();
      }
      await visitEachStory(page, async feature => {
        await expect(page.getByTestId(`component.onboarding.preview.${feature}`)).toBeVisible();
        await expectCloseButton(page);
        await page.screenshot({ path: testInfo.outputPath(`${theme}-${feature}.png`) });
        await keepReading(page);
        await expect(page.getByTestId(`component.onboarding.preview.${feature}`)).toBeVisible();
      });
      // On the return visit the same control goes straight to the path.
      await page.getByTestId('btn.onboarding.intro.next').click();
      await expect(page.getByTestId('component.onboarding.path')).toBeVisible();
    });
  }

  // Product change (owner, 2026-10-10): only the cross ends a story, so no stray key or
  // swipe can close it by accident.
  test('Escape keeps a story open; only the cross leaves it', async ({ page }) => {
    await visitEachStory(page, async feature => {
      await expect(page.getByTestId('sheet.onboarding.feature')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('sheet.onboarding.feature')).toBeVisible();
      await expect(page.getByTestId(`component.onboarding.preview.${feature}`)).toBeVisible();
    });
  });

  test('the illustrated dream globe responds to rotation and keeps the sheet open', async ({ page }, testInfo) => {
    await openDemo(page, 'capture');
    const card = page.getByTestId('component.onboarding.globeCard.1');
    await expect(card).toBeVisible();
    const before = await card.boundingBox();
    await page.getByTestId('btn.onboarding.globe.next').click();
    await expect.poll(async () => Math.abs((await card.boundingBox())!.x - before!.x)).toBeGreaterThan(5);
    await expect(page.getByTestId('sheet.onboarding.feature')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('globe-rotated.png') });
    await leaveStories(page);
  });

  test('Raconter lets an illustration reveal its journal entry and return to the globe', async ({ page }, testInfo) => {
    await openDemo(page, 'capture');
    const preview = await page.getByTestId('component.onboarding.preview.capture').boundingBox();
    expect(preview!.width).toBeGreaterThanOrEqual(page.viewportSize()!.width - 49);
    await page.getByTestId('btn.onboarding.globeCard.1').click();
    const entry = page.getByTestId('component.onboarding.dreamEntry');
    await expect(entry).toBeVisible();
    await expect(entry).toContainText('Flying over the harbour');
    await expect(page.getByText('Tap a picture to read the dream.')).toHaveCount(0);
    await expect(page.getByTestId('component.onboarding.dreamGlobe')).toHaveCount(0);
    await expect(page.getByTestId('btn.onboarding.feature.close')).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: testInfo.outputPath('capture-illustrated-entry.png') });
    // Both ways into Connect, its chapter button and the footer, share one reading position.
    const thursday = page.getByTestId('component.onboarding.story.connect.1');
    await page.getByTestId('btn.onboarding.feature.connect').click();
    await expect(page.getByTestId('component.onboarding.story.connect.0')).toBeVisible();
    await page.getByTestId('btn.onboarding.story.skip').click();
    await expect(thursday).toBeVisible();
    await expect(entry).toHaveCount(0);
    await page.getByTestId('btn.onboarding.feature.capture').click();
    await expect(entry).toContainText('Flying over the harbour');
    await expect(thursday).toHaveCount(0);
    await page.getByTestId('btn.onboarding.dreamEntry.back').click();
    await expect(entry).toHaveCount(0);
    await expect(page.getByTestId('component.onboarding.dreamGlobe')).toBeVisible();
    await expect(page.getByTestId('btn.onboarding.globeCard.1')).toBeFocused();
    await page.getByTestId('btn.onboarding.story.continue').click();
    await expect(thursday).toBeVisible();
    await expect(page.getByTestId('btn.onboarding.story.next')).toBeEnabled();
    await leaveStories(page);
  });

  test('a reduced-motion illustration remains touchable without the globe', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 320, height: 568 });
    await page.reload();
    await openDemo(page, 'capture');
    await page.getByTestId('btn.onboarding.globeCard.0').click();
    await expect(page.getByTestId('component.onboarding.dreamEntry')).toContainText('The staircase');
    await expect(page.getByTestId('btn.onboarding.feature.close')).toBeInViewport({ ratio: 1 });
    await page.getByTestId('btn.onboarding.dreamEntry.back').click();
    await expect(page.getByTestId('component.onboarding.dreamExamples')).toBeVisible();
    await expect(page.getByTestId('btn.onboarding.globeCard.0')).toBeFocused();
    await leaveStories(page);
  });

  test('a small screen with reduced motion can read and close all explanations', async ({ page }, testInfo) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 320, height: 568 });
    await page.reload();
    await visitEachStory(page, async feature => {
      await readToExample(page, feature);
      await expect(page.getByTestId(`component.onboarding.preview.${feature}`)).toBeVisible();
      await expectCloseButton(page);
      if (feature === 'capture') {
        await expect(page.getByTestId('component.onboarding.dreamExamples')).toBeVisible();
        await expect(page.getByTestId('btn.onboarding.globe.next')).toHaveCount(0);
      }
      await page.mouse.move(160, 480);
      await page.mouse.wheel(0, 600);
      await expectCloseButton(page);
      await page.screenshot({ path: testInfo.outputPath(`small-reduced-${feature}.png`) });
    });
  });

  test('a short screen restores the visible part of the selected nights on return', async ({ page }) => {
    // Let Date.now advance between scroll events. The fixture fixes the date for
    // screenshots, but React Native Web throttles scroll events using that clock.
    await page.clock.install({ time: new Date('2026-10-02T12:00:00+02:00') });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 320, height: 568 });
    await page.reload();
    await openDemo(page, 'connect');
    await page.getByTestId('btn.onboarding.constellation.symbol.house').click();
    const detail = page.getByTestId('component.onboarding.constellation.selection');
    await detail.scrollIntoViewIfNeeded();
    await expect(detail).toBeInViewport({ ratio: 0.9 });
    const y = (await detail.boundingBox())!.y;
    await page.getByTestId('btn.onboarding.feature.explore').click();
    await expect(detail).toHaveCount(0);
    await page.getByTestId('btn.onboarding.feature.connect').click();
    await expect(detail).toContainText('Returns every night');
    await expect.poll(async () => Math.abs((await detail.boundingBox())!.y - y)).toBeLessThan(2);
    await expect(detail).toBeInViewport({ ratio: 0.9 });
  });

  test('the constellation example hands the three nights to the reader, one symbol at a time', async ({ page }, testInfo) => {
    await openDemo(page, 'connect');
    const selection = page.getByTestId('component.onboarding.constellation.selection');
    // The example is the chapter's promise, not a replay: no night stepper, all three nights at once.
    await expect(page.getByText('A thread appears.')).toBeVisible();
    await expect(page.getByTestId('btn.onboarding.constellation.previous')).toHaveCount(0);
    await expect(page.getByTestId('btn.onboarding.constellation.next')).toHaveCount(0);
    // The house is the thread: each night tells its own part of it.
    await page.getByTestId('btn.onboarding.constellation.symbol.house').click();
    await expect(selection).toContainText('Returns every night');
    await expect(selection).toContainText('Monday · Behind the door, an unknown house.');
    await expect(selection).toContainText('Thursday · It returns, by the water.');
    await expect(selection).toContainText('Saturday · Back again. A cat guards the doorstep.');
    // The other symbols pass once and say something different from the house.
    await page.getByTestId('btn.onboarding.constellation.symbol.door').click();
    await expect(selection).toContainText('Only one night');
    await expect(selection).toContainText('Monday · The blue door opens. The house appears.');
    await expect(selection).not.toContainText('Thursday');
    await page.screenshot({ path: testInfo.outputPath('constellation-related-dreams.png') });
    await page.getByTestId('btn.onboarding.constellation.symbol.cat').click();
    await expect(selection).toContainText('First appearance');
    await expect(selection).toContainText('Saturday · A cat waits for you, as if it knew you.');
    await leaveStories(page);
  });

  // Product change (owner, 2026-10-24, 2026-11-30): pages turn by themselves the first time,
  // and both ways under the reader's hand. The header's back control returns one page, and
  // from a chapter's first page it reopens the previous chapter's example; the stories' very
  // first page has nothing behind it. A page come back to waits for the reader, with its button.
  test('a story turns back page by page and across chapters, and a page come back to offers its button', async ({ page }) => {
    await startStory(page);
    const next = page.getByTestId('btn.onboarding.story.next');
    const back = page.getByTestId('btn.onboarding.story.back');
    // Read for the first time, a told page offers no button: it turns by itself.
    await expect(next).toBeDisabled();
    await expect(back).toHaveCount(0);
    await turnPage(page, 'capture', 1);
    await turnPage(page, 'capture', 2);
    await expect(back).toHaveAccessibleName('Back');
    await back.click();
    await expect(page.getByTestId('component.onboarding.story.capture.1')).toBeVisible();
    // Read once, the page waits for the reader: its button is there at once and names what comes next.
    await expect(next).toBeEnabled({ timeout: 500 });
    await expect(next).toHaveAccessibleName('How do you keep it?');
    // The skip fades out where the button is ready: still in place, no longer taking taps.
    await expect(page.getByTestId('btn.onboarding.story.skip')).toBeDisabled({ timeout: 500 });
    await next.click();
    await expect(page.getByTestId('component.onboarding.story.capture.2')).toBeVisible();
    await next.click();
    await expect(page.getByTestId('component.onboarding.dreamGlobe')).toBeVisible();
    await page.getByTestId('btn.onboarding.story.continue').click();
    await expect(page.getByTestId('component.onboarding.story.connect.0')).toBeVisible();
    // Back from the next chapter's first page is the example read just before it.
    await back.click();
    await expect(page.getByTestId('component.onboarding.story.capture.3')).toBeVisible();
    await expect(page.getByTestId('component.onboarding.dreamGlobe')).toBeVisible();
    for (const step of [2, 1, 0]) {
      await back.click();
      await expect(page.getByTestId(`component.onboarding.story.capture.${step}`)).toBeVisible();
    }
    await expect(back).toHaveCount(0);
    await expect(page.getByTestId('sheet.onboarding.feature')).toBeVisible();
    await leaveStories(page);
  });

  test('reduced motion makes every story available as manual steps on a small screen', async ({ page }, testInfo) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 320, height: 568 });
    await page.reload();
    await visitEachStory(page, async feature => {
      const names = { capture: 'Tell', connect: 'Connect', explore: 'Explore' };
      for (const [chapter, name] of Object.entries(names)) {
        const button = page.getByTestId(`btn.onboarding.feature.${chapter}`);
        await expect(button).toHaveRole('button');
        await expect(button).toHaveAccessibleName(name);
        await expect(button).toBeInViewport({ ratio: 0.99 });
      }
      const selected = page.getByTestId(/^btn\.onboarding\.feature\./)
        .and(page.locator('[aria-selected="true"], [aria-pressed="true"]'));
      await expect(selected).toHaveAccessibleName(names[feature]);
      for (const step of [0, 1, 2]) {
        await expect(page.getByTestId(`component.onboarding.story.${feature}.${step}`)).toBeVisible();
        await expectCloseButton(page);
        await page.getByTestId('btn.onboarding.story.next').click();
      }
      await expect(page.getByTestId(`component.onboarding.story.${feature}.3`)).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath(`manual-${feature}.png`) });
    });
  });

  // A told page turns by itself, but never under the reader's finger: touching a symbol holds it.
  test('the waiting story never replaces the symbol the reader chose', async ({ page }) => {
    // The page clock holds the story's timers from its opening: each step moves it on in
    // half-second rounds, so the page answers between them.
    await page.clock.install();
    const advance = async (ms: number) => { for (let ran = 0; ran < ms; ran += 500) await page.clock.runFor(500); };
    const advanceUntil = async (shown: Locator, budget: number) => {
      for (let ran = 0; ran < budget && !await shown.isVisible(); ran += 500) await page.clock.runFor(500);
      await expect(shown).toBeVisible();
    };
    await page.getByTestId('btn.onboarding.intro.next').click();
    await advanceUntil(page.getByTestId('component.onboarding.story.capture.0'), 5_000);
    await page.getByTestId('btn.onboarding.feature.connect').click();
    await advanceUntil(page.getByTestId('component.onboarding.story.connect.0'), 5_000);
    // Untouched, Monday turns to Thursday by itself, its button never offered.
    const thursday = page.getByTestId('component.onboarding.story.connect.1');
    await advanceUntil(thursday, 20_000);
    await expect(page.getByTestId('btn.onboarding.story.next')).toBeDisabled();
    // Thursday, touched, waits for the reader well past its own turn (under 4 s).
    await page.getByTestId('btn.onboarding.constellation.symbol.water').click();
    await advance(15_000);
    await expect(thursday).toBeVisible();
    await expect(page.getByTestId('component.onboarding.story.connect.2')).toHaveCount(0);
    const selection = page.getByTestId('component.onboarding.constellation.selection');
    await expect(selection).toContainText('Water');
    await expect(selection).toContainText('First appearance');
    const explorer = page.getByTestId('component.onboarding.story.explore.0');
    await page.getByTestId('btn.onboarding.feature.explore').click();
    await advanceUntil(explorer, 5_000);
    await advance(500);
    await expect(thursday).toHaveCount(0);
    await page.getByTestId('btn.onboarding.feature.connect').click();
    await advanceUntil(thursday, 5_000);
    await advance(500);
    await expect(selection).toContainText('Water');
    await expect(selection).toContainText('Thursday · The water rises up to the house.');
    const water = await page.getByTestId('btn.onboarding.constellation.symbol.water').boundingBox();
    expect((await selection.boundingBox())!.y).toBeGreaterThan(water!.y + water!.height);
    await expect(page.getByTestId('btn.onboarding.story.next')).toBeEnabled();
    // Even an untouched scene waits for a gesture when resumed.
    await page.getByTestId('btn.onboarding.feature.explore').click();
    await advanceUntil(explorer, 5_000);
    await advance(10_000);
    await expect(explorer).toBeVisible();
    await expect(page.getByTestId('btn.onboarding.story.next')).toBeEnabled();
  });
});

// The welcome screen keeps the copy above Write and the secondary links below it.
// At default text size, neither step should require scrolling to reach its actions.
const shortWindowTest = createParityTest({ timezoneId: 'Europe/Paris' });
for (const viewport of [{ width: 382, height: 678 }, { width: 375, height: 667 }, { width: 320, height: 568 }]) {
  shortWindowTest.use({ viewport });
  shortWindowTest(`at ${viewport.width}x${viewport.height} the welcome copy, actions, links and last path stay clear of each other`, async ({ page }, testInfo) => {
    const gap = (above: string, below: string) => page.evaluate(([aboveId, belowId]) => {
      const rect = (id: string) => document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect();
      const [upper, lower] = [rect(aboveId), rect(belowId)];
      return upper && lower ? lower.top - upper.bottom : Number.NEGATIVE_INFINITY;
    }, [above, below]);
    // As openOnboarding does, at this window's size: a fixed theme, then no startup overlay.
    await page.clock.setFixedTime(new Date('2026-10-02T12:00:00+02:00'));
    await page.goto('/');
    await expect(page.getByTestId('btn.onboarding.privacy')).toBeVisible();
    await expect(page.getByText('NOCTALIA', { exact: true })).toHaveCount(0);
    const intro = page.getByTestId('component.onboarding.intro');
    // Measure the settled copy, including the subtitle that arrives last.
    await intro.evaluate(async (node) => {
      await Promise.allSettled(node.getAnimations({ subtree: true }).map(animation => animation.finished));
    });
    await expect(page.getByTestId('btn.onboarding.skip')).toBeInViewport({ ratio: 0.99 });
    await expect.poll(() => gap('component.onboarding.intro', 'btn.onboarding.intro.write')).toBeGreaterThanOrEqual(16);
    for (const text of ['Your dreams have', 'a story', 'A few words are enough to start.']) {
      await expect(intro.getByText(text, { exact: true })).toBeInViewport({ ratio: 0.99 });
    }
    const nextLabel = process.env.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED === 'true' ? 'Watch the demo' : 'Choose an activity';
    for (const [id, label, role] of [
      ['intro.write', 'Write my dream', 'button'], ['intro.next', nextLabel, 'button'],
      ['signIn', 'Sign in', 'link'], ['privacy', 'Privacy', 'button'],
    ] as const) {
      const control = page.getByTestId(`btn.onboarding.${id}`);
      await expect(control).toHaveRole(role);
      await expect(control).toBeInViewport({ ratio: 0.99 });
      await expect(control.getByText(label, { exact: true })).toBeInViewport({ ratio: 0.99 });
    }
    await expect.poll(() => gap('btn.onboarding.intro.write', 'btn.onboarding.intro.next')).toBeGreaterThanOrEqual(0);
    for (const link of ['signIn', 'privacy']) {
      await expect.poll(() => gap('btn.onboarding.intro.next', `btn.onboarding.${link}`)).toBeGreaterThanOrEqual(0);
    }
    await page.screenshot({ path: testInfo.outputPath('short-window-welcome.png') });
    await page.getByTestId('btn.onboarding.intro.next').click();
    // The demo opens on the first visit when enabled.
    if (process.env.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED === 'true') await leaveStories(page);
    await expect(page.getByTestId('component.onboarding.path')).toBeVisible();
    await expect.poll(() => gap('btn.onboarding.path.dictionary', 'btn.onboarding.primary')).toBeGreaterThanOrEqual(16);
    await expect(page.getByTestId('btn.onboarding.primary')).toBeInViewport({ ratio: 0.99 });
    for (const path of ['analyze', 'memory', 'dictionary']) {
      const option = page.getByTestId(`btn.onboarding.path.${path}`);
      await expect(option).toBeInViewport({ ratio: 0.99 });
      await option.click();
      await expect(option).toHaveAttribute('aria-checked', 'true');
      await expect(page.getByTestId('btn.onboarding.primary')).toContainText('Continue');
    }
    await page.screenshot({ path: testInfo.outputPath('short-window-path.png') });
  });
}
