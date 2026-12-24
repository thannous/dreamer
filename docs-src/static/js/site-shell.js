(() => {
  const CLARITY_PROJECT_ID = 'xnb1iax99j';
  const CLARITY_SCRIPT_ID = 'noctalia-clarity';
  // GA4 property "Noctalia" — set to 'G-XXXXXXXXXX' to disable Google Analytics.
  const GA_MEASUREMENT_ID = 'G-2LEHJTZFLN';
  const GA_SCRIPT_ID = 'noctalia-ga';
  const CLARITY_CONSENT_EVENT = 'noctalia:analytics-consent';
  const CONSENT_STORAGE_KEY = 'noctalia.analytics-consent.v1';
  const CONSENT_VERSION = 1;
  const CONSENT_DURATION_MS = 180 * 24 * 60 * 60 * 1000;
  const CONSENT_PANEL_ID = 'noctalia-analytics-consent';
  const CONSENT_MANAGE_ID = 'noctalia-analytics-preferences';
  const deniedConsent = {
    ad_Storage: 'denied',
    analytics_Storage: 'denied',
  };
  const privacyPaths = {
    de: '/de/datenschutz',
    en: '/en/privacy-policy',
    es: '/es/politica-privacidad',
    fr: '/fr/politique-confidentialite',
    it: '/it/privacy-policy',
    'pt-br': '/pt-br/politica-de-privacidade',
  };
  const translations = {
    de: {
      accept: 'Reichweitenmessung erlauben',
      description:
        'Mit deiner Zustimmung verwenden wir Cookies zur Reichweitenmessung ausschließlich, um Noctalia und seine Website zu verbessern. Keine Werbung.',
      gpc: 'Das Datenschutzsignal deines Browsers ist aktiv. Die Analyse bleibt deaktiviert.',
      manage: 'Analytics-Einstellungen',
      privacy: 'Mehr erfahren',
      reject: 'Ohne Messung fortfahren',
      title: 'Cookies zur Reichweitenmessung',
    },
    en: {
      accept: 'Allow audience measurement',
      description:
        'With your permission, we use audience measurement cookies solely to improve Noctalia and its website. No advertising.',
      gpc: 'Your browser privacy signal is active. Analytics will remain disabled.',
      manage: 'Analytics preferences',
      privacy: 'Learn more',
      reject: 'Continue without measurement',
      title: 'Audience measurement cookies',
    },
    es: {
      accept: 'Permitir la medición de audiencia',
      description:
        'Con tu permiso, usamos cookies de medición de audiencia únicamente para mejorar Noctalia y su sitio web. Sin publicidad.',
      gpc: 'La señal de privacidad de tu navegador está activa. La analítica seguirá desactivada.',
      manage: 'Preferencias de analítica',
      privacy: 'Más información',
      reject: 'Continuar sin medición',
      title: 'Cookies de medición de audiencia',
    },
    fr: {
      accept: "Autoriser la mesure d'audience",
      description:
        "Avec votre accord, nous utilisons des cookies de mesure d'audience uniquement pour améliorer Noctalia et son site. Aucun usage publicitaire.",
      gpc: "Le signal de confidentialité de votre navigateur est actif. L'analyse reste désactivée.",
      manage: 'Préférences analytics',
      privacy: 'En savoir plus',
      reject: 'Continuer sans mesure',
      title: "Cookies de mesure d'audience",
    },
    it: {
      accept: 'Consenti la misurazione del pubblico',
      description:
        'Con il tuo consenso, utilizziamo cookie di misurazione del pubblico esclusivamente per migliorare Noctalia e il suo sito. Nessuna pubblicità.',
      gpc: 'Il segnale privacy del browser è attivo. Le analisi resteranno disattivate.',
      manage: 'Preferenze analytics',
      privacy: 'Scopri di più',
      reject: 'Continua senza misurazione',
      title: "Cookie per la misurazione dell'audience",
    },
    'pt-br': {
      accept: 'Permitir medição de audiência',
      description:
        'Com a sua permissão, usamos cookies de medição de audiência apenas para melhorar o Noctalia e o site. Sem publicidade.',
      gpc: 'O sinal de privacidade do seu navegador está ativo. A medição continuará desativada.',
      manage: 'Preferências de medição',
      privacy: 'Saiba mais',
      reject: 'Continuar sem medição',
      title: 'Cookies de medição de audiência',
    },
  };
  let analyticsConsentGranted = false;

  const getLanguage = () => {
    const language = document.documentElement.lang.toLowerCase().replace('_', '-');
    if (translations[language]) {
      return language;
    }

    const baseLanguage = language.split('-')[0];
    return translations[baseLanguage] ? baseLanguage : 'en';
  };

  const isGpcEnabled = () => navigator.globalPrivacyControl === true;

  const readStoredConsent = () => {
    try {
      const stored = JSON.parse(window.localStorage.getItem(CONSENT_STORAGE_KEY));
      const isValid =
        stored?.version === CONSENT_VERSION &&
        ['granted', 'denied'].includes(stored.analytics) &&
        Number.isFinite(stored.expiresAt) &&
        stored.expiresAt > Date.now();

      if (isValid) {
        return stored.analytics;
      }

      window.localStorage.removeItem(CONSENT_STORAGE_KEY);
    } catch {
      // Storage can be unavailable in hardened or private browser modes.
    }

    return null;
  };

  const storeConsent = (analytics) => {
    const updatedAt = Date.now();
    try {
      window.localStorage.setItem(
        CONSENT_STORAGE_KEY,
        JSON.stringify({
          version: CONSENT_VERSION,
          analytics,
          updatedAt,
          expiresAt: updatedAt + CONSENT_DURATION_MS,
        })
      );
    } catch {
      // The current page choice still applies when persistence is unavailable.
    }
  };

  const sendConsent = (analyticsStorage) => {
    if (typeof window.clarity !== 'function') {
      return;
    }

    window.clarity('consentv2', {
      ad_Storage: 'denied',
      analytics_Storage: analyticsStorage,
    });
  };

  const isGaConfigured = () => /^G-[A-Z0-9]{6,}$/.test(GA_MEASUREMENT_ID) && GA_MEASUREMENT_ID !== 'G-XXXXXXXXXX';

  const sendGaConsent = (analyticsStorage) => {
    if (typeof window.gtag !== 'function') {
      return;
    }

    window.gtag('consent', 'update', {
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
      analytics_storage: analyticsStorage,
    });
  };

  const loadGoogleAnalytics = () => {
    if (!isGaConfigured()) {
      return;
    }

    if (document.getElementById(GA_SCRIPT_ID)) {
      sendGaConsent('granted');
      return;
    }

    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function gtag() {
      window.dataLayer.push(arguments);
    };
    window.gtag('consent', 'default', {
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
      analytics_storage: 'granted',
    });
    window.gtag('js', new Date());
    window.gtag('config', GA_MEASUREMENT_ID);

    const script = document.createElement('script');
    script.id = GA_SCRIPT_ID;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
    script.async = true;
    script.addEventListener('error', () => script.remove(), { once: true });
    document.head.appendChild(script);
  };

  const removeGaCookies = () => {
    const expiry = 'expires=Thu, 01 Jan 1970 00:00:00 GMT';
    document.cookie
      .split(';')
      .map((cookie) => cookie.split('=')[0].trim())
      .filter((name) => name === '_ga' || name.startsWith('_ga_'))
      .forEach((name) => {
        document.cookie = `${name}=; ${expiry}; path=/`;
        document.cookie = `${name}=; ${expiry}; path=/; domain=.${window.location.hostname}`;
      });
  };

  const loadClarity = () => {
    const existingScript = document.getElementById(CLARITY_SCRIPT_ID);
    if (existingScript) {
      if (existingScript.dataset.loaded === 'true') {
        sendConsent('granted');
      }
      return;
    }

    window.clarity = window.clarity || function clarityQueue() {
      (window.clarity.q = window.clarity.q || []).push(arguments);
    };

    const script = document.createElement('script');
    script.id = CLARITY_SCRIPT_ID;
    script.src = `https://www.clarity.ms/tag/${CLARITY_PROJECT_ID}`;
    script.async = true;
    script.addEventListener(
      'load',
      () => {
        script.dataset.loaded = 'true';
        sendConsent(analyticsConsentGranted ? 'granted' : 'denied');
      },
      { once: true }
    );
    script.addEventListener('error', () => script.remove(), { once: true });
    document.head.appendChild(script);
  };

  const updateAnalyticsConsent = (analyticsAllowed) => {
    analyticsConsentGranted = analyticsAllowed === true && !isGpcEnabled();
    if (analyticsConsentGranted) {
      loadClarity();
      loadGoogleAnalytics();
      return;
    }

    if (document.getElementById(CLARITY_SCRIPT_ID)) {
      window.clarity('consentv2', deniedConsent);
    }

    if (document.getElementById(GA_SCRIPT_ID)) {
      sendGaConsent('denied');
    }
  };

  const hideConsentPanel = () => {
    const panel = document.getElementById(CONSENT_PANEL_ID);
    if (panel) {
      panel.hidden = true;
    }
  };

  const showConsentPanel = ({ moveFocus = false } = {}) => {
    const panel = document.getElementById(CONSENT_PANEL_ID);
    if (!panel) {
      return;
    }

    panel.hidden = false;
    if (moveFocus) {
      const target = panel.querySelector(isGpcEnabled() ? '[data-consent="denied"]' : '[data-consent="granted"]');
      target?.focus();
    }
  };

  const applyConsentChoice = (analytics) => {
    const trackersWereLoaded = Boolean(
      document.getElementById(CLARITY_SCRIPT_ID) || document.getElementById(GA_SCRIPT_ID)
    );
    storeConsent(analytics ? 'granted' : 'denied');
    updateAnalyticsConsent(analytics);
    hideConsentPanel();

    if (!analytics) {
      removeGaCookies();
      if (trackersWereLoaded) {
        window.setTimeout(() => window.location.reload(), 0);
      }
    }
  };

  const initializeConsentUi = () => {
    if (!document.body || document.getElementById(CONSENT_PANEL_ID)) {
      return;
    }

    const language = getLanguage();
    const copy = translations[language];
    const gpcEnabled = isGpcEnabled();
    const storedConsent = readStoredConsent();

    const panel = document.createElement('section');
    panel.id = CONSENT_PANEL_ID;
    panel.className = 'noctalia-consent-panel';
    const deferForIntro = Boolean(document.querySelector('.noctalia-observatory'));
    panel.hidden = Boolean(storedConsent) || deferForIntro;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-labelledby', `${CONSENT_PANEL_ID}-title`);
    panel.setAttribute('aria-describedby', `${CONSENT_PANEL_ID}-description`);
    panel.innerHTML = `
      <h2 id="${CONSENT_PANEL_ID}-title">${copy.title}</h2>
      <p id="${CONSENT_PANEL_ID}-description">${copy.description} <a href="${privacyPaths[language]}">${copy.privacy}</a>.</p>
      ${gpcEnabled ? `<p class="noctalia-consent-gpc">${copy.gpc}</p>` : ''}
      <div class="noctalia-consent-actions">
        <button type="button" data-consent="granted"${gpcEnabled ? ' disabled aria-disabled="true"' : ''}>${copy.accept}</button>
        <button type="button" data-consent="denied">${copy.reject}</button>
      </div>
    `;
    panel.querySelector('[data-consent="granted"]').addEventListener('click', () => applyConsentChoice(true));
    panel.querySelector('[data-consent="denied"]').addEventListener('click', () => applyConsentChoice(false));
    document.body.appendChild(panel);

    const manageWrapper = document.createElement('div');
    manageWrapper.className = 'noctalia-consent-manage-wrap';
    manageWrapper.innerHTML = `<button id="${CONSENT_MANAGE_ID}" class="noctalia-consent-manage" type="button">${copy.manage}</button>`;
    const footer = document.querySelector('footer.site-footer');
    (footer || document.body).appendChild(manageWrapper);
    manageWrapper.querySelector('button').addEventListener('click', () => showConsentPanel({ moveFocus: true }));

    panel.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && readStoredConsent()) {
        hideConsentPanel();
        manageWrapper.querySelector('button').focus();
      }
    });

    if (storedConsent) {
      panel.hidden = true;
      updateAnalyticsConsent(storedConsent === 'granted');
    } else {
      updateAnalyticsConsent(false);
      if (deferForIntro) {
        const deadline = Date.now() + 20000;
        const showWhenReady = () => {
          if (!panel.isConnected || readStoredConsent()) return;
          const introActive = document.querySelector('.oh-intro-overlay') ||
            document.documentElement.classList.contains('exp-intro-pending');
          if (introActive && Date.now() < deadline) {
            window.setTimeout(showWhenReady, 250);
            return;
          }
          panel.hidden = false;
        };
        window.setTimeout(showWhenReady, 800);
      }
    }
  };

  // GA4 outbound measurement does not cover our web-app subdomain. Keep this
  // separate from its automatic `click` event and scoped to the four-page test.
  document.addEventListener('click', (event) => {
    if (!analyticsConsentGranted || isGpcEnabled() || typeof window.gtag !== 'function') return;
    const link = event.target instanceof Element ? event.target.closest('a[id]') : null;
    if (!link || !/^cta-(de-dictionary|es-water-dreams-meaning|it-dog|it-fire)-(nav-desktop|nav-mobile|inline|final|footer)-web$/.test(link.id)) return;
    try {
      const destination = new URL(link.href);
      if (destination.origin !== 'https://dream.noctalia.app') return;
      window.gtag('event', 'web_app_click', {
        link_id: link.id,
        link_domain: destination.hostname,
        // Placement is sufficient; never copy arbitrary query parameters.
        link_url: `${destination.origin}${destination.pathname}`,
      });
    } catch {
      // Analytics must never interrupt navigation.
    }
  });

  window.addEventListener(CLARITY_CONSENT_EVENT, (event) => {
    updateAnalyticsConsent(event.detail?.analytics === true);
  });

  window.NoctaliaAnalyticsConsent = Object.freeze({
    init: initializeConsentUi,
    update: updateAnalyticsConsent,
  });

  // A page prepared ahead of a click has no reader yet. Read the stored choice,
  // show the panel and start any measurement only once it is opened.
  const startConsent = () => {
    if (document.prerendering) document.addEventListener('prerenderingchange', initializeConsentUi, { once: true });
    else initializeConsentUi();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startConsent, { once: true });
  } else {
    startConsent();
  }
})();

