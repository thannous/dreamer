/** One viewport-sized composited backdrop, synchronized with the opening film. */
function createSkyMotion(doc, shared, media, main, dreams, header, wake) {
  const win = doc.defaultView;
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)');
  let raf = 0, last = 0;
  let scroll = 0, target = 0, height = win.innerHeight, range = 1, top = 0, end = 1;
  let onScreen = true;
  let drawHorizon, openingHeight, dawnStart, dawnEnd;
  const clamp = value => Math.max(0, Math.min(1, value));
  const blocked = () => !onScreen || win.__EXP_TIER__ === 'static' || reduced.matches || doc.hidden || doc.documentElement.classList.contains('oh-lightbox-open') || doc.documentElement.classList.contains('oh-writing') || doc.querySelector('.oh-intro-overlay') || doc.documentElement.classList.contains('exp-intro-pending');
  const schedule = () => { if (!raf && !blocked()) raf = win.requestAnimationFrame(tick); };
  function tick(now) {
    raf = 0;
    if (blocked()) { last = 0; return; }
    const dt = last ? Math.min(50, now - last) : 16;
    last = now;
    scroll += (target - scroll) * (1 - Math.exp(-dt / 140));
    if (Math.abs(target - scroll) < 0.0001) scroll = target;
    // At rest the sky is the opening film's last frame, unscaled: only the
    // scroll zooms it, so the handoff from the film never moves the picture.
    const scale = 1 + 0.18 * scroll;
    media.style.transform = `translate3d(0, ${(-height * 0.04 * scroll).toFixed(2)}px, 0) scale(${scale.toFixed(5)})`;
    drawHorizon?.(clamp(scroll * range / openingHeight));
    if (scroll !== target) schedule();
    else last = 0;
  }
  const onScroll = () => {
    const y = win.scrollY;
    target = clamp((y - top) / range);
    // Fade only the viewport surface when leaving the whole journey. Never mask
    // a seven-screen ancestor: WebKit otherwise has to tile a huge video layer.
    const opacity = clamp((end - y) / height);
    shared.style.opacity = String(opacity);
    // The full-width sunrise is opaque. The sky returns beneath the journal.
    const visible = opacity > 0 && (y < dawnStart || y + height > dawnEnd);
    if (visible !== onScreen) {
      // A direct jump to the sunrise can skip the last frame of the
      // entrance. Settle the star before the film behind it goes to sleep.
      if (!visible && !blocked()) {
        scroll = target;
        drawHorizon?.(1);
      }
      onScreen = visible;
      shared.style.visibility = visible ? '' : 'hidden';
      doc.dispatchEvent(new win.Event('dream-sky-visibility-change'));
    }
    schedule();
  };
  const refresh = () => {
    height = shared.clientHeight || win.innerHeight;
    openingHeight = header?.offsetHeight || height;
    top = main.getBoundingClientRect().top + win.scrollY;
    const sunrise = wake?.getBoundingClientRect();
    dawnStart = sunrise ? sunrise.top + win.scrollY : Infinity;
    dawnEnd = sunrise ? sunrise.bottom + win.scrollY : Infinity;
    const rect = dreams.getBoundingClientRect();
    end = rect.bottom + win.scrollY;
    range = Math.max(1, end - top - height);
    onScroll();
  };
  const reset = () => {
    win.cancelAnimationFrame(raf);
    raf = 0; last = 0; scroll = 0;
    media.style.transform = 'translate3d(0, 0, 0) scale(1)';
    drawHorizon?.(0);
  };
  const onPreference = () => { reset(); refresh(); };
  win.addEventListener('scroll', onScroll, { passive: true });
  win.addEventListener('resize', refresh, { passive: true });
  doc.addEventListener('visibilitychange', refresh);
  doc.addEventListener('dream-dialog-change', refresh);
  reduced.addEventListener('change', onPreference);
  refresh();
  return { refresh, reset, setHorizon(draw) { drawHorizon = draw; schedule(); } };
}

// Reuse the sky's single frame loop. The stars recede behind the cover,
// the clouds rise towards the reader and the first light clears the horizon.
function addHorizon(doc, header, motion) {
  const template = doc.querySelector('#oh-horizon');
  const connection = doc.defaultView.navigator.connection;
  if (!template || connection?.saveData || /^(slow-2g|2g|3g)$/.test(connection?.effectiveType)) return;
  // Later chapters use native lazy loading, with the same data-saving
  // policy as the opening sky.
  for (const layer of doc.querySelectorAll('template.oh-foreground')) layer.replaceWith(layer.content);
  const galaxy = template.content.querySelector('.oh-galaxy');
  const clouds = template.content.querySelector('.oh-clouds');
  const star = template.content.querySelector('.oh-guiding-star');
  const orbit = header.querySelector('.oh-orbit');
  const illustrations = header.querySelectorAll('.oh-sample img');
  template.replaceWith(template.content);
  let previous;
  motion.setHorizon((progress) => {
    if (previous === progress) return;
    previous = progress;
    galaxy.style.transform = `translate3d(${8 - progress * 18}%, ${progress * 24 - 12}%, 0) rotate(-12deg)`;
    clouds.style.transform = `translate3d(0, ${7 - progress * 30}%, 0) scale(${1 + progress * 0.14})`;
    // Let the star leave the arch and disappear into the sunrise.
    star.style.transform = `translate3d(${86 - progress * 80}vw, ${progress * 140}%, 0) rotate(-8deg)`;
    star.style.opacity = String(Math.sin(Math.PI * progress));
    orbit.style.transform = `translateY(-50%) rotate(${progress * 36}deg)`;
    for (const image of illustrations) image.style.scale = String(1 + progress * 0.12);
  });
}

export function initSharedSky() {
  const doc = document;
  const main = doc.querySelector('.noctalia-observatory');
  const header = main?.querySelector(':scope > header');
  const dreams = main?.querySelector('.oh-dreams');
  const wake = main?.querySelector('.oh-wake');
  if (!header || !dreams) return;
  const shared = doc.createElement('div');
  shared.className = 'oh-shared-sky'; shared.setAttribute('aria-hidden', 'true');
  const poster = doc.createElement('div'); poster.className = 'oh-sky-poster';
  const media = doc.createElement('div'); media.className = 'oh-sky-media';
  poster.append(media); shared.append(poster); main.prepend(shared);
  main.classList.add('oh-has-shared-sky');
  const motion = createSkyMotion(doc, shared, media, main, dreams, header, wake);
  const placeFilm = () => {
    const film = main.querySelector('.oh-hero-film');
    if (film && film.parentElement !== media) media.prepend(film);
  };
  const observer = new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.classList?.contains('oh-hero-film')) placeFilm();
        if (node.classList?.contains('oh-intro-overlay')) motion.reset();
      }
      for (const node of record.removedNodes) {
        if (node.classList?.contains('oh-intro-overlay')) motion.refresh();
      }
    }
  });
  observer.observe(header, { childList: true });
  observer.observe(doc.body, { childList: true });
  const sizes = new ResizeObserver(motion.refresh);
  sizes.observe(header); sizes.observe(dreams);
  if (wake) sizes.observe(wake);
  placeFilm();
  return () => addHorizon(doc, header, motion);
}
