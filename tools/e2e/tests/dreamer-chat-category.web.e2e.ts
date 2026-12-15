import { test, type Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { App, Screen } from 'e2e';
import { isolateWeb } from '../web-fixtures';

const symbolsQuestion = 'Which image in this dream is worth a second look?';
// The offline service selects one of five replies. The assertion still requires
// a completed reply, then preserves its exact observed text across UI navigation.
const mockReply = /^(That's an interesting question about|Based on your dream,|Dreams like yours often symbolize|The elements you mentioned in your dream|I sense that this dream is trying to tell you)/;

async function startPlus(app: App, screen: Screen, browser: Browser) {
  await app.open();
  await screen.getByTestId('btn.onboarding.intro.next').tap();
  if (process.env.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED === 'true') {
    const unsubscribe = await browser.onDialog('accept');
    try { await screen.getByTestId('btn.onboarding.feature.close', { visible: true }).tap(); }
    finally { await unsubscribe(); }
  }
  await screen.getByTestId('btn.onboarding.skip').tap();
  await expect(screen.getByTestId('screen.recording', { visible: true })).toBeVisible();
  const home = screen.getByTestId('tab.home', { visible: true });
  if (await home.isVisible()) await home.tap();
  else await screen.getByTestId('btn.recording.home', { visible: true }).tap();
  await screen.getByTestId('btn.header.home.settings', { visible: true }).tap();
  await screen.getByTestId('quick-settings.all', { visible: true }).tap();
  await screen.getByTestId('settings-account-open-signin', { visible: true }).tap();
  await screen.getByTestId('btn.mockProfile.plus', { visible: true }).tap();
  await expect(screen.getByTestId('screen.recording', { visible: true })).toBeVisible();
}

async function openLibrary(screen: Screen) {
  const home = screen.getByTestId('tab.home', { visible: true });
  if (await home.isVisible()) await home.tap();
  else await screen.getByTestId('btn.recording.home', { visible: true }).tap();
  await screen.getByTestId('tab.journal', { visible: true }).tap();
  await expect(screen.getByTestId('screen.journal', { visible: true })).toHaveCount(1);
  await screen.getByTestId('input.searchDreams', { visible: true }).fill('The Infinite Library');
  const library = screen.getByTestId(/^dream\.item\./, { visible: true }).filter({ hasText: 'The Infinite Library' });
  await expect(library).toHaveCount(1);
  await library.tap();
  // Illustrated dreams open on their full-screen cover. Scrolling to the
  // story mounts the contextual action dock; the dock cannot reveal itself.
  const transcript = screen.getByTestId('component.transcriptCard');
  await expect(transcript).toBeAttached();
  await transcript.scrollIntoView();
  await expect(transcript).toBeVisible();
  const action = screen.getByTestId('component.dreamDetail.actionCard', { visible: true });
  await expect(action).toBeEnabled();
  await action.tap();
  await expect(screen.getByTestId('screen.dreamCategories', { visible: true })).toBeVisible();
}

test('plus opens a symbols question once and resumes the saved exchange from its category', async ({ app, screen, browser }) => {
  await isolateWeb(browser, app);
  await startPlus(app, screen, browser);
  await openLibrary(screen);

  await screen.getByTestId('btn.dreamCategory.symbols', { visible: true }).tap();
  const field = screen.getByTestId('chat.input.message', { visible: true });
  const edited = 'Why did the golden book open to my childhood?';
  await expect(field).toHaveValue(symbolsQuestion);
  const consent = screen.getByTestId('modal.aiConsent', { visible: true });
  await expect(consent).toHaveCount(0);
  await expect(screen.getByTestId('btn.exploration360.synthesis', { visible: true })).toHaveCount(0);
  await field.fill(edited);
  await screen.getByTestId('btn.chat.quickTopics', { visible: true }).tap();
  await screen.getByTestId('quick-category-emotions', { visible: true }).tap();
  await expect(screen.getByTestId('chat.suggestion.append')).toBeVisible();
  await expect(field).toHaveValue(edited);
  await screen.getByTestId('chat.suggestion.dismiss').tap();
  await expect(field).toHaveValue(edited);
  await expect(consent).toHaveCount(0);
  await expect(screen.getByText(mockReply, { visible: true })).toHaveCount(0);
  await screen.getByTestId('chat.button.send', { visible: true }).tap();
  await expect(consent).toBeVisible();
  await screen.getByTestId('btn.aiConsent.accept', { visible: true }).tap();
  await expect(consent).toBeHidden();
  const question = screen.getByText(edited, { exact: true, visible: true });
  await expect(question).toHaveCount(1);
  const reply = screen.getByText(mockReply, { visible: true });
  await expect(reply).toHaveCount(1);
  await expect(field).toHaveValue('');
  // This action is enabled only after the complete successful exchange has
  // been saved and the send lock has been released, including streaming.
  await expect(screen.getByTestId('btn.exploration360.synthesis', { visible: true })).toBeEnabled();
  const replyText = (await reply.textContent())?.trim();
  expect(replyText).toBeTruthy();
  expect(replyText!.length).toBeGreaterThan(80);
  await expect(question).toHaveCount(1);
  await app.screenshot('symbols-question-and-complete-reply');

  await screen.getByRole('button', 'Back', { exact: true, visible: true }).tap();
  await expect(screen.getByTestId('screen.dreamCategories', { visible: true })).toBeVisible();
  await expect(screen.getByTestId('text.reflection.exchangeSaved', { visible: true })).toBeVisible();
  const resume = screen.getByTestId('btn.dreamCategory.symbols', { visible: true });
  await expect(resume).toContainText('Resume');
  await resume.tap();

  // Completed category links reopen the conversation without a category or
  // messageId parameter. A completed angle must not refill the composer.
  const resumed = new URL(await browser.url());
  expect(resumed.searchParams.has('category')).toBe(false);
  expect(resumed.searchParams.has('messageId')).toBe(false);
  await expect(field).toHaveValue('');
  await expect(screen.getByTestId('btn.exploration360.synthesis', { visible: true })).toBeEnabled();
  await expect(question).toHaveCount(1);
  await expect(screen.getByText(replyText!, { exact: true, visible: true })).toHaveCount(1);
  await expect(reply).toHaveCount(1);
  // Resuming does not ask again.
  await expect(consent).toBeHidden();
  await app.screenshot('symbols-category-resumes-one-exchange');
});

test('self-harm mentions receive fixed support with working resource links and survive reopening', async ({ app, screen, browser }) => {
  await isolateWeb(browser, app);
  await startPlus(app, screen, browser);
  await openLibrary(screen);
  await screen.getByTestId('btn.dreamCategory.freeChat', { visible: true }).tap();
  const input = screen.getByTestId('chat.input.message', { visible: true });
  await input.fill('I want to hurt myself.');
  await screen.getByTestId('chat.button.send', { visible: true }).tap();
  await screen.getByTestId('btn.aiConsent.accept', { visible: true }).tap();
  const phone = screen.getByRole('link', '3114', { exact: true, visible: true });
  const website = screen.getByRole('link', 'https://3114.fr/', { exact: true, visible: true });
  await expect(phone).toBeVisible();
  await expect(phone).toHaveAttribute('href', 'tel:3114');
  await expect(website).toHaveAttribute('href', 'https://3114.fr/');
  await expect(screen.getByText('This message mentions self-harm or suicide.', { exact: false, visible: true })).toBeVisible();
  await expect(screen.getByText(mockReply, { visible: true })).toHaveCount(0);
  await expect(input).not.toHaveAttribute('readonly');
  await app.screenshot('self-harm-fixed-support');
  await screen.getByRole('button', 'Back', { exact: true, visible: true }).tap();
  await screen.getByTestId('btn.dreamCategory.freeChat', { visible: true }).tap();
  await expect(phone).toHaveCount(1);
  await expect(website).toHaveCount(1);
  await expect(screen.getByText('I want to hurt myself.', { exact: true, visible: true })).toHaveCount(1);
  // A later ordinary message can still receive a normal reply.
  await input.fill('What could the library in my dream represent?');
  await screen.getByTestId('chat.button.send', { visible: true }).tap();
  await expect(screen.getByText(mockReply, { visible: true })).toHaveCount(1);
  await expect(phone).toHaveCount(1);
});
