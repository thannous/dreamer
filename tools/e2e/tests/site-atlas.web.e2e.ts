import { readFileSync } from 'node:fs';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { NEW_SYMBOL_PACKS, visitAtlas, ATLAS_SIX_PAUSE, answerAnalytics, expectMovingPaintings, expectReducedSurfaces, expectSixScene, mediaPathname, motionIntervals, readAtlasSix, readSixScene, readMotionStates, readSurfaces, scrollToY, surfaceNamed } from '../site-fixtures';

test.beforeEach(answerAnalytics);

// The French atlas pages after the tiger, read as the same atlas, with the tiger's grounds, type
// and UI colours, and the tiger's three kinds of painting: the hero, a cut-out side illustration
// beside the meaning and a thumbnail per scene. Every painting carries two distinct raster effects,
// channel a (layer) and channel b (accent). The list is literal: a page joins it only once it is
// approved. The journeys need the delivered paintings and textures
// (docs-src/config/symbol-atlas-six-assets.json).
const ATLAS_PAGES = [
  // First batch.
  { id: 'snake', slug: 'serpent', scenes: ['morsure', 'calme', 'mue'] },
  { id: 'ocean', slug: 'mer', scenes: ['calme', 'tempete', 'vague'] },
  { id: 'forest', slug: 'foret', scenes: ['sombre', 'perdu', 'chemin'] },
  { id: 'house', slug: 'maison', scenes: ['inconnue', 'enfance', 'pieces'] },
  { id: 'falling', slug: 'chute', scenes: ['hauteur', 'sursaut', 'voler'] },
  { id: 'butterfly', slug: 'papillon', scenes: ['pose', 'chrysalide', 'prisonnier'] },
  // Second batch: the moon (the witness), then the five others.
  { id: 'moon', slug: 'lune', scenes: ['pleine', 'croissant', 'double'] },
  { id: 'door', slug: 'porte', scenes: ['ouverte', 'verrouillee', 'choix'] },
  { id: 'fire', slug: 'feu', scenes: ['reconfort', 'incendie', 'fumee'] },
  { id: 'bird', slug: 'oiseau', scenes: ['libre', 'cage', 'chant'] },
  { id: 'train', slug: 'train', scenes: ['voyage', 'gare', 'tunnel'] },
  { id: 'clock', slug: 'horloge', scenes: ['arretee', 'aiguilles', 'clocher'] },
  // Third batch.
  { id: 'water', slug: 'eau', scenes: ['claire', 'trouble', 'montee'] },
  { id: 'dog', slug: 'chien', scenes: ['poursuite', 'familier', 'meute'] },
  { id: 'teeth', slug: 'dents', scenes: ['chute', 'casse', 'repousse'] },
  { id: 'flying', slug: 'voler', scenes: ['libre', 'difficile', 'ras-sol'] },
  { id: 'car', slug: 'voiture', scenes: ['conduite', 'passager', 'panne'] },
  { id: 'bridge', slug: 'pont', scenes: ['traversee', 'rupture', 'hesitation'] },
  // Fourth batch.
  { id: 'cat', slug: 'chat', scenes: ['affectueux', 'griffes', 'noir'] },
  { id: 'mountain', slug: 'montagne', scenes: ['ascension', 'sommet', 'obstacle'] },
  { id: 'key', slug: 'cle', scenes: ['trouver', 'perdre', 'serrure'] },
  { id: 'rain', slug: 'pluie', scenes: ['douce', 'averse', 'fenetre'] },
  { id: 'stairs', slug: 'escalier', scenes: ['monter', 'descendre', 'infini'] },
  { id: 'mirror', slug: 'miroir', scenes: ['reflet', 'brise', 'absent'] },
  // Fifth batch.
  { id: 'horse', slug: 'cheval', scenes: ['balade', 'emballe', 'liberte'] },
  { id: 'castle', slug: 'chateau', scenes: ['exploration', 'grille', 'ruine'] },
  { id: 'stars', slug: 'etoiles', scenes: ['ciel', 'filante', 'guide'] },
  { id: 'flowers', slug: 'fleurs', scenes: ['bouquet', 'fanees', 'prairie'] },
  { id: 'baby', slug: 'bebe', scenes: ['soins', 'pleurs', 'trouver'] },
  { id: 'storm', slug: 'orage', scenes: ['approche', 'expose', 'abri'] },
  // Sixth batch.
  { id: 'wolf', slug: 'loup', scenes: ['solitaire', 'meute', 'poursuite'] },
  { id: 'elevator', slug: 'ascenseur', scenes: ['montee', 'descente', 'bloque'] },
  { id: 'candle', slug: 'bougie', scenes: ['seule', 'anniversaire', 'ceremonie'] },
  { id: 'book', slug: 'livre', scenes: ['illisible', 'blanches', 'bibliotheque'] },
  { id: 'snow', slug: 'neige', scenes: ['chute', 'bloque', 'marche'] },
  { id: 'desert', slug: 'desert', scenes: ['seul', 'tempete', 'oasis'] },
] as const;

