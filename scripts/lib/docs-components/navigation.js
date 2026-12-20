const { contextConversionLinkAttributes: conversionLink } = require('./conversion-link');
const { getAndroidStoreUrl, getLanguageTag, getWebAppUrl, siteConfig } = require('../docs-site-config');
const { explorationLinks, renderExploreLink } = require('./exploration');
const { escapeHtml } = require('../docs-source-utils');

function downloadAppLabel(lang) {
  if (lang === 'fr') return 'Télécharger';
  if (lang === 'es') return 'Descargar';
  if (lang === 'de') return 'Herunterladen';
  if (lang === 'it') return 'Scarica';
  if (lang === 'pt-br') return 'Baixar';
  return 'Download';
}

function languageSwitcherLabel(lang) {
  if (lang === 'fr') return 'Choisir la langue';
  if (lang === 'es') return 'Elegir idioma';
  if (lang === 'de') return 'Sprache auswählen';
  if (lang === 'it') return 'Scegli la lingua';
  if (lang === 'pt-br') return 'Escolher idioma';
  return 'Choose language';
}

function mobileMenuLabel(lang) {
  if (lang === 'fr') return 'Menu de navigation';
  if (lang === 'es') return 'Menú de navegación';
  if (lang === 'de') return 'Navigationsmenü';
  if (lang === 'it') return 'Menu di navigazione';
  if (lang === 'pt-br') return 'Menu de navegação';
  return 'Navigation menu';
}

function normalizeHomePath(lang, pagePath) {
  if (lang !== 'en') return pagePath;
  return pagePath === '/en/' ? '/' : pagePath;
}

// Languages where the current page actually exists. Partial-coverage pages
// never offer a language switch that would land on a non-existent URL.
function availableLanguages(entry) {
  if (!entry) return siteConfig.languages;
  return siteConfig.languages.filter((candidate) => Boolean(entry.locales?.[candidate]?.path));
}

function renderLanguageDropdown({ entry, lang, locales }) {
  return availableLanguages(entry)
    .map((candidate) => {
      const locale = locales[candidate];
      const pagePath = normalizeHomePath(candidate, entry?.locales?.[candidate]?.path || `/${candidate}/`);
      const currentClass = candidate === lang ? '' : ' hidden';
      return [
        `                    <a href="${pagePath}" hreflang="${getLanguageTag(candidate)}" class="dropdown-item flex items-center justify-between px-4 py-2 text-sm text-purple-100/80 hover:bg-white/10 hover:text-white transition-colors" role="menuitem">`,
        `                        <span>${escapeHtml(locale.language)}</span>`,
        `                        <i data-lucide="check" class="w-4 h-4 text-dream-salmon${currentClass}"></i>`,
        '                    </a>',
      ].join('\n');
    })
    .join('\n');
}

function renderMobileMenuPanel(context, links) {
  const { entry, lang, locale, locales } = context;
  const webAppHref = getWebAppUrl({ medium: 'nav' });
  const linkClass = 'block px-4 py-3 text-sm text-purple-100/80 hover:text-white hover:bg-white/5 transition-colors';

  const navLinks = links.map(link => renderExploreLink(link, true)).join('\n');
  const langLinks = availableLanguages(entry)
    .map((candidate) => {
      const candidateLocale = locales[candidate];
      const pagePath = normalizeHomePath(candidate, entry?.locales?.[candidate]?.path || `/${candidate}/`);
      const activeClass = candidate === lang ? ' text-dream-salmon' : '';
      return `                    <a href="${pagePath}" hreflang="${getLanguageTag(candidate)}" class="${linkClass}${activeClass}"${candidate === lang ? ' aria-current="page"' : ''}>${escapeHtml(candidateLocale.language)}</a>`;
    })
    .join('\n');

  return [
    '        <div id="mobileMenuPanel" class="hidden px-4 pb-4 pt-2">',
    '            <div class="mobile-menu-surface rounded-2xl py-2">',
    navLinks,
    `                <a${conversionLink(context, 'nav-mobile', 'play')} href="${getAndroidStoreUrl(lang)}" class="${linkClass} text-dream-salmon" rel="nofollow noopener noreferrer" target="_blank">${escapeHtml(locale.googlePlay)}</a>`,
    `                <a${conversionLink(context, 'nav-mobile', 'ios')} href="${siteConfig.storeLinks.iphoneBase}" class="${linkClass} text-dream-salmon" rel="nofollow noopener noreferrer" target="_blank">App Store</a>`,
    `                <a${conversionLink(context, 'nav-mobile', 'web')} href="${webAppHref}" class="${linkClass} noctalia-premium-webapp-mobile" rel="noopener">${escapeHtml(locale.webAppCta)}</a>`,
    '                <div class="border-t border-white/10 mt-2 pt-2">',
    langLinks,
    '                </div>',
    '            </div>',
    '        </div>',
  ].join('\n');
}

