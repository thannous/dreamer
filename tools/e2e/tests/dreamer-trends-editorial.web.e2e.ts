// Historical exact UI assertions executed under the guarded TesterArmy engine.
import { test as journey } from '@e2e-dev/web';
import { expect as check } from 'e2e';
import type { Page } from 'playwright/test';
import { answerAiConsent, startGuest as startWithoutConsent } from '../dreamer-release-fixtures';
import { webLocale } from '../web-engine';
import { guardNetwork } from '../web-fixtures';
import { answerSeal, createParityTest, expect, type ParityInfo, leaveOnboarding } from '../web-parity-fixtures';

const test = createParityTest({ viewport: { width: 390, height: 844 }, timezoneId: 'Europe/Paris' });

// The historical parity fixture pre-grants AI permission and freezes the clock.
// Here two fresh, separate entries must connect solely through their original text.
journey('a guest rereads two dreams linked by a house without AI', {
  tags: ['locale-en-US', 'first-star'], timeout: 180_000,
  skip: webLocale !== 'en-US' ? 'Requires the English dictionary.' : false,
}, async ({ app, screen, browser }) => {
  const requests = await guardNetwork(browser, app);
  await browser.setViewport({ width: 390, height: 844 });
  await browser.emulateMedia({ reducedMotion: 'reduce' });
  await startWithoutConsent(app, screen, browser);
  const first = 'I found a house beneath the stars.';
  const next = 'The house now overlooks the sea.';
  const visible = (id: string) => screen.getByTestId(id, { visible: true });
  const save = async (text: string) => {
    await visible('input.dreamTranscript').fill(text);
    await visible('btn.saveDream').tap();
  };
  await save(first);
  await answerAiConsent(screen, 'decline');
  await visible('btn.savedDream.star').tap();
  await check(visible('trends.section.sky')).toContainText('Your first star');
  await check(visible('trends.sky.timeline')).toContainText('Tap your star to read a passage from your dream.');
  await check(screen.getByTestId('trends.orbit.scene')).toHaveCount(0);
  await visible('trends.voyage.planet').tap();
  await check(visible('trends.voyage.heading')).toContainText('Tap a date to read a dream excerpt.');
  await check(visible('trends.voyage.heading')).not.toContainText('The sky of your dreams');
  await check(screen.getByTestId('trends.sky.timeline')).toHaveCount(0);
  await visible('trends.period.7').tap();
  await visible('trends.sky.backToDream').tap();
  await check(visible('component.transcriptCard')).toContainText(first);
  await check(screen.getByTestId('modal.aiConsent')).toHaveCount(0);
  await visible('btn.savedDream.star').tap();
  await check(visible('trends.sky.backToDream')).toBeVisible();
  await visible('tab.addDream').tap();
  await save(next);
  // With reduced motion the second save goes straight to the page, without the seal animation.
  await visible('btn.savedDream.star').tap();
  // One live sky, even when the previous dream was also opened from its star.
  await check(screen.getByTestId('screen.trends')).toHaveCount(1);
  await check(visible('trends.sky.pair')).toContainText('House');
  await check(screen.getByTestId('trends.sky.pair.thread')).toHaveCount(1);
  await check(screen.getByTestId('trends.preview.together')).toHaveCount(0);
  await check.poll(() => browser.evaluate(() => {
    const star = document.querySelector('[data-testid="trends.sky.ring"]')?.getBoundingClientRect();
    return !!star && star.top >= 0 && star.bottom < innerHeight;
  })).toBe(true);
  await app.screenshot('two-stories-without-ai');
  await visible('trends.sky.pair.toggle').tap();
  await check(screen.getByTestId('trends.sky.pair.thread')).toHaveCount(0);
  await check(screen.getByTestId('trends.sky.pair.read')).toHaveCount(0);
  await visible('trends.sky.pair.toggle').tap();
  await visible('trends.sky.pair.read').tap();
  await check(visible('trends.preview.story.0')).toContainText(first);
  await check(visible('trends.preview.story.1')).toContainText(next);
  await visible('trends.preview.open.0').tap();
  await check(visible('component.transcriptCard')).toContainText(first);
  await check(screen.getByTestId('component.dreamDetail.readingZone')).toHaveCount(0);
  await check(screen.getByTestId('modal.aiConsent')).toHaveCount(0);
  check(await browser.evaluate(() => localStorage.getItem('noctalia.aiConsent.v2'))).toBeNull();
  check(requests).toEqual([]);
});

// The mock Plus journal holds 8 entries, one every two days back from 2 October 2026.
// Garden in the Clouds is a memory entered on 26 September, so only 7 nights are known.
// 5 analyzed, 3 not (failed, pending, never asked). Mystical, noir and calm hold two each.
const SECTIONS = ['trends.section.period', 'trends.section.seal', 'trends.section.nights', 'trends.section.sky'];

async function startGuest(page: Page) {
  await page.clock.setFixedTime(new Date('2026-10-02T12:00:00Z'));
  await page.addInitScript(() => { Math.random = () => 0.5; });
  await page.goto('/');
  await leaveOnboarding(page);
  await expect(page.getByTestId('screen.recording')).toBeVisible();
}

async function openTrends(page: Page) {
  await page.getByRole('tab').and(page.getByTestId('tab.stats')).click();
  await expect(page.getByTestId('screen.trends').filter({ visible: true })).toHaveCount(1);
}

async function expandNights(page: Page) {
  const toggle = page.getByTestId('trends.expand.nights');
  if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
}

async function selectMap(page: Page) {
  await page.getByTestId('trends.voyage.map').click();
  await expect(page.getByTestId('trends.sky.canvas')).toBeVisible();
}

async function expectFiltersAboveMap(page: Page) {
  const order = await page.getByTestId('trends.section.sky').evaluate(root =>
    ['trends.voyage.map', 'trends.sky.lens', 'trends.sky.facets', 'trends.sky.canvas'].map(id =>
      root.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect().top));
  expect(order[0]).toBeLessThan(order[1]);
  expect(order[1]).toBeLessThan(order[2]);
  expect(order[2]).toBeLessThan(order[3]);
}

