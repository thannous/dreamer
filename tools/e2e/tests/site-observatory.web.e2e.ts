import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { answerAnalytics, scrollToY, serveCleanUrls } from '../site-fixtures';

const article = '/fr/blog/pourquoi-nous-revons-science.html';

test.beforeEach(answerAnalytics);

test('the observatory starts with the answer, illustrates the current chapter and resumes mid-paragraph', async ({ app, browser }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await browser.emulateMedia({ reducedMotion: 'no-preference' });
  await app.open(article);
  await expect.poll(() => browser.evaluate(() => {
    const title = document.querySelector('h1')!.getBoundingClientRect();
    const answer = document.querySelector('#quick-answer-title + p')!.getBoundingClientRect();
    return scrollY === 0 && !location.hash && title.top > 0 && title.bottom < answer.top
      && answer.bottom <= innerHeight && !document.querySelector('dialog[open]')
      && !performance.getEntriesByType('resource').some(r => /\/(archipelago|islands|portrait)\./.test(r.name));
  })).toBe(true);

  await browser.locator('.ob-chapters a[href="#memory-consolidation"]').tap();
  await expect.poll(() => browser.evaluate(() => {
    const target = document.querySelector('#memory-consolidation')!.getBoundingClientRect();
    const active = document.querySelector('.ob-chapters a[aria-current="location"]');
    const painting = document.querySelector<HTMLImageElement>('.ob-gallery .ob-shown img');
    return active?.getAttribute('href') === location.hash && target.top > 60 && target.top < 150
      && !!painting?.naturalWidth && painting.currentSrc.includes('/observatory/memory');
  })).toBe(true);

  // Merely returning to the fragment would lose the next 317px of reading.
  const heading = await browser.evaluate(() => scrollY);
  const position = await browser.evaluate(scrollToY, heading + 317);
  await browser.locator('.ob-guide .ob-open').tap();
  await expect.poll(() => browser.evaluate(() => {
    const map = document.querySelector('#atlas')!;
    const lens = document.querySelector('.ob-lens')!;
    return location.hash === '#atlas' && !!map.closest('dialog[open]') &&
      map.getAnimations().some(a => (a.effect as KeyframeEffect).getKeyframes().some(k => k.clipPath)) &&
      lens.getAnimations().length > 0;
  })).toBe(true);
  await browser.locator('.ob-forest').tap();
  await expect(browser.locator('#atlas-forest a[href="/fr/guides/dictionnaire-symboles-reves"]')).toBeVisible();
  await browser.locator('.ob-resume').tap();
  const reading = () => browser.evaluate(() => [location.hash, scrollY, !!document.querySelector('dialog[open]')]);
  await expect.poll(reading).toEqual(['#memory-consolidation', position, false]);
  await browser.evaluate(() => {
    history.forward();
    return null;
  });
  await expect(browser.locator('.ob-explorer[open] .ob-forest[aria-pressed="true"]')).toBeVisible();
  await browser.evaluate(() => {
    history.back();
    return null;
  });
  await expect.poll(reading).toEqual(['#memory-consolidation', position, false]);
});

test('the observatory on mobile supports the list, local search and motion-free reading', async ({ app, browser }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await browser.emulateMedia({ reducedMotion: 'reduce' });
  await app.open(article);
  await browser.locator('.ob-guide .ob-open').tap();
  await expect.poll(() => browser.evaluate(() => {
    const map = document.querySelector('#atlas')!;
    return [location.hash, map.getAnimations({ subtree: true }).length,
      getComputedStyle(document.querySelector('.ob-scenery')!).transform];
  })).toEqual(['#atlas', 0, 'none']);
  await browser.locator('.ob-switch [data-view="list"]').tap();
  await expect.poll(() => browser.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLAnchorElement>('.ob-places a'), a => a.hash)
  )).toEqual(['#atlas-observatory', '#atlas-forest', '#atlas-ocean', '#atlas-isles', '#atlas-library']);
  await browser.keyboard.press('Escape');
  await expect(browser.locator('.ob-map[data-view="map"] .ob-ocean')).toBeVisible();
  await browser.locator('.ob-find').tap();
  const search = browser.locator('#ob-library input');
  await search.fill('etoiles');
  await expect(browser.locator('#ob-library a[href="/fr/symboles/etoiles"]')).toBeVisible();
  await search.fill('pourquoi revons nous');
  await expect(browser.locator('#ob-library a[href="#article"]')).toBeVisible();
  await browser.keyboard.press('Enter');
  await expect.poll(() => browser.evaluate(() =>
    [location.hash, scrollY, !!document.querySelector('dialog[open]')]
  )).toEqual(['#article', 0, false]);

  await browser.locator('.ob-chapters summary').tap();
  await browser.locator('.ob-chapters a[href="#sources"]').tap();
  await expect.poll(() => browser.evaluate(() => {
    const bar = document.querySelector('.ob-guide')!.getBoundingClientRect();
    const sources = document.querySelector('#sources')!.getBoundingClientRect();
    const artwork = document.querySelector('#sources .ob-window')!.getBoundingClientRect();
    return location.hash === '#sources' && !document.querySelector<HTMLDetailsElement>('.ob-chapters')!.open
      && sources.top > bar.bottom && sources.top < innerHeight && artwork.top >= sources.top
      && artwork.bottom <= innerHeight && !document.querySelector('.ob-thread i')
      && document.documentElement.scrollWidth <= innerWidth;
  })).toBe(true);
  await browser.locator('.ob-end').tap();
  await expect(browser.locator('.ob-explorer[open]')).toBeVisible();
  await browser.keyboard.press('Escape');
  await expect.poll(() => browser.evaluate(() =>
    location.hash === '#sources' && document.querySelector('.ob-end')!.getBoundingClientRect().top < innerHeight
      && !document.querySelector('dialog[open]'))).toBe(true);
});

