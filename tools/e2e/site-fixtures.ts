import { join } from 'node:path';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { App, Screen } from 'e2e';
import { groupPacks, sharedPack } from './site-pack-profile.ts';

// What the site journeys (tests/site*.web.e2e.ts) share. The engine runs each test file on one
// worker, so the long site campaign is split into files that run side by side.

// Every built page loads the production Ahrefs script (scripts/lib/ahrefs-analytics.js):
// answer it with an empty script so local runs send it nothing, without logging an
// aborted request on each page. scripts/check-docs-shell.js still checks the tag.
export const answerAnalytics = ({ browser }: { browser: Browser }) => browser.route(/^https:\/\/analytics\.ahrefs\.com\//, route => route.fulfill({ contentType: 'text/javascript', body: '' }));

// Production serves /x as /x.html; the local server (python's http.server) does not. Links followed
// by a journey are answered with the generated page they name.
export const serveCleanUrls = (browser: Browser) =>
  browser.route(/^http:\/\/127\.0\.0\.1:\d+\/(?:en|fr|es|de|it|pt-br)\/[^?#.]*[^/?#.]$/, route => route.fulfill({
    path: fileURLToPath(new URL('../../docs' + new URL(route.request.url).pathname + '.html', import.meta.url)),
    contentType: 'text/html; charset=utf-8',
  }));

export const mediaPathname = (url: string) => new URL(url, 'https://noctalia.app').pathname.replace(/^\/releases\/[a-f0-9]{64}(?=\/img\/)/, '');

export function scrollToY(y: number) {
  window.scrollTo({ top: y, behavior: 'instant' });
  return window.scrollY;
}

export function readAtlasSix() {
  const hero = document.querySelector<HTMLElement>('.symbol-hero')!;
  const figure = hero.querySelector<HTMLElement>('.symbol-hero-figure')!;
  const img = hero.querySelector<HTMLImageElement>('.symbol-hero-media img')!;
  const config = JSON.parse(document.getElementById('symbol-living-config')?.textContent ?? 'null') as {
    surfaces: Array<{ name: string; depth?: number; scenes: Record<string, { match: string; layers: { channel: string; src: string }[] }> }>;
  } | null;
  const box = (node: Element | null) => {
    if (!node || getComputedStyle(node).display === 'none') return null;
    const r = node.getBoundingClientRect();
    return { left: r.left, top: r.top + window.scrollY, right: r.right, bottom: r.bottom + window.scrollY, width: r.width, height: r.height };
  };
  const transform = getComputedStyle(figure).transform.match(/^matrix\(([^)]+)\)$/);
  const animations = document.getAnimations().filter(animation => animation instanceof CSSAnimation && (animation.effect as KeyframeEffect | null)?.target?.closest('.slp-stage'));
  const cs = getComputedStyle(img);
  const painted = cs.objectFit === 'cover' && img.naturalWidth
    ? img.naturalWidth * Math.max(img.clientWidth / img.naturalWidth, img.clientHeight / img.naturalHeight)
    : img.clientWidth;
  return {
    config,
    living: hero.getAttribute('data-living'),
    scene: hero.getAttribute('data-living-scene'),
    state: hero.getAttribute('data-living-motion-state'),
    reasons: hero.getAttribute('data-living-motion-reasons'),
    src: img.currentSrc,
    objectFit: cs.objectFit,
    painted,
    hero: box(hero)!,
    viewport: { width: document.documentElement.clientWidth, height: innerHeight },
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    scrollY: window.scrollY,
    figureShift: transform ? Number(transform[1].split(',')[5]) : 0,
    paintingAnimations: img.getAnimations().length + figure.getAnimations().filter(animation => animation instanceof CSSAnimation).length,
    // Every layer animation moves transform and opacity only.
    properties: [...new Set(animations.flatMap(animation => (animation.effect as KeyframeEffect).getKeyframes().flatMap(frame => Object.keys(frame).filter(key => !['offset', 'computedOffset', 'easing', 'composite'].includes(key)))))].sort(),
    // A moving layer swings around its rest position: it starts on the mirror of its last translation
    // (a start the browser rejected reads as none).
    unbalanced: animations.filter(animation => {
      const frames = (animation.effect as KeyframeEffect).getKeyframes();
      if (!frames.some(frame => frame.transform && frame.transform !== 'none')) return false;
      const at = (frame: ComputedKeyframe) => String(frame.transform ?? '').match(/^translate3d\((-?[\d.]+)%, (-?[\d.]+)%, 0px\)$/);
      const start = at(frames[0]), end = at(frames[frames.length - 1]);
      return !start || !end || Number(start[1]) !== -Number(end[1]) || Number(start[2]) !== -Number(end[2]);
    }).map(animation => (animation as CSSAnimation).animationName),
    playStates: [...new Set(animations.map(animation => animation.playState))],
    toggles: hero.querySelectorAll('.slp-toggle').length,
    article: box(document.querySelector('article.atlas')),
    rail: box(document.querySelector('.atlas-rail')),
    list: box(document.querySelector('.choix')),
    reflection: box(document.querySelector('.detail:not([hidden])')),
    reading: box(document.querySelector('.atlas-reading')),
    decor: box(document.querySelector('.atlas-decor')),
    plate: document.querySelector('.atlas-decor')?.getAttribute('data-living-surface') ?? null,
    // Each thumbnail keeps its effects inside its own frame, clear of its label.
    thumbsClear: Array.from(document.querySelectorAll('#scenes .mini[data-living-surface]')).map(thumb => {
      const frame = thumb.getBoundingClientRect(), text = thumb.closest('button')!.querySelector('.scene-label')!.getBoundingClientRect();
      return getComputedStyle(thumb).overflow === 'hidden' && frame.right <= text.left + 0.5;
    }),
    // The tiger's UI colours, never a per-symbol tint.
    colours: [
      getComputedStyle(document.querySelector('.aurora-bg')!).backgroundImage,
      getComputedStyle(document.body).backgroundColor,
      getComputedStyle(document.querySelector('.atlas-kicker')!).color,
      getComputedStyle(document.querySelector('article.atlas .symbol-h2')!).color,
      getComputedStyle(document.querySelector('.choix')!).borderTopColor,
      getComputedStyle(document.querySelector('.choix svg')!).backgroundColor,
      getComputedStyle(document.querySelector('.atlas-primary')!).backgroundColor,
    ],
    navGround: getComputedStyle(document.querySelector('#navbar')!).backgroundColor,
  };
}

// The selected control names a single visible panel. Its full text is compared
// with the source for every locale in checkPackDocuments.
export function readSixScene() {
  const active = Array.from(document.querySelectorAll<HTMLElement>('.choix[aria-expanded=true]'));
  const panels = Array.from(document.querySelectorAll<HTMLElement>('#scenes .detail'))
    .filter(node => node.getBoundingClientRect().height > 0);
  return {
    checked: active.length === 1 ? active[0].dataset.scene! : null,
    shown: panels.map(node => ({
      labelled: node.getAttribute('aria-labelledby') === active[0]?.id && active[0]?.getAttribute('aria-controls') === node.id,
      title: node.querySelector('h3')?.textContent?.trim() ?? '',
      text: node.querySelector('.sens-scene p')?.textContent?.trim() ?? '',
    })),
  };
}

export const expectSixScene = (read: ReturnType<typeof readSixScene>, scene: string) => {
  expect(read.checked).toBe(scene);
  expect(read.shown.map(row => !!(row.labelled && row.title && row.text))).toEqual([true]);
};

export const ATLAS_SIX_PAUSE = 'Pause des animations des illustrations';

