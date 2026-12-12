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
    // The first screen and locale chunks load after the entry script runs.
    '_expo/static/js/web/{onboarding,OnboardingFeatureSheet,??}-*.js',
    'assets/assets/fonts/MaterialIconsSubset.*.ttf',
    'assets/assets/images/onboarding-reverie-background.*.webp',
  ];
}

if (require.main === module) {
  const output = process.argv[2] || 'dist';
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
}

module.exports = { readingVersion, writeReadings, preloadStartupFiles, startupCachePatterns };
