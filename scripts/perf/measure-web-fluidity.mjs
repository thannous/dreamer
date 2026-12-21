#!/usr/bin/env node
// Measures Dreamer interaction fluidity on an exported mock web build.
//
// Same journey for every build: Plus mock profile, then scroll each main screen and
// switch tabs, under CPU throttling. Each window records React commits (DevTools hook),
// main-thread script/layout time (CDP), long tasks and requestAnimationFrame intervals.
// It compares JavaScript work between builds; it is not a native FPS measurement.
//
// Usage:
//   node scripts/perf/measure-web-fluidity.mjs --dist <web export dir> --label <name>
//     [--runs 5] [--cpu 4] [--port 8190] [--output <dir>] [--url <running server>]
//     [--chromium <executable>] [--attribute 1]
//     [--resources 1] instead measures cold onboarding and a first full symbol reading
//     on a Brotli-compressed export. Uses a fresh browser context for each run.
//     [--baseline-dist <dir>] alternates the order of baseline and candidate per pair
//     [--sky 365] instead opens Trends and replays a full page of synthetic nights
//     [--mbps 10 --latency 50] optional network shaping for --resources (Mbps, ms)
//     [--media 1 --dpr 3] additionally price requested symbol artwork at the
//     checked-in media manifest sizes. Serve local placeholders, never live art.
// --attribute 1 also names the components rendered in each window (readable names need
// an export built with --no-minify, or a development server through --url); its tree
// walks distort the timings, so measure timings in a separate run.
// Build the export with:
//   EXPO_PUBLIC_MOCK_PERSISTENCE=true node -e 'require("./scripts/expo-safe-runner").loadEnvProfile(".env.mock");
//     require("node:child_process").execFileSync(process.execPath, ["./scripts/export-web.js", "dist/mock"], {stdio:"inherit"})'

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { serveExport } from './export-server.mjs';

const args = parseArgs(process.argv.slice(2));
// --url targets an already running server (for example the mock dev server) instead.
const dist = args.url ? null : path.resolve(required(args, 'dist'));
const baseline = args['baseline-dist'] ? path.resolve(args['baseline-dist']) : null;
if (baseline && !dist) throw new Error('--baseline-dist requires --dist');
const label = required(args, 'label');
const runs = Number(args.runs ?? 5);
const attribute = args.attribute === '1';
const resources = args.resources === '1';
const sky = Number(args.sky ?? 0);
if ('sky' in args && (!dist || resources || !Number.isInteger(sky) || sky < 2 || sky > 365)) {
  throw new Error('--sky requires 2–365 nights on a local mock export');
}
const media = args.media === '1';
const dpr = Number(args.dpr ?? 1);
if (media && !resources) throw new Error('--media requires --resources');
const catalog = media
  ? new Map(JSON.parse(await readFile('docs-src/config/site-media.json', 'utf8')).files.map(([file, bytes]) => ['/' + file, bytes]))
  : null;
const mbps = Number(args.mbps ?? 0);
const latency = Number(args.latency ?? 0);
if (resources && (!dist || attribute)) throw new Error('--resources needs a local --dist without --attribute');
const cpuRate = Number(args.cpu ?? 4);
const port = Number(args.port ?? 8190);
const output = path.resolve(args.output ?? path.join('test-results', 'web-fluidity'));

function parseArgs(argv) {
  const parsed = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith('--')) throw new Error(`Unexpected argument ${arg}`);
    parsed[arg.slice(2)] = argv[index + 1];
    index += 1;
  }
  return parsed;
}

function required(values, key) {
  if (!values[key]) throw new Error(`--${key} is required`);
  return values[key];
}

