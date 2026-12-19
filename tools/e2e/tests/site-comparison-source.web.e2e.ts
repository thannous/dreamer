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
