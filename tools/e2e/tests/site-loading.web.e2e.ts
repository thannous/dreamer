import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { answerAnalytics, scrollToY, serveCleanUrls } from '../site-fixtures';

test.beforeEach(answerAnalytics);

test('the mobile landing lets visitors read a dream and return to the same entry without motion', async ({ app, browser, screen }) => {
  await browser.emulateMedia({ reducedMotion: 'reduce' });
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/fr/');
  const how = browser.locator('.oh-hero-scroll');
  await how.tap();
  await expect.poll(() => browser.evaluate(() => {
    const wake = document.querySelector('.oh-wake')!;
    return location.hash === '#' + wake.id && Math.abs(wake.getBoundingClientRect().top) < 120;
  })).toBe(true);
  const chapters = await browser.evaluate(() => {
    const top = (selector: string) => document.querySelector(selector)!.getBoundingClientRect().top;
    const steps = ['.oh-rec', '.oh-manifesto', '.oh-dreams', '.oh-understand', '.oh-dictionary'].map(top);
    return steps.every((value, i) => !i || value > steps[i - 1]);
  });
  expect(chapters).toBe(true);
  await browser.evaluate(() => {
    document.querySelector('.oh-manifesto-visual')!.scrollIntoView({ block: 'center', behavior: 'instant' });
    return true;
  });
  await expect.poll(() => browser.evaluate(() => {
    const frame = document.querySelector('.oh-manifesto-visual')!;
    const image = frame.querySelector('img')!;
    const room = document.querySelector<HTMLImageElement>('.oh-manifesto .oh-landscape img')!;
    // Measure the visible rows in the source capture, not just its CSS box.
    const style = getComputedStyle(image);
    const { width, height } = image.getBoundingClientRect();
    const cropped = image.naturalHeight - height * image.naturalWidth / width;
    const top = cropped * parseFloat(style.objectPosition.split(' ')[1]) / 100;
    return room.naturalWidth > 0 && room.alt === ''
      && image.naturalWidth === 648 && image.naturalHeight === 1152 && image.src.includes('/fr/journal.webp')
      && style.objectFit === 'cover' && Math.round(top) === 40 && Math.round(cropped - top) === 32
      && frame.clientHeight >= image.clientHeight;
  })).toBe(true);
  await browser.evaluate(() => { window.scrollTo({ top: 0, behavior: 'instant' }); return true; });
  const cover = () => browser.evaluate(() => document.querySelector('.oh-sample:not([hidden])')?.getAttribute('href') ?? null);
  expect(await cover()).toBe('#dream-harbour');
  await screen.getByRole('button', { name: 'Extrait suivant' }).tap();
  await expect.poll(cover).toBe('#dream-doors');
  const title = 'Poursuivie dans une forêt de portes';
  await screen.getByRole('link', { name: new RegExp(title) }).tap();
  await expect(screen.getByRole('dialog', { name: title })).toBeVisible();
  await browser.keyboard.press('Escape');
  await expect.poll(() => browser.evaluate(() => document.activeElement?.getAttribute('href') ?? null)).toBe('#dream-doors');
  await browser.keyboard.press('ArrowLeft');
  await expect.poll(cover).toBe('#dream-harbour');
  await screen.getByRole('button', { name: 'Extrait précédent' }).tap();
  await expect.poll(cover).toBe('#dream-floating');
});

