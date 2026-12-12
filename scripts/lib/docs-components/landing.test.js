/** @jest-environment jsdom */

const path = require('node:path');
const manifest = require('../../../data/site-manifest.json');
const atlas = require('../../../docs-src/config/symbol-atlas-six-assets.json');
const { DOCS_SRC_DIR, getAndroidStoreUrl, siteConfig } = require('../docs-site-config');
const { readSourceDocument } = require('../docs-source-utils');
const { createRenderContext } = require('./context');
const { renderLanding } = require('./landing');

it.each(siteConfig.languages)('links the %s landing preview to its illustrated journal entries', (lang) => {
  const { meta, body } = readSourceDocument(path.join(DOCS_SRC_DIR, 'content/pages/page.home', lang + '.md'));
  const context = createRenderContext({ manifest, entryId: 'page.home', meta });
  const copy = meta.landingHero;
  const page = document.createElement('div');
  page.innerHTML = renderLanding(body, context);
  const hero = page.querySelector('header');
  const text = node => node.textContent.trim();
  expect(Array.from(hero.querySelectorAll('h1 span'), text)).toEqual([copy.title, copy.accent]);
  expect(text(hero.querySelector('.oh-kicker'))).toBe(copy.eyebrow);
  expect(text(hero.querySelector('.oh-hero-lede'))).toBe(copy.lede);
  expect(page.querySelector('.phone-frame img').alt).toBe(copy.journalAlt);
  const horizon = page.querySelector('#oh-horizon').content;
  expect(page.querySelector('.oh-horizon')).toBeNull();
  for (const plane of ['.oh-clouds', '.oh-galaxy']) {
    const picture = horizon.querySelector(plane);
    expect(picture.querySelector('source[media]').srcset).toContain('-480-');
    expect(picture.querySelector('img').src).toContain('-960-');
    expect(picture.querySelector('img').alt).toBe('');
  }

  const excerpts = [...page.querySelectorAll('.oh-dream-excerpt')];
  expect(excerpts).toHaveLength(10);
  expect(page.querySelectorAll('.oh-starmap-dream')).toHaveLength(excerpts.length);
  for (const key of ['insight', 'question']) {
    const readings = excerpts.map(node => node.dataset[key]?.trim());
    expect(readings.every(Boolean)).toBe(true);
    expect(new Set(readings).size).toBe(excerpts.length);
  }

  const samples = [...hero.querySelectorAll('a[href^="#dream-"]')];
  expect(samples.map(link => link.hash)).toEqual(['#dream-floating', '#dream-doors', '#dream-harbour']);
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

  const links = new Map(Array.from(hero.querySelectorAll('a'), link => [text(link), link.getAttribute('href')]));
  expect(links.get(copy.download)).toBe(getAndroidStoreUrl(lang));
  expect(links.get(copy.dictionary)).toBe(manifest.collections.guides.entries['guide.dictionary'].locales[lang].path);
  expect(links.get(copy.how)).toBe('#' + page.querySelector('[data-chapter="manifesto"]').id);
});

it.each(siteConfig.languages)('pairs the %s symbol links and landscapes with their atlas paintings', (lang) => {
  const { meta, body } = readSourceDocument(path.join(DOCS_SRC_DIR, 'content/pages/page.home', lang + '.md'));
  // Translators may reorder the keys independently of the art direction.
  meta.landingSymbols = Object.fromEntries(Object.entries(meta.landingSymbols).reverse());
  const page = document.createElement('div');
  page.innerHTML = renderLanding(body, createRenderContext({ manifest, entryId: 'page.home', meta }));
  const symbols = [
    'water', 'falling', 'flying', 'teeth', 'snake', 'spider', 'dog', 'cat',
    'house', 'car', 'door', 'fire', 'death', 'chase', 'ocean', 'forest',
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
      expect(mapImages).toContain(image.getAttribute('src'));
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