async function finishProfileWelcome(page: Page) {
  const skip = page.getByTestId('btn.onboarding.skip');
  const recording = page.getByTestId('screen.recording');
  await expect.poll(async () => await skip.isVisible() || await recording.isVisible()).toBe(true);
  if (await skip.isVisible()) {
    await skip.click();
    // Skipping the introduction opens the journal; this journey starts from capture.
    await page.getByTestId('tab.addDream').filter({ visible: true }).click();
  }
  await expect(recording).toBeVisible();
}

async function signInPlus(page: Page) {
  await page.getByTestId('btn.recording.home').or(page.getByTestId('tab.home')).filter({ visible: true }).click();
  await page.getByTestId('btn.header.home.settings').click();
  await page.getByTestId('quick-settings.signin').click();
  await page.getByTestId('btn.mockProfile.plus').click();
  await finishProfileWelcome(page);
}

async function selectTheme(page: Page, theme: 'light' | 'dark' | 'auto') {
  await page.getByTestId('btn.header.trends.settings').click();
  await page.getByTestId(`quick-settings.theme.${theme}`).click();
  await page.getByTestId('quick-settings.close').click();
  // The profile row has real bounds; the drawer container can have zero height while its content is still sliding.
  await expect(page.getByTestId('quick-settings.profile')).not.toBeInViewport();
}

async function expectWithinScreen(page: Page, ids: string[]) {
  for (const id of ids) {
    await expect.poll(() => page.getByTestId(id).evaluate(element => element.scrollWidth - element.clientWidth),
      { message: `${id} should fit within its available width` }).toBeLessThanOrEqual(0);
  }
}

async function artifact(page: Page, info: ParityInfo, name: string, ids: string[]) {
  await expectWithinScreen(page, ids);
  await info.attach(name, { body: await page.screenshot(), contentType: 'image/png' });
}

/**
 * The sky's timed motion has ended: a capture shows it settled. The next star's breath never
 * ends, and the horizon follows the scroll on its own timeline.
 */
async function settledMotion(page: Page, sectionId = 'trends.section.sky') {
  await expect.poll(() => page.getByTestId(sectionId).evaluate((section) => section.getAnimations({ subtree: true })
    .filter((animation) => animation.timeline === document.timeline && animation.playState === 'running'
      && animation.effect?.getTiming().iterations !== Infinity).length)).toBe(0);
}

async function checkThemeNames(page: Page) {
  await settledMotion(page, 'trends.section.seal');
  const labels = page.getByTestId(/^trends\.seal\.name\./);
  await expect(labels).toHaveCount(6);
  await expect.poll(() => labels.evaluateAll(nodes => nodes.every(node => {
    const bounds = node.getBoundingClientRect();
    return bounds.left >= 0 && bounds.right <= innerWidth && bounds.width > bounds.height
      && node.scrollWidth <= node.clientWidth;
  }))).toBe(true);
}

/** The lens switch's sliding thumb sits under the checked lens once its slide ends. */
async function expectLensThumb(page: Page, lens: 'symbols' | 'emotions' | 'types') {
  const thumb = page.getByTestId('trends.sky.lens').getByRole('radiogroup').locator(':scope > div').first();
  const left = async () => {
    const [box, target] = await Promise.all([thumb.boundingBox(), page.getByTestId(`trends.sky.lens.${lens}`).boundingBox()]);
    return box && target ? Math.round(Math.abs(box.x - target.x)) : -1;
  };
  await expect.poll(left).toBeLessThanOrEqual(1);
}

const journalItems = (page: Page) => page.getByTestId(/^dream\.item\.\d+$/).filter({ visible: true });

test('an empty journal offers its first capture instead of a row of zeros', async ({ page }, info) => {
  await startGuest(page);
  await openTrends(page);
  await expect(page.getByTestId('trends.empty')).toContainText('Your first dream will light the first star of your trends.');
  await expect(page.getByTestId('trends.figures')).toHaveCount(0);
  await expect(page.getByTestId('trends.section.seal')).toHaveCount(0);
  await selectTheme(page, 'light');
  await page.setViewportSize({ width: 320, height: 844 });
  await artifact(page, info, 'empty-light-320', ['trends.empty']);
  await selectTheme(page, 'dark');
  await artifact(page, info, 'empty-dark-320', ['trends.empty']);
  await page.getByTestId('trends.cta.primary').click();
  await page.getByTestId('input.dreamTranscript').fill('A short synthetic dream about a quiet garden.');
  await page.getByTestId('btn.saveDream').click();
  await expect(page.getByTestId('component.transcriptCard')).toContainText('A short synthetic dream about a quiet garden.');
  await expect(page.getByTestId('component.dreamDetail.readingZone')).toContainText(/\S[\s\S]{80}/);
  await info.attach('first-capture-inline-analysis', { body: await page.screenshot(), contentType: 'image/png' });
  await page.getByTestId('btn.navigateJournal').click();
  await expect(journalItems(page)).toContainText('A short synthetic dream about a quiet garden.');
});