// Installed before the app: React reports each commit to the DevTools hook, production
// builds included. Frames and long tasks are collected only inside a measured window.
function instrument(attribute) {
  const state = { commits: 0, frames: [], longTasks: [], rendered: {}, recording: false };
  window.__fluidity = state;
  const renderers = new Map();
  let seen = new WeakSet();
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true,
    renderers,
    inject(renderer) {
      const id = renderers.size + 1;
      renderers.set(id, renderer);
      return id;
    },
    onCommitFiberRoot(_id, root) {
      if (state.recording) state.commits += 1;
      if (!attribute) return;
      // Diagnostic only (slow): name every component that re-rendered in this commit.
      // A fiber left out of the render keeps its object from the previous commit; a
      // processed one is a fresh clone, and flag 1 (PerformedWork) says it really ran.
      // Readable names need a development bundle.
      const next = new WeakSet();
      const stack = [root.current];
      while (stack.length) {
        const fiber = stack.pop();
        next.add(fiber);
        if (state.recording && [0, 1, 11, 14, 15].includes(fiber.tag) && fiber.alternate
          && !seen.has(fiber) && (fiber.flags & 1)) {
          const type = fiber.type?.type ?? fiber.type?.render ?? fiber.type;
          const name = type?.displayName ?? type?.name ?? 'Anonymous';
          state.rendered[name] = (state.rendered[name] ?? 0) + 1;
        }
        if (fiber.sibling) stack.push(fiber.sibling);
        if (fiber.child) stack.push(fiber.child);
      }
      seen = next;
    },
    onCommitFiberUnmount() {},
    onPostCommitFiberRoot() {},
    checkDCE() {},
  };
  let last = 0;
  const tick = (now) => {
    if (state.recording) {
      if (last) state.frames.push(now - last);
      last = now;
    } else {
      last = 0;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  try {
    new PerformanceObserver((list) => {
      if (!state.recording) return;
      for (const entry of list.getEntries()) state.longTasks.push(entry.duration);
    }).observe({ type: 'longtask', buffered: false });
  } catch {
    // Long tasks are reported where the browser supports them.
  }
}

async function metrics(cdp) {
  const { metrics: list } = await cdp.send('Performance.getMetrics');
  return Object.fromEntries(list.map(({ name, value }) => [name, value]));
}

async function measure(page, cdp, name, action) {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const before = await metrics(cdp);
  await page.evaluate(() => {
    const state = window.__fluidity;
    state.commits = 0;
    state.frames = [];
    state.longTasks = [];
    state.rendered = {};
    state.recording = true;
  });
  const started = Date.now();
  await action();
  // Let the last scroll event, idle timers and their renders land inside the window.
  await page.waitForTimeout(400);
  const collected = await page.evaluate(() => {
    const state = window.__fluidity;
    state.recording = false;
    return { commits: state.commits, frames: state.frames, longTasks: state.longTasks, rendered: state.rendered };
  });
  const after = await metrics(cdp);
  const frames = collected.frames.slice().sort((a, b) => a - b);
  const p95 = frames.length ? frames[Math.min(frames.length - 1, Math.floor(frames.length * 0.95))] : 0;
  return {
    name,
    wallMs: Date.now() - started,
    reactCommits: collected.commits,
    scriptMs: (after.ScriptDuration - before.ScriptDuration) * 1000,
    layoutMs: (after.LayoutDuration - before.LayoutDuration) * 1000,
    styleMs: (after.RecalcStyleDuration - before.RecalcStyleDuration) * 1000,
    taskMs: (after.TaskDuration - before.TaskDuration) * 1000,
    longTasks: collected.longTasks.length,
    longTaskMs: collected.longTasks.reduce((sum, value) => sum + value, 0),
    frames: frames.length,
    frameP95Ms: p95,
    // A frame over 1.5 vsyncs at 60 Hz missed at least one presentation.
    slowFrames: frames.filter((value) => value > 25).length,
    ...(attribute ? {
      rendered: Object.fromEntries(Object.entries(collected.rendered).sort((a, b) => b[1] - a[1])),
    } : {}),
  };
}

async function wheelScroll(page, distance, steps = 24) {
  const box = page.viewportSize();
  await page.mouse.move(box.width / 2, box.height / 2);
  const delta = distance / steps;
  for (let step = 0; step < steps; step += 1) {
    await page.mouse.wheel(0, delta);
    await page.waitForTimeout(16);
  }
}

async function visible(page, testId) {
  const locator = page.getByTestId(testId).filter({ visible: true }).first();
  await locator.waitFor({ state: 'visible', timeout: 30_000 });
  return locator;
}

async function preparePlusProfile(page, baseURL) {
  // A development server may compile its first bundle on this request.
  await page.goto(baseURL, { waitUntil: 'domcontentloaded', timeout: 180_000 });
  // Skip from the first step: "Commencer" opens the onboarding story, which covers Skip.
  await visible(page, 'btn.onboarding.intro.next');
  await (await visible(page, 'btn.onboarding.skip')).click();
  // A fresh web profile can land in the empty journal or in Capture.
  await goHome(page);
  await (await visible(page, 'btn.header.home.settings')).click();
  await (await visible(page, 'quick-settings.all')).click();
  await (await visible(page, 'settings-account-open-signin')).click();
  await (await visible(page, 'btn.mockProfile.plus')).click();
  await visible(page, 'screen.recording');
  await goHome(page);
}

// Capture shows either the tab bar or its own Home button, depending on the layout.
async function goHome(page) {
  const exit = page.getByTestId('tab.home').filter({ visible: true })
    .or(page.getByTestId('btn.recording.home').filter({ visible: true })).first();
  await exit.waitFor({ state: 'visible', timeout: 30_000 });
  await exit.click();
  await visible(page, 'screen.home');
}

async function openTab(page, tab, screen) {
  // A throttled return transition can take a while to show the tab bar again.
  await (await visible(page, tab)).click();
  await visible(page, screen);
}

async function scrollScreen(page, cdp, name, tab, screen) {
  await openTab(page, tab, screen);
  await page.waitForTimeout(600);
  const down = await measure(page, cdp, `${name}.scroll`, async () => {
    await wheelScroll(page, 1600);
    await wheelScroll(page, -1600);
  });
  return down;
}

function seedNights(count) {
  const today = new Date();
  const types = ['Symbolic Dream', 'Lucid Dream', 'Nightmare', 'Recurring Dream', 'Everyday Dream', 'Fantastical Dream'];
  const dreams = Array.from({ length: count }, (_, i) => {
    const id = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i, 0).getTime();
    return {
      id, title: 'Night ' + i, transcript: 'I walked through a forest.', theme: 'mystical',
      isAnalyzed: true, analyzedAt: id + 3000, analysisStatus: 'done', interpretation: 'A familiar place',
      dreamType: types[i % types.length], symbols: [], imageUrl: '', shareableQuote: '', chatHistory: [],
      emotions: [{ name: i % 2 ? 'Joy' : 'Serenity', insight: 'Light' }],
    };
  });
  localStorage.setItem('noctalia_mock_dogfood_v1:gemini_dream_journal_dreams', JSON.stringify(dreams));
}