test('the landing gallery keeps the selected dream through analysis and reading', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1198, height: 1099 });
  await app.open('/fr/');
  await expect.poll(() => browser.evaluate(() => Boolean(document.querySelector('.oh-intro-skip'))
    || !document.documentElement.classList.contains('exp-intro-pending'))).toBe(true);
  const skip = browser.locator('.oh-intro-skip');
  if (await skip.count()) await skip.tap();
  await expect.poll(() => browser.evaluate(() => document.documentElement.classList.contains('exp-journey')
    && !document.documentElement.classList.contains('exp-intro-pending'))).toBe(true);
  await screen.getByRole('button', { name: 'Continuer sans mesure' }).tap();
  await browser.evaluate(() => {
    const track = document.querySelector('.oh-dreamspace')!;
    window.scrollTo({ top: track.getBoundingClientRect().top + window.scrollY + 80, behavior: 'instant' });
    return true;
  });

  const selected = () => browser.evaluate(() => {
    const slots = document.querySelectorAll('.oh-dream-slot:not([hidden])');
    return slots.length === 1 ? slots[0].querySelector('.oh-dream-title')!.textContent!.trim() : '';
  });
  await expect(browser.locator('.oh-gallery-prev')).toBeVisible();
  await expect(browser.locator('.oh-gallery-next')).toBeVisible();
  await expect.poll(async () => (await selected()).length).toBeGreaterThan(0);
  const first = await selected();
  await browser.locator('.oh-gallery-next').tap();
  await expect.poll(async () => {
    const title = await selected();
    return title.length > 0 && title !== first;
  }).toBe(true);
  const title = await selected();

  const steps = browser.locator('.oh-journey-progress-dot');
  await steps.nth(1).tap();
  await expect(browser.locator('.oh-dream-slot:not([hidden]) .oh-analysis-demo:not([inert])')).toBeVisible();
  await expect.poll(() => browser.evaluate(() => {
    const demo = document.querySelector('.oh-dream-slot:not([hidden]) .oh-analysis-demo:not([inert])');
    const insight = demo?.querySelector('.oh-analysis-insight');
    if (!insight?.textContent?.trim() || !demo?.querySelector('.oh-analysis-question')?.textContent?.trim()) return null;
    const visible = insight.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    return { title: demo.closest('.oh-dream')!.querySelector('h3')!.textContent!.trim(), visible };
  })).toEqual({ title, visible: true });

  await steps.nth(2).tap();
  await expect.poll(() => browser.evaluate(() => document.querySelector('.oh-starmap:not([inert])')?.closest('.oh-dream')?.id ?? null)).toBe('dream-floating');

  // Moving the constellation between entries must keep the same star focused.
  const star = browser.locator('.oh-starmap .oh-star').nth(0);
  await expect.poll(() => browser.evaluate(() => getComputedStyle(document.querySelector('.oh-starmap')!).opacity)).toBe('1');
  await star.focus();
  const onStar = () => browser.evaluate(() => document.activeElement === document.querySelector('.oh-starmap .oh-star'));
  expect(await onStar()).toBe(true);
  await browser.keyboard.press('ArrowRight');
  expect(await selected()).not.toBe(title);
  expect(await onStar()).toBe(true);
  await browser.keyboard.press('ArrowLeft');
  expect(await selected()).toBe(title);
  expect(await onStar()).toBe(true);

  await steps.nth(0).tap();
  const open = browser.locator('.oh-dream-slot:not([hidden]) .oh-dream-open');
  await expect(open).toBeVisible();
  await expect.poll(selected).toBe(title);
  await open.tap();
  await expect(screen.getByRole('dialog', { name: title })).toBeVisible();
  await browser.keyboard.press('Escape');
  await expect.poll(() => browser.evaluate(() => !document.querySelector('.oh-lightbox')
    && Boolean(document.activeElement?.matches('.oh-dream-slot:not([hidden]) .oh-dream-open')))).toBe(true);
  expect(await selected()).toBe(title);
});

