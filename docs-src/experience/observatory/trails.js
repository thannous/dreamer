// Sample the illustrator's paths once per gesture. Only a tiny point of light
// travels. Neither the SVG strokes nor the landscape need per-frame paints.
export function lightTrails(map, reduced) {
  if (navigator.connection?.saveData || !Element.prototype.animate) return;
  const scenery = map.querySelector('.ob-scenery');
  const lights = new Set();

  function stop() {
    for (const animation of lights) animation.cancel();
    lights.clear();
  }

  function trace(place) {
    if (reduced.matches || document.hidden || scrollY > 1 || map.dataset.view === 'list') return;
    const paths = Array.from(map.querySelectorAll('.ob-trails path')).filter(path =>
      path.getClientRects().length && (place === 'observatory' || path.dataset.route === place)
    );
    const width = scenery.offsetWidth / 1000;
    const height = scenery.offsetHeight / 1000;
    stop();
    paths.forEach((path, index) => {
      const length = path.getTotalLength();
      const reverse = (path.dataset.route === 'forest') !== (place === 'observatory');
      const frames = Array.from({ length: 25 }, (_, i) => {
        const t = i / 24;
        const { x, y } = path.getPointAtLength(length * (reverse ? 1 - t : t));
        return {
          transform: `translate3d(${x * width}px, ${y * height}px, 0)`,
          opacity: Math.min(1, t * 7, (1 - t) * 7),
        };
      });
      const light = document.createElement('span');
      light.className = 'ob-spark';
      scenery.append(light);
      const animation = light.animate(frames, {
        duration: place === 'observatory' ? 1700 : 850, easing: 'ease-in-out', delay: 140 * index,
      });
      lights.add(animation);
      animation.oncancel = animation.onfinish = () => {
        light.remove();
        lights.delete(animation);
      };
    });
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
  map.addEventListener('click', stop);
  window.addEventListener('scroll', () => {
    if (lights.size) stop();
  }, { passive: true });
  if (!location.hash) window.addEventListener('load', () => trace('observatory'), { once: true });
}
