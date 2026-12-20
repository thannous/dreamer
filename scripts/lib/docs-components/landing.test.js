/** @jest-environment jsdom */

const path = require('node:path');
const manifest = require('../../../data/site-manifest.json');
const atlas = require('../../../docs-src/config/symbol-atlas-six-assets.json');
const { DOCS_SRC_DIR, getAndroidStoreUrl, siteConfig } = require('../docs-site-config');
const { readSourceDocument } = require('../docs-source-utils');
const { createRenderContext } = require('./context');
const { renderLanding } = require('./landing');
const { renderNavigation } = require('./navigation');
const { renderFooter } = require('./footer');

it.each(siteConfig.languages)('offers both stores in the landing, menu, footer and structured data (%s)', lang => {
  const { meta, body } = readSourceDocument(path.join(DOCS_SRC_DIR, 'content/pages/page.home', lang + '.md'));
  const context = createRenderContext({ manifest, entryId: 'page.home', meta });
  const page = document.createElement('div');
  page.innerHTML = renderNavigation(context) + renderLanding(body, context) + renderFooter(context);
  const iphone = 'https://apps.apple.com/app/id6805876363';
  const home = lang === 'en' ? '/' : `/${lang}/`;
  expect(page.querySelector('.noctalia-premium-download').getAttribute('href')).toBe(home + '#download');
  expect(page.querySelectorAll('a[href="#download"]')).toHaveLength(3);
  expect(page.querySelectorAll('a.noctalia-brand .noctalia-brand-mark[aria-hidden="true"]')).toHaveLength(2);
  for (const slot of ['header .oh-hero-cta', '.oh-ending #download', '#mobileMenuPanel', 'footer']) {
    const buttons = page.querySelector(slot);
    expect(buttons.querySelectorAll(`a[href="${iphone}"]`)).toHaveLength(1);
    expect(buttons.querySelectorAll(`a[href="${getAndroidStoreUrl(lang)}"]`)).toHaveLength(1);
    if (slot === '#mobileMenuPanel') continue;
    const apple = buttons.querySelector(`a[href="${iphone}"] img`);
    const google = buttons.querySelector(`a[href="${getAndroidStoreUrl(lang)}"] img`);
    expect(apple.getAttribute('src')).toBe(`/logo/stores/apple-${lang}.svg`);
    expect(google.getAttribute('src')).toBe(`/logo/stores/google-${lang}.png`);
    expect(apple.alt).toContain('App Store');
    expect(google.alt).toContain('Google Play');
    expect(apple.alt).toBe(context.locale.appStoreBadge);
    expect(google.alt).toBe(context.locale.googlePlayBadge);
  }
  const app = JSON.parse(meta.jsonLd[0])['@graph'].find(node => node['@type'] === 'MobileApplication');
  expect(app.operatingSystem).toEqual(['Android', 'iOS']);
  expect(app.downloadUrl).toEqual([siteConfig.storeLinks.androidBase, iphone]);
  expect(app.offers.url).toEqual(app.downloadUrl);
  expect(app.offers.price).toBe('0');
});

it('provides a direct contact and both store instructions on the Brazilian support page', () => {
  const { body } = readSourceDocument(path.join(DOCS_SRC_DIR, 'content/pages/page.faq/pt-br.md'));
  const page = document.createElement('div');
  page.innerHTML = body;
  const contact = page.querySelector('a[href="mailto:contact@noctalia.app"]');
  expect(contact.textContent).toBe('contact@noctalia.app');
  expect(contact.closest('details')).toBeNull();
  expect(page.textContent).toMatch(/No iPhone, abra Ajustes.*No Android, abra o Google Play/);
});