test('a reverie follows the French water atlas from its cover to a scene and the dream journal', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 900 });
  await app.open('/fr/symboles/eau.html');
  const scene = await browser.evaluate(() => ({
    label: document.querySelector('.atlas-scene-label')!.textContent!.trim(),
    question: document.querySelector('.atlas-scene-question')!.textContent!.trim().replace(/\s+/g, ' '),
    image: document.querySelector<HTMLImageElement>('.atlas-scene-art > img')!.src,
  }));
  const lightState = () => browser.evaluate(() =>
    document.querySelector('.symbol-hero .slp-flash')?.getAnimations()[0]?.playState ?? null);
  await expect.poll(lightState).toBe('running');
  const extract = () => browser.evaluate(() => document.querySelector('.rv-extract')!.textContent);
  await screen.getByRole('button', { name: 'Voir les scènes en plein écran', exact: true }).tap();
  await expect(screen.getByRole('dialog', { name: 'Eau' })).toBeVisible();
  await expect.poll(lightState).toBe('paused');
  expect(await browser.evaluate(() => !!document.querySelector('.symbol-hero .rv-light'))).toBe(false);
  expect(await browser.evaluate(() => document.querySelectorAll('.rv-picks button').length)).toBe(4);
  await expect(browser.locator('.rv-picks button:first-child[aria-current="true"]')).toBeVisible();
  await browser.locator('.rv-next').tap();
  await expect.poll(extract).toBe(scene.label);
  await expect.poll(() => browser.evaluate(() =>
    document.querySelector<HTMLImageElement>('.rv-land img.rv-current')?.src ?? null)).toBe(scene.image);
  await screen.getByRole('button', { name: 'Lire la scène' }).tap();
  expect(await extract()).toContain(scene.question);
  await screen.getByRole('button', { name: 'Retour', exact: true }).tap();
  await expect.poll(extract).toBe(scene.label);
  await screen.getByRole('button', { name: 'Carnet des rêves' }).tap();
  await expect(screen.getByRole('button', { name: 'Lire le rêve' })).toBeVisible();
  expect(await browser.evaluate(() => document.querySelectorAll('.rv-picks button').length)).toBe(3);
  await browser.locator('.rv-close').tap();
  await expect.poll(() => browser.evaluate(() =>
    !document.querySelector('.rv-reader') && document.activeElement?.matches('.rv-open') === true)).toBe(true);
  // The scene button is below the fold. The cover only animates in view.
  await expect.poll(lightState).toBe('paused');
  await browser.evaluate(scrollToY, 0);
  await expect.poll(lightState).toBe('running');
});

test('the mobile navigation follows a reading chapter and opens its territory', async ({ app, browser }) => {
  await serveCleanUrls(browser);
  await browser.emulateMedia({ reducedMotion: 'reduce' });
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/fr/blog/signification-reves-recurrents.html');
  await browser.locator('.reading-index summary').tap();
  await browser.locator('.reading-index a[href="#causes"]').tap();
  await expect.poll(() => browser.evaluate(() => {
    const top = document.getElementById('causes')!.getBoundingClientRect().top;
    const nav = document.querySelector('.reading-nav')!.getBoundingClientRect();
    return location.hash === '#causes' && !document.querySelector('.reading-index[open]')
      && top >= nav.bottom && top < innerHeight / 2;
  })).toBe(true);
  await browser.setViewport({ width: 1366, height: 880 });
  await expect(browser.locator('.reading-index[open] a[href="#causes"]')).toBeVisible();
  await browser.locator('.reading-region').tap();
  await expect.poll(() => browser.evaluate(() => location.hash)).toBe('#atlas-ocean');
  await expect(browser.locator('#atlas-ocean .ob-guides')).toBeVisible();
});

test('the mobile navigation opens questions and the full article archive', async ({ app, browser }) => {
  await serveCleanUrls(browser);
  await browser.emulateMedia({ reducedMotion: 'reduce' });
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/fr/');
  await expect(browser.locator('#navbar .rv-open, #navbar a[href="/fr/a-propos"]')).toHaveCount(0);
  await expect(browser.locator('#navDesktopLinks .noctalia-nav-map span')).toHaveText('Guide interactif');
  await expect(browser.locator('#navDesktopLinks .noctalia-nav-map span')).toBeVisible();
  await browser.locator('#mobileMenuButton').tap();
  await browser.locator('#mobileMenuPanel [data-explore="understand"]').tap();
  await expect(browser.locator('.guides-questions a')).toHaveCount(3);
  await expect(browser.locator('.guides-questions a[href="/fr/blog/signification-reves-recurrents"]')).toBeVisible();
  await browser.locator('.guides-jump').tap();
  await expect.poll(() => browser.evaluate(() => location.pathname)).toBe('/fr/blog/');
  await expect(browser.locator('#navDesktopLinks [data-explore="understand"][aria-current]')).toHaveCount(1);
});

