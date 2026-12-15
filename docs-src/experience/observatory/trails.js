// Sample the illustrator's paths once per gesture. Only opacity and transforms
// change in flight. Never repaint a stroke or the landscape on each frame.
export function lightTrails(map, reduced) {
  const scenery = map.querySelector('.ob-scenery');
  const lights = new Map();
  const singleFlight = 850;
  const guideSteps = 48;

  function stop() {
    for (const [animation, node] of lights) {
      animation.cancel();
      node?.remove();
    }
    lights.clear();
  }

  function available() {
    return !navigator.connection?.saveData && Element.prototype.animate && !reduced.matches &&
      !document.hidden && map.closest('dialog[open]') && map.dataset.view === 'map';
  }

  function play(target, frames, timing, temporary = false) {
    const animation = target.animate(frames, timing);
    const node = temporary ? target : null;
    lights.set(animation, node);
    animation.onfinish = animation.oncancel = () => {
      node?.remove();
      lights.delete(animation);
    };
  }

  function light(parent, className, frames, timing) {
    const span = document.createElement('span');
    span.className = className;
    span.setAttribute('aria-hidden', 'true');
    parent.append(span);
    play(span, frames, timing, true);
  }

  function samples(path, length, count, width = 1, height = 1) {
    return Array.from({ length: count + 1 }, (_, i) => {
      const t = i / count;
      const { x, y } = path.getPointAtLength(length * t);
      return {
        offset: t,
        transform: `translate3d(${x * width}px, ${y * height}px, 0)`,
        opacity: Math.min(1, t * 7, (1 - t) * 7),
      };
    });
  }

  // Selection takes precedence over hover. A second selection redirects the
  // light immediately, even when the previous destination is still glowing.
  function guide(path, mark) {
    stop();
    if (!available()) return;
    const length = path.getTotalLength();
    const duration = Math.max(singleFlight, Math.min(length, singleFlight * 2));
    const frames = samples(path, length, guideSteps);
    const timing = { duration, easing: 'ease-in-out' };
    play(path.ownerSVGElement, [
      { opacity: 0 }, { opacity: .76, offset: .16 },
      { opacity: .58, offset: .54 }, { opacity: 0 },
    ], { duration });
    // The small embers follow the exact same turns as the star.
    for (const delay of [40, 80]) {
      light(map, 'ob-spark ob-ember', frames, { ...timing, delay });
    }
    light(map, 'ob-spark ob-guiding-star', frames, timing);
    light(mark, 'ob-arrival', [
      { opacity: 0, transform: 'scale(.9)' },
      { opacity: 1, transform: 'scale(1.25)', offset: .32 },
      { opacity: 0, transform: 'scale(1.8)' },
    ], { delay: duration - 150, duration: 500 });
  }

  // Font swaps can move the shelf after the first frame. Keep the flight's
  // clock, fade and arrival intact and only update the three moving lights.
  function retarget(path) {
    let frames;
    for (const [animation, node] of lights) {
      if (node?.parentNode !== map) continue;
      frames ??= samples(path, path.getTotalLength(), guideSteps);
      animation.effect.setKeyframes(frames);
    }
  }

  function trace(place) {
    if (!available() || map.querySelector('.ob-guiding-star, .ob-arrival')) return;
    const paths = Array.from(map.querySelectorAll('.ob-trails path')).filter(path =>
      path.getClientRects().length && (place === 'observatory' || path.dataset.route === place)
    );
    const width = scenery.offsetWidth / 1000;
    const height = scenery.offsetHeight / 1000;
    stop();
    const flight = paths.length > 1 ? singleFlight * 2 : singleFlight;
    const stagger = 140;
    const duration = flight + Math.max(0, paths.length - 1) * stagger;
    const tracks = paths.map((path, index) => {
      const frames = samples(path, path.getTotalLength(), 24, width, height);
      for (const frame of frames) frame.offset = (index * stagger + flight * frame.offset) / duration;
      return frames;
    });
    for (const frames of tracks) {
      // Hold the first and last (transparent) samples outside the flight.
      if (frames[0].offset > 0) frames.unshift({ ...frames[0], offset: 0 });
      if (frames.at(-1).offset < 1) frames.push({ ...frames.at(-1), offset: 1 });
      light(scenery, 'ob-spark', frames, { duration, easing: 'ease-in-out' });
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
  return { stop, guide, retarget };
}
