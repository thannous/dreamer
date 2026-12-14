(() => {
  const getHashTarget = (hash = window.location.hash) => {
    if (!hash || hash.length < 2) return null;

    try {
      return document.getElementById(decodeURIComponent(hash.slice(1)));
    } catch {
      return document.getElementById(hash.slice(1));
    }
  };

  const index = document.querySelector('.reading-index');
  if (index) {
    // Native fragment links also work before JS, on reload and with Back.
    const wide = matchMedia('(min-width: 64.01rem)');
    const rail = index.closest('nav');
    const summary = index.querySelector('summary');
    const entries = Array.from(index.querySelectorAll('.toc-link'), link => ({
      link, target: getHashTarget(link.hash),
    })).filter(entry => entry.target);
    const adapt = () => { index.open = wide.matches; };
    adapt();
    wide.addEventListener('change', adapt);
    document.addEventListener('click', event => {
      if (!wide.matches && index.open && (!index.contains(event.target) || event.target.closest('a'))) {
        index.open = false;
      }
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && index.open && !wide.matches) {
        index.open = false;
        summary.focus({ preventScroll: true });
      }
    });

    let active = entries[0];
    const update = () => {
      const current = entries.findLast(entry => entry.top <= scrollY) || entries[0];
      if (!current || active === current) return;
      active?.link.removeAttribute('aria-current');
      current.link.setAttribute('aria-current', 'location');
      active = current;
      if (wide.matches && index.open) {
        const list = current.link.closest('ol');
        const row = current.link.getBoundingClientRect();
        const box = list.getBoundingClientRect();
        if (row.bottom > box.bottom || row.top < box.top) list.scrollTop += row.top - box.top;
      }
    };
    const measure = () => {
      const offset = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      for (const entry of entries) entry.top = entry.target.getBoundingClientRect().top + scrollY - offset - 2;
      update();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(rail.closest('article'));
    window.addEventListener('scroll', update, { passive: true });
    return;
  }

  const scrollToHash = (smooth = false) => {
    const target = getHashTarget();
    if (!target) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const headerOffset = window.innerWidth < 720 ? 84 : 112;
    const top = Math.max(0, target.getBoundingClientRect().top + window.scrollY - headerOffset);

    window.scrollTo({
      top,
      behavior: smooth && !reduceMotion ? 'smooth' : 'auto',
    });
  };

  document.addEventListener('DOMContentLoaded', () => {
    const tocLinks = document.querySelectorAll('.toc-link');

    for (const link of tocLinks) {
      link.addEventListener('click', (event) => {
        const href = link.getAttribute('href') || '';
        if (!href.startsWith('#')) return;

        const target = getHashTarget(href);
        if (!target) return;

        event.preventDefault();
        window.history.pushState(null, '', href);
        scrollToHash(true);
      });
    }

    if (window.location.hash) {
      requestAnimationFrame(() => requestAnimationFrame(() => scrollToHash(false)));

      if (document.fonts?.ready) {
        document.fonts.ready.then(() => scrollToHash(false));
      }
    }
  });

  window.addEventListener('load', () => {
    if (!window.location.hash) return;

    window.setTimeout(() => {
      const target = getHashTarget();
      if (!target) return;

      const distance = Math.abs(target.getBoundingClientRect().top);
      if (distance > window.innerHeight * 0.45) scrollToHash(false);
    }, 80);

    window.setTimeout(() => scrollToHash(false), 360);
  });

  window.addEventListener('hashchange', () => scrollToHash(false));
})();