type SixData = {
  symbols: Array<{ id: string; relatedSymbols?: string[]; fr: { slug: string; askYourself: string[]; faq: unknown[] } }>;
};

function loadAtlasSources() {
  const catalog = JSON.parse(readFileSync(new URL('../../../data/dream-symbols.json', import.meta.url), 'utf8')) as SixData;
  const extended = JSON.parse(readFileSync(new URL('../../../data/dream-symbols-extended.json', import.meta.url), 'utf8')) as {
    symbols: Record<string, { fr: { fullInterpretation: string; variations: Array<{ context: string; meaning: string }> } }>;
  };
  const flat = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, '');
  return (id: string) => {
    const symbol = catalog.symbols.find(item => item.id === id)!;
    return {
      paragraphs: (extended.symbols[id].fr.fullInterpretation.match(/<p>[\s\S]*?<\/p>/g) ?? []).map(flat),
      variations: extended.symbols[id].fr.variations.map(v => flat(v.meaning)),
      questions: symbol.fr.askYourself.length,
      faq: symbol.fr.faq.length,
    };
  };
}

// Read every published block, including on pages that share a tested layout.
async function readAtlasBlocks(path: string) {
  let doc = document;
  if (path !== location.pathname) {
    const response = await fetch(path, { mode: 'same-origin', redirect: 'error' });
    if (!response.ok) throw new Error(path + ' returned ' + response.status);
    doc = new DOMParser().parseFromString(await response.text(), 'text/html');
  }
  const flat = (node: Element | null) => (node?.textContent ?? '').replace(/\s+/g, '');
  return {
    zones: { meaning: flat(doc.querySelector('.atlas-lead')) + flat(doc.querySelector('#meaning .prose')),
      lecture: flat(doc.querySelector('.reading-more')), variations: flat(doc.querySelector('#scenes')) },
    counts: {
      opening: doc.querySelectorAll('#meaning .prose > p:not(.scene-links)').length,
      continuation: doc.querySelectorAll('.reading-more > p').length,
      variations: doc.querySelectorAll('#scenes .detail').length,
      questions: doc.querySelectorAll('#questions li').length,
      faq: doc.querySelectorAll('#faq .faq-row').length,
      faqSchema: Array.from(doc.querySelectorAll('script[type="application/ld+json"]'))
        .map(node => JSON.parse(node.textContent!)).find(node => node['@type'] === 'FAQPage')?.mainEntity.length ?? 0,
      thumbnails: doc.querySelectorAll('#scenes .mini[data-living-surface]').length,
    },
  };
}

test('French symbol readings keep natural titles when shared', async ({ app, browser }) => {
  for (const [slug, opening] of [
    ['argent', 'Rêver d’argent'],
    ['abandon', 'Rêver d’abandon'],
    ['hotel', 'Rêver d’hôtel'],
    ['yeux', 'Rêver d’yeux'],
    ['hibou', 'Rêver de hibou'],
    ['noel', 'Rêver de Noël'],
  ]) {
    await app.open('/fr/symboles/' + slug + '.html');
    const titles = await browser.evaluate(() => ({
      tab: document.title,
      og: document.querySelector('meta[property="og:title"]')?.getAttribute('content') ?? null,
      twitter: document.querySelector('meta[name="twitter:title"]')?.getAttribute('content') ?? null,
    }));
    expect(titles.tab.replace(/\s+/g, ' ').startsWith(opening + ' '), slug).toBe(true);
    expect(titles.tab, slug).toBe(titles.og + ' | Noctalia');
    expect(titles.twitter, slug).toBe(titles.og);
  }
});

