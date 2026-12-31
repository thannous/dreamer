// Expo copies the small dictionary index into the reader. Ship the long
// readings as immutable, same-origin files instead of compiling them into JS.
'use strict';

const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

function readingVersion(data) {
  return createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0, 16);
}

// Dreamer routes can contain private journal and symbol identifiers. Check the
// actual export, including lazy routes and scripts injected outside React.
function checkDreamerWebPrivacy(output) {
  const tracker = /@vercel\/(?:analytics|speed-insights)|\/_vercel\/(?:speed-)?insights\b|va\.vercel-scripts\.com/i;
  for (const file of fs.readdirSync(output, { recursive: true })) {
    if (!/\.(?:html|m?js)$/i.test(file)) continue;
    if (tracker.test(fs.readFileSync(path.join(output, file), 'utf8'))) {
      throw new Error(`Unexpected Vercel tracking script in Dreamer web export: ${file}`);
    }
  }
}

function writeReadings(output, data) {
  const root = path.join(output, 'symbol-readings', readingVersion(data));
  const directories = new Set();
  for (const [id, locales] of Object.entries(data)) {
    for (const [language, reading] of Object.entries(locales)) {
      if (!/^[a-z0-9-]+$/.test(id) || !/^[a-z]{2}$/.test(language)) throw new Error('Invalid reading path');
      const directory = path.join(root, language);
      if (!directories.has(directory)) {
        fs.mkdirSync(directory, { recursive: true });
        directories.add(directory);
      }
      fs.writeFileSync(path.join(directory, id + '.json'), JSON.stringify(reading));
    }
  }
}

// Expo discovers the root layouts only after executing the entry bundle,
// and the layouts in turn wait for all the text faces before drawing.
function preloadStartupFiles(output) {
  const fonts = 'assets/assets/fonts/web';
  const scripts = '_expo/static/js/web';
  const files = (folder, pattern) => {
    const directory = path.join(output, folder);
    return fs.existsSync(directory) ? fs.readdirSync(directory).filter(name => pattern.test(name)) : [];
  };
  const links = [
    ...files(scripts, /^_layout-[a-f0-9]+\.js$/).map(name =>
      `<link rel="preload" href="/${scripts}/${name}" as="script" fetchpriority="low">`),
    ...files(fonts, /^[\w.-]+\.woff2$/).map(name =>
      `<link rel="preload" href="/${fonts}/${name}" as="font" type="font/woff2" crossorigin fetchpriority="low">`),
  ];
  const index = path.join(output, 'index.html');
  const html = fs.readFileSync(index, 'utf8');
  fs.writeFileSync(index, html.replace('</head>', links.join('\n') + '</head>'));
}

// Include Expo's exact entry scripts, styles and preloads. Matching every
// index-*.js would also cache unrelated route bundles with the same basename.
function startupCachePatterns(html, readEntry = () => '') {
  const links = html.matchAll(/\b(?:src|href)="\/((?:_expo\/static|assets)\/[\w./-]+\.(?:js|css|woff2))"/g);
  const startup = new Set(Array.from(links, match => match[1]));
  // The tabs home now loads lazily. Only follow index chunks referenced by
  // the entry bundle, not other index files such as the dictionary reader.
  for (const file of [...startup]) {
    if (!/^_expo\/static\/js\/web\/index-[a-f0-9]+\.js$/.test(file)) continue;
    for (const [chunk] of readEntry(file).matchAll(/_expo\/static\/js\/web\/index-[a-f0-9]+\.js\b/g)) startup.add(chunk);
  }
  return [
    'index.html', 'manifest.json', 'favicon.ico',
    ...startup,
    // Intro, returning users' capture screen and locales load after the entry script runs.
    '_expo/static/js/web/{onboarding,OnboardingFeatureSheet,recording,??}-*.js',
    'assets/assets/fonts/MaterialIconsSubset.*.ttf',
    // The first guest capture can be saved and reopened while disconnected.
    'assets/assets/{images,mobile}/dreamer/{journal*,capture-light,reverie-light}-v1.*.webp',
    'assets/assets/{images,mobile}/{journal-first-page,journal-paper,journal-wash,dream-seal-*}.*.webp',
    'assets/assets/{images,mobile}/onboarding-*-background.*.webp',
  ];
}