test('the observatory map opened from a symbol starts in the forest and returns to that symbol', async ({ app, browser }) => {
  await serveCleanUrls(browser);
  await browser.setViewport({ width: 1340, height: 850 });
  await app.open('/fr/symboles/etoiles.html');
  await browser.locator('#navDesktopLinks .noctalia-nav-map').tap();
  await expect(browser.locator('.ob-explorer[open] .ob-forest[aria-pressed="true"]')).toBeVisible();
  await expect(browser.locator('#atlas-forest a[href="/fr/symboles/cascade"]')).toBeVisible();
  await browser.locator('.ob-resume').tap();
  await expect.poll(() => browser.evaluate(() => location.pathname)).toBe('/fr/symboles/etoiles.html');
});

test('the observatory keeps the introduction and the selected chapter in view across rotation', async ({ app, browser }) => {
  const landscape = { width: 844, height: 390 };
  await browser.setViewport(landscape);
  await browser.emulateMedia({ reducedMotion: 'no-preference' });
  await app.open(article);
  const atIntroduction = () => browser.evaluate(() =>
    Math.abs(document.querySelector('article')!.getBoundingClientRect().top) < 1 &&
    getComputedStyle(document.querySelector('.ob-intro')!).opacity === '1');
  await expect.poll(atIntroduction).toBe(true);
  await browser.setViewport({ width: 390, height: 844 });
  await expect.poll(atIntroduction).toBe(true);
  await browser.locator('.ob-chapters summary').tap();
  await browser.locator('.ob-chapters a[href="#memory-consolidation"]').tap();
  const atMemory = () => browser.evaluate(() => {
    const heading = document.querySelector('#memory-consolidation')!;
    const top = heading.getBoundingClientRect().top;
    return document.querySelector('.ob-chapters a[aria-current]')?.getAttribute('href') === '#memory-consolidation'
      && top >= document.querySelector('.ob-guide')!.getBoundingClientRect().bottom && top < 150;
  });
  await expect.poll(atMemory).toBe(true);
  await browser.setViewport(landscape);
  await expect.poll(atMemory).toBe(true);

  await browser.locator('.ob-guide .ob-open').tap();
  await browser.setViewport({ width: 390, height: 844 });
  await browser.locator('.ob-resume').tap();
  await expect.poll(atMemory).toBe(true);
});

test('the observatory respects a jump past the chapter that opened the map', async ({ app, browser }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open(article);
  await browser.locator('.ob-chapters a[href="#memory-consolidation"]').tap();
  await browser.locator('.ob-chapters a[href="#brain-activity"]').tap();
  await browser.locator('.ob-guide .ob-open').tap();
  await expect(browser.locator('.ob-explorer[open]')).toBeVisible();

  await browser.evaluate(() => {
    history.go(-2);
    return null;
  });
  await expect.poll(() => browser.evaluate(() => {
    const top = document.querySelector('#memory-consolidation')!.getBoundingClientRect().top;
    return !document.querySelector('dialog[open]') && location.hash === '#memory-consolidation'
      && document.querySelector('.ob-chapters [aria-current]')?.getAttribute('href') === location.hash
      && top >= 60 && top < 150;
  })).toBe(true);
});

test('the observatory shows its default and selected reading links without the map script', async ({ app, browser }) => {
  await browser.route(/\/js\/experience\/observatory\.js(?:\?.*)?$/, route =>
    route.fulfill({ contentType: 'text/javascript', body: '' }));
  await browser.setViewport({ width: 390, height: 844 });
  await app.open(article);
  await browser.locator('.ob-guide .ob-open').tap();
  const visibleChoices = () => browser.evaluate(() =>
    Array.from(document.querySelectorAll('.ob-shelf a')).filter(a => {
      const r = a.getBoundingClientRect();
      return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight;
    }).map(a => a.closest('section')?.id ?? ''));
  await expect.poll(visibleChoices).toEqual(Array(3).fill('atlas-observatory'));
  await browser.locator('.ob-forest').tap();
  await expect.poll(visibleChoices).toEqual(Array(3).fill('atlas-forest'));
  await browser.locator('.ob-resume').tap();
  await expect.poll(() => browser.evaluate(() => [location.hash, scrollY])).toEqual(['#article', 0]);
});

test('the observatory keeps writing local and restores reading on close', async ({ app, browser }) => {
  await browser.setViewport({ width: 1280, height: 760 });
  await browser.emulateMedia({ reducedMotion: 'reduce' });
  await app.open(article);
  await browser.locator('.oh-dream-write').tap();
  await expect.poll(() => browser.evaluate(() => {
    const sheet = document.querySelector<HTMLIFrameElement>('dialog.oh-writer[open] iframe');
    return !!sheet && sheet.hasAttribute('srcdoc') && sheet.sandbox.value === 'allow-scripts allow-downloads'
      && !sheet.contentDocument && !document.querySelector('.oh-dream-play');
  })).toBe(true);
  await browser.locator('.oh-writer-close').tap();
  await expect.poll(() => browser.evaluate(() => {
    const writer = document.querySelector('.oh-dream-write');
    return writer === document.activeElement && !document.querySelector('dialog[open]')
      && !location.hash && Math.abs(document.querySelector('article')!.getBoundingClientRect().top) < 1;
  })).toBe(true);
});