for (const [width, height] of [[390, 844], [1440, 900]]) {
  test(`French guide illustrations lead to dictionary search and full-card navigation at ${width}px`, async ({ app, browser }) => {
    await serveCleanUrls(browser);
    await browser.emulateMedia({ reducedMotion: width === 390 ? 'reduce' : 'no-preference' });
    await browser.setViewport({ width, height });
    const overflow = () => browser.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    const checkArt = async (card: string, count: number) => {
      await expect(browser.locator('[data-image-seo-hero] figure img')).toBeVisible();
      await expect.poll(() => browser.evaluate(() =>
        document.querySelector<HTMLImageElement>('[data-image-seo-hero] figure img')!.naturalWidth)).toBeGreaterThan(0);
      expect(await browser.locator('svg.guide-orbit[aria-hidden="true"]').count()).toBeGreaterThan(0);
      if (width === 390) {
        expect(await browser.evaluate(() => {
          const orbit = document.querySelector<SVGElement>('.guide-orbit')!;
          return { animations: orbit.getAnimations({ subtree: true }).length, translate: orbit.style.translate };
        })).toEqual({ animations: 0, translate: '' });
      }
      // Check each card's own illustration, including lazy images below the fold.
      const sources = await browser.evaluate(selector => Array.from(document.querySelectorAll(selector), node =>
        node.querySelector('picture.guide-art img')?.getAttribute('src') ?? ''), card);
      expect(sources).toHaveLength(count);
      expect(new Set(sources.filter(Boolean)).size).toBe(count);
      expect(await overflow()).toBe(false);
    };

    await app.open('/fr/guides/');
    await checkArt('.guides-card', 6);
    await expect(browser.locator('.guides-kicker, .guides-depth')).toHaveCount(0);
    const dictionary = '/fr/guides/dictionnaire-symboles-reves';
    const cta = browser.locator('.guides-dictionary-cta');
    expect(await browser.evaluate(() => document.querySelector('.guides-dictionary-cta')!.closest('a')!.getAttribute('href'))).toBe(dictionary);
    await cta.tap();
    await expect(browser).toHaveURL(dictionary);
    await checkArt('.category-browse-card', 8);

    const search = browser.locator('#heroSearch');
    await expect(browser.locator('.dictionary-hero-intro, .dictionary-suggestions, .quick-browse-copy p, .symbol-card-question, .dictionary-reflection-guide')).toHaveCount(0);
    const download = browser.locator('.dictionary-download');
    await expect(download).toContainText('Retrouvez tous les symboles dans Noctalia');
    await expect(browser.locator('.dictionary-download + #symbolsList')).toHaveCount(1);
    await expect(browser.locator('.dictionary-download a[href*="apps.apple.com"]')).toHaveCount(1);
    await expect(browser.locator('.dictionary-download a[href*="play.google.com"]')).toHaveCount(1);
    const name = 'Lune';
    const results = () => browser.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>('.symbol-card'))
      .filter(node => getComputedStyle(node).display !== 'none').map(node => node.dataset.symbol ?? ''));
    const categories = browser.locator('.category-browse-card').first();
    await search.fill(name);
    await expect(browser.locator('#searchFeedback')).toBeVisible();
    await expect(download).toBeHidden();
    await expect(categories).toBeHidden();
    expect(await search.inputValue()).toBe(name);
    expect(await browser.locator('#searchFeedbackText').textContent()).toContain(name);
    expect(await results()).toContain('lune');
    expect(await overflow()).toBe(false);
    await browser.locator('#searchFeedbackClear').tap();
    await expect(categories).toBeVisible();
    await expect(download).toBeVisible();
    await expect(browser.locator('#searchFeedback')).toBeHidden();
    expect(await search.inputValue()).toBe('');
    expect(await overflow()).toBe(false);
    // The card opens the entry even away from the title. Related reading
    // remains a separate link above the card's main hit area.
    const related = browser.locator('.symbol-card[data-symbol="abeille"] .symbol-card-related');
    await related.tap();
    await expect(browser).toHaveURL('/fr/guides/symboles-reves-animaux');
    await app.open(dictionary);
    await search.fill('Abandon');
    const card = browser.locator('.symbol-card[data-symbol="abandon"]');
    await expect.poll(() => browser.evaluate(() =>
      document.querySelector<HTMLImageElement>('[data-symbol="abandon"] img')?.naturalWidth ?? 0,
    )).toBeGreaterThan(0);
    if (width === 1440) {
      await card.tap();
      await expect(browser.locator('.dictionary-passage img')).toBeVisible();
      await browser.keyboard.press('Escape');
      await expect(browser.locator('.dictionary-passage')).toHaveCount(0);
      await expect(browser).toHaveURL(dictionary);
    }
    const thumbnail = await browser.evaluate(() =>
      document.querySelector<HTMLImageElement>('[data-symbol="abandon"] img')!.currentSrc);
    await card.tap();
    await expect(browser).toHaveURL('/fr/symboles/abandon');
    if (width === 1440) {
      await expect.poll(() => browser.evaluate(() =>
        document.querySelector<HTMLImageElement>('.ob-landing img')?.src ?? '',
      )).toBe(thumbnail);
    }
    await expect(browser.locator('.ob-landing')).toHaveCount(0);
    await expect(browser.locator('.symbol-hero-media img')).toBeVisible();
  });
}