test('30 nights read honestly, a chosen sign turns the seal, and Intl.PluralRules may be missing', async ({ page }, info) => {
  // Hermes builds may provide number/date formatters without this constructor.
  await page.addInitScript(() => Object.defineProperty(Intl, 'PluralRules', { value: undefined, configurable: true }));
  await startGuest(page);
  await signInPlus(page);
  await openTrends(page);

  await expect(page.getByTestId('trends.period.30')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('trends.figure.dreams.value')).toHaveText('8');
  await expect(page.getByTestId('trends.figure.nights.value')).toHaveText('7');
  await expect(page.getByTestId('trends.figure.streak.value')).toHaveText('1');
  // Nothing was noted in the 30 nights before: no comparison is claimed.
  await expect(page.getByTestId('trends.range')).toHaveText('Sep 3 – Oct 2');
  await expect(page.getByTestId('trends.figure.dreams.note')).toHaveCount(0);
  await expect(page.getByTestId('trends.section.seal')).toBeInViewport();
  await expect(page.getByTestId('trends.section.nights')).toHaveCount(0);
  await expect(page.getByTestId('trends.section.returns')).toHaveCount(0);
  await expect(page.getByTestId('trends.expand.patterns')).toHaveCount(0);
  await info.attach('trends-overview', { body: await page.screenshot(), contentType: 'image/png' });
  // Three themes hold two dreams each: none leads.
  await expect(page.getByTestId('trends.seal.sentence')).toHaveText('No theme leads: tap a sign to see its dreams.');
  await expect(page.getByTestId('trends.seal.open')).toHaveCount(0);

  await page.getByTestId('trends.seal.sign.mystical').click();
  await expect(page.getByTestId('trends.seal.sentence')).toHaveText('Mystical: 2 of 8 dreams.');
  await expect(page.getByTestId('trends.seal.open')).toContainText('See these 2 dreams');
  await page.getByTestId('trends.seal.sign.luminous').click();
  await expect(page.getByTestId('trends.seal.sentence')).toHaveText('Luminous: none of 8 dreams.');
  await expect(page.getByTestId('trends.seal.open')).toHaveCount(0);
  // The turning ring never pushes the page sideways.
  await expect.poll(() => page.getByTestId('trends.section.seal').evaluate((element) => {
    let current: Element | null = element;
    while (current) {
      if (current.scrollLeft !== 0) return current.scrollLeft;
      current = current.parentElement;
    }
    return 0;
  })).toBe(0);

  await expandNights(page);
  await page.getByTestId('trends.section.nights').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('trends.nights.stat.perWeek')).toHaveText(/3\.7\s*dreams per week/);
  await expect(page.getByTestId('trends.nights.stat.richest')).toHaveText(/Friday\s*your richest night/);
  await expect(page.getByTestId('trends.nights.stat.last')).toHaveText(/Today\s*your last dream/);
  // Today already holds a dream: the run needs no nudge.
  await expect(page.getByTestId('trends.nights.nudge')).toHaveCount(0);

  await selectMap(page);
  await expect(page.getByTestId('trends.sky.legend.toAnalyze')).toHaveAccessibleName('See the 3 dreams to analyze');
  await page.getByTestId('trends.sky.lens.emotions').click();
  await expect(page.getByTestId('trends.sky.caption')).toContainText('3 of 5 analyzed dreams');
  await expectFiltersAboveMap(page);
  await page.getByTestId('trends.sky.lens.types').click();
  await expect(page.getByTestId('trends.sky.type.symbolic-dream')).toHaveAccessibleName('Symbolic dream, 4 dreams');
  await expect(page.getByTestId('trends.sky.type.lucid-dream')).toContainText('Lucid Dream');
  await expectFiltersAboveMap(page);

  const background = () => page.getByTestId('trends.section.period').evaluate((element) => {
    let current: Element | null = element;
    while (current) {
      const value = getComputedStyle(current).backgroundColor;
      if (value !== 'rgba(0, 0, 0, 0)' && value !== 'transparent') return value;
      current = current.parentElement;
    }
    return '';
  });
  await page.getByTestId('trends.section.period').scrollIntoViewIfNeeded();
  await selectTheme(page, 'light');
  await expect.poll(background).toBe('rgb(251, 239, 218)');
  await artifact(page, info, 'populated-light', SECTIONS);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(background).toBe('rgb(251, 239, 218)');
  await selectTheme(page, 'dark');
  await expect.poll(background).toBe('rgb(10, 14, 32)');
  await artifact(page, info, 'populated-dark', SECTIONS);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(background).toBe('rgb(10, 14, 32)');
  await selectTheme(page, 'auto');
  await expect.poll(background).toBe('rgb(251, 239, 218)');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(background).toBe('rgb(10, 14, 32)');
});

test('each door opens the journal on exactly those dreams, and the period changes every figure', async ({ page }, info) => {
  await startGuest(page);
  await signInPlus(page);
  await openTrends(page);

  // A sign's door: its theme over the 30 nights.
  await page.getByTestId('trends.seal.sign.mystical').click();
  await page.getByTestId('trends.seal.open').click();
  await expect(page.getByTestId('btn.filterTheme')).toContainText('Mystical');
  await expect(page.getByTestId('btn.filterDate')).toBeVisible();
  await expect(journalItems(page)).toHaveCount(2);
  await expect(journalItems(page).first()).toContainText('The Infinite Library');
  await expect(journalItems(page).last()).toContainText('Meeting My Future Self');
  await info.attach('journal-from-seal', { body: await page.screenshot(), contentType: 'image/png' });

  // The dreams still to analyze.
  await openTrends(page);
  await selectMap(page);
  await page.getByTestId('trends.sky.legend.toAnalyze').click();
  await expect(page.getByTestId('btn.filterTheme')).toHaveCount(0);
  await expect(journalItems(page)).toHaveCount(3);
  for (const title of ['The Shadowy Pursuer', 'The Forgotten Classroom', 'The Broken Mirror']) {
    await expect(journalItems(page).filter({ hasText: title })).toHaveCount(1);
  }

  // 7 nights: 4 dreams against 3 the week before. A night picked in the 30 leaves with
  // them, and the latest night of the 7 takes its place.
  await openTrends(page);
  await expandNights(page);
  await page.getByTestId('trends.nights.night.2026-09-20').click();
  await expect(page.getByTestId('trends.nights.selected')).toContainText('Sep 20');
  await page.getByTestId('trends.period.7').click();
  await expect(page.getByTestId('trends.nights.selected')).toContainText('Oct 2');
  await expect(page.getByTestId('trends.period.7')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('trends.figure.dreams.value')).toHaveText('4');
  await expect(page.getByTestId('trends.figure.nights.value')).toHaveText('3');
  await expect(page.getByTestId('trends.nights.night.2026-09-26')).toHaveAttribute('aria-label', /no dream$/);
  await expect(page.getByTestId('trends.figure.dreams.note')).toHaveText('+1');
  await expect(page.getByTestId('trends.range')).toHaveText('Sep 26 – Oct 2 compared with the 7 nights before');
  await expect(page.getByTestId(/^trends\.nights\.night\./)).toHaveCount(7);
  await page.getByTestId('trends.nights.night.2026-09-28').click();
  await expect(page.getByTestId('trends.nights.selected')).toContainText('The Shadowy Pursuer');
  await expect(page.getByTestId('trends.nights.selected')).toContainText('to analyze');
  await info.attach('seven-nights', { body: await page.screenshot(), contentType: 'image/png' });
  await page.getByTestId(/^trends\.nights\.dream\./).click();
  await expect(page.getByTestId('component.transcriptCard')).toBeVisible();
  await page.getByTestId('btn.navigateJournal').filter({ visible: true }).click();
  await expect(page.getByTestId('trends.period.7')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('trends.nights.selected')).toContainText('The Shadowy Pursuer');

  // The whole journal, month by month.
  await page.getByTestId('trends.period.all').click();
  await expect(page.getByTestId('trends.figure.dreams.value')).toHaveText('8');
  await expandNights(page);
  await expect(page.getByTestId('trends.nights.month.2026-09')).toContainText('7');
  await expect(page.getByTestId('trends.nights.month.2026-10')).toContainText('1');
  // A type counts analyzed dreams only, so its door leaves out The Broken Mirror, symbolic but unread.
  // The journal draws only the cards near the screen, and a card shows its whole painting (#480).
  // In a window tall enough to bring the list's end into view, every card before it is drawn,
  // so the count below is the door's whole result: a fifth card would be drawn or push the end out.
  await page.setViewportSize({ width: 390, height: 3400 });
  await selectMap(page);
  await page.getByTestId('trends.sky.lens.types').click();
  await page.getByTestId('trends.sky.facet.open').click();
  await expect(page.getByTestId('btn.filterDate')).toHaveCount(0);
  await expect(page.getByText('All available results shown').filter({ visible: true })).toBeInViewport();
  await expect(journalItems(page)).toHaveCount(4);
  await expect(journalItems(page).filter({ hasText: 'The Broken Mirror' })).toHaveCount(0);
});