test('French symbol readings keep the Christmas variations and FAQ in a shorter entry', async ({ app, browser }) => {
  await app.open('/fr/symboles/noel.html');
  const reading = await browser.evaluate(() => {
    const paragraphs = Array.from(document.querySelectorAll('#meaning .prose > p'));
    const faq = Array.from(document.querySelectorAll('#faq .answer p'), node => node.textContent!.trim());
    const schema = Array.from(document.querySelectorAll('script[type="application/ld+json"]'))
      .map(node => JSON.parse(node.textContent!)).find(node => node['@type'] === 'FAQPage');
    return {
      paragraphs: paragraphs.map(node => node.textContent!.trim().split(/\s+/).length),
      variations: document.querySelectorAll('#scenes .detail .sens-scene').length,
      faq,
      answers: schema.mainEntity.map((item: { acceptedAnswer: { text: string } }) => item.acceptedAnswer.text),
      text: document.querySelector('main')!.textContent!.replace(/\s+/g, ' '),
      prompts: Array.from(document.querySelectorAll('#questions li'), item => item.textContent!.replace(/\s+/g, ' ')),
      invitations: Array.from(document.querySelectorAll('article .atlas-keep'), item => item.id),
      related: Array.from(document.querySelectorAll('#associes .associes-liens a'), link => link.getAttribute('href')),
    };
  });
  expect(reading.paragraphs.length).toBe(3);
  expect(Math.max(...reading.paragraphs)).toBeLessThan(60);
  expect(reading.variations).toBe(6);
  // The searched questions come first, then the ones the reading leaves open.
  expect(reading.faq.length).toBe(7);
  expect(reading.faq).toEqual(reading.answers);
  expect(reading.text).not.toMatch(/pas une règle|pas des prédictions|ne prédit|pas un sens universel/i);
  expect(reading.invitations).toEqual(['garder-noctalia']);
  expect(reading.prompts.length).toBe(3);
  expect(reading.prompts[2]).toBe('Quelle émotion m’est restée au réveil ?');
  expect(reading.related).toEqual(['cadeau', 'repas-de-famille', 'fete', 'neige', 'defunt'].map(slug => '/fr/symboles/' + slug));
});

test('Christmas readers return to their sentence or FAQ without changing the selected scene', async ({ app, browser, screen }) => {
  for (const width of [1440, 390]) {
    await browser.setViewport({ width, height: 900 });
    await app.open('/fr/symboles/noel.html#scene-pere-noel');
    if (width === 1440) await screen.getByRole('button', { name: 'Continuer sans mesure', exact: true }).tap();
    await expect(browser.locator('#texte-4')).toBeVisible();
    const order = await browser.evaluate(() => Array.from(document.querySelectorAll('article section'), node => node.id));
    expect(order).toEqual(width === 390 ? ['meaning','scenes','questions','faq','associes'] : ['meaning','questions','scenes','faq','associes']);
    for (const selector of ['#meaning a[href="#scene-sapin"]', '#faq a[href="#scene-seul"]']) {
      if (selector.startsWith('#faq')) await browser.locator('#faq details:has(a[href="#scene-seul"]) summary').tap();
      await browser.evaluate(async (s: string) => {
        const link = document.querySelector(s)!;
        const row = link.closest('details');
        if (row) await Promise.all(row.getAnimations({ subtree: true }).map(animation => animation.finished.catch(() => {})));
        link.scrollIntoView({ block: 'center', behavior: 'instant' });
        return scrollY;
      }, selector);
      const state = () => browser.evaluate(() => [scrollY, location.hash, document.querySelector('.choix[aria-expanded=true]')?.id ?? null]);
      const before = await state();
      await browser.locator(selector).tap();
      const label = selector.startsWith('#faq') ? 'Passer Noël seul' : 'Un sapin de Noël décoré';
      await expect(screen.getByRole('dialog', { name: label })).toBeVisible();
      await expect(browser.locator('#lecteur .nom-scene')).toHaveText(label);
      await expect(browser.locator('#lecteur footer')).toBeHidden();
      await expect(browser.locator('#lecteur .sens-scene > p:not(.nom-scene)')).toHaveCount(2);
      await screen.getByRole('button', { name: 'Fermer', exact: true }).tap();
      await expect.poll(() => browser.evaluate((s: string) => document.querySelector(s) === document.activeElement, selector)).toBe(true);
      expect(await state()).toEqual(before);
      if (selector.startsWith('#faq')) await browser.locator('#faq details[open] summary').tap();
    }
    await browser.locator('.open-scenes').tap();
    await expect(browser.locator('#lecteur .nom-scene')).toHaveText('Le père Noël');
    await browser.locator('#lecteur .suivante').tap();
    await expect(browser.locator('#lecteur .nom-scene')).toHaveText('Passer Noël seul');
    await browser.locator('#lecteur .fermer').tap();
    await expect(browser.locator('#texte-5')).toBeVisible();
  }
});

