import { createPainter } from './reverie-paint';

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
  let elapsed = 0;
  let previous = 0;
  let frame = 0;
  let visible = false;
  let origin = 0;
  let width = 0;
  let height = 0;
  // A finite arrival, no ambient frame loop while reading.
  const duration = 4400;
  function paint(now) {
    frame = 0;
    const delta = previous ? now - previous : 0;
    if (elapsed < duration && previous && delta < 1000 / 24) {
      schedule();
      return;
    }
    elapsed = Math.min(duration, elapsed + Math.min(delta, 100));
    previous = now;
    const distance = (window.scrollY - origin) / Math.max(height, 1);
    draw(width, height, elapsed / 1000 + distance * 3);
    if (elapsed < duration) schedule();
  }
  function schedule() {
    if (!frame && visible && !document.hidden && !media.matches && !document.querySelector('.rv-reader[open]')) {
      frame = requestAnimationFrame(paint);
    }
  }
  function refresh() {
    cancelAnimationFrame(frame);
    frame = previous = 0;
    if (media.matches) {
      canvas.width = canvas.height = 0;
      return;
    }
    const rect = canvas.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    origin = rect.top + window.scrollY;
    schedule();
  }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) window.addEventListener('scroll', schedule, { passive: true });
    else window.removeEventListener('scroll', schedule);
    refresh();
  }).observe(canvas);
  window.addEventListener('resize', refresh);
  media.addEventListener('change', refresh);
  document.addEventListener('visibilitychange', refresh);
  document.addEventListener('dream-dialog-change', refresh);
}