test('the monthly print gallery remains reachable when the selected period has no dreams', async ({ page }) => {
  await startGuest(page);
  await signInPlus(page);
  await page.clock.setFixedTime(new Date('2026-11-15T12:00:00Z'));
  await openTrends(page);
  await expect(page.getByTestId('trends.period.30')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('trends.voyage')).toHaveCount(0);
  await expect(page.getByTestId('trends.voyage.map')).toHaveCount(0);
  await page.getByTestId('trends.voyage.print').click();
  await expect(page.getByTestId('trends.print.month')).toHaveText('October 2026');
  await page.getByTestId('trends.print.tile.9').click();
  await expect(page.getByTestId('trends.print.month')).toHaveText('September 2026');
  await page.getByTestId('trends.voyage.print').click();
  await expect(page.getByTestId('trends.print')).toHaveCount(0);
  await page.getByTestId('trends.period.all').click();
  await expect(page.getByTestId('trends.voyage')).toBeVisible();
});

test('the planetarium keeps one unanalysed dream without inventing a comparison or an emotion', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('noctalia_mock_dogfood_v1:gemini_dream_journal_dreams', JSON.stringify([{
      id: new Date(2026, 9, 1, 7).getTime(), title: 'The first page', transcript: 'I open a book.',
      analysisStatus: 'none', isAnalyzed: false, emotions: [], symbols: [], imageUrl: '', chatHistory: [],
    }]));
  });
  await startGuest(page);
  await signInPlus(page);
  await openTrends(page);
  await page.getByTestId('trends.voyage.planet').click();
  await expect(page.getByTestId('trends.orbit.summary')).toHaveText('1 dream');
  await expect(page.getByTestId('trends.passages')).toHaveCount(0);
  await expect(page.getByTestId('trends.aurora')).toHaveCount(0);
  await page.getByTestId('trends.orbit.open').click();
  await expect(page.getByTestId('trends.preview.dreamTitle')).toHaveText('The first page');
  await page.getByTestId('trends.preview.close').click();
  await page.getByTestId('trends.voyage.print').click();
  await expect(page.getByTestId('trends.print.summary')).toHaveText('1 dream · 1 night');
});

test('the monthly print gallery follows each journal year and only illustrates a closed month on request', async ({ page }, info) => {
  await page.addInitScript(() => {
    const make = (year: number, month: number, day: number, motif: string) => {
      const id = new Date(year, month - 1, day, 7).getTime();
      return {
        id, title: 'The ' + motif, transcript: 'A quiet morning', dreamType: 'Symbolic Dream', theme: 'mystical',
        isAnalyzed: true, analyzedAt: id + 3000, analysisStatus: 'done', interpretation: 'A familiar place',
        symbols: ['forest', motif].map(name => ({ name, symbolId: name, meaning: 'A memory' })),
        emotions: [{ name: 'Serenity', insight: 'Calm' }], chatHistory: [], imageUrl: '', shareableQuote: '',
      };
    };
    localStorage.setItem('noctalia_mock_dogfood_v1:gemini_dream_journal_dreams', JSON.stringify([
      make(2026, 10, 1, 'door'), make(2026, 9, 28, 'deer'), make(2026, 9, 7, 'deer'), make(2025, 9, 9, 'door'),
    ]));
    localStorage.setItem('noctalia.aiConsent.v2', 'granted');
  });
  await startGuest(page);
  await signInPlus(page);
  await openTrends(page);
  const control = (name: string) => page.getByTestId('trends.print.' + name);
  await page.getByTestId('trends.voyage').scrollIntoViewIfNeeded();
  await page.getByTestId('trends.voyage.print').click();
  await expect(control('title')).toHaveText('The door in the pines');
  // The unselected month needs only tile-sized layers. The selected print keeps its detail.
  await expect.poll(() => control('tile.9').evaluate(el =>
    Array.from(el.querySelectorAll('img'), image => image.naturalWidth),
  )).toEqual([168, 168]);
  await expect.poll(() => control('art').evaluate(el =>
    Array.from(el.querySelectorAll('img')).filter(image => image.naturalWidth >= 660).length,
  )).toBeGreaterThanOrEqual(2);
  await expect(control('create')).toHaveCount(0);
  await control('tile.9').click();
  await expect(control('title')).toHaveText('The stag in the clearing');
  await expect(control('story')).toContainText('2 dreams');
  await info.attach('personal-month', { body: await page.getByTestId('trends.print').screenshot(), contentType: 'image/png' });
  await page.setViewportSize({ width: 320, height: 844 });
  await control('create').click();
  await expect(control('disclosure')).toContainText('Google Gemini');
  await expect.poll(() => control('disclosure').evaluate(el => {
    const box = el.getBoundingClientRect();
    return box.left >= 0 && box.right <= innerWidth && el.scrollWidth <= el.clientWidth;
  })).toBe(true);
  await page.getByTestId('trends.print').getByRole('button', { name: 'Cancel' }).click();
  await expect(control('edition')).toHaveCount(0);
  await control('create').click();
  await control('confirm').click();
  await expect(control('edition')).toHaveText('Simulated AI edition');
  await control('year.previous').click();
  await expect(control('month')).toHaveText('September 2025');
  await expect(control('title')).toHaveText('The door in the pines');
  await expect(control('edition')).toHaveCount(0);
  await control('year.next').click();
  await control('tile.9').click();
  await expect(control('edition')).toHaveText('Simulated AI edition');
  await expect(control('create')).toHaveCount(0);
  await control('star.0').click();
  await expect(page.getByTestId('trends.preview.dreamTitle')).toHaveText('The deer');
});

