// Sample the illustrator's paths once per gesture. Only a tiny point of light
// travels. Neither the SVG strokes nor the landscape need per-frame paints.
export function lightTrails(map, reduced) {
  const scenery = map.querySelector('.ob-scenery');
  const lights = new Set();

  function stop() {
    for (const animation of lights) animation.cancel();
    lights.clear();
  }

  function trace(place, connection) {
    if (navigator.connection?.saveData || !Element.prototype.animate || reduced.matches ||
        document.hidden || !map.closest('dialog[open]') || map.dataset.view === 'list') return;
    const paths = connection ? [connection] : Array.from(map.querySelectorAll('.ob-trails path')).filter(path =>
      path.getClientRects().length && (place === 'observatory' || path.dataset.route === place)
    );
    const width = connection ? 1 : scenery.offsetWidth / 1000;
    const height = connection ? 1 : scenery.offsetHeight / 1000;
    stop();
    // Stagger the lights inside a shared timeline. Separate animation delays
    // cause layer changes while the iris is still opening.
    const flight = paths.length > 1 ? 1700 : 850;
    const stagger = 140;
    const duration = flight + Math.max(0, paths.length - 1) * stagger;
    const tracks = paths.map((path, index) => {
      const length = path.getTotalLength();
      return Array.from({ length: 25 }, (_, i) => {
        const t = i / 24;
        const { x, y } = path.getPointAtLength(length * t);
        return {
          offset: (index * stagger + flight * t) / duration,
          transform: `translate3d(${x * width}px, ${y * height}px, 0)`,
          opacity: Math.min(1, t * 7, (1 - t) * 7),
        };
      });
    });
    for (const frames of tracks) {
      // Hold the first and last (transparent) samples outside the flight.
      if (frames[0].offset > 0) frames.unshift({ ...frames[0], offset: 0 });
      if (frames.at(-1).offset < 1) frames.push({ ...frames.at(-1), offset: 1 });
      const light = document.createElement('span');
      light.className = 'ob-spark';
      if (connection) map.append(light);
      else scenery.append(light);
      const animation = light.animate(frames, { duration, easing: 'ease-in-out' });
      lights.add(animation);
      animation.oncancel = animation.onfinish = () => {
        light.remove();
        lights.delete(animation);
      };
    }
  }

  for (const link of map.querySelectorAll('[data-place]')) {
    link.addEventListener('pointerenter', event => {
      if (event.pointerType === 'mouse') trace(link.dataset.place);
    });
    link.addEventListener('focus', () => {
      if (link.matches(':focus-visible')) trace(link.dataset.place);
    });
  }
  reduced.addEventListener('change', stop);
  document.addEventListener('visibilitychange', stop);
  document.addEventListener('dream-dialog-change', stop);
  return { stop, trace };
}
