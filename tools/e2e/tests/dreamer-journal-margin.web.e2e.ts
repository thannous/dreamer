// Historical UI assertions, run on the public TesterArmy web surface.
import type { Page } from 'playwright/test';
import { createParityTest, expect, leaveOnboarding, signInFromToday } from '../web-parity-fixtures';
const test = createParityTest();

test.use({ viewport: { width: 390, height: 867 }, timezoneId: 'Europe/Paris' });

async function startGuest(page: Page) {
  await page.goto('/');
  await leaveOnboarding(page);
  await expect(page.getByTestId('screen.recording')).toBeVisible();
}

async function openJournal(page: Page) {
  const back = page.getByTestId('btn.navigateJournal');
  if (await back.isVisible()) await back.click();
  else await page.getByRole('tab', { name: 'Journal', exact: true }).click();
  await expect(page.getByTestId('screen.journal').filter({ visible: true })).toHaveCount(1);
}

async function populatedJournal(page: Page) {
  // Select the canonical mock persona through the existing desktop QA entry.
  await page.setViewportSize({ width: 1440, height: 1000 });
  await startGuest(page);
  await page.getByTestId('btn.recording.home').or(page.getByTestId('tab.home')).filter({ visible: true }).click();
  await signInFromToday(page, 'existing');
  await page.setViewportSize({ width: 390, height: 867 });
  // The desktop-to-phone resize can still be closing the drawer over the cards.
  // Observe its nonzero profile row: the scroll container itself can have no
  // intersection while its closing content still covers the cards.
  await expect(page.getByTestId('quick-settings.profile')).not.toBeInViewport();
  await openJournal(page);
  // A closed off-screen drawer must not widen the document: otherwise browser
  // focus/scroll can bring its inert content back over the journal's painting.
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
}

async function findDream(page: Page, title: string) {
  // The illustrated journal is the browsing view. Searching now produces a thumbnail,
  // so reveal the actual card by scrolling the virtualized list.
  const list = page.getByTestId('list.dreams').filter({ visible: true });
  const card = page.getByTestId(/^dream\.item\.\d+$/).filter({ hasText: title, visible: true });
  await list.evaluate(node => { node.scrollTop = 0; });
  await expect.poll(async () => {
    if (await card.count()) return true;
    await list.evaluate(node => { node.scrollTop += node.clientHeight * 0.6; });
    return false;
  }).toBe(true);
  await expect(card).toHaveCount(1);
  await card.scrollIntoViewIfNeeded();
  return card;
}

test('a phone shows the first title and a highlighted passage without scrolling', async ({ page }) => {
  await populatedJournal(page);
  const first = page.getByTestId(/^dream\.item\./).filter({ hasText: 'The Infinite Library', visible: true });
  await expect(first.getByText('The Infinite Library', { exact: true })).toBeVisible();
  const aboveTabs = () => first.evaluate(node => {
    const text = node.querySelector('[data-testid^="journal.text."], [data-testid^="journal.match."]');
    const tab = document.querySelector('[data-testid="tab.journal"]');
    return !!(text && tab && text.getBoundingClientRect().bottom < tab.getBoundingClientRect().top);
  });
  await expect.poll(aboveTabs).toBe(true);
  const input = page.getByRole('textbox', { name: 'Search dreams…' });
  await input.fill('floating');
  await expect(first.getByTestId(/^journal\.match\./)).toHaveText(/floating/i);
  await expect(first.getByTestId(/^journal\.compact\.title\./)).toHaveText('The Infinite Library');
  await expect(page.getByTestId('btn.filterSearch')).toHaveCount(0);
  await expect.poll(aboveTabs).toBe(true);
  await expect(page.getByTestId('list.dreams')).toHaveJSProperty('scrollTop', 0);
});

