import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { answerAnalytics, scrollToY, serveCleanUrls } from '../site-fixtures';

const article = '/fr/blog/pourquoi-nous-revons-science.html';

test.beforeEach(answerAnalytics);

const territories = [
  ['La Forêt des symboles', 'Que signifie ce que vous avez vu en rêve', '/fr/guides/dictionnaire-symboles-reves'],
  ['Les Îles des rêves lucides', 'Et si vous pouviez décider de la suite de votre rêve', '/fr/blog/guide-reve-lucide-debutant'],
  ['L’Océan des émotions', 'Pourquoi certains rêves reviennent-ils sans cesse', '/fr/blog/signification-reves-recurrents'],
  ['La Bibliothèque des rêves', 'Comment garder une trace de vos rêves', '/fr/guides/'],
  ['L’Observatoire du sommeil', 'Que fait votre cerveau quand vous rêvez', '#article'],
];

for (const viewport of [{ width: 320, height: 568 }, { width: 480, height: 320 }, { width: 568, height: 320 }]) {
  test(`the observatory names all five destinations and shows the right question at ${viewport.width}px`, async ({ app, browser, screen }) => {
    await browser.setViewport(viewport);
    await browser.emulateMedia({ reducedMotion: 'no-preference' });
    await app.open(article + '#atlas');
    await expect(browser.locator('.ob-explorer[open]')).toBeVisible();
    const visibleLabels = () => browser.evaluate(() => Array.from(document.querySelectorAll('.ob-name')).every(name => {
      const theme = name.querySelector('em')!;
      // The label's negative-z halo must stay in front of the animated water and stars.
      if (getComputedStyle(name).isolation !== 'isolate' || getComputedStyle(name, '::before').backgroundImage === 'none') return false;
      return [name, theme].every(part => {
        const r = part.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight &&
          name.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      });
    }));
    await expect.poll(visibleLabels).toBe(true);
    await expect.poll(() => browser.evaluate(() => {
      const tools = document.querySelector('.ob-tools')!.getBoundingClientRect();
      const guides = document.querySelector('.ob-shelf:not([hidden]) .ob-guides')!.getBoundingClientRect();
      const switches = Array.from(document.querySelectorAll('.ob-switch button'));
      return (guides.right <= tools.left || guides.bottom <= tools.top) && switches.length === 2 &&
        switches.every(button => parseFloat(getComputedStyle(button).fontSize) > 0 ||
          button.querySelector('svg')!.getBoundingClientRect().width >= 16);
    })).toBe(true);
    await expect(browser.locator('#ob-instruction')).toHaveText('Choisissez un thème, puis une lecture.');
    const effects = new Set<string>();
    for (const [name, question, target] of territories) {
      await screen.getByRole('button', { name, exact: true }).tap();
      const chosen = browser.locator('.ob-shelf:not([hidden]) h2');
      await expect(chosen).toContainText(question);
      await expect(browser.locator(`.ob-shelf:not([hidden]) a[href="${target}"]`)).toBeVisible();
      // Test both ends in screen coordinates after the entrance transition.
      await expect.poll(() => browser.evaluate(() => {
        const path = document.querySelector<SVGPathElement>('.ob-connection path')!;
        const matrix = path.getScreenCTM();
        const reaches = (distance: number, selector: string) => {
          const point = path.getPointAtLength(distance).matrixTransform(matrix!);
          const box = document.querySelector(selector)!.getBoundingClientRect();
          return Math.hypot(point.x - box.left - box.width / 2, point.y - box.top - box.height / 2) < 2;
        };
        return !!matrix && path.getTotalLength() > 0 &&
          reaches(0, '.ob-place[aria-pressed="true"] .ob-pin') &&
          reaches(path.getTotalLength(), '.ob-shelf:not([hidden]) .ob-location .ob-pin');
      })).toBe(true);
      const effect = await browser.evaluate(() => {
        const motif = document.querySelector('.ob-place[aria-pressed="true"] .ob-motif')!;
        return motif.getClientRects().length ? getComputedStyle(motif.firstElementChild!).animationName : 'none';
      });
      effects.add(effect);
    }
    expect(effects.has('none')).toBe(false);
    expect(effects.size).toBe(territories.length);
  });
}

