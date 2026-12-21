// Historical exact UI assertions executed under the guarded TesterArmy engine.
import path from 'node:path';
import type { Page } from 'playwright/test';
import { createParityTest, expect, expectIllustrationOnPlate, leaveOnboarding } from '../web-parity-fixtures';

const artwork = path.resolve(process.cwd(), 'fixtures/home-dream.png');

async function enter(page: Page, profile: 'plus' | 'new') {
  await page.goto('/');
  await leaveOnboarding(page);
  await page.getByTestId('btn.recording.home').or(page.getByTestId('tab.home')).filter({ visible: true }).click();
  await page.getByTestId('btn.header.home.settings').click();
  await page.getByTestId('quick-settings.profile').click();
  await page.getByTestId(`btn.mockProfile.${profile}`).click();
  await expect(page.getByTestId('screen.recording')).toBeVisible();
}

const test = createParityTest({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

for (const mode of ['light', 'dark'] as const) {
  test(`dream opens with title and metadata around adaptive artwork and complete analysis in ${mode}`, async ({ page }, info) => {
    await page.route('https://picsum.photos/**', route => route.fulfill({ path: artwork }));
    await page.emulateMedia({ colorScheme: mode === 'light' ? 'dark' : 'light' });
    await enter(page, 'plus');
    await page.getByTestId('btn.recording.home').or(page.getByTestId('tab.home')).filter({ visible: true }).click();
    await page.getByTestId('btn.header.home.settings').click();
    await page.getByTestId(`quick-settings.theme.${mode}`).click();
    await page.getByTestId('quick-settings.language').click();
    await page.getByTestId('quick-settings.language.fr').click();
    await page.getByTestId('quick-settings.close').click();
    await page.getByTestId('tab.addDream').filter({ visible: true }).click();
    await page.getByTestId('input.dreamTranscript').fill('J’étais sur une grande roue, bloqué en haut, quand un éléphant volant est venu se poser à côté de moi.\n\nPeur et incompréhension.');
    await page.getByTestId('btn.saveDream').click();
    await page.getByTestId('btn.dream.primaryCta').click();
    await expect(page.getByTestId('component.dreamDetail.readingZone')).toContainText(/\S[\s\S]{80}/);
    await page.getByTestId('btn.editDream').click();
    await page.getByTestId('input.dreamTitle').fill('L’éléphant au sommet de la grande roue');
    await page.getByTestId('btn.saveDreamEdit').click();
    await page.getByTestId('btn.journal.illustrate').click();
    await expect(page.getByTestId('journal.detail.image.generation_dots')).toHaveCount(0);
    // Painted in the seal's window, the illustration leaves it for the plate at the top of the page.
    await expectIllustrationOnPlate(page);
    await page.getByTestId('btn.journal.illustration.expand').scrollIntoViewIfNeeded();
    const image = page.getByTestId('btn.journal.illustration.expand');
    // Expo retains the previous blob image during a crossfade. Check the painted mock
    // art (a bundled 9:16 .webp) rather than requiring the wrapper to contain one img.
    const renderedImage = image.locator('img[src*="webp"]').last();
    await expect(renderedImage).toBeVisible();
    await expect.poll(() => renderedImage.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expect(renderedImage).toHaveCSS('opacity', '1');
    // Reopen from the list so this proves arrival, rather than a scrolled state
    // left over from editing or generating an illustration.
    await page.getByTestId('btn.navigateJournal').click();
    const journalEntry = page.getByTestId('list.dreams').getByRole('button', { name: /^L’éléphant au sommet de la grande roue,/ });
    await journalEntry.click();
    const heading = page.getByRole('heading', { name: 'L’éléphant au sommet de la grande roue', exact: true });
    const metadata = page.getByTestId('component.metadataCard');
    for (const viewport of [{ width: 393, height: 852 }, { width: 320, height: 568 }, { width: 844, height: 390 }]) {
      await page.setViewportSize(viewport);
      await expect(heading).toBeInViewport({ ratio: 1 });
      await expect(metadata).toBeInViewport({ ratio: 1 });
      // The date is engraved on the seal inside the reading.
      await expect(page.getByTestId('component.dreamDetail.readingZone').getByTestId('component.savedDream.sealDate')).toContainText(/\d{4}/);
      // The plate shares the first screen with the start of the story. Its illustration fits in either orientation.
      await expect.poll(async () => (await image.boundingBox())?.height ?? 0).toBeLessThanOrEqual(viewport.height);
      await page.screenshot({ path: info.outputPath(`dream-${mode}-arrival-${viewport.width}x${viewport.height}.png`) });
    }
    await page.setViewportSize({ width: 320, height: 568 });
    const enlargedText = await page.addStyleTag({ content: '[data-testid="component.metadataCard"] :is(h1,h2,h3,h4,h5,h6,[role="heading"]) { font-size: 42px !important; line-height: 54px !important; }' });
    await expect(heading).toHaveCSS('font-size', '42px');
    await expect(heading).toBeInViewport({ ratio: 1 });
    await expect(metadata).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath(`dream-${mode}-arrival-large-title.png`) });
    await enlargedText.evaluate(node => node.parentNode?.removeChild(node));
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByTestId('component.dreamDetail.actionCard')).toBeHidden();
    // The way back is the page's running head, a round arrow on its own opaque disc that
    // scrolls away with the page (PR #358): no bar ever lies over the reading text.
    // Disable browser scroll anchoring to exercise native-style rotation where
    // geometry changes without preserving the position of a reading paragraph.
    await page.addStyleTag({ content: '[data-testid="screen.dreamDetail"] * { overflow-anchor: none; }' });
    // The story now precedes the reading below the plate. Its action
    // comes into the dock once the reader has scrolled the story onto the screen.
    await image.hover();
    const story = (await page.getByTestId('component.transcriptCard').boundingBox())!;
    await page.mouse.wheel(0, story.y - 200);
    await expect(page.getByTestId('journal.detail.navigation')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(image).not.toBeInViewport();
    await expect(page.getByTestId('journal.detail.navigation')).not.toBeInViewport();
    await expect(page.getByTestId('component.dreamDetail.actionDock')).toBeVisible();
    await page.screenshot({ path: info.outputPath(`dream-${mode}-rotation-reading-header.png`) });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId('btn.navigateJournal').click();
    await journalEntry.click();
    const originalSource = await renderedImage.getAttribute('src');
    await page.emulateMedia({ colorScheme: mode });
    await expect(page.getByTestId('screen.dreamDetail')).toHaveCSS('background-color', mode === 'dark' ? 'rgb(10, 14, 32)' : 'rgb(251, 239, 218)');
    await expect(renderedImage).toHaveAttribute('src', originalSource!);
    await page.screenshot({ path: info.outputPath(`dream-${mode}-hero.png`) });
    // The story already starts on the first screen. A real scroll, including
    // for a very short story, brings in the discussion action.
    const transcript = page.getByTestId('component.transcriptCard');
    await expect(transcript).toBeInViewport();
    await transcript.evaluate(node => node.scrollIntoView({ block: 'center' }));
    const action = page.getByTestId('component.dreamDetail.actionCard');
    await expect(action).toBeInViewport();
    await expect(action.getByTestId('text.dreamDetail.actionTitle')).toHaveText('Discuter de ce rêve');
    await page.screenshot({ path: info.outputPath(`dream-${mode}-story.png`) });
    const analysis = page.getByTestId('component.dreamDetail.readingZone');
    const symbols = analysis.getByTestId('btn.dreamDetail.symbolList');
    const meaning = 'Une porte peut suggérer un passage ou une possibilité.';
    await expect(symbols).toHaveAttribute('aria-expanded', 'false');
    await expect(analysis).not.toContainText(meaning);
    await symbols.click();
    await expect(symbols).toHaveAttribute('aria-expanded', 'true');
    await expect(analysis).toContainText(meaning);
    await expect(analysis).toContainText('Un lien possible avec un souvenir encore présent.');
    const reflection = analysis.getByTestId('component.dreamDetail.reflectionZone');
    await expect(reflection.getByRole('heading', { name: 'Une question pour moi' })).toBeVisible();
    await expect(reflection.getByText('Quel moment de ce rêve t’a le plus marqué ?', { exact: true })).toBeVisible();
    await expect(reflection).not.toContainText('Retrouves-tu une sensation de ce rêve dans ta journée ?');
    await expect(page.getByTestId('analysis.reading.modal')).toHaveCount(0);
    await expect(page.getByTestId('btn.editDream')).toBeEnabled();
    await expect(page.getByTestId('btn.editDream')).toContainText('Éditer');
    await analysis.scrollIntoViewIfNeeded();
    await expect(page.getByTestId('journal.detail.navigation')).not.toBeInViewport();
    await expect(action).toBeInViewport();
    await page.screenshot({ path: info.outputPath(`dream-${mode}-reading.png`) });
    await action.click();
    await expect(page.getByTestId('btn.dreamCategory.symbols')).toBeVisible();
  });
}

test('a dream without an image analyzes inline and keeps editing and stale-analysis recovery', async ({ page }, info) => {
  await enter(page, 'new');
  const story = 'E2E continuous reading: a lighthouse above a quiet turquoise ocean.';
  await page.getByTestId('input.dreamTranscript').fill(story);
  await page.getByTestId('btn.saveDream').click();
  await expect(page.getByTestId('btn.journal.illustration.expand')).toHaveCount(0);
  await expect(page.getByTestId('component.transcriptCard')).toContainText(story);
  await page.getByTestId('btn.dream.primaryCta').click();
  await expect(page.getByTestId('component.dreamDetail.readingZone')).toContainText(/\S[\s\S]{80}/);
  await expect(page.getByTestId('analysis.reading.modal')).toHaveCount(0);
  await page.getByTestId('btn.editDream').click();
  await expect(page.getByTestId('component.dreamDetail.actionCard')).toBeHidden();
  const transcript = page.getByTestId('input.dreamTranscript');
  const save = page.getByTestId('btn.saveDreamEdit');
  const warning = page.getByTestId('component.transcriptCard').getByRole('alert');
  await transcript.fill('     ');
  await expect(warning).toBeVisible();
  await expect(save).toBeDisabled();
  await page.getByTestId('btn.cancelDreamEdit').click();
  await expect(page.getByTestId('component.transcriptCard')).toContainText(story);
  await page.getByTestId('btn.editDream').click();
  await expect(transcript).toHaveValue(story);
  await transcript.fill(story + ' I found a silver door.');
  await expect(warning).toHaveCount(0);
  await expect(save).toBeEnabled();
  await page.getByTestId('btn.saveDreamEdit').click();
  await expect(page.getByTestId('component.transcriptCard')).toContainText('silver door');
  await expect(page.getByTestId('component.dreamDetail.staleBanner')).toBeVisible();
  await expect(page.getByTestId('btn.dream.staleCta')).toBeEnabled();
  await page.screenshot({ path: info.outputPath('dream-stale-analysis.png') });
});