// Two balanced groups keep the two longest journeys runnable in parallel.
// Derive both from the same approved list so a new page cannot fall between groups.
const middle = Math.ceil(ATLAS_PAGES.length / 2);
for (const [index, pages] of [ATLAS_PAGES.slice(0, middle), ATLAS_PAGES.slice(middle)].entries()) {
  const part = ' (part ' + (index + 1) + '/2)';
  test('the French atlas keeps every published block and its layouts show the chosen reading' + part, { timeout: 300_000 }, async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 2560, height: 1440 });
    await app.open('/fr/symboles/tigre.html');
    await expect(screen.getByRole('heading', { level: 1 })).toBeVisible();
    const tiger = await browser.evaluate(readAtlasSix);
    const atlasSixSource = loadAtlasSources();
    for (const page of pages) {
      const pack = NEW_SYMBOL_PACKS.find(entry => entry.id === page.id);
      expect([pack?.slug, pack?.scenes], page.id).toEqual([page.slug, page.scenes]);
      const source = atlasSixSource(page.id);
      const path = '/fr/symboles/' + page.slug + '.html';
      const visit = visitAtlas(page.id);
      if (visit) {
        await app.open(path);
        await expect(screen.getByRole('heading', { level: 1 })).toBeVisible();
      }
      const blocks = await browser.evaluate(readAtlasBlocks, path);
      // Every paragraph (method included), card, question and answer.
      expect(blocks.counts).toEqual({
        opening: 1, continuation: source.paragraphs.length - 1, variations: source.variations.length,
        questions: source.questions, faq: source.faq, faqSchema: source.faq, thumbnails: 3,
      });
      source.paragraphs.forEach((paragraph, index) => {
        expect(blocks.zones[index ? 'lecture' : 'meaning'].includes(paragraph), `${page.id} paragraph ${index + 1} is whole`).toBe(true);
      });
      source.variations.forEach(meaning => expect(blocks.zones.variations.includes(meaning)).toBe(true));
      if (!visit) continue;
      const wide = await browser.evaluate(readAtlasSix);
      // About 90 % of 2560 px, the index beside the plate, the reading beside the list.
      expect(wide.overflow).toBe(false);
      expect(wide.article!.width).toBeGreaterThanOrEqual(wide.viewport.width * 0.88);
      expect(wide.rail!.right).toBeLessThanOrEqual(wide.list!.left);
      expect(wide.reflection!.left).toBeGreaterThanOrEqual(wide.list!.right);
      expect(wide.reflection!.top).toBeLessThan(wide.list!.bottom);
      expect(wide.colours).toEqual(tiger.colours);
      // The cut-out side illustration beside the meaning, the scene thumbnails clear of their labels.
      expect(wide.plate).toBe('plate');
      expect(wide.decor!.left).toBeGreaterThanOrEqual(wide.reading!.right);
      expect(wide.thumbsClear).toEqual([true, true, true]);
      expectSixScene(await browser.evaluate(readSixScene), page.scenes[0]);
      await app.screenshot('atlas-six-' + page.id + '-2560');

      // Click a choice, navigate the expanded set, then wrap to the start.
      const options = browser.locator('.choix');
      await options.nth(1).tap();
      expectSixScene(await browser.evaluate(readSixScene), page.scenes[1]);
      await options.nth(1).press('ArrowDown');
      expectSixScene(await browser.evaluate(readSixScene), page.scenes[2]);
      await options.nth(2).press('End');
      await browser.keyboard.press('ArrowDown');
      expectSixScene(await browser.evaluate(readSixScene), page.scenes[0]);
    }
  });

  test('French atlas layouts animate two effects on screen and stop off screen or with reduced motion' + part, { timeout: 300_000 }, async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 1920, height: 1080 });
    for (const page of pages) {
      if (!visitAtlas(page.id)) continue;
      await app.open('/fr/symboles/' + page.slug + '.html');
      await expect(screen.getByRole('heading', { level: 1 })).toBeVisible();
      await browser.emulateMedia({ reducedMotion: 'no-preference' });
      const config = await browser.evaluate(readAtlasSix).then(read => read.config);
      expect(config?.surfaces.map(surface => surface.name).filter(name => !name.startsWith('symbole-')).sort(), `${page.id}: every painting has its two effects`)
        .toEqual(['hero', 'plate', ...page.scenes.flatMap(scene => ['scene-' + scene, 'scene-' + scene + '-expanded'])].sort());
      // Explicit texture ids: on every painting, channel a is this page's own layer and channel b its own accent.
      for (const surface of config!.surfaces) {
        if (surface.name.startsWith('symbole-')) continue; // Related paintings are checked by checkPackDocuments.
        for (const [scene, { layers }] of Object.entries(surface.scenes)) {
          expect(layers.map(layer => [layer.channel, mediaPathname(layer.src).replace(/-\d+-[0-9a-f]{12}\.\w+$/, '')]), `${page.id} ${surface.name} ${scene}`)
            .toEqual([['a', `/img/symbols/atlas-six-v2/${page.id}/layer`], ['b', `/img/symbols/atlas-six-v2/${page.id}/accent`]]);
        }
      }

      await expectMovingPaintings(browser, page.id, ['hero'], 15_000);
      const hero = await browser.evaluate(readAtlasSix);
      expect(hero.scene).toBe('landscape');
      expect(hero.src.includes(config!.surfaces[0].scenes.landscape.match)).toBe(true);
      expect(hero.properties.every(property => property === 'opacity' || property === 'transform')).toBe(true);
      expect(hero.unbalanced).toEqual([]);
      expect([hero.paintingAnimations, hero.figureShift]).toEqual([0, 0]);
      // Measured depth: the painting follows a fixed share of the scroll, never zoomed.
      const down = 300;
      expect(await browser.evaluate(scrollToY, down)).toBe(down);
      await expect.poll(() => browser.evaluate(readAtlasSix).then(read => Math.abs(read.figureShift - down * config!.surfaces[0].depth!) <= 0.5), { intervals: motionIntervals }).toBe(true);

      // The side illustration beside the meaning, then the thumbnails: each runs on its own while the
      // hero, scrolled away, rests.
      await browser.evaluate(() => { document.querySelector('[data-living-surface="plate"]')!.scrollIntoView({ block: 'center', behavior: 'instant' }); return window.scrollY; });
      await expectMovingPaintings(browser, page.id, ['plate'], 15_000);
      await browser.evaluate(() => { document.querySelectorAll('.choix')[1].scrollIntoView({ block: 'center', behavior: 'instant' }); return window.scrollY; });
      await expectMovingPaintings(browser, page.id, page.scenes.map(scene => 'scene-' + scene), 15_000);
      await expect.poll(() => browser.evaluate(readMotionStates).then(all => [surfaceNamed(all, 'hero').state, surfaceNamed(all, 'hero').reasons])).toEqual(['paused', ['offscreen']]);
      expect((await browser.evaluate(readAtlasSix)).thumbsClear).toEqual([true, true, true]);
      await app.screenshot('atlas-six-' + page.id + '-scenes-1920');

      // No pause control (owner decision) on any painting or group of paintings.
      expect(await browser.evaluate(() => document.querySelectorAll('.symbol-hero button, [data-living-surface] button, .atlas-scenes button:not(.choix, .open-scenes), .slp-toggle').length)).toBe(0);
      expect(await screen.getByRole('button', { name: ATLAS_SIX_PAUSE }).count()).toBe(0);
      // Back at the top the hero runs again, and the thumbnails, now off screen, stop.
      expect(await browser.evaluate(scrollToY, 0)).toBe(0);
      await expect.poll(() => browser.evaluate(readMotionStates).then(all => [surfaceNamed(all, 'hero').state, ...page.scenes.map(scene => surfaceNamed(all, 'scene-' + scene).reasons.join(' '))]))
        .toEqual(['running', 'offscreen', 'offscreen', 'offscreen']);

      // A live reduced-motion preference stops every painting; back to none, the hero on screen runs again.
      await browser.emulateMedia({ reducedMotion: 'reduce' });
      await expectReducedSurfaces(browser);
      expect((await browser.evaluate(readAtlasSix)).playStates).toEqual([]);
      await app.screenshot('atlas-six-' + page.id + '-reduced-1920');
      await browser.emulateMedia({ reducedMotion: 'no-preference' });
      await expect.poll(() => browser.evaluate(readMotionStates).then(all => surfaceNamed(all, 'hero').state)).toBe('running');
    }
    if (index === 1) {
      await browser.emulateMedia({ reducedMotion: 'no-preference' });
      // Deer now has a complete pack. Keep a concrete late-pack
      // counterexample here: treating it as an unillustrated article would hide its
      // side painting, three scenes and common motion engine.
      await app.open('/en/symbols/deer.html');
      await expect(screen.getByRole('heading', { level: 1 })).toBeVisible();
      await expect.poll(() => browser.evaluate(readMotionStates).then(all => surfaceNamed(all, 'hero')?.state)).toBe('running');
      expect(surfaceNamed(await browser.evaluate(readSurfaces, ['hero']), 'hero').channels).toEqual(['a', 'b']);
      expect(await browser.evaluate(() => document.querySelectorAll('.atlas-decor, .choix .mini[data-living-surface]').length)).toBe(4);
      await browser.evaluate(() => { document.querySelector('[data-living-surface="plate"]')!.scrollIntoView({ block: 'center', behavior: 'instant' }); return window.scrollY; });
      await expect.poll(() => browser.evaluate(readMotionStates).then(all => surfaceNamed(all, 'plate')?.state)).toBe('running');
      expect(surfaceNamed(await browser.evaluate(readSurfaces, ['plate']), 'plate').opaque.every(count => count > 0)).toBe(true);
      await app.screenshot('symbol-deer-complete-pack-1920');
    }
  });
}

