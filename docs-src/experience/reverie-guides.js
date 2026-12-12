// The painting, the existing field of light and the engraved orbit move
// independently. The heading and the search input stay in the document flow.
export function guideDepth(hero, canvas, schedule) {
  if (!hero.matches('.guides-hero, .dictionary-header')) return null;
  const figure = hero.querySelector('figure');
  const picture = figure?.querySelector('picture');
  const orbit = hero.querySelector('.guide-orbit');
  if (!picture || !orbit) return null;

  let x = 0;
  let y = 0;
  let goalX = 0;
  let goalY = 0;
  let last = 0;
  let bounds;
  let origin;
  const clamp = value => Math.max(-1, Math.min(1, value));
  function measure(rect) {
    bounds = rect;
    origin = rect.top + window.scrollY;
  }
  function aim(event) {
    // Touch uses only the native scroll. No gesture capture or motion sensors.
    if (event.pointerType === 'touch' || !bounds?.width || !bounds.height) return;
    goalX = clamp(2 * (event.clientX - bounds.left) / bounds.width - 1);
    goalY = clamp(2 * (event.clientY + window.scrollY - origin) / bounds.height - 1);
    schedule();
  }
  function center() {
    goalX = goalY = 0;
    schedule();
  }

  function listen(active) {
    const method = active ? 'addEventListener' : 'removeEventListener';
    hero[method]('pointermove', aim, { passive: true });
    hero[method]('pointerleave', center);
    hero[method]('pointercancel', center);
    if (!active) {
      last = x = y = goalX = goalY = 0;
      picture.style.removeProperty('transform');
      orbit.style.removeProperty('translate');
      canvas.style.removeProperty('translate');
    }
  }

  function render(now, width, height, distance, arrival) {
    const dt = last ? Math.min(50, now - last) : 16;
    last = now;
    const ease = 1 - Math.exp(-dt / 125);
    x += (goalX - x) * ease;
    y += (goalY - y) * ease;
    const moving = Math.abs(goalX - x) + Math.abs(goalY - y) > .002;
    if (!moving) {
      x = goalX;
      y = goalY;
    }

    // Grow the available crop from zero with the finite arrival. Keep both
    // translations strictly within it, including at the extremes of a swipe.
    const crop = .028 * (1 - (1 - arrival) ** 3);
    const scroll = clamp(distance);
    const lift = Math.sin(arrival * Math.PI);
    const dx = -x * crop * Math.min(width, 560) * .75;
    const dy = (.6 * scroll - .3 * y - .08 * lift) * height * crop;
    picture.style.transform = `translate3d(${dx}px,${dy}px,0) scale(${1 + crop * 2})`;
    const side = x * Math.min(18, width * .025);
    const rise = (y * .02 - scroll * .064 + lift * .016) * Math.min(height, 660);
    // CSS positions the drawing using its own transform.
    orbit.style.translate = `${side}px ${rise}px`;
    canvas.style.translate = `${side * .42}px ${rise * .42}px`;
    return moving;
  }

  return { figure, measure, listen, render };
}
