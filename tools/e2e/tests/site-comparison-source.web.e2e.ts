import { describe, test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { answerAnalytics } from '../site-fixtures';

const comparisons = [
  '/en/dream-journal-apps',
  '/fr/applications-journal-de-reves',
  '/es/apps-diario-de-suenos',
  '/de/traumtagebuch-apps',
  '/it/app-diario-dei-sogni',
  '/pt-br/apps-diario-de-sonhos',
];

describe('DreamMirror source note', () => {
  test.beforeEach(answerAnalytics);

  for (const path of comparisons) {
    test(`read the local note and return to the same mobile row on ${path}`, async ({ app, browser }) => {
      await browser.emulateMedia({ reducedMotion: 'reduce' });
      await browser.setViewport({ width: 375, height: 812 });
      await app.open(`${path}.html`);
      await browser.locator('[data-consent="denied"]').tap();
      await browser.locator('.alternatives-jumps summary').tap();
      await browser.locator('.alternatives-jumps a[href="#compare-dreammirror"]').tap();
      await browser.locator('#compare-dreammirror .alternatives-table-source-link').tap();

      await expect.poll(() => browser.evaluate(() => {
        const note = document.querySelector('#source-dreammirror:target');
        if (!note) return false;
        const rect = note.getBoundingClientRect();
        return rect.top >= document.querySelector('#navbar')!.getBoundingClientRect().bottom
          && rect.bottom < innerHeight && note.textContent.includes('dreammirror.app')
          && document.documentElement.scrollWidth <= innerWidth;
      })).toBe(true);
      if (path.startsWith('/fr/')) await app.screenshot('dreammirror-note');

      await browser.locator('#source-dreammirror a[href="#compare-dreammirror"]').tap();
      await expect.poll(() => browser.evaluate(() => {
        const title = document.querySelector('#compare-dreammirror:target .alternatives-table-app-name');
        if (!title) return false;
        const rect = title.getBoundingClientRect();
        return title.textContent === 'DreamMirror' && rect.bottom < innerHeight
          && rect.top >= document.querySelector('#navbar')!.getBoundingClientRect().bottom;
      })).toBe(true);
    });
  }
});

describe('Dream journal comparison downloads', () => {
  test.beforeEach(answerAnalytics);

  for (const path of comparisons) {
    test(`check voice capture and the chart on ${path}`, async ({ app, browser }) => {
      await browser.emulateMedia({ reducedMotion: 'reduce' });
      await browser.setViewport({ width: 375, height: 812 });
      await app.open(`${path}.html`);
      await browser.locator('[data-consent="denied"]').tap();
      await browser.locator('.alternatives-jumps summary').tap();
      await browser.locator('.alternatives-jumps a[href="#compare-dreamnotes"]').tap();
      await expect.poll(() => browser.evaluate(() => {
        const row = document.querySelector('#compare-dreamnotes:target');
        const voice = row?.querySelectorAll('td')[2];
        if (!voice) return false;
        const rect = voice.getBoundingClientRect();
        return voice.textContent.includes('Siri') && voice.textContent.includes('Apple Watch')
          && rect.width > 0 && rect.top >= 0 && rect.bottom <= innerHeight
          && document.documentElement.scrollWidth <= innerWidth;
      })).toBe(true);
      if (path.startsWith('/it/')) await app.screenshot('dreamnotes-voice');

      await browser.evaluate(() => {
        document.querySelector('#feature-snapshot img')!.scrollIntoView({ block: 'center' });
        return true;
      });
      await expect.poll(() => browser.evaluate(() => {
        const image = document.querySelector<HTMLImageElement>('#feature-snapshot img');
        const link = document.querySelector<HTMLAnchorElement>('#feature-snapshot a[download]');
        const data = document.querySelector<HTMLAnchorElement>('#dataset a[download]');
        if (!image || !link || !data) return false;
        const rect = image.getBoundingClientRect();
        return image.complete && image.naturalWidth === 1200 && image.naturalHeight === 675
          && rect.left >= 0 && rect.right <= innerWidth && rect.width > 0
          && link.href === image.src && link.pathname.endsWith('.svg')
          && data.pathname.endsWith('/dream-journal-apps-comparison-2026.csv');
      })).toBe(true);
      if (path.startsWith('/fr/')) await app.screenshot('comparison-chart');
    });
  }
});
