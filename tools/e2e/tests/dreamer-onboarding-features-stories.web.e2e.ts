// Historical UI assertions, run on the public TesterArmy web surface.
import type { Locator } from 'playwright/test';
import { createParityTest, expect } from '../web-parity-fixtures';
import { answerExample, expectCloseButton, footerOffset, keepReading, leaveStories, openOnboarding, openOnboardingAt, readToExample, reply, startStory, turnPage, visitEachStory } from '../onboarding-fixtures';
const test = createParityTest();

test.use({ timezoneId: 'Europe/Paris' });

test.beforeEach(openOnboarding);

// Visibility alone permits clipping by the sheet's scroll view. Measure the
// whole selection, its caption when present, and the footer in reading order.
async function expectClearAboveButton(detail: Locator, lines: string[], button: Locator, caption?: Locator) {
  await expect(button).toBeEnabled();
  for (const text of lines) await expect(detail.getByText(text, { exact: true })).toBeInViewport({ ratio: 0.999 });
  if (caption) await caption.evaluate(async (node) => {
    await Promise.allSettled(node.getAnimations({ subtree: true }).map(animation => animation.finished));
  });
  const blocks = caption ? [detail, caption, button] : [detail, button];
  for (const block of blocks) await expect(block).toBeInViewport({ ratio: 0.999 });
  const boxes = await Promise.all(blocks.map(block => block.boundingBox()));
  for (let i = 1; i < boxes.length; i++) {
    const above = boxes[i - 1]!;
    expect(boxes[i]!.y).toBeGreaterThan(above.y + above.height);
  }
  // Catch automatic scrolling as well as content cut off below the fold.
  expect(await detail.evaluate((node) => {
    const sheet = node.closest('[data-testid="sheet.onboarding.feature"]');
    let distance = 0;
    for (let parent = node.parentElement; parent && parent !== sheet; parent = parent.parentElement) {
      distance += Math.abs(parent.scrollTop);
    }
    return distance;
  })).toBe(0);
}

const pocoViewport = { width: 400, height: 869 };
for (const locale of ['fr-FR', 'en-US'] as const) {
  const french = locale === 'fr-FR';
  const poco = createParityTest({ locale, viewport: pocoViewport, timezoneId: 'Europe/Paris' });
  poco.skip(process.env.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED !== 'true', 'Feature sheets are switched off for this bundle.');
  poco.beforeEach(({ page }) => openOnboardingAt(page, pocoViewport));
  poco(`Poco 400×869 keeps Thursday and all three nights above the button without scrolling (${locale})`, async ({ page }, info) => {
    const detail = page.getByTestId('component.onboarding.constellation.selection');
    const skip = page.getByTestId('btn.onboarding.story.skip');
    const next = page.getByTestId('btn.onboarding.story.next');
    const proceed = page.getByTestId('btn.onboarding.story.continue');
    const skipToExample = async (feature: 'capture' | 'explore') => {
      for (const step of [1, 2, 3]) {
        await skip.click();
        await expect(page.getByTestId(`component.onboarding.story.${feature}.${step}`)).toBeVisible();
      }
    };
    const revisit = async () => {
      await page.getByTestId('btn.onboarding.feature.capture').click();
      await expect(detail).toHaveCount(0);
      await page.getByTestId('btn.onboarding.feature.connect').click();
      await expect(page.getByTestId('component.onboarding.preview.capture')).toHaveCount(0);
    };
    await startStory(page);
    await skipToExample('capture');
    await expect(proceed).toHaveAccessibleName(french ? 'Relier les rêves' : 'Connect the dreams');
    await proceed.click();
    await skip.click();
    const thursday = page.getByTestId('component.onboarding.story.connect.1');
    await thursday.getByTestId('btn.onboarding.constellation.symbol.water').click();
    const caption = reply(thursday, french ? 'La maison revient, au bord de l’eau.' : 'The house returns, by the water.');
    const water = french
      ? ['Eau · Première apparition', 'Jeudi · L’eau monte jusqu’à la maison.']
      : ['Water · First appearance', 'Thursday · The water rises up to the house.'];
    for (const returning of [false, true]) {
      if (returning) await revisit();
      await expectClearAboveButton(detail, water, next, caption);
    }
    await page.screenshot({ path: info.outputPath('thursday-water.png') });
    await next.click();
    await skip.click();
    await page.getByTestId('component.onboarding.story.connect.3').getByTestId('btn.onboarding.constellation.symbol.house').click();
    const house = french ? [
      'Maison · Revient chaque nuit',
      'Lundi · Derrière la porte, une maison inconnue.',
      'Jeudi · Elle revient, au bord de l’eau.',
      'Samedi · Encore elle. Un chat garde le seuil.',
    ] : [
      'House · Returns every night',
      'Monday · Behind the door, an unknown house.',
      'Thursday · It returns, by the water.',
      'Saturday · Back again. A cat guards the doorstep.',
    ];
    for (const returning of [false, true]) {
      if (returning) await revisit();
      await expectClearAboveButton(detail, house, proceed);
    }
    await page.screenshot({ path: info.outputPath('house-nights.png') });
    await expect(page.getByTestId('btn.onboarding.story.leave')).toHaveAccessibleName(french ? 'Passer la démo' : 'Skip the demo');
    expect(await keepReading(page)).toBe(french
      ? 'Quitter la démo ?\n\nTu pourras revoir la démo dans Paramètres → Mon expérience.'
      : 'Leave the demo?\n\nYou can replay the demo in Settings → My experience.');
    await expect(proceed).toHaveAccessibleName(french ? 'Explorer la porte bleue' : 'Explore the blue door');
    await proceed.click();
    await skipToExample('explore');
    await expect(skip).toHaveAccessibleName(french ? 'Continuer sans répondre' : 'Continue without answering');
    await page.getByTestId('btn.onboarding.dialogue.home').click();
    await expect(proceed).toHaveAccessibleName(french ? 'Choisir une activité' : 'Choose an activity');
    await proceed.click();
    await expect(page.getByTestId('component.onboarding.path')).toBeVisible();
  });
}