it.each(siteConfig.languages)('links the %s landing preview to its illustrated journal entries', (lang) => {
  const { meta, body } = readSourceDocument(path.join(DOCS_SRC_DIR, 'content/pages/page.home', lang + '.md'));
  const context = createRenderContext({ manifest, entryId: 'page.home', meta });
  const copy = meta.landingHero;
  const page = document.createElement('div');
  page.innerHTML = renderLanding(body, context);
  expect(page.querySelectorAll('.oh-dreams .rv-open')).toHaveLength(1);
  const hero = page.querySelector('header');
  const text = node => node.textContent.trim();
  expect(Array.from(hero.querySelectorAll('h1 span'), text)).toEqual([copy.title, copy.accent]);
  expect(text(hero.querySelector('.oh-kicker'))).toBe(copy.eyebrow);
  expect(text(hero.querySelector('.oh-hero-lede'))).toBe(copy.lede);
  expect(page.querySelector('.oh-manifesto-visual img').alt).toBe(meta.landingScreens.journal);
  const journal = page.querySelector('.oh-manifesto');
  expect(journal.querySelectorAll('p, li')).toHaveLength(0);
  expect(text(journal.querySelector('h2 em'))).toBeTruthy();
  const scene = journal.querySelector('.oh-landscape img');
  expect(scene.getAttribute('src')).toBe('/screenshot/journal-v1.webp');
  expect(scene.alt).toBe('');
  expect(scene.getAttribute('loading')).toBe('lazy');
  const horizon = page.querySelector('#oh-horizon').content;
  expect(page.querySelector('.oh-horizon')).toBeNull();
  for (const plane of ['.oh-clouds', '.oh-galaxy']) {
    const picture = horizon.querySelector(plane);
    expect(picture.querySelector('source[media]').srcset).toContain('-480-');
    expect(picture.querySelector('img').src).toContain('-960-');
    expect(picture.querySelector('img').alt).toBe('');
  }

  const excerpts = [...page.querySelectorAll('.oh-dream-excerpt')];
  expect(excerpts).toHaveLength(3);
  expect(page.querySelectorAll('.oh-starmap-dream')).toHaveLength(excerpts.length);
  for (const key of ['insight', 'question']) {
    const readings = excerpts.map(node => node.dataset[key]?.trim());
    expect(readings.every(Boolean)).toBe(true);
    expect(new Set(readings).size).toBe(excerpts.length);
  }

  const samples = [...hero.querySelectorAll('a[href^="#dream-"]')];
  expect(samples.map(link => link.hash)).toEqual(['#dream-harbour', '#dream-doors', '#dream-floating']);
  expect(samples.map(link => link.hidden)).toEqual([false, true, true]);
  for (const link of samples) {
    const dream = page.querySelector(link.hash);
    expect(link.querySelector('img').src).toBe(dream.querySelector('img').src);
    expect(text(link.querySelector('.oh-sample-title'))).toBe(text(dream.querySelector('h3')));
    expect(text(link.querySelector('.oh-sample-read'))).toBe(copy.read);
  }
  expect(hero.querySelector('[role="group"]').getAttribute('aria-label')).toBe(copy.excerpt);
  expect(hero.querySelector('[data-step="-1"]').getAttribute('aria-label')).toBe(copy.previous);
  expect(hero.querySelector('[data-step="1"]').getAttribute('aria-label')).toBe(copy.next);
  expect(hero.querySelector('[aria-live="polite"]').contains(samples[0])).toBe(true);

  const links = new Map(Array.from(hero.querySelectorAll('a'), link =>
    [link.querySelector('img.store-badge')?.alt || text(link), link.getAttribute('href')]));
  expect(links.get(context.locale.appStoreBadge)).toBe(siteConfig.storeLinks.iphoneBase);
  expect(links.get(context.locale.googlePlayBadge)).toBe(getAndroidStoreUrl(lang));
  expect(links.get(copy.how)).toBe('#' + page.querySelector('.oh-wake').id);
  const dictionary = manifest.collections.guides.entries['guide.dictionary'].locales[lang].path;
  expect([...links.values()]).not.toContain(dictionary);
  expect(page.querySelector('.oh-symbols-cta a').getAttribute('href')).toBe(dictionary);

  // The unenhanced page, keyboard and scroll journey all read in this order.
  const chapters = '.oh-wake-head, .oh-rec, .oh-manifesto, .oh-dreams, .oh-understand, .oh-dictionary, .oh-features, .oh-ending';
  expect([...page.querySelectorAll(chapters)]).toEqual(chapters.split(', ').map(selector => page.querySelector(selector)));
  const times = Array.from(page.querySelectorAll('.oh-index'), el => text(el).replace(/\D/g, ''));
  expect(times).toEqual(['710', '712', '714', '715']);
  expect(text(page.querySelector('.oh-rec-text'))).toBe(text(excerpts[0]));
  expect(page.querySelector('.oh-dream-title').textContent).toBe(meta.landingDreams.harbour.title);
  const shots = [...page.querySelectorAll('.phone-frame img')];
  expect(shots.map(img => path.basename(img.src, '.webp'))).toEqual([
    'journal', 'dream', 'analysis', 'atlas', 'trends', 'seals', 'dream',
  ]);
  for (const img of shots) {
    expect(img.getAttribute('src')).toContain('/' + lang + '/');
    expect(img.alt).toBeTruthy();
    expect(img.getAttribute('loading')).toBe('lazy');
  }
});