// The native disclosure keeps both links available without scripting.
function setupDownloadMenu(ios, android) {
  const menu = document.querySelector('details.nav-download');
  if (!menu) return;
  const trigger = menu.querySelector('summary');
  if (ios || android) {
    const link = menu.querySelector(ios ? 'a[href^="https://apps.apple.com/"]' : 'a[href^="https://play.google.com/"]');
    link.className = 'nav-download noctalia-premium-download';
    link.replaceChildren(...trigger.children);
    menu.replaceWith(link);
    return;
  }

  const closeOutside = event => {
    if (menu.open && !menu.contains(event.target)) menu.open = false;
  };
  document.addEventListener('click', closeOutside);
  document.addEventListener('focusin', closeOutside);
  menu.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !menu.open) return;
    event.stopPropagation();
    menu.open = false;
    trigger.focus();
  });
  menu.querySelector('.nav-store-options').addEventListener('click', event => {
    if (event.target.closest('a')) menu.open = false;
  });
}

// Put the preferred store first in keyboard and screen-reader order too.
function prioritizeStoreLinks() {
  const ua = navigator.userAgent;
  const ios = /\b(iPhone|iPad|iPod)\b/i.test(ua)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /\bAndroid\b/i.test(ua) || navigator.userAgentData?.platform === 'Android';
  setupDownloadMenu(ios, android);
  if (!ios && !android) return;

  for (const pair of document.querySelectorAll('.oh-hero-cta, .store-pair, .mobile-menu-surface, .footer-downloads')) {
    const apple = pair.querySelector('a[href^="https://apps.apple.com/"]');
    const play = pair.querySelector('a[href^="https://play.google.com/"]');
    if (!apple || !play) continue;
    const other = ios ? play : apple;
    other.textContent = ios ? 'Google Play' : 'App Store';
    other.classList.add('store-secondary');
    const primary = ios ? apple : play;
    primary.after(other);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  prioritizeStoreLinks();
  const navbar = document.getElementById('navbar');
  if (!navbar) {
    return;
  }

  const expandedClass = navbar.dataset.expandedClass || 'py-6';
  const compactClass = navbar.dataset.compactClass || 'py-2';
  const shrinkOnScroll = Boolean(navbar.dataset.shrinkOnScroll);
  const directionThreshold = 8;
  const hideOffset = 64;
  const showOffset = 8;
  let lastScrollY = window.scrollY;
  let ticking = false;

  const syncNavbar = () => {
    const currentScrollY = window.scrollY;
    if (shrinkOnScroll) {
      const compact = currentScrollY > 50;
      navbar.classList.toggle(compactClass, compact);
      navbar.classList.toggle(expandedClass, !compact);
    }

    const delta = currentScrollY - lastScrollY;
    if (currentScrollY <= showOffset) {
      navbar.classList.remove('nav-scroll-hidden');
      lastScrollY = currentScrollY;
    } else if (Math.abs(delta) >= directionThreshold) {
      navbar.classList.toggle('nav-scroll-hidden', delta > 0 && currentScrollY > hideOffset);
      lastScrollY = currentScrollY;
    }

    ticking = false;
  };

  navbar.classList.add('nav-scroll-animate');
  syncNavbar();
  window.addEventListener(
    'scroll',
    () => {
      if (!ticking) {
        window.requestAnimationFrame(syncNavbar);
        ticking = true;
      }
    },
    { passive: true }
  );
});
