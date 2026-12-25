#!/usr/bin/env node
// Run against a keyless Dreamer build from npm run build:web. Measure the
// worker alone, then verify automatic installation in a separate clean profile.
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

async function newContext(browser, serviceWorkers = 'allow') {
  const context = await browser.newContext({ locale, serviceWorkers, viewport: { width: 390, height: 844 } });
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/install') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
    return route.continue();
  });
  return context;
}

let browser;
try {
  browser = await chromium.launch({ args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
  // Keep the existing installation budget independent of the first online render.
  const budget = await newContext(browser);
  const blank = await budget.newPage();
  await blank.goto(origin + '/install');
  await blank.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); });
  await blank.waitForFunction(() => !!navigator.serviceWorker.controller);
  const info = await blank.evaluate(async () => navigator.storage.estimate());
  const cache = info.usageDetails?.caches;
  console.log({ locale, files: files.length, encoded, cache });
  assert(encoded > 0 && encoded <= 2_800_000, 'Offline installation exceeds the 2.8 MB transfer budget');
  assert(cache > 0 && cache <= 5_000_000, 'Check the compressed offline cache in Chromium');
  assert(!files.some(name => name.startsWith('/symbol-readings/')), 'Unexpected reading at install');
  await budget.close();

  const blocked = await newContext(browser, 'block');
  const online = await blocked.newPage();
  await online.goto(origin + '/');
  await online.getByTestId('btn.onboarding.skip').waitFor();
  await blocked.close();

  const context = await newContext(browser);
  const page = await context.newPage();
  const failures = [];
  page.on('pageerror', error => failures.push(error.message.slice(0, 100)));
  page.on('requestfailed', request => {
    const url = new URL(request.url());
    if (url.origin === origin && /^\/(?:assets|_expo|symbol-readings)\//.test(url.pathname)) failures.push(url.pathname);
  });
  await page.goto(origin + '/');
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
  assert.equal(await page.evaluate(() => navigator.serviceWorker.controller.scriptURL), origin + '/sw.js');
  assert(!files.some(name => name.startsWith('/symbol-readings/')), 'Unexpected reading at install');

  // A controlled OAuth popup must still reach the static bridge, not the SPA.
  const callback = origin + '/auth-callback.html?code=offline-test';
  const result = await page.evaluate(url => new Promise(resolve => {
    const popup = window.open(url);
    const timeout = setTimeout(() => { popup?.close(); resolve(false); }, 5000);
    window.addEventListener('message', event => {
      if (event.origin !== location.origin || event.source !== popup) return;
      clearTimeout(timeout);
      popup.close();
      resolve(event.data === url);
    });
  }), callback);
  assert(result, 'The sign-in popup did not return its URL');
  const keys = await page.evaluate(async () => (await Promise.all(
    (await caches.keys()).map(async name => (await caches.open(name)).keys())
  )).flat().map(request => request.url));
  assert(!keys.some(key => key.includes('auth-callback') || key.includes('offline-test')));
  disconnect();
  await context.setOffline(true);

  const visible = id => page.getByTestId(id).filter({ visible: true }).first();
  const story = 'A lantern swings over the river and I step onto a little boat to find the village beyond the trees.';
  const expectTranscript = () => page.waitForFunction(text => {
    const card = document.querySelector('[data-testid="component.transcriptCard"]');
    return card?.getClientRects().length && card.textContent.includes(text);
  }, story);

  const restart = await page.reload({ waitUntil: 'domcontentloaded' });
  assert(restart.fromServiceWorker(), 'The real entry point did not install the worker');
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
