const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { writeReadings, readingVersion, preloadStartupFiles, startupCachePatterns, checkDreamerWebPrivacy } = require('./export-web');
const { scriptCompression, visited, publicFile } = require('./lib/web-cache');

it('registers the generated Dreamer worker on load and leaves online startup usable when registration fails', async () => {
  const output = fs.mkdtempSync(path.join(os.tmpdir(), 'noctalia-worker-'));
  try {
    const scripts = path.join(output, '_expo/static/js/web');
    fs.mkdirSync(scripts, { recursive: true });
    fs.writeFileSync(path.join(scripts, '__common-123.js'), '/* shared */');
    fs.writeFileSync(path.join(scripts, 'recording-456.js'), '/* recording */');
    for (const file of [
      'manifest.json', 'favicon.ico', 'assets/assets/fonts/MaterialIconsSubset.123.ttf',
      'assets/assets/images/dreamer/journal-v1.123.webp', 'assets/assets/images/journal-paper.123.webp',
      'assets/assets/images/onboarding-reverie-background.123.webp',
    ]) {
      fs.mkdirSync(path.join(output, path.dirname(file)), { recursive: true });
      fs.writeFileSync(path.join(output, file), '{}');
    }
    const index = path.join(output, 'index.html');
    fs.writeFileSync(index, '<head></head><body><script src="/_expo/static/js/web/__common-123.js"></script></body>');
    // Run the real bundler outside Jest's JS realm.
    require('node:child_process').execFileSync(process.execPath, [
      '-e', 'require(process.argv[1]).writeWebWorker(process.argv[2], true)', require.resolve('./export-web'), output,
    ]);
    const html = fs.readFileSync(index, 'utf8');
    expect(html).toContain('<link rel="manifest" href="/manifest.json">');
    const inline = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g));
    expect(inline).toHaveLength(1);
    const addEventListener = jest.fn();
    const register = jest.fn().mockRejectedValue(new Error('blocked'));
    const run = (isSecureContext, navigator) => require('node:vm').runInNewContext(inline[0][1], {
      window: { isSecureContext, addEventListener }, navigator, console: { warn: jest.fn() },
    });
    run(false, { serviceWorker: { register } });
    run(true, {});
    expect(addEventListener).not.toHaveBeenCalled();
    run(true, { serviceWorker: { register } });
    expect(addEventListener).toHaveBeenCalledWith('load', expect.any(Function), { once: true });
    expect(register).not.toHaveBeenCalled();
    await addEventListener.mock.calls[0][1]();
    expect(register).toHaveBeenCalledWith('/sw.js');
  } finally {
    fs.rmSync(output, { recursive: true, force: true });
  }
});

it('keeps Vercel route tracking out of the web entry point and lazy chunks', () => {
  const output = fs.mkdtempSync(path.join(os.tmpdir(), 'noctalia-privacy-'));
  try {
    const index = path.join(output, 'index.html');
    const chunks = path.join(output, '_expo/static/js/web');
    fs.mkdirSync(chunks, { recursive: true });
    const layout = path.join(chunks, '_layout-123.js');
    fs.writeFileSync(index, '<script src="/_vercel/insights/script.js"></script>');
    expect(() => checkDreamerWebPrivacy(output)).toThrow(/index\.html/);
    fs.writeFileSync(index, '<script src="/_expo/static/js/web/_layout-123.js"></script>');
    for (const src of ['/_vercel/speed-insights/script.js', '@vercel/analytics', '@vercel/speed-insights',
      'https://va.vercel-scripts.com/v1/script.js']) {
      fs.writeFileSync(layout, JSON.stringify(src));
      expect(() => checkDreamerWebPrivacy(output)).toThrow(/_layout-123\.js/);
    }
    fs.writeFileSync(layout, 'const route = "/symbol-detail/example";');
    expect(() => checkDreamerWebPrivacy(output)).not.toThrow();
    fs.writeFileSync(path.join(output, 'sw.js'), 'importScripts("/_vercel/insights/script.js")');
    expect(() => checkDreamerWebPrivacy(output)).toThrow(/sw\.js/);
  } finally {
    fs.rmSync(output, { recursive: true, force: true });
  }
});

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

