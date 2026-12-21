// Historical exact UI assertions executed under the guarded TesterArmy engine.
import type { Locator, Page } from 'playwright/test';
import { createParityTest, expect, leaveOnboarding, signInFromToday } from '../web-parity-fixtures';
import { getFilmCopy } from '../../../apps/dreamer/features/guides/films/copy';
import { PRACTICAL_DREAM_GUIDES } from '../../../data/practicalDreamGuides';
import curation from '../../../docs-src/static/data/curation-pages.json';
import dictionary from '../../../data/dream-symbols.json';

const test = createParityTest({ locale: 'fr-FR', viewport: { width: 390, height: 844 }, timezoneId: 'Europe/Paris' });

const symbolIds = ['most-common-dream-symbols', 'scary-dream-symbols', 'animal-dream-symbols', 'water-dream-symbols'];
const guides = [
  ...PRACTICAL_DREAM_GUIDES.map((guide) => ({
    id: guide.id, ...guide.fr, metadata: null,
  })),
  ...symbolIds.map((id) => {
    const guide = curation.pages.find((entry) => entry.id === id)!;
    return { id, ...guide.fr, metadata: `${guide.symbols.length} symboles` };
  }),
];

async function openGuides(page: Page, preference: 'light' | 'dark' | 'auto') {
  await page.goto('/');
  await leaveOnboarding(page);
  await expect(page.getByTestId('screen.recording')).toBeVisible();
  await page.getByRole('button', { name: 'Paramètres', exact: true }).click();
  const appearance = page.getByTestId(`quick-settings.theme.${preference}`);
  await appearance.click();
  await page.getByTestId('quick-settings.close').click();
  await page.getByRole('tab', { name: 'Explorer', exact: true }).click();
  await expect(page.getByTestId('screen.explore')).toBeVisible();
  await page.getByTestId('btn.explorer.guides').click();
  await expect(page.getByTestId('screen.dreamGuides')).toBeVisible();
}

async function expectCompleteText(text: Locator, row: Locator) {
  await expect(text).toBeVisible();
  const rowElement = await row.elementHandle();
  // Rows settle after a theme or locale change: read the text and its row in the same frame,
  // once laid out, rather than one before the other.
  const fits = () => text.evaluate((element, rowNode) => {
    const bounds = element.getBoundingClientRect();
    const rowBounds = (rowNode as Element).getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(element);
    const fragments = Array.from(range.getClientRects());
    const textBottom = Math.max(...fragments.map((rect) => rect.bottom));
    return {
      startsOnScreen: Math.min(...fragments.map((rect) => rect.left)) >= 0,
      // Visible serif glyphs and trailing spaces may overhang their line box.
      endsOnScreen: Math.max(...fragments.map((rect) => rect.right)) <= innerWidth,
      startsInRow: Math.min(...fragments.map((rect) => rect.top)) >= rowBounds.top - 1,
      endsInBox: textBottom <= bounds.bottom + 1,
      endsInRow: textBottom <= rowBounds.bottom + 1,
    };
  }, rowElement);
  await expect.poll(fits).toEqual({ startsOnScreen: true, endsOnScreen: true, startsInRow: true, endsInBox: true, endsInRow: true });
}

