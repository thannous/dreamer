const duration = 820;

const opening = { duration: 680, easing: 'cubic-bezier(.36,.06,.24,1)', fill: 'both' };

// The bezel and its circular window share a transform. A separate clip-path
// can lag behind a composited ring by a frame. Cancel the scale on the view
// inside it, so the painting has its own, gentler camera movement.
function aperture(dialog, lens, x, y, focus) {
  const surface = document.createElement('div');
  surface.className = 'ob-passage';
  surface.setAttribute('aria-hidden', 'true');
  const radius = Math.ceil(Math.hypot(innerWidth, innerHeight) / 2) + 2;
  surface.style.setProperty('--ob-radius', radius + 'px');
  surface.style.setProperty('--ob-pivot', `${x}px ${y}px`);
  surface.style.setProperty('--ob-focus', focus);
  const rim = lens.cloneNode(true);
  rim.style.transform = `scale(${radius / 150})`;
  const circle = document.createElement('div');
  circle.className = 'ob-aperture';
  const view = document.createElement('div');
  view.className = 'ob-view';
  circle.append(view);
  surface.append(circle, rim);
  dialog.append(surface);

  // Sample once, more closely at the start where the reciprocal is steep.
  const start = .06;
  const inverse = Array.from({ length: 33 }, (_, i) => {
    const scale = start ** (1 - i / 32);
    return { offset: (scale - start) / (1 - start), transform: `scale(${1 / scale})` };
  });
  const animations = [
    surface.animate([{ transform: `scale(${start})` }, { transform: 'scale(1)' }], opening),
    surface.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 110, fill: 'both' }),
    view.animate(inverse, opening),
    rim.animate([{ opacity: 1 }, { opacity: .8, offset: .62 }, { opacity: 0 }], opening),
  ];
  return { surface, view, animations };
}

export function passage(dialog, map, lens, reduced, readFromStart) {
  const scenery = map.querySelector('.ob-scenery');
  const available = () => !reduced.matches && !navigator.connection?.saveData && !!map.animate;
  let scene;
  let flight;
  function prepare(panel) {
    if (!available() || scene?.panel === panel) return;
    // Inert until a place opens. The browser selects just one candidate per
    // link and handles width, pixel ratio and orientation changes itself.
    const covers = new Map();
    for (const template of panel.querySelectorAll('template[data-cover]')) {
      const picture = document.importNode(template.content, true).querySelector('picture');
      if (picture) covers.set(template.closest('a'), picture);
    }
    const foreground = new Image();
    foreground.alt = '';
    foreground.decoding = 'async';
    foreground.fetchPriority = 'low';
    foreground.src = panel.dataset.layer;
    scene = { panel, covers, foreground };
  }

  function cancel() {
    if (!flight) return false;
    clearTimeout(flight.timer);
    for (const animation of flight.animations) animation.cancel();
    flight.surface.remove();
    dialog.classList.remove('ob-entering');
    scenery.style.removeProperty('transform-origin');
    flight = null;
    return true;
  }

  function enter(event, link) {
    if (flight) {
      event.preventDefault();
      return;
    }
    if (!available() || map.dataset.view !== 'map' || link.origin !== location.origin ||
        link.target || link.hasAttribute('download')) return;
    prepare(link.closest('.ob-shelf'));
    const { covers, foreground } = scene;
    const picture = covers.get(link);
    const painting = picture?.querySelector('img');
    // Leave the native link in charge when the painting isn't ready.
    if (!painting?.naturalWidth || !painting.complete) return;
    const pin = map.querySelector('.ob-place[aria-pressed="true"] .ob-pin').getBoundingClientRect();
    const x = pin.left + pin.width / 2;
    const y = pin.top + pin.height / 2;
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return;
    event.preventDefault();
    const box = scenery.getBoundingClientRect();
    scenery.style.transformOrigin = `${x - box.left}px ${y - box.top}px`;
    const focus = link.hash === '#article' ? '72% 45%' : '50% 50%';
    const { surface, view, animations } = aperture(dialog, lens, x, y, focus);
    view.append(picture);
    if (foreground.naturalWidth) view.append(foreground);
    dialog.classList.add('ob-entering');

    const dolly = `translate3d(${innerWidth / 2 - x}px,${innerHeight / 2 - y}px,0) scale(2.45)`;
    const travel = { duration, fill: 'both' };
    // The last frame is full-bleed at 1:1, the starting point of arrival.js.
    const camera = painting.animate([{ transform: 'scale(1.1)' }, { transform: 'scale(1)' }], travel);
    animations.push(camera, scenery.animate([{ transform: 'none' }, { transform: dolly }], opening));
    if (foreground.isConnected) animations.push(foreground.animate([
      { opacity: 0, transform: 'scale(.84) rotate(-4deg)' },
      { opacity: 1, offset: .48 },
      { opacity: 0, transform: 'scale(1.65) rotate(3deg)' },
    ], travel));

    function navigate() {
      if (flight?.surface !== surface || flight.leaving) return;
      flight.leaving = true;
      clearTimeout(flight.timer);
      if (link.hash === '#article') {
        cancel();
        readFromStart();
        document.dispatchEvent(new Event('ob:reading'));
        return;
      }
      try {
        sessionStorage.setItem('noctalia:atlas-entry', JSON.stringify([link.pathname, Date.now()]));
      } catch { /* Private browsing can disable storage. The link still works. */ }
      // Restore the controls if the user stops a slow navigation.
      flight.timer = setTimeout(cancel, 2500);
      location.assign(link.href);
    }
    flight = { surface, animations, navigate, timer: setTimeout(navigate, duration + 180) };
    camera.onfinish = navigate;
  }

  window.addEventListener('pagehide', cancel);
  reduced.addEventListener('change', () => { if (reduced.matches) flight?.navigate(); });
  return { prepare, enter, cancel };
}