for (const motion of ['no-preference', 'reduce'] as const) {
  test(`the planetarium links real entries, feelings and calendar prints with motion ${motion}`, async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: motion });
    await startGuest(page);
    await signInPlus(page);
    await openTrends(page);
    const dark = motion === 'no-preference';
    await page.emulateMedia({ colorScheme: dark ? 'light' : 'dark' });
    await selectTheme(page, dark ? 'dark' : 'light');
    const voyage = page.getByTestId('trends.voyage');
    const orbit = page.getByTestId('trends.orbit.scene');
    const centerOrbit = () => orbit.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.getByTestId('trends.voyage.heading').scrollIntoViewIfNeeded();
    await centerOrbit();
    await expect(voyage.getByRole('radio')).toHaveCount(0);
    await expect(page.getByTestId('trends.passages')).toHaveCount(0);
    await expect(page.getByTestId('trends.expand.passages')).toHaveCount(0);
    const order = await page.getByTestId('trends.section.sky').evaluate(el =>
      Array.from(el.querySelectorAll('[data-testid]'), child => child.getAttribute('data-testid')).filter(id =>
        ['trends.orbit.scene', 'trends.passages', 'trends.aurora', 'trends.voyage.print'].includes(id ?? '')));
    expect(order).toEqual(['trends.orbit.scene', 'trends.voyage.print']);
    await expect(page.getByTestId('trends.aurora')).toHaveCount(0);
    await expect(page.getByTestId('trends.orbit.summary')).toHaveText('8 dreams');
    await expect(page.getByTestId(/^trends\.orbit\.dream\./)).toHaveCount(6);
    await expect(page.getByTestId('trends.sky.canvas')).toHaveCount(0);
    await expect(page.getByTestId('trends.orbit.dream.5')).toHaveAccessibleName(/The Infinite Library/);
    await expect(page.getByTestId('trends.orbit.dream.4')).toHaveText(/30\s*Sep/);
    await expect(page.getByTestId('trends.orbit.dream.5')).toHaveText(/02\s*Oct/);
    const rotation = () => page.getByTestId('trends.orbit.planet').evaluate(el => getComputedStyle(el).transform);
    const orbitPaused = () => page.getByTestId('trends.orbit.planet').evaluate(async el => {
      const before = getComputedStyle(el).transform;
      for (let frame = 0; frame < 8; frame++) await new Promise(resolve => requestAnimationFrame(resolve));
      return getComputedStyle(el).transform === before;
    });
    const initial = await rotation();
    await info.attach('planetarium', { body: await orbit.screenshot(), contentType: 'image/png' });
    if (motion === 'reduce') expect(await rotation()).toBe(initial);
    else {
      await expect.poll(rotation).not.toBe(initial);
      // Give the short page room to scroll the orbit out of view.
      await expandNights(page);
      await page.getByTestId('trends.orbit.open').evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
      await expect(voyage).toBeInViewport();
      await expect(page.getByTestId('trends.orbit.scene')).not.toBeInViewport();
      await expect.poll(orbitPaused).toBe(true);
      const paused = await rotation();
      await centerOrbit();
      await expect.poll(rotation).not.toBe(paused);
    }
    // Hit the moving moon at its projected centre, without waiting for it to be still.
    const moon = await page.getByTestId('trends.orbit.dream.5').boundingBox();
    if (!moon) throw new Error('The most recent dream has no position');
    await page.mouse.click(moon.x + moon.width / 2, moon.y + moon.height / 2);
    await expect(page.getByTestId('trends.preview.dreamTitle')).toHaveText('The Infinite Library');
    await expect.poll(orbitPaused).toBe(true);
    const underPreview = await rotation();
    await page.getByTestId('trends.preview.close').click();
    if (motion !== 'reduce') await expect.poll(rotation).not.toBe(underPreview);
    // The short page keeps the same two orbital positions but both buttons must target older dreams.
    const secondMoon = page.getByTestId('trends.orbit.dream.1');
    const originalButton = await secondMoon.elementHandle();
    await page.getByTestId('trends.orbit').getByRole('button', { name: 'Previous', exact: true }).click();
    await expect(page.getByTestId(/^trends\.orbit\.dream\./)).toHaveCount(2);
    await expect(secondMoon).toHaveAccessibleName(/The Singing Forest/);
    await expect(secondMoon).toHaveText(/20\s*Sep/);
    expect(await secondMoon.evaluate((node, original) => node === original, originalButton)).toBe(true);
    await originalButton.dispose();
    await secondMoon.press('Enter');
    await expect(page.getByTestId('trends.preview.dreamTitle')).toHaveText('The Singing Forest');
    await page.getByTestId('trends.preview.close').click();
    const selection = await page.getByTestId('trends.orbit.open').innerText();
    await page.getByTestId('trends.orbit.open').click();
    const picked = await page.getByTestId('trends.preview.dreamTitle').innerText();
    expect(selection).toContain(picked);
    await page.getByTestId('trends.preview.open').click();
    await expect(page.getByTestId('component.transcriptCard')).toBeVisible();
    await page.getByTestId('btn.navigateJournal').filter({ visible: true }).click();
    await expect(page.getByTestId('trends.orbit.open')).toContainText(picked);
    await expect(page.getByTestId(/^trends\.orbit\.dream\./)).toHaveCount(2);
    await page.getByTestId('trends.voyage.print').click();
    await expect(page.getByTestId('trends.print.month')).toHaveText('October 2026');
    await expect(page.getByTestId('trends.orbit.open')).toContainText(picked);
    await expect(page.getByTestId('trends.print.title')).not.toBeEmpty();
    await expect(page.getByTestId('trends.print.tile.10')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('trends.print.summary')).toHaveText('1 dream · 1 night');
    await page.getByTestId('trends.print').getByRole('button', { name: 'Previous', exact: true }).click();
    await expect(page.getByTestId('trends.print.summary')).toHaveText('7 dreams · 6 nights');
    const trace = page.getByTestId('trends.print.replay');
    if (motion === 'reduce') await expect(trace).toHaveCount(0);
    else {
      await trace.click();
      await expect(page.getByTestId(/^trends\.print\.star\./)).toHaveCount(1);
      await trace.click();
    }
    await expect(page.getByTestId(/^trends\.print\.star\./)).toHaveCount(6);
    await page.getByTestId('trends.print.page.next').click();
    await page.getByTestId('trends.print.star.0').click();
    await expect(page.getByTestId('trends.preview.dreamTitle')).toHaveText('Ocean of Stars');
  });

  test(`the orbital sky previews and opens the dream beneath its star with motion ${motion}`, async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: motion });
    await startGuest(page);
    await signInPlus(page);
    await openTrends(page);
    await page.getByTestId('trends.voyage.map').click();
    const canvas = page.getByTestId('trends.sky.canvas');
    await canvas.scrollIntoViewIfNeeded();
    await expect.poll(() => canvas.locator('img').evaluateAll((images) =>
      images.some((node) => node instanceof HTMLImageElement && node.complete && node.naturalWidth > 0))).toBe(true);
    const horizon = page.getByTestId('trends.sky.horizon');
    const horizonY = () => horizon.evaluate((node) => new DOMMatrix(getComputedStyle(node).transform).m42);
    await canvas.evaluate((node) => node.scrollIntoView({ block: 'end', behavior: 'instant' }));
    const firstTop = await canvas.evaluate((node) => node.getBoundingClientRect().top);
    // At the bottom of this viewport the horizon is above its neutral position.
    // Wait for that frame before scrolling again: the compositor follows layout asynchronously.
    if (motion === 'no-preference') await expect.poll(horizonY).toBeLessThan(-1);
    const firstY = await horizonY();
    await canvas.evaluate((node) => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect.poll(() => canvas.evaluate((node) => node.getBoundingClientRect().top)).toBeLessThan(firstTop - 50);
    if (motion === 'reduce') {
      expect(firstY).toBe(0);
      expect(await horizonY()).toBe(0);
    } else {
      await expect.poll(horizonY).toBeGreaterThan(firstY + 1);
    }
    await info.attach(`orbital-sky-${motion}`, {
      body: await page.getByTestId('trends.section.sky').screenshot(),
      contentType: 'image/png',
    });

    await page.getByTestId('trends.sky.lens.emotions').click();
    await page.getByTestId('trends.sky.emotion.serenity').click();
    await canvas.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await canvas.press('ArrowLeft');
    await expect(canvas).toHaveAttribute('aria-valuetext', /Ocean of Stars/);
    const ring = page.getByTestId('trends.sky.ring');
    await expect(ring).toBeInViewport();
    // Tap the plotted position, independently of the keyboard action that identified it.
    const box = await ring.boundingBox();
    if (!box) throw new Error('The selected star has no position');
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.getByTestId('trends.preview.dreamTitle')).toHaveText('Ocean of Stars');
    await expect(page.getByTestId('trends.preview.transcript')).toContainText('I was swimming in an ocean');
    const beforeDetail = await canvas.evaluate(node => node.getBoundingClientRect().top);
    await page.getByTestId('trends.preview.open').click();
    await expect(page.getByTestId('component.transcriptCard')).toContainText('I was swimming in an ocean');
    await page.getByTestId('btn.navigateJournal').filter({ visible: true }).click();
    await expect(page.getByTestId('trends.sky.lens.emotions')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('trends.sky.caption')).toContainText('Serenity');
    await expect(page.getByTestId('trends.preview.open')).toHaveCount(0);
    await expect.poll(() => canvas.evaluate((node, y) => Math.abs(node.getBoundingClientRect().top - y), beforeDetail)).toBeLessThan(2);
  });
}