async function checkReading(page: Page) {
  const screen = page.getByTestId('screen.dreamGuides');
  await expect(screen.getByTestId(/^dream-guide-/)).toHaveCount(guides.length);
  const geometry = [];
  for (const guide of guides) {
    const row = screen.getByTestId(`dream-guide-${guide.id}`);
    await expect(row).toHaveRole('button');
    if (guide.metadata) {
      await expect(row).toContainText(guide.metadata);
    } else {
      // Practical guides show progress without a time estimate, including for screen readers.
      await expect(row).not.toContainText(/min de lecture/i);
      const progress = row.getByTestId(`guide-progress-${guide.id}`);
      await expect(progress).toBeVisible();
      await expect(row).toHaveAccessibleName(`${guide.title} · ${await progress.innerText()}`);
    }
    await expectCompleteText(row.getByText(guide.title, { exact: true }), row);
    await expectCompleteText(row.getByText(guide.metaDescription, { exact: true }), row);
    const bounds = (await row.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    geometry.push({ id: guide.id, ...bounds });
  }
  // The rows settle after the theme or locale changes their text: read them once laid out.
  await expect.poll(async () => {
    const boxes = await Promise.all(guides.map(guide => screen.getByTestId(`dream-guide-${guide.id}`).boundingBox()));
    return boxes.every((box, i) => i === 0 || box!.y >= boxes[i - 1]!.y + boxes[i - 1]!.height);
  }).toBe(true);
  await expect(screen).toContainText(`${dictionary.symbols.length} symboles`);
  const dictionaryButton = screen.getByTestId('btn.dreamGuides.dictionary');
  await expectCompleteText(dictionaryButton.getByText('Ouvrir le dictionnaire', { exact: true }), dictionaryButton);
  return geometry;
}

for (const theme of ['light', 'dark'] as const) {
  test(`guides preserve complete French promises and destinations in ${theme}`, async ({ page }, testInfo) => {
    await page.clock.setFixedTime(new Date('2026-10-03T12:00:00+02:00'));
    await page.emulateMedia({ colorScheme: theme === 'light' ? 'dark' : 'light' });
    await openGuides(page, theme);
    const screen = page.getByTestId('screen.dreamGuides');
    const report = [{ viewport: '390', rows: await checkReading(page) }];
    await expect(screen).toHaveCSS('background-color', theme === 'light' ? 'rgb(240, 228, 212)' : 'rgb(3, 4, 13)');
    await page.screenshot({ path: testInfo.outputPath(`${theme}-390.png`) });

    if (theme === 'light') {
      for (const guide of guides) {
        await screen.getByTestId(`dream-guide-${guide.id}`).click();
        await expect(page).toHaveURL(new RegExp(`/dream-guide/${guide.id}$`));
        const detail = page.getByTestId('screen.dreamGuideDetail');
        await expect(detail.getByText(guide.title, { exact: true })).toBeVisible();
        await detail.getByRole('button', { name: 'Retour', exact: true }).click();
        await expect(screen).toBeVisible();
      }
      await screen.getByTestId('btn.dreamGuides.dictionary').click();
      await expect(page).toHaveURL(/\/symbol-dictionary$/);
      await expect(page.getByPlaceholder('Rechercher un symbole...')).toBeVisible();
      await page.getByRole('button', { name: 'Retour', exact: true }).filter({ visible: true }).click();
      await expect(screen).toBeVisible();
    }

    await page.setViewportSize({ width: 320, height: 568 });
    report.push({ viewport: '320', rows: await checkReading(page) });
    await page.screenshot({ path: testInfo.outputPath(`${theme}-320.png`) });
    // Browser-only enlargement stress: not proof of native Dynamic Type.
    const enlarged = await screen.evaluate((root) => {
      const text = Array.from(root.querySelectorAll<HTMLElement>('[dir="auto"]'))
        .map((element) => ({ element, style: getComputedStyle(element) }))
        .filter(({ style }) => /Fraunces|Outfit/.test(style.fontFamily))
        .map(({ element, style }) => ({ element, size: parseFloat(style.fontSize), lineHeight: parseFloat(style.lineHeight) }));
      text.forEach(({ element, size, lineHeight }) => {
        element.style.fontSize = `${size * 2}px`;
        element.style.lineHeight = `${lineHeight * 2}px`;
      });
      return text.length;
    });
    expect(enlarged).toBeGreaterThan(16);
    report.push({ viewport: '320, text 200%', rows: await checkReading(page) });
    const last = screen.getByTestId('dream-guide-water-dream-symbols');
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    await page.screenshot({ path: testInfo.outputPath(`${theme}-320-large-text.png`) });
    await testInfo.attach('reading-geometry', { body: JSON.stringify(report, null, 2), contentType: 'application/json' });
  });
}

test('guides follow the system preference and keep explicit appearance choices', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await openGuides(page, 'auto');
  const screen = page.getByTestId('screen.dreamGuides');
  await expect(screen).toHaveCSS('background-color', 'rgb(240, 228, 212)');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(screen).toHaveCSS('background-color', 'rgb(3, 4, 13)');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(screen).toHaveCSS('background-color', 'rgb(240, 228, 212)');
});

test('dream films can be closed and the full recall transcript leads to capture', async ({ page }, testInfo) => {
  await openGuides(page, 'dark');
  const guidesScreen = page.getByTestId('screen.dreamGuides');
  const copy = getFilmCopy('fr');
  // The film belongs to chapter two, not the catalogue. Closing leaves this article open.
  await expect(guidesScreen.getByTestId(/^film\.open\./)).toHaveCount(0);
  await guidesScreen.getByTestId('dream-guide-remember-dreams').click();
  const detail = page.getByTestId('screen.dreamGuideDetail');
  const film = detail.getByTestId('guide.section.2').getByTestId('film.open.memory');
  await expectCompleteText(film.getByText(copy.films.memory.question, { exact: true }), film);
  await film.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('film-question.png') });
  const close = page.getByTestId('film.close');
  await film.click();
  await close.click();
  await expect(close).toBeHidden();
  await expect(page).toHaveURL(/\/dream-guide\/remember-dreams$/);
  await expect(detail.getByText('Au réveil · 7 h 12')).toBeVisible();
  await expect(detail.getByText('Un détail revient · 9 h 40')).toBeVisible();

  await film.click();
  const action = page.getByTestId('film.action');
  await expect(action).toHaveAccessibleName(copy.films.memory.action);
  // Wait for either outcome of WebGL startup. The text button can disappear
  // during loading when the player opens the transcript automatically.
  const ready = page.getByTestId('film.toggle').and(page.getByRole('button', { disabled: false }));
  const fallback = page.getByText(copy.still, { exact: true });
  await expect(ready.or(fallback)).toBeVisible({ timeout: 30_000 });
  if (await ready.isVisible()) {
    await page.screenshot({ path: testInfo.outputPath('film-player.png') });
    await page.getByTestId('film.transcript').click();
  }
  for (const cue of copy.films.memory.cues) {
    await expect(page.getByText(cue, { exact: true })).toBeVisible();
  }
  await expect(action).toHaveAccessibleName(copy.films.memory.action);
  await action.click();
  await expect(close).toBeHidden();
  await expect(page).toHaveURL(/\/recording(?:\?|$)/);
  await expect(page.getByTestId('screen.recording').filter({ visible: true })).toBeVisible();
  const input = page.getByPlaceholder(copy.captureHints.memory);
  await expect(input).toBeVisible();
  await expect(input).toHaveValue('');
});

