// A dream whose illustration failed keeps its story and analysis, says so in place of the
// picture and offers to try again. The retry paints the dream; the failure notice and its
// button leave, and the next visit opens on the picture.
import { expect } from 'e2e';
import { MOCK_PAINTING } from '../dreamer-release-fixtures';
import { journeyTest } from '../traced-parity-test';
import { journal, openDream, selectProfile } from '../web-journeys';
const test = journeyTest({ tags: ['zone-journal'] });

// The mock's one dream analysed without a picture (apps/dreamer/core/mock-data/predefinedDreams.ts).
const DREAM = 'Garden in the Clouds';

// The button that opens the picture is there before the picture is: wait for decoded pixels
// from the network, not the blurred placeholder.
const PAINTED = `Array.from(document.querySelectorAll('[data-testid="btn.dreamDetail.savedMoment.open"] img, [data-testid="btn.journal.illustration.expand"] img'))
  .some(img => img.complete && img.naturalWidth > 0 && /^https?:/.test(img.currentSrc))`;

test('a failed illustration offers a retry that paints the dream', async ({ app, screen, browser }) => {
  // The mock paints with a remote placeholder, which isolation blocks: serve one of the app's own.
  await browser.route('https://picsum.photos/**', route => route.fulfill({ path: MOCK_PAINTING, contentType: 'image/webp' }));
  await selectProfile(screen, browser, 'existing');
  await journal(screen);
  await openDream(screen, DREAM);
  const retry = screen.getByTestId('btn.journal.imageRetry');
  await retry.scrollIntoView();
  await expect(screen.getByText('The illustration couldn’t be created')).toBeVisible();
  await expect(screen.getByText('The illustration for this dream couldn’t be created. You can try again.')).toBeVisible();
  await expect(retry).toContainText('Try the illustration again');
  await app.screenshot('image-retry-offered');
  await browser.setViewport({ width: 390, height: 700 });
  let artworkRequested = false;
  let releaseArtwork!: () => void;
  const pendingArtwork = new Promise<void>(resolve => { releaseArtwork = resolve; });
  await browser.route(/mock-data(?:%2F|\/)assets(?:%2F|\/)dreams(?:%2F|\/)/, async route => {
    // The detail adds a version to its image URL. The journal's prefetch may still be running.
    if (!new URL(route.request.url).searchParams.has('v')) {
      await route.fallback();
      return;
    }
    artworkRequested = true;
    await pendingArtwork;
    await route.fulfill({ path: MOCK_PAINTING, contentType: 'image/webp' });
  });
  const pin = screen.getByTestId('journal.detail.paintingSeal');
  const layout = () => browser.evaluate(() => {
    const reading = document.querySelector<HTMLElement>('[data-testid="journal.detail.readingScroll"]');
    const seal = reading?.querySelector<HTMLElement>('[data-testid="journal.detail.paintingSeal"]');
    const caption = reading?.querySelector<HTMLElement>('[data-testid="text.dreamDetail.actionTitle"]');
    if (!seal || !reading || !caption) return null;
    const viewport = reading.getBoundingClientRect();
    const sealFrame = seal.getBoundingClientRect();
    return {
      top: sealFrame.top - viewport.top,
      width: sealFrame.width,
      naturalWidth: seal.offsetWidth,
      readingWidth: viewport.width,
      captionTop: caption.getBoundingClientRect().top - viewport.top,
      offset: reading.scrollTop,
    };
  });
  const scrollTo = (offset: number | 'end') => browser.evaluate(target => {
    const reading = document.querySelector<HTMLElement>('[data-testid="journal.detail.readingScroll"]');
    if (reading) reading.scrollTop = target === 'end' ? reading.scrollHeight : target;
    return null;
  }, offset);
  const isAtStart = async () => {
    const frame = await layout();
    return Boolean(frame && frame.offset === 0 && frame.top > 80 && Math.abs(frame.width - frame.naturalWidth) < 1);
  };
  try {
    await retry.tap();
    await expect(pin).toBeVisible();
    await expect.poll(() => artworkRequested).toBe(true);
    await expect(screen.getByTestId('component.dreamDetail.savedMoment.painting')).toBeVisible();
    await scrollTo(0);
    await expect.poll(isAtStart, { timeout: 5_000 }).toBe(true);
    const before = await layout();
    if (!before) throw new Error('The painting seal is missing from the reading scroll');
    expect(before.width).toBeLessThan(before.readingWidth * 0.8);
    expect(before.top).toBeGreaterThan(80);
    await scrollTo(Math.round(before.top / 2));
    await expect.poll(async () => {
      const during = await layout();
      return during && during.offset > 0 ? Math.abs(before.top - during.top - during.offset) : Infinity;
    }, { timeout: 5_000 }).toBeLessThan(1);
    await scrollTo(Math.ceil(before.top + 10));
    await expect.poll(async () => Math.abs((await layout())?.top ?? Infinity), { timeout: 5_000 }).toBeLessThan(2);
    const stuck = await layout();
    await scrollTo('end');
    await expect.poll(async () => {
      const after = await layout();
      return Boolean(stuck && after && after.offset - stuck.offset > 80 && Math.abs(after.top - stuck.top) < 1
        && Math.abs(after.captionTop - stuck.captionTop + after.offset - stuck.offset) < 1);
    }, { timeout: 5_000 }).toBe(true);
    await app.screenshot('painting-seal-pinned-while-reading-scrolls');
    await scrollTo(0);
    await expect.poll(isAtStart, { timeout: 5_000 }).toBe(true);
    expect(Math.abs((await layout())!.top - before.top)).toBeLessThan(1);
    // Sample browser frame cadence during the same reading scroll, with the artwork still held.
    const cadence = await browser.evaluate(() => new Promise<{ hz: number; p95Ms: number; over25Ms: number }>(resolve => {
      const reading = document.querySelector<HTMLElement>('[data-testid="journal.detail.readingScroll"]')!;
      const distance = reading.scrollHeight - reading.clientHeight;
      const times: number[] = [];
      const sample = (now: number) => {
        times.push(now);
        reading.scrollTop = distance * Math.min(1, (now - times[0]) / 550);
        if (now - times[0] < 700) {
          requestAnimationFrame(sample);
          return;
        }
        const intervals = times.slice(1).map((time, index) => time - times[index]).sort((a, b) => a - b);
        resolve({
          hz: Math.round(1000 * intervals.length / (now - times[0])),
          p95Ms: Math.round(intervals[Math.ceil(intervals.length * 0.95) - 1] * 10) / 10,
          over25Ms: intervals.filter(interval => interval > 25).length,
        });
      };
      requestAnimationFrame(sample);
    }));
    console.log('Frame cadence while scrolling with the painting seal', cadence);
  } finally {
    releaseArtwork();
  }
  await expect.poll(() => browser.evaluate(() => {
    const image = document.querySelector<HTMLImageElement>('[data-testid="journal.detail.paintingSeal"] [data-testid="component.dreamDetail.savedMoment.artwork"] img');
    return Boolean(image?.complete && image.naturalWidth > 0);
  })).toBe(true);
  await expect(pin).toHaveCount(0);
  // The picture arrives in the seal's window first; a later visit shows it on the plate.
  const picture = screen.getByTestId('btn.dreamDetail.savedMoment.open').or(screen.getByTestId('btn.journal.illustration.expand'));
  await expect(picture).toHaveCount(1);
  await expect(picture).toHaveAccessibleName('View illustration full screen');
  await expect.poll(() => browser.evaluate<boolean>(PAINTED)).toBe(true);
  await expect(retry).toHaveCount(0);
  await expect(screen.getByText('The illustration couldn’t be created')).toHaveCount(0);
  await app.screenshot('image-retry-painted');
  // The story the reader wrote is untouched, and the picture is still there on the next visit.
  await journal(screen);
  await openDream(screen, DREAM);
  await expect(screen.getByTestId('component.transcriptCard')).toContainText('I was walking through a beautiful garden');
  await expect(retry).toHaveCount(0);
  await expect(picture).toHaveCount(1);
  await expect.poll(() => browser.evaluate<boolean>(PAINTED)).toBe(true);
  await app.screenshot('image-retry-revisit');
});
