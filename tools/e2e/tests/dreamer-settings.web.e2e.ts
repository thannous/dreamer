// Historical exact UI assertions executed under the guarded TesterArmy engine.
import type { Page } from 'playwright/test';
import { createParityTest, expect, leaveOnboarding, withDialog } from '../web-parity-fixtures';

const test = createParityTest({ viewport: { width: 390, height: 844 }, locale: 'fr-FR' });

async function openSettings(page: Page) {
  await page.getByRole('button', { name: 'Paramètres', exact: true }).click();
  await page.getByRole('button', { name: /Tous les paramètres/ }).click();
  await expect(page.getByTestId('screen.settings')).toBeVisible();
}

async function chooseTheme(page: Page, theme: 'light' | 'dark' | 'auto') {
  await page.getByTestId('settings-theme-choice').click();
  for (const value of ['dynamic', 'auto', 'light', 'dark']) {
    await expect(page.getByTestId(`settings-theme-choice.option.${value}`)).toBeVisible();
  }
  await page.getByTestId(`settings-theme-choice.option.${theme}`).click();
  // The sheet stays mounted once closed; what the reader sees is that it is gone.
  await expect(page.getByTestId('settings-theme-choice.sheet')).toBeHidden();
}

test('welcome sign-in next to privacy leads to signup and back to the introduction', async ({ page }, testInfo) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const privacy = page.getByTestId('btn.onboarding.privacy');
  const signIn = page.getByRole('link', { name: 'Se connecter', exact: true });
  await expect(privacy).toHaveText('Confidentialité');
  await expect(signIn).toBeInViewport({ ratio: 0.99 });
  await expect(page.getByText('NOCTALIA', { exact: true })).toHaveCount(0);
  await expect.poll(() => signIn.evaluate(el => el.checkVisibility({ checkOpacity: true }))).toBe(true);
  await expect(privacy).toBeInViewport({ ratio: 0.99 });
  const left = (await signIn.boundingBox())!;
  const right = (await privacy.boundingBox())!;
  const demo = (await page.getByTestId('btn.onboarding.intro.next').boundingBox())!;
  expect(Math.min(left.y, right.y)).toBeGreaterThanOrEqual(demo.y + demo.height);
  expect(Math.abs(left.y - right.y)).toBeLessThan(2);
  expect(right.x).toBeGreaterThanOrEqual(left.x + left.width);
  await page.screenshot({ path: testInfo.outputPath('welcome-fr.png'), animations: 'disabled' });
  await signIn.click();
  await expect(page.getByTestId('btn.auth.signIn')).toHaveText('Se connecter');
  const switchMode = page.getByTestId('auth.switchMode');
  await expect(switchMode).toHaveText('Créer un compte');
  await switchMode.click();
  await expect(page.getByTestId('btn.auth.signUp')).toHaveText('Créer un compte');
  await expect(switchMode).toHaveText('J’ai déjà un compte');
  await page.getByTestId('settings.back').click();
  await expect(signIn).toBeVisible();
  await privacy.click();
  await expect(page.getByTestId('sheet.onboarding.privacy')).toBeVisible();
});

test('after sign-out Capture and Today offer sign-in without opening settings', async ({ page }, testInfo) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await leaveOnboarding(page);
  const capture = page.getByTestId('screen.recording').filter({ visible: true });
  const signIn = page.getByRole('link', { name: 'Se connecter', exact: true });
  await expect(capture).toBeVisible();
  for (const viewport of [{ width: 320, height: 568 }, { width: 1280, height: 800 }]) {
    await page.setViewportSize(viewport);
    await expect(page.getByTestId('input.dreamTranscript')).toBeInViewport({ ratio: 0.9 });
    await expect(signIn).toBeInViewport({ ratio: 0.99 });
    await page.screenshot({ path: testInfo.outputPath(`guest-capture-${viewport.width}.png`), animations: 'disabled' });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await openSettings(page);
  await page.getByTestId('settings-account-open-signin').click();
  await page.getByTestId('btn.mockProfile.existing').click();
  await expect(capture).toBeVisible();
  await expect(signIn).toHaveCount(0);
  await openSettings(page);
  await page.getByTestId('btn.auth.signOut').click();
  await expect(capture).toBeVisible();
  await expect(signIn).toBeInViewport({ ratio: 0.99 });
  await page.screenshot({ path: testInfo.outputPath('signed-out-capture.png'), animations: 'disabled' });
  await signIn.click();
  await expect(page.getByTestId('btn.auth.signIn')).toHaveText('Se connecter');
  await page.getByTestId('auth.switchMode').click();
  await expect(page.getByTestId('btn.auth.signUp')).toHaveText('Créer un compte');
  await page.getByTestId('settings.back').click();
  await expect(capture).toBeVisible();
  await page.getByTestId('tab.home').or(page.getByTestId('btn.recording.home')).filter({ visible: true }).click();
  await expect(page.getByTestId('screen.home')).toBeVisible();
  await expect(signIn).toBeInViewport({ ratio: 0.99 });
  await page.screenshot({ path: testInfo.outputPath('signed-out-today.png'), animations: 'disabled' });
  await signIn.click();
  await expect(page.getByTestId('btn.auth.signIn')).toHaveText('Se connecter');
  await page.getByTestId('btn.mockProfile.existing').click();
  await expect(capture).toBeVisible();
  await expect(signIn).toHaveCount(0);
});

