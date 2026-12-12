#!/usr/bin/env node
// Run against a keyless Dreamer build from npm run build:web. Register the
// optional worker explicitly, then shut down the server before using the app.
import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { serveExport } from './export-server.mjs';

const root = path.resolve(process.argv[2] ?? 'dist');
const locale = process.argv[3] ?? 'en';
await access(path.join(root, 'sw.js'));
const files = [];
let encoded = 0;
const server = await serveExport(root, 0, {
  compress: true,
  onResponse(name, bytes) {
    files.push(name);
    encoded += bytes;
  },
});
const origin = 'http://127.0.0.1:' + server.address().port;
function disconnect() {
  if (server.listening) server.close();
  server.closeAllConnections();
}

let browser;
try {
  browser = await chromium.launch({ args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
  const context = await browser.newContext({ locale, viewport: { width: 390, height: 844 } });
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/install') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
    return route.continue();
  });
  const page = await context.newPage();
  const failures = [];
  page.on('pageerror', error => failures.push(error.message.slice(0, 100)));
  page.on('requestfailed', request => {
    const url = new URL(request.url());
    if (url.origin === origin && /^\/(?:assets|_expo|symbol-readings)\//.test(url.pathname)) failures.push(url.pathname);
  });
  await page.goto(origin + '/install');
  await page.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const info = await page.evaluate(async () => navigator.storage.estimate());
  const cache = info.usageDetails?.caches;
  console.log({ locale, files: files.length, encoded, cache });
  assert(encoded > 0 && encoded <= 2_800_000, 'Offline installation exceeds the 2.8 MB transfer budget');
  assert(cache > 0 && cache <= 5_000_000, 'Check the compressed offline cache in Chromium');
  assert(!files.some(name => name.startsWith('/symbol-readings/')), 'Unexpected reading at install');
  disconnect();
  await context.setOffline(true);

  const visible = id => page.getByTestId(id).filter({ visible: true }).first();
  const story = 'A lantern swings over the river and I step onto a little boat to find the village beyond the trees.';
  const expectTranscript = () => page.waitForFunction(text => {
    const card = document.querySelector('[data-testid="component.transcriptCard"]');
    return card?.getClientRects().length && card.textContent.includes(text);
  }, story);

  await page.goto(origin + '/', { waitUntil: 'domcontentloaded' });
  await visible('btn.onboarding.skip').click();
  await visible('btn.empty.startRememberedDream').click();
  await visible('input.dreamTranscript').fill(story);
  await visible('btn.saveDream').click();
  await expectTranscript();

  await page.reload({ waitUntil: 'domcontentloaded' });
  await visible('screen.recording').waitFor();
  await visible('btn.navigateJournal').or(visible('tab.journal')).first().click();
  await visible(/^dream\.item\./).click();
  await expectTranscript();
  assert.deepEqual(failures, []);
  console.log('Offline capture and restart passed');
} finally {
  disconnect();
  await browser?.close();
}