async function measureSky(page, cdp) {
  const results = [];
  const click = async id => (await visible(page, id)).click();
  const waitForStars = () => page.waitForFunction(count =>
    document.querySelectorAll('[data-testid="trends.sky.corona"]').length === count, sky);
  results.push(await measure(page, cdp, 'trends.open', () => openTab(page, 'tab.stats', 'screen.trends')));
  await click('trends.period.all');
  await page.waitForFunction(count =>
    document.querySelector('[data-testid="trends.figure.dreams.value"]')?.textContent === String(count), sky);
  await (await visible(page, 'trends.voyage.map')).scrollIntoViewIfNeeded();
  await page.waitForTimeout(1000);
  results.push(await measure(page, cdp, 'map.open', async () => {
    await click('trends.voyage.map');
    await waitForStars();
  }));
  const replay = await visible(page, 'trends.sky.replay');
  await replay.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1200);
  results.push(await measure(page, cdp, 'map.replay', async () => {
    await replay.click();
    await page.getByLabel('Stop the replay', { exact: true }).waitFor();
    await page.getByLabel('Replay the period: watch your nights light up in order', { exact: true }).waitFor();
    await waitForStars();
  }));
  results.push(await measure(page, cdp, 'map.emotions', async () => {
    await click('trends.sky.lens.emotions');
    await visible(page, 'trends.sky.halo');
  }));
  return results;
}