test('guest tab headers offer the same sign-in and return to the selected tab', async ({ page }, info) => {
  await page.goto('/');
  await leaveOnboarding(page);
  await expect(page.getByTestId('screen.recording')).toBeVisible();
  await page.setViewportSize({ width: 320, height: 700 });
  for (const [tab, screen] of [['journal', 'journal'], ['stats', 'trends'], ['explore', 'explore']]) {
    await page.getByTestId(`tab.${tab}`).filter({ visible: true }).click();
    const active = page.getByTestId(`screen.${screen}`).filter({ visible: true });
    await expect(active).toBeVisible();
    if (tab === 'journal') await expect(active.getByTestId('journal-first-page')).toBeVisible();
    const link = active.getByRole('link', { name: 'Se connecter', exact: true });
    await expect(link).toBeInViewport({ ratio: 0.99 });
    const gear = active.getByRole('button', { name: 'Paramètres', exact: true });
    const left = (await link.boundingBox())!;
    const right = (await gear.boundingBox())!;
    expect(left.x + left.width).toBeLessThanOrEqual(right.x);
    expect(Math.abs(left.y - right.y)).toBeLessThan(2);
    await page.screenshot({ path: info.outputPath(`guest-${screen}.png`), animations: 'disabled' });
    await link.click();
    await expect(page.getByTestId('btn.auth.signIn')).toHaveText('Se connecter');
    await expect(page.getByTestId('auth.switchMode')).toHaveText('Créer un compte');
    await page.getByTestId('settings.back').click();
    await expect(active).toBeVisible();
  }
});

test('guest tab headers keep sign-in beside journal settings after the first dream', async ({ page }, info) => {
  await page.goto('/');
  await leaveOnboarding(page);
  const story = 'Une étoile traverse la mer et se pose sur une île.';
  await page.getByTestId('input.dreamTranscript').fill(story);
  await page.getByTestId('btn.saveDream').click();
  await expect(page.getByTestId('component.transcriptCard')).toContainText(story);
  await page.getByTestId('btn.navigateJournal').click();
  const journal = page.getByTestId('screen.journal').filter({ visible: true });
  await expect(journal.getByTestId(/^dream\.item\./).first()).toBeVisible();
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(journal.getByTestId('journal-search-chrome')).toHaveCount(width === 390 ? 1 : 0);
    const signIn = journal.getByRole('link', { name: 'Se connecter', exact: true });
    await expect(signIn).toBeInViewport({ ratio: 0.99 });
    await page.screenshot({ path: info.outputPath(`journal-${width}.png`), animations: 'disabled' });
    await signIn.click();
    await expect(page.getByTestId('btn.auth.signIn')).toBeVisible();
    await page.getByTestId('screen.account').getByTestId('settings.back').click();
    await expect(journal).toBeVisible();
  }
});