// Every painting of the page (hero, side illustration, thumbnails): its state, and for each
// effect of the scene it shows, its channel, its texture (decoded, with visible pixels where the
// page shows it) and its current opacity and transform.
export async function readSurfaces(names?: string[]) {
  // Canvas readback is expensive. Poll only the painting under test. Callers
  // checking reduced motion or the whole composition still inspect every one.
  const surfaces = Array.from(document.querySelectorAll<HTMLElement>('.symbol-hero, [data-living-surface]'));
  const selected = surfaces.filter(node => !names || names.includes(node.dataset.livingSurface ?? 'hero')).map(node => {
    const layers = Array.from(node.querySelectorAll<HTMLElement>('.slp-scene'))
      .filter(scene => getComputedStyle(scene).display !== 'none')
      .flatMap(scene => Array.from(scene.querySelectorAll<HTMLElement>('.slp-l')));
    const copies = layers.map(layer => Array.from(layer.querySelectorAll<HTMLImageElement>('img.slp-t')));
    return { node, layers, copies };
  });
  // The engine decodes its source images, then mounts clones. Chromium can report
  // the surface as ready before those clones have pixels. Decode every active
  // copy before sampling all surfaces together. A broken image must still fail.
  await Promise.all(selected.flatMap(({ copies }) => copies.flat().map(image => image.decode())));
  const failed = (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
    .filter(entry => entry.name.startsWith(location.origin) && (entry.responseStatus === 0 || entry.responseStatus >= 400))
    .map(entry => `${entry.responseStatus} ${entry.name.slice(location.origin.length)}`);
  return selected.map(({ node, layers, copies }) => {
    // The texture's visible pixels: as rendered now (its motion included), cut to every box that clips
    // it up to the surface (its layer, the stage on the painted frame, the frame of a thumbnail), and on
    // a masked stage (the side illustration) kept only where the painting's own alpha lets it through.
    // A texture moved off the frame or into a hole of the mask counts none.
    const opaque = (texture: HTMLImageElement | null) => {
      if (!texture || !texture.naturalWidth) return 0;
      const drawn = texture.getBoundingClientRect();
      const clip = { left: drawn.left, top: drawn.top, right: drawn.right, bottom: drawn.bottom };
      for (let box = texture.parentElement; box && box !== node.parentElement; box = box.parentElement) {
        const style = getComputedStyle(box), r = box.getBoundingClientRect();
        if (style.overflowX !== 'visible') [clip.left, clip.right] = [Math.max(clip.left, r.left), Math.min(clip.right, r.right)];
        if (style.overflowY !== 'visible') [clip.top, clip.bottom] = [Math.max(clip.top, r.top), Math.min(clip.bottom, r.bottom)];
      }
      if (clip.right - clip.left < 1 || clip.bottom - clip.top < 1) return 0;
      // Sparse highlights can fall between samples as the texture drifts.
      // Keep at least 192px for masked paintings and the intrinsic detail
      // of SVGs. Read both images on the same grid at the same instant.
      const maskedStage = texture.closest('.slp-stage--masked');
      const canvas = document.createElement('canvas');
      const vector = texture.currentSrc.startsWith('data:image/svg+xml');
      const intrinsic = vector ? texture.naturalWidth * (clip.right - clip.left) / drawn.width : 0;
      canvas.width = Math.max(maskedStage ? 192 : 96, Math.ceil(intrinsic));
      canvas.height = Math.max(8, Math.round(canvas.width * (clip.bottom - clip.top) / (clip.right - clip.left)));
      const context = canvas.getContext('2d', { willReadFrequently: true })!;
      const scaleX = canvas.width / (clip.right - clip.left), scaleY = canvas.height / (clip.bottom - clip.top);
      const paint = (image: HTMLImageElement, r: DOMRect) => {
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, (r.left - clip.left) * scaleX, (r.top - clip.top) * scaleY, r.width * scaleX, r.height * scaleY);
        return context.getImageData(0, 0, canvas.width, canvas.height).data;
      };
      const pixels = paint(texture, drawn);
      // The mask is the painting stretched over the stage (mask-size: 100% 100%).
      const painting = node.querySelector<HTMLImageElement>('img:not(.slp-t)');
      const mask = maskedStage && painting ? paint(painting, maskedStage.getBoundingClientRect()) : null;
      let count = 0;
      for (let index = 3; index < pixels.length; index += 4) if (pixels[index] > 8 && (!mask || mask[index] > 8)) count += 1;
      return count;
    };
    return {
      name: node.dataset.livingSurface ?? 'hero',
      living: node.dataset.living ?? null,
      state: node.dataset.livingMotionState ?? null,
      reasons: (node.dataset.livingMotionReasons ?? '').split(' ').filter(Boolean),
      failed,
      channels: layers.map(layer => layer.dataset.livingChannel ?? ''),
      animationStates: node.getAnimations({ subtree: true }).filter(animation => animation instanceof CSSAnimation).map(animation => animation.playState),
      textures: layers.map(layer => layer.querySelector<HTMLImageElement>('img.slp-t')?.currentSrc.replace(/^.*\//, '') ?? ''),
      decoded: copies.length > 0 && copies.every(images => images.length > 0 && images.every(
        image => image.complete && !!image.currentSrc && image.naturalWidth > 0 && image.naturalHeight > 0,
      )),
      opaque: layers.map(layer => opaque(layer.querySelector<HTMLImageElement>('img.slp-t'))),
      frames: layers.map(layer => { const style = getComputedStyle(layer.querySelector('.slp-t')!); return style.opacity + ' ' + style.transform; }),
      // How far each texture's drawn ratio departs from its own (0: never stretched).
      stretch: layers.map(layer => {
        const texture = layer.querySelector<HTMLImageElement>('img.slp-t');
        const drawn = texture?.getBoundingClientRect();
        if (!texture || !drawn || !drawn.height || !texture.naturalHeight) return 1;
        return Math.abs(drawn.width / drawn.height / (texture.naturalWidth / texture.naturalHeight) - 1);
      }),
    };
  });
}

export function readMotionStates() {
  return Array.from(document.querySelectorAll<HTMLElement>('.symbol-hero, [data-living-surface]'), node => ({
    name: node.dataset.livingSurface ?? 'hero',
    living: node.dataset.living ?? null,
    state: node.dataset.livingMotionState ?? null,
    reasons: (node.dataset.livingMotionReasons ?? '').split(' ').filter(Boolean),
  }));
}

export const surfaceNamed = <T extends { name: string }>(all: T[], name: string) => all.find(surface => surface.name === name)!;

// Look once more around the second animation frame before the usual 100 ms
// and 350 ms polls. Keep the existing deadlines even on a busy machine.
export const motionIntervals = [34, 66, 100, 150, 500, 1000];

// Observe short changes of media preference, intersection and scrolling
// more closely during the first quarter second. Keep the slow fallback.
const paintIntervals = [16, 16, 32, 32, 32, 50, 50, 50, 100, 150, 500, 1000];

// The first observation checks the decoded pixels, masks and geometry.
// Sample both channels together on the browser's own frames. Never add up
// partial successes across frames. The outer poll owns the assertion and
// its deadline, even when a hidden tab stops receiving animation frames.
async function readMovingFrames(start: { name: string; channels: string[]; frames: string[] }[]) {
  const read = () => {
    const surfaces = Array.from(document.querySelectorAll<HTMLElement>('.symbol-hero, [data-living-surface]'));
    return start.map(({ name, channels, frames }) => {
      const node = surfaces.find(surface => (surface.dataset.livingSurface ?? 'hero') === name);
      if (!node) return [];
      return Array.from(node.querySelectorAll<HTMLElement>('.slp-scene'))
        .filter(scene => getComputedStyle(scene).display !== 'none')
        .flatMap(scene => Array.from(scene.querySelectorAll<HTMLElement>('.slp-l')))
        .map((layer, i) => {
          const style = getComputedStyle(layer.querySelector('.slp-t')!);
          return layer.dataset.livingChannel === channels[i] && style.opacity + ' ' + style.transform !== frames[i];
        });
    });
  };
  const until = performance.now() + 250;
  let observed = read();
  while (performance.now() < until && !observed.every(row => row.length === 2 && row.every(Boolean))) {
    const painted = await new Promise<boolean>(resolve => {
      const frame = requestAnimationFrame(() => { clearTimeout(timer); resolve(true); });
      const timer = setTimeout(() => { cancelAnimationFrame(frame); resolve(false); }, until - performance.now());
    });
    if (!painted) break;
    observed = read();
  }
  return observed;
}

export async function expectMovingPaintings(browser: Browser, page: string, names: string[], timeout?: number) {
  // Co-visible thumbnails can share one observation, but every named surface
  // needs its own pixels, two channels and a subsequent change in both.
  const message = page + ': ' + names.join(', ');
  expect(names.length, message).toBeGreaterThan(0);
  expect(new Set(names).size, message).toBe(names.length);
  let start!: Awaited<ReturnType<typeof readSurfaces>>;
  await expect.poll(async () => {
    start = await browser.evaluate(readSurfaces, names);
    return names.map(name => {
      const surface = surfaceNamed(start, name);
      if (!surface) return undefined;
      const seen = [surface.living, surface.state, surface.decoded];
      // A painting still waiting says why it is paused, which textures it holds and what the
      // page could not load, so a timeout seen only on a busy machine explains itself (#1000).
      return surface.living === 'ready' && surface.state === 'running' && surface.decoded ? seen
        : [...seen, { reasons: surface.reasons, textures: surface.textures, failed: surface.failed }];
    });
  }, { intervals: paintIntervals, timeout, message }).toEqual(names.map(() => ['ready', 'running', true]));
  for (const name of names) {
    const first = surfaceNamed(start, name);
    expect(first.channels, `${page} ${name}`).toEqual(['a', 'b']);
    expect(first.textures[0]).not.toBe(first.textures[1]);
    expect(first.opaque.every(count => count > 0), `${page} ${name}: visible pixels per channel [${first.opaque}]`).toBe(true);
    expect(first.stretch.every(gap => gap < 0.01), `${page} ${name}: both textures keep their ratio`).toBe(true);
  }
  const initial = names.map(name => {
    const { channels, frames } = surfaceNamed(start, name);
    return { name, channels, frames };
  });
  await expect.poll(() => browser.evaluate(readMovingFrames, initial),
    { intervals: motionIntervals, message }).toEqual(names.map(() => [true, true]));
}

export async function expectReducedSurfaces(browser: Browser) {
  // Hidden expanded choices can remain unmounted until selected. They have no
  // effects to stop; every mounted painting and every original surface must stop.
  // The moving check already read the pixels. Only animation and mount
  // states are relevant here, so avoid decoding the same masks again.
  await expect.poll(() => browser.evaluate(() => {
    const surfaces = Array.from(document.querySelectorAll<HTMLElement>('.symbol-hero, [data-living-surface]'));
    return surfaces.length > 0 && surfaces.every(node => {
      if (node.getAnimations({ subtree: true }).some(animation => animation instanceof CSSAnimation)) return false;
      if (node.dataset.livingMotionState === 'reduced') return true;
      return (node.dataset.livingSurface?.endsWith('-expanded') || node.dataset.livingSurface?.startsWith('symbole-')) && !node.hasAttribute('data-living-motion-state')
        && !Array.from(node.querySelectorAll('.slp-scene')).some(scene => getComputedStyle(scene).display !== 'none' && scene.querySelector('.slp-l'));
    });
  }), { intervals: paintIntervals }).toBe(true);
}

// Missing-symbol work package: the literal list stays independent of the activation config.
// These journeys catch a decoded-but-wrong portrait, a transparent rectangle, an effect placed
// entirely outside a crop, a scene with the wrong editorial reading, and a moving base painting.
export const NEW_SYMBOL_PACKS = [
  {"id": "god", "slug": "dieu", "name": "Dieu", "scenes": ["hearing-god-s-voice", "seeing-god-as-a-light-or-a-figure", "praying-to-god"]},
  {"id": "sky", "slug": "ciel", "name": "Ciel", "scenes": ["a-clear-blue-sky", "a-dark-or-stormy-sky", "strange-lights-or-objects-in-the-sky"]},
  {"id": "coffin", "slug": "cercueil", "name": "Cercueil", "scenes": ["a-closed-coffin", "lying-in-a-coffin-yourself", "an-empty-coffin"]},
  {"id": "gold", "slug": "or", "name": "Or", "scenes": ["finding-gold-or-a-treasure", "receiving-gold-jewelry", "gold-coins"]},
  {"id": "doll", "slug": "poupee", "name": "Poupée", "scenes": ["a-doll-from-your-childhood", "a-doll-that-moves-talks-or-comes-alive", "a-broken-or-damaged-doll"]},
  {"id": "wallet", "slug": "portefeuille", "name": "Portefeuille", "scenes": ["losing-your-wallet", "finding-a-wallet", "an-empty-wallet"]},
  {"id": "knife", "slug": "couteau", "name": "Couteau", "scenes": ["being-threatened-or-chased-with-a-knife", "holding-a-knife-or-stabbing-someone", "a-knife-in-the-kitchen-or-on-the-table"]},
  {"id": "gun", "slug": "arme-a-feu", "name": "Arme à feu / Pistolet", "scenes": ["a-gun-that-jams-or-won-t-fire", "finding-or-carrying-a-gun", "gunshots-in-the-distance"]},
  {"id": "clown", "slug": "clown", "name": "Clown", "scenes": ["a-scary-or-evil-clown", "a-sad-or-crying-clown", "a-clown-at-a-party-or-a-circus"]},
  {"id": "witch", "slug": "sorciere", "name": "Sorcière", "scenes": ["a-witch-casting-a-spell-on-you", "a-kind-witch-or-a-healer", "a-witch-s-house-cauldron-or-potion"]},
  {"id": "crush", "slug": "crush", "name": "Crush", "scenes": ["your-crush-likes-you-back", "your-crush-ignores-or-rejects-you", "your-crush-with-someone-else"]},
  {"id": "boss", "slug": "patron", "name": "Patron / Chef", "scenes": ["being-fired-by-your-boss", "arguing-with-your-boss-or-being-yelled", "your-boss-praising-or-promoting-you"]},
  {"id": "celebrity", "slug": "celebrite", "name": "Célébrité", "scenes": ["meeting-a-celebrity", "a-celebrity-who-ignores-you", "becoming-famous-yourself"]},
  {"id": "alien", "slug": "extraterrestre", "name": "Extraterrestre", "scenes": ["being-abducted-by-aliens", "seeing-a-ufo-in-the-sky", "talking-with-a-friendly-alien"]},
  {"id": "swimming-pool", "slug": "piscine", "name": "Piscine", "scenes": ["swimming-in-clear-calm-water", "cloudy-or-dirty-pool-water", "an-empty-swimming-pool"]},
  {"id": "beach", "slug": "plage", "name": "Plage", "scenes": ["a-deserted-beach", "a-beach-at-night", "rising-waves-or-a-storm-on-the-beach"]},
  {"id": "church", "slug": "eglise", "name": "Église", "scenes": ["an-empty-silent-church", "praying-or-confessing-in-a-church", "a-church-in-ruins-or-abandoned"]},
  {"id": "toilet", "slug": "toilettes", "name": "Toilettes", "scenes": ["a-blocked-or-overflowing-toilet", "a-toilet-in-full-view-or-with-no-door", "cleaning-a-toilet"]},
  {"id": "bat", "slug": "chauve-souris", "name": "Chauve-souris", "scenes": ["a-bat-flying-in-the-house", "many-bats-or-a-swarm-at-dusk", "a-bat-hanging-upside-down"]},
  {"id": "lizard", "slug": "lezard", "name": "Lézard", "scenes": ["a-lizard-in-the-house-or-in-bed", "a-large-lizard-or-an-iguana", "a-lizard-basking-in-the-sun"]},
  {"id": "monkey", "slug": "singe", "name": "Singe", "scenes": ["a-monkey-stealing-something", "a-monkey-copying-you", "a-baby-monkey-or-a-pet-monkey"]},
  {"id": "pig", "slug": "cochon", "name": "Cochon", "scenes": ["a-pig-in-the-mud", "piglets", "a-pig-in-the-house"]},
  {"id": "deer", "slug": "cerf", "name": "Cerf / Biche", "scenes": ["a-deer-on-the-road-at-night", "a-deer-coming-closer-or-eating-from-you", "a-stag-with-large-antlers"]},
  {"id": "tsunami", "slug": "tsunami", "name": "Tsunami / Raz-de-marée", "scenes": ["seeing-a-giant-wave-on-the-horizon", "running-from-a-tsunami", "surviving-a-tsunami"]},
  {"id": "nails", "slug": "ongles", "name": "Ongles", "scenes": ["a-broken-or-split-nail", "long-or-painted-nails", "cutting-your-nails"]},
  {"id": "vomiting", "slug": "vomir", "name": "Vomir", "scenes": ["vomiting-in-public", "vomiting-and-feeling-relief", "feeling-sick-but-unable-to-vomit"]},
  {"id": "war", "slug": "guerre", "name": "Guerre", "scenes": ["bombs-sirens-or-an-air-raid", "fleeing-a-war-or-hiding", "the-war-ends-or-peace-returns"]},
  {"id": "moving-house", "slug": "demenagement", "name": "Déménagement", "scenes": ["moving-into-a-new-home", "packing-boxes-that-never-end", "moving-back-to-an-old-home"]},
  {"id": "kidnapping", "slug": "enlevement", "name": "Enlèvement", "scenes": ["being-kidnapped-by-a-stranger", "being-held-captive", "escaping-from-kidnappers"]},
  {"id": "eating", "slug": "manger", "name": "Manger / Nourriture", "scenes": ["a-feast-or-a-generous-table", "being-hungry-and-never-getting-to-eat", "sharing-a-meal-with-someone"]},
  {"id": "fighting", "slug": "se-battre", "name": "Se battre / Bagarre", "scenes": ["fighting-a-stranger", "punches-with-no-strength", "watching-others-fight-or-trying-to-stop"]},
  {"id": "killing", "slug": "tuer", "name": "Tuer quelqu'un", "scenes": ["killing-in-self-defense", "killing-someone-by-accident", "hiding-a-body-or-running-from-the-polic"]},
  {"id": "attack", "slug": "etre-attaque", "name": "Être attaqué / Agression", "scenes": ["attacked-by-a-stranger", "attacked-by-someone-you-know", "an-intruder-attacking-you-at-home"]},
  {"id": "kissing", "slug": "embrasser", "name": "Embrasser / Baiser", "scenes": ["kissing-your-crush", "kissing-an-ex", "kissing-a-friend"]},
  {"id": "cheating", "slug": "infidelite", "name": "Infidélité / Être trompé", "scenes": ["your-partner-cheating-on-you", "your-partner-cheating-with-your-best-fr", "cheating-on-your-partner"]},
  {"id": "sex", "slug": "sexe", "name": "Sexe / Faire l'amour", "scenes": ["sex-with-your-partner", "sex-with-a-stranger", "being-interrupted-or-walked-in-on"]},
  {"id": "wasp", "slug": "guepes", "name": "Guêpes", "scenes": ["a-wasp-sting", "a-wasp-nest", "a-calm-wasp-that-does-not-sting"]},
  {"id": "cemetery", "slug": "cimetiere", "name": "Cimetière", "scenes": ["walking-through-a-cemetery-at-night", "looking-for-a-specific-grave", "a-peaceful-cemetery-in-daylight"]},
  {"id": "scorpion", "slug": "scorpion", "name": "Scorpion", "scenes": ["a-scorpion-sting", "a-calm-scorpion", "many-scorpions"]},
  {"id": "lice", "slug": "poux", "name": "Poux", "scenes": ["lice-in-your-hair", "removing-or-killing-lice", "many-lice"]},
  {"id": "crocodile", "slug": "crocodile", "name": "Crocodile", "scenes": ["a-crocodile-in-the-water", "being-chased-by-a-crocodile", "a-calm-or-friendly-crocodile"]},
  {"id": "shoes", "slug": "chaussures", "name": "Chaussures", "scenes": ["lost-shoes", "new-shoes", "broken-or-worn-out-shoes"]},
  {"id": "cockroach", "slug": "cafard", "name": "Cafard", "scenes": ["a-single-cockroach", "many-cockroaches-or-an-infestation", "a-cockroach-in-bed-or-on-your-body"]},
  {"id": "worms", "slug": "vers", "name": "Vers", "scenes": ["worms-in-the-soil", "maggots-or-white-worms", "worms-in-food"]},
  {"id": "excrement", "slug": "caca", "name": "Caca", "scenes": ["poop-in-a-toilet", "cleaning-poop", "poop-in-the-mouth-or-on-the-body"]},
  {"id": "lake", "slug": "lac", "name": "Lac", "scenes": ["a-calm-clear-lake", "a-dark-or-murky-lake", "swimming-in-a-lake"]},
  {"id": "river", "slug": "riviere", "name": "Rivière", "scenes": ["a-calm-clear-river", "a-fast-or-raging-river", "swept-away-by-the-current"]},
  {"id": "island", "slug": "ile", "name": "Île", "scenes": ["stranded-on-a-deserted-island", "a-paradise-island", "unable-to-leave-the-island"]},
  {"id": "garden", "slug": "jardin", "name": "Jardin", "scenes": ["a-garden-in-bloom", "an-overgrown-or-neglected-garden", "a-dry-or-dying-garden"]},
  {"id": "crow", "slug": "corbeau", "name": "Corbeau", "scenes": ["a-crow-watching-you", "a-crow-calling-loudly", "a-flock-of-crows"]},
  {"id": "eagle", "slug": "aigle", "name": "Aigle", "scenes": ["an-eagle-soaring-high", "flying-with-an-eagle", "a-caged-eagle"]},
  {"id": "ant", "slug": "fourmi", "name": "Fourmi", "scenes": ["a-long-line-of-ants", "ants-in-the-house", "an-ant-carrying-a-heavy-load"]},
  {"id": "frog", "slug": "grenouille", "name": "Grenouille", "scenes": ["a-frog-jumping", "a-frog-in-the-house", "lots-of-frogs"]},
  {"id": "dolphin", "slug": "dauphin", "name": "Dauphin", "scenes": ["swimming-with-dolphins", "being-rescued-by-a-dolphin", "a-pod-of-dolphins"]},
  {"id": "shark", "slug": "requin", "name": "Requin", "scenes": ["a-fin-on-the-surface", "a-shark-circling-you", "swimming-calmly-among-sharks"]},
  {"id": "fish", "slug": "poisson", "name": "Poisson", "scenes": ["a-fish-swimming-in-clear-water", "catching-a-fish", "a-fish-in-a-bowl-or-an-aquarium"]},
  {"id": "elephant", "slug": "elephant", "name": "Éléphant", "scenes": ["a-calm-elephant", "a-baby-elephant", "a-herd-of-elephants"]},
  {"id": "bear", "slug": "ours", "name": "Ours", "scenes": ["being-chased-by-a-bear", "a-calm-or-friendly-bear", "a-sleeping-bear-or-a-den"]},
  {"id": "rat", "slug": "rat", "name": "Rat", "scenes": ["a-rat-running-past", "many-rats", "a-white-or-pet-rat"]},
  {"id": "mouse", "slug": "souris", "name": "Souris", "scenes": ["a-mouse-running-across-the-room", "mice-in-the-house", "a-white-mouse"]},
  {"id": "rabbit", "slug": "lapin", "name": "Lapin", "scenes": ["a-rabbit-running-away", "holding-or-stroking-a-rabbit", "a-white-rabbit"]},
  {"id": "cow", "slug": "vache", "name": "Vache", "scenes": ["a-cow-grazing-peacefully", "a-cow-charging-or-chasing-you", "milking-a-cow"]},
  {"id": "mall", "slug": "centre-commercial", "name": "Centre commercial", "scenes": ["getting-lost-in-a-mall", "looking-for-a-particular-shop", "shopping-with-pleasure"]},
  {"id": "hotel", "slug": "hotel", "name": "Hôtel", "scenes": ["looking-for-your-room-and-not-finding-i", "arriving-at-reception-with-no-booking", "a-luxury-hotel"]},
  {"id": "tornado", "slug": "tornade", "name": "Tornade", "scenes": ["a-tornado-on-the-horizon", "hiding-from-a-tornado", "being-swept-up-by-a-tornado"]},
  {"id": "snake", "slug": "serpent", "name": "Serpent", "scenes": ["morsure", "calme", "mue"]},
  {"id": "ocean", "slug": "mer", "name": "Mer / Océan", "scenes": ["calme", "tempete", "vague"]},
  {"id": "forest", "slug": "foret", "name": "Forêt", "scenes": ["sombre", "perdu", "chemin"]},
  {"id": "house", "slug": "maison", "name": "Maison", "scenes": ["inconnue", "enfance", "pieces"]},
  {"id": "falling", "slug": "chute", "name": "Chute", "scenes": ["hauteur", "sursaut", "voler"]},
  {"id": "butterfly", "slug": "papillon", "name": "Papillon", "scenes": ["pose", "chrysalide", "prisonnier"]},
  {"id": "moon", "slug": "lune", "name": "Lune", "scenes": ["pleine", "croissant", "double"]},
  {"id": "door", "slug": "porte", "name": "Porte", "scenes": ["ouverte", "verrouillee", "choix"]},
  {"id": "fire", "slug": "feu", "name": "Feu", "scenes": ["reconfort", "incendie", "fumee"]},
  {"id": "bird", "slug": "oiseau", "name": "Oiseau", "scenes": ["libre", "cage", "chant"]},
  {"id": "train", "slug": "train", "name": "Train", "scenes": ["voyage", "gare", "tunnel"]},
  {"id": "water", "slug": "eau", "name": "Eau", "scenes": ["claire", "trouble", "montee"]},
  {"id": "dog", "slug": "chien", "name": "Chien", "scenes": ["poursuite", "familier", "meute"]},
  {"id": "teeth", "slug": "dents", "name": "Dents (perdre ses dents)", "scenes": ["chute", "casse", "repousse"]},
  {"id": "flying", "slug": "voler", "name": "Voler", "scenes": ["libre", "difficile", "ras-sol"]},
  {"id": "car", "slug": "voiture", "name": "Voiture", "scenes": ["conduite", "passager", "panne"]},
  {"id": "bridge", "slug": "pont", "name": "Pont", "scenes": ["traversee", "rupture", "hesitation"]},
  {"id": "cat", "slug": "chat", "name": "Chat", "scenes": ["affectueux", "griffes", "noir"]},
  {"id": "mountain", "slug": "montagne", "name": "Montagne", "scenes": ["ascension", "sommet", "obstacle"]},
  {"id": "key", "slug": "cle", "name": "Clé", "scenes": ["trouver", "perdre", "serrure"]},
  {"id": "rain", "slug": "pluie", "name": "Pluie", "scenes": ["douce", "averse", "fenetre"]},
  {"id": "stairs", "slug": "escalier", "name": "Escalier", "scenes": ["monter", "descendre", "infini"]},
  {"id": "mirror", "slug": "miroir", "name": "Miroir", "scenes": ["reflet", "brise", "absent"]},
  {"id": "horse", "slug": "cheval", "name": "Cheval", "scenes": ["balade", "emballe", "liberte"]},
  {"id": "castle", "slug": "chateau", "name": "Château", "scenes": ["exploration", "grille", "ruine"]},
  {"id": "stars", "slug": "etoiles", "name": "Étoiles", "scenes": ["ciel", "filante", "guide"]},
  {"id": "flowers", "slug": "fleurs", "name": "Fleurs", "scenes": ["bouquet", "fanees", "prairie"]},
  {"id": "baby", "slug": "bebe", "name": "Bébé", "scenes": ["soins", "pleurs", "trouver"]},
  {"id": "storm", "slug": "orage", "name": "Orage", "scenes": ["approche", "expose", "abri"]},
  {"id": "wolf", "slug": "loup", "name": "Loup", "scenes": ["solitaire", "meute", "poursuite"]},
  {"id": "elevator", "slug": "ascenseur", "name": "Ascenseur", "scenes": ["montee", "descente", "bloque"]},
  {"id": "book", "slug": "livre", "name": "Livre", "scenes": ["illisible", "blanches", "bibliotheque"]},
  {"id": "snow", "slug": "neige", "name": "Neige", "scenes": ["chute", "bloque", "marche"]},
  {"id": "desert", "slug": "desert", "name": "Désert", "scenes": ["seul", "tempete", "oasis"]},
  {"id": "owl", "slug": "hibou", "name": "Hibou", "scenes": ["regard", "cri", "blanc"]},
  {"id": "boat", "slug": "bateau", "name": "Bateau", "scenes": ["calme", "tempete", "naufrage"]},
  {"id": "cave", "slug": "grotte", "name": "Grotte", "scenes": ["abri", "bloquee", "exploration"]},
  {"id": "rose", "slug": "rose", "name": "Rose", "scenes": ["rouge", "fanee", "epine"]},
  {"id": "lightning", "slug": "eclair", "name": "Éclair", "scenes": ["lointain", "arbre", "abri"]},
  {"id": "whale", "slug": "baleine", "name": "Baleine", "scenes": ["proche", "echouee", "saut"]},
  {"id": "bee", "slug": "abeille", "name": "Abeille", "scenes": ["butinage", "piqure", "essaim"]},
  {"id": "volcano", "slug": "volcan", "name": "Volcan", "scenes": ["endormi", "eruption", "lave"]},
  {"id": "waterfall", "slug": "cascade", "name": "Cascade", "scenes": ["contemplation", "sous-eau", "chute"]},
  {"id": "turtle", "slug": "tortue", "name": "Tortue", "scenes": ["nage", "carapace", "lenteur"]},
  {"id": "mask", "slug": "masque", "name": "Masque", "scenes": ["porter", "colle", "carnaval"]},
  {"id": "earthquake", "slug": "tremblement-de-terre", "name": "Tremblement de terre", "scenes": ["your-house-collapsing", "the-ground-splitting-open", "protecting-someone-during-an-earthquake"]},
  {"id": "prison", "slug": "prison", "name": "Prison", "scenes": ["being-locked-in-a-cell", "being-imprisoned-for-something-you-did", "escaping-from-prison"]},
  {"id": "zombie", "slug": "zombie", "name": "Zombie", "scenes": ["a-zombie-apocalypse", "a-loved-one-turned-into-a-zombie", "hiding-from-zombies"]},
  {"id": "monster", "slug": "monstre", "name": "Monstre", "scenes": ["being-chased-by-a-monster", "a-monster-under-the-bed-or-in-the-close", "a-giant-monster"]},
  {"id": "demon", "slug": "demon", "name": "Démon", "scenes": ["being-chased-by-a-demon", "fighting-a-demon", "talking-or-bargaining-with-a-demon"]},
  {"id": "ghost", "slug": "fantome", "name": "Fantôme", "scenes": ["seeing-the-ghost-of-a-loved-one-who-die", "being-haunted-by-a-ghost", "a-haunted-house"]},
  {"id": "shadow", "slug": "ombre", "name": "Ombre", "scenes": ["being-followed-by-a-shadow", "your-shadow-breaking-away", "a-faceless-dark-figure"]},
  {"id": "hiding", "slug": "se-cacher", "name": "Se cacher", "scenes": ["hiding-from-a-threat", "hiding-from-someone-you-know", "being-found"]},
  {"id": "screaming", "slug": "cri", "name": "Cri", "scenes": ["screaming-in-fear", "screaming-in-anger", "a-scream-that-will-not-come-out"]},
  {"id": "paralysis", "slug": "paralysie", "name": "Paralysie", "scenes": ["frozen-in-front-of-a-danger", "legs-that-will-not-run", "waking-up-unable-to-move"]},
  {"id": "unable-to-speak", "slug": "incapable-de-parler", "name": "Incapable de parler", "scenes": ["a-voice-that-will-not-come-out", "speaking-but-no-one-hears-you", "unable-to-call-for-help"]},
  {"id": "missing-train", "slug": "rater-un-train", "name": "Rater un train", "scenes": ["watching-the-train-leave", "waiting-on-the-wrong-platform", "running-for-a-train"]},
  {"id": "late", "slug": "etre-en-retard", "name": "Être en retard", "scenes": ["late-for-work", "late-for-an-exam", "late-for-a-flight-or-a-train"]},
  {"id": "attic", "slug": "grenier", "name": "Grenier", "scenes": ["climbing-into-the-attic", "finding-old-belongings", "a-dark-or-frightening-attic"]},
  {"id": "trapped", "slug": "piege", "name": "Piégé", "scenes": ["trapped-in-a-room", "trapped-in-an-elevator", "trapped-while-danger-comes-closer"]},
  {"id": "drowning", "slug": "noyade", "name": "Noyade", "scenes": ["drowning-in-the-sea-or-deep-water", "drowning-in-a-pool-or-bathtub", "someone-else-drowning"]},
  {"id": "bleeding", "slug": "saignement", "name": "Saignement", "scenes": ["a-nosebleed", "bleeding-without-pain-or-visible-wound", "stopping-the-bleeding"]},
  {"id": "surgery", "slug": "chirurgie", "name": "Chirurgie", "scenes": ["being-operated-on", "performing-surgery", "a-loved-one-having-surgery"]},
  {"id": "basement", "slug": "sous-sol", "name": "Sous-sol", "scenes": ["dark-basement", "flooded-basement", "locked-in-a-basement"]},
  {"id": "illness", "slug": "maladie", "name": "Maladie", "scenes": ["being-ill-yourself", "a-loved-one-who-is-ill", "a-serious-or-incurable-illness"]},
  {"id": "pregnancy-test", "slug": "test-de-grossesse", "name": "Test de grossesse", "scenes": ["positive-test", "negative-test", "a-result-you-cannot-read"]},
  {"id": "heart", "slug": "coeur", "name": "Cœur", "scenes": ["a-racing-heart", "a-broken-heart", "giving-or-receiving-a-heart"]},
  {"id": "feet", "slug": "pieds", "name": "Pieds", "scenes": ["walking-barefoot", "unable-to-move-your-feet", "washing-feet-or-having-them-washed"]},
  {"id": "hands", "slug": "mains", "name": "Mains", "scenes": ["hands-that-will-not-obey", "holding-someone-s-hand", "dirty-hands-or-washing-your-hands"]},
  {"id": "eyes", "slug": "yeux", "name": "Yeux", "scenes": ["being-watched", "not-being-able-to-open-your-eyes", "going-blind"]},
  {"id": "hair", "slug": "cheveux", "name": "Cheveux", "scenes": ["hair-falling-out", "cutting-your-own-hair", "someone-cutting-your-hair"]},
  {"id": "letter", "slug": "lettre", "name": "Lettre", "scenes": ["receiving-a-letter", "a-sealed-letter-you-dare-not-open", "an-unreadable-letter"]},
  {"id": "watch", "slug": "montre", "name": "Montre", "scenes": ["a-stopped-watch", "not-being-able-to-read-the-time", "checking-your-watch-again-and-again"]},
  {"id": "ring", "slug": "bague", "name": "Bague", "scenes": ["perdue", "fiancailles", "serree"]},
  {"id": "passport", "slug": "passeport", "name": "Passeport", "scenes": ["losing-your-passport", "an-expired-passport", "being-turned-away-at-the-border"]},
  {"id": "suitcase", "slug": "valise", "name": "Valise", "scenes": ["packing-a-suitcase", "a-heavy-suitcase", "lost-luggage"]},
  {"id": "airport", "slug": "aeroport", "name": "Aéroport", "scenes": ["missing-a-flight", "not-finding-your-gate", "losing-your-passport-or-ticket"]},
  {"id": "bicycle", "slug": "velo", "name": "Vélo", "scenes": ["riding-a-bicycle-with-ease", "falling-off-a-bike", "pedaling-uphill"]},
  {"id": "bus", "slug": "bus", "name": "Bus", "scenes": ["missing-the-bus", "taking-the-wrong-bus", "not-knowing-where-to-get-off"]},
  {"id": "road", "slug": "route", "name": "Route", "scenes": ["a-long-or-endless-road", "a-fork-in-the-road", "a-blocked-or-broken-road"]},
  {"id": "workplace", "slug": "lieu-de-travail", "name": "Lieu de travail", "scenes": ["your-real-workplace", "an-old-job", "being-late-or-unprepared-at-work"]},
  {"id": "kitchen", "slug": "cuisine", "name": "Cuisine", "scenes": ["cooking-a-meal", "a-messy-or-dirty-kitchen", "your-childhood-kitchen"]},
  {"id": "bedroom", "slug": "chambre", "name": "Chambre", "scenes": ["your-childhood-bedroom", "an-unfamiliar-bedroom", "someone-comes-into-your-bedroom"]},
  {"id": "bathroom", "slug": "salle-de-bain", "name": "Salle de bain", "scenes": ["can-t-find-a-toilet", "a-toilet-with-no-door-or-walls", "someone-walks-in"]},
  {"id": "classroom", "slug": "salle-de-classe", "name": "Salle de classe", "scenes": ["called-to-the-board", "being-the-teacher", "your-old-classroom"]},
  {"id": "grandfather", "slug": "grand-pere", "name": "Grand-père", "scenes": ["talking-with-your-grandfather", "a-deceased-grandfather", "a-sick-or-ageing-grandfather"]},
  {"id": "funeral", "slug": "enterrement", "name": "Enterrement", "scenes": ["your-own-funeral", "the-funeral-of-someone-who-is-alive", "the-funeral-of-someone-who-has-died"]},
  {"id": "birth", "slug": "naissance", "name": "Naissance", "scenes": ["giving-birth", "watching-someone-else-give-birth", "a-difficult-or-painful-birth"]},
  {"id": "grandmother", "slug": "grand-mere", "name": "Grand-mère", "scenes": ["talking-with-your-grandmother", "a-grandmother-who-has-died", "your-grandmother-s-house"]},
  {"id": "coworker", "slug": "collegue", "name": "Collègue", "scenes": ["working-with-a-coworker", "arguing-with-a-coworker", "a-coworker-taking-credit-for-your-work"]},
  {"id": "doctor", "slug": "medecin", "name": "Médecin", "scenes": ["being-examined-by-a-doctor", "getting-bad-news-from-a-doctor", "a-doctor-who-does-not-listen"]},
  {"id": "police", "slug": "police", "name": "Police", "scenes": ["calling-the-police-for-help", "being-chased-by-the-police", "being-stopped-or-questioned"]},
  {"id": "teacher", "slug": "professeur", "name": "Professeur", "scenes": ["a-former-teacher", "being-scolded-by-a-teacher", "being-asked-a-question-you-cannot-answe"]},
  {"id": "stranger", "slug": "inconnu", "name": "Inconnu", "scenes": ["being-followed-by-a-stranger", "a-stranger-in-your-house", "a-kind-or-helpful-stranger"]},
  {"id": "friend", "slug": "ami", "name": "Ami", "scenes": ["spending-time-with-a-close-friend", "an-old-friend-you-no-longer-see", "fighting-with-a-friend"]},
  {"id": "partner", "slug": "partenaire", "name": "Partenaire", "scenes": ["an-ordinary-moment-with-your-partner", "your-partner-cheating-on-you", "your-partner-leaving-you"]},
  {"id": "sibling", "slug": "frere-ou-soeur", "name": "Frère ou sœur", "scenes": ["playing-or-laughing-with-your-sibling", "fighting-with-your-brother-or-sister", "your-sibling-as-a-child"]},
  {"id": "father", "slug": "pere", "name": "Père", "scenes": ["your-father-as-he-is-today", "a-younger-father-or-a-childhood-scene", "an-angry-or-disappointed-father"]},
  {"id": "mother", "slug": "mere", "name": "Mère", "scenes": ["your-mother-as-she-is-today", "your-mother-younger-or-in-your-childhoo", "arguing-with-your-mother"]},
  {"id": "apocalypse", "slug": "apocalypse", "name": "Apocalypse", "scenes": ["a-natural-disaster-ending-the-world", "nuclear-war-or-a-huge-explosion", "a-zombie-apocalypse"]},
  {"id": "arguing", "slug": "dispute", "name": "Dispute", "scenes": ["arguing-with-your-partner", "arguing-with-a-parent-or-with-your-chil", "arguing-with-a-friend"]},
  {"id": "angel", "slug": "ange", "name": "Ange", "scenes": ["an-angel-speaking-to-you", "a-guardian-angel-protecting-you", "becoming-an-angel"]},
  {"id": "accident", "slug": "accident", "name": "Accident", "scenes": ["car-accident-while-driving", "witnessing-an-accident", "a-plane-crash"]},
  {"id": "abandonment", "slug": "abandon", "name": "Abandon", "scenes": ["a-partner-leaving-you", "being-left-behind-by-a-group", "a-parent-who-does-not-come-back"]},
  {"id": "crying", "slug": "pleurer", "name": "Pleurer", "scenes": ["crying-from-sadness-or-grief", "tears-of-joy-or-relief", "crying-in-front-of-others"]},
  {"id": "cliff", "slug": "falaise", "name": "Falaise", "scenes": ["standing-at-the-edge", "falling-off-a-cliff", "jumping-on-purpose"]},
  {"id": "lost", "slug": "perdu", "name": "Être Perdu", "scenes": ["lost-in-a-city", "can-t-find-your-way-home", "lost-in-a-building-or-a-maze"]},
  {"id": "ex-partner", "slug": "ex-partenaire", "name": "Ex-Partenaire", "scenes": ["getting-back-together-with-your-ex", "your-ex-with-someone-new", "arguing-with-your-ex"]},
  {"id": "rainbow", "slug": "arc-en-ciel", "name": "Arc-en-ciel", "scenes": ["rainbow-after-a-storm", "double-rainbow", "a-rainbow-that-fades"]},
  {"id": "phone", "slug": "telephone", "name": "Téléphone", "scenes": ["a-phone-ringing", "not-being-able-to-make-a-call", "missing-a-call"]},
  {"id": "school", "slug": "ecole", "name": "École", "scenes": ["can-t-find-your-classroom", "unprepared-for-a-test", "back-at-school-as-an-adult"]},
  {"id": "pregnancy", "slug": "grossesse", "name": "Grossesse", "scenes": ["finding-out-you-are-pregnant", "being-heavily-pregnant", "someone-else-is-pregnant"]},
  {"id": "swimming", "slug": "nager", "name": "Nager", "scenes": ["swimming-effortlessly", "struggling-to-swim", "swimming-underwater"]},
  {"id": "blood", "slug": "sang", "name": "Sang", "scenes": ["blood-on-your-hands", "bloodstained-clothes-or-objects", "someone-else-s-blood"]},
  {"id": "child", "slug": "enfant", "name": "Enfant", "scenes": ["a-happy-playing-child", "a-crying-or-upset-child", "a-lost-child"]},
  {"id": "clothes", "slug": "vetements", "name": "Vêtements", "scenes": ["being-underdressed-in-public", "wearing-someone-else-s-clothes", "not-finding-the-right-outfit"]},
  {"id": "path", "slug": "chemin", "name": "Chemin / Route", "scenes": ["a-clear-open-path", "an-overgrown-or-blocked-path", "a-fork-or-crossroads"]},
  {"id": "plane", "slug": "avion", "name": "Avion", "scenes": ["smooth-flight", "turbulence-during-the-flight", "plane-crash-or-emergency-landing"]},
  {"id": "night", "slug": "nuit", "name": "Nuit / Obscurité", "scenes": ["walking-alone-in-the-dark", "a-starry-or-moonlit-night", "total-darkness"]},
  {"id": "mouth", "slug": "bouche", "name": "Bouche", "scenes": ["unable-to-open-your-mouth-or-speak", "something-stuck-in-your-mouth", "a-mouth-that-will-not-close"]},
  {"id": "wedding", "slug": "mariage", "name": "Mariage", "scenes": ["your-own-wedding", "someone-else-s-wedding", "being-late-for-the-wedding"]},
  {"id": "hospital", "slug": "hopital", "name": "Hôpital", "scenes": ["being-in-a-hospital", "a-hospital-with-doctors-or-nurses", "a-hospital-full-of-sick-people"]},
  {"id": "running", "slug": "courir", "name": "Courir", "scenes": ["running-away-from-danger", "running-but-moving-slowly", "running-towards-a-goal"]},
  {"id": "chase", "slug": "poursuite", "name": "Poursuite / Être poursuivi", "scenes": ["being-chased-by-a-stranger", "being-chased-by-an-animal", "being-chased-by-someone-you-know"]},
  {"id": "spider", "slug": "araignee", "name": "Araignée", "scenes": ["a-spider-spinning-its-web", "being-caught-in-a-web", "being-bitten-by-a-spider"]},
  {"id": "flood", "slug": "inondation", "name": "Inondation", "scenes": ["floodwater-coming-into-your-home", "being-swept-away-by-floodwater", "escaping-a-flood"]},
  {"id": "exam", "slug": "examen", "name": "Examen / Test", "scenes": ["being-unprepared-for-an-exam", "arriving-late-to-an-exam", "an-exam-in-a-subject-you-never-studied"]},
  {"id": "nudity", "slug": "nudite", "name": "Nudité", "scenes": ["naked-and-embarrassed", "naked-but-no-one-notices", "partly-dressed-or-wearing-the-wrong-clo"]},
  {"id": "deceased-person", "slug": "defunt", "name": "Défunt / Personne décédée", "scenes": ["a-peaceful-visit", "a-deceased-person-who-seems-alive", "receiving-a-message"]},
  {"id": "sun", "slug": "soleil", "name": "Soleil", "scenes": ["bright-warm-sun", "sunrise", "sunset"]},
  {"id": "tree", "slug": "arbre", "name": "Arbre", "scenes": ["large-healthy-tree", "dead-or-dying-tree", "climbing-a-tree"]},
  {"id": "lion", "slug": "lion", "name": "Lion", "scenes": ["a-calm-majestic-lion", "a-lion-attacking-or-chasing-you", "taming-or-befriending-a-lion"]},
  {"id": "money", "slug": "argent", "name": "Argent", "scenes": ["finding-money", "losing-money-or-a-wallet", "counting-money"]},
  {"id": "death", "slug": "mort", "name": "Mort", "scenes": ["your-own-death", "a-loved-one-dying", "a-stranger-dying"]},
  {"id": "light", "slug": "lumiere", "name": "Lumière", "scenes": ["a-light-switch-that-does-nothing", "a-light-going-out", "a-blinding-light"]},
  {"id": "lighthouse", "slug": "phare", "name": "Phare", "scenes": ["a-lighthouse-beam-sweeping-the-night", "a-lighthouse-that-goes-dark", "seeing-a-lighthouse-from-a-boat-in-a-s"]},
  {"id": "window", "slug": "fenetre", "name": "Fenêtre", "scenes": ["looking-out-of-a-window", "someone-at-the-window", "a-window-that-will-not-close"]},
  {"id": "train-station", "slug": "gare", "name": "Gare", "scenes": ["missing-the-train", "waiting-on-a-platform", "the-wrong-platform-or-the-wrong-train"]},
  {"id": "wall", "slug": "mur", "name": "Mur", "scenes": ["a-wall-blocking-your-way", "climbing-over-a-wall", "a-crumbling-or-collapsing-wall"]},
  {"id": "library", "slug": "bibliotheque", "name": "Bibliothèque", "scenes": ["searching-for-a-book-you-cannot-find", "an-endless-library", "a-silent-library-at-night"]},
  {"id": "neighbor", "slug": "voisin", "name": "Voisin", "scenes": ["an-argument-with-a-neighbor", "a-neighbor-coming-into-your-home", "a-friendly-or-helpful-neighbor"]},
  {"id": "hallway", "slug": "couloir", "name": "Couloir", "scenes": ["an-endless-hallway", "doors-on-both-sides", "a-dark-hallway-at-night"]},
  {"id": "city", "slug": "ville", "name": "Ville", "scenes": ["an-unknown-city", "being-lost-in-a-city", "a-city-at-night"]},
  {"id": "street", "slug": "rue", "name": "Rue", "scenes": ["an-empty-street-at-night", "a-busy-crowded-street", "the-street-where-you-grew-up"]},
  {"id": "tunnel", "slug": "tunnel", "name": "Tunnel", "scenes": ["a-dark-tunnel", "light-at-the-end-of-the-tunnel", "a-tunnel-that-narrows"]},
  {"id": "maze", "slug": "labyrinthe", "name": "Labyrinthe", "scenes": ["lost-in-a-maze-with-no-way-out", "a-hedge-maze-or-garden-maze", "a-maze-of-corridors-or-rooms"]},
  {"id": "tower", "slug": "tour", "name": "Tour", "scenes": ["climbing-a-tower-or-endless-stairs", "stuck-at-the-top-of-a-tower", "a-tower-collapsing-or-leaning"]},
  {"id": "wind", "slug": "vent", "name": "Vent", "scenes": ["a-strong-wind-pushing-you-back", "being-lifted-by-the-wind", "wind-blowing-through-the-house"]},
  {"id": "fog", "slug": "brouillard", "name": "Brouillard", "scenes": ["driving-in-fog", "being-lost-in-fog", "someone-appearing-out-of-the-fog"]},
  {"id": "ice", "slug": "glace", "name": "Glace / Gel", "scenes": ["thin-ice-cracking-under-you", "falling-through-the-ice", "slipping-or-unable-to-stand-on-ice"]},
  {"id": "clouds", "slug": "nuages", "name": "Nuages", "scenes": ["white-clouds-drifting-in-a-blue-sky", "dark-clouds-gathering", "walking-or-lying-on-clouds"]},
  {"id": "waves", "slug": "vagues", "name": "Vagues", "scenes": ["watching-huge-waves-from-the-shore", "being-knocked-over-by-a-wave", "a-wave-about-to-break-over-you"]},
  {"id": "outer-space", "slug": "espace", "name": "Espace / Planètes", "scenes": ["floating-weightless-in-space", "travelling-to-another-planet", "seeing-the-earth-from-far-away"]},
  {"id": "burglar", "slug": "cambrioleur", "name": "Voleur / Cambrioleur", "scenes": ["hearing-a-burglar-in-the-house-at-nigh", "being-robbed", "hiding-from-a-burglar"]},
  {"id": "royalty", "slug": "roi-reine", "name": "Roi / Reine", "scenes": ["meeting-a-king-or-queen", "being-crowned-king-or-queen", "a-king-or-queen-giving-you-an-order"]},
  {"id": "crowd", "slug": "foule", "name": "Foule", "scenes": ["being-lost-in-a-crowd", "a-crowd-staring-at-you", "speaking-or-performing-in-front-of-a-c"]},
  {"id": "twins", "slug": "jumeaux", "name": "Jumeaux", "scenes": ["being-pregnant-with-twins", "having-a-twin-you-never-had", "seeing-identical-twins"]},
  {"id": "dragon", "slug": "dragon", "name": "Dragon", "scenes": ["a-dragon-attacking-or-chasing-you", "fighting-or-slaying-a-dragon", "riding-or-flying-on-a-dragon"]},
  {"id": "unicorn", "slug": "licorne", "name": "Licorne", "scenes": ["seeing-a-unicorn", "riding-a-unicorn", "a-wounded-black-or-dark-unicorn"]},
  {"id": "fox", "slug": "renard", "name": "Renard", "scenes": ["a-fox-crossing-the-road", "a-fox-watching-you", "a-fox-biting-or-attacking-you"]},
  {"id": "fly", "slug": "mouche", "name": "Mouche", "scenes": ["a-swarm-of-flies", "killing-a-fly", "flies-on-food"]},
  {"id": "jellyfish", "slug": "meduse", "name": "Méduse", "scenes": ["being-stung-by-a-jellyfish", "swimming-among-many-jellyfish", "a-glowing-jellyfish-in-the-dark"]},
  {"id": "octopus", "slug": "pieuvre", "name": "Pieuvre / Poulpe", "scenes": ["tentacles-wrapping-around-you", "an-octopus-watching-you", "a-cloud-of-ink"]},
  {"id": "broken-glass", "slug": "verre-brise", "name": "Verre brisé", "scenes": ["walking-on-broken-glass", "breaking-a-glass-yourself", "glass-in-your-mouth"]},
  {"id": "gift", "slug": "cadeau", "name": "Cadeau", "scenes": ["receiving-an-unexpected-gift", "opening-an-empty-box", "a-gift-from-someone-who-has-died"]},
  {"id": "bag", "slug": "sac", "name": "Sac / Sac à main", "scenes": ["losing-your-bag", "a-stolen-bag", "a-bag-that-is-too-heavy"]},
  {"id": "explosion", "slug": "explosion", "name": "Explosion / Bombe", "scenes": ["a-sudden-explosion-out-of-nowhere", "a-bomb-you-have-to-defuse", "an-explosion-in-the-house"]},
  {"id": "searching", "slug": "chercher", "name": "Chercher quelque chose", "scenes": ["looking-for-your-keys-or-your-phone", "looking-for-your-car-in-a-car-park", "searching-and-never-finding"]},
  {"id": "driving", "slug": "conduire", "name": "Conduire / Perdre le contrôle", "scenes": ["brakes-that-stop-working", "driving-without-a-licence-or-without-k", "someone-else-grabbing-the-wheel"]},
  {"id": "climbing", "slug": "grimper", "name": "Grimper", "scenes": ["climbing-a-mountain", "climbing-a-ladder", "never-reaching-the-top"]},
  {"id": "breakup", "slug": "rupture", "name": "Rupture", "scenes": ["being-left-by-your-current-partner", "breaking-up-with-your-partner", "an-ex-breaking-up-with-you-again"]},
  {"id": "stage", "slug": "etre-sur-scene", "name": "Être sur scène", "scenes": ["forgetting-your-lines-on-stage", "stage-fright-before-going-on", "performing-without-rehearsing"]},
  {"id": "clock", "slug": "horloge", "name": "Horloge", "scenes": ["arretee", "aiguilles", "clocher"]},
  {"id": "candle", "slug": "bougie", "name": "Bougie", "scenes": ["seule", "anniversaire", "ceremonie"]},
  {"id": "christmas", "slug": "noel", "name": "Noël", "scenes": ["a-decorated-christmas-tree", "christmas-with-a-loved-one-who-has-died", "christmas-out-of-season"]},
  {"id": "party", "slug": "fete", "name": "Fête", "scenes": ["a-party-full-of-strangers", "a-birthday-party", "nobody-comes-to-your-party"]},
  {"id": "family", "slug": "repas-de-famille", "name": "Repas de famille", "scenes": ["a-family-meal-around-one-table", "a-relative-who-has-died-sits-at-the-table", "an-argument-during-the-family-meal"]},
  {"id": "fireworks", "slug": "feu-d-artifice", "name": "Feu d'artifice", "scenes": ["fireworks-in-the-night-sky", "fireworks-going-off-inside-the-house", "fireworks-falling-on-you"]},
  {"id": "cake", "slug": "gateau", "name": "Gâteau", "scenes": ["a-birthday-cake", "baking-a-cake", "a-cake-you-cannot-eat"]},
  {"id": "alcohol", "slug": "alcool", "name": "Alcool", "scenes": ["being-drunk", "drinking-again-after-quitting", "a-drunk-relative"]},
  {"id": "travel", "slug": "voyage", "name": "Voyage", "scenes": ["travelling-to-another-country", "travelling-by-train", "travelling-with-your-family"]},
  {"id": "dancing", "slug": "danser", "name": "Danser", "scenes": ["dancing-with-someone", "dancing-alone", "dancing-with-someone-who-has-died"]},
  {"id": "lottery", "slug": "gagner-au-loto", "name": "Gagner au loto", "scenes": ["winning-the-jackpot", "dreaming-of-the-winning-numbers", "someone-else-wins"]},
  {"id": "jewelry", "slug": "bijoux", "name": "Bijoux", "scenes": ["gold-jewellery", "losing-a-piece-of-jewellery", "finding-jewellery"]},
  {"id": "urinating", "slug": "uriner", "name": "Uriner", "scenes": ["urinating-in-public", "wetting-the-bed", "being-unable-to-stop"]},
  {"id": "eggs", "slug": "oeufs", "name": "Œufs", "scenes": ["broken-eggs", "eggs-in-a-nest", "eggs-hatching"]},
  {"id": "meat", "slug": "viande", "name": "Viande", "scenes": ["raw-meat", "cooking-or-grilling-meat", "buying-meat"]},
  {"id": "insects", "slug": "insectes", "name": "Insectes", "scenes": ["insects-crawling-on-you", "insects-in-the-house", "insects-in-your-bed"]},
  {"id": "wedding-dress", "slug": "robe-de-mariee", "name": "Robe de mariée", "scenes": ["wearing-a-wedding-dress", "a-stained-or-torn-wedding-dress", "choosing-a-wedding-dress"]},
  {"id": "fruit", "slug": "fruits", "name": "Fruits", "scenes": ["ripe-fruit", "rotten-fruit", "picking-fruit-from-the-tree"]},
  {"id": "cleaning", "slug": "faire-le-menage", "name": "Faire le ménage", "scenes": ["cleaning-the-house", "cleaning-someone-elses-home", "dirt-that-keeps-coming-back"]},
  {"id": "smoking", "slug": "fumer", "name": "Fumer", "scenes": ["smoking-after-you-have-quit", "smoking-when-you-have-never-smoked", "smoking-a-cigar"]},
  {"id": "period", "slug": "regles", "name": "Règles", "scenes": ["a-period-that-starts-unexpectedly", "a-stain-on-your-clothes", "a-period-after-the-menopause"]},
  {"id": "bull", "slug": "taureau", "name": "Taureau", "scenes": ["a-bull-chasing-you", "a-black-bull", "bulls-loose-in-the-street"]},
] as const;

// Cover every combination of optional questions and caveats, the longest
// translated headings, and the water and lightning regressions. Six examples
// retain their five screenshots each. Failures still get the runner's capture.
const SAMPLE_PACKS = new Set(['god', 'whale', 'boat', 'lightning', 'house', 'snake']);
const INTERACTION_PACKS = [...SAMPLE_PACKS, 'driving', 'chase', 'falling', 'drowning', 'wolf', 'cheating'];
type Pack = typeof NEW_SYMBOL_PACKS[number];
// These cover the eight French question/caveat combinations in the original
// Atlas, both FAQ lengths, the long dog labels and all six rollout batches.
const ATLAS_EXAMPLES = new Set(['snake', 'house', 'moon', 'dog', 'key', 'baby', 'wolf', 'snow']);
export const visitAtlas = (id: string) => ATLAS_EXAMPLES.has(id) || !sharedPack(id);
export const PACK_FILES = 6;
const groups = () => groupPacks(NEW_SYMBOL_PACKS, INTERACTION_PACKS, sharedPack);
let scheduled: ReturnType<typeof groups> | undefined;
export const packsOfFile = (file: number) => (scheduled ??= groups()).filter((_, i) => i % PACK_FILES === file - 1);

// Build this index on the first pack in a worker. Listing the journeys does
// not need any built HTML. Each visit receives a fresh document.
const PACK_ROUTES = [['en', 'symbols'], ['es', 'simbolos'], ['de', 'traumsymbole'], ['it', 'simboli'], ['pt-br', 'simbolos']] as const;
type PackContent = Record<'fr' | 'en' | 'es' | 'de' | 'it' | 'pt', { slug: string; name: string; faq?: unknown[]; documentIntro?: { scenes?: { variation: string; meaning?: string }[] } }>;
let translations: Map<string, PackContent> | undefined;
const longestTitle = new Map<string, string>();
export function packTranslations(id: string) {
  if (!translations) {
    const catalog: { symbols: (PackContent & { id: string })[] } =
      JSON.parse(readFileSync(new URL('../../data/dream-symbols.json', import.meta.url), 'utf8'));
    const byId = new Map(catalog.symbols.map(symbol => [symbol.id, symbol]));
    const packs = NEW_SYMBOL_PACKS.map(pack => {
      const symbol = byId.get(pack.id);
      if (!symbol) throw new Error('Missing symbol in dream-symbols.json: ' + pack.id);
      return symbol;
    });
    for (const [lang] of PACK_ROUTES) {
      const key = lang === 'pt-br' ? 'pt' : lang;
      const longest = packs.reduce((a, b) => a[key].name.length >= b[key].name.length ? a : b);
      longestTitle.set(lang, longest.id);
    }
    translations = byId;
  }
  const match = translations.get(id);
  if (!match) throw new Error('Missing symbol in dream-symbols.json: ' + id);
  return match;
}

// Only share a render when the generated styles, engine and responsive
// artwork still match the French page. Unknown markup gets a real visit.
export function symbolLayout(path: string) {
  const html = readFileSync(new URL('../../docs' + path, import.meta.url), 'utf8');
  const parts = [
    html.match(/<body\b[^>]*>/g),
    html.match(/<article\b[^>]*>/g),
    html.match(/<link\b[^>]*\brel="stylesheet"[^>]*>/g),
    html.match(/<style\b[^>]*>.*?<\/style>/gs),
    html.match(/<script\b[^>]*\bsrc="[^"]+"[^>]*>/g),
    html.match(/<script\b[^>]*\bid="symbol-living-config"[^>]*>.*?<\/script>/gs),
    [String(html.includes('class="atlas-caveat"'))],
    html.match(/<picture class="symbol-hero-media">.*?<\/picture>/gs)
      ?.map(picture => picture.replace(/\balt="[^"]*"/g, 'alt=""')),
  ];
  return parts.every(group => group?.length) ? JSON.stringify(parts) : undefined;
}

// The two localized web readings have short first-person labels, their own questions
// and links into longer cards. Paintings stay with the original illustrated cards.
export const guidedReadings: Record<string, { id: string; label: string; question: string; card: string }[]> = {
  '/it/simboli/incidente.html': [
    { id: 'car-accident-while-driving', label: 'Guidavo', question: 'Quando hai capito che dovevi frenare?', card: 'Fare un incidente in auto mentre guidi' },
    { id: 'passeggero', label: 'Ero in auto ma non guidavo', question: 'Che cosa avresti voluto dire a chi guidava?', card: 'Essere passeggero durante l’incidente' },
    { id: 'witnessing-an-accident', label: 'Ho visto lo scontro', question: 'Qual è stata la prima cosa che hai fatto?', card: 'Assistere a un incidente stradale altrui' },
  ],
  '/es/simbolos/arbol.html': [
    { id: 'large-healthy-tree', label: 'Era enorme', question: '¿Qué veías desde debajo de sus ramas?', card: 'Árbol grande y saludable' },
    { id: 'arbol-caido', label: 'Se cayó', question: '¿Qué hiciste al verlo caer?', card: 'Soñar que un árbol se cae' },
    { id: 'arbol-cortado', label: 'Alguien lo cortó', question: '¿Querías que esa persona se detuviera?', card: 'Soñar que alguien corta un árbol' },
  ],
};

const extraChristmasScenes = ['opening-an-empty-box', 'a-starry-or-moonlit-night', 'looking-out-of-a-window'];
const borrowedArt: Record<string, string> = {
  'scene-opening-an-empty-box': 'gift',
  'scene-a-starry-or-moonlit-night': 'night',
  'scene-looking-out-of-a-window': 'window',
};

type Entry = { variations: { context: string; meaning: string }[] };
type Entries = Record<string, Record<string, Entry>>;
const extended: Entries = JSON.parse(readFileSync(new URL('../../data/dream-symbols-extended.json', import.meta.url), 'utf8')).symbols;
const tier3: Entries = JSON.parse(readFileSync(new URL('../../data/dream-symbols-extended-tier3.json', import.meta.url), 'utf8'));
const flatText = (text: string) => text.replace(/<[^>]+>/g, '').replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"')
  .replace(/—/g, ',').replace(/\s+/g, '').replace(/,,/g, ',');

// Read the page a visitor actually opened, plus all published translations.
// A detached translation never runs its scripts or requests its artwork.
async function readPackContent({ paths, guided }: { paths: string[]; guided: typeof guidedReadings }) {
  const words = (node: Element | null) => node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const flat = (node: Element | null) => words(node).replace(/\s+/g, '');
  return Promise.all(paths.map(async path => {
    let doc = document;
    if (path !== location.pathname) {
      const response = await fetch(path, { mode: 'same-origin', redirect: 'error' });
      if (!response.ok) throw new Error(path + ' returned ' + response.status);
      doc = new DOMParser().parseFromString(await response.text(), 'text/html');
    }
    const choices = Array.from(doc.querySelectorAll<HTMLButtonElement>('#scenes .choix'), (button, index) => {
      const panel = doc.getElementById(button.getAttribute('aria-controls')!)!;
      const prompt = guided[path]?.[index];
      const title = words(button);
      const painted = button.querySelector('.mini')!.getAttribute('data-living-surface');
      const heading = words(panel.querySelector('h3'));
      const complete = !!title && !!heading && !!words(panel.querySelector('p')) &&
        panel.getAttribute('aria-labelledby') === button.id && !!panel.querySelector('.peinture[src]') &&
        (!painted || painted === 'scene-' + button.dataset.scene) &&
        (!prompt || (title === prompt.label && heading === prompt.question &&
          words(panel.querySelector('.scene-context')) === prompt.card && button.dataset.scene === prompt.id));
      return { id: button.dataset.scene!, complete, painted, text: flat(button) + flat(panel) };
    });
    const links = Array.from(doc.querySelectorAll<HTMLAnchorElement>('#meaning a[href^="#scene-"], .faq-row .jump'));
    const faq = Array.from(doc.querySelectorAll('.faq-row'), node => [words(node.querySelector('summary')), words(node.querySelector('.answer p'))]);
    const schema = Array.from(doc.querySelectorAll('script[type="application/ld+json"]'))
      .map(node => JSON.parse(node.textContent!)).find(node => node['@type'] === 'FAQPage');
    const answers: string[][] = schema?.mainEntity.map((item: { name: string; acceptedAnswer: { text: string } }) =>
      [item.name, item.acceptedAnswer.text].map(t => t.replace(/\s+/g, ' ').trim())) ?? [];
    const config: NonNullable<ReturnType<typeof readAtlasSix>['config']> =
      JSON.parse(doc.getElementById('symbol-living-config')?.textContent ?? 'null');
    const surfaces = config?.surfaces.map(({ name, scenes }) => ({
      name, variants: Object.entries(scenes).map(([view, { layers }]) =>
        ({ view, channels: layers.map(layer => [layer.channel, layer.src]) })),
    }));
    const sources = Array.from(doc.querySelectorAll<HTMLSourceElement>('.symbol-hero-media source'));
    const actions = Array.from(doc.querySelectorAll('.atlas-actions'), group =>
      Array.from(group.querySelectorAll<HTMLAnchorElement>('a'), link => ({
        href: link.getAttribute('href') ?? '',
        labelled: !!(words(link) || link.querySelector<HTMLImageElement>('img.store-badge')?.alt.trim()),
        web: link.classList.contains('symbol-webapp-cta'), primary: link.classList.contains('atlas-primary'),
      })));
    return {
      faq, answers,
      navigation: doc.querySelectorAll('#meaning a[href^="#scene-"]').length >= 1 &&
        links.every(link => !!doc.getElementById(link.hash.slice(1))?.matches('.choix')) &&
        !!words(doc.querySelector('#scenes .open-scenes')) && !!doc.querySelector('dialog#lecteur .fermer') &&
        !!doc.querySelector('#questions li') && !doc.querySelector('#variations, .symbol-jump-nav') &&
        doc.querySelectorAll('.atlas-index a').length === 5 && !!doc.querySelector('.atlas-index a[href="#faq"]'),
      related: Array.from(doc.querySelectorAll('.associes-liens a'), link => link.getAttribute('href')),
      surfaces, lang: doc.documentElement.lang, title: words(doc.querySelector('h1')), choices, actions,
      canonical: doc.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? '',
      meaning: !!words(doc.querySelector('#meaning .prose p')),
      portraitWidth: Math.max(...sources.filter(node => node.media.includes('portrait')).flatMap(node =>
        node.srcset.split(',').map(candidate => Number(candidate.trim().split(' ')[1]?.replace('w', '') ?? 0)))),
      portrait: sources.find(node => node.media.includes('portrait'))?.srcset ?? '',
      wide: sources.find(node => !node.media)?.srcset ?? '',
    };
  }));
}

export async function expectNewSymbolPack(page: Pack, readings: Pack[], { app, browser, screen }: { app: App; browser: Browser; screen: Screen }) {
  const sample = async (label: string) => { if (SAMPLE_PACKS.has(page.id)) await app.screenshot(label); };
  // Decoding these large paintings takes 2 s on a free machine and over 20 s on a saturated one,
  // against a default limit of 30 s: this checks that they move, not how fast they start (#1000).
  const allMoving = (names: string[]) => expectMovingPaintings(browser, page.id, names, 60_000);
  const moving = (name: string) => allMoving([name]);
  const french = '/fr/symboles/' + page.slug + '.html';
  await browser.setViewport({ width: 2560, height: 1440 });
  await app.open(french);
  await browser.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(screen.getByRole('heading', { level: 1 })).toHaveText(page.name);
  // Keep the art review clear of the consent banner, using the real opt-out control.
  await screen.getByRole('button', { name: 'Continuer sans mesure', exact: true }).tap();
  expect(await browser.evaluate(() => document.getElementById('noctalia-analytics-consent')?.hidden ?? false)).toBe(true);
  await moving('hero');
  const wide = await browser.evaluate(readAtlasSix);
  expect(wide.src).toContain('/' + page.id + '/hero-');
  expect(wide.overflow).toBe(false);
  expect(wide.paintingAnimations).toBe(0);
  expect(wide.hero.top).toBe(0);
  expect(wide.hero.width).toBe(2560);
  await sample('pack-' + page.id + '-2560-hero');

  await browser.evaluate(() => {
    document.querySelector('[data-living-surface="plate"]')!.scrollIntoView({ block: 'center', behavior: 'instant' });
    return window.scrollY;
  });
  await moving('plate');
  await sample('pack-' + page.id + '-2560-plate');

  // As in the atlas and lot journeys, centre the whole list. Every thumbnail
  // must be on screen and animate both of its own layers in the same window.
  const choices = page.id === 'christmas' ? [...page.scenes, ...extraChristmasScenes] : page.scenes;
  const thumbnails = choices.map(scene => 'scene-' + scene);
  const visible = await browser.evaluate((names: string[]) => {
    document.querySelector('[data-living-surface="' + names[Math.floor(names.length / 2)] + '"]')!.scrollIntoView({ block: 'center', behavior: 'instant' });
    return names.map(name => {
      const box = document.querySelector('[data-living-surface="' + name + '"]')!.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth;
    });
  }, thumbnails);
  expect(visible, page.id).toEqual(thumbnails.map(() => true));
  await allMoving(thumbnails);
  expectSixScene(await browser.evaluate(readSixScene), choices[0]);
  const ids = await browser.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>('.choix'), node => node.dataset.scene!));
  for (const scene of [...ids.slice(1), ids[0]]) {
    await browser.locator('.choix[data-scene="' + scene + '"]').tap();
    expectSixScene(await browser.evaluate(readSixScene), scene);
  }
  await sample('pack-' + page.id + '-2560-scenes');
  const related = await browser.evaluate(() => {
    document.querySelector('.associes-liens')!.scrollIntoView({ block: 'center', behavior: 'instant' });
    return Array.from(document.querySelectorAll<HTMLElement>('.associes-liens .mini'), element => element.dataset.livingSurface!);
  });
  await allMoving(related);
  await browser.emulateMedia({ reducedMotion: 'reduce' });
  await expectReducedSurfaces(browser);

  await browser.setViewport({ width: 390, height: 844 });
  await app.open(french);
  await browser.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(screen.getByRole('heading', { level: 1 })).toHaveText(page.name);
  await moving('hero');
  const phone = await browser.evaluate(readAtlasSix);
  expect(phone.src).toContain('/' + page.id + '/portrait-');
  expect(phone.hero.top).toBe(0);
  expect(phone.hero.height).toBeCloseTo(844 * 0.75, 0);
  expect(phone.overflow).toBe(false);
  expect(await browser.evaluate(() => performance.getEntriesByType('resource').some(e => /\/plate-[0-9]+-/.test(e.name)))).toBe(false);
  await sample('pack-' + page.id + '-390-hero');

  await app.open(french + '#scenes');
  await expect(screen.getByRole('heading', { name: 'Scènes courantes', exact: true })).toBeVisible();
  await expect.poll(() => browser.evaluate(() => {
    const covers = Array.from(document.querySelectorAll('#navbar, .symbol-jump-nav'), node => node.getBoundingClientRect())
      .filter(rect => rect.height > 0 && rect.bottom > 0).map(rect => rect.bottom);
    const title = document.querySelector('#atlas-scenes-title')!.getBoundingClientRect();
    const hit = document.elementFromPoint(title.left + 8, title.top + title.height / 2);
    return title.top >= Math.max(0, ...covers) && title.bottom <= innerHeight && Boolean(hit?.closest('#atlas-scenes-title'));
  }), { timeout: 15_000, intervals: paintIntervals }).toBe(true);
  await allMoving(thumbnails);
  await sample('pack-' + page.id + '-390-scenes');

  // The actual mobile visit owns a bounded batch of six-document reads.
  // Additional entries never share its consent or interaction assertions.
  const checked = [];
  for (const entry of [page, ...readings]) {
    const paths = await checkPackDocuments(entry, { app, browser, screen });
    checked.push({ id: entry.id, paths });
  }
  // The runner hashes these alongside the report and the served file hashes.
  // Never infer an HTML check from the number of registered browser tests.
  if (process.env.E2E_SITE_SHARDS && process.env.E2E_OUTPUT) {
    const output = join(fileURLToPath(new URL('.', import.meta.url)), process.env.E2E_OUTPUT);
    const file = 'symbol-pages-' + encodeURIComponent(page.id) + '.json';
    writeFileSync(join(output, file), JSON.stringify({ visit: page.id, checked }), { flag: 'wx' });
  }
}

async function checkPackDocuments(page: Pack, { app, browser, screen }: { app: App; browser: Browser; screen: Screen }) {
  const french = '/fr/symboles/' + page.slug + '.html';
  const catalog = packTranslations(page.id);
  const pages = PACK_ROUTES.map(([lang, route]) => {
    const content = catalog[lang === 'pt-br' ? 'pt' : lang];
    return { lang, title: content.name, path: '/' + lang + '/' + route + '/' + content.slug + '.html' };
  });
  const all = [{ lang: 'fr', title: page.name, path: french }, ...pages];
  const scenes = page.scenes.flatMap(id => ['scene-' + id, 'scene-' + id + '-expanded']);
  const paths = all.map(p => p.path);
  const content = await browser.evaluate(readPackContent, { paths, guided: guidedReadings });
  for (const [index, { lang, title, path }] of all.entries()) {
    const text = content[index];
    expect([text.lang.toLowerCase(), text.title, text.meaning], path).toEqual([lang, title, true]);
    expect(text.canonical, path).toBe('https://noctalia.app' + path.replace(/\.html$/, ''));
    const key = (lang === 'pt-br' ? 'pt' : lang) as keyof PackContent;
    const source = catalog[key];
    const related = (catalog as PackContent & { relatedSymbols: string[] }).relatedSymbols;
    const prefix = path.slice(0, path.lastIndexOf('/') + 1);
    expect(text.related, path).toEqual(related.map(id => prefix + packTranslations(id)[key].slug));
    expect(text.navigation, path).toBe(true);
    expect(text.faq, path).toEqual(text.answers);
    expect(text.faq.length, path).toBeGreaterThanOrEqual(3);
    expect(text.faq.length, path).toBe(source.faq?.length ?? 0);
    const paintings = [...scenes, ...related.map(id => 'symbole-' + id)];
    if (page.id === 'christmas') paintings.push(...Object.keys(borrowedArt), ...extraChristmasScenes.map(id => 'scene-' + id + '-expanded'));
    expect(text.surfaces?.map(surface => surface.name).sort(), path).toEqual(['hero', 'plate', ...paintings].sort());
    for (const { name, variants } of text.surfaces) {
      if (name === 'hero') expect(variants.map(v => v.view).sort(), path).toEqual(['landscape', 'portrait']);
      else expect(variants.length, path).toBeGreaterThan(0);
      const owner = name.startsWith('symbole-') ? name.slice(8) : borrowedArt[name.replace(/-expanded$/, '')] ?? page.id;
      for (const { channels } of variants) {
        expect(channels.map(([channel, src]) => [channel, mediaPathname(src).replace(/-\d+-[0-9a-f]{12}\.\w+$/, '')]), path + ' ' + name)
          .toEqual([['a', '/img/symbols/atlas-six-v2/' + owner + '/layer'], ['b', '/img/symbols/atlas-six-v2/' + owner + '/accent']]);
      }
    }
    expect(text.actions.length, path).toBe(1);
    for (const links of text.actions) {
      const calls = links.filter(link => link.primary && !link.web);
      expect(calls.map(link => new URL(link.href).hostname).sort(), path)
        .toEqual(['apps.apple.com', 'play.google.com']);
      expect(links.filter(link => link.web).length, path).toBe(1);
      for (const { href, labelled, web, primary } of links) {
        expect(labelled, path).toBe(true);
        const url = new URL(href, 'https://noctalia.app');
        if (web) {
          expect([url.origin, url.pathname, url.searchParams.get('utm_content')], path)
            .toEqual(['https://dream.noctalia.app', '/', page.id]);
        } else if (primary && url.hostname === 'apps.apple.com') {
          expect(href, path).toBe('https://apps.apple.com/app/id6805876363');
        } else if (primary) {
          expect([url.origin, url.pathname, url.searchParams.get('id')], path)
            .toEqual(['https://play.google.com', '/store/apps/details', 'com.tanuki75.noctalia']);
        } else {
          expect(href.startsWith('/' + lang + '/') && url.origin === 'https://noctalia.app'
            && url.pathname.startsWith('/' + lang + '/'), path).toBe(true);
          expect(existsSync(new URL('../../docs' + url.pathname + '.html', import.meta.url)), path).toBe(true);
        }
      }
    }
    const painted = page.id === 'christmas' ? [...page.scenes, ...extraChristmasScenes] : page.scenes;
    expect(text.choices.filter(item => item.painted).map(item => item.id).sort(), path).toEqual([...painted].sort());
    expect(text.choices.every(item => item.complete), path).toBe(true);
    const variations = [...(extended[page.id]?.[key] ?? tier3[page.id][key]).variations];
    for (const prompt of source.documentIntro?.scenes ?? []) {
      if (prompt.meaning) variations.push({ context: prompt.variation, meaning: prompt.meaning });
    }
    expect(text.choices.length, path).toBe(variations.length);
    // French Christmas has bespoke two-paragraph readings, covered in the dedicated test.
    if (path !== '/fr/symboles/noel.html') {
      for (const variation of variations) {
        expect(text.choices.filter(item => item.text.includes(flatText(variation.context)) &&
          item.text.includes(flatText(variation.meaning))).length, path + ' ' + variation.context).toBe(1);
      }
    }
    expect(text.portraitWidth, path).toBeGreaterThanOrEqual(780);
    expect(text.portrait, path).toContain('/' + page.id + '/portrait-');
    expect(text.wide, path).toContain('/' + page.id + '/hero-');
  }
  // Each template has a real French visit. Keep the longest heading in
  // each translation as an overflow probe, plus the exhaustive opt-in sweep.
  const layout = symbolLayout(french);
  const render = pages.filter(({ lang, path }) =>
    process.env.E2E_SITE_ALL_LOCALES === '1' || longestTitle.get(lang) === page.id ||
    !layout || symbolLayout(path) !== layout);
  if (!render.length) return paths;
  for (const viewport of [{ width: 2560, height: 1440 }, { width: 390, height: 844 }]) {
    await browser.setViewport(viewport);
    for (const { path, title } of render) {
      await app.open(path);
      await expect(screen.getByRole('heading', { level: 1 })).toHaveText(title);
      await expect.poll(() => browser.evaluate(() => {
        const img = document.querySelector<HTMLImageElement>('.symbol-hero img');
        return Boolean(img?.complete && img.naturalWidth && document.querySelectorAll('.choix').length >= 3);
      })).toBe(true);
      const localized = await browser.evaluate(readAtlasSix);
      expect(localized.src).toContain('/' + page.id + '/' + (viewport.width === 390 ? 'portrait-' : 'hero-'));
      expect(localized.overflow).toBe(false);
      const first = guidedReadings[path]?.[0];
      const selected = await browser.evaluate(readSixScene);
      if (viewport.width === 390) expect(selected).toEqual({ checked: null, shown: [] });
      else {
        expectSixScene(selected, first?.id ?? page.scenes[0]);
        if (first) expect(selected.shown[0].title).toBe(first.question);
      }
    }
  }
  return paths;
}
