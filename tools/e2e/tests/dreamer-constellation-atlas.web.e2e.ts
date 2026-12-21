// The constellation atlas, opened from Trends: every symbol that came back in the journal.
// The mock journal's dreams carry no symbol; every mock reading names Water, Light (the
// dreamer's own) and Doorway. So one read dream leaves three symbols seen once, taking shape,
// and a second makes them three constellations. Both are noted the morning after the full
// moon of 26 October 2026 (05:12 in Paris), and the first story is read as a lucid dream:
// each constellation wears both seals. The journeys run in Paris time. Math.random stays
// real: a capture draws its request id from it, and two equal ids would be one dream.
import type { Page } from 'playwright/test';
import { answerSeal, createParityTest, expect, leaveOnboarding, type ParityInfo, signInFromToday } from '../web-parity-fixtures';

const test = createParityTest({ viewport: { width: 390, height: 844 }, timezoneId: 'Europe/Paris' });

const FULL_MOON_MORNING = new Date('2026-10-26T06:30:00Z');
const LUCID_STORY = 'A lantern swung over the quiet harbor';
const SEALED_STORY = 'The moon floated low over the vineyard';
const SYMBOLS = ['d:water', 'p:guiding-light', 'd:door'];

const atlas = (page: Page) => page.getByTestId('screen.atlas').filter({ visible: true });
const constellation = (page: Page) => page.getByTestId('screen.constellation').filter({ visible: true });
const dreamPage = (page: Page) => page.getByTestId('screen.dreamDetail').filter({ visible: true });

async function startPlus(page: Page) {
  await page.clock.setSystemTime(FULL_MOON_MORNING);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await leaveOnboarding(page);
  await page.getByTestId('btn.recording.home').or(page.getByTestId('tab.home')).filter({ visible: true }).click();
  await signInFromToday(page, 'plus');
}

async function openTrends(page: Page) {
  await page.getByTestId('tab.stats').filter({ visible: true }).click();
  await expect(page.getByTestId('screen.trends').filter({ visible: true })).toHaveCount(1);
}

async function openAtlas(page: Page) {
  await openTrends(page);
  const row = page.getByTestId('trends.atlas.open');
  await row.scrollIntoViewIfNeeded();
  await row.click();
  await expect(atlas(page)).toHaveCount(1);
}

async function readDream(page: Page, story: string) {
  await page.getByTestId('tab.addDream').filter({ visible: true }).click();
  await page.getByTestId('input.dreamTranscript').fill(story);
  await page.getByTestId('btn.saveDream').click();
  await answerSeal(page, 'now');
  await expect(dreamPage(page).getByTestId('component.dreamDetail.readingZone')).toContainText('Symbols');
  await expect(dreamPage(page).getByTestId('component.dreamDetail.readingWait')).toHaveCount(0);
  await dreamPage(page).getByTestId('btn.navigateJournal').click();
}

async function selectTheme(page: Page, theme: 'light' | 'dark') {
  await openTrends(page);
  await page.getByTestId('btn.header.trends.settings').click();
  await page.getByTestId(`quick-settings.theme.${theme}`).click();
  await page.getByTestId('quick-settings.close').click();
  await expect(page.getByTestId('quick-settings.profile')).not.toBeInViewport();
}