test('a guest can enable only weekends and open signup separately from Plus', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await leaveOnboarding(page);
  await expect(page.getByTestId('screen.recording').filter({ visible: true })).toHaveCount(1);
  await openSettings(page);
  const weekdays = page.getByTestId('settings-notifications-reminder-toggle');
  const weekend = page.getByTestId('settings-notifications-weekend-toggle');
  await expect(weekdays).toHaveAttribute('aria-checked', 'false');
  await weekend.click();
  await expect(weekend).toHaveAttribute('aria-checked', 'true');
  await expect(weekdays).toHaveAttribute('aria-checked', 'false');
  await weekend.click();
  await expect(weekend).toHaveAttribute('aria-checked', 'false');
  await expect(weekdays).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByTestId('text.settings.nextReminder')).toHaveCount(0);
  const quota = page.getByTestId('settings-quota-rn-content');
  await expect(quota.getByTestId('quota.analysisValue')).toHaveText('2 analyses restantes');
  await expect(quota.getByText('Discussion incluse', { exact: true })).toHaveCount(1);
  await quota.getByRole('button', { name: 'Créer un compte gratuit', exact: true }).click();
  await expect(page.getByTestId('btn.auth.signUp').filter({ visible: true })).toHaveCount(1);
  await expect(page.getByTestId('screen.paywall')).toBeHidden();
  await page.getByTestId('screen.account').getByTestId('settings.back').click();
  await page.getByTestId('settings-section-subscription').click();
  await expect(page.getByTestId('screen.paywall')).toBeVisible();
});

for (const theme of ['light', 'dark'] as const) {
  test(`grouped settings preserve account, choices and reminder states in ${theme}`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: theme === 'light' ? 'dark' : 'light' });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await leaveOnboarding(page);
    await expect(page.getByTestId('screen.recording').filter({ visible: true })).toHaveCount(1);
    await openSettings(page);
    await page.getByTestId('settings-account-open-signin').click();
    await expect(page.getByTestId('btn.mockProfile.new')).toBeVisible();
    await page.getByTestId('btn.mockProfile.new').click();
    await expect(page.getByTestId('screen.recording').filter({ visible: true })).toHaveCount(1);
    await openSettings(page);
    await chooseTheme(page, theme);
    const background = theme === 'light' ? 'rgb(240, 228, 212)' : 'rgb(3, 4, 13)';
    await expect(page.getByTestId('screen.settings')).toHaveCSS('background-color', background);
    await page.emulateMedia({ colorScheme: theme === 'light' ? 'dark' : 'light' });
    await expect(page.getByTestId('screen.settings')).toHaveCSS('background-color', background);
    await page.getByTestId('settings-language-choice').click();
    await page.getByTestId('settings-language-choice.option.fr').click();
    await expect(page.getByTestId('settings-language-choice.sheet')).toBeHidden();
    await page.getByTestId('settings-section-account').scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollTo({ left: 0 }));
    await page.screenshot({ path: testInfo.outputPath(`settings-${theme}-top.png`) });

    const reminders = page.getByTestId('settings-notifications-reminder-toggle');
    await expect(reminders).toHaveAttribute('aria-checked', 'false');
    await reminders.click();
    await expect(reminders).toHaveAttribute('aria-checked', 'true');
    await expect(reminders).toContainText('Activé');
    const activeThumb = theme === 'light' ? 'rgb(255, 249, 239)' : 'rgb(56, 45, 53)';
    await expect(reminders.getByRole('switch').last()).toBeChecked();
    await expect.poll(() => reminders.evaluate(element =>
      Array.from(element.querySelectorAll('div')).map(node => getComputedStyle(node).backgroundColor)),
    { message: 'The ON thumb uses the Noctalia palette after the native CSS transition' }).toContain(activeThumb);
    const weekend = page.getByTestId('settings-notifications-weekend-toggle');
    await expect(weekend).toHaveAttribute('aria-checked', 'false');
    await expect(weekend).toContainText('Désactivé');
    await expect(page.getByTestId('settings-notifications-weekend-time')).toHaveCount(0);
    await weekend.click();
    await expect(page.getByTestId('settings-notifications-weekend-time')).toBeVisible();
    await weekend.click();
    await expect(page.getByTestId('settings-notifications-weekend-time')).toHaveCount(0);
    const recap = page.getByTestId('settings-notifications-weekly-recap-toggle');
    await recap.click();
    await expect(recap).toHaveAttribute('aria-checked', 'true');
    await expect(recap).toContainText('Activé');
    await expect(recap.getByRole('switch').last()).toBeChecked();
    await expect.poll(() => recap.evaluate(element =>
      Array.from(element.querySelectorAll('div')).map(node => getComputedStyle(node).backgroundColor)),
    { message: 'Capture the recap only after its ON thumb has settled' }).toContain(activeThumb);
    await page.getByTestId('settings-section-notifications').screenshot({ path: testInfo.outputPath(`settings-${theme}-rituals.png`) });
    await page.getByTestId('settings-notifications-weekday-time').click();
    await expect(page.getByTestId('settings-notifications-weekday-sheet')).toBeVisible();
    await page.getByRole('button', { name: 'Terminé', exact: true }).click();
    await expect(page.getByTestId('settings-notifications-weekday-sheet')).toBeHidden();
    await expect(page.getByTestId('quota.analysisValue')).toContainText('/ 3');
    for (const id of ['settings-legal-privacy-policy', 'settings-legal-terms-of-use', 'settings-legal-account-deletion', 'settings-legal-contact', 'settings-delete-account']) {
      await expect(page.getByTestId(id)).toHaveCount(1);
    }
    await expect(page.getByTestId('settings-legal-contact')).toContainText('Nous écrire');
    await expect(page.getByTestId('settings-legal-contact')).toContainText('contact@noctalia.app');

    await page.getByTestId('settings.back').click();
    await page.getByRole('button', { name: 'Paramètres', exact: true }).click();
    await page.getByRole('button', { name: /Tous les paramètres/ }).click();
    await expect(reminders).toHaveAttribute('aria-checked', 'true');
    await expect(recap).toHaveAttribute('aria-checked', 'true');
    await chooseTheme(page, 'auto');
    const systemBackground = theme === 'light' ? 'rgb(3, 4, 13)' : 'rgb(240, 228, 212)';
    await expect(page.getByTestId('screen.settings')).toHaveCSS('background-color', systemBackground);
    await page.emulateMedia({ colorScheme: theme });
    await expect(page.getByTestId('screen.settings')).toHaveCSS('background-color', background);
    const footer = page.getByTestId('settings-signout-footer');
    await footer.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollTo({ left: 0 }));
    await page.screenshot({ path: testInfo.outputPath(`settings-${theme}-footer.png`) });
    await page.setViewportSize({ width: 320, height: 844 });
    const group = page.getByTestId('settings-section-notifications');
    const widths = await group.evaluate(element => ({ client: element.clientWidth, content: element.scrollWidth }));
    expect(widths.content, 'Reminder content remains within its group at 320px').toBeLessThanOrEqual(widths.client + 1);
    await page.setViewportSize({ width: 390, height: 844 });
    await footer.getByTestId('btn.auth.signOut').click();
    await expect(page.getByTestId('screen.recording').filter({ visible: true })).toHaveCount(1);
    await openSettings(page);
    await expect(page.getByTestId('settings-account-open-signin')).toBeVisible();
    await expect(page.getByTestId('btn.auth.signOut')).toHaveCount(0);
    await expect(page.getByTestId('settings-delete-account')).toHaveCount(0);
  });
}

