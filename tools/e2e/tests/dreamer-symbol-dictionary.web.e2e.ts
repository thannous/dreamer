// Historical exact UI assertions executed under the guarded TesterArmy engine.
import type { Locator, Page } from 'playwright/test';
import { createParityTest, expect, withDialog, type ParityInfo, leaveOnboarding } from '../web-parity-fixtures';

const test = createParityTest({ locale: 'fr-FR', viewport: { width: 390, height: 844 }, timezoneId: 'Europe/Paris' });

async function openDictionary(page: Page, theme: 'light' | 'dark' | 'auto' = 'light') {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await leaveOnboarding(page);
  await expect(page.getByTestId('screen.recording')).toBeVisible();
  await page.getByTestId('tab.explore').filter({ visible: true }).click();
  await page.getByTestId('btn.header.explore.settings').click();
  await page.getByTestId(`quick-settings.theme.${theme}`).click();
  await page.getByTestId('quick-settings.close').click();
  await expect(page.getByTestId('quick-settings.drawer')).not.toBeInViewport();
  await page.getByTestId('btn.explorer.symbols').click();
  await expect(page.getByTestId('screen.symbolDictionary').filter({ visible: true })).toBeVisible();
}

async function completeTitle(title: Locator, row: Locator) {
  await expect(title).toBeVisible();
  const box = (await row.boundingBox())!;
  const text = await title.evaluate(element => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const rects = Array.from(range.getClientRects());
    return { left: Math.min(...rects.map(r => r.left)), right: Math.max(...rects.map(r => r.right)),
      bottom: Math.max(...rects.map(r => r.bottom)), width: innerWidth };
  });
  expect(text.left).toBeGreaterThanOrEqual(0);
  expect(text.right).toBeLessThanOrEqual(text.width);
  expect(text.bottom).toBeLessThanOrEqual(box.y + box.height + 1);
}

for (const theme of ['light', 'dark'] as const) {
  test(`dictionary hierarchy, long titles and destinations in ${theme}`, async ({ page }, info) => {
    await page.emulateMedia({ colorScheme: theme === 'light' ? 'dark' : 'light' });
    await openDictionary(page, theme);
    const screen = page.getByTestId('screen.symbolDictionary').filter({ visible: true });
    await expect(screen).toHaveCSS('background-color', theme === 'light' ? 'rgb(240, 228, 212)' : 'rgb(3, 4, 13)');
    const search = page.getByPlaceholder('Rechercher un symbole...');
    const popular = page.getByTestId('symbol-popular');
    const modes = page.getByTestId('symbol-browse-modes');
    const searchBox = (await search.boundingBox())!;
    expect(searchBox.y).toBeLessThan((await popular.boundingBox())!.y);
    expect(searchBox.y).toBeLessThan((await modes.boundingBox())!.y);
    await page.getByTestId('symbol-letter-D').click();
    await expect(page.getByTestId('symbol-letter-D')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('symbol-list').getByTestId(/^symbol\.item\./)).toHaveCount(10);
    await expect(page.getByTestId('symbol.item.dancing')).toContainText('Danser');
    for (const [id, name] of [['deceased-person', 'Défunt / Personne décédée'], ['teeth', 'Dents (perdre ses dents)']]) {
      const row = page.getByTestId(`symbol.item.${id}`);
      await completeTitle(row.getByText(name, { exact: true }), row);
      // A row opens the sheet through its href, so the web reads it as a link (Enter opens it).
      await expect(row).toHaveRole('link');
    }
    await page.screenshot({ path: info.outputPath(`dictionary-${theme}-390-D.png`) });
    await page.getByTestId('symbol.item.deceased-person').click();
    await expect(page).toHaveURL(/symbol-detail\/deceased-person.*source=dictionary/);
    const detail = page.getByTestId('screen.symbolDetail').filter({ visible: true });
    await expect(detail).toHaveCSS('background-color', 'rgb(13, 9, 25)');
    const heading = detail.getByRole('heading', { name: 'Interprétation', exact: true });
    await expect(heading).toBeVisible();
    await expect(heading).toHaveCSS('color', 'rgb(255, 249, 239)');
    await page.screenshot({ path: info.outputPath(`symbol-night-from-${theme}.png`) });
    await page.goBack();
    await expect(screen).toHaveCSS('background-color', theme === 'light' ? 'rgb(240, 228, 212)' : 'rgb(3, 4, 13)');
    await page.getByTestId('symbol-letter-D').click();
    await expect(page.getByTestId('symbol-letter-D')).toHaveAttribute('aria-pressed', 'false');
    await page.getByTestId('symbol-popular').getByTestId('symbol.popular.water').click();
    await expect(page).toHaveURL(/symbol-detail\/water/);
    await page.goBack();
    await page.getByTestId('btn.symbolDictionary.guides').click();
    await expect(page.getByTestId('screen.dreamGuides')).toBeVisible();
    await page.getByTestId('btn.dreamGuides.dictionary').click();
    await expect(screen).toBeVisible();
    await page.getByTestId('symbol-dictionary-back').filter({ visible: true }).click();
    await expect(page.getByTestId('screen.dreamGuides')).toBeVisible();
  });
}

