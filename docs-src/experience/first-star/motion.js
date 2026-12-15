'use strict';
const q = (s) => document.querySelector(s);
const [draft, send, save, star, seal, writing, heaven, sky, night, sheet, left, dust, stars] = [
  '#draft',
  '#send',
  '#save',
  '#star',
  '#seal',
  '#writing',
  '#heaven',
  '.beyond',
  '.night',
  '.page',
  '.invitation',
  '#dust',
  '#stars',
].map(q);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const current = () => document.body.dataset.scene;
const ctx = dust.getContext('2d'), field = stars.getContext('2d');
const turn = Math.PI * 2;
const clamp = (x) => Math.min(1, Math.max(0, x));
const ramp = (t, a, b) => clamp((t - a) / (b - a));
const smooth = (x) => x * x * (3 - 2 * x);
const mix = (a, b, t) => a + (b - a) * t;
const lerp = (a, b, t) => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t) });
const curve = (a, b, c, d, t) =>
  lerp(lerp(lerp(a, b, t), lerp(b, c, t), t), lerp(lerp(b, c, t), lerp(c, d, t), t), t);
const center = (el) => {
  const r = el.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
};
let seed = 63876;
const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const galaxy = Array.from(
  { length: 740 },
  () => ({ x: rand(), y: rand(), size: rand() ** 5, depth: rand(), phase: rand() * turn }),
);
const sparks = Array.from(
  { length: 112 },
  () => ({ time: rand(), phase: turn * rand(), spread: rand() ** 2, scale: rand(), curl: rand() * 2 - 1 }),
);
let w = 0, h = 0, flight = null, tick = 0;
function prepare() {
  w = innerWidth;
  h = innerHeight;
  const dpr = Math.min(devicePixelRatio, 1.8);
  for (const c of [field, ctx]) {
    c.canvas.width = Math.round(w * dpr);
    c.canvas.height = Math.round(h * dpr);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
}
function dot(c, x, y, r, color, alpha = 1) {
  c.globalAlpha = clamp(alpha);
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, turn);
  c.fill();
}
function glow(c, x, y, r, alpha = 1, tone = '255,184,80') {
  c.globalAlpha = clamp(alpha);
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, 'rgba(255,249,217,.96)');
  g.addColorStop(.12, 'rgba(' + tone + ',.75)');
  g.addColorStop(.46, 'rgba(' + tone + ',.16)');
  g.addColorStop(1, 'rgba(' + tone + ',0)');
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}
function twinkle(c, x, y, r, a) {
  c.globalAlpha = a;
  c.fillStyle = '#fffbda';
  c.beginPath();
  for (let j = 0; j < 8; j++) {
    const theta = turn * j / 8;
    const rad = r * (j % 2 ? .13 : 1);
    c.lineTo(x + Math.cos(theta) * rad * .77, y + Math.sin(theta) * rad);
  }
  c.fill();
}
const constellations = {
  sea: [
    [[0, 0], [-.13, -.09], [-.24, -.115], [-.32, -.05], [-.4, -.01], [-.49, -.07]],
    [[0, 0], [.12, .07], [.23, .045], [.34, -.065], [.435, -.084], [.51, -.04]],
    [[.23, .045], [.35, .035], [.45, .07]],
    [[0, 0], [-.125, .05], [-.26, .025]],
  ],
  forest: [
    [[0, 0], [-.12, -.095], [-.18, -.21], [-.235, -.095], [-.32, -.05], [-.41, -.14], [-.51, .012]],
    [[0, 0], [.15, -.12], [.21, -.062], [.31, -.18], [.45, -.04], [.51, -.08]],
    [[0, 0], [.18, .08], [.25, .04]],
    [[0, 0], [-.13, .08], [-.21, .04]],
  ],
  door: [
    [[0, 0], [-.17, -.05], [-.29, -.16], [-.42, -.07], [-.5, -.13]],
    [[0, 0], [.15, -.11], [.28, -.09], [.39, -.21], [.51, -.14]],
    [[.15, -.11], [.24, .025], [.39, .06]],
    [[0, 0], [-.18, .08], [-.29, .05]],
  ],
};
function constellate(t, anchor) {
  const shape = constellations[document.body.dataset.path];
  const unit = Math.min(w * .85, h * 1.42);
  const rise = Math.min(h * .98, Math.max(unit, w < 580 ? h * .82 : unit));
  for (const chain of shape) {
    let prev = null;
    for (const [i, [rx, ry]] of chain.entries()) {
      const next = { x: anchor.x + rx * unit, y: anchor.y + ry * rise };
      if (prev) {
        const k = clamp(t * chain.length - i + 1);
        if (!k) break;
        const to = lerp(prev, next, k);
        field.globalAlpha = .54 * k;
        field.strokeStyle = '#edc795';
        field.lineWidth = .85;
        field.beginPath();
        field.moveTo(prev.x, prev.y);
        field.lineTo(to.x, to.y);
        field.stroke();
        glow(field, to.x, to.y, (k < 1 ? 15 : 11) * (i % 2 ? .8 : 1), .85);
        if (k === 1 && i % 2 === 0) twinkle(field, to.x, to.y, 5, .95);
        dot(field, to.x, to.y, 1.9, '#fffae5', 1);
      }
      prev = next;
    }
  }
}
function paintSky(zoom, links, anchor) {
  field.clearRect(0, 0, w, h);
  const n = w > 720 ? galaxy.length : 350;
  for (let i = 0; i < n; i++) {
    const s = galaxy[i];
    const z = 1 / (1 - s.depth * .5 * zoom);
    const x = w * (.5 + (s.x - .5) * z), y = h * (.4 + (s.y - .4) * z);
    if (x < 0 || x > w || y < 0 || y > h) continue;
    const a = (.32 + .62 * s.size) * clamp((.88 - y / h) * 2.1) * (.5 + zoom * .48);
    const r = .36 + s.size * z * .98;
    if (s.size > .95) glow(field, x, y, 10 * r, a * .54, i % 2 ? '242,181,125' : '173,180,255');
    dot(field, x, y, r, i % 3 ? '#fff5d5' : '#c6defd', a);
  }
  if (links > 0) constellate(links, anchor);
  field.globalAlpha = 1;
}
// The mirror has the exact wrapping, font metrics and scroll position of the page.
function endOfInk() {
  const r = draft.getBoundingClientRect();
  const mirror = document.createElement('div');
  const computed = getComputedStyle(draft);
  Object.assign(mirror.style, {
    position: 'fixed',
    visibility: 'hidden',
    left: r.left + 'px',
    top: r.top + 'px',
    width: draft.clientWidth + 'px',
    padding: computed.padding,
    font: computed.font,
    lineHeight: computed.lineHeight,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'break-word',
    wordBreak: computed.wordBreak,
  });
  mirror.textContent = draft.value;
  const mark = document.createElement('span');
  mark.textContent = '\u200b';
  mirror.append(mark);
  document.body.append(mirror);
  const last = center(mark);
  mirror.remove();
  return {
    x: Math.min(r.right - 3, last.x),
    y: Math.min(r.bottom - 5, Math.max(r.top + 4, last.y - draft.scrollTop)),
  };
}
function sync() {
  const empty = !draft.value.trim();
  send.disabled = save.disabled = empty;
}
draft.addEventListener('input', sync);
save.addEventListener('click', () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([draft.value], { type: 'text/plain;charset=utf-8' }));
  link.download = 'Noctalia.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 4000);
});
function position(p, { ink, stamp, anchor }) {
  const s = Math.min(w, h);
  if (p < .31) {
    const u = smooth(p / .31);
    return curve(
      ink,
      { x: ink.x + s * .095, y: ink.y - s * .035 },
      { x: stamp.x + s * .085, y: stamp.y - s * .11 },
      stamp,
      u,
    );
  }
  const t = smooth(ramp(p, .365, .81));
  const span = Math.min(.235 * w, .315 * h);
  return curve(
    stamp,
    { x: stamp.x + span, y: stamp.y - .25 * h },
    { x: anchor.x - span * 1.42, y: anchor.y + .06 * h },
    anchor,
    t,
  );
}
function drawFlight(p, f) {
  const { anchor, stamp } = f;
  const escape = smooth(ramp(p, .34, .81));
  const come = smooth(ramp(p, .69, .88));
  const retreat = smooth(ramp(p, .32, .71));
  const fade = smooth(ramp(p, .05, .38));
  const caption = smooth(ramp(p, .74, 1));
  sky.style.opacity = escape;
  night.style.opacity = 1 - escape;
  night.style.transform = 'scale(' + (1 + .11 * escape) + ')';
  sky.style.transform = 'scale(' + (1 + .16 * (1 - escape)) + ')';
  sheet.style.transform = 'translate3d(0,' + retreat * 19 + '%,' + (-retreat * 410) + 'px) rotateX(' +
    retreat * 28 + 'deg) rotateY(' + -retreat * 9 + 'deg)';
  sheet.style.opacity = 1 - retreat;
  left.style.opacity = 1 - fade;
  left.style.transform = 'translate3d(0,' + (-14 * fade) + 'px,0)';
  heaven.style.visibility = 'visible';
  heaven.style.opacity = 1;
  star.style.opacity = come;
  star.style.transform = 'scale(' + (.53 + .47 * come + .22 * Math.sin(come * Math.PI)) + ')';
  const copy = q('.caption');
  copy.style.opacity = caption;
  copy.style.transform = 'translateY(' + ((1 - caption) * 18) + 'px)';
  paintSky(escape, smooth(ramp(p, .77, 1)), anchor);
  ctx.clearRect(0, 0, w, h);
  const core = position(p, f);
  const flare = Math.sin(Math.PI * ramp(p, .25, .49));
  // The wax yields where the spark lands. Use the flight clock so a pause freezes both.
  if (auto()) signet.style.scale = String(1 - .095 * flare ** 3);
  const lit = clamp(Math.min(p / .065, (1 - p) / .17));
  const size = Math.min(w, h) * .07;
  const sign = f.up ? 1 : -1;
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 3; i >= 0; i--) {
    ctx.beginPath();
    for (let n = 0; n < 48; n++) {
      const k = n / 47, point = position(clamp(p - sign * k * .087), f);
      const theta = k * 6.28 + i * 2.1 + p * turn;
      const x = point.x + k * Math.cos(theta) * i * 1.8, y = point.y + k * Math.sin(theta) * i * 1.5;
      n ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.globalAlpha = lit * (i ? .19 : .84);
    ctx.strokeStyle = '#ffc15f';
    ctx.lineWidth = i ? .6 : 1.55;
    ctx.stroke();
  }
  for (const s of sparks) {
    const k = (s.time + p * sign * 3 + 5) % 1;
    const pt = position(clamp(p - sign * k * .15), f);
    const radius = k * size * (.15 + s.spread);
    const a = s.phase + p * s.curl * turn * 1.5;
    const x = pt.x + radius * Math.cos(a), y = pt.y + radius * Math.sin(a) - k * k * 22;
    dot(ctx, x, y, .35 + s.scale * 1.25, '#ffc471', (1 - k) * lit);
  }
  glow(ctx, core.x, core.y, 42 + flare * 50, .85 * lit);
  twinkle(ctx, core.x, core.y, lit * (11 + flare * 11), lit);
  for (const [start, point] of [[.28, stamp], [.74, anchor]]) {
    const u = ramp(p, start, start + .24);
    if (u === 0 || u === 1) continue;
    const r = 1 - (1 - u) ** 3;
    ctx.globalAlpha = (1 - u) * .74;
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#ffd994';
    ctx.beginPath();
    ctx.arc(point.x, point.y, (start > .5 ? size * 3 : size * 1.5) * r, 0, turn);
    ctx.stroke();
    for (const s of sparks) {
      const radius = size * r * (.6 + s.spread) * (start > .5 ? 2.45 : 1.13);
      const theta = s.phase + s.curl * r * .55;
      dot(
        ctx,
        point.x + Math.cos(theta) * radius,
        point.y + Math.sin(theta) * radius,
        s.scale * 1.6 + .3,
        '#ffcc7b',
        (1 - u) * .8,
      );
    }
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
}
