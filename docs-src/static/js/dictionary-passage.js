// The card and the symbol page share the same illustration. Open
// its crop to the viewport, where the atlas reader picks it up (arrival.js).
(() => {
  const list = document.getElementById('symbolsList');
  if (!list || !list.animate) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let flight;

  function cancel() {
    if (!flight) return;
    clearTimeout(flight.timer);
    flight.surface.remove();
    flight = null;
  }

  list.addEventListener('click', event => {
    const link = event.target.closest('a.symbol-card-title-link');
    if (!link || link.target || link.hasAttribute('download') || link.origin !== location.origin ||
        event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey ||
        reduced.matches || navigator.connection?.saveData) return;
    if (flight) {
      event.preventDefault();
      return;
    }
    const card = link.closest('.symbol-card').querySelector('img.symbol-card-image');
    if (!card?.complete || !card.naturalWidth) return;
    const variant = card.currentSrc.split('/').pop();
    const box = card.getBoundingClientRect();
    if (!box.width || !box.height || box.bottom <= 0 || box.top >= innerHeight) return;

    const surface = document.createElement('div');
    surface.className = 'dictionary-passage';
    surface.setAttribute('aria-hidden', 'true');
    const art = new Image();
    art.alt = '';
    if (card.crossOrigin) art.crossOrigin = card.crossOrigin;
    art.src = card.currentSrc;
    // Scale the uncropped painting uniformly. Move the edges of the window
    // separately so tall cards never stretch the landscape.
    const ratio = card.naturalWidth / card.naturalHeight;
    const full = Math.max(innerWidth, innerHeight * ratio);
    art.style.width = full + 'px';
    art.style.height = full / ratio + 'px';
    surface.append(art);
    document.body.append(surface);
    const scale = Math.max(box.width, box.height * ratio) / full;
    const dx = box.x + (box.width - innerWidth) / 2;
    const dy = box.y + (box.height - innerHeight) / 2;
    const crop = `inset(${box.top}px ${innerWidth - box.right}px ${innerHeight - box.bottom}px ${box.left}px round 1rem)`;
    const timing = { duration: 540, easing: 'cubic-bezier(.36,.06,.24,1)', fill: 'both' };
    const opening = surface.animate([{ clipPath: crop }, { clipPath: 'inset(0 round 0)' }], timing);
    surface.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 90 });
    art.animate([{ transform: `translate(${dx}px,${dy}px) scale(${scale})` }, { transform: 'none' }], timing);

    function navigate() {
      if (flight?.surface !== surface || flight.leaving) return;
      flight.leaving = true;
      clearTimeout(flight.timer);
      try {
        sessionStorage.setItem('noctalia:atlas-entry', JSON.stringify([link.pathname, Date.now(), variant]));
      } catch { /* Navigation still works with storage disabled. */ }
      flight.timer = setTimeout(cancel, 2500);
      location.assign(link.href);
    }
    event.preventDefault();
    flight = { surface, navigate, timer: setTimeout(navigate, timing.duration + 150) };
    opening.onfinish = navigate;
  });

  window.addEventListener('pagehide', cancel);
  window.addEventListener('keydown', event => { if (event.key === 'Escape') cancel(); });
  reduced.addEventListener('change', () => { if (reduced.matches) flight?.navigate(); });
})();