test('search matches accents and excerpts, resets unavailable letters and recovers from empty filters', async ({ page }, info) => {
  await openDictionary(page);
  const search = page.getByPlaceholder('Rechercher un symbole...');
  const rows = page.getByTestId('symbol-list').getByTestId(/^symbol\.item\./);
  await page.getByTestId('symbol-letter-D').click();
  await search.fill('poursuivi');
  await expect(rows).toHaveCount(2);
  await expect(page.getByTestId('symbol-letter-D')).toBeDisabled();
  await expect(page.getByTestId('symbol.item.police')).toBeVisible();
  await expect(page.getByTestId('symbol.item.chase')).toBeVisible();
  await expect(page.getByTestId('symbol-popular')).toHaveCount(0);
  await expect(page.getByText('Dans les descriptions', { exact: true })).toBeVisible();
  await page.getByTestId('symbol.item.police').click();
  await expect(page).toHaveURL(/symbol-detail\/police.*source=search/);
  await page.goBack();
  await expect(search).toHaveValue('poursuivi');
  for (const query of ['coeur', 'cœur', 'vent']) {
    await search.fill(query);
    const expected = query === 'vent' ? 'wind' : 'heart';
    await expect(rows.first()).toHaveAttribute('data-testid', `symbol.item.${expected}`);
    await expect(page.getByTestId('symbol-search-exact')).toContainText(query === 'vent' ? 'Vent' : 'Cœur');
  }
  await search.fill('defunt');
  await expect(rows).toHaveCount(1);
  await expect(page.getByTestId('symbol.item.deceased-person')).toBeVisible();
  await search.fill('astronaute');
  await expect(rows).toHaveCount(0);
  await expect(page.getByText('Aucun symbole trouvé', { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('dictionary-empty.png') });
  await page.getByTestId('symbol-search').getByRole('button').click();
  await expect(search).toHaveValue('');
  await expect(page.getByTestId('symbol.item.abandonment')).toBeVisible();
  await page.getByTestId('symbol-mode-theme').click();
  await page.getByTestId('symbol-category-actions').click();
  await expect(page.getByTestId('symbol.item.falling')).toBeVisible();
  await search.fill('poursuivi');
  await expect(rows).toHaveCount(1);
  await expect(page.getByTestId('symbol.item.chase')).toBeVisible();
  await page.getByTestId('symbol-category-nature').click();
  await expect(page.getByText('Aucun symbole trouvé', { exact: true })).toBeVisible();
  await page.getByTestId('symbol-search').getByRole('button').click();
  await expect(page.getByTestId('symbol.item.water')).toBeVisible();
  await page.getByTestId('symbol-category-nature').click();
  await expect(page.getByTestId('symbol-category-all')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('symbol-mode-alphabetical').click();
  await expect(page.getByTestId('symbol.item.abandonment')).toBeVisible();
  await page.screenshot({ path: info.outputPath('dictionary-recovered.png') });
});

test('system theme changes while dictionary is open', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await openDictionary(page, 'auto');
  const screen = page.getByTestId('screen.symbolDictionary').filter({ visible: true });
  await expect(screen).toHaveCSS('background-color', 'rgb(240, 228, 212)');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(screen).toHaveCSS('background-color', 'rgb(3, 4, 13)');
});

test('short viewports and doubled browser text keep filters and long results reachable', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openDictionary(page, 'dark');
  await page.getByTestId('symbol-letter-D').click();
  const screen = page.getByTestId('screen.symbolDictionary').filter({ visible: true });
  // Layout stress only: this does not qualify native Dynamic Type or screen-reader gestures.
  await screen.evaluate(root => {
    const texts = Array.from(root.querySelectorAll<HTMLElement>('[dir="auto"]'))
      .map(element => ({ element, style: getComputedStyle(element) }))
      .filter(({ style }) => /Fraunces|Outfit/.test(style.fontFamily));
    for (const { element, style } of texts) {
      element.style.fontSize = `${parseFloat(style.fontSize) * 2}px`;
      element.style.lineHeight = `${parseFloat(style.lineHeight) * 2}px`;
    }
  });
  const long = page.getByTestId('symbol.item.deceased-person');
  await long.scrollIntoViewIfNeeded();
  await completeTitle(long.getByText('Défunt / Personne décédée', { exact: true }), long);
  await expect(long).toBeInViewport();
  await page.screenshot({ path: info.outputPath('dictionary-320-large-text.png') });
  await page.getByTestId('symbol-mode-theme').scrollIntoViewIfNeeded();
  await page.getByTestId('symbol-mode-theme').click();
  await page.getByTestId('symbol-category-actions').click();
  await expect(page.getByTestId('symbol.item.falling')).toBeVisible();
  await testInfoGeometry(page, info);
});