async function run(browser, baseURL, index) {
  const artwork = new Set();
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: dpr,
    locale: 'en-US',
    serviceWorkers: 'block',
  });
  await context.addInitScript(() => window.localStorage.setItem('noctalia.aiConsent.v3', 'granted'));
  await context.addInitScript(instrument, attribute);
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    // A static export has no Vercel telemetry endpoints. Avoid serving the SPA as JavaScript.
    if (url.pathname.startsWith('/_vercel/')) return route.fulfill({ contentType: 'text/javascript', body: '' });
    if (url.origin === new URL(baseURL).origin) return route.continue();
    const symbol = media && url.origin === 'https://noctalia.app' && /^\/img\/(?:seo\/)?symbols[/-]/.test(url.pathname);
    if (symbol) artwork.add(url.pathname);
    if (url.hostname.endsWith('picsum.photos') || symbol) {
      return route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#eee"/></svg>',
      });
    }
    return route.abort();
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  if (resources) {
    let documents = 0;
    page.on('request', request => { if (request.resourceType() === 'document') documents++; });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuRate });
    if (mbps || latency) await cdp.send('Network.emulateNetworkConditions', {
      offline: false, latency, downloadThroughput: mbps ? mbps * 125000 : -1, uploadThroughput: -1,
    });
    const windows = [];
    async function record(name, action) {
      await cdp.send('HeapProfiler.collectGarbage');
      const before = await metrics(cdp);
      const start = performance.now();
      await action();
      const readyMs = performance.now() - start;
      const after = await metrics(cdp);
      // Include in-flight assets in the resource budget, outside the UI timer.
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await page.waitForTimeout(600);
      const sizes = await page.evaluate(() => {
        const entries = [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')]
          .filter(entry => new URL(entry.name).origin === location.origin);
        return {
          encodedBytes: entries.reduce((n, entry) => n + entry.encodedBodySize, 0),
          decodedBytes: entries.reduce((n, entry) => n + entry.decodedBodySize, 0),
          requests: entries.length,
          files: entries.map(entry => ({
            path: new URL(entry.name).pathname,
            encoded: entry.encodedBodySize,
            decoded: entry.decodedBodySize,
            start: Math.round(entry.startTime),
            end: Math.round(entry.responseEnd),
          })),
        };
      });
      if (catalog) {
        sizes.artworkFiles = [...artwork];
        sizes.artworkRequests = artwork.size;
        sizes.artworkCatalogBytes = 0;
        for (const file of artwork) {
          if (!catalog.has(file)) throw new Error('Unpriced artwork: ' + file);
          sizes.artworkCatalogBytes += catalog.get(file);
        }
      }
      await cdp.send('HeapProfiler.collectGarbage');
      windows.push({ run: index, name, readyMs, ...sizes, heapBytes: (await metrics(cdp)).JSHeapUsedSize,
        scriptMs: (after.ScriptDuration - before.ScriptDuration) * 1000 });
    }
    await record('cold', async () => {
      await page.goto(baseURL, { waitUntil: 'domcontentloaded' });
      // Locator.waitFor backs off to 500 ms polling, which can penalize a
      // faster DOMContentLoaded. Sample the painted destination every frame.
      await page.waitForFunction(() => {
        const button = document.querySelector('[data-testid="btn.onboarding.intro.next"]');
        return button?.getClientRects().length && !document.getElementById('splashCyanGlow');
      });
    });
    await (await visible(page, 'btn.onboarding.skip')).click();
    await goHome(page);
    await openTab(page, 'tab.explore', 'screen.explore');
    const dictionary = await visible(page, 'btn.explorer.symbols');
    const openDictionary = async () => {
      await dictionary.click();
      // Use the same frame cadence as startup and the full reading. Locator
      // backoff otherwise buckets similar visits into 400 and 850 ms groups.
      await page.waitForFunction(() =>
        document.querySelector('[data-testid="symbol.popular.water"]')?.getClientRects().length);
    };
    if (media) await record('throughDictionary', openDictionary);
    else await openDictionary();
    await record('throughWater', async () => {
      await (await visible(page, 'symbol.popular.water')).click();
      await page.waitForFunction(() => {
        const detail = document.querySelector('[data-testid="screen.symbolDetail"]');
        return detail?.getClientRects().length && detail.textContent.includes('You look down and see your own feet');
      });
    });
    if (documents !== 1) throw new Error('Opening a reading reloaded the app');
    await context.close();
    return windows;
  }
  if (sky) await page.addInitScript(seedNights, sky);
  await preparePlusProfile(page, baseURL);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuRate });
  if (sky) {
    const windows = await measureSky(page, cdp);
    await context.close();
    return windows.map(result => ({ run: index, nights: sky, ...result }));
  }

  const results = [];
  // Visit each tab once so the retained tabs are mounted, as after a few minutes of use.
  for (const [tab, screen] of [
    ['tab.home', 'screen.home'], ['tab.journal', 'screen.journal'],
    ['tab.stats', 'screen.trends'], ['tab.explore', 'screen.explore'],
  ]) {
    await openTab(page, tab, screen);
    await page.waitForTimeout(800);
  }
  results.push(await scrollScreen(page, cdp, 'home', 'tab.home', 'screen.home'));
  results.push(await scrollScreen(page, cdp, 'journal', 'tab.journal', 'screen.journal'));
  results.push(await scrollScreen(page, cdp, 'trends', 'tab.stats', 'screen.trends'));
  results.push(await scrollScreen(page, cdp, 'explore', 'tab.explore', 'screen.explore'));
  results.push(await measure(page, cdp, 'tabs.switch', async () => {
    for (const [tab, screen] of [
      ['tab.home', 'screen.home'], ['tab.journal', 'screen.journal'],
      ['tab.stats', 'screen.trends'], ['tab.explore', 'screen.explore'], ['tab.home', 'screen.home'],
    ]) {
      await (await visible(page, tab)).click();
      await visible(page, screen);
      await page.waitForTimeout(250);
    }
  }));
  // Resource pages opened from Explore, each with its own painted header.
  await openTab(page, 'tab.explore', 'screen.explore');
  await (await visible(page, 'btn.explorer.guides')).click();
  await page.waitForTimeout(800);
  results.push(await measure(page, cdp, 'guides.scroll', async () => {
    await wheelScroll(page, 1600);
    await wheelScroll(page, -1600);
  }));
  await page.goBack();
  await visible(page, 'screen.explore');
  await (await visible(page, 'btn.explorer.ritual')).click();
  await page.waitForTimeout(800);
  results.push(await measure(page, cdp, 'ritual.scroll', async () => {
    await wheelScroll(page, 1600);
    await wheelScroll(page, -1600);
  }));
  await page.goBack();
  await visible(page, 'screen.explore');
  // Opening a dream and returning: a stack push and pop over the retained tabs.
  await openTab(page, 'tab.journal', 'screen.journal');
  await page.waitForTimeout(600);
  results.push(await measure(page, cdp, 'detail.open-back', async () => {
    for (let visit = 0; visit < 3; visit += 1) {
      await page.getByTestId(/^dream\.item\./).filter({ visible: true }).first().click();
      await visible(page, 'screen.dreamDetail');
      await page.waitForTimeout(400);
      await (await visible(page, 'btn.navigateJournal')).click();
      await visible(page, 'screen.journal');
      await page.waitForTimeout(400);
    }
  }));
  // Typing a search in the journal, one key at a time, then clearing it. The list starts
  // at its top in every build: a return from a dream can leave it elsewhere on the web.
  await wheelScroll(page, -4000, 8);
  await page.waitForTimeout(600);
  const search = page.getByRole('textbox', { name: 'Search dreams…' }).filter({ visible: true }).first();
  results.push(await measure(page, cdp, 'journal.search', async () => {
    await search.focus();
    await search.pressSequentially('forest', { delay: 120 });
    await page.waitForTimeout(300);
    // A field that lost its focus mid-word would measure a shorter, different journey.
    const typed = await search.inputValue();
    if (typed !== 'forest') throw new Error(`journal search received "${typed}" instead of "forest"`);
    await search.fill('');
  }));
  // The symbol dictionary browsed by letter.
  await openTab(page, 'tab.explore', 'screen.explore');
  await (await visible(page, 'btn.explorer.symbols')).click();
  await visible(page, 'screen.symbolDictionary');
  await page.waitForTimeout(600);
  results.push(await measure(page, cdp, 'symbols.letters', async () => {
    await (await visible(page, 'symbol-mode-alphabetical')).click();
    for (const letter of ['B', 'D', 'M', 'S', 'W']) {
      const option = page.getByTestId(`symbol-letter-${letter}`).filter({ visible: true }).first();
      if (await option.isEnabled()) await option.click();
      await page.waitForTimeout(250);
    }
  }));
  await context.close();
  return results.map((result) => ({ run: index, ...result }));
}