test.describe('feature sheet previews', () => {
  test.skip(process.env.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED !== 'true', 'Feature sheets are switched off for this bundle.');

  // Product change (owner, 2026-11-30): the told pages turn by themselves, once their scene has
  // played and their sentence has had time to be read. Only an example waits for the reader.
  test('the three stories play by themselves into their interactive examples, which wait for the reader', async ({ page }, testInfo) => {
    await visitEachStory(page, async feature => {
      // No button is offered on a told page: the story carries on.
      await expect(page.getByTestId('btn.onboarding.story.next')).toBeDisabled();
      await readToExample(page, feature);
      await page.screenshot({ path: testInfo.outputPath(`story-${feature}-3.png`) });
      if (feature === 'capture') await expect(page.getByTestId('component.onboarding.dreamGlobe')).toBeVisible();
      // The example waits for the reader: touching the house follows its thread.
      if (feature === 'connect') {
        await page.getByTestId('btn.onboarding.constellation.symbol.house').click();
        await expect(page.getByTestId('component.onboarding.constellation.selection')).toContainText('Returns every night');
      }
      if (feature === 'explore') await expect(page.getByTestId('btn.onboarding.dialogue.home')).toBeVisible();
      await expectCloseButton(page);
    });
  });

  // Product change (owner, 2026-10-10): the last story ends at the blue door, which opens
  // on the path. Product change (owner, 2026-10-24): the "Start over" link under it is gone.
  test('the three chapters continue in order within the feature sheet and end through the door', async ({ page }, testInfo) => {
    await startStory(page);
    for (const feature of ['capture', 'connect', 'explore']) {
      await expect(page.getByTestId(`component.onboarding.story.${feature}.0`)).toBeVisible();
      await expectCloseButton(page);
      await readToExample(page, feature);
      // Product change (owner, 2026-10-24): the door opens once the reader has answered.
      if (feature === 'explore') await answerExample(page);
      await page.getByTestId('btn.onboarding.story.continue').scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath(`chapter-${feature}.png`) });
      if (feature === 'explore') {
        await expect(page.getByTestId('btn.onboarding.story.continue')).toContainText('Choose an activity');
      }
      await page.getByTestId('btn.onboarding.story.continue').click();
    }
    await expect(page.getByTestId('sheet.onboarding.feature')).toHaveCount(0);
    await expect(page.getByTestId('component.onboarding.path')).toBeVisible();
  });

  test('the demo presents each chapter in order before the path', async ({ page }) => {
    await expect(page.getByTestId('btn.onboarding.intro.next')).toContainText('Watch the demo');
    await page.getByTestId('btn.onboarding.intro.next').click();
    for (const feature of ['capture', 'connect', 'explore']) {
      await expect(page.getByTestId(`component.onboarding.story.${feature}.0`)).toBeVisible();
      await readToExample(page, feature);
      if (feature === 'explore') {
        await answerExample(page);
        await expect(page.getByTestId('btn.onboarding.story.continue')).toContainText('Choose an activity');
      }
      await page.getByTestId('btn.onboarding.story.continue').click();
    }
    await expect(page.getByTestId('sheet.onboarding.feature')).toHaveCount(0);
    await expect(page.getByTestId('component.onboarding.path')).toBeVisible();
  });

  test('chapter buttons resume the last page and Back retraces each visit', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    await startStory(page);
    await turnPage(page, 'capture', 1);
    const tell = page.getByTestId('btn.onboarding.feature.capture');
    const explore = page.getByTestId('btn.onboarding.feature.explore');
    const back = page.getByTestId('btn.onboarding.story.back');
    const scene = (step: string) => page.getByTestId(`component.onboarding.story.${step}`);
    // Tapping the current chapter keeps the reader's place.
    await tell.click();
    await expect(scene('capture.0')).toHaveCount(0);
    await expect(scene('capture.1')).toBeVisible();
    await explore.click();
    await expect(scene('explore.0')).toBeVisible();
    await turnPage(page, 'explore', 1);
    // Let the outgoing scene unmount before checking what a new visit restores.
    await expect(scene('capture.1')).toHaveCount(0);
    await tell.click();
    await expect(scene('capture.1')).toBeVisible();
    await expect(scene('explore.1')).toHaveCount(0);
    await explore.click();
    await expect(scene('explore.1')).toBeVisible();
    for (const step of ['capture.1', 'explore.1', 'explore.0', 'capture.1', 'capture.0']) {
      await expect(scene(step)).toHaveCount(0);
      await back.click();
      await expect(scene(step)).toBeVisible();
    }
    await expect(back).toHaveCount(0);
    await leaveStories(page);
  });

  test('closing the demo asks first, moves on, and the stories are not told twice', async ({ page }) => {
    await page.getByTestId('btn.onboarding.intro.next').click();
    await expect(page.getByTestId('component.onboarding.story.capture.0')).toBeVisible();
    await keepReading(page);
    await expect(page.getByTestId('component.onboarding.story.capture.0')).toBeVisible();
    await leaveStories(page);
    await page.getByTestId('btn.onboarding.back').click();
    await expect(page.getByTestId('component.onboarding.intro')).toBeVisible();
    await expect(page.getByTestId('btn.onboarding.intro.next')).toContainText('Choose an activity');
    await page.getByTestId('btn.onboarding.intro.next').click();
    await expect(page.getByTestId('component.onboarding.path')).toBeVisible();
    await expect(page.getByTestId('sheet.onboarding.feature')).toHaveCount(0);
  });

  test('turning a page never moves the button under the thumb', async ({ page }) => {
    const offset = (id: string) => footerOffset(page, id);
    await startStory(page);
    await expectCloseButton(page);
    await turnPage(page, 'capture', 1);
    await turnPage(page, 'capture', 2);
    // A page come back to offers its button: it is where the example's will be.
    await page.getByTestId('btn.onboarding.story.back').click();
    await expect(page.getByTestId('component.onboarding.story.capture.1')).toBeVisible();
    const next = page.getByTestId('btn.onboarding.story.next');
    await expect(next).toBeEnabled();
    const told = await offset('btn.onboarding.story.next');
    await next.click();
    await expect(page.getByTestId('component.onboarding.story.capture.2')).toBeVisible();
    await expect(next).toBeEnabled();
    expect(Math.abs(await offset('btn.onboarding.story.next') - told)).toBeLessThanOrEqual(1);
    await next.click();
    await expect(page.getByTestId('component.onboarding.story.capture.3')).toBeVisible();
    await expect(page.getByTestId('btn.onboarding.story.continue')).toBeEnabled();
    expect(Math.abs(await offset('btn.onboarding.story.continue') - told)).toBeLessThanOrEqual(1);
    await leaveStories(page);
  });
});
