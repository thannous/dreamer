import type { Page } from 'playwright/test';
import { createParityTest, expect, leaveOnboarding, signInFromToday } from '../web-parity-fixtures';
const tags = ['zone-accueil', 'release-notes'];
const test = createParityTest({ tags });
const french = createParityTest({ tags, locale: 'fr-FR', viewport: { width: 360, height: 760 } });

const card = (page: Page) => page.getByTestId('component.whatsNew.card').filter({ visible: true });

// Only the mock lab previews a later version than the installed app.
async function openReleaseNotes(page: Page) {
  await page.goto('/');
  await leaveOnboarding(page);
  await page.getByTestId('btn.recording.home').or(page.getByTestId('tab.home')).filter({ visible: true }).click();
  await signInFromToday(page, 'existing');
  if (page.viewportSize()!.width < 600) {
    await page.getByRole('button', { name: 'Paramètres', exact: true }).click();
    await page.getByTestId('quick-settings.all').click();
  } else {
    await page.getByTestId('tab.settings').filter({ visible: true }).click();
  }
  await page.getByTestId('screen.subscription.qaLab.toggle').click();
  await page.getByTestId('btn.subscription.qa.releaseNotes').click();
  await expect(card(page)).toHaveCount(1);
}

test('the release notes name the version and what it brings, and "Later" closes them where the reader was', async ({ page }) => {
  await openReleaseNotes(page);
  await expect(card(page).getByRole('heading')).toHaveText(/^Noctalia \d+\.\d+ is here$/);
  await expect(card(page)).toContainText(/WHAT'S NEW · \d+\.\d+\.\d+/i);
  await expect(card(page)).toContainText('Your first star');
  await expect(card(page)).toContainText('Your monthly print');
  await expect(card(page)).not.toContainText('Constellation atlas');
  // The widgets exist only on iPhone: a browser is not told about them.
  await expect(card(page)).not.toContainText(/widget/i);
  await page.getByTestId('btn.whatsNew.later').click();
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByTestId('screen.settings').filter({ visible: true })).toHaveCount(1);
});

test('the release notes open the journal from their main button', async ({ page }) => {
  await openReleaseNotes(page);
  await expect(page.getByTestId('btn.whatsNew.primary')).toContainText('See my journal');
  await page.getByTestId('btn.whatsNew.primary').click();
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByTestId('screen.journal').filter({ visible: true })).toHaveCount(1);
});

test('the cross closes the release notes', async ({ page }) => {
  await openReleaseNotes(page);
  await page.getByTestId('btn.whatsNew.close').click();
  await expect(card(page)).toHaveCount(0);
});

test('the introduction opens all the changes and keeps 4.0 available without iPhone widgets on web', async ({ page }) => {
  await openReleaseNotes(page);
  await page.getByTestId('btn.whatsNew.history').click();
  await expect(card(page)).toContainText('A reply to the full moon');
  await card(page).getByRole('tab', { name: 'Version 4.1.0' }).click();
  await expect(card(page)).toContainText('Constellation atlas');
  await expect(card(page)).not.toContainText(/widget/i);
  await card(page).getByRole('tab', { name: 'Version 4.0.0' }).click();
  await expect(card(page)).toContainText('Your dreams in pictures');
  await expect(card(page)).toContainText('Cards to earn');
  await expect(card(page)).not.toContainText(/widget/i);
});

french('a guest can reread installed releases from settings without opening the test lab', async ({ page }, info) => {
  await page.goto('/');
  await leaveOnboarding(page);
  await page.getByRole('button', { name: 'Paramètres', exact: true }).click();
  await page.getByRole('button', { name: /Tous les paramètres/ }).click();
  const entry = page.getByTestId('btn.settings.whatsNew');
  await entry.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('parametres-fr.png'), animations: 'disabled' });
  await entry.click();
  const current = card(page).getByRole('tab', { selected: true });
  const installed = await current.innerText();
  await expect(entry).toContainText(installed);
  await card(page).getByRole('tab', { name: 'Version 4.1.0' }).click();
  await expect(card(page)).toContainText('Atlas des constellations');
  await expect(card(page)).not.toContainText('Ta première étoile');
  await page.screenshot({ path: info.outputPath('historique-fr.png'), animations: 'disabled' });
  await card(page).getByRole('tab', { name: 'Version 4.0.0' }).click();
  await expect(card(page)).toContainText('Tes rêves en images');
  await page.getByTestId('btn.whatsNew.close').click();
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByTestId('screen.settings')).toBeVisible();
  await entry.click();
  await expect(current).toHaveText(installed);
});

french('the next release preview fits a narrow screen and opens the complete history', async ({ page }, info) => {
  await openReleaseNotes(page);
  await expect(card(page)).toContainText('Ta première étoile');
  await expect(card(page).getByRole('heading')).toBeFocused();
  await page.screenshot({ path: info.outputPath('nouveautes-fr.png'), animations: 'disabled' });
  await page.getByTestId('btn.whatsNew.history').click();
  await expect(card(page)).toContainText('Une réponse à la pleine lune');
  await page.screenshot({ path: info.outputPath('historique-apercu-fr.png'), animations: 'disabled' });
  await expect(page.getByTestId('btn.whatsNew.close')).toBeInViewport();
  await expect(card(page)).toBeInViewport({ ratio: 0.99 });
});
