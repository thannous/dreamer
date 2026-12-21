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
      test(`${topic} offers its reading before both app invitations at ${width}px`, async ({ app, browser, screen }) => {
        await browser.emulateMedia({ reducedMotion: 'reduce' });
        await browser.setViewport({ width, height: 900 });
        await app.open(path);
        await browser.locator('[data-consent="denied"]').tap();
        await screen.getByText(choices[1].label, { exact: true }).tap();
        const layout = await browser.evaluate(async () => {
          await document.fonts.ready;
          const scenes = document.querySelector('#scenes')!;
          const invitation = document.querySelector('.atlas-keep')!;
          const pictures = Array.from(document.querySelectorAll('#variations .atlas-scene-art'), art => art.parentElement!.id);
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
        await expect(screen.getByRole('radio', { name: choices[1].label })).toBeChecked();
        await expect(screen.getByText(choices[1].question, { exact: true })).toBeVisible();
        expect(layout).toEqual({
          inOrder: true, before: true, overflow: false,
          invitations: [
            italian ? ['apps.apple.com', 'play.google.com'] : ['guide'],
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
        await screen.getByText(choice.label, { exact: true }).tap();
        await browser.locator(`#atlas-scene-results a[href="#variante-${choice.id}"]`).tap();

        await expect.poll(() => browser.evaluate(() => {
          const selected = document.querySelector<HTMLInputElement>('.atlas-scene-input:checked');
          const shown = Array.from(document.querySelectorAll<HTMLElement>('.atlas-scene-result'))
            .filter(node => node.getBoundingClientRect().height > 0);
          const card = document.querySelector('.variation-card:target h3');
          const rect = card?.getBoundingClientRect();
          const nav = document.querySelector('.symbol-jump-nav')!.getBoundingClientRect();
          return {
            id: selected?.value ?? null,
            visible: shown.map(node => node.querySelector('.atlas-scene-question')?.textContent?.trim() ?? null),
            card: rect && rect.top >= nav.bottom && rect.bottom < innerHeight ? card?.textContent?.trim() ?? '' : '',
          };
        })).toEqual({ id: choice.id, visible: [choice.question], card: choice.card });
      });
    }
  }
});