for (const theme of ['light', 'dark'] as const) {
  test(`journal separates painting and reading in ${theme}`, async ({ page, context }, testInfo) => {
    await page.clock.setFixedTime(new Date(theme === 'light' ? '2026-10-03T12:00:00+02:00' : '2026-10-03T23:00:00+02:00'));
    // Optional private 9:16 artwork for local visual QA; CI uses the bright image
    // supplied by the offline-services fixture. No external image fetch occurs.
    if (process.env.E2E_JOURNAL_BRIGHT_IMAGE) {
      await context.route('https://picsum.photos/**', (route) => route.fulfill({ path: process.env.E2E_JOURNAL_BRIGHT_IMAGE! }));
    }
    await populatedJournal(page);
    // At this height the first card can keep the whole 9:16 painting above the tabs.
    await page.setViewportSize({ width: 390, height: 1100 });
    const card = await findDream(page, 'The Infinite Library');
    const id = await card.getAttribute('data-testid');
    const cover = card.getByTestId(`journal.cover.${id}`);
    const text = card.getByTestId(`journal.text.${id}`);
    const metadata = card.getByTestId(`journal.metadata.${id}`);
    await expect(metadata).toContainText('Symbolic dream');
    await expect(metadata).toContainText('Mystical');
    // Revised 2026-10-20 (was 'Analyzed'): the owner removed that label from the cards; an
    // analysed dream is the usual case and names no state.
    await expect(metadata).not.toContainText('Analyzed');
    await expect(text).toContainText('I found myself in an enormous library');
    // React Native's layout event follows the phone/grid resize. Observe the
    // settled portrait frame rather than its initial width from the previous layout.
    const screenHeight = await page.evaluate(() => screen.height);
    await expect.poll(async () => {
      const bounds = await cover.boundingBox();
      // A responsive list remount can briefly remove the cover between reads.
      // Keep polling the same geometry contract instead of throwing on null.
      return bounds ? Math.abs(bounds.height - Math.min(bounds.width * 16 / 9, Math.round(screenHeight * 0.8))) : Infinity;
    }).toBeLessThanOrEqual(1);
    // One snapshot of the card, relative to its painting: the list can still shift it
    // on the page while the search settles.
    const layout = await card.evaluate((node, cardId) => {
      const rect = (testId: string) => node.querySelector(`[data-testid="${testId}"]`)!.getBoundingClientRect();
      const coverRect = rect(`journal.cover.${cardId}`);
      const relative = (testId: string) => {
        const box = rect(testId);
        return { top: box.top - coverRect.top, bottom: box.bottom - coverRect.top, left: box.left - coverRect.left, width: box.width };
      };
      return { width: coverRect.width, height: coverRect.height, text: relative(`journal.text.${cardId}`),
        date: relative(`journal.date.${cardId}`), title: relative(`journal.title.${cardId}`),
        painting: relative(`journal.painting.${cardId}`), preview: relative(`journal.preview.${cardId}`),
        actions: [relative(`journal.favorite.${cardId}`), relative(`journal.edit.${cardId}`), relative(`journal.share.${cardId}`)] };
    }, id);
    // The painting spans the list, and the dream's text sits at its foot, inside it.
    expect(layout.width).toBeGreaterThanOrEqual(390 - 32 - 1);
    expect(layout.text.top).toBeGreaterThanOrEqual(layout.height / 2);
    expect(Math.abs(layout.text.bottom - layout.height)).toBeLessThanOrEqual(1);
    expect(await text.evaluate(node => getComputedStyle(node).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
    const lines = await card.evaluate(node => [node.querySelector('[data-testid^="journal.title."]')!,
      node.querySelector('[data-testid^="journal.preview."]')!].map(child => {
      return Math.round(child.getBoundingClientRect().height / parseFloat(getComputedStyle(child).lineHeight));
    }));
    expect(lines[0]).toBeLessThanOrEqual(2);
    expect(lines[1]).toBeLessThanOrEqual(3);
    expect(layout.painting.bottom).toBeLessThanOrEqual(layout.text.top + 1);
    expect(layout.painting.bottom - layout.painting.top).toBeGreaterThan(156);
    for (const action of layout.actions) {
      expect(action.width).toBeGreaterThanOrEqual(44);
      expect(action.bottom - action.top).toBeGreaterThanOrEqual(44);
      expect(action.left).toBeGreaterThan(layout.width / 2);
    }
    const date = card.getByTestId(`journal.date.${id}`);
    if (theme === 'light') {
      expect(layout.date.bottom).toBeLessThanOrEqual(layout.title.top);
      expect(layout.title.bottom).toBeLessThanOrEqual(layout.painting.top);
      for (const action of layout.actions) {
        expect(action.top).toBeGreaterThanOrEqual(layout.preview.bottom);
        expect(action.bottom).toBeLessThanOrEqual(layout.text.bottom);
      }
      await expect(date).toHaveText(/\d{4}/);
    } else {
      expect(layout.title.top).toBeGreaterThanOrEqual(layout.painting.bottom - 1);
      expect(layout.date.left + layout.date.width).toBeLessThanOrEqual(layout.actions[0].left);
      for (const action of layout.actions) {
        expect(action.top).toBeLessThan(60);
        expect(Math.abs(layout.date.top - action.top)).toBeLessThanOrEqual(1);
        expect(Math.abs(layout.date.bottom - action.bottom)).toBeLessThanOrEqual(1);
      }
      await expect(date).toHaveText(/^\d{1,2}\D/);
    }
    // The arrow follows the dream's last line, at the foot of the painting, folded or not.
    const expand = card.getByTestId(`journal.expand.${id}`);
    const preview = card.getByTestId(`journal.preview.${id}`);
    const arrowGap = async () => {
      const [arrow, last] = [await expand.boundingBox(), await preview.boundingBox()];
      return arrow && last ? Math.abs(arrow.y + arrow.height - last.y - last.height) : Infinity;
    };
    await expect.poll(arrowGap).toBeLessThanOrEqual(2);
    await expand.click();
    await expect(expand).toHaveAccessibleName('Show less');
    await expect.poll(async () => {
      const current = await card.getByTestId(`journal.painting.${id}`).boundingBox();
      return current ? Math.abs(current.height - (layout.painting.bottom - layout.painting.top)) : Infinity;
    }).toBeLessThanOrEqual(1);
    await expect.poll(async () => (await preview.boundingBox())!.height).toBeGreaterThan(3 * 22 + 1);
    await expect.poll(arrowGap).toBeLessThanOrEqual(2);
    await expand.click();
    await expect(expand).toHaveAccessibleName('Read the whole dream');
    await cover.evaluate(async (node) => {
      await document.fonts.ready;
      await Promise.all(Array.from(node.querySelectorAll('img')).map((image) => image.decode()));
      await new Promise(requestAnimationFrame);
      await Promise.all(node.getAnimations({ subtree: true }).map((animation) => animation.finished));
    });
    await expect(page.getByTestId('quick-settings.profile')).not.toBeInViewport();
    await page.screenshot({ path: testInfo.outputPath(`${theme}-compact.png`) });
    // Browser-only 200% text stress check: this does not qualify native Dynamic Type.
    await text.evaluate(node => {
      for (const child of Array.from(node.querySelectorAll<HTMLElement>('[dir="auto"]'))) {
        const style = getComputedStyle(child);
        const fontSize = parseFloat(style.fontSize) * 2;
        const lineHeight = parseFloat(style.lineHeight) * 2;
        (child as HTMLElement).style.setProperty('font-size', `${fontSize}px`, 'important');
        (child as HTMLElement).style.setProperty('line-height', `${lineHeight}px`, 'important');
      }
    });
    // The card grows with its text, and the arrow follows the last line to its new place.
    await expect.poll(arrowGap).toBeLessThanOrEqual(2);
    await expect(page.getByTestId('quick-settings.profile')).not.toBeInViewport();
    await page.screenshot({ path: testInfo.outputPath(`${theme}-browser-text-200.png`) });
    await card.click();
    await expect(page.getByTestId('component.transcriptCard')).toContainText('Books were floating around me');
    await openJournal(page);

    // Revised 2026-10-20 (was the 'Deepened' label): the owner removed it from the cards too.
    const explored = await findDream(page, 'Ocean of Stars');
    const exploredId = await explored.getAttribute('data-testid');
    await expect(explored.getByTestId(`journal.metadata.${exploredId}`)).toContainText('Symbolic dream');
    await expect(explored.getByTestId(`journal.metadata.${exploredId}`)).not.toContainText('Deepened');
    // A state label keeps its icon on its own line, here a dream still being analysed.
    const pending = await findDream(page, 'The Forgotten Classroom');
    const pendingId = await pending.getAttribute('data-testid');
    await expect(pending.getByTestId(`journal.metadata.${pendingId}`)).toContainText('Analyzing');
    const badge = pending.getByTestId(`journal.badge.${pendingId}.0`);
    const badgeChildren = await badge.evaluate(node => Array.from(node.children).map(child => {
      const rect = child.getBoundingClientRect();
      return { x: rect.x, y: rect.y, height: rect.height };
    }));
    expect(badgeChildren).toHaveLength(2);
    expect(badgeChildren[0].x).toBeLessThan(badgeChildren[1].x);
    expect(Math.abs(badgeChildren[0].y + badgeChildren[0].height / 2
      - badgeChildren[1].y - badgeChildren[1].height / 2)).toBeLessThan(2);

    const noImage = await findDream(page, 'Garden in the Clouds');
    const noImageId = await noImage.getAttribute('data-testid');
    await expect(noImage.getByTestId(`journal.metadata.${noImageId}`)).toContainText('Lucid Dream');
    await expect(noImage.getByTestId(`journal.metadata.${noImageId}`)).toContainText('Recurring');
    await expect(noImage.getByTestId(`journal.metadata.${noImageId}`)).toContainText('Memory');
    await expect(noImage).toContainText('I was walking through a beautiful garden');
    // Revised 2026-10-20 (was a compact card with a 60 pt seal at its top left): the owner asked
    // for one card size, so a dream without a painting keeps the painting's frame and its seal
    // stands in it, centred between the icons and the dream's text.
    const noImageCover = noImage.getByTestId(`journal.cover.${noImageId}`);
    await expect(noImage.getByTestId(`journal.seal.${noImageId}`)).toBeVisible();
    await expect.poll(async () => {
      const bounds = await noImageCover.boundingBox();
      return bounds ? Math.abs(bounds.height - Math.min(bounds.width * 16 / 9, Math.round(screenHeight * 0.8))) : Infinity;
    }).toBeLessThanOrEqual(1);
    const sealPlace = await noImage.evaluate((node, cardId) => {
      const box = (testId: string) => node.querySelector(`[data-testid="${testId}.${cardId}"]`)!.getBoundingClientRect();
      const [cover, seal, share, text] = [box('journal.cover'), box('journal.seal'), box('journal.share'), box('journal.text')];
      return {
        centred: Math.abs(seal.left + seal.width / 2 - cover.left - cover.width / 2) <= 1,
        clearOfIcons: seal.top > share.bottom, aboveText: seal.bottom < text.top,
        textAtFoot: Math.abs(text.bottom - cover.bottom) <= 1,
      };
    }, noImageId);
    expect(sealPlace).toEqual({ centred: true, clearOfIcons: true, aboveText: true, textAtFoot: true });
    await page.screenshot({ path: testInfo.outputPath(`${theme}-text-only.png`) });
    const unfold = noImage.getByTestId(`journal.expand.${noImageId}`);
    await unfold.click();
    await expect(unfold).toHaveAccessibleName('Show less');
    expect(await noImage.evaluate((node) => {
      const seal = node.querySelector('[data-testid^="journal.seal."]')!.getBoundingClientRect();
      const story = node.querySelector('[data-testid^="journal.text."]')!.getBoundingClientRect();
      return seal.bottom < story.top;
    })).toBe(true);
    await unfold.click();
    for (const viewport of [{ width: 768, height: 1024 }, { width: 1440, height: 1000 }, { width: 320, height: 640 }]) {
      await page.setViewportSize(viewport);
      // Rotation changes the number of columns and remounts the list. Observe
      // the resulting geometry rather than acting on the outgoing DOM node.
      await expect.poll(async () => noImage.evaluate((node) => {
        const rect = node.getBoundingClientRect();
        const columns = innerWidth >= 600 ? 2 : 1;
        return node.isConnected && rect.width > 0 && rect.x >= 0
          && rect.right <= innerWidth && rect.width <= innerWidth / columns;
      }).catch(() => false)).toBe(true);
      // However narrow the card, its seal stays below the icons and above the dream's text, and
      // its date stays clear of the heart.
      await expect.poll(async () => noImage.evaluate((node) => {
        const box = (prefix: string) => node.querySelector(`[data-testid^="${prefix}"]`)!.getBoundingClientRect();
        const [seal, share, text, date, favorite] = [box('journal.seal.'), box('journal.share.'), box('journal.text.'),
          box('journal.date.'), box('journal.favorite.')];
        return seal.top >= share.bottom && seal.bottom <= text.top && date.right <= favorite.left && date.bottom <= seal.top;
      }).catch(() => false)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath(`${theme}-${viewport.width}-text-only.png`) });
    }
    // The tablet and desktop grids narrow the painted card after its first frame:
    // the arrow still sits beside the dream's last line.
    const painted = await findDream(page, 'The Infinite Library');
    const paintedId = await painted.getAttribute('data-testid');
    const paintedArrowGap = async () => {
      const [arrow, last] = [await painted.getByTestId(`journal.expand.${paintedId}`).boundingBox().catch(() => null),
        await painted.getByTestId(`journal.preview.${paintedId}`).boundingBox().catch(() => null)];
      return arrow && last ? Math.abs(arrow.y + arrow.height - last.y - last.height) : Infinity;
    };
    for (const viewport of [{ width: 1440, height: 1000 }, { width: 768, height: 1024 }]) {
      await page.setViewportSize(viewport);
      await expect.poll(paintedArrowGap).toBeLessThanOrEqual(2);
      await page.screenshot({ path: testInfo.outputPath(`${theme}-${viewport.width}-painted.png`) });
    }
  });
}

test('the first dream opens the same writing mode as the capture tab', async ({ page }) => {
  await startGuest(page);
  const editor = page.getByTestId('input.dreamTranscript').filter({ visible: true });
  await expect(editor).toHaveAttribute('placeholder', 'What do you remember? Even one detail is enough…');
  await openJournal(page);
  await page.getByTestId('btn.journal.empty.start-dream').click();
  await expect(editor).toHaveAttribute('placeholder', 'What do you remember? Even one detail is enough…');
  await expect(page.getByTestId('btn.recording.remembered.metadata.toggle')).toHaveCount(0);
});

test('saved remembered dream keeps its indication and opens the full story', async ({ page }, testInfo) => {
  await startGuest(page);
  await openJournal(page);
  await page.getByTestId('btn.empty.startRememberedDream').click();
  await expect(page.getByTestId('screen.recording')).toBeVisible();
  await expect(page.getByTestId('input.dreamTranscript')).toHaveAttribute('placeholder', 'Tell the dream you never forgot...');
  await expect(page.getByTestId('btn.recording.remembered.metadata.toggle')).toBeVisible();
  const story = 'E2E remembered dream: the same blue door every night.';
  await page.getByTestId('input.dreamTranscript').fill(story);
  await page.getByTestId('btn.saveDream').click();
  await expect(page.getByTestId('component.transcriptCard')).toContainText(story);
  await openJournal(page);
  const card = page.getByTestId(/^dream\.item\.\d+$/).filter({ hasText: 'the same blue door', visible: true });
  await expect(card).toHaveCount(1);
  const id = await card.getAttribute('data-testid');
  await expect(card.getByTestId(`journal.metadata.${id}`)).toContainText('Memory');
  await page.screenshot({ path: testInfo.outputPath('saved-remembered.png') });
  await card.click();
  await expect(page.getByTestId('component.transcriptCard')).toContainText(story);
});


test('failed thumbnail falls back to the full illustration', async ({ page, context }, testInfo) => {
  // The Infinite Library is painted with the bundled cat art; its thumbnail has its own address.
  const failedThumbnails: string[] = [];
  await context.route(/cat\.[^/]*\.webp\?.*variant=thumbnail|cat\.webp.*variant=thumbnail/, route => {
    failedThumbnails.push(route.request().url());
    return route.abort();
  });
  await populatedJournal(page);
  const card = await findDream(page, 'The Infinite Library');
  const id = await card.getAttribute('data-testid');
  const cover = card.getByTestId(`journal.cover.${id}`);
  await expect.poll(() => cover.locator('img').evaluateAll(images => images.some(image =>
    (image as HTMLImageElement).naturalWidth > 0 && /cat/.test((image as HTMLImageElement).src)
      && !(image as HTMLImageElement).src.includes('variant=thumbnail')
  ))).toBe(true);
  expect(failedThumbnails.length).toBeGreaterThan(0);
  await page.screenshot({ path: testInfo.outputPath('thumbnail-full-fallback.png') });
});

test('failed illustration leaves the seal in the painting frame and still opens', async ({ page, context }, testInfo) => {
  // Both the thumbnail and the full illustration of the bundled cat art fail.
  await context.route(/cat(\.[^/]*)?\.webp/, route => route.abort());
  await populatedJournal(page);
  await page.setViewportSize({ width: 390, height: 1100 });
  const card = await findDream(page, 'The Infinite Library');
  const id = await card.getAttribute('data-testid');
  await expect(card).toContainText('I found myself in an enormous library');
  // Revised 2026-10-20 (was a compact entry under 300 px with no frame): the owner asked for one
  // card size, so once every source has failed the dream's seal takes the painting's place and
  // the card keeps the painting's frame.
  await expect(card.getByTestId(`journal.seal.${id}`)).toBeVisible();
  const cover = card.getByTestId(`journal.cover.${id}`);
  const screenHeight = await page.evaluate(() => screen.height);
  await expect.poll(async () => {
    const bounds = await cover.boundingBox();
    return bounds ? Math.abs(bounds.height - Math.min(bounds.width * 16 / 9, Math.round(screenHeight * 0.8))) : Infinity;
  }).toBeLessThanOrEqual(1);
  await page.screenshot({ path: testInfo.outputPath('failed-illustration-text-fallback.png') });
  await card.click();
  await expect(page.getByTestId('component.transcriptCard')).toContainText('Books were floating around me');
});

test.describe('French quick filters', () => {
  test.use({ locale: 'fr-FR' });
  test('quick filters fit at393px and hint overflow while advanced filters remain reachable', async ({ page }, testInfo) => {
  await populatedJournal(page);
  for (const width of [393, 320]) {
    await page.setViewportSize({ width, height: 852 });
    const more = page.getByTestId('btn.filterMore');
    const scroll = page.getByTestId('journal-filter-scroll');
    const overflowHint = page.getByTestId('journal-filter-overflow');
    const filters = ['btn.filterAll', 'btn.filterFavorites', 'btn.filterToDeepen'];
    const chipBounds = () => Promise.all(filters.map(id => page.getByTestId(id).boundingBox()));
    // The journal lays out again after a resize. Wait for the row to rest in one line below
    // the floating header: taps still reach chips the header covers, so clicks prove nothing.
    const header = page.getByTestId('journal-search-chrome').filter({ visible: true });
    const rowPlacement = async () => {
      const [row, chrome] = await Promise.all([chipBounds(), header.boundingBox()]);
      if (!chrome || row.some(bound => !bound)) return 'measuring';
      const rowCenters = row.map(bound => bound!.y + bound!.height / 2);
      if (Math.max(...rowCenters) - Math.min(...rowCenters) > 2) return 'row moving';
      return Math.min(...row.map(bound => bound!.y)) >= chrome.y + chrome.height ? 'below header' : 'under header';
    };
    await expect.poll(rowPlacement).toBe('below header');
    const bounds = await chipBounds();
    expect(bounds.every(bound => bound && bound.height >= 44)).toBe(true);
    const centers = bounds.map(bound => bound!.y + bound!.height / 2);
    expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(2);
    const moreBounds = (await more.boundingBox())!;
    expect(moreBounds.width).toBeGreaterThanOrEqual(44);
    expect(moreBounds.x + moreBounds.width).toBeLessThanOrEqual(width);
    const scrollBounds = (await scroll.boundingBox())!;
    if (width === 393) {
      expect(bounds.every(bound => bound!.x >= scrollBounds.x
        && bound!.x + bound!.width <= scrollBounds.x + scrollBounds.width + 1)).toBe(true);
      await expect(overflowHint).toHaveCount(0);
      // Browser-only enlargement; native Dynamic Type remains independently qualified.
      await scroll.evaluate(node => {
        for (const text of Array.from(node.querySelectorAll<HTMLElement>('[dir="auto"]'))) {
          if (!/Outfit/.test(getComputedStyle(text).fontFamily)) continue;
          text.dataset.previousFontSize = text.style.fontSize;
          text.style.fontSize = `${parseFloat(getComputedStyle(text).fontSize) * 2}px`;
        }
      });
      await expect(overflowHint).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath('filters-393-browser-text-200.png') });
      await scroll.evaluate(node => {
        for (const text of Array.from(node.querySelectorAll<HTMLElement>('[data-previous-font-size]'))) {
          text.style.fontSize = text.dataset.previousFontSize ?? '';
          delete text.dataset.previousFontSize;
        }
      });
    } else {
      await expect(overflowHint).toBeVisible();
      await expect(overflowHint).toHaveCSS('pointer-events', 'none');
    }
    await scroll.evaluate(node => { node.scrollLeft = node.scrollWidth; });
    await expect(overflowHint).toHaveCount(0);
    await page.getByTestId('btn.filterToDeepen').click();
    await expect(page.getByRole('button', { name: /The Infinite Library,/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Ocean of Stars,/ })).toHaveCount(0);
    await page.getByTestId('journal-filter-scroll').evaluate(node => { node.scrollLeft = 0; });
    await page.getByTestId('btn.filterAll').click();
    await more.click();
    const panel = page.getByTestId('modal.advancedFilters');
    await expect(panel).toBeVisible();
    await expect(panel).toContainText('Vue et filtres');
    await expect(panel.getByRole('button', { name: 'Cartes' })).toBeInViewport({ ratio: 0.999 });
    await expect(panel.getByRole('button', { name: 'Compact' })).toBeInViewport({ ratio: 0.999 });
    await expect(panel.getByRole('button', { name: 'Appliquer' })).toBeInViewport({ ratio: 0.999 });
    await page.screenshot({ path: testInfo.outputPath(`journal-vue-filtres-${width}.png`) });
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('modal.advancedFilters')).not.toBeVisible();
    // The first read can come before the screen renders at the new width; after these
    // taps it has, so the row must still rest below the header.
    expect(await rowPlacement()).toBe('below header');
    await page.screenshot({ path: testInfo.outputPath(`filters-${width}.png`) });
  }
});

});

