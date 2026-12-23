/** @jest-environment node */

const fs = require('node:fs');
const path = require('node:path');
const { DOCS_SRC_DIR, siteConfig } = require('../docs-site-config');
const { renderStoreBadge, renderStoreLinks } = require('./store-links');

it.each(siteConfig.languages)('serves a light Google Play badge and reserves its exact ratio (%s)', lang => {
  const png = fs.readFileSync(path.join(DOCS_SRC_DIR, `static/logo/stores/google-${lang}.png`));
  // Google's download is a 32-bit file three times heavier for the same pixels.
  expect(png.length).toBeLessThan(8 * 1024);
  expect(renderStoreBadge(lang, 'play')).toContain(
    `src="/logo/stores/google-${lang}.png" width="${png.readUInt32BE(16)}" height="${png.readUInt32BE(20)}"`
  );
});

it('lets the main image load first, except beside a badge of the first screen', () => {
  const links = renderStoreLinks('fr');
  expect(links.match(/<img\b[^>]*fetchpriority="low"/g)).toHaveLength(2);
  expect(links).not.toContain('loading=');
  for (const store of ['ios', 'play']) {
    expect(renderStoreBadge('fr', store, { firstScreen: true })).not.toContain('fetchpriority');
  }
});