test('Settings replays the introduction without reopening a finished onboarding', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await leaveOnboarding(page);
  await expect(page.getByTestId('screen.recording').filter({ visible: true })).toHaveCount(1);
  await openSettings(page);
  const replay = page.getByTestId('settings-onboarding-replay');
  const demoEnabled = process.env.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED !== 'false';
  await expect(replay).toContainText(demoEnabled ? 'Revoir la démo' : 'Revoir la présentation');
  await replay.click();
  await expect(page.getByTestId('component.onboarding.intro')).toBeVisible();
  await page.getByTestId('btn.onboarding.intro.next').click();
  // A fresh demo starts at the first scene, even after a completed onboarding.
  if (demoEnabled) {
    await expect(page.getByTestId('component.onboarding.story.capture.0')).toBeVisible();
    await expect(page.getByTestId('btn.onboarding.story.back')).toHaveCount(0);
    await withDialog(page, 'accept', () => page.getByTestId('btn.onboarding.feature.close').click());
  }
  await expect(page.getByTestId('component.onboarding.path')).toBeVisible();
  await page.getByTestId('btn.onboarding.path.memory').click();
  await page.getByTestId('btn.onboarding.primary').click();
  // The replayed choice opens what its button names, as a plain visit (9dac2d6bc67).
  await expect(page.getByTestId('screen.recording').filter({ visible: true })).toHaveCount(1);
  await expect(page.getByTestId('screen.onboarding')).toHaveCount(0);
  // The saved onboarding is still finished: a fresh start skips it.
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('screen.recording').filter({ visible: true })).toHaveCount(1);
  await expect(page.getByTestId('screen.onboarding')).toHaveCount(0);
});