test('a mobile reverie opens the Portuguese journal directly and respects reduced motion', async ({ app, browser, screen }) => {
  await browser.emulateMedia({ reducedMotion: 'reduce' });
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/pt-br/guides/');
  await screen.getByRole('button', { name: 'Ler um sonho ilustrado', exact: true }).tap();
  await expect(browser.locator('.rv-reader[open]')).toBeVisible();
  await screen.getByRole('button', { name: 'Próximo sonho' }).tap();
  await expect(browser.locator('.rv-picks button:nth-child(2)[aria-current="true"]')).toBeVisible();
  expect(await browser.evaluate(() => ({
    paused: document.querySelector('.rv-pause')!.getAttribute('aria-pressed'),
    animations: document.querySelector('.rv-reader')!.getAnimations({ subtree: true }).length,
    hero: !!document.querySelector('.rv-light'),
    overflow: document.documentElement.scrollWidth > innerWidth,
  }))).toEqual({ paused: 'true', animations: 0, hero: false, overflow: false });
  await screen.getByRole('button', { name: 'Ler o sonho' }).tap();
  await expect(screen.getByRole('button', { name: 'Voltar' })).toBeVisible();
  await browser.keyboard.press('Escape');
  await expect.poll(() => browser.evaluate(() =>
    !document.querySelector('.rv-reader') && document.activeElement?.matches('.rv-open') === true)).toBe(true);
});

test('on 3G the landing opens without video and the visitor can start and skip the intro', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await browser.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', { value: { effectiveType: '3g' } });
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: 8 });
  });
  await app.open('/fr/');
  const play = screen.getByRole('button', { name: 'Voir l’intro' });
  await expect(play).toBeVisible();
  const hero = () => browser.evaluate(() => ({
    title: getComputedStyle(document.querySelector('h1')!).opacity,
    actions: getComputedStyle(document.querySelector('.oh-hero-intro')!).opacity,
    overlay: !!document.querySelector('.oh-intro-overlay'),
    pending: document.documentElement.classList.contains('exp-intro-pending'),
  }));
  const ready = { title: '1', actions: '1', overlay: false, pending: false };
  expect(await hero()).toEqual(ready);
  expect(await browser.evaluate(() => performance.getEntriesByType('resource')
    .filter(entry => new URL(entry.name).pathname.startsWith('/video/')).length)).toBe(0);
  await play.tap();
  await expect.poll(() => browser.evaluate(() => !!document.querySelector('.oh-intro-overlay.is-playing'))).toBe(true);
  expect(await browser.evaluate(() => document.activeElement?.matches('.oh-intro-skip') ?? false)).toBe(true);
  await screen.getByRole('button', { name: 'Passer l’intro' }).tap();
  await expect.poll(hero).toEqual(ready);
  await expect(screen.getByRole('link', { name: 'Disponible sur Google Play', exact: true }).first()).toBeVisible();
});