async function shot(page: Page, info: ParityInfo, name: string) {
  // A reading's outcome notice covers the header for a few seconds; the capture waits it out.
  await expect(page.getByText('Dream analyzed · Tap to open')).toHaveCount(0);
  await expect.poll(() => atlas(page).getByTestId('atlas.list').evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await info.attach(name, { body: await page.screenshot(), contentType: 'image/png' });
}

async function shotConstellation(page: Page, info: ParityInfo, name: string) {
  await expect(page.getByText('Dream analyzed · Tap to open')).toHaveCount(0);
  await expect(constellation(page).getByTestId('constellation.name')).toBeVisible();
  // The story has finished arriving: its last dream is drawn, not still fading in.
  await expect.poll(() => constellation(page).getByTestId(/^dreamSymbol\.appearance\./).last()
    .evaluate((element) => element.checkVisibility({ opacityProperty: true }))).toBe(true);
  await expect.poll(() => constellation(page).getByTestId('constellation.scroll')
    .evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await info.attach(name, { body: await page.screenshot(), contentType: 'image/png' });
}

/** The atlas's card for Light, then Light's own page. */
async function openLight(page: Page) {
  await openAtlas(page);
  await atlas(page).getByTestId('atlas.card.p:guiding-light').click();
  await expect(constellation(page).getByTestId('constellation.name')).toHaveText('Light');
}

test('the atlas waits for a returning symbol, shows the ones taking shape, then keeps each constellation with its seals', async ({ page }, info) => {
  await startPlus(page);

  // The mock journal links no symbol: the atlas is empty and offers a capture.
  await openTrends(page);
  const row = page.getByTestId('trends.atlas.open');
  await row.scrollIntoViewIfNeeded();
  // The row closes the starry weeks' part of Trends.
  await expect(page.getByTestId('trends.section.constellations').locator('xpath=..').getByTestId('trends.atlas.open')).toHaveCount(1);
  await expect(page.getByTestId('trends.atlas.subtitle')).toHaveText('A symbol in two analyzed dreams forms a constellation.');
  await expect(row).toHaveAccessibleName('Constellation atlas. A symbol in two analyzed dreams forms a constellation.');
  await row.click();
  await expect(atlas(page)).toContainText('Constellation atlas');
  const empty = atlas(page).getByTestId('atlas.empty');
  await expect(empty).toHaveText('After an analysis, the symbols in your dream appear here. '
    + 'A symbol forms a constellation when it returns in another analyzed dream.Capture a dream');
  await expect(atlas(page).getByTestId('atlas.count')).toHaveCount(0);
  await expect(atlas(page).getByTestId('atlas.forming')).toHaveCount(0);
  await shot(page, info, 'atlas-empty');
  await atlas(page).getByTestId('atlas.empty.capture').click();
  await expect(page.getByTestId('screen.recording')).toBeVisible();

  // One read dream: its three symbols are taking shape, none is a constellation yet.
  await readDream(page, LUCID_STORY);
  await openAtlas(page);
  await expect(atlas(page).getByTestId('atlas.empty')).toHaveCount(0);
  await expect(atlas(page).getByTestId('atlas.first.capture')).toHaveText('Capture a dream');
  const forming = atlas(page).getByTestId('atlas.forming');
  await expect(forming).toContainText('Taking shape');
  await expect(atlas(page).getByTestId('atlas.forming.count'))
    .toHaveText('3 symbols have appeared once. Each one forms a constellation when it returns in a second analyzed dream.');
  await expect(forming.getByTestId('atlas.first.dream')).toContainText(LUCID_STORY);
  for (const key of SYMBOLS) {
    await expect(atlas(page).getByTestId(`atlas.forming.${key}`)).toHaveAccessibleName(/Oct 26, 2026 · A lantern/);
  }
  await shot(page, info, 'atlas-first-reading');
  await expect(atlas(page).getByTestId(/^atlas\.card\./)).toHaveCount(0);
  // A symbol taking shape opens its own page: a lone star, not yet a constellation.
  await atlas(page).getByTestId('atlas.forming.d:water').click();
  await expect(page).toHaveURL(/\/constellation\/d\.water$/);
  await expect(constellation(page).getByTestId('constellation.name')).toHaveText('Water');
  await expect(constellation(page).getByRole('heading', { name: 'Water' })).toHaveCount(1);
  await expect(constellation(page).getByTestId('constellation.forming')).toHaveText('This symbol has appeared in one dream. It forms a constellation if it returns in another analyzed dream.');
  await expect(constellation(page).getByTestId('atlas.dreams.open')).toContainText(LUCID_STORY);
  await expect(constellation(page).getByTestId('atlas.dreams.previous')).toHaveCount(0);
  await expect(constellation(page).getByTestId('constellation.stars')).toHaveCount(0);
  await expect(page.getByTestId('sheet.dreamSymbol').filter({ visible: true })).toHaveCount(0);
  await constellation(page).getByTestId('constellation.back').click();
  await expect(constellation(page)).toHaveCount(0);
  await expect(atlas(page)).toHaveCount(1);
  await atlas(page).getByTestId('atlas.back').click();
  await expect(atlas(page)).toHaveCount(0);
  await expect(page.getByTestId('screen.trends').filter({ visible: true })).toHaveCount(1);

  // A second read dream: three constellations.
  await readDream(page, SEALED_STORY);
  await openTrends(page);
  await page.getByTestId('trends.atlas.open').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('trends.atlas.subtitle')).toHaveText('3 constellations discovered in your journal');

  // The sky tells the constellation chosen, and leads to its symbol.
  await page.getByTestId('trends.voyage').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('trends.orbit.summary')).toHaveText('Light connects 2 dreams');
  const shortcut = page.getByTestId('trends.voyage.atlas');
  await expect(shortcut).toHaveAccessibleName('Light. View 2 dreams in the atlas');
  await expect(page.getByText('Dream analyzed · Tap to open')).toHaveCount(0);
  await shortcut.scrollIntoViewIfNeeded();
  await info.attach('sky-to-atlas', { body: await page.screenshot(), contentType: 'image/png' });
  await shortcut.click();
  await expect(constellation(page).getByTestId('atlas.dreams.open')).toContainText(SEALED_STORY);
  await constellation(page).getByTestId('constellation.back').click();
  await expect(constellation(page)).toHaveCount(0);
  await page.getByTestId('trends.voyage.map').click();
  const caption = page.getByTestId('trends.sky.caption');
  await caption.scrollIntoViewIfNeeded();
  // Light leads; the dictionary names the reading's Doorway Door; Wonder reads as Joy.
  await expect(caption).toHaveText('Light links 2 dreams, all noted on October 26. Often in the same dreams as Door. '
    + 'The emotion that returns most in them: Joy. Tap a star to preview its dream.');
  await expect(page.getByTestId('trends.sky.story.open')).toHaveText('See the story of Light');
  await page.getByTestId('trends.sky.constellation.d.water').click();
  await expect(caption).toHaveText(/^Water links 2 dreams, all noted on October 26\. Often in the same dreams as /);
  await expect(page.getByTestId('trends.sky.story.open')).toHaveText('See the story of Water');
  await page.getByTestId('trends.sky.story.open').click();
  await expect(page.getByTestId('text.dreamSymbol.title').filter({ visible: true })).toHaveText('Water');
  await page.getByTestId('btn.dreamSymbol.close').filter({ visible: true }).click();

  await page.getByTestId('trends.atlas.open').click();
  await expect(atlas(page).getByTestId('atlas.count')).toHaveText('3 constellations discovered');
  const cards = atlas(page).getByTestId(/^atlas\.card\./);
  await expect(cards).toHaveCount(3);
  for (const key of SYMBOLS) {
    const card = atlas(page).getByTestId(`atlas.card.${key}`);
    await expect(card.getByTestId('atlas.figure')).toHaveCount(1);
    await expect(card).toContainText('2 stars');
    await expect(card).toContainText('Discovered on October 26, 2026');
    await expect(card.getByTestId(/^atlas\.seal\./)).toHaveText(['Full moon', /^\W*Lucid$/]); // the eye is a glyph of the symbol font
    await expect(card.getByTestId('atlas.seal.full_moon')).toHaveCount(1);
    await expect(card.getByTestId('atlas.seal.lucid')).toHaveCount(1);
    await expect(card.getByTestId('atlas.seal.great')).toHaveCount(0);
  }
  await expect(atlas(page).getByTestId('atlas.card.d:water'))
    .toHaveAccessibleName('Water, 2 stars, Discovered on October 26, 2026, Full moon, Lucid');
  await expect(atlas(page).getByTestId('atlas.empty')).toHaveCount(0);
  await expect(atlas(page).getByTestId('atlas.forming')).toHaveCount(0);

  // A card opens the constellation's own page, not a sheet: its figure, name, stars, discovery and seals.
  await atlas(page).getByTestId('atlas.card.p:guiding-light').click();
  await expect(page).toHaveURL(/\/constellation\/p\.guiding-light$/);
  await expect(page.getByTestId('sheet.dreamSymbol').filter({ visible: true })).toHaveCount(0);
  const light = constellation(page);
  await expect(light.getByTestId('constellation.hero').getByTestId('atlas.figure')).toHaveCount(1);
  await expect(light.getByTestId('constellation.name')).toHaveText('Light');
  await expect(light.getByRole('heading', { name: 'Light' })).toHaveCount(1);
  await expect(light.getByTestId('constellation.stars')).toHaveText('2 stars');
  await expect(light.getByTestId('constellation.discovered')).toHaveText('Discovered on October 26, 2026');
  await expect(light.getByTestId(/^atlas\.seal\./)).toHaveText(['Full moon', /^\W*Lucid$/]);
  await expect(light.getByTestId('constellation.back')).toHaveAccessibleName('Back');
  // The dreamer's own symbol has no dictionary entry.
  await expect(light.getByTestId('constellation.dictionary')).toHaveCount(0);
  // The drawing and the accessible controls browse the same journal entries.
  const marker = light.getByTestId('atlas.selected');
  const latest = await marker.evaluate(element => ({
    x: Number(element.getAttribute('cx')), y: Number(element.getAttribute('cy')),
  }));
  await expect(light.getByTestId('atlas.dreams.position')).toHaveText('2 / 2');
  await light.getByRole('button', { name: 'Previous dream' }).click();
  await expect(light.getByTestId('atlas.dreams.position')).toHaveText('1 / 2');
  await expect(light.getByTestId('atlas.dreams.open')).toContainText(LUCID_STORY);
  await info.attach('choosing-a-star', { body: await page.screenshot(), contentType: 'image/png' });
  await light.getByTestId('atlas.sky').click({ position: latest });
  await expect(light.getByTestId('atlas.dreams.position')).toHaveText('2 / 2');
  await light.getByTestId('atlas.dreams.open').click();
  await expect(dreamPage(page)).toContainText(SEALED_STORY);
  await page.goBack();
  await expect(light.getByTestId('atlas.dreams.position')).toHaveText('2 / 2');
  // Its story: both of its dreams, oldest first, each opening its dream page.
  const traces = light.getByTestId(/^dreamSymbol\.appearance\./);
  await expect(traces).toHaveCount(2);
  await expect(traces.nth(0)).toContainText(LUCID_STORY);
  await expect(traces.nth(1)).toContainText(SEALED_STORY);
  await expect(light.getByTestId('btn.dreamSymbol.allDreams')).toHaveText(/^See the 2 dreams\W*$/); // the arrow is a glyph of the symbol font
  await traces.nth(0).click();
  await expect(dreamPage(page)).toContainText(LUCID_STORY);
  await page.goBack();
  await expect(constellation(page).getByTestId('constellation.name')).toHaveText('Light');
  // A companion opens its own constellation page, and the dictionary symbol leads to its entry.
  await constellation(page).getByTestId('dreamSymbol.companion.d.water').click();
  await expect(page).toHaveURL(/\/constellation\/d\.water$/);
  await expect(constellation(page).getByTestId('constellation.name')).toHaveText('Water');
  await expect(constellation(page).getByTestId('constellation.stars')).toHaveText('2 stars');
  const dictionary = constellation(page).getByTestId('constellation.dictionary');
  await expect(dictionary).toHaveText(/^Read the full entry\W*$/);
  await dictionary.click();
  await expect(page.getByTestId('screen.symbolDetail').filter({ visible: true })).toBeVisible();
  await expect(page).toHaveURL(/\/symbol-detail\/water$/);
  await page.goBack();
  await expect(constellation(page).getByTestId('constellation.name')).toHaveText('Water');
  // Back retraces the way: Water, then Light, then the atlas.
  await constellation(page).getByTestId('constellation.back').click();
  await expect(constellation(page).getByTestId('constellation.name')).toHaveText('Light');
  await constellation(page).getByTestId('constellation.back').click();
  await expect(constellation(page)).toHaveCount(0);
  await expect(atlas(page).getByTestId('atlas.count')).toHaveText('3 constellations discovered');

  // The same atlas in light and dark, and on a 320 screen, where the cards stack in one column.
  await atlas(page).getByTestId('atlas.back').click();
  await selectTheme(page, 'light');
  await openAtlas(page);
  await shot(page, info, 'atlas-light');
  await atlas(page).getByTestId('atlas.card.p:guiding-light').click();
  await shotConstellation(page, info, 'constellation-light');
  await constellation(page).getByTestId('constellation.back').click();
  await atlas(page).getByTestId('atlas.back').click();
  await selectTheme(page, 'dark');
  await openLight(page);
  await shotConstellation(page, info, 'constellation-dark');
  await constellation(page).getByTestId('constellation.back').click();
  await shot(page, info, 'atlas-dark');
  await page.setViewportSize({ width: 320, height: 844 });
  const left = (key: string) => atlas(page).getByTestId(`atlas.card.${key}`).evaluate((card) => Math.round(card.getBoundingClientRect().left));
  await expect.poll(async () => new Set(await Promise.all(SYMBOLS.map(left))).size).toBe(1);
  await shot(page, info, 'atlas-dark-320');
  await atlas(page).getByTestId('atlas.card.p:guiding-light').click();
  await shotConstellation(page, info, 'constellation-dark-320');

  await constellation(page).getByTestId('constellation.back').click();
  await expect(atlas(page).getByTestId('atlas.count')).toHaveText('3 constellations discovered');
  await atlas(page).getByTestId('atlas.back').click();
  await expect(page.getByTestId('screen.trends').filter({ visible: true })).toHaveCount(1);
});
