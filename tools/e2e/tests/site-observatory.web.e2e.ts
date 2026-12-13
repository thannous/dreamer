import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { answerAnalytics, scrollToY } from '../site-fixtures';

const article = '/fr/blog/pourquoi-nous-revons-science.html';

test.beforeEach(answerAnalytics);

test('the observatory opens from the map, follows a chapter and returns from deep in the article', async ({ app, browser }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await browser.emulateMedia({ reducedMotion: 'no-preference' });
  await app.open(article);
  const lens = () => browser.evaluate(() => {
    const mask = document.querySelector<HTMLElement>('.ob-interior')!;
    const lens = document.querySelector<SVGElement>('.ob-lens')!;
    return mask.style.clipPath.startsWith('circle(') && Number(lens.style.opacity) > 0.9;
  });
  await browser.evaluate(scrollToY, 395);
  await expect.poll(lens).toBe(true);
  await browser.evaluate(scrollToY, 0);
  await expect.poll(lens).toBe(false);

  await browser.locator('.ob-observatory').tap();
  await expect.poll(() => browser.evaluate(() =>
    location.hash === '#article' && Math.abs(document.querySelector('article')!.getBoundingClientRect().top) < 1
      && document.querySelector<HTMLElement>('.ob-map')!.inert)).toBe(true);
  await browser.locator('.ob-chapters a[href="#memory-consolidation"]').tap();
  await expect.poll(() => browser.evaluate(() => {
    const target = document.querySelector('#memory-consolidation')!.getBoundingClientRect();
    const active = document.querySelector('.ob-chapters a[aria-current="location"]');
    return active?.getAttribute('href') === location.hash && target.top > 60 && target.top < 150;
  })).toBe(true);
  await browser.locator('.ob-back').tap();
  await expect.poll(() => browser.evaluate(() =>
    location.hash === '#atlas' && scrollY === 0 && !document.querySelector<HTMLElement>('.ob-map')!.inert
      && document.activeElement?.id === 'atlas')).toBe(true);
});

test('the observatory on mobile supports the list, local search and motion-free reading', async ({ app, browser }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await browser.emulateMedia({ reducedMotion: 'reduce' });
  await app.open(article);
  await browser.locator('.ob-switch [data-view="list"]').tap();
  await expect.poll(() => browser.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLAnchorElement>('.ob-places a'), a => a.getAttribute('href'))
  )).toEqual(['#article', '/fr/symboles/foret', '/fr/symboles/cascade', '/fr/symboles/baleine']);
  await browser.keyboard.press('Escape');
  await browser.locator('.ob-search').tap();
  const search = browser.locator('#ob-library input');
  await search.fill('etoiles');
  await expect(browser.locator('#ob-library a[href="/fr/symboles/etoiles"]')).toBeVisible();
  await search.fill('pourquoi revons nous');
  await expect(browser.locator('#ob-library a[href="#article"]')).toBeVisible();
  await browser.keyboard.press('Enter');
  await expect.poll(() => browser.evaluate(() => {
    const hero = document.querySelector('.ob-map')!;
    return [location.hash, scrollY, hero.getAnimations({ subtree: true }).length,
      getComputedStyle(document.querySelector('.ob-scenery')!).transform, !!document.querySelector('dialog[open]')];
  })).toEqual(['#article', 844, 0, 'none', false]);

  await browser.locator('.ob-chapters summary').tap();
  await browser.locator('.ob-chapters a[href="#sources"]').tap();
  await expect.poll(() => browser.evaluate(() => {
    const bar = document.querySelector('.ob-guide')!.getBoundingClientRect();
    const sources = document.querySelector('#sources')!.getBoundingClientRect();
    const artwork = document.querySelector('.ob-room picture')!.getBoundingClientRect();
    return location.hash === '#sources' && !document.querySelector<HTMLDetailsElement>('.ob-chapters')!.open
      && sources.top > bar.bottom && sources.top < innerHeight && artwork.bottom <= bar.top
      && document.documentElement.scrollWidth <= innerWidth;
  })).toBe(true);
  await browser.locator('.ob-back').tap();
  await expect.poll(() => browser.evaluate(() => window.scrollY)).toBe(0);
});

test('the observatory keeps the introduction and the selected chapter in view across rotation', async ({ app, browser }) => {
  const landscape = { width: 844, height: 390 };
  await browser.setViewport(landscape);
  await browser.emulateMedia({ reducedMotion: 'no-preference' });
  await app.open(article);
  await browser.locator('.ob-read').tap();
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
});

test('the observatory keeps writing local and restores reading on close', async ({ app, browser }) => {
  await browser.setViewport({ width: 1280, height: 760 });
  await browser.emulateMedia({ reducedMotion: 'reduce' });
  await app.open(article);
  await browser.locator('.ob-read').tap();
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
      && location.hash === '#article' && Math.abs(document.querySelector('article')!.getBoundingClientRect().top) < 1;
  })).toBe(true);
});