// The sky reads its own marks. Over these 30 nights the full moon of 26 September falls, and
// the mock journal links no symbol yet: no constellation, so the symbols lens waits.
test('the sky names its time, its marks and its full moon, and its lenses light the dreams of an emotion or a type', async ({ page }, info) => {
  await startGuest(page);
  await signInPlus(page);
  await openTrends(page);
  await page.getByTestId('trends.voyage.map').click();
  const section = page.getByTestId('trends.sky.timeline');
  const caption = page.getByTestId('trends.sky.caption');
  await page.getByTestId('trends.sky.canvas').scrollIntoViewIfNeeded();

  // Under the sky, its first day, the middle of its span, and today.
  await expect(page.getByTestId('trends.sky.axis')).toHaveText(/^Sep 3\s*Sep 18\s*Today$/);
  await expect(page.getByTestId('trends.sky.axis.middle')).toHaveText('Sep 18');
  // A dot for each of the 30 nights, and a ring at the full moon's.
  await expect(page.getByTestId('trends.sky.rail')).toHaveCount(1);
  await expect(page.getByTestId('trends.sky.moons').locator('circle')).toHaveCount(1);
  // Today already holds a dream: no star waits.
  await expect(page.getByTestId('trends.sky.next')).toHaveCount(0);
  await expect(page.getByTestId('trends.sky.legend')).toHaveText(
    /^Analyzed dream\s*To analyze · 3\s*Full moon\s*No dream recorded$/);
  await expect(page.getByTestId('trends.sky.legend.toAnalyze')).toHaveAccessibleName('See the 3 dreams to analyze');
  await expect(page.getByTestId('trends.sky.legend.next')).toHaveCount(0);
  await expect(caption).toHaveText(
    'The atlas links dreams when the same symbol appears in their analyses. Tap a star to preview its dream.');
  await expect(page.getByTestId('trends.sky.constellations')).toHaveCount(0);
  await expect(page.getByTestId('trends.sky.story.open')).toHaveCount(0);
  // The replay is offered; a web page cannot share the sky as a picture.
  // Its icon is a glyph of the symbol font: the label is read from its own text.
  const replay = page.getByTestId('trends.sky.replay');
  const replayLabel = replay.locator('[dir="auto"]').last();
  await expect(page.getByTestId('trends.sky.actions').getByRole('button')).toHaveCount(1);
  await expect(replayLabel).toHaveText('Replay');
  await expect(page.getByTestId('trends.sky.share')).toHaveCount(0);
  await expect(page.getByTestId('trends.sky.lens.symbols')).toHaveAttribute('aria-checked', 'true');
  await expectLensThumb(page, 'symbols');
  await selectTheme(page, 'light');
  await section.scrollIntoViewIfNeeded();
  await settledMotion(page);
  await info.attach('sky-light', { body: await section.screenshot(), contentType: 'image/png' });
  await selectTheme(page, 'dark');
  await section.scrollIntoViewIfNeeded();
  await settledMotion(page);
  await info.attach('sky-dark', { body: await section.screenshot(), contentType: 'image/png' });
  // On a 320 screen the axis, the legend and the lenses stay within it.
  await page.setViewportSize({ width: 320, height: 844 });
  await section.scrollIntoViewIfNeeded();
  await expectWithinScreen(page, ['trends.section.sky', 'trends.sky.axis', 'trends.sky.legend', 'trends.sky.lens']);
  await settledMotion(page);
  await info.attach('sky-dark-320', { body: await section.screenshot(), contentType: 'image/png' });
  await page.setViewportSize({ width: 390, height: 844 });

  // A replay lights the stars in order; stopped, the sky comes back whole.
  await replay.click();
  await expect(replayLabel).toHaveText('Stop');
  await expect(replay).toHaveAccessibleName('Stop the replay');
  await expect(page.getByTestId('trends.sky.spark')).toHaveCount(1);
  await replay.click();
  await expect(replayLabel).toHaveText('Replay');
  await expect(replay).toHaveAccessibleName('Replay the period: watch your nights light up in order');
  await expect(page.getByTestId('trends.sky.spark')).toHaveCount(0);
  await expect(page.getByTestId('trends.sky.poster')).toHaveCount(0);

  // Emotions: the first chip lights its dreams, the others dim.
  await page.getByTestId('trends.sky.lens.emotions').click();
  await expect(page.getByTestId('trends.sky.lens.emotions')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('trends.sky.lens.symbols')).toHaveAttribute('aria-checked', 'false');
  await expectLensThumb(page, 'emotions');
  const emotions = page.getByTestId('trends.sky.facets').getByTestId(/^trends\.sky\.emotion\./);
  await expect(emotions).toHaveText([/^Joy\s*3$/, /^Serenity\s*3$/, /^Tenderness\s*3$/, /^Fear\s*1$/, /^Guilt\s*1$/, /^Loneliness\s*1$/]);
  await expect(page.getByTestId('trends.sky.stars.dimmed')).toHaveCount(1);
  await expect(page.getByTestId('trends.sky.halo')).toHaveCount(3);
  await expect(caption).toHaveText('Joy: 3 of 5 analyzed dreams, from September 22 to October 2. Tap a star to preview its dream.');
  await settledMotion(page);
  await info.attach('sky-lens-emotions', { body: await section.screenshot(), contentType: 'image/png' });
  // Chosen again, the chip lets go: every star is drawn as usual.
  await emotions.first().click();
  await expect(page.getByTestId('trends.sky.stars.dimmed')).toHaveCount(0);
  await expect(page.getByTestId('trends.sky.halo')).toHaveCount(0);
  await expect(caption).toHaveText('Tap a star to preview its dream.');

  // Types: the symbolic dreams, and the journal on exactly them.
  await page.getByTestId('trends.sky.lens.types').click();
  await expectLensThumb(page, 'types');
  await expect(page.getByTestId('trends.sky.facets').getByTestId(/^trends\.sky\.type\./))
    .toHaveText([/^Symbolic dream\s*4$/, /^Lucid Dream\s*1$/]);
  await expect(page.getByTestId('trends.sky.type.symbolic-dream')).toHaveAccessibleName('Symbolic dream, 4 dreams');
  await expect(page.getByTestId('trends.sky.halo')).toHaveCount(4);
  await expect(caption).toHaveText(
    'Symbolic dream: 4 of 5 analyzed dreams, from September 20 to October 2. Tap a star to preview its dream.');
  await settledMotion(page);
  await info.attach('sky-lens-types', { body: await section.screenshot(), contentType: 'image/png' });
  await page.getByTestId('trends.sky.type.lucid-dream').click();
  await expect(caption).toHaveText(
    'Lucid Dream: 1 of 5 analyzed dreams, noted on September 26. Tap a star to preview its dream.');
  await expect(page.getByTestId('trends.sky.halo')).toHaveCount(1);
  await page.getByTestId('trends.sky.type.symbolic-dream').click();
  await expect(page.getByTestId('trends.sky.facet.open')).toHaveText('See these dreams in the journal');
  await page.setViewportSize({ width: 390, height: 3400 });
  await page.getByTestId('trends.sky.facet.open').click();
  await expect(page.getByTestId('btn.filterDate')).toBeVisible();
  await expect(page.getByText('All available results shown').filter({ visible: true })).toBeInViewport();
  await expect(journalItems(page)).toHaveCount(4);
  await expect(journalItems(page).filter({ hasText: 'The Broken Mirror' })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });

  // The legend's unread mark opens the journal on the period's dreams still to analyze.
  await openTrends(page);
  await page.getByTestId('trends.sky.legend.toAnalyze').click();
  await expect(journalItems(page)).toHaveCount(3);
  for (const title of ['The Shadowy Pursuer', 'The Forgotten Classroom', 'The Broken Mirror']) {
    await expect(journalItems(page).filter({ hasText: title })).toHaveCount(1);
  }

  // The full moon the sky spans offers its letter to an account.
  await openTrends(page);
  const letter = page.getByTestId('trends.sky.moon_letter');
  await letter.scrollIntoViewIfNeeded();
  await expect(letter).toHaveText('Read the letter of the September 26 full moon');
  await letter.click();
  const letterScreen = page.getByTestId('screen.moonLetter').filter({ visible: true });
  await expect(letterScreen).toContainText('Full moon of September 26');
});

