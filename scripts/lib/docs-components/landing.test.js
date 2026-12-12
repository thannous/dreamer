/** @jest-environment jsdom */

const path = require('node:path');
const manifest = require('../../../data/site-manifest.json');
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
