import { test } from '@e2e-dev/web';
import { answerAnalytics, expectNewSymbolPack, packsOfFile } from '../site-fixtures';

test.beforeEach(answerAnalytics);

for (const { visit, readings } of packsOfFile(3)) {
  test('new symbol packs: ' + visit.id + ' renders on desktop and phone, checks ' + (1 + readings.length) + ' entries in six languages', { timeout: 180_000 }, async ({ app, browser, screen }) => {
    await expectNewSymbolPack(visit, readings, { app, browser, screen });
  });
}