test('the observatory reveals the selected readings in a short split-screen window', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 360, height: 320 });
  await browser.emulateMedia({ reducedMotion: 'reduce' });
  await app.open(article + '#atlas');
  await screen.getByRole('button', { name: 'La Forêt des symboles', exact: true }).tap();
  await expect.poll(() => browser.evaluate(() => {
    const guides = document.querySelector('#atlas-forest .ob-guides')!.getBoundingClientRect();
    const map = document.querySelector('#atlas')!;
    return guides.height > 0 && guides.top >= 0 && guides.bottom <= innerHeight &&
      map.closest('dialog')!.scrollTop > 0 && map.getAnimations({ subtree: true }).length === 0;
  })).toBe(true);
});

test('the observatory starts with the answer, illustrates the current chapter and resumes mid-paragraph', async ({ app, browser }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await browser.emulateMedia({ reducedMotion: 'no-preference' });
  await app.open(article);
  await expect.poll(() => browser.evaluate(() => {
    const title = document.querySelector('h1')!.getBoundingClientRect();
    const answer = document.querySelector('#quick-answer-title + p')!.getBoundingClientRect();
    return scrollY === 0 && !location.hash && title.top > 0 && title.bottom < answer.top
      && answer.bottom <= innerHeight && !document.querySelector('dialog[open]')
      && !performance.getEntriesByType('resource').some(r => /\/(archipelago|islands|portrait)\./.test(r.name));
  })).toBe(true);

  await browser.locator('.ob-chapters a[href="#memory-consolidation"]').tap();
  await expect.poll(() => browser.evaluate(() => {
    const target = document.querySelector('#memory-consolidation')!.getBoundingClientRect();
    const active = document.querySelector('.ob-chapters a[aria-current="location"]');
    const painting = document.querySelector<HTMLImageElement>('.ob-gallery .ob-shown img');
    return active?.getAttribute('href') === location.hash && target.top > 60 && target.top < 150
      && !!painting?.naturalWidth && painting.currentSrc.includes('/observatory/memory');
  })).toBe(true);

  // Merely returning to the fragment would lose the next 317px of reading.
  const heading = await browser.evaluate(() => scrollY);
  const position = await browser.evaluate(scrollToY, heading + 317);
  await browser.locator('.ob-guide .ob-open').tap();
  await expect.poll(() => browser.evaluate(() => {
    const map = document.querySelector('#atlas')!;
    const lens = document.querySelector('.ob-lens')!;
    return location.hash === '#atlas' && !!map.closest('dialog[open]') &&
      map.getAnimations().some(a => (a.effect as KeyframeEffect).getKeyframes().some(k => k.clipPath)) &&
      lens.getAnimations().length > 0;
  })).toBe(true);
  await browser.locator('.ob-forest').tap();
  await expect(browser.locator('#atlas-forest a[href="/fr/guides/dictionnaire-symboles-reves"]')).toBeVisible();
  await browser.locator('.ob-resume').tap();
  const reading = () => browser.evaluate(() => [location.hash, scrollY, !!document.querySelector('dialog[open]')]);
  await expect.poll(reading).toEqual(['#memory-consolidation', position, false]);
  await browser.evaluate(() => {
    history.forward();
    return null;
  });
  await expect(browser.locator('.ob-explorer[open] .ob-forest[aria-pressed="true"]')).toBeVisible();
  await browser.evaluate(() => {
    history.back();
    return null;
  });
  await expect.poll(reading).toEqual(['#memory-consolidation', position, false]);
});

test('the observatory guides the eye with one star and clears the path on arrival', async ({ app, browser }) => {
  await browser.emulateMedia({ reducedMotion: 'no-preference' });
  await app.open(article + '#atlas');
  await expect(browser.locator('.ob-explorer[open]')).toBeVisible();
  await browser.evaluate(() => document.fonts.ready.then(() => true));
  const result = await browser.evaluate(() => {
    // Redirect in mid-flight. Seek to half progress rather than racing the clock.
    const map = document.querySelector('#atlas')!;
    map.querySelector<HTMLElement>('.ob-forest')!.click();
    map.querySelector<HTMLElement>('.ob-isles')!.click();
    const star = map.querySelector('.ob-guiding-star')!;
    const line = map.querySelector('.ob-connection')!;
    const path = line.querySelector('path')!;
    for (const element of [star, line]) {
      const animation = element.getAnimations()[0];
      animation.currentTime = Number(animation.effect!.getTiming().duration) / 2;
    }
    const point = path.getPointAtLength(path.getTotalLength() / 2).matrixTransform(path.getScreenCTM()!);
    const rect = star.getBoundingClientRect();
    return [
      map.querySelectorAll('.ob-guiding-star').length,
      Math.hypot(rect.left + rect.width / 2 - point.x, rect.top + rect.height / 2 - point.y) < 2,
      Number(getComputedStyle(line).opacity) > 0,
      !!map.querySelector('#atlas-isles .ob-location .ob-arrival'),
    ];
  });
  expect(result).toEqual([1, true, true, true]);
  await expect.poll(() => browser.evaluate(() =>
    !document.querySelector('.ob-map > .ob-spark, .ob-arrival') &&
    getComputedStyle(document.querySelector('.ob-connection')!).opacity === '0'
  )).toBe(true);
});