test('a scene thumbnail that failed before its effects start keeps its choice, and the other paintings keep running', { timeout: 120_000 }, async ({ app, browser, screen }) => {
  // Thumbnails are lazy: the browser fetches one (here, refused) well before it comes near enough
  // for its effects to start, which then find an image that has already failed.
  const page = ATLAS_PAGES[0];
  const broken = 'scene-' + page.scenes[0];
  await browser.setViewport({ width: 1920, height: 1080 });
  await browser.route('**/img/symbols/atlas-six-v2/' + page.id + '/' + broken + '-*', route => route.fulfill({ status: 404, body: '' }));
  await app.open('/fr/symboles/' + page.slug + '.html');
  await expect(screen.getByRole('heading', { level: 1 })).toBeVisible();
  const thumb = (name: string) => browser.evaluate((selector: string) => {
    const node = document.querySelector<HTMLElement>(selector)!;
    const img = node.querySelector('img')!;
    return { living: node.getAttribute('data-living'), failed: img.complete && img.naturalWidth === 0, stages: node.querySelectorAll('.slp-stage').length };
  }, `[data-living-surface="${name}"]`);
  await expect.poll(() => thumb(broken).then(read => [read.failed, read.living]), { timeout: 15_000 }).toEqual([true, null]);

  await browser.evaluate(() => { document.querySelectorAll('.choix')[1].scrollIntoView({ block: 'center', behavior: 'instant' }); return window.scrollY; });
  await expect.poll(() => thumb(broken).then(read => [read.living, read.stages]), { timeout: 15_000 }).toEqual(['off', 0]);
  await expect.poll(() => browser.evaluate(readMotionStates).then(all => page.scenes.slice(1).map(scene => surfaceNamed(all, 'scene-' + scene).state)), { timeout: 15_000 }).toEqual(['running', 'running']);
  // The choice still works from the keyboard and the mouse.
  await browser.locator('.choix').nth(0).press('ArrowDown');
  expectSixScene(await browser.evaluate(readSixScene), page.scenes[1]);
  await browser.locator('.choix').nth(0).tap();
  expectSixScene(await browser.evaluate(readSixScene), page.scenes[0]);
  await app.screenshot('atlas-six-' + page.id + '-broken-thumbnail-1920');
});

