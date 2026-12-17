// Historical UI assertions, run on the public TesterArmy web surface.
import { createParityTest, expect } from '../web-parity-fixtures';
import { answerExample, footerOffset, leaveStories, openDemo, openOnboarding, reply, startStory } from '../onboarding-fixtures';
const test = createParityTest();

test.use({ timezoneId: 'Europe/Paris' });

test.beforeEach(openOnboarding);

test.describe('feature sheet previews', () => {
  test.skip(process.env.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED !== 'true', 'Feature sheets are switched off for this bundle.');

  // Product change (owner, 2026-10-24, 2026-11-30): a told page turns by itself; its skip turns
  // it at once, one page at a time. An example has nothing to skip, except Explorer's
  // unanswered one, where skipping ends the stories through the door.
  test('skipping turns one told page without waiting, and the unanswered Explorer example ends on the path', async ({ page }) => {
    await startStory(page);
    const continueButton = page.getByTestId('btn.onboarding.story.continue');
    const skip = page.getByTestId('btn.onboarding.story.skip');
    await expect(page.getByTestId('component.onboarding.story.capture.0')).toBeVisible();
    await expect(skip).toHaveAccessibleName('Skip this step');
    await skip.click();
    await expect(page.getByTestId('component.onboarding.story.capture.1')).toBeVisible();
    await expect(page.getByTestId('component.onboarding.story.connect.0')).toHaveCount(0);
    for (const step of [2, 3]) {
      await skip.click();
      await expect(page.getByTestId(`component.onboarding.story.capture.${step}`)).toBeVisible();
    }
    await expect(page.getByTestId('component.onboarding.dreamGlobe')).toBeVisible();
    // A chapter's example has nothing to skip: its button is the way on.
    await expect(skip).toHaveCount(0);
    await continueButton.click();
    for (const feature of ['connect', 'explore']) {
      for (const step of [1, 2, 3]) {
        await skip.click();
        await expect(page.getByTestId(`component.onboarding.story.${feature}.${step}`)).toBeVisible();
      }
      if (feature === 'connect') await continueButton.click();
    }
    // Unanswered, Explorer's example waits for the reader; skipping goes on without an answer.
    await expect(continueButton).toBeDisabled();
    await expect(skip).toHaveAccessibleName('Continue without answering');
    await skip.click();
    await expect(page.getByTestId('sheet.onboarding.feature')).toHaveCount(0);
    await expect(page.getByTestId('component.onboarding.path')).toBeVisible();
  });

  // Product change (owner, 2026-10-24): "À toi" chooses nothing in advance. The story waits
  // for the reader's answer and Noctalia's reply. Back within Explorer starts the choice over.
  test('the Explorer example waits for an answer, then forgets it when the page is turned back', async ({ page }) => {
    await openDemo(page, 'explore');
    const continueButton = page.getByTestId('btn.onboarding.story.continue');
    const followup = page.getByTestId('component.onboarding.dialogue.followup');
    const start = page.getByTestId('btn.onboarding.dialogue.start');
    const home = page.getByTestId('btn.onboarding.dialogue.home');
    const expectUnanswered = async () => {
      await expect(page.getByTestId('component.onboarding.story.explore.3')).toBeVisible();
      await expect(page.getByTestId('text.onboarding.dialogue.question')).toBeVisible();
      for (const choice of [start, home]) {
        await expect(choice).toHaveRole('radio');
        await expect(choice).toHaveAttribute('aria-checked', 'false');
      }
      await expect(followup).toHaveCount(0);
      await expect(page.getByTestId('text.onboarding.dialogue.closing')).toHaveCount(0);
      await expect(continueButton).toBeDisabled();
      // Until the reader answers, the last chapter can still be skipped.
      await expect(page.getByTestId('btn.onboarding.story.skip')).toBeEnabled();
    };
    await expectUnanswered();
    await home.click();
    await expect(home).toHaveAttribute('aria-checked', 'true');
    await expect(start).toHaveAttribute('aria-checked', 'false');
    // Noctalia is still answering: the button waits for the reply and its closing line.
    await expect(continueButton).toBeDisabled();
    await expect(reply(followup, 'What do you miss about that house?')).toBeVisible();
    const keep = page.getByTestId('text.onboarding.dialogue.closing');
    await expect(keep).toBeVisible();
    await keep.click();
    await expect(keep).toHaveAttribute('aria-checked', 'true');
    await expect(continueButton).toBeEnabled();
    await expect(page.getByTestId('btn.onboarding.story.skip')).toHaveCount(0);
    await page.getByTestId('btn.onboarding.story.back').click();
    await expect(page.getByTestId('component.onboarding.story.explore.2')).toBeVisible();
    // A page already read keeps its button when the reader comes back to it.
    await page.getByTestId('btn.onboarding.story.next').click();
    await expectUnanswered();
    // Choosing the same answer again starts a fresh reply and a fresh opt-in.
    await home.click();
    await expect(keep).toHaveAttribute('aria-checked', 'false');
    await expect(continueButton).toBeEnabled();
    await leaveStories(page);
  });

  test('Explorer shows both choices on a small phone and asks about the selected association only once', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    await startStory(page, 'explore');
    const next = page.getByTestId('btn.onboarding.story.next');
    await next.click();
    await expect(page.getByTestId('component.onboarding.story.explore.1')).toBeVisible();
    await next.click();
    const example = page.getByTestId('component.onboarding.story.explore.2');
    await expect(reply(example, 'You picture a fresh start, but you still hesitate.')).toBeVisible();
    const question = 'What would make you want to walk through that door?';
    await expect(reply(example, question)).toHaveCount(0);
    await next.click();
    for (const choice of ['start', 'home']) {
      const option = page.getByTestId(`btn.onboarding.dialogue.${choice}`);
      await expect(option).toBeInViewport({ ratio: 0.99 });
      await expect.poll(() => option.evaluate(node => {
        const bounds = node.getBoundingClientRect();
        return node.contains(document.elementFromPoint(bounds.left + bounds.width / 2, bounds.bottom - 3));
      })).toBe(true);
    }
    const followup = page.getByTestId('component.onboarding.dialogue.followup');
    const keep = page.getByTestId('text.onboarding.dialogue.closing');
    await page.getByTestId('btn.onboarding.dialogue.home').click();
    await expect(reply(followup, 'What do you miss about that house?')).toBeVisible();
    await keep.click();
    await expect(keep).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('btn.onboarding.dialogue.start').click();
    await expect(reply(followup, question)).toBeVisible();
    await expect(keep).toHaveAttribute('aria-checked', 'false');
    await expect(keep).toBeEnabled();
    await page.screenshot({ path: testInfo.outputPath('explore-personal-association.png') });
    await leaveStories(page);
  });

  test('only an explicitly kept question follows the reader into the first draft, outside their words', async ({ page }) => {
    await openDemo(page, 'explore');
    await answerExample(page);
    const keep = page.getByTestId('text.onboarding.dialogue.closing');
    await expect(keep).toHaveRole('checkbox');
    await expect(keep).toHaveAttribute('aria-checked', 'false');
    await keep.click();
    await expect(keep).toHaveAttribute('aria-checked', 'true');
    // Visiting another chapter preserves both the answer and the separate opt-in.
    await page.getByTestId('btn.onboarding.feature.capture').click();
    await expect(page.getByTestId('component.onboarding.story.capture.0')).toBeVisible();
    await expect(keep).toHaveCount(0);
    await page.getByTestId('btn.onboarding.feature.explore').click();
    await expect(page.getByTestId('component.onboarding.story.explore.3')).toBeVisible();
    await expect(page.getByTestId('btn.onboarding.dialogue.home')).toHaveAttribute('aria-checked', 'true');
    await expect(keep).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('btn.onboarding.story.continue').click();
    await page.getByTestId('btn.onboarding.path.memory').click();
    await page.getByTestId('btn.onboarding.primary').click();
    const note = page.getByTestId('recording-door-question');
    const toggle = page.getByTestId('recording-door-question-toggle');
    const draft = page.getByTestId('input.dreamTranscript');
    await expect(note).toContainText('What do you miss about that house?');
    await expect(draft).toHaveValue('');
    await expect(page.getByTestId('btn.saveDream')).toBeDisabled();
    await page.getByTestId('btn.recording.inputMode.voice').click();
    await expect(page.getByTestId('capture-chat-thread').getByTestId('recording-door-question')).toBeVisible();
    await expect(page.getByTestId('recording-conversation-answer')).toHaveValue('');
    await toggle.click();
    await expect(note).toHaveCount(0);
    await page.getByTestId('btn.recording.inputMode.text').click();
    await expect(note).toHaveCount(0);
    const words = 'The sound of the sea came through the window.';
    await draft.fill(words);
    await toggle.click();
    await expect(note).toContainText('What do you miss about that house?');
    await expect(draft).toHaveValue(words);
    await page.getByTestId('btn.recording.clearDream').click();
    await expect(page.getByTestId('capture-clear-sheet')).toBeVisible();
    await expect(draft).toHaveValue(words);
    await page.getByTestId('capture-clear-confirm').click();
    await expect(draft).toHaveValue('');
    await expect(toggle).toHaveCount(0);
  });

  // The Explorer example waits for an answer: its button keeps its place before the answer
  // and once it has arrived, so "Step through the door" does not move under the thumb.
  test('the Explorer example keeps its button in place, before and after the answer', async ({ page }) => {
    const offset = (id: string) => footerOffset(page, id);
    await openDemo(page, 'explore');
    const before = await offset('btn.onboarding.story.continue');
    await answerExample(page);
    expect(Math.abs(await offset('btn.onboarding.story.continue') - before)).toBeLessThanOrEqual(1);
    // Choosing an association alone does not carry its question.
    await page.getByTestId('btn.onboarding.story.continue').click();
    await page.getByTestId('btn.onboarding.primary').click();
    await expect(page.getByTestId('input.dreamTranscript')).toBeEnabled();
    await expect(page.getByTestId('recording-door-question-toggle')).toHaveCount(0);
  });

  // Product change (owner, 2026-10-24): once answered, the door stays in view where the screen
  // has room for it, smaller, and the closing line still clears the button.
  test('the answered Explorer example keeps its door on a tall screen, above the button', async ({ page }) => {
    await page.setViewportSize({ width: 430, height: 932 });
    await page.reload();
    await openDemo(page, 'explore');
    await answerExample(page);
    const box = (id: string) => page.getByTestId(id).boundingBox();
    await expect.poll(async () => {
      const [door, closing, button] = await Promise.all([
        box('component.onboarding.dialogue.door'), box('text.onboarding.dialogue.closing'), box('btn.onboarding.story.continue'),
      ]);
      return door && closing && button ? { door: door.height >= 48, clearsButton: closing.y + closing.height <= button.y } : null;
    }).toEqual({ door: true, clearsButton: true });
    await leaveStories(page);
  });
});
