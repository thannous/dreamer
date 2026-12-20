const { getAndroidStoreUrl, siteConfig } = require('../docs-site-config');
const { escapeHtml } = require('../docs-source-utils');
const { conversionLinkAttributes } = require('./conversion-link');

// Keep both destinations in the HTML. The shared shell only changes emphasis.
function renderStoreLinks(lang, { pagePath = '', placement = 'final', playHref = getAndroidStoreUrl(lang), linkClass = '' } = {}) {
  const link = (store, href, icon, name) =>
    `<a${conversionLinkAttributes(pagePath, placement, store)} href="${escapeHtml(href)}"${linkClass ? ` class="${linkClass}"` : ''} rel="nofollow noopener noreferrer" target="_blank"><i data-lucide="${icon}" aria-hidden="true"></i> ${name}</a>`;
  return `<span class="store-pair">${link('ios', siteConfig.storeLinks.iphoneBase, 'smartphone', 'App Store')}${link('play', playHref, 'play', 'Google Play')}</span>`;
}

module.exports = { renderStoreLinks };