test('the observatory star follows a reading title that reflows during the flight', async ({ app, browser }) => {
  await browser.emulateMedia({ reducedMotion: 'no-preference' });
  await app.open(article + '#atlas');
  await expect(browser.locator('.ob-explorer[open]')).toBeVisible();
  const result = await browser.evaluate(async () => {
    await document.fonts.ready;
    document.querySelector<HTMLElement>('.ob-observatory')!.click();
    const star = document.querySelector('.ob-guiding-star')!;
    const flight = star.getAnimations()[0];
    flight.pause();
    await flight.ready;
    const path = document.querySelector<SVGPathElement>('.ob-connection path')!;
    const before = path.getAttribute('d');
    // Reproduce a line wrapping when a late font replaces the fallback.
    document.querySelector('#atlas-observatory h2')!.append(document.createElement('br'), '…');
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const last = (flight.effect as KeyframeEffect).getKeyframes().at(-1)!;
    const end = new DOMMatrix(String(last.transform));
    const target = path.getPointAtLength(path.getTotalLength());
    const sameFlight = star.isConnected && star.getAnimations()[0] === flight;
    if (sameFlight) flight.play();
    return [before !== path.getAttribute('d'), sameFlight, Math.hypot(end.e - target.x, end.f - target.y) < 2];
  });
  expect(result).toEqual([true, true, true]);
});

test('the observatory on mobile supports the list, local search and motion-free reading', async ({ app, browser }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await browser.emulateMedia({ reducedMotion: 'reduce' });
  await app.open(article);
  await browser.locator('.ob-guide .ob-open').tap();
  await expect.poll(() => browser.evaluate(() => {
    const map = document.querySelector('#atlas')!;
    return [location.hash, map.getAnimations({ subtree: true }).length,
      getComputedStyle(document.querySelector('.ob-scenery')!).transform];
  })).toEqual(['#atlas', 0, 'none']);
  expect(await browser.evaluate(() => !document.querySelector('.ob-guiding-star') &&
    getComputedStyle(document.querySelector('.ob-connection')!).opacity === '0')).toBe(true);
  await expect(browser.locator('#atlas-observatory .ob-location .ob-pin')).toBeVisible();
  await browser.locator('.ob-switch [data-view="list"]').tap();
  await expect(browser.locator('.ob-connection')).toBeHidden();
  await expect(browser.locator('.ob-forest .ob-hint')).toContainText('Que signifie ce que vous avez vu en rêve');
  await expect(browser.locator('.ob-forest .ob-hint')).toBeVisible();
  await expect.poll(() => browser.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLAnchorElement>('.ob-places a'), a => a.hash)
  )).toEqual(['#atlas-observatory', '#atlas-forest', '#atlas-ocean', '#atlas-isles', '#atlas-library']);
  await browser.keyboard.press('Escape');
  await expect(browser.locator('.ob-map[data-view="map"] .ob-ocean')).toBeVisible();
  await browser.locator('.ob-find').tap();
  const search = browser.locator('#ob-library input');
  await search.fill('etoiles');
  await expect(browser.locator('#ob-library a[href="/fr/symboles/etoiles"]')).toBeVisible();
  await search.fill('pourquoi revons nous');
  await expect(browser.locator('#ob-library a[href="#article"]')).toBeVisible();
  await browser.keyboard.press('Enter');
  await expect.poll(() => browser.evaluate(() =>
    [location.hash, scrollY, !!document.querySelector('dialog[open]')]
  )).toEqual(['#article', 0, false]);

  await browser.locator('.ob-chapters summary').tap();
  await browser.locator('.ob-chapters a[href="#sources"]').tap();
  await expect.poll(() => browser.evaluate(() => {
    const bar = document.querySelector('.ob-guide')!.getBoundingClientRect();
    const sources = document.querySelector('#sources')!.getBoundingClientRect();
    const artwork = document.querySelector('#sources .ob-window')!.getBoundingClientRect();
    return location.hash === '#sources' && !document.querySelector<HTMLDetailsElement>('.ob-chapters')!.open
      && sources.top > bar.bottom && sources.top < innerHeight && artwork.top >= sources.top
      && artwork.bottom <= innerHeight && !document.querySelector('.ob-thread i')
      && document.documentElement.scrollWidth <= innerWidth;
  })).toBe(true);
  await browser.locator('.ob-end').tap();
  await expect(browser.locator('.ob-explorer[open]')).toBeVisible();
  await browser.keyboard.press('Escape');
  await expect.poll(() => browser.evaluate(() =>
    location.hash === '#sources' && document.querySelector('.ob-end')!.getBoundingClientRect().top < innerHeight
      && !document.querySelector('dialog[open]'))).toBe(true);
});