it.each(siteConfig.languages)('connects each %s story to its own words, symbols and local writer', (lang) => {
  const { meta, body } = readSourceDocument(path.join(DOCS_SRC_DIR, 'content/pages/page.home', lang + '.md'));
  const page = document.createElement('div');
  page.innerHTML = renderLanding(body, createRenderContext({ manifest, entryId: 'page.home', meta }));
  const entries = [...page.querySelectorAll('.oh-dream-slot .oh-dream')];
  const stories = [...page.querySelectorAll('.oh-starmap-dream')];
  const stars = [...page.querySelectorAll('.oh-star-item')];
  expect(entries.map(entry => entry.id)).toEqual(['dream-harbour', 'dream-floating', 'dream-doors']);
  expect(entries.map(entry => entry.dataset.symbols)).toEqual(['2,14', '1,2', '13,15,10']);
  expect(stars.map(star => Number(star.dataset.sym))).toEqual([1, 2, 14, 13, 10, 15]);
  expect(page.querySelector('.oh-starmap-progress, .oh-starmap-step, .oh-starmap-stat')).toBeNull();
  for (const [index, story] of stories.entries()) {
    const entry = entries[index];
    const ids = entry.dataset.symbols.split(',');
    expect(story.dataset.symbols).toBe(entry.dataset.symbols);
    expect(story.querySelector('h3').textContent).toBe(entry.querySelector('h3').textContent);
    expect(story.querySelector('.oh-starmap-text').textContent).toBe(entry.querySelector('.oh-dream-excerpt').textContent);
    expect(Array.from(story.querySelectorAll('mark.oh-sym-word'), word => word.dataset.sym).sort()).toEqual([...ids].sort());
    const links = [...page.querySelectorAll(`.oh-link[data-dream="${index}"]`)];
    expect(links).toHaveLength(ids.length * (ids.length - 1) / 2);
    for (const link of links) {
      expect(ids).toContain(link.dataset.a);
      expect(ids).toContain(link.dataset.b);
      expect(link.nextElementSibling.classList.contains('oh-link-tip')).toBe(true);
      expect(link.nextElementSibling.getAttribute('d')).toBe(link.getAttribute('d'));
    }
  }
  for (const star of stars) {
    const tooltip = star.querySelector('[role="tooltip"]');
    expect(star.querySelector('button').getAttribute('aria-describedby')).toBe(tooltip.id);
    const related = entries.filter(entry => entry.dataset.symbols.split(',').includes(star.dataset.sym));
    const lines = [...tooltip.querySelectorAll('li')];
    expect(lines).toHaveLength(related.length);
    related.forEach((entry, i) => expect(lines[i].textContent).toContain(entry.querySelector('h3').textContent));
  }
  expect(page.querySelectorAll('button.oh-dream-write')).toHaveLength(1);
  const write = page.querySelector('.oh-dreamspace-stage > button.oh-dream-write');
  expect(write.textContent.trim()).toBe(meta.landingDreams.write);
  expect(write.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  expect(write.hidden).toBe(true);
  expect(write.getAttribute('aria-haspopup')).toBe('dialog');
  const dialog = page.querySelector('dialog.oh-writer');
  const play = page.querySelector('.oh-preview .oh-dream-play');
  const words = JSON.parse(dialog.dataset.firstStar);
  expect(play.getAttribute('aria-haspopup')).toBe('dialog');
  expect(play.textContent.trim()).toBe(words.launch);
  expect(play.hidden).toBe(true);
  expect(dialog.querySelector('iframe').hasAttribute('srcdoc')).toBe(false);
  expect(Object.values(words).every(value => value.trim())).toBe(true);
  for (const key of ['heading', 'ownHint', 'myStar', 'ownTitle', 'seaTitle', 'forestTitle']) {
    expect(words[key].split('|').filter(Boolean)).toHaveLength(2);
  }
  expect(dialog.querySelector('h2').textContent).toBe(meta.landingDreams.writer.heading);
  expect(dialog.querySelector('iframe').getAttribute('sandbox')).toBe('allow-scripts allow-downloads');
  const sheet = dialog.querySelector('template').content;
  expect(sheet.querySelector('textarea').placeholder).toBe(meta.landingDreams.writer.prompt);
  expect(sheet.querySelector('button').textContent).toBe(meta.landingDreams.writer.save);
});

it.each(siteConfig.languages)('pairs the %s symbol links and landscapes with their atlas paintings', (lang) => {
  const { meta, body } = readSourceDocument(path.join(DOCS_SRC_DIR, 'content/pages/page.home', lang + '.md'));
  // Translators may reorder the keys independently of the art direction.
  meta.landingSymbols = Object.fromEntries(Object.entries(meta.landingSymbols).reverse());
  const page = document.createElement('div');
  page.innerHTML = renderLanding(body, createRenderContext({ manifest, entryId: 'page.home', meta }));
  const symbols = [
    'flying', 'water', 'door', 'forest', 'snake', 'spider', 'falling', 'teeth',
    'dog', 'cat', 'house', 'car', 'fire', 'death', 'chase', 'ocean',
  ];
  expect(Array.from(page.querySelectorAll('a.oh-symbol picture'), el => el.dataset.symbol)).toEqual(symbols);
  const mapImages = Array.from(page.querySelectorAll('.oh-starmap img'), img => img.getAttribute('src'));
  for (const id of symbols) {
    const href = manifest.collections.symbols.entries[`symbol.${id}`].locales[lang].path;
    const link = page.querySelector(`a.oh-symbol[href="${href}"]`);
    expect(link.querySelector('.oh-symbol-name').textContent.trim()).not.toBe('');
    expect(link.querySelector('.oh-symbol-q').textContent.trim()).not.toBe('');
    const image = link.querySelector('picture img[alt=""][loading="lazy"]');
    if (symbols.indexOf(id) < 4) {
      expect(image.getAttribute('src')).toBe(atlas[id].hero.webp[400]);
      expect(link.querySelector('picture source[type="image/avif"]').srcset).toContain(atlas[id].hero.avif[400]);
    } else if (['spider', 'snake'].includes(id)) {
      expect(image.getAttribute('src')).toBe(`/img/seo/symbols-v2/${id}-240w.webp`);
    } else {
      if (['chase', 'ocean', 'falling'].includes(id)) expect(mapImages).toContain(image.getAttribute('src'));
      expect(image.getAttribute('src')).toContain(`/${id === 'chase' ? 'chased' : id}-160w.webp`);
    }
  }

  for (const [section, id] of [['.oh-wake-head', 'sky'], ['.oh-ending', 'moon']]) {
    const picture = page.querySelector(`${section} picture.oh-landscape`);
    const image = picture.querySelector('img[alt=""][loading="lazy"]');
    expect(Object.values(atlas[id].hero.webp)).toContain(image.getAttribute('src'));
    expect(picture.querySelector('source[media]').srcset).toContain(`/${id}/portrait-`);
    const layers = page.querySelector(`${section} .oh-foreground`).content;
    expect(layers.querySelector('.oh-stardust img').getAttribute('src')).toBe(atlas.night.layer.webp[960]);
    expect(layers.querySelector('.oh-mist img').getAttribute('src')).toBe(atlas[id].accent.webp[960]);
  }
});