function renderNavigation(context, { searchButton, writeButton } = {}) {
  const { entry, lang, locale, locales, meta } = context;
  const dropdown = renderLanguageDropdown({ entry, lang, locales });
  const links = explorationLinks(context);
  const homeHref = lang === 'en' ? '/' : `/${lang}/`;
  const isBlogPremium = meta.layout === 'blogIndex' && String(meta.mainClass || '').includes('blog-premium');
  const downloadLabel = downloadAppLabel(lang);
  const webAppHref = getWebAppUrl({ medium: 'nav' });
  const languageLabel = languageSwitcherLabel(lang);
  const menuLabel = mobileMenuLabel(lang);

  const desktopLinks = links.map(link => renderExploreLink(link)).join('\n');
  const navClasses = [
    'fixed w-full z-50 top-0 left-0 transition-colors duration-300 py-4 noctalia-premium-nav',
    isBlogPremium ? 'blog-premium-nav' : '',
  ].filter(Boolean).join(' ');
  return [
    `    <nav class="${navClasses}" id="navbar" data-shrink-on-scroll="true" data-expanded-class="py-4" data-compact-class="py-2">`,
    '        <div class="noctalia-premium-nav-inner px-4 sm:px-8">',
    `            <a href="${homeHref}" class="noctalia-brand min-w-max">`,
    '                <span class="noctalia-brand-mark" aria-hidden="true"></span>',
    '                <span class="noctalia-premium-brand-text">Noctalia</span>',
    '            </a>',
    '            <div id="navDesktopLinks" class="noctalia-premium-links flex items-center text-sm font-sans text-purple-100/80">',
    desktopLinks,
    '            </div>',
    ...(searchButton ? [searchButton] : []),
    '            <div class="noctalia-premium-nav-actions flex items-center gap-3">',
    '                <div id="navDesktopLangDropdown" class="language-dropdown-wrapper relative">',
    `                    <button type="button" class="px-3 py-2 rounded-full text-sm text-purple-100/80 hover:text-white transition-colors flex items-center gap-2" aria-haspopup="true" aria-expanded="false" aria-label="${escapeHtml(languageLabel)}" id="languageDropdownButton">`,
    '                        <i data-lucide="languages" class="w-4 h-4"></i>',
    `                        <span>${lang.toUpperCase()}</span>`,
    '                        <i data-lucide="chevron-down" class="w-3 h-3 transition-transform" id="dropdownChevron"></i>',
    '                    </button>',
    '                    <div class="language-dropdown-menu absolute right-0 top-full mt-2 glass-panel rounded-2xl py-2 min-w-[160px] hidden z-50" role="menu" aria-labelledby="languageDropdownButton" id="languageDropdownMenu">',
    dropdown,
    '                    </div>',
    '                </div>',
    '                <details class="nav-download">',
    '                    <summary class="noctalia-premium-download">',
    '                        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>',
    `                        <span>${escapeHtml(downloadLabel)}</span>`,
    '                    </summary>',
    '                    <div class="nav-store-options">',
    `                        <a${conversionLink(context, 'nav-desktop', 'ios')} href="${siteConfig.storeLinks.iphoneBase}" rel="nofollow noopener noreferrer" target="_blank" aria-label="${escapeHtml(locale.appStoreBadge)}">App Store <small>iPhone</small><i data-lucide="arrow-up-right" aria-hidden="true"></i></a>`,
    `                        <a${conversionLink(context, 'nav-desktop', 'play')} href="${escapeHtml(getAndroidStoreUrl(lang))}" rel="nofollow noopener noreferrer" target="_blank" aria-label="${escapeHtml(locale.googlePlayBadge)}">Google Play <small>Android</small><i data-lucide="arrow-up-right" aria-hidden="true"></i></a>`,
    '                    </div>',
    '                </details>',
    `                <a${conversionLink(context, 'nav-desktop', 'web')} href="${webAppHref}" class="noctalia-premium-download noctalia-premium-webapp rounded-full px-4 py-2 text-sm font-semibold transition-colors" rel="noopener">${escapeHtml(locale.webAppCta)}</a>`,
    ...(writeButton ? [writeButton] : []),
    `                <button id="mobileMenuButton" type="button" aria-controls="mobileMenuPanel" class="p-2 text-purple-100/80 hover:text-white transition-colors" aria-label="${escapeHtml(menuLabel)}" aria-expanded="false">`,
    '                    <i data-lucide="menu" id="mobileMenuIcon" class="w-5 h-5"></i>',
    '                </button>',
    '            </div>',
    '        </div>',
    '        <div id="mobileMenuBackdrop" class="hidden mobile-menu-backdrop" aria-hidden="true"></div>',
    renderMobileMenuPanel(context, links),
    '    </nav>',
  ].join('\n');
}

module.exports = {
  availableLanguages,
  renderNavigation,
};