async function testInfoGeometry(page: Page, info: ParityInfo) {
  const bounds = await page.getByTestId('symbol-list').boundingBox();
  await info.attach('dictionary-layout', { body: JSON.stringify({ viewport: page.viewportSize(), list: bounds }), contentType: 'application/json' });
}

test('dictionary entered from onboarding returns to the main app', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByTestId('btn.onboarding.intro.next').click();
  // With feature sheets, "Commencer" first tells the three stories; the cross moves on.
  if (process.env.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED === 'true') {
    await withDialog(page, 'accept', () => page.getByTestId('btn.onboarding.feature.close').click());
  }
  await page.getByTestId('btn.onboarding.path.dictionary').click();
  await page.getByTestId('btn.onboarding.primary').click();
  await expect(page).toHaveURL(/symbol-dictionary\?source=onboarding/);
  await expect(page.getByTestId('screen.symbolDictionary').filter({ visible: true })).toBeVisible();
  await page.getByTestId('symbol-dictionary-back').filter({ visible: true }).click();
  await expect(page.getByTestId('tab.explore').filter({ visible: true })).toBeVisible();
  await expect(page).not.toHaveURL(/symbol-dictionary/);
});

const pressTest = createParityTest({ viewport: { width: 390, height: 844 } });

pressTest('a poster opens its sheet when its painting fails during the press', async ({ page }) => {
  // A painting that cannot load gives way to another under the finger. On the web a press
  // whose target leaves the page never clicks, so the painting must not be that target.
  let fail!: () => void;
  const failing = new Promise<void>(resolve => { fail = resolve; });
  await page.route(/\/img\/(symbols\/atlas-six-v2\/water\/|seo\/symbols-v2\/water-)/, async route => {
    await failing;
    await route.abort();
  });
  await openDictionary(page);
  const poster = page.getByTestId('symbol-popular').getByTestId('symbol.popular.water');
  const portrait = poster.locator('img[src*="/atlas-six-v2/water/"]');
  await expect(portrait).toHaveCount(1);
  const box = (await poster.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  fail();
  await expect(portrait).toHaveCount(0);
  await page.mouse.up();
  await expect(page).toHaveURL(/symbol-detail\/water/);
});

pressTest('a keyboard reader loads the portrait first and the painted scenes when approaching them', async ({ page }) => {
  const scenes = new Set<string>();
  await page.route(/\/img\/symbols\/[^/]+\/water\//, async route => {
    const scene = new URL(route.request().url()).pathname.match(/\/scene-(.+?)-\d+-/);
    if (scene) scenes.add(scene[1]);
    await route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="48"/>' });
  });
  await openDictionary(page);
  const poster = page.getByTestId('symbol-popular').getByTestId('symbol.popular.water');
  await poster.press('Enter');
  const detail = page.getByTestId('screen.symbolDetail').filter({ visible: true });
  const portrait = detail.locator('picture img[src*="/water/portrait-"]').last();
  await expect(portrait).toHaveCSS('opacity', '1');
  expect(await portrait.evaluate((image: HTMLImageElement) => image.currentSrc)).toContain('.avif');
  const tiles = detail.getByTestId(/^symbol-scene-/);
  await expect(tiles).toHaveCount(3);
  await expect(tiles.first()).not.toBeInViewport();
  expect(scenes.size).toBe(0);
  await tiles.first().scrollIntoViewIfNeeded();
  await expect.poll(() => scenes.size).toBe(3);
  await tiles.last().press('Enter');
  await expect(tiles.last()).toHaveAttribute('aria-pressed', 'true');
});

