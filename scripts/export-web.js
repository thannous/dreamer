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
function startupCachePatterns(html) {
  const links = html.matchAll(/\b(?:src|href)="\/((?:_expo\/static|assets)\/[\w./-]+\.(?:js|css|woff2))"/g);
  return [
    'index.html', 'manifest.json', 'favicon.ico',
    ...new Set(Array.from(links, match => match[1])),
    // Intro, returning users' capture screen and locales load after the entry script runs.
    '_expo/static/js/web/{onboarding,OnboardingFeatureSheet,recording,??}-*.js',
    'assets/assets/fonts/MaterialIconsSubset.*.ttf',
    // The first guest capture can be saved and reopened while disconnected.
    'assets/assets/images/dreamer/journal*-v1.*.webp',
    'assets/assets/images/{journal-first-page,journal-paper,dream-seal-*}.*.webp',
    'assets/assets/images/onboarding-*-background.*.webp',
  ];
}

async function writeWebWorker(output, dreamer) {
  const { generateSW, getManifest } = require('workbox-build');
  const swDest = path.join(output, 'sw.js');
  if (!dreamer) return generateSW({ ...require('../workbox-config'), globDirectory: output, swDest });

  const html = fs.readFileSync(path.join(output, 'index.html'), 'utf8');
  const { manifestEntries, count, size, warnings } = await getManifest({
    globDirectory: output,
    globPatterns: startupCachePatterns(html),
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
