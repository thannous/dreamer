const { getAndroidStoreUrl, loadLocales, siteConfig } = require('../docs-site-config');
const { escapeHtml } = require('../docs-source-utils');
const { conversionLinkAttributes } = require('./conversion-link');

const locales = loadLocales();

// Publisher artwork is served locally, in the language of the current page.
// Apple Marketing Tools and Google Play Badges supply the original files. The
// PNGs only hold about 140 colours: keep them indexed, without quantization.
// Below the first screen, a badge must not compete with the main image. It stays
// eager: loaded on approach, it would pop in for a reader who jumps to the footer.
function renderStoreBadge(lang, store, { firstScreen = false } = {}) {
  const apple = store === 'ios';
  const file = apple ? `apple-${lang}.svg` : `google-${lang}.png`;
  const width = apple ? (lang === 'fr' ? 127 : 120) : 646;
  const alt = apple ? locales[lang].appStoreBadge : locales[lang].googlePlayBadge;
  return `<img class="store-badge store-badge--${store}" src="/logo/stores/${file}" width="${width}" height="${apple ? 40 : 250}" alt="${escapeHtml(alt)}"${firstScreen ? '' : ' fetchpriority="low"'}>`;
}

// Keep both destinations in the HTML. The shared shell only changes emphasis.
function renderStoreLinks(lang, { pagePath = '', placement = 'final', playHref = getAndroidStoreUrl(lang), linkClass = '' } = {}) {
  const link = (store, href) =>
    `<a${conversionLinkAttributes(pagePath, placement, store)} href="${escapeHtml(href)}"${linkClass ? ` class="${linkClass}"` : ''} rel="nofollow noopener noreferrer" target="_blank">${renderStoreBadge(lang, store)}</a>`;
  return `<span class="store-pair">${link('ios', siteConfig.storeLinks.iphoneBase)}${link('play', playHref)}</span>`;
}

module.exports = { renderStoreBadge, renderStoreLinks };
