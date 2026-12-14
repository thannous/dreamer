// Pin both paintings to the same viewport and open the brass ring exactly
// where the dome's waypoint was drawn. No scroll interception or idle ticker.
const ease = n => n * n * (3 - 2 * n);
const portion = (p, start, end) => ease(Math.max(0, Math.min(1, (p - start) / (end - start))));

export function createCamera(atlas, map, article) {
  const scenery = map.querySelector('.ob-scenery');
  const places = map.querySelector('.ob-places');
  const light = map.querySelector('.ob-light');
  const preview = map.querySelector('.ob-preview');
  const tools = map.querySelector('.ob-tools');
  const room = atlas.querySelector('.ob-room picture');
  const stars = atlas.querySelector('.ob-starlight');
  const interior = atlas.querySelector('.ob-interior');
  const lens = atlas.querySelector('.ob-lens');
  const guide = article.querySelector('.ob-guide');
  const lead = article.querySelector('.ob-intro');
  let originX, originY, dx, dy, radius;
  let magnification, pan;
  let previous;

  function measure() {
    const [x, y] = getComputedStyle(scenery).transformOrigin.split(' ').map(parseFloat);
    originX = x + scenery.offsetLeft;
    originY = y + scenery.offsetTop;
    dx = map.clientWidth / 2 - originX;
    dy = map.clientHeight / 2 - originY;
    radius = Math.hypot(map.clientWidth, map.clientHeight) / 2 + 1;
    // On phones the telescope becomes a shorter masthead. Magnify from its
    // top edge during the crossing, so the lens always frames the telescope.
    const short = room.offsetHeight < map.clientHeight;
    magnification = short ? 0.44 * map.clientHeight / room.offsetHeight : 0.56;
    pan = short ? (0.5 - (1 - 0.25 * Math.max(1, 1.777 * room.offsetHeight / room.offsetWidth))) * 100 : -28;
    room.style.transformOrigin = short ? `${50 - pan}% top` : '';
    previous = undefined;
  }

  function paint(p) {
    if (previous === p) return;
    previous = p;
    const entry = portion(p, 0, 0.63);
    const inside = portion(p, 0.16, 0.68);
    const fade = 1 - portion(p, 0.01, 0.22);
    const reveal = portion(p, 0.58, 0.73);
    const x = originX + dx * entry;
    const y = originY + dy * entry;
    const r = radius * inside * (0.35 + 0.65 * inside);

    preview.style.opacity = tools.style.opacity = places.style.opacity = fade;
    map.inert = fade < 0.2;
    map.style.visibility = inside === 1 ? 'hidden' : '';
    scenery.style.transform = `translate3d(${dx * entry}px, ${dy * entry}px, 0) scale(${1 + 1.65 * entry})`;
    light.style.opacity = Math.sin(Math.PI * portion(p, 0.05, 0.54));
    interior.style.opacity = portion(p, 0.19, 0.31);
    interior.style.clipPath = inside === 1 ? '' : `circle(${r}px at ${x}px ${y}px)`;
    lens.style.opacity = portion(p, 0.15, 0.22) * (1 - portion(p, 0.52, 0.68));
    lens.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${r / 150}) rotate(${entry * 45}deg)`;
    const focus = 1 - portion(p, 0.33, 1);
    room.style.transform = `translate3d(${pan * focus}%,0,0) scale(${1 + magnification * focus})`;
    stars.style.opacity = Math.sin(Math.PI * portion(p, 0.45, 1));
    lead.style.opacity = guide.style.opacity = reveal;
    lead.style.pointerEvents = guide.style.pointerEvents = reveal === 0 ? 'none' : '';
  }

  function reset() {
    for (const node of [map, places, preview, tools, room, light, scenery, stars, interior, lens, lead, guide]) {
      node.removeAttribute('style');
    }
    map.inert = false;
  }

  return { measure, paint, reset };
}
