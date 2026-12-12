const fs = require('fs');
const os = require('os');
const path = require('path');

const { publicUrl, readMedia } = require('./lib/site-media');
const media = readMedia(path.resolve(__dirname, '..'));
const heroUrl = publicUrl(media, 'img/hero/noctalia-observatory-bg.webp');

const { checkBlogIndexImages, checkBlogPremiumHeroCss } = require('./check-web-performance-contract');

describe('web performance contract', () => {
  let tmpRoot;

  beforeEach(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'web-performance-contract-'));
  });

  afterEach(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  describe('blog covers', () => {
    const cdn = publicUrl(media, 'img/blog/night-800w.webp');
    const card = (href, src, featured = false) => `
      <article class="panel ${featured ? 'blog-carousel-card' : 'article-card'}">
        <a href="${href}"><picture>
          <source type="image/avif" srcset="${src.replace('.webp', '.avif')} 800w" sizes="50vw">
          <img src="/fallback.webp" srcset="/small.webp 480w, ${src} 800w, /large.webp 1200w"
            sizes="50vw" width="800" height="450" loading="${featured ? 'eager' : 'lazy'}"
            ${featured ? 'fetchpriority="high"' : ''}>
        </picture></a>
      </article>`;
    const first = card('nuit', cdn, true);
    const second = card('matin', '../../morning.webp');
    const check = (html) => checkBlogIndexImages(html, 'fr', tmpRoot);

    beforeEach(() => {
      fs.mkdirSync(path.join(tmpRoot, 'img/blog'), { recursive: true });
      for (const format of ['webp', 'avif']) {
        fs.writeFileSync(path.join(tmpRoot, `img/blog/night-800w.${format}`), 'night-' + format);
        fs.writeFileSync(path.join(tmpRoot, `alias.${format}`), 'night-' + format);
        fs.writeFileSync(path.join(tmpRoot, `morning.${format}`), 'morning-' + format);
      }
    });

    it('matches a repeated destination across carousel and grid, ignoring unrelated images', () => {
      const repeated = card('/fr/blog/nuit.html#section', '/alias.webp?v=2');
      expect(check('<img src="/logo.svg">' + first + repeated + second)).toEqual([]);
    });

    it.each(['avif', 'webp'])('detects an alias or inconsistent cover in %s alone', (format) => {
      const duplicate = second.replace(`morning.${format}`, `alias.${format}`);
      expect(check(first + duplicate)).toEqual([expect.stringContaining('shares its cover')]);
      const changed = card('nuit', '/alias.webp').replace(`alias.${format}`, `morning.${format}`);
      expect(check(first + changed)).toEqual([expect.stringContaining('inconsistent covers')]);
    });

    it.each([
      ['width="800"', '', 'dimensions'],
      ['sizes="50vw"', '', 'responsive'],
      ['800w,', '600w,', 'responsive'],
      ['image/avif', 'image/png', 'responsive avif'],
      ['morning.avif', 'missing.avif', 'no local'],
      ['morning.webp', 'missing.webp', 'no local'],
      ['loading="lazy"', 'loading="eager"', 'lazy'],
      ['loading="lazy"', 'loading="lazy" fetchpriority="high"', 'lazy'],
    ])('enforces %s on cards outside the blog image folder', (before, after, issue) => {
      expect(check(first + second.replace(before, after))).toEqual([expect.stringContaining(issue)]);
    });

    it('requires a first high-priority cover and detects a missing image inside a picture', () => {
      expect(check(second)).toEqual([expect.stringContaining('high-priority')]);
      expect(check(first.replace(/<img[^>]+>/, ''))).toEqual([expect.stringContaining('one cover image')]);
      expect(check('')).toEqual([expect.stringContaining('no blog cards')]);
    });
  });

  it.each(["'", '"', ''])('accepts the optimized WebP background on blog indexes with %j quotes', (quote) => {
    const cssPath = path.join(tmpRoot, 'blog-premium.css');
    fs.writeFileSync(
      cssPath,
      `.blog-premium::before { background-image: url(${quote}${heroUrl}${quote}); }`,
      'utf8'
    );

    expect(checkBlogPremiumHeroCss(cssPath)).toEqual([]);
  });

  it('rejects a legacy WebP alias in generated CSS', () => {
    const cssPath = path.join(tmpRoot, 'blog-premium.css');
    fs.writeFileSync(cssPath, ".blog-premium::before { background-image: url('/img/hero/noctalia-observatory-bg.webp'); }", 'utf8');

    expect(checkBlogPremiumHeroCss(cssPath)).toEqual([
      '[blog index LCP] blog-premium.css must use the optimized WebP hero',
    ]);
  });

  it('rejects the 1.8 MB PNG background on blog indexes', () => {
    const cssPath = path.join(tmpRoot, 'blog-premium.css');
    fs.writeFileSync(
      cssPath,
      ".blog-premium::before { background-image: url('/img/hero/noctalia-observatory-bg.png'); }",
      'utf8'
    );

    expect(checkBlogPremiumHeroCss(cssPath)).toEqual([
      '[blog index LCP] blog-premium.css must use the optimized WebP hero',
      '[blog index LCP] blog-premium.css still requests the 1.8 MB PNG hero',
    ]);
  });
});