for (const [guide, id] of [['understand-dreams', 'exam'], ['lucid-dreaming', 'awakening']] as const) {
  test(`dream films return to the same chapter after ${id}`, async ({ page }, testInfo) => {
    await openGuides(page, 'dark');
    await page.getByTestId(`dream-guide-${guide}`).click();
    const detail = page.getByTestId('screen.dreamGuideDetail');
    const chapter = detail.getByTestId('guide.section.2');
    const film = chapter.getByTestId(`film.open.${id}`);
    await expect(detail.getByTestId(/^film\.open\./)).toHaveCount(1);
    await page.setViewportSize({ width: 320, height: 568 });
    const copy = getFilmCopy('fr');
    await expectCompleteText(film.getByText(copy.films[id].title, { exact: true }), film);
    await film.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`${id}-article.png`) });
    await film.click();
    const ready = page.getByTestId('film.toggle').and(page.getByRole('button', { disabled: false }));
    await expect(ready).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('film.next').click();
    await expect(page.getByText(copy.films[id].cues[1], { exact: true })).toBeVisible();
    await expect(page.getByTestId('film.action')).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('film.transcript')).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: testInfo.outputPath(`${id}-scene.png`) });
    await page.getByTestId('film.transcript').click();
    for (const cue of copy.films[id].cues) await expect(page.getByText(cue, { exact: true })).toBeVisible();
    await page.getByTestId('film.action').click();
    await expect(page.getByTestId('film.close')).toBeHidden();
    await expect(film).toBeInViewport();
    await expect(page).toHaveURL(new RegExp(`/dream-guide/${guide}$`));
    await expect(detail.getByTestId('guide.reading.complete')).toBeVisible();
  });
}

test('dream films offer the water guide from the ocean symbol, without requiring playback', async ({ page }) => {
  await openGuides(page, 'light');
  await page.getByTestId('dream-guide-water-dream-symbols').click();
  const detail = page.getByTestId('screen.dreamGuideDetail');
  await expect(detail.getByTestId(/^film\.open\./)).toHaveCount(0);
  await detail.getByTestId('symbol.item.ocean').click();
  await page.getByTestId('screen.symbolDetail').getByTestId('film.open.meaning').click();
  const action = page.getByTestId('film.action');
  await expect(action).toHaveAccessibleName(getFilmCopy('fr').films.meaning.action);
  await action.click();
  await expect(page).toHaveURL(/\/dream-guide\/water-dream-symbols$/);
  await expect(page.getByTestId('film.close')).toBeHidden();
});

test('dream films compare the latest two mock stories only after an explicit tap', async ({ page }) => {
  await page.goto('/');
  await leaveOnboarding(page);
  await page.getByTestId('btn.recording.home').or(page.getByTestId('tab.home')).filter({ visible: true }).click();
  await signInFromToday(page, 'existing');
  await page.getByRole('tab', { name: 'Explorer', exact: true }).click();
  await page.getByTestId('btn.explorer.guides').click();
  await page.getByTestId('dream-guide-dream-journal').click();
  await page.getByTestId('guide.section.2').getByTestId('film.open.patterns').click();
  const comparison = page.getByTestId('film.comparison');
  const copy = getFilmCopy('fr');
  const action = page.getByTestId('film.action');
  await expect(action).toHaveAccessibleName(copy.films.patterns.action);
  await expect(comparison).toHaveCount(0);
  await action.click();
  await expect(comparison).toContainText(copy.compare);
  await expect(comparison).toContainText('The Infinite Library');
  await expect(comparison).toContainText('Ocean of Stars');
  await expect(comparison).not.toContainText('The Shadowy Pursuer');
  await expect(action).toHaveAccessibleName(copy.openJournal);
});
