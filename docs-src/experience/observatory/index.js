import { createCamera } from './camera';
import { initDreamWriter } from '../dream-writer';
import { enableSearch } from './library';
import { lightTrails } from './trails';

// Progressive enhancement of a single, linkable article. The map, destinations,
// contents and complete reading path also work as ordinary HTML without JS.
const root = document.documentElement;
const atlas = document.getElementById('atlas');
const article = document.getElementById('article');
const map = atlas.querySelector('.ob-map');
const room = atlas.querySelector('.ob-room');
const guide = article.querySelector('.ob-chapters');
const compact = matchMedia('(max-width: 63.99rem), (max-aspect-ratio: 11/10)');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const links = Array.from(guide.querySelectorAll('a'));
const targets = links.map(link => document.getElementById(link.hash.slice(1)));

function enableViews() {
  const views = map.querySelector('.ob-switch');
  const list = views.querySelector('[data-view="list"]');
  function switchView(mode) {
    map.dataset.view = mode;
    for (const button of views.children) {
      button.setAttribute('aria-pressed', String(mode === button.dataset.view));
    }
  }
  views.hidden = false;
  views.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    switchView(button.dataset.view);
    if (button === list) map.querySelector('.ob-place').focus({ preventScroll: true });
  });
  map.addEventListener('keydown', event => {
    if (event.key === 'Escape' && map.dataset.view === 'list') {
      switchView('map');
      list.focus({ preventScroll: true });
    }
  });
}

function enableContents() {
  const layout = () => { guide.open = !compact.matches; };
  layout();
  // Tab from the last map control should bring the complete reader into
  // view, not stop midway through the aperture on a half-visible control.
  article.addEventListener('focusin', event => {
    if (event.target !== article && scrollY < height && event.target.matches(':focus-visible')) {
      interrupt();
      window.scrollTo({ top: height, behavior: 'instant' });
    }
  });
  compact.addEventListener('change', layout);
  document.addEventListener('click', event => {
    if (compact.matches && (event.target.closest('a') || !guide.contains(event.target))) guide.open = false;
  });
  guide.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    guide.open = false;
    guide.querySelector('summary').focus();
  });
}

const camera = createCamera(atlas, map, article);
let height;
let width;
let stops;
let lastY = 0;
let sections;
let current = 0;
let flight = 0;
let frame = 0;

const clamp = n => Math.max(0, Math.min(1, n));
const ease = n => n * n * (3 - 2 * n);

function paint() {
  frame = 0;
  const y = window.scrollY;
  lastY = y;
  let active = sections.length - 1;
  while (active > 0 && y < sections[active]) active--;
  if (active !== current) {
    links[current].removeAttribute('aria-current');
    links[active].setAttribute('aria-current', 'location');
    current = active;
  }
  root.classList.toggle('ob-reading', y > height + 1);
  if (y === 0 && article.contains(document.activeElement) && !flight) {
    atlas.focus({ preventScroll: true });
  }
  if (!reduced.matches) camera.paint(clamp(y / height));
}

function schedule() {
  if (!frame && !flight) frame = requestAnimationFrame(paint);
}

function finishReturn() {
  article.style.opacity = '';
  room.style.opacity = '';
}

function measure() {
  const y = window.scrollY;
  const resized = stops && (height !== map.offsetHeight || width !== map.offsetWidth);
  height = map.offsetHeight;
  width = map.offsetWidth;
  const margin = parseFloat(getComputedStyle(targets[1]).scrollMarginTop);
  const tops = targets.map(target => target.getBoundingClientRect().top + y);
  sections = tops.map(top => top - Math.max(innerHeight * 0.33, margin + 1));
  const next = [0, height, ...tops.slice(1).map(top => top - margin), height + article.offsetHeight];
  camera.measure();
  // A rotation can more than double the map height and reflow the text.
  // Use the last painted frame to avoid applying native scroll anchoring
  // twice. A return to the top or a flight already owns its destination.
  if (resized && !flight && y > 0 && lastY > 0) {
    const end = stops.findIndex(top => top >= lastY);
    if (end > 0) {
      const progress = (lastY - stops[end - 1]) / (stops[end] - stops[end - 1]);
      const top = next[end - 1] + progress * (next[end] - next[end - 1]);
      window.scrollTo({ top, behavior: 'instant' });
      lastY = scrollY;
    }
  }
  stops = next;
  schedule();
}

function interrupt() {
  if (!flight) return;
  cancelAnimationFrame(flight);
  flight = 0;
  finishReturn();
  schedule();
}

function motion() {
  interrupt();
  root.classList.toggle('ob-motion', !reduced.matches);
  if (reduced.matches) camera.reset();
  measure();
}

// A click moves exactly one scene. Gestures remain native and can take over
// immediately, including while reversing direction or restoring history.
function travel(event) {
  const link = event.target.closest('a[href="#article"], a[href="#atlas"]');
  if (!link || event.defaultPrevented || event.button || event.ctrlKey || event.metaKey ||
      event.altKey || event.shiftKey) return;
  event.preventDefault();
  interrupt();
  const reading = link.hash === '#article';
  const target = reading ? article : atlas;
  const from = scrollY;
  if (location.hash !== link.hash) history.pushState(null, '', link.hash);
  target.focus({ preventScroll: true });

  if (reduced.matches || (reading && from >= height - 1)) {
    window.scrollTo({ top: reading ? height : 0, behavior: 'instant' });
    return;
  }

  // Fade a deep chapter in place before moving the camera. This avoids
  // flashing the introduction or racing backwards through the whole text.
  const deep = !reading && from > height + 1;
  const start = clamp(from / height);
  let began;
  function advance(now) {
    began ??= now;
    const t = clamp((now - began) / (reading ? 1050 : 880));
    if (deep) {
      const fade = 0.16;
      article.style.opacity = 1 - ease(clamp(t / fade));
      if (t < fade) {
        flight = requestAnimationFrame(advance);
        return;
      }
      // On narrow layouts the telescope has scrolled out with the title.
      if (compact.matches) room.style.opacity = ease(clamp((t - fade) / fade));
      if (t === 1) finishReturn();
    }
    const position = start + (Number(reading) - start) * ease(t);
    window.scrollTo({ top: position * height, behavior: 'instant' });
    paint();
    flight = t < 1 ? requestAnimationFrame(advance) : 0;
  }
  flight = requestAnimationFrame(advance);
}

initDreamWriter();
enableSearch();
enableViews();
enableContents();
lightTrails(map, reduced);
root.classList.add('ob-ready');
motion();
reduced.addEventListener('change', motion);
window.addEventListener('resize', measure);
window.addEventListener('pageshow', measure);
window.addEventListener('scroll', schedule, { passive: true });
for (const type of ['pointerdown', 'touchstart', 'wheel', 'keydown', 'popstate']) {
  window.addEventListener(type, interrupt, { passive: true });
}
document.addEventListener('visibilitychange', interrupt);
atlas.addEventListener('click', travel);
new ResizeObserver(measure).observe(article);
