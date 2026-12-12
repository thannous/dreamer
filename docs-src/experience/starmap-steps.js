import { createDreamSymbolFlight } from './dream-symbol-flight.js';

/** The constellation replaces the painting, keeping the same title and controls.
 * Only create comets for the current account. A tap can replay the flight
 * without scrolling the page or changing the visitor's reading position. */
export function initStarmapSteps(root, dreams, stars, journey, links) {
  const { gallery } = journey;
  const bodies = root.closest('.oh-dream-list').querySelectorAll('.oh-dream-body');
  const texts = dreams.map(({ el }, i) => {
    const text = el.querySelector('.oh-starmap-text');
    bodies[i].append(text);
    return text;
  });
  let frame = 0, selected = -1, flight, replay;
  const paint = () => {
    frame = 0;
    if (!journey.mapActive) {
      flight?.(0, false);
      replay = null;
      return;
    }
    const index = gallery.index;
    if (selected !== index) {
      flight?.destroy();
      selected = index;
      // Keep every star available to the keyboard. Only the active dream
      // traces its links in gold. A repeated symbol stays in the same place.
      stars.forEach((star, symbol) => {
        star.classList.add('is-born');
        star.classList.toggle('is-related', dreams[index].syms.includes(symbol));
      });
      links.forEach(({ path, tip, dream }) => {
        path.classList.toggle('is-drawn', dream === index);
        tip.classList.toggle('is-running', dream === index);
      });
      flight = createDreamSymbolFlight(texts[index], stars);
    }
    let progress = journey.mapProgress;
    if (replay) {
      progress = Math.min(1, (performance.now() - replay.start) / 1600);
      if (progress < 1) frame = requestAnimationFrame(paint);
    }
    const arrived = flight(progress);
    stars.forEach((star, symbol) => star.classList.toggle('is-glow', arrived.includes(symbol)));
  };
  gallery.onMapSelection = immediate => {
    const instant = immediate || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    replay = { start: instant ? -Infinity : performance.now() };
    cancelAnimationFrame(frame);
    paint();
  };
  journey.paintMap = () => {
    replay = null;
    cancelAnimationFrame(frame);
    paint();
  };
  const onResize = () => { if (!frame && journey.mapActive) frame = requestAnimationFrame(paint); };
  window.addEventListener('resize', onResize);
  paint();
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', onResize);
    flight?.destroy();
    dreams.forEach(({ el }, i) => el.append(texts[i]));
  };
}