test('the observatory map opened from a symbol starts in the forest and returns to that symbol', async ({ app, browser }) => {
  await serveCleanUrls(browser);
  await browser.setViewport({ width: 1340, height: 850 });
  await app.open('/fr/symboles/etoiles.html');
  await browser.locator('#navDesktopLinks .noctalia-nav-map').tap();
  await expect(browser.locator('.ob-explorer[open] .ob-forest[aria-pressed="true"]')).toBeVisible();
  await expect(browser.locator('#atlas-forest a[href="/fr/guides/symboles-reves-les-plus-courants"]')).toBeVisible();
  await browser.locator('.ob-resume').tap();
  await expect.poll(() => browser.evaluate(() => location.pathname)).toBe('/fr/symboles/etoiles.html');
});

test('the observatory opens the forest into a reading and keeps the selected place on return', async ({ app, browser }) => {
  await serveCleanUrls(browser);
  await browser.emulateMedia({ reducedMotion: 'no-preference' });
  await browser.setViewport({ width: 390, height: 844 });
  await app.open(article + '#atlas-forest');
  const path = '/fr/guides/symboles-reves-les-plus-courants';
  const reading = browser.locator(`#atlas-forest a[href="${path}"]`);
  await expect(reading).toBeVisible();
  await expect.poll(() => browser.evaluate(() => {
    const { layer } = document.querySelector<HTMLElement>('#atlas-forest')!.dataset;
    const loaded = performance.getEntriesByType('resource').map(e => e.name);
    return !!layer && loaded.includes(new URL(layer, location.href).href)
      && loaded.some(src => src.includes('/common-dream-symbols-v1-4x5-'));
  })).toBe(true);
  await reading.tap();
  await expect.poll(() => browser.evaluate(() => {
    const paint = document.querySelector<HTMLImageElement>('.ob-passage img');
    return !!paint?.currentSrc.includes('/common-dream-symbols-v1-4x5-') && !!paint.naturalWidth &&
      !!document.querySelector('.ob-passage .ob-lens');
  })).toBe(true);
  const cover = await browser.evaluate(() =>
    document.querySelector<HTMLImageElement>('.ob-passage picture img')!.currentSrc);
  await browser.keyboard.press('Escape');
  await expect(browser.locator('.ob-passage')).toHaveCount(0);
  await expect(reading).toBeVisible();
  await reading.tap();
  // Wait for the new document before evaluating it. The map can still be in flight.
  await expect(browser.locator('h1.curation-h1')).toContainText('20 symboles de rêves courants');
  expect(await browser.evaluate(() => location.pathname)).toBe(path);
  await expect.poll(() => browser.evaluate(() =>
    document.querySelector<HTMLImageElement>('.pseo-hero-illustration img')?.currentSrc ?? null)).toBe(cover);
  await expect.poll(() => browser.evaluate(() => {
    const link = document.querySelector<HTMLAnchorElement>('#navDesktopLinks .noctalia-nav-map');
    return link?.hash === '#atlas-forest' && !document.documentElement.classList.contains('ob-arriving')
      && !sessionStorage.getItem('noctalia:atlas-entry');
  })).toBe(true);
  await browser.evaluate(() => { history.back(); return null; });
  await expect(browser.locator('.ob-explorer[open] .ob-forest[aria-pressed="true"]')).toBeVisible();
  await expect(reading).toBeVisible();
  await expect(browser.locator('.ob-passage')).toHaveCount(0);
});

