// Historical UI assertions, run on the public TesterArmy web surface.
import { createParityTest, expect } from '../web-parity-fixtures';
import { answerExample, expectCloseButton, footerOffset, keepReading, leaveStories, openOnboarding, readToExample, startStory, turnPage, visitEachStory } from '../onboarding-fixtures';
const test = createParityTest();

test.use({ timezoneId: 'Europe/Paris' });

test.beforeEach(openOnboarding);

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
        await expect(page.getByTestId('btn.onboarding.story.continue')).toContainText('Step through the door');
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
        await expect(page.getByTestId('btn.onboarding.story.continue')).toContainText('Step through the door');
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
