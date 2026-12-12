const fs = require('fs');
const os = require('os');
const path = require('path');

const { publicUrl, readMedia, rewriteMediaReferences } = require('./lib/site-media');
const { blogScene } = require('./lib/docs-components/guide-scenes');
const { library } = require('../docs-src/config/symbol-atlas-six-assets.json');
const { MAX_OUTPUT_BYTES } = require('./optimize-homepage-hero');
const media = readMedia(path.resolve(__dirname, '..'));
const heroUrl = publicUrl(media, 'img/hero/noctalia-observatory-bg.webp');

const { checkBlogIndexHero, checkBlogIndexImages, checkBlogPremiumHeroCss } = require('./check-web-performance-contract');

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
            sizes="50vw" width="800" height="450" loading="lazy">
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

    it('also defers the first cover and detects a missing image inside a picture', () => {
      expect(check(first.replace('lazy', 'eager'))).toEqual([expect.stringContaining('lazy')]);
      expect(check(first.replace(/<img[^>]+>/, ''))).toEqual([expect.stringContaining('one cover image')]);
      expect(check('')).toEqual([expect.stringContaining('no blog cards')]);
    });
  });

  describe('blog index illustration', () => {
    const { hero, portrait } = library;
    const html = rewriteMediaReferences(`<header class="blog-premium-hero">${blogScene()}</header>`, media);
    const check = value => checkBlogIndexHero(value, 'fr', tmpRoot);

    beforeEach(() => {
      for (const files of [hero.webp, hero.avif, portrait.webp, portrait.avif]) {
        for (const file of Object.values(files)) {
          fs.mkdirSync(path.join(tmpRoot, path.dirname(file)), { recursive: true });
          fs.writeFileSync(path.join(tmpRoot, file), 'image');
        }
      }
    });

    it('reserves priority for the responsive header', () => {
      expect(check(html)).toEqual([]);
      expect(check(html + '<img fetchpriority="high">')).toEqual([expect.stringContaining('one responsive')]);
      expect(check(html.replace('eager', 'lazy'))).toEqual([expect.stringContaining('eager')]);
      expect(check(html.replace(/<source[^>]*>/, ''))).toEqual([expect.stringContaining('responsive')]);
      expect(check(html.replace('100vw', '10vw'))).toEqual([expect.stringContaining('portrait avif')]);
      expect(check(html.replace('800w', '700w'))).toEqual([expect.stringContaining('portrait avif')]);
    });

    it('checks asset availability and budgets across both formats and crops', () => {
      fs.unlinkSync(path.join(tmpRoot, hero.avif[800]));
      fs.truncateSync(path.join(tmpRoot, portrait.webp[800]), MAX_OUTPUT_BYTES + 1);
      expect(check(html)).toHaveLength(2);
    });
  });

  it.each([heroUrl, '/img/hero/noctalia-observatory-bg.webp', '/img/hero/noctalia-observatory-bg.png'])(
    'rejects a competing blog background at %s', url => {
      const cssPath = path.join(tmpRoot, 'blog-premium.css');
      fs.writeFileSync(cssPath, `.blog-premium::before { background-image: url('${url}'); }`);
      expect(checkBlogPremiumHeroCss(cssPath)).toEqual([expect.stringContaining('observatory')]);
    }
  );
});
