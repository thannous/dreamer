import { createPainter } from './reverie-paint';
import { guideDepth } from './reverie-guides';

export function sceneSeed(id) {
  let value = 0;
  for (const char of id) value = Math.imul(value, 31) + char.charCodeAt(0);
  return value >>> 0;
}

export function lightHero(hero, trigger, media) {
  const titleOnly = hero.tagName === 'H1';
  const surface = titleOnly ? document.body : hero;
  const canvas = document.createElement('canvas');
  canvas.className = 'rv-light' + (titleOnly ? ' rv-light-header' : '');
  canvas.setAttribute('aria-hidden', 'true');
  surface.append(canvas);
  const draw = createPainter(canvas, trigger.dataset.motif, sceneSeed(trigger.dataset.page));
  const depth = guideDepth(hero, canvas, schedule);
  // Observe the still clipping frame. A moving canvas can cross its own
  // visibility threshold and keep starting and stopping at the fold.
  const viewport = depth?.figure ?? canvas;
  const connection = depth && navigator.connection;
  let elapsed = 0;
  let previous = 0;
  let frame = 0;
  let visible = false;
  let active = false;
  let paintedDistance;
  let origin = 0;
  let width = 0;
  let height = 0;
  // A finite arrival, no ambient frame loop while reading.
  const duration = 4400;
  function paint(now) {
    frame = 0;
    const delta = previous ? now - previous : 0;
    const distance = (window.scrollY - origin) / Math.max(height, 1);
    const next = Math.min(duration, elapsed + Math.min(delta, 100));
    const moving = depth?.render(now, width, height, distance, next / duration);
    if (elapsed < duration && previous && delta < 1000 / 24) {
      schedule();
      return;
    }
    // Pointer movement translates the existing painting without repainting it.
    if (!depth || elapsed < duration || paintedDistance !== distance) {
      draw(width, height, next / 1000 + distance * 3);
      paintedDistance = distance;
    }
    elapsed = next;
    previous = now;
    if (elapsed < duration || moving) schedule();
  }
  function schedule() {
    if (!frame && active) frame = requestAnimationFrame(paint);
  }
  function refresh() {
    cancelAnimationFrame(frame);
    frame = previous = 0;
    const limited = media.matches || connection?.saveData || /2g|3g/.test(connection?.effectiveType || '');
    const run = visible && !document.hidden && !limited && !document.querySelector('.rv-reader[open]');
    if (run !== active) {
      active = run;
      if (active) window.addEventListener('scroll', schedule, { passive: true });
      else window.removeEventListener('scroll', schedule);
      depth?.listen(active);
    }
    if (limited) {
      canvas.width = canvas.height = 0;
      return;
    }
    if (!active) return;
    const rect = viewport.getBoundingClientRect();
    depth?.measure(rect);
    width = rect.width;
    height = rect.height;
    origin = rect.top + window.scrollY;
    paintedDistance = undefined;
    schedule();
  }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refresh();
  }).observe(viewport);
  window.addEventListener('resize', refresh);
  connection?.addEventListener?.('change', refresh);
  media.addEventListener('change', refresh);
  document.addEventListener('visibilitychange', refresh);
  document.addEventListener('dream-dialog-change', refresh);
}