async function writeWebWorker(output, dreamer) {
  const { generateSW, getManifest } = require('workbox-build');
  const swDest = path.join(output, 'sw.js');
  if (!dreamer) return generateSW({ ...require('../workbox-config'), globDirectory: output, swDest });

  // Expo's single-page export skips +html.tsx. Only bootstrap a real Dreamer
  // worker, never the placeholder shipped in public/ for other exports.
  const index = path.join(output, 'index.html');
  const source = fs.readFileSync(index, 'utf8');
  if (!source.includes('</head>')) throw new Error('Missing Dreamer web entry point head');
  const html = source.replace('</head>', `<link rel="manifest" href="/manifest.json">
<script>
if (window.isSecureContext && 'serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      await navigator.serviceWorker.register('/sw.js');
    } catch {
      console.warn('Offline startup unavailable');
    }
  }, { once: true });
}
</script>
</head>`);
  // Workbox must hash the final HTML so an installed worker updates its shell.
  fs.writeFileSync(index, html);
  const { manifestEntries, count, size, warnings } = await getManifest({
    globDirectory: output,
    globPatterns: startupCachePatterns(html, file => fs.readFileSync(path.join(output, file), 'utf8')),
    // Workbox's 2 MiB default silently drops the shared startup chunk.
    maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
  });
  const scripts = manifestEntries.filter(entry => entry.url.endsWith('.js'));
  if (warnings.length || !scripts.some(entry => entry.url.includes('/__common-')) ||
      !scripts.some(entry => entry.url.includes('/recording-'))) {
    throw new Error(['Incomplete Dreamer offline startup', ...warnings].join('\n'));
  }
  // An older worker must never serve the encoded cache entry as plain JS.
  for (const script of scripts) script.revision = 'gzip-v1-' + script.revision;
  await require('esbuild').build({
    entryPoints: [path.join(__dirname, 'web-worker.mjs')],
    outfile: swDest,
    bundle: true,
    minify: true,
    legalComments: 'inline',
    define: { 'self.__WB_MANIFEST': JSON.stringify(manifestEntries), 'process.env.NODE_ENV': '"production"' },
  });
  return { count, size, warnings };
}

if (require.main === module) {
  const [output = 'dist'] = process.argv.slice(2).filter(arg => arg !== '--worker');
  const data = process.env.NOCTALIA_APP_VARIANT === 'lucid' ? null : require('../data/app/dream-symbols-extended.json');
  execFileSync(process.execPath, [
    require.resolve('expo/bin/cli'), 'export', '-p', 'web', '--output-dir', output,
  ], {
    stdio: 'inherit',
    env: data ? { ...process.env, EXPO_PUBLIC_SYMBOL_READINGS_VERSION: readingVersion(data) } : process.env,
  });
  if (data) {
    writeReadings(output, data);
    preloadStartupFiles(output);
  }
  if (process.argv.includes('--worker')) {
    writeWebWorker(output, Boolean(data)).then(({ count, size, warnings }) => {
      if (data) checkDreamerWebPrivacy(output);
      for (const warning of warnings) console.warn(warning);
      console.log('Offline startup:', count, 'files,', size, 'uncompressed bytes');
    }).catch(error => {
      console.error(error);
      process.exitCode = 1;
    });
  } else if (data) {
    checkDreamerWebPrivacy(output);
  }
}

module.exports = { readingVersion, writeReadings, preloadStartupFiles, startupCachePatterns, writeWebWorker, checkDreamerWebPrivacy };
