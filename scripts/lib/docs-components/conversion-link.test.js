/* global describe, it, expect */
const manifest = require('../../../data/site-manifest.json');
const { createRenderContext } = require('./context');
const { renderNavigation } = require('./navigation');
const { renderFooter } = require('./footer');
const { renderBlogWebAppCta } = require('./web-app-cta');

describe('scoped conversion link attribution', () => {
  it('distinguishes desktop, mobile, footer and article links without adding tracking handlers', () => {
    const context = createRenderContext({
      manifest,
      entryId: 'blog.water-dreams-meaning',
      meta: { lang: 'es', layout: 'blogArticle', activeNav: 'resources' },
    });
    const html = renderNavigation(context) + renderFooter(context) + renderBlogWebAppCta({
      lang: context.lang,
      locale: context.locale,
      pageId: context.entryId,
      pagePath: context.entry.locales.es.path,
    });
    const links = html.match(/<a\b[^>]*(?:play\.google\.com|apps\.apple\.com|dream\.noctalia\.app)[^>]*>/g);
    const ids = links.map((link) => link.match(/\bid="([^"]+)"/)?.[1]);
    const prefix = 'cta-es-water-dreams-meaning-';
    const placements = ['nav-desktop', 'nav-mobile', 'footer', 'final'];
    const expected = placements.flatMap(slot => ['play', 'ios', 'web'].map(target => `${slot}-${target}`));
    expect(ids.slice().sort()).toEqual(expected.map(id => prefix + id).sort());
    expect(new Set(ids).size).toBe(links.length);
    for (const [index, id] of ids.entries()) {
      if (id.endsWith('-ios')) expect(links[index]).toContain('href="https://apps.apple.com/app/id6805876363"');
      if (id.endsWith('-play')) expect(links[index]).toContain('href="https://play.google.com/');
      if (id.endsWith('-web')) expect(links[index]).toContain('href="https://dream.noctalia.app/');
    }
    expect(html).not.toMatch(/\bonclick=|gtag\(/);
  });

  it('does not alter attribution on a page outside the experiment', () => {
    const context = createRenderContext({
      manifest,
      entryId: 'blog.water-dreams-meaning',
      meta: { lang: 'fr', layout: 'blogArticle', activeNav: 'resources' },
    });
    const html = renderNavigation(context) + renderFooter(context) + renderBlogWebAppCta({
      lang: context.lang,
      locale: context.locale,
      pageId: context.entryId,
      pagePath: context.entry.locales.fr.path,
    });
    expect(html).not.toContain('id="cta-');
  });
});