// The mock journal's newest dream was noted on 2 October: the next day, today has none yet.
test('the next star waits for today’s dream, opens the capture, and the new dream’s star ignites', async ({ page }, info) => {
  await startGuest(page);
  await signInPlus(page);
  await page.clock.setFixedTime(new Date('2026-10-03T12:00:00Z'));
  await openTrends(page);
  await page.getByTestId('trends.voyage.map').click();
  const next = page.getByTestId('trends.sky.next');
  await page.getByTestId('trends.sky.canvas').scrollIntoViewIfNeeded();
  await expect(next).toHaveCount(1);
  await expect(next).toHaveText('Your next star');
  await expect(page.getByTestId('trends.sky.legend.next')).toHaveText('Record a dream');
  await expect(page.getByTestId('trends.sky.legend.next'))
    .toHaveAccessibleName('Record last night’s dream: it will become your next star');
  await settledMotion(page);
  await info.attach('sky-next-star', { body: await page.getByTestId('trends.section.sky').screenshot(), contentType: 'image/png' });

  // The legend's button opens the capture.
  await page.getByTestId('trends.sky.legend.next').click();
  await expect(page.getByTestId('screen.recording')).toBeVisible();
  await openTrends(page);

  // So does a tap on the empty star itself, where it is drawn.
  const star = await next.locator(':scope > div').first().boundingBox();
  if (!star) throw new Error('The next star has no position');
  await page.mouse.click(star.x + star.width / 2, star.y + star.height / 2);
  await expect(page.getByTestId('screen.recording')).toBeVisible();
  await page.getByTestId('input.dreamTranscript').fill('A lantern swung over the quiet harbor');
  await page.getByTestId('btn.saveDream').click();
  await answerSeal(page, 'later');
  await expect(page.getByTestId('component.transcriptCard').filter({ visible: true })).toContainText('A lantern swung over the quiet harbor');
  await page.getByTestId('btn.navigateJournal').filter({ visible: true }).click();

  // Back on the sky, the new dream's star lights where the empty one waited.
  await openTrends(page);
  await expect(page.getByTestId('trends.sky.ignition')).toHaveCount(1);
  await expect(next).toHaveCount(0);
  await expect(page.getByTestId('trends.sky.legend.next')).toHaveCount(0);
  await expect(page.getByTestId('trends.sky.ignition')).toHaveCount(0);
});