// The depth relief (js/symbol-relief) rides on the same paintings: Noël keeps its tuned scene effects
// (docs-src/config/symbol-relief.json), fire moves its painted matter through a mask (symbol-matter.json). A visitor's graphics card draws it; this journey's browser draws
// WebGL in software, which the pages refuse by design, so the journey forces it on and lifts its
// frame-rate guard (window.SymbolReliefOptions, read before the page starts).
for (const page of [
  { id: 'christmas', slug: 'noel', title: 'Noël', scene: 'a-decorated-christmas-tree', maps: 2 },
  { id: 'fire', slug: 'feu', title: 'Feu', scene: 'reconfort', maps: 3 },
]) test(`the depth relief takes over the ${page.id} hero and its opened scene, and hands the paintings back with reduced motion`, { timeout: 240_000 }, async ({ app, browser, screen }) => {
  const scene = `[data-living-surface="scene-${page.scene}-expanded"]`;
  await browser.setViewport({ width: 1440, height: 900 });
  await browser.addInitScript(() => { Object.assign(window, { SymbolReliefOptions: { software: true, unguarded: true } }); });
  await app.open(`/fr/symboles/${page.slug}.html`);
  await browser.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(screen.getByRole('heading', { level: 1 })).toHaveText(page.title);
  const relief = (selector: string) => browser.evaluate((query: string) => {
    const node = document.querySelector<HTMLElement>(query)!;
    const canvas = node.querySelector<HTMLCanvasElement>('canvas.srl-canvas');
    const stage = node.querySelector<HTMLElement>('.slp-stage');
    const frame = node.querySelector('img')!.getBoundingClientRect();
    const drawn = canvas?.getBoundingClientRect();
    return {
      state: node.getAttribute('data-relief'),
      // The canvas covers the painting exactly, so the page's own image never shows beside it.
      shown: !!drawn && getComputedStyle(canvas!).opacity === '1' && Math.abs(drawn.width - frame.width) < 1 && Math.abs(drawn.height - frame.height) < 1,
      living: stage ? getComputedStyle(stage).visibility : null,
    };
  }, selector);
  const level = () => browser.evaluate(() => {
    const page = (window as unknown as { SymbolRelief: { page: Record<'hero' | 'scene', { state: { status: string; post?: boolean } } | null> } }).SymbolRelief.page;
    return [page.hero, page.scene].map(relief => (relief ? [relief.state.status, relief.state.post === true] : null));
  });

  // The hero: the relief draws the painting at the level served on the site, the shared layers step aside.
  await expect.poll(() => relief('.symbol-hero'), { timeout: 90_000 }).toEqual({ state: 'running', shown: true, living: 'hidden' });
  expect(await level()).toEqual([['ready', true], null]);
  // Its depth and its extended background, plus the mask of the moving matter; never the other framing's.
  const maps = await browser.evaluate(() => [...new Set(performance.getEntriesByType('resource').map(entry => new URL(entry.name).pathname).filter(path => /\/symbol-relief\/maps\/.*-(?:hero|portrait)/.test(path)))]);
  expect([maps.length, maps.every(path => path.includes(`/${page.id}-hero`))]).toEqual([page.maps, true]);
  const wide = await browser.evaluate(readAtlasSix);
  expect([wide.scene, wide.src.includes(`/${page.id}/hero-`), wide.overflow, wide.paintingAnimations]).toEqual(['landscape', true, false, 0]);
  await app.screenshot(`atlas-relief-${page.id}-hero-1440`);

  // The opened scene takes its own relief once it nears the screen; the hero, now off screen, stops drawing.
  await browser.evaluate((query: string) => { document.querySelector(query)!.scrollIntoView({ block: 'center', behavior: 'instant' }); return window.scrollY; }, scene);
  await expect.poll(() => relief(scene), { timeout: 90_000 }).toEqual({ state: 'running', shown: true, living: 'hidden' });
  expect(await level()).toEqual([['ready', true], ['ready', true]]);
  expect((await relief('.symbol-hero')).state).toBe('paused');
  await app.screenshot(`atlas-relief-${page.id}-scene-1440`);

  // Reduced motion: both canvases leave, every painting is the page's own again and nothing moves.
  await browser.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => Promise.all([relief(scene), relief('.symbol-hero')]), { timeout: 15_000 })
    .toEqual([{ state: 'reduced', shown: false, living: 'visible' }, { state: 'reduced', shown: false, living: 'visible' }]);
  // Mount the lazy paintings at the end of the page with reduced motion already enabled.
  await browser.evaluate(() => {
    document.querySelector('#associes')!.scrollIntoView({ block: 'center', behavior: 'instant' });
    return scrollY;
  });
  await expectReducedSurfaces(browser);
});