test('dictionary keeps the visible symbol across compact and illustrated layouts', async ({ page }, info) => {
  await openDictionary(page);
  const items = page.getByTestId('symbol-list').getByTestId(/^symbol\.item\./);
  // Move past the header to a known symbol. The first scroll lets FlatList
  // mount the following batch before it lines up the second destination.
  // Araignée is tenth in French, so it must land in the right column.
  for (const id of ['bee', 'spider']) {
    const symbol = page.getByTestId(`symbol.item.${id}`);
    await expect.poll(async () => {
      await symbol.evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
      return Math.abs((await symbol.boundingBox())!.y);
    }).toBeLessThan(2);
  }
  const topRow = () => items.evaluateAll(nodes => nodes.map(el => ({
    id: el.getAttribute('data-testid')!, rect: el.getBoundingClientRect().toJSON() as DOMRect,
  })).filter(({ rect }) => rect.bottom > 12 && rect.top < innerHeight)
    .sort((a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left));
  await expect.poll(async () => (await topRow())[0]?.id).toBe('symbol.item.spider');
  const compact = await topRow();
  const anchor = page.getByTestId(compact[0].id);
  await page.setViewportSize({ width: 951, height: 669 });
  await expect.poll(async () => (await topRow()).slice(0, 2).map(row => row.id)).toContain(compact[0].id);
  await expect.poll(async () => {
    const visible = await topRow();
    return visible.some((left, i) => {
      const right = visible[i + 1];
      return right && Math.abs(left.rect.top - right.rect.top) < 1
        && left.rect.right < 951 / 2 && right.rect.left > 951 / 2;
    });
  }).toBe(true);
  await page.screenshot({ path: info.outputPath('dictionary-wide-anchor.png') });
  await expect.poll(async () => (await topRow())[1]?.id).toBe(compact[0].id);
  await anchor.click();
  await expect(page).toHaveURL(/symbol-detail\//);
  const sheetUrl = page.url();
  await page.setViewportSize({ width: 466, height: 678 });
  await expect(page).toHaveURL(sheetUrl);
  await expect(page.getByText('Interprétation', { exact: true })).toBeVisible();
  await page.goBack();
  await expect.poll(async () => (await topRow())[0]?.id).toBe(compact[0].id);
  await anchor.focus();
  await page.setViewportSize({ width: 360, height: 730 });
  await expect(anchor).toBeFocused();
  await expect.poll(async () => (await topRow())[0]?.id).toBe(compact[0].id);
});

test('dictionary keeps the search, classification and filter while resizing', async ({ page }) => {
  await openDictionary(page);
  const search = page.getByPlaceholder('Rechercher un symbole...');
  await page.getByTestId('symbol-mode-theme').click();
  await page.getByTestId('symbol-category-actions').click();
  await search.fill('poursuivi');
  for (const width of [669, 360]) {
    await page.setViewportSize({ width, height: 951 });
    await expect(search).toHaveValue('poursuivi');
    await expect(page.getByTestId('symbol-mode-theme')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('symbol-category-actions')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('symbol.item.chase')).toBeInViewport();
  }
});