test('the blog carousel, search and reading-time sort work without animation libraries', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 900 });
  await app.open('/fr/blog/');
  const articles = () => browser.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('#articlesGrid .article-card:not(.is-hidden)'), card => ({
      title: card.dataset.title ?? '',
      category: card.dataset.category ?? '',
      minutes: Number(card.dataset.readingTime),
    })));
  const initial = await articles();
  await screen.getByRole('button', { name: 'Article suivant' }).tap();
  await expect.poll(() => browser.evaluate(() => document.querySelector('[data-blog-carousel]')!.scrollLeft > 0)).toBe(true);
  const search = browser.locator('.blog-premium-hero #blogSearch');
  await search.fill('comment se souvenir');
  expect(await browser.evaluate(() =>
    !!document.querySelector('#articlesGrid .article-card:not(.is-hidden) a[href="comment-se-souvenir-de-ses-reves"]')
    && !!document.querySelector('.blog-premium-carousel[hidden]'))).toBe(true);
  await search.fill('zzzz123');
  expect(await articles()).toHaveLength(0);
  expect(await browser.evaluate(() => document.querySelector('#emptySearch')!.hasAttribute('hidden'))).toBe(false);
  await search.fill('reve');
  const results = await articles();
  expect(results.length).toBeGreaterThan(0);
  expect(results.length).toBeLessThan(initial.length);
  await browser.locator('[data-testid="filter-science"]').tap();
  const science = results.filter(article => article.category === 'science');
  expect(science.length).toBeGreaterThan(1);
  expect(await articles()).toEqual(science);
  await browser.locator('#sortButton').tap();
  await browser.locator('[data-sort="reading-time-asc"]').tap();
  expect(await articles()).toEqual([...science].sort((a, b) => a.minutes - b.minutes));
  await search.fill('');
  expect(await browser.evaluate(() => document.querySelector('.blog-premium-carousel')!.hasAttribute('hidden'))).toBe(false);
  await browser.locator('[data-testid="filter-all"]').tap();
  await browser.locator('#sortButton').tap();
  await browser.locator('[data-sort="recent"]').tap();
  expect(await articles()).toEqual(initial);
  expect(await browser.evaluate(() => performance.getEntriesByType('resource')
    .filter(entry => /\/(gsap|ScrollTrigger)\.min\.js/.test(entry.name)).length)).toBe(0);
});

test('a blog cover follows the reader from the mobile grid to the article and share preview', async ({ app, browser }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/fr/blog/');
  const covers = await browser.evaluate(() => Array.from(
    document.querySelectorAll<HTMLImageElement>('#articlesGrid .article-card img'),
    img => ({ href: img.closest('a')!.getAttribute('href'), src: img.src, alt: img.alt }),
  ));
  expect(new Set(covers.map(cover => cover.src)).size).toBe(covers.length);
  const { href, src, alt } = covers.find(cover => cover.href === 'faux-reveil-reve')!;
  await browser.locator(`#articlesGrid .article-card a[href="${href}"]`).tap();
  await expect.poll(() => browser.evaluate(() => {
    const img = document.querySelector<HTMLImageElement>('figure[data-image-seo-role="editorial"] img');
    return img?.naturalWidth ? {
      src: img.src, alt: img.alt,
      share: document.querySelector<HTMLMetaElement>('meta[property="og:image"]')?.content ?? null,
      overflow: document.documentElement.scrollWidth > innerWidth,
    } : null;
  })).toEqual({ src, alt, share: src, overflow: false });
});

test('the bee follows the scroll in separate planes and respects reduced motion', async ({ app, browser }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/fr/symboles/abeille.html');
  const planes = () => browser.evaluate(() => {
    const hero = document.querySelector('.symbol-hero[data-living="ready"]');
    const air = hero?.querySelector<HTMLElement>('.slp-air[data-material="pollen"]');
    const pollen = air?.querySelector('.slp-mote');
    if (!hero || !air || !pollen) return null;
    const offsets = Array.from(hero.querySelectorAll<HTMLElement>('.slp-s'))
      .filter(el => el.offsetWidth)
      .map(el => new DOMMatrixReadOnly(getComputedStyle(el).transform).m42);
    return {
      state: hero.getAttribute('data-living-motion-state'),
      separate: offsets.length === 2 && offsets[0] !== offsets[1],
      raised: parseFloat(getComputedStyle(pollen).translate.split(' ')[1]) < 0,
      visible: air.offsetWidth > 0,
      playing: air.getAnimations({ subtree: true }).some(a => a.playState === 'running'),
    };
  });
  const start = { state: 'running', separate: false, raised: false, visible: true, playing: true };
  await expect.poll(planes).toEqual(start);
  // Both of the former bee textures were shared with other symbols. Check
  // the images actually decoded, not just the two fallback URLs in the JSON.
  await expect.poll(() => browser.evaluate(() => {
    const hero = document.querySelector('.symbol-hero')!;
    const sources = Array.from(hero.querySelectorAll<HTMLImageElement>('.slp-t'))
      .filter(img => img.offsetWidth && img.naturalWidth && img.currentSrc.startsWith('data:image/svg+xml,'))
      .map(img => img.currentSrc);
    const flight = hero.querySelector('.slp-flash')!.getAnimations()[0];
    return [new Set(sources).size, flight?.playState, (flight?.effect as KeyframeEffect)?.getKeyframes().length > 20];
  })).toEqual([2, 'running', true]);
  await browser.evaluate(scrollToY, 190);
  await expect.poll(planes).toEqual({ ...start, separate: true, raised: true });
  await browser.evaluate(scrollToY, 0);
  await expect.poll(planes).toEqual(start);
  await browser.evaluate(() => {
    const hero = document.querySelector('.symbol-hero')!;
    return hero.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', clientX: 1200, clientY: 210 }));
  });
  await expect.poll(() => browser.evaluate(() => {
    const air = document.querySelector('.symbol-hero .slp-air')!;
    return new DOMMatrixReadOnly(getComputedStyle(air).transform).m41 < -1;
  })).toBe(true);
  await browser.evaluate(scrollToY, 1800);
  await expect.poll(planes).toMatchObject({ state: 'paused', playing: false });
  await browser.evaluate(scrollToY, 190);
  await expect.poll(planes).toEqual({ ...start, separate: true, raised: true });
  await browser.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(planes).toEqual({ state: 'reduced', separate: false, raised: false, visible: false, playing: false });
});