it('precaches the first capture and its destinations without pulling in the dictionary or other routes', () => {
  const js = '_expo/static/js/web/';
  const css = '_expo/static/css/global-df1.css';
  const font = 'assets/assets/fonts/web/Outfit_400Regular.abcdef.woff2';
  const patterns = startupCachePatterns([
    '<link rel="preload" href="/' + css + '"><link rel="stylesheet" href="/' + css + '">',
    '<link rel="preload" href="/' + font + '"><link rel="preload" href="/' + js + '_layout-123.js">',
    '<script src="/' + js + '__common-dc9.js"></script><script src="/' + js + 'index-6a1.js"></script>',
    '<script src="https://example.invalid/ignore.js"></script>',
  ].join(''), file => {
    expect(file).toBe(js + 'index-6a1.js');
    return '{"paths":{"100":"/' + js + 'index-aaa.js","101":"/' + js + 'settings-123.js"}}';
  });
  expect(patterns.filter(name => name === css)).toHaveLength(1);
  const matches = name => patterns.some(pattern => path.matchesGlob(name, pattern));
  for (const name of [
    'index.html', font, js + '__common-dc9.js', js + 'index-6a1.js', js + '_layout-123.js', js + 'index-aaa.js',
    js + 'onboarding-aaa.js', js + 'OnboardingFeatureSheet-ccc.js', js + 'fr-351.js', js + 'recording-12.js',
    'assets/assets/images/dreamer/journal-light-v1.23.webp', 'assets/assets/images/dream-seal-pen.44.webp',
    'assets/assets/images/dreamer/capture-light-v1.23.webp', 'assets/assets/images/dreamer/reverie-light-v1.23.webp',
    'assets/assets/images/onboarding-capture-background.abcd.webp',
    'assets/assets/mobile/journal-wash.123.webp', 'assets/assets/mobile/dreamer/capture-light-v1.23.webp',
    'assets/assets/mobile/dream-seal-book.123.webp', 'assets/assets/mobile/onboarding-capture-background.abcd.webp',
    'assets/assets/images/journal-paper.34.webp', 'assets/assets/images/journal-first-page.23.webp',
    'assets/assets/fonts/MaterialIconsSubset.4321.ttf', 'assets/assets/images/onboarding-reverie-background.abcd.webp',
  ]) expect(matches(name)).toBe(true);
  for (const name of [
    js + 'index-444.js', js + 'settings-123.js', js + 'symbol-dictionary-2.js', 'assets/data/app/symbol-content/de.33.txt',
    'assets/assets/mobile/dreamer/astral-light-v1.23.webp',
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
    const rule = visited.find(entry => entry.cacheName === 'symbol-readings');
    expect(rule.path.test('/symbol-readings/' + version + '/fr/water.json')).toBe(true);
    expect(rule.maxEntries).toBeLessThanOrEqual(240);
    for (const entry of visited) {
      expect(entry.path.test('/api/dreams')).toBe(false);
      expect(entry.path.test('/assets/account.json')).toBe(false);
    }
  } finally {
    fs.rmSync(output, { recursive: true, force: true });
  }
});

it('only grants a long browser lifetime to versioned public files and keeps SPA fallbacks out of those URLs', () => {
  const { headers, rewrites } = require('../vercel.json');
  const immutable = headers.filter(rule => rule.headers.some(header =>
    header.key === 'Cache-Control' && header.value === 'public, max-age=31536000, immutable'));
  // These rules use only literal prefixes and parenthesized regular expressions.
  const matches = (rule, file) => new RegExp('^' + rule.source + '$').test(file);
  const cached = file => immutable.some(rule => matches(rule, file));
  const navigates = file => rewrites.some(rule => rule.destination === '/index.html' && matches(rule, file));
  const hash = 'a4'.repeat(16);
  for (const file of [
    '/_expo/static/js/web/[id]-' + hash + '.js', '/_expo/static/css/global-' + hash + '.css',
    '/assets/assets/fonts/web/Outfit_400Regular.' + hash + '.woff2', '/assets/assets/images/banner.' + hash + '.webp',
    '/assets/router/close.' + hash + '@2x.png', '/assets/data/app/symbol-content/en.' + hash + '.txt',
    '/symbol-readings/' + hash.slice(0, 16) + '/fr/water.json',
  ]) {
    expect(cached(file)).toBe(true);
    expect(navigates(file)).toBe(false);
    expect(visited.some(rule => rule.path.test(file))).toBe(true);
  }
  for (const file of ['/', '/index.html', '/journal/42', '/symbol-detail/water', '/recording', '/auth/callback']) {
    expect(cached(file)).toBe(false);
    expect(navigates(file)).toBe(true);
  }
  for (const file of ['/assets/logo.png', '/_expo/static/main.js', '/symbol-readings/fr/water.json', '/sw.js',
    '/api/dreams', '/api/dreams/' + hash + '.json', '/manifest.json']) {
    expect(cached(file)).toBe(false);
  }
});

it('stores compressed scripts and restores the original MIME type and bytes, including non-ASCII text', async () => {
  const request = new Request('https://example.invalid/_expo/static/js/web/index.js');
  const text = 'const title = "Rêve";\n'.repeat(1000);
  const type = 'text/javascript; charset=utf-8';
  const response = new Response(text, {
    headers: { 'content-type': type, 'content-encoding': 'br', 'content-length': '123' },
  });
  const encoded = await scriptCompression.cacheWillUpdate({ request, response });
  expect(encoded.headers.get('content-type')).toBe('application/gzip');
  expect(encoded.headers.has('content-length')).toBe(false);
  expect(encoded.headers.has('content-encoding')).toBe(false);
  expect((await encoded.clone().arrayBuffer()).byteLength).toBeLessThan(text.length / 2);
  const decoded = await scriptCompression.cachedResponseWillBeUsed({ cachedResponse: encoded });
  expect(decoded.headers.get('content-type')).toBe(type);
  expect(decoded.headers.has('x-noctalia-script')).toBe(false);
  expect(await decoded.text()).toBe(text);
});

it('keeps scripts usable when a browser lacks streaming compression', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'CompressionStream');
  const request = new Request('https://example.invalid/_expo/static/js/web/index.js');
  const response = new Response('window.loaded=true', { headers: { 'content-type': 'application/javascript' } });
  try {
    Object.defineProperty(globalThis, 'CompressionStream', { value: undefined, configurable: true });
    expect(await scriptCompression.cacheWillUpdate({ request, response })).toBe(response);
    expect(await response.text()).toBe('window.loaded=true');
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'CompressionStream', descriptor);
    else delete globalThis.CompressionStream;
  }
});

it('accepts plain cached files and refuses to store error pages as scripts or readings', async () => {
  const request = new Request('https://example.invalid/_expo/static/js/web/index.js');
  const plain = new Response('window.loaded=true', { headers: { 'content-type': 'application/javascript' } });
  expect(await scriptCompression.cachedResponseWillBeUsed({ cachedResponse: plain })).toBe(plain);
  expect(await scriptCompression.cachedResponseWillBeUsed({})).toBeUndefined();
  for (const response of [
    new Response('unavailable', { status: 503 }),
    new Response('<html>', { headers: { 'content-type': 'text/html; charset=utf-8' } }),
  ]) {
    expect(await scriptCompression.cacheWillUpdate({ request, response })).toBeNull();
    expect(await publicFile.cacheWillUpdate({ response })).toBeNull();
  }
});