test.describe('French journal in the dynamic theme', () => {
  test.use({ locale: 'fr-FR', reducedMotion: 'reduce' });
  test('an open journal keeps the same illustrated dream across a change of theme', async ({ page }, info) => {
    await page.clock.setFixedTime(new Date('2026-10-03T13:00:00+02:00'));
    await populatedJournal(page);
    const journal = page.getByTestId('screen.journal').filter({ visible: true });
    const first = journal.getByTestId(/^dream\.item\./).filter({ hasText: 'The Infinite Library' });
    const id = await first.getAttribute('data-testid');
    await first.getByTestId(`journal.edit.${id}`).click();
    const detail = page.getByTestId('screen.dreamDetail').filter({ visible: true });
    const title = 'Le chat des étoiles';
    await detail.getByTestId('input.dreamTitle').fill(title);
    await detail.getByTestId('input.dreamTranscript').fill(
      'Le chat attendait à la fenêtre. Chaque fois qu’il clignait des yeux, une étoile se posait sur le rebord.\n\nAu matin, il en restait une dans ma main.');
    await detail.getByTestId('btn.saveDreamEdit').click();
    await expect(detail.getByTestId('component.transcriptCard')).toContainText('Le chat attendait');
    await detail.getByTestId('btn.navigateJournal').click();
    const card = journal.getByTestId(id!);
    const painting = card.getByTestId(`journal.painting.${id}`).locator('img[src*="cat"]').first();
    await expect(painting).toHaveCSS('opacity', '1');
    const original = await painting.getAttribute('src');
    for (const [mode, paper] of [['dark', 'rgb(10, 14, 32)'], ['dynamic', 'rgb(251, 239, 218)']] as const) {
      await journal.getByTestId('btn.header.journal.settings').click();
      await page.getByTestId(`quick-settings.theme.${mode}`).click();
      await page.getByTestId('quick-settings.close').click();
      await expect(page.getByTestId('quick-settings.profile')).not.toBeInViewport();
      await expect(journal).toHaveCSS('background-color', paper);
      await expect(painting).toHaveAttribute('src', original!);
      await expect(painting).toHaveCSS('opacity', '1');
      await expect(card.getByText(title, { exact: true })).toBeInViewport({ ratio: 1 });
      await page.screenshot({ path: info.outputPath(`chat-${mode}-cartes.png`) });
      await card.getByText(title, { exact: true }).click();
      await expect(detail.getByRole('heading', { name: title })).toBeInViewport({ ratio: 1 });
      await expect(detail.getByTestId('btn.journal.illustration.expand').locator('img[src*="cat"]').last()).toHaveCSS('opacity', '1');
      await page.screenshot({ path: info.outputPath(`chat-${mode}-recit.png`) });
      await detail.getByTestId('btn.navigateJournal').click();
      await expect(card).toBeInViewport();
    }
  });

  for (const [hour, name] of [['13', 'velin'], ['23', 'maree']] as const) {
    test(`the reading keeps its place with a painting, a seal or no analysis at ${hour}`, async ({ page }, info) => {
      await page.clock.setFixedTime(new Date(`2026-10-03T${hour}:00:00+02:00`));
      await populatedJournal(page);
      let reference: number[] | undefined;
      for (const [title, state] of [
        ['The Infinite Library', 'illustration'], ['Garden in the Clouds', 'sceau'], ['The Broken Mirror', 'sans-analyse'],
      ] as const) {
        const card = await findDream(page, title);
        await card.getByText(title, { exact: true }).click();
        const detail = page.getByTestId('screen.dreamDetail').filter({ visible: true });
        const painted = state === 'illustration';
        const plate = detail.getByTestId(painted ? 'component.journal.illustration' : 'journal.detail.sealCover');
        const head = plate.getByTestId('component.metadataCard');
        const story = detail.getByTestId('component.transcriptCard');
        await expect(head.getByRole('heading', { name: title })).toBeInViewport({ ratio: 1 });
        await expect(head).toContainText('2026');
        await expect(story).toBeInViewport();
        await expect(detail.getByTestId('btn.journal.illustration.expand')).toHaveCount(painted ? 1 : 0);
        if (!painted) await expect(plate.locator('svg').first()).toBeVisible();
        if (state === 'sans-analyse') {
          await expect(detail.getByText('Non analysé', { exact: true })).toHaveCount(0);
          await expect(detail.getByText('Non classé', { exact: true })).toHaveCount(0);
          await expect(detail.getByTestId('component.savedDream.sealDate')).toHaveCount(1);
          await expect(detail.getByTestId('btn.dream.shareSeal')).toHaveCount(1);
          await expect(detail.getByTestId('component.dreamDetail.readingZone')).toHaveCount(0);
        }
        // The page sets the heading, measures it, then moves it: in Marée onto the foot of the plate.
        if (name === 'maree') {
          await expect.poll(() => plate.evaluate(node =>
            Math.round(node.lastElementChild!.getBoundingClientRect().bottom - node.getBoundingClientRect().bottom))).toBe(0);
        }
        const nav = (await plate.getByTestId('btn.navigateJournal').boundingBox())!;
        const label = (await head.boundingBox())!;
        const text = (await story.boundingBox())!;
        // Vélin aligns the top of the title. Marée aligns the bottom of the whole
        // heading, including the ornament and epigraph only when a reading exists.
        const epigraph = plate.getByTestId('text.dreamDetail.quote');
        const quoted = state !== 'sans-analyse';
        await expect(epigraph).toHaveCount(quoted ? 1 : 0);
        let headingEnd = label.y + label.height;
        if (quoted) {
          const box = (await epigraph.boundingBox())!;
          expect(box.y).toBeGreaterThanOrEqual(headingEnd);
          expect(box.y + box.height).toBeLessThanOrEqual(text.y);
          headingEnd += await epigraph.evaluate(node => node.parentElement!.getBoundingClientRect().height);
        }
        const positions = [nav.x, nav.y, label.x, name === 'maree' ? headingEnd : label.y, text.x, text.y];
        reference ??= positions;
        expect(positions.map(Math.round)).toEqual(reference.map(Math.round));
        await page.screenshot({ path: info.outputPath(`${name}-detail-${state}.png`) });
        await detail.getByTestId('btn.navigateJournal').click();
      }
    });
  }

  for (const [hour, name, paper] of [
    ['07', 'matin', 'rgb(255, 226, 204)'], ['13', 'velin', 'rgb(251, 239, 218)'],
    ['19', 'soir', 'rgb(34, 20, 37)'], ['23', 'maree', 'rgb(10, 14, 32)'],
  ] as const) {
    test(`dynamic journal follows local time in cards, compact and reading at ${hour}`, async ({ page }, info) => {
      await page.clock.setFixedTime(new Date(`2026-10-03T${hour}:00:00+02:00`));
      await populatedJournal(page);
      const journal = page.getByTestId('screen.journal').filter({ visible: true });
      const first = journal.getByTestId(/^dream\.item\./).filter({ hasText: 'The Infinite Library' });
      await expect(journal).toHaveCSS('background-color', paper);
      await expect(first.getByTestId(/^journal\.text\./)).toHaveCSS('background-color', paper);
      await expect(first.getByTestId(/^journal\.title\./)).toBeInViewport({ ratio: 1 });
      await expect(first.getByTestId(/^journal\.share\./)).toBeInViewport({ ratio: 1 });
      const painting = first.getByTestId(/^journal\.painting\./).locator('img[src*="cat"]').first();
      await expect(painting).toHaveCSS('opacity', '1');
      await page.screenshot({ path: info.outputPath(`${name}-cartes.png`) });
      const line = journal.getByTestId('journal.card.separator').first();
      await line.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await expect(line).toBeInViewport({ ratio: 1 });
      await expect(line).toHaveCSS('background-image', /linear-gradient/);
      await expect(line).toHaveCSS('pointer-events', 'none');
      const rule = (await line.boundingBox())!;
      const above = (await first.boundingBox())!;
      const below = (await journal.getByTestId(/^dream\.item\./).nth(1).boundingBox())!;
      expect(rule.height).toBe(1);
      expect(rule.width / above.width).toBeCloseTo(0.9, 2);
      expect(rule.y - (above.y + above.height)).toBeGreaterThanOrEqual(30);
      expect(below.y - (rule.y + rule.height)).toBeGreaterThanOrEqual(29);
      await page.screenshot({ path: info.outputPath(`${name}-separation.png`) });
      await journal.getByTestId('list.dreams').evaluate(node => { node.scrollTop = 0; });
      await journal.getByTestId('btn.filterMore').click();
      const panel = page.getByTestId('modal.advancedFilters');
      await panel.getByRole('button', { name: 'Compact' }).click();
      await panel.getByRole('button', { name: 'Appliquer' }).click();
      await expect(panel).not.toBeVisible();
      await expect(journal.getByTestId('journal.card.separator')).toHaveCount(0);
      const title = first.getByTestId(/^journal\.compact\.title\./);
      await expect(title).toBeInViewport({ ratio: 1 });
      const rowId = await first.getAttribute('data-testid');
      // Controls are siblings of the open-dream button in compact layout.
      await expect(journal.getByTestId(`journal.share.${rowId}`)).toBeInViewport({ ratio: 1 });
      await expect(journal).toHaveCSS('background-color', paper);
      await expect(first.locator('img[src*="cat"]').first()).toHaveCSS('opacity', '1');
      await page.screenshot({ path: info.outputPath(`${name}-compact.png`) });
      await title.click();
      const cover = page.getByTestId('component.journal.illustration').filter({ visible: true });
      await expect(cover).toHaveCSS('background-color', paper);
      const heading = cover.getByRole('heading', { name: 'The Infinite Library' });
      await expect(heading).toBeInViewport({ ratio: 1 });
      const image = cover.getByTestId('btn.journal.illustration.expand');
      await expect(image.locator('img[src*="cat"]').last()).toHaveCSS('opacity', '1');
      await expect(page.getByTestId('component.transcriptCard')).toBeInViewport();
      await page.screenshot({ path: info.outputPath(`${name}-recit.png`) });
      await page.getByTestId('btn.navigateJournal').click();
      await expect(title).toBeInViewport();
    });
  }
});
