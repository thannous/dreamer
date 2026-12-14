import { test } from '@e2e-dev/web';
import { answerAnalytics, expectNewSymbolPack, packsOfFile } from '../site-fixtures';

test.beforeEach(answerAnalytics);

// Every sixth new symbol pack of site-fixtures.ts, starting with the fourth.
for (const page of packsOfFile(4)) {
  test('new symbol packs: ' + page.id + ' renders its portrait and serves its readings and app links', { timeout: 180_000 }, async ({ app, browser, screen }) => {
    await expectNewSymbolPack(page, { app, browser, screen });
  });
}
