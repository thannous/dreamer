// Inlined immediately after the real picture. Only a fresh trip to this
// exact route can trigger it. No URL or CSS is ever read from storage.
(() => {
  const hero = document.currentScript.previousElementSibling.querySelector('img');
  const local = hero.closest('.ob-room');
  if (local) {
    document.addEventListener('ob:reading', () => arrive());
    return;
  }
  // A page prepared ahead of the click is reached later, with a marker written on the way.
  if (document.prerendering) document.addEventListener('prerenderingchange', land, { once: true });
  else land();

  function land() {
    try {
      const key = 'noctalia:atlas-entry';
      const marker = sessionStorage.getItem(key);
      if (!marker) return;
      sessionStorage.removeItem(key);
      const [path, time, variant] = JSON.parse(marker);
      const age = Date.now() - time;
      if (path !== location.pathname || !(age >= 0 && age < 6000)) return;
      if (variant && hero.closest('.symbol-hero')) {
        // Use only candidates supplied by this page. Start on the cached card
        // even when the full-size painting hasn't been decoded yet.
        for (const source of hero.parentElement.querySelectorAll('source, img')) {
          const src = source.srcset.split(',').map(item => item.trim().split(' ')[0])
            .find(url => url.endsWith('/' + variant));
          if (src) {
            arrive({ src, size: source.hasAttribute('width') ? source : hero });
            break;
          }
        }
      } else {
        requestAnimationFrame(() => arrive());
      }
    } catch { /* The page works without storage. */ }
  }

  function arrive(card) {
    if (!hero.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const root = document.documentElement;
    // Close the local dialog without waiting for its normal exit transition.
    root.classList.add('ob-arriving');
    const box = hero.getBoundingClientRect();
    if ((!card && !hero.naturalWidth) || !box.width || !box.height || box.bottom <= 0) {
      root.classList.remove('ob-arriving');
      return;
    }

    // Work in the uncropped image's coordinates. The edges outside the
    // opening are revealed as the painting settles into its actual header.
    const ratio = card
      ? Number(card.size.getAttribute('width')) / Number(card.size.getAttribute('height'))
      : hero.naturalWidth / hero.naturalHeight;
    const width = Math.max(innerWidth, innerHeight * ratio);
    const height = width / ratio;
    const style = getComputedStyle(hero);
    const [x, y] = style.objectPosition.split(' ').map(value => parseFloat(value) / 100);
    const cover = style.objectFit === 'cover';
    const w = cover ? Math.max(box.width, box.height * ratio) : box.width;
    const h = cover ? w / ratio : box.height;
    const left = box.x + (box.width - w) * x;
    const top = box.y + (box.height - h) * y;
    const startX = (innerWidth - width) * (local ? .72 : .5);
    const startY = (innerHeight - height) * (local ? .45 : .5);

    const veil = document.createElement('div');
    veil.className = 'ob-landing';
    veil.setAttribute('aria-hidden', 'true');
    const art = new Image();
    art.alt = '';
    if (hero.crossOrigin) art.crossOrigin = hero.crossOrigin;
    art.src = card ? card.src : hero.currentSrc;
    art.style.width = width + 'px';
    art.style.height = height + 'px';
    // Grow the feather with the movement so its opaque end always meets
    // the bottom of the painting, including halfway through a phone crop.
    const shade = document.createElement('span');
    const edge = Math.min(160, box.height * .32);
    shade.style.setProperty('--edge', edge + 'px');
    veil.append(art, shade);
    document.body.append(veil);

    const timing = { duration: 620, easing: 'cubic-bezier(.22,.45,.18,1)', fill: 'both' };
    art.animate([
      { transform: `translate3d(${startX}px,${startY}px,0) scale(1,1)` },
      { transform: `translate3d(${left}px,${top}px,0) scale(${w / width},${h / height})` },
    ], timing);
    shade.animate([
      { transform: 'translateY(100%) scaleY(0)' },
      { transform: `translateY(${box.bottom - edge}px) scaleY(1)` },
    ], timing);

    const clear = () => {
      veil.remove();
      root.classList.remove('ob-arriving');
      window.removeEventListener('pagehide', clear);
      clearTimeout(timer);
    };
    const timer = setTimeout(clear, 950);
    veil.addEventListener('animationend', clear, { once: true });
    window.addEventListener('pagehide', clear, { once: true });
  }
})();