{
  const frenchTest = createParityTest({ locale: 'fr-FR', viewport: { width: 390, height: 844 } });
  frenchTest('French trends show filters between the night map switch and its stars', async ({ page }, info) => {
    await startGuest(page);
    await signInPlus(page);
    await openTrends(page);
    await expect(page.getByTestId('screen.trends').getByText('Ce qui revient', { exact: true })).toHaveCount(0);
    await expect(page.getByTestId('trends.section.seal')).toBeInViewport();
    await expect(page.getByTestId('trends.figure.dreams.value')).toHaveText('8');
    await expect(page.getByTestId('trends.figure.nights.value')).toHaveText('7');
    await expect(page.getByTestId('trends.figure.streak.value')).toHaveText('1');
    const labels = page.getByTestId(/^trends\.seal\.name\./);
    await expect(labels).toHaveText(['Mystique', 'Lumineux', 'Calme', 'Nostalgique', 'Noir', 'Surréaliste']);
    await checkThemeNames(page);
    await artifact(page, info, 'trends-overview-fr', ['trends.section.seal', 'trends.section.sky']);
    await page.getByTestId('trends.seal.name.nostalgic').click();
    await expect(page.getByTestId('trends.seal.sentence')).toContainText('Nostalgique');
    await checkThemeNames(page);
    await expect(page.getByTestId('trends.seal.name.nostalgic')).toBeInViewport();
    await selectMap(page);
    await expect(page.getByText('Carte des nuits', { exact: true })).toHaveCount(1);
    await page.getByTestId('trends.section.sky').evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
    await settledMotion(page);
    await artifact(page, info, 'night-map-stars-fr', ['trends.sky.filters', 'trends.sky.timeline']);
    await page.getByTestId('trends.sky.lens.emotions').click();
    await expect(page.getByTestId('trends.sky.emotion.joy')).toContainText('Joie');
    await expectFiltersAboveMap(page);
    await page.getByTestId('trends.section.sky').evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
    await settledMotion(page);
    await expect(page.getByTestId('trends.sky.canvas')).toBeInViewport({ ratio: 1 });
    await artifact(page, info, 'night-map-filters-fr', ['trends.sky.filters', 'trends.sky.timeline']);
    for (const emotion of ['joy', 'serenity']) {
      const chip = page.getByTestId('trends.sky.emotion.' + emotion);
      await chip.click();
      const hue = await chip.locator('svg path').first().getAttribute('fill');
      expect(hue).toBeTruthy();
      await expect(page.getByTestId('trends.sky.stars.bright').locator(`path[fill="${hue}"]`)).toHaveCount(1);
    }
    await page.getByTestId('trends.sky.lens.types').click();
    await expectFiltersAboveMap(page);
    await settledMotion(page);
    await artifact(page, info, 'night-map-types-fr', ['trends.sky.filters', 'trends.sky.timeline']);
  });
}

{
  const germanTest = createParityTest({ locale: 'de-DE', viewport: { width: 320, height: 844 } });
  germanTest('the German trends keep labels and values within a 320 screen', async ({ page }, info) => {
    await startGuest(page);
    await signInPlus(page);
    await openTrends(page);
    await expect(page.getByTestId('trends.period.30')).toHaveText('30 Nächte');
    await checkThemeNames(page);
    await expandNights(page);
    await page.getByTestId('trends.section.period').scrollIntoViewIfNeeded();
    await artifact(page, info, 'populated-long-labels-de-320', SECTIONS);
    // The sky's longer German marks and lenses stay within the screen too.
    await page.getByTestId('trends.voyage.map').click();
    await page.getByTestId('trends.sky.lens').scrollIntoViewIfNeeded();
    await expect(page.getByTestId('trends.sky.lens.emotions')).toHaveText('Gefühle');
    await page.getByTestId('trends.sky.lens.emotions').click();
    await expectFiltersAboveMap(page);
    await artifact(page, info, 'sky-long-labels-de-320', ['trends.section.sky', 'trends.sky.moon_letter', 'trends.sky.axis', 'trends.sky.legend', 'trends.sky.lens']);
  });
}