function median(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

const builds = [{ name: label, root: dist, port, results: [] }];
if (baseline) builds.push({ name: label + '-baseline', root: baseline, port: 0, results: [] });
// A preinstalled Chromium can replace the version pinned by Playwright.
const browser = await chromium.launch(args.chromium ? { executablePath: args.chromium } : {});
try {
  for (const build of builds) {
    if (build.root) build.server = await serveExport(build.root, build.port, { compress: resources });
    build.url = args.url ?? `http://127.0.0.1:${build.server.address().port}/`;
    // Warm the compression cache only. Each timed visitor still gets a cold page.
    if (resources) await run(browser, build.url, 0);
  }
  for (let index = 1; index <= runs; index += 1) {
    for (const build of index % 2 ? builds : [...builds].reverse()) {
      const results = await run(browser, build.url, index);
      build.results.push(...results);
      console.log(`${build.name} ${index}/${runs}: ${results.map(result => `${result.name} ${resources ? result.encodedBytes + 'B' : result.reactCommits + 'c'} ${result.scriptMs.toFixed(0)}ms`).join(', ')}`);
    }
  }
} finally {
  await browser.close();
  for (const build of builds) build.server?.close();
}

const fields = resources ? ['readyMs', 'scriptMs', 'encodedBytes', 'decodedBytes', 'requests', 'heapBytes']
  : ['reactCommits', 'scriptMs', 'layoutMs', 'styleMs', 'taskMs', 'longTasks', 'longTaskMs', 'frames', 'frameP95Ms', 'slowFrames', 'wallMs'];
if (media) fields.push('artworkRequests', 'artworkCatalogBytes');
await mkdir(output, { recursive: true });
for (const { name: build, root, url, results } of builds) {
  const names = [...new Set(results.map(result => result.name))];
  const summary = Object.fromEntries(names.map(name => {
    const rows = results.filter(result => result.name === name);
    return [name, Object.fromEntries(fields.map(field => [field, Number(median(rows.map(row => row[field])).toFixed(1))]))];
  }));
  const file = path.join(output, `${build}.json`);
  const data = { label: build, source: root ?? url, chromium: browser.version(), runs, cpuRate, mbps, latency, media, dpr, viewport: '390x844', summary, runsDetail: results };
  await writeFile(file, `${JSON.stringify(data, null, 2)}\n`);
  console.table(summary);
  console.log(`Saved ${file}`);
}
