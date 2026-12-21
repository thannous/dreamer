import { describe, test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { answerAnalytics } from '../site-fixtures';

describe('Italian symbol pages', () => {
  test.beforeEach(answerAnalytics);

  test('Perdersi uses the natural search title and keeps its canonical address', async ({ app, browser }) => {
    await app.open('/it/simboli/perdersi.html');
    const page = await browser.evaluate(() => ({
      title: document.title,
      url: document.querySelector<HTMLLinkElement>('link[rel="canonical"]')!.href,
      heading: document.querySelector('h1')!.textContent.trim(),
    }));
    expect(page).toEqual({
      title: 'Sognare di perdersi e non ritrovare la strada | Noctalia',
      url: 'https://noctalia.app/it/simboli/perdersi',
      heading: 'Perdersi',
    });
  });

  test('Cacca explains the scene before inviting readers to the app', async ({ app, browser }) => {
    await browser.setViewport({ width: 390, height: 844 });
    await app.open('/it/simboli/cacca.html');
    const reading = await browser.evaluate(async () => {
      await document.fonts.ready;
      const lead = document.querySelector<HTMLElement>('.atlas-lead')!;
      window.scrollTo({ top: lead.getBoundingClientRect().top + scrollY - 112, behavior: 'instant' });
      const meaning = document.querySelector('#meaning')!;
      return {
        heading: meaning.querySelector('h2')!.textContent,
        text: meaning.textContent,
        beforeApp: meaning.getBoundingClientRect().bottom <= document.querySelector('.atlas-keep')!.getBoundingClientRect().top,
        faq: document.querySelector('#faq')!.textContent,
      };
    });
    await app.screenshot('cacca-lettura');
    expect(reading.heading).toBe('Sognare di fare la cacca');
    expect(reading.text).toContain('sollievo');
    expect(reading.text).toContain('imbarazzo');
    expect(reading.beforeApp).toBe(true);
    expect(reading.faq).toContain('Un sogno non predice una vincita.');
  });

  for (const [label, heading, width] of [
    ['Vermi bianchi', 'Vermi bianchi o larve', 320],
    ['Nel cibo', 'Vermi nel cibo', 390],
    ['Sulla pelle', 'Vermi che escono dal corpo o dalla pelle', 390],
  ] as const) {
    test(`Vermi opens ${label} in a dialog without losing the paragraph`, async ({ app, browser, screen }) => {
      await browser.setViewport({ width, height: 844 });
      await app.open('/it/simboli/vermi.html');
      await browser.evaluate(async () => {
        await document.fonts.ready;
        const lead = document.querySelector<HTMLElement>('.atlas-lead')!;
        window.scrollTo({ top: lead.getBoundingClientRect().top + scrollY - 112, behavior: 'instant' });
        return scrollY;
      });
      if (width === 320) await app.screenshot('vermi-scelta');
      await screen.getByRole('link', { name: label, exact: true }).tap();
      await expect(screen.getByRole('dialog', { name: heading })).toBeVisible();
      await expect(browser.locator('#lecteur .sens-scene')).toContainText(heading);
      await browser.locator('#lecteur .fermer').tap();
      await expect.poll(() => browser.evaluate(() => document.activeElement?.textContent?.trim() ?? '')).toBe(label);
      expect(await browser.evaluate(() => location.hash)).toBe('');
      expect(await browser.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  }
});
