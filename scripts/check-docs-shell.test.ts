const fs = require('fs');
const os = require('os');
const path = require('path');

describe('docs shell check', () => {
  function writeFile(root: string, relativePath: string, html: string) {
    const filePath = path.join(root, relativePath);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, html, 'utf8');
    return filePath;
  }

  it('rejects crawlable image fragments, missing paintings and inline GA configuration', () => {
    const { auditDocsShell } = require('./check-docs-shell');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-shell-'));
    const surfaces = ['hero-', '/img/symbols/example/hero-', 'missing-'].map((match, index) => ({
      name: `painting-${index}`, scenes: { landscape: { match } },
    }));
    writeFile(root, 'en/symbols/example.html', `
      <img src="/img/symbols/example/hero-480.webp">
      <script type="application/json" id="symbol-living-config">${JSON.stringify({ surfaces })}</script>
      <script>gtag('config', 'G-EXAMPLE');</script>`);
    const errors = auditDocsShell(root).errors.join('\n');
    expect(errors).not.toContain('painting-0');
    expect(errors).toContain('invalid animation filename prefix on painting-1');
    expect(errors).toContain('invalid animation filename prefix on painting-2');
    expect(errors).toContain('Google Analytics must not load before analytics consent');
  });

  it('checks that a relief page names its hero files and ships every map it reads', () => {
    const { auditDocsShell } = require('./check-docs-shell');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-shell-'));
    const living = { surfaces: [{ name: 'hero', scenes: { landscape: { match: 'hero-' } } }] };
    const map = (name: string) => `/js/symbol-relief/maps/${name}?v=0123456789ab`;
    const relief = {
      views: {
        landscape: { match: 'hero-', depth: map('example-hero.avif'), back: map('example-hero-back.avif'), mask: map('example-hero-matter.avif'), zones: [{ kind: 'water' }] },
        portrait: { match: 'portrait-', depth: map('example-portrait.png'), back: '/img/elsewhere.webp', zones: [{ kind: 'mist' }] },
      },
      scenes: [{ surface: 'scene-one-expanded', depth: map('example-scene-one.png') }],
    };
    for (const name of ['example-hero.avif', 'example-hero-back.avif', 'example-hero-matter.avif', 'example-portrait.png']) writeFile(root, `js/symbol-relief/maps/${name}`, '');
    writeFile(root, 'en/symbols/example.html', `
      <img src="/img/symbols/example/hero-480.webp">
      <script type="application/json" id="symbol-living-config">${JSON.stringify(living)}</script>
      <script type="application/json" id="symbol-relief-config">${JSON.stringify(relief)}</script>`);
    writeFile(root, 'en/symbols/alone.html', `
      <script type="application/json" id="symbol-relief-config">${JSON.stringify({ views: {}, scenes: [] })}</script>`);
    const errors = auditDocsShell(root).errors.join('\n');
    expect(errors).not.toContain('invalid relief filename prefix on landscape');
    expect(errors).toContain('invalid relief filename prefix on portrait');
    expect(errors).not.toContain('example-hero');
    expect(errors).not.toContain('relief matter without a mask on landscape');
    expect(errors).toContain('relief matter without a mask on portrait');
    expect(errors).toContain('missing relief map /img/elsewhere.webp');
    expect(errors).toContain('missing relief map /js/symbol-relief/maps/example-scene-one.png?v=0123456789ab');
    expect(errors).toContain('symbol-relief-config without symbol-living-config');
  });

  it('fails indexable pages that bypass the shared shell', () => {
    const { auditDocsShell } = require('./check-docs-shell');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-shell-'));

    writeFile(root, 'it/simboli/animali.html', `<!doctype html>
<html><head><title>Legacy</title></head>
<body>
  <nav id="navbar" class="fixed w-full z-50 top-0 left-0 px-4 md:px-6 py-4 md:py-6 transition-all duration-300"></nav>
  <main></main>
  <footer class="pb-10 pt-20"></footer>
  <script src="/js/language-dropdown.js" defer></script>
</body></html>`);

    const result = auditDocsShell(root);

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('it/simboli/animali.html');
    expect(result.errors.join('\n')).toContain('missing .site-footer');
    expect(result.errors.join('\n')).toContain('missing /js/mobile-menu.js');
    expect(result.errors.join('\n')).toContain('legacy navbar classes');
  });

  it('accepts shared-shell pages and ignores non-indexable utility pages', () => {
    const { auditDocsShell } = require('./check-docs-shell');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-shell-'));

    writeFile(root, 'it/termini.html', `<!doctype html>
<html><head><title>Terms</title>
  <script src="https://analytics.ahrefs.com/analytics.js" data-key="qDwc7i0RM0aLBY/cZLkOxA" async></script>
</head>
<body>
  <nav id="navbar" class="fixed w-full z-50 top-0 left-0 transition-all duration-300 py-5 noctalia-premium-nav"></nav>
  <main></main>
  <footer class="site-footer pb-10 pt-20"></footer>
  <script src="/js/site-shell.js" defer></script>
  <script src="/js/language-dropdown.js" defer></script>
  <script src="/js/mobile-menu.js" defer></script>
</body></html>`);
    writeFile(root, '404.html', '<!doctype html><html><body>Not found</body></html>');
    writeFile(root, 'auth/callback/index.html', '<!doctype html><html><body>Callback</body></html>');
    writeFile(root, 'templates/symbol-page.html', '<!doctype html><html><body>Template</body></html>');

    const result = auditDocsShell(root);

    expect(result).toEqual({ ok: true, checked: 1, errors: [] });
  });

  it('rejects an Ahrefs tracker with an unexpected site key', () => {
    const { auditDocsShell } = require('./check-docs-shell');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-shell-'));

    writeFile(root, 'en/about.html', `<!doctype html>
<html><head><title>About</title>
  <script src="https://analytics.ahrefs.com/analytics.js" data-key="wrong" async></script>
</head>
<body>
  <nav id="navbar"></nav>
  <main></main>
  <footer class="site-footer"></footer>
  <script src="/js/site-shell.js" defer></script>
  <script src="/js/language-dropdown.js" defer></script>
  <script src="/js/mobile-menu.js" defer></script>
</body></html>`);

    const result = auditDocsShell(root);

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('invalid Ahrefs Web Analytics data-key');
  });

  it('rejects duplicate shell loaders and unconditional Clarity tracking', () => {
    const { auditDocsShell } = require('./check-docs-shell');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-shell-'));

    writeFile(root, 'fr/index.html', `<!doctype html>
<html><head><title>Accueil</title>
  <script src="https://analytics.ahrefs.com/analytics.js" data-key="qDwc7i0RM0aLBY/cZLkOxA" async></script>
  <script src="https://www.clarity.ms/tag/xnb1iax99j" async></script>
</head>
<body>
  <nav id="navbar"></nav>
  <main></main>
  <footer class="site-footer"></footer>
  <script src="/js/site-shell.js" defer></script>
  <script src="/js/site-shell.js?v=123" defer></script>
  <script src="/js/language-dropdown.js" defer></script>
  <script src="/js/mobile-menu.js" defer></script>
</body></html>`);

    const result = auditDocsShell(root);

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('duplicate /js/site-shell.js');
    expect(result.errors.join('\n')).toContain(
      'Clarity must not load before analytics consent'
    );
  });
});