test('phone readers reach the French atlas scenes below the fixed navigation', { timeout: 300_000 }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  for (const page of ATLAS_PAGES) {
    if (!visitAtlas(page.id)) continue;
    await app.open('/fr/symboles/' + page.slug + '.html');
    await expect(screen.getByRole('heading', { level: 1 })).toBeVisible();
    let phone!: ReturnType<typeof readAtlasSix>;
    await expect.poll(async () => {
      phone = await browser.evaluate(readAtlasSix);
      return phone.living;
    }, { timeout: 15_000, intervals: motionIntervals }).toBe('ready');
    expect([phone.hero.top, phone.overflow, phone.objectFit]).toEqual([0, false, 'cover']);
    expect(phone.hero.height).toBeCloseTo(844 * 0.75, 0);
    // The dedicated portrait painting with its two effects, never cropped sideways beyond 1 %.
    expect(phone.src).toMatch(new RegExp('/atlas-six-v2/' + page.id + '/portrait-[0-9]+-[0-9a-f]{12}\\.(?:avif|webp)$'));
    expect(phone.painted).toBeLessThanOrEqual(phone.viewport.width * 1.01);
    expect(phone.scene).toBe('portrait');
    // The hero can be ready one frame before its two cloned textures have dimensions.
    let portrait!: Awaited<ReturnType<typeof readSurfaces>>[number];
    await expect.poll(async () => {
      portrait = surfaceNamed(await browser.evaluate(readSurfaces, ['hero']), 'hero');
      return portrait?.decoded;
    }, { timeout: 15_000, intervals: motionIntervals, message: `${page.id}: the portrait textures have loaded` }).toBe(true);
    expect(portrait.channels).toEqual(['a', 'b']);
    expect(portrait.stretch.every(gap => gap < 0.01), `${page.id}: the portrait's textures keep their ratio`).toBe(true);
    expect(phone.navGround).toBe('rgba(0, 0, 0, 0)');
    await app.screenshot('atlas-six-' + page.id + '-390');
    expect(await browser.evaluate(scrollToY, 900)).toBe(900);
    await expect.poll(() => browser.evaluate(() => getComputedStyle(document.querySelector('#navbar')!).backgroundColor), { intervals: motionIntervals }).toMatch(/^rgba\(10, 5, 20, 0\.9\d*\)$/);
    // The thumbnails run below; the side illustration is neither shown nor fetched on a phone.
    await browser.evaluate(() => { document.querySelectorAll('.choix')[1].scrollIntoView({ block: 'center', behavior: 'instant' }); return window.scrollY; });
    await expect.poll(() => browser.evaluate(readMotionStates).then(all => page.scenes.map(scene => surfaceNamed(all, 'scene-' + scene).state)), { timeout: 15_000, intervals: motionIntervals }).toEqual(['running', 'running', 'running']);
    expect(await browser.evaluate(() => [
      document.querySelector('[data-living-surface="plate"]')!.hasAttribute('data-living'),
      performance.getEntriesByType('resource').filter(entry => entry.name.includes('/plate-')).length,
    ])).toEqual([false, 0]);
    expect(await browser.evaluate(scrollToY, 0)).toBe(0);

    // Opened at #scenes, the scenes' title sits below the fixed navbar and no pause
    // control is mounted there.
    await app.open('/fr/symboles/' + page.slug + '.html#scenes');
    await expect.poll(() => browser.evaluate(() => {
      const covers = ['#navbar'].map(selector => document.querySelector(selector)!.getBoundingClientRect())
        .filter(rect => rect.height > 0 && rect.bottom > 0).map(rect => rect.bottom);
      const below = Math.max(0, ...covers);
      const title = document.querySelector('#atlas-scenes-title')!.getBoundingClientRect();
      const hit = document.elementFromPoint(title.left + 8, title.top + title.height / 2);
      return { title: title.top >= below && title.bottom <= innerHeight, hit: Boolean(hit && hit.closest('#atlas-scenes-title')), controls: document.querySelectorAll('.atlas-scenes button:not(.choix, .open-scenes), .slp-toggle').length };
    }), { timeout: 15_000 }).toEqual({ title: true, hit: true, controls: 0 });
  }
});
