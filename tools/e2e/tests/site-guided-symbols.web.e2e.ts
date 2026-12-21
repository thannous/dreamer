import { describe, test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { answerAnalytics, guidedReadings } from '../site-fixtures';

describe('Guided symbol readings', () => {
  test.beforeEach(answerAnalytics);

  for (const [path, choices] of Object.entries(guidedReadings)) {
    const italian = path.startsWith('/it/');
    const topic = italian ? 'Incidente' : 'Árbol';
    const prompt = italian ? 'Dov’eri al momento dell’incidente?' : '¿Qué pasó con el árbol?';

    for (const width of [320, 1440]) {
      test(`${topic} offers its reading before the app invitation at ${width}px`, async ({ app, browser, screen }) => {
        await browser.emulateMedia({ reducedMotion: 'reduce' });
        await browser.setViewport({ width, height: 900 });
        await app.open(path);
        await browser.locator('[data-consent="denied"]').tap();
        await browser.locator('.choix').nth(1).tap();
        const layout = await browser.evaluate(async () => {
          await document.fonts.ready;
          const scenes = document.querySelector('#scenes')!;
          const invitation = document.querySelector('.atlas-keep')!;
          const pictures = Array.from(document.querySelectorAll<HTMLElement>('.choix:has([data-living-surface])'), control => control.dataset.legacy!);
          const box = scenes.getBoundingClientRect();
          window.scrollTo({ top: box.top + scrollY - 112, behavior: 'instant' });
          return {
            inOrder: !!(scenes.compareDocumentPosition(invitation) & Node.DOCUMENT_POSITION_FOLLOWING),
            before: scenes.getBoundingClientRect().bottom <= invitation.getBoundingClientRect().top,
            invitations: Array.from(document.querySelectorAll('.atlas-keep'), group =>
              Array.from(group.querySelectorAll<HTMLAnchorElement>('.atlas-primary:not(.symbol-webapp-cta)'), link =>
                link.getAttribute('href')?.startsWith('/') ? 'guide' : link.hostname).sort()),
            pictures, overflow: document.documentElement.scrollWidth > innerWidth,
          };
        });
        await app.screenshot((italian ? 'incidente' : 'arbol') + '-' + width);

        await expect(screen.getByRole('heading', { name: prompt })).toBeVisible();
        await expect(browser.locator('.choix[aria-expanded=true]')).toHaveText(choices[1].label);
        await expect(screen.getByText(choices[1].question, { exact: true })).toBeVisible();
        expect(layout).toEqual({
          inOrder: true, before: true, overflow: false,
          invitations: [
            ['apps.apple.com', 'play.google.com'],
          ],
          pictures: italian
            ? ['variante-car-accident-while-driving', 'variante-witnessing-an-accident', 'variante-a-plane-crash']
            : ['variante-large-healthy-tree', 'variante-dead-or-dying-tree', 'variante-climbing-a-tree'],
        });
      });
    }

    for (const choice of choices) {
      test(`${topic} opens the matching detailed reading for “${choice.label}”`, async ({ app, browser, screen }) => {
        await browser.setViewport({ width: 390, height: 844 });
        await app.open(path);
        await browser.locator('[data-consent="denied"]').tap();
        await browser.locator('#meaning a[href="#scene-' + choice.id + '"]').tap();
        await expect(screen.getByRole('dialog', { name: choice.label })).toBeVisible();
        await expect(browser.locator('#lecteur h3')).toHaveText(choice.question);
        await expect(browser.locator('#lecteur .scene-context')).toHaveText(choice.card);
        await browser.keyboard.press('Escape');
        await expect.poll(() => browser.evaluate(() => document.activeElement?.getAttribute('href') ?? null))
          .toBe('#scene-' + choice.id);
        await browser.locator('#scene-' + choice.id).tap();
        await expect(browser.locator('.detail:not([hidden]) h3')).toHaveText(choice.question);
        await expect(browser.locator('.detail:not([hidden]) .scene-context')).toHaveText(choice.card);
      });
    }
  }
});
