const manifest = require('../../data/site-manifest.json');

describe('docs shared components', () => {
  it('renders the shared navigation from a render context', () => {
    const { createRenderContext } = require('./docs-components/context');
    const { renderNavigation } = require('./docs-components/navigation');

    const context = createRenderContext({
      manifest,
      entryId: 'page.home',
      meta: {
        lang: 'fr',
        layout: 'landing',
        activeNav: 'resources',
      },
    });

    const html = renderNavigation(context);

    expect(html).toContain('<nav');
    expect(html).toContain('id="navbar"');
    expect(html).toContain('Noctalia');
    expect(html).toContain('>Comprendre mes rêves</a>');
    expect(html).not.toContain('>Guides</a>');
    expect(html).toContain('>Chercher un symbole</a>');
    expect(html).toContain('>Guide interactif</span>');
    expect(html).not.toContain('À propos');
    expect(html).not.toContain('rv-open');
    expect(html).toContain('<span>Télécharger</span>');
    expect(html).toContain('<details class="nav-download">');
    expect(html).not.toContain('href="/fr/#download"');
  });


  it.each([
    ['en', 'Choose language', 'Navigation menu'],
    ['fr', 'Choisir la langue', 'Menu de navigation'],
    ['es', 'Elegir idioma', 'Menú de navegación'],
    ['de', 'Sprache auswählen', 'Navigationsmenü'],
    ['it', 'Scegli la lingua', 'Menu di navigazione'],
    ['pt-br', 'Escolher idioma', 'Menu de navegação'],
  ])('localizes the %s navigation control labels', (lang, languageLabel, menuLabel) => {
    const { createRenderContext } = require('./docs-components/context');
    const { renderNavigation } = require('./docs-components/navigation');
    const context = createRenderContext({
      manifest,
      entryId: 'page.home',
      meta: { lang, layout: 'landing' },
    });

    const html = renderNavigation(context);

    expect(html).toContain(`aria-label="${languageLabel}"`);
    expect(html).toContain(`aria-label="${menuLabel}"`);
  });

  it('renders the shared footer from a render context', () => {
    const { createRenderContext } = require('./docs-components/context');
    const { renderFooter } = require('./docs-components/footer');

    const context = createRenderContext({
      manifest,
      entryId: 'page.home',
      meta: {
        lang: 'fr',
        layout: 'landing',
      },
    });

    const html = renderFooter(context);

    expect(html).toContain('<footer class="site-footer landing-footer');
    expect(html).toContain('Noctalia');
    expect(html).toContain('Ressources');
    expect(html).toContain('>Comprendre mes rêves</a>');
    expect(html).toContain('>Guides</h5>');
    expect(html).toContain('>Chercher un symbole</a>');
    expect(html).toContain('>À propos</a>');
    expect(html).toContain('Symboles populaires');
    expect(html).toContain('Suppression de compte');
  });

  it.each([
    ['fr', 'Comprendre mes rêves', 'Chercher un symbole', 'Guide interactif'],
    ['en', 'Understand my dreams', 'Find a symbol', 'Interactive guide'],
    ['de', 'Träume verstehen', 'Symbol suchen', 'Interaktiver Guide'],
    ['es', 'Entender mis sueños', 'Buscar un símbolo', 'Guía interactiva'],
    ['it', 'Capire i miei sogni', 'Cercare un simbolo', 'Guida interattiva'],
    ['pt-br', 'Entender meus sonhos', 'Buscar um símbolo'],
  ])('shares the available %s reading links in order across header, menu and footer', (lang, ...labels) => {
    const { createRenderContext } = require('./docs-components/context');
    const { renderNavigation } = require('./docs-components/navigation');
    const { renderFooter } = require('./docs-components/footer');
    const context = createRenderContext({ manifest, entryId: 'page.home', meta: { lang, layout: 'landing' } });
    const header = renderNavigation(context);
    const footer = renderFooter(context);
    const destinations = (html: string) => Array.from(
      html.matchAll(/<a href="([^"]+)" data-explore="[^"]+"[^>]*>([\s\S]*?)<\/a>/g),
      ([all, href, body]) => [href, all.match(/aria-label="([^"]+)"/)?.[1] || body]
    );
    const links = destinations(footer);
    expect(links.map(([, label]) => label)).toEqual(labels);
    expect(destinations(header)).toEqual([...links, ...links]);
    expect(header.match(/class="noctalia-medallion"/g)).toHaveLength(labels.length);
    for (const [, title, firstLink] of footer.matchAll(/<h5[^>]*>([^<]+)<\/h5>\s*<ul[^>]*>\s*<li><a [^>]*>([^<]+)<\/a>/g)) {
      expect(title).not.toBe(firstLink);
    }
  });

  it('keeps the landing hero special while supporting managed page heroes', () => {
    const { createRenderContext } = require('./docs-components/context');
    const { renderPageHero } = require('./docs-components/hero');

    const landingContext = createRenderContext({
      manifest,
      entryId: 'page.home',
      meta: {
        lang: 'fr',
        layout: 'landing',
        hero: {
          title: 'Hero handled by source HTML',
        },
      },
    });

    expect(renderPageHero(landingContext)).toBe('');

    const pageContext = createRenderContext({
      manifest,
      entryId: 'guide.index',
      meta: {
        lang: 'fr',
        layout: 'standard',
        hero: {
          eyebrow: 'Guide',
          title: 'Titre commun',
          subtitle: 'Texte introductif commun.',
          ctas: [
            {
              href: '/fr/guides/',
              label: 'Lire le guide',
              icon: 'book-open',
            },
          ],
        },
      },
    });

    const html = renderPageHero(pageContext);

    expect(html).toContain('<section class="page-hero');
    expect(html).toContain('Guide');
    expect(html).toContain('Titre commun');
    expect(html).toContain('Texte introductif commun.');
    expect(html).toContain('href="/fr/guides/"');
    expect(html).toContain('data-lucide="book-open"');
  });

});