test('tablet navigation stays usable across the desktop breakpoint and with reduced motion', async ({ app, browser, screen }) => {
  await browser.emulateMedia({ reducedMotion: 'reduce' });
  await browser.setViewport({ width: 768, height: 640 });
  await app.open('/fr/');
  const marks = await browser.evaluate(() => Array.from(
    document.querySelectorAll<HTMLElement>('#navbar .noctalia-brand-mark, footer .noctalia-brand-mark'),
    mark => ({
      shape: getComputedStyle(mark).maskImage.includes('/logo/dreamer-mark-v1.svg'),
      size: mark.offsetWidth >= 36 && mark.offsetHeight === mark.offsetWidth,
      link: mark.closest('a')?.getAttribute('href') ?? '',
    })
  ));
  expect(marks).toEqual(Array(2).fill({ shape: true, size: true, link: '/fr/' }));
  const menu = screen.getByRole('button', { name: 'Menu de navigation' });
  await menu.tap();
  const panel = browser.locator('#mobileMenuPanel');
  await expect(panel).toBeVisible();
  expect(await browser.evaluate(() => ({
    inert: document.querySelector('main')!.inert,
    animations: document.querySelector('.mobile-menu-surface')!.getAnimations().length,
    overflow: document.documentElement.scrollWidth > innerWidth,
  }))).toEqual({ inert: true, animations: 0, overflow: false });
  await browser.keyboard.press('Escape');
  await expect.poll(() => browser.evaluate(() => document.activeElement?.id ?? null)).toBe('mobileMenuButton');
  await menu.tap();
  await browser.setViewport({ width: 1024, height: 768 });
  await expect(browser.locator('#navDesktopLinks')).toBeVisible();
  const download = browser.locator('#navbar .nav-download summary');
  await expect(download).toBeVisible();
  await expect(download).toContainText('Télécharger');
  await download.tap();
  await expect(browser.locator('.nav-store-options a[href="https://apps.apple.com/app/id6805876363"]')).toBeVisible();
  await expect(browser.locator('.nav-store-options a[href="https://play.google.com/store/apps/details?id=com.tanuki75.noctalia&hl=fr"]')).toBeVisible();
  await browser.keyboard.press('Escape');
  await expect(browser.locator('details.nav-download[open]')).toHaveCount(0);
  await expect.poll(() => browser.evaluate(() => document.activeElement?.matches('.nav-download summary') ?? false)).toBe(true);
  await expect.poll(() => browser.evaluate(() =>
    !document.querySelector('main')!.inert && document.querySelector('#mobileMenuPanel')!.getClientRects().length === 0
  )).toBe(true);
  await download.tap();
  await screen.getByRole('button', { name: 'Choisir la langue' }).tap();
  await expect(browser.locator('details.nav-download[open]')).toHaveCount(0);
  await expect(screen.getByRole('menuitem', { name: 'English' })).toBeVisible();
  await browser.keyboard.press('Escape');
  await expect.poll(() => browser.evaluate(() => document.activeElement?.id ?? null)).toBe('languageDropdownButton');
});