test('the observatory shares the site header and keeps the selected place across its menus', async ({ app, browser }) => {
  await browser.emulateMedia({ reducedMotion: 'reduce' });
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open(article + '#atlas-library');
  await expect(browser.locator('.ob-explorer[open] #navbar')).toBeVisible();
  await expect(browser.locator('#navbar')).toHaveCount(1);
  const active = browser.locator('#navDesktopLinks [data-explore="map"][aria-current="page"]');
  await expect(active).toBeVisible();
  await expect(browser.locator('#navbar .rv-open, #navbar a[href="/fr/a-propos"]')).toHaveCount(0);
  await expect(browser.locator('#navbar .noctalia-premium-download:not(.noctalia-premium-webapp)')).toBeVisible();
  await browser.locator('.ob-forest').tap();
  await active.tap();
  await browser.locator('#languageDropdownButton').tap();
  await expect(browser.locator('#navDesktopLangDropdown [hreflang="en"][href$="#atlas-forest"]')).toBeVisible();
  await browser.keyboard.press('Escape');
  await expect(browser.locator('.ob-explorer[open] #languageDropdownButton[aria-expanded="false"]')).toBeVisible();
  await expect(browser.locator('.ob-explorer[open] .ob-forest[aria-pressed="true"]')).toBeVisible();
  await browser.locator('.ob-tools .ob-resume').tap();
  await expect(browser.locator('#navbar .ob-search')).toBeVisible();
  await expect(browser.locator('#navDesktopLinks [data-explore="understand"][aria-current="location"]')).toHaveCount(1);
  await expect(browser.locator('#navbar [hreflang][href*="#atlas"]')).toHaveCount(0);
  await expect(browser.locator('footer a[href="/fr/a-propos"]')).toHaveCount(1);
  await browser.locator('button.rv-open').tap();
  await expect(browser.locator('.rv-reader[open]')).toBeVisible();
  await browser.keyboard.press('Escape');
  await expect(browser.locator('.rv-reader[open]')).toHaveCount(0);
});

test('the mobile navigation links the symbol, forest, guide shelf and reader', async ({ app, browser }) => {
  await serveCleanUrls(browser);
  await browser.emulateMedia({ reducedMotion: 'reduce' });
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/fr/symboles/abeille.html');
  await browser.locator('#mobileMenuButton').tap();
  await expect(browser.locator('#mobileMenuPanel [data-explore="dictionary"][aria-current]')).toBeVisible();
  await browser.locator('#mobileMenuPanel [data-explore="map"]').tap();
  await expect(browser.locator('#atlas-forest .ob-location')).toHaveText('LA FORÊT DES SYMBOLES');
  const menu = browser.locator('.ob-explorer[open] #mobileMenuButton');
  await menu.tap();
  await expect(browser.locator('#mobileMenuPanel [data-explore="map"][aria-current="page"]')).toBeVisible();
  await expect(browser.locator('#mobileMenuPanel [hreflang="en"][href$="#atlas-forest"]')).toBeVisible();
  await browser.keyboard.press('Escape');
  await expect(browser.locator('.ob-explorer[open] #atlas:not([inert])')).toBeVisible();
  await menu.tap();
  await browser.locator('#mobileMenuPanel [data-explore="understand"]').tap();
  await expect(browser.locator('#navDesktopLinks .noctalia-nav-map')).toBeVisible();
  await browser.locator('#navDesktopLinks .noctalia-nav-map').tap();
  await expect(browser.locator('#atlas-library .ob-location')).toHaveText('LA BIBLIOTHÈQUE DES RÊVES');
  await browser.locator('.ob-observatory').tap();
  await browser.locator('#atlas-observatory a[href="#article"]').tap();
  await expect(browser.locator('.ob-title')).toBeVisible();
  await expect(browser.locator('.ob-passage, .ob-arriving')).toHaveCount(0);
  await browser.locator('#mobileMenuButton').tap();
  await browser.locator('#mobileMenuPanel [data-open-atlas]').tap();
  await expect(browser.locator('.ob-explorer[open]')).toBeVisible();
  await browser.locator('.ob-resume').tap();
  await expect.poll(() => browser.evaluate(() => !document.querySelector('main')!.inert &&
    !document.querySelector('dialog[open]') && !document.body.classList.contains('mobile-menu-lock'))).toBe(true);
});

