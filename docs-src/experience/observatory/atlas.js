import { readingConnection } from './connection';
import { passage } from './passage';
import { lightTrails } from './trails';

// The map is a separate layer. The reader stays in place, including the
// native scroll position, selection, chapter URL and browser history.
export function enableAtlas(reduced, reader) {
  const dialog = document.createElement('dialog');
  if (!dialog.showModal) return;
  const root = document.documentElement;
  const map = document.getElementById('atlas');
  const lens = document.querySelector('.ob-lens');
  const resume = map.querySelector('.ob-resume');
  const menu = map.querySelector('.ob-menu');
  // Only offer Back for a real navigation from another page on this site.
  // An article link shared with #atlas must work in a fresh tab, too.
  const source = document.referrer && new URL(document.referrer);
  const fromSite = source && source.origin === location.origin && source.pathname !== location.pathname &&
    history.length > 1 && location.hash.startsWith('#atlas');
  const views = map.querySelector('.ob-switch');
  const pins = Array.from(map.querySelectorAll('[data-place]'));
  const panels = Array.from(map.querySelectorAll('.ob-shelf'));
  const places = pins.map(pin => pin.dataset.place);
  dialog.className = 'ob-explorer';
  dialog.setAttribute('aria-label', map.getAttribute('aria-label'));
  dialog.setAttribute('aria-describedby', 'ob-instruction');
  map.before(dialog);
  dialog.append(map, lens);
  const trails = lightTrails(map, reduced);
  const drawConnection = readingConnection(map, trails);
  const journey = passage(dialog, map, lens, reduced, readFromStart);
  const plainClick = event => !event.defaultPrevented && !event.button && !event.metaKey &&
    !event.ctrlKey && !event.altKey && !event.shiftKey;

  function switchView(mode) {
    map.dataset.view = mode;
    for (const button of views.children) {
      button.setAttribute('aria-pressed', String(mode === button.dataset.view));
    }
  }

  function select(place) {
    for (const pin of pins) {
      pin.setAttribute('aria-pressed', String(pin.dataset.place === place));
    }
    for (const panel of panels) panel.hidden = panel.id !== 'atlas-' + place;
    journey.prepare(panels.find(panel => !panel.hidden));
    map.classList.toggle('ob-switched', dialog.open);
  }

  // Reveal the painting through the brass eyepiece. The reader never moves.
  let animations = [];
  let bookmark;
  function stop() {
    for (const animation of animations) animation.cancel();
    animations = [];
    trails.stop();
  }
  function reveal() {
    if (reduced.matches || !map.animate) return;
    const rect = pins[0].getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 2;
    const aperture = r => `circle(${r}px at ${x}px ${y}px)`;
    const ring = r => `translate3d(${x}px,${y}px,0) scale(${r / 150})`;
    const timing = { duration: 680, easing: 'cubic-bezier(.36,.03,.19,1)' };
    animations = [
      map.animate([{ clipPath: aperture(0) }, { clipPath: aperture(radius) }], timing),
      lens.animate([{ transform: ring(0), opacity: 1 }, { transform: ring(radius), opacity: 0 }], timing),
    ];
  }

  function open(place, animate) {
    stop();
    select(place);
    if (!dialog.open) {
      bookmark = history.state?.obMap;
      const reading = !!bookmark;
      const label = reading ? resume.dataset.resume : fromSite ? resume.dataset.back : resume.dataset.read;
      resume.firstElementChild.textContent = label;
      resume.setAttribute('aria-label', label);
      resume.toggleAttribute('data-resuming', reading);
      resume.toggleAttribute('data-back-link', !reading && !!fromSite);
      root.classList.add('ob-exploring');
      switchView('map');
      dialog.showModal();
      dialog.scrollTop = 0;
      resume.focus({ preventScroll: true });
      if (animate) reveal();
    }
    drawConnection(true);
  }

  function sync() {
    journey.cancel();
    const place = location.hash === '#atlas' ? places[0] : location.hash.replace(/^#atlas-/, '');
    if (places.includes(place)) open(place, false);
    else if (dialog.open) {
      stop();
      menu.open = false;
      dialog.close();
      root.classList.remove('ob-exploring');
      // Some engines restore a URL fragment to its heading, even when the
      // history entry was left several paragraphs further down the page.
      if (bookmark?.position && bookmark.from === history.state?.obReader) {
        reader.restore(bookmark.position);
      }
      bookmark = undefined;
    }
  }

  function readFromStart() {
    bookmark = undefined;
    history.replaceState(null, '', '#article');
    sync();
    document.getElementById('article').focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function leave() {
    if (history.state?.obMap || fromSite) history.back();
    else readFromStart();
  }

  for (const pin of pins) {
    pin.setAttribute('role', 'button');
    pin.setAttribute('aria-controls', 'atlas-' + pin.dataset.place);
    pin.addEventListener('keydown', event => {
      if (event.key === ' ') {
        event.preventDefault();
        pin.click();
      }
    });
    pin.addEventListener('click', event => {
      if (!plainClick(event)) return;
      event.preventDefault();
      select(pin.dataset.place);
      const hash = '#atlas-' + pin.dataset.place;
      if (location.hash !== hash) {
        try {
          history.replaceState(history.state, '', hash);
        } catch (error) {
          // WebKit can throttle history writes during rapid selection.
          // The reading links, focus and connection must still follow the pin.
          if (error.name !== 'SecurityError') throw error;
        }
      }
      const fromList = map.dataset.view === 'list';
      if (fromList) switchView('map');
      // When zoom or split screen leaves too little room for both halves,
      // scroll only the dialog. Never move the article behind it.
      const overflow = dialog.scrollHeight - dialog.clientHeight;
      if (overflow > 0) {
        dialog.scrollTo({ top: overflow, behavior: reduced.matches ? 'instant' : 'smooth' });
      }
      if (fromList || overflow > 0) {
        map.querySelector('.ob-shelf:not([hidden]) a').focus({ preventScroll: true });
      }
      drawConnection(true);
    });
  }

  views.hidden = false;
  views.addEventListener('click', event => {
    const mode = event.target.closest('button')?.dataset.view;
    if (!mode) return;
    trails.stop();
    switchView(mode);
    if (mode === 'map') drawConnection();
    if (mode === 'list') {
      dialog.scrollTop = 0;
      pins[0].focus();
    }
  });

  function prepare() {
    if (navigator.connection?.saveData) return;
    for (const image of map.querySelectorAll('.ob-scenery img[loading="lazy"]')) image.loading = 'eager';
  }
  for (const link of document.querySelectorAll('.ob-open, [data-open-atlas]')) {
    link.addEventListener('pointerenter', prepare, { once: true });
    link.addEventListener('focus', prepare, { once: true });
    link.setAttribute('aria-haspopup', 'dialog');
    link.addEventListener('click', event => {
      if (!plainClick(event)) return;
      event.preventDefault();
      prepare();
      // Pair these two local history entries. A traversal can skip several
      // chapters, including entries with the same fragment, in one action.
      const from = crypto.getRandomValues(new Uint32Array(2)).join('-');
      history.replaceState({ ...history.state, obReader: from }, '');
      history.pushState({ obMap: { from, position: reader.bookmark() } }, '', '#atlas');
      open(places[0], true);
    });
  }
  dialog.addEventListener('click', event => {
    const link = event.target.closest('.ob-guides a');
    if (link && plainClick(event)) {
      stop();
      journey.enter(event, link);
    } else if (event.target.closest('a, button, summary')) {
      journey.cancel();
    }
    if (event.target.closest('.ob-toolbar [data-explore="map"]') && plainClick(event)) {
      event.preventDefault();
      switchView('map');
      drawConnection();
      map.querySelector('.ob-place[aria-pressed="true"]').focus({ preventScroll: true });
    }
    if (!event.target.closest('.ob-menu summary')) menu.open = false;
  });
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    if (journey.cancel()) return;
    if (menu.open) {
      menu.open = false;
      menu.querySelector('summary').focus();
    } else if (map.dataset.view === 'list') {
      switchView('map');
      drawConnection();
      views.querySelector('[data-view="list"]').focus();
    } else leave();
  });
  document.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!plainClick(event) || !dialog.open || link?.hash !== '#article') return;
    event.preventDefault();
    if (link === resume) leave();
    else readFromStart();
  });
  reduced.addEventListener('change', stop);
  window.addEventListener('resize', stop);
  window.addEventListener('hashchange', sync);
  window.addEventListener('pageshow', event => { if (event.persisted) sync(); });
  sync();
}
