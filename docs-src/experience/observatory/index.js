import { createCamera } from './camera';
import { initDreamWriter } from '../dream-writer';
import { enableSearch } from './library';
import { enableAtlas } from './atlas';

const article = document.getElementById('article');
const guide = article.querySelector('.ob-chapters');
const links = Array.from(guide.querySelectorAll('a'));
const targets = links.map(link => document.getElementById(link.hash.slice(1)));
const compact = matchMedia('(max-width: 63.99rem), (max-aspect-ratio: 11/10)');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const camera = createCamera(compact, reduced);
let stops;
let height;
let width;
let compactLayout;
let margin;
let lastY = 0;
let selected = 0;
let pending;
let frame = 0;

function paint() {
  frame = 0;
  const y = window.scrollY;
  lastY = y;
  let current = targets.length - 1;
  while (current && y < stops[current] + margin - Math.max(height * 0.33, margin + 1)) current--;
  if (current !== selected) {
    links[selected].removeAttribute('aria-current');
    links[current].setAttribute('aria-current', 'location');
    selected = current;
  }
  if (current === pending) pending = undefined;
  document.documentElement.classList.toggle('ob-reading', y > margin);
  camera.paint(current, y, height, stops);
}

function schedule() {
  if (!frame) frame = requestAnimationFrame(paint);
}

// Preserve the position *within* a chapter as the layout changes. The same
// bookmark works after rotating a phone with the map open.
function bookmark(y = scrollY) {
  const end = stops?.findIndex(top => top >= y);
  if (end < 0) return null;
  if (!end) return { index: 0, progress: 0 };
  const index = end - 1;
  return { index, progress: (y - stops[index]) / (stops[end] - stops[index]) };
}

function restorePosition({ index, progress }) {
  const top = stops[index] + progress * (stops[index + 1] - stops[index]);
  if (Number.isFinite(top) && Math.abs(scrollY - top) >= 0.5) window.scrollTo({ top, behavior: 'instant' });
  lastY = scrollY;
}

function measure() {
  const viewport = document.documentElement.clientWidth;
  // Address bars resize the visual viewport during a native swipe. Leave the
  // scroll gesture alone when the reading column and layout are unchanged.
  const resized = stops && (width !== viewport || compactLayout !== compact.matches);
  compactLayout = compact.matches;
  width = viewport;
  height = innerHeight;
  const y = scrollY;
  margin = parseFloat(getComputedStyle(targets[1]).scrollMarginTop);
  camera.measure(y);
  const saved = resized && lastY > 0 && y > 0 ? bookmark(lastY) : null;
  stops = [0, ...targets.slice(1).map(target => target.getBoundingClientRect().top + y - margin),
    article.offsetHeight];
  // A phone can rotate before the selected anchor's first scroll frame.
  if (resized && pending !== undefined) restorePosition({ index: pending, progress: 0 });
  else if (saved) restorePosition(saved);
  schedule();
}

function layout() {
  guide.open = !compact.matches;
  measure();
}
guide.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  guide.open = false;
  guide.querySelector('summary').focus();
});
document.addEventListener('click', event => {
  const link = event.target.closest('a');
  if (link && guide.contains(link) && !event.defaultPrevented && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
    pending = links.indexOf(link);
    schedule();
  }
  if (compact.matches && (link || !guide.contains(event.target))) guide.open = false;
});

initDreamWriter();
enableAtlas(reduced, {
  bookmark,
  restore(position) {
    // Removing overflow:hidden can bring back a scrollbar and change the
    // number of lines before the chapter, even without a window resize.
    if (width !== document.documentElement.clientWidth || height !== innerHeight) measure();
    restorePosition(position);
  },
});
enableSearch();
document.documentElement.classList.add('ob-ready');
layout();
compact.addEventListener('change', layout);
reduced.addEventListener('change', schedule);
window.addEventListener('resize', measure);
window.addEventListener('pageshow', measure);
window.addEventListener('scroll', schedule, { passive: true });
new ResizeObserver(measure).observe(article);