test('the observatory keeps the introduction and the selected chapter in view across rotation', async ({ app, browser }) => {
  const landscape = { width: 844, height: 390 };
  await browser.setViewport(landscape);
  await browser.emulateMedia({ reducedMotion: 'no-preference' });
  await app.open(article);
  const atIntroduction = () => browser.evaluate(() =>
    Math.abs(document.querySelector('article')!.getBoundingClientRect().top) < 1 &&
    getComputedStyle(document.querySelector('.ob-intro')!).opacity === '1');
  await expect.poll(atIntroduction).toBe(true);
  await browser.setViewport({ width: 390, height: 844 });
  await expect.poll(atIntroduction).toBe(true);
  await browser.locator('.ob-chapters summary').tap();
  await browser.locator('.ob-chapters a[href="#memory-consolidation"]').tap();
  const atMemory = () => browser.evaluate(() => {
    const heading = document.querySelector('#memory-consolidation')!;
    const top = heading.getBoundingClientRect().top;
    return document.querySelector('.ob-chapters a[aria-current]')?.getAttribute('href') === '#memory-consolidation'
      && top >= document.querySelector('.ob-guide')!.getBoundingClientRect().bottom && top < 150;
  });
  await expect.poll(atMemory).toBe(true);
  await browser.setViewport(landscape);
  await expect.poll(atMemory).toBe(true);

  await browser.locator('.ob-guide .ob-open').tap();
  await browser.setViewport({ width: 390, height: 844 });
  await browser.locator('.ob-resume').tap();
  await expect.poll(atMemory).toBe(true);
});

test('the observatory respects a jump past the chapter that opened the map', async ({ app, browser }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open(article);
  await browser.locator('.ob-chapters a[href="#memory-consolidation"]').tap();
  await browser.locator('.ob-chapters a[href="#brain-activity"]').tap();
  await browser.locator('.ob-guide .ob-open').tap();
  await expect(browser.locator('.ob-explorer[open]')).toBeVisible();

  await browser.evaluate(() => {
    history.go(-2);
    return null;
  });
  await expect.poll(() => browser.evaluate(() => {
    const top = document.querySelector('#memory-consolidation')!.getBoundingClientRect().top;
    return !document.querySelector('dialog[open]') && location.hash === '#memory-consolidation'
      && document.querySelector('.ob-chapters [aria-current]')?.getAttribute('href') === location.hash
      && top >= 60 && top < 150;
  })).toBe(true);
});

test('the observatory shows its default and selected reading links without the map script', async ({ app, browser }) => {
  await browser.route(/\/js\/experience\/observatory\.js(?:\?.*)?$/, route =>
    route.fulfill({ contentType: 'text/javascript', body: '' }));
  await browser.setViewport({ width: 390, height: 844 });
  await app.open(article);
  await browser.locator('.ob-guide .ob-open').tap();
  const visibleChoices = () => browser.evaluate(() =>
    Array.from(document.querySelectorAll('.ob-shelf a')).filter(a => {
      const r = a.getBoundingClientRect();
      return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight;
    }).map(a => a.closest('section')?.id ?? ''));
  await expect.poll(visibleChoices).toEqual(Array(3).fill('atlas-observatory'));
  await browser.locator('.ob-forest').tap();
  await expect.poll(visibleChoices).toEqual(Array(3).fill('atlas-forest'));
  await browser.locator('.ob-resume').tap();
  await expect.poll(() => browser.evaluate(() => [location.hash, scrollY])).toEqual(['#article', 0]);
});

test('the observatory keeps writing local and restores reading on close', async ({ app, browser }) => {
  await browser.setViewport({ width: 1280, height: 760 });
  await browser.emulateMedia({ reducedMotion: 'reduce' });
  await app.open(article);
  await browser.locator('.oh-dream-write').tap();
  await expect.poll(() => browser.evaluate(() => {
    const sheet = document.querySelector<HTMLIFrameElement>('dialog.oh-writer[open] iframe');
    return !!sheet && sheet.hasAttribute('srcdoc') && sheet.sandbox.value === 'allow-scripts allow-downloads'
      && !sheet.contentDocument && !document.querySelector('.oh-dream-play');
  })).toBe(true);
  await browser.locator('.oh-writer-close').tap();
  await expect.poll(() => browser.evaluate(() => {
    const writer = document.querySelector('.oh-dream-write');
    return writer === document.activeElement && !document.querySelector('dialog[open]')
      && !location.hash && Math.abs(document.querySelector('article')!.getBoundingClientRect().top) < 1;
  })).toBe(true);
});
