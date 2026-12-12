const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { writeReadings, readingVersion, preloadStartupFiles, startupCachePatterns } = require('./export-web');
const workbox = require('../workbox-config');

it('provides a smaller web encoding for each native text face and preloads only startup assets', () => {
  const output = fs.mkdtempSync(path.join(os.tmpdir(), 'noctalia-startup-'));
  try {
    const root = path.join(__dirname, '..');
    const manifest = fs.readFileSync(path.join(root, 'shared/design/appFonts.ts'), 'utf8');
    const faces = Array.from(manifest.matchAll(/fonts\/(\w+)\.ttf/g), match => match[1]);
    expect(faces).toHaveLength(11);
    const fonts = path.join(output, 'assets/assets/fonts/web');
    const scripts = path.join(output, '_expo/static/js/web');
    const index = path.join(output, 'index.html');
    fs.writeFileSync(index, '<head></head><body>app</body>');
    preloadStartupFiles(output);
    expect(fs.readFileSync(index, 'utf8')).toBe('<head></head><body>app</body>');
    fs.mkdirSync(fonts, { recursive: true });
    fs.mkdirSync(scripts, { recursive: true });
    for (const face of faces) {
      const web = fs.readFileSync(path.join(root, 'assets/fonts/web', face + '.woff2'));
      expect(web.toString('ascii', 0, 4)).toBe('wOF2');
      expect(web.length).toBeLessThan(fs.statSync(path.join(root, 'assets/fonts', face + '.ttf')).size);
      fs.writeFileSync(path.join(fonts, face + '.1234.woff2'), web);
    }
    for (const name of ['_layout-abcd.js', 'journal-abcd.js', '_layout-abcd.js.map']) {
      fs.writeFileSync(path.join(scripts, name), '');
    }
    preloadStartupFiles(output);
    const html = fs.readFileSync(index, 'utf8');
    expect(html.match(/as="font" type="font\/woff2" crossorigin/g)).toHaveLength(faces.length);
    expect(html).toContain('_layout-abcd.js" as="script"');
    expect(html).not.toMatch(/\.map|journal/);
    expect(html).toContain('</head><body>app</body>');
  } finally {
    fs.rmSync(output, { recursive: true, force: true });
  }
});

it('precaches the entry scripts and first screen without pulling in the other routes or translations', () => {
  const js = '_expo/static/js/web/';
  const css = '_expo/static/css/global-df1.css';
  const font = 'assets/assets/fonts/web/Outfit_400Regular.abcdef.woff2';
  const patterns = startupCachePatterns([
    '<link rel="preload" href="/' + css + '"><link rel="stylesheet" href="/' + css + '">',
    '<link rel="preload" href="/' + font + '"><link rel="preload" href="/' + js + '_layout-123.js">',
    '<script src="/' + js + '__common-dc9.js"></script><script src="/' + js + 'index-6a1.js"></script>',
    '<script src="https://example.invalid/ignore.js"></script>',
  ].join(''));
  expect(patterns.filter(name => name === css)).toHaveLength(1);
  const matches = name => patterns.some(pattern => path.matchesGlob(name, pattern));
  for (const name of [
    'index.html', font, js + '__common-dc9.js', js + 'index-6a1.js', js + '_layout-123.js',
    js + 'onboarding-aaa.js', js + 'OnboardingFeatureSheet-ccc.js', js + 'fr-351.js',
    'assets/assets/fonts/MaterialIconsSubset.4321.ttf', 'assets/assets/images/onboarding-reverie-background.abcd.webp',
  ]) expect(matches(name)).toBe(true);
  for (const name of [
    js + 'index-444.js', js + 'symbol-dictionary-2.js', 'assets/data/app/symbol-content/de.33.txt',
    'symbol-readings/abcdef/en/water.json', 'https://example.invalid/ignore.js',
  ]) expect(matches(name)).toBe(false);
});

it('exports every dictionary reading separately, with bounded on-demand offline caching', () => {
  const output = fs.mkdtempSync(path.join(os.tmpdir(), 'noctalia-readings-'));
  try {
    const data = require('../data/app/dream-symbols-extended.json');
    const version = readingVersion(data);
    writeReadings(output, data);
    let count = 0;
    for (const [id, locales] of Object.entries(data)) {
      for (const [language, reading] of Object.entries(locales)) {
        const file = path.join(output, 'symbol-readings', version, language, id + '.json');
        const body = fs.readFileSync(file, 'utf8');
        expect(JSON.parse(body)).toEqual(reading);
        expect(Buffer.byteLength(body)).toBeLessThan(16 * 1024);
        count++;
      }
    }
    expect(count).toBe(6 * require('../data/app/dream-symbols.json').symbols.length);
    expect(readingVersion({ ...data, water: {} })).not.toBe(version);
    expect(workbox.globIgnores).toContain('symbol-readings/**');
    const rule = workbox.runtimeCaching[0];
    expect(rule.urlPattern.test('/symbol-readings/' + version + '/fr/water.json')).toBe(true);
    expect(rule.urlPattern.test('/api/dreams')).toBe(false);
    expect(rule.handler).toBe('CacheFirst');
    expect(rule.options.expiration.maxEntries).toBeLessThanOrEqual(240);
  } finally {
    fs.rmSync(output, { recursive: true, force: true });
  }
});
