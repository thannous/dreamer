// The renderer has no clock of its own. A given page, size and time always
// produce the same frame, including after a pause or a change of orientation.
const { sin, cos, PI, min, max } = Math;
const tau = PI * 2;
const gold = '#ffdeb2';
const opal = '#d2cafa';
const pearl = '#fff6df';
const stars = [[-164, 42], [-115, -54], [-35, -25], [2, -106], [83, -61],
  [52, 4], [151, 26], [90, 95], [-14, 78]];
const bookStars = [[318, 287], [338, 243], [383, 242], [421, 192], [388, 165],
  [329, 213], [336, 140], [275, 120], [297, 85], [252, 60]];
const stones = [[1262, 806, 110], [1085, 930, 170], [885, 968, 120]];

// Two soft brushes shared by all canvases. No gradients or shadows per mote.
let brushes;
function makeBrushes() {
  const sheet = document.createElement('canvas');
  sheet.width = 128;
  sheet.height = 64;
  const ctx = sheet.getContext('2d');
  if (!ctx) return null;
  [gold, opal].forEach((color, i) => {
    const x = 32 + i * 64;
    const glow = ctx.createRadialGradient(x, 32, 0, x, 32, 32);
    glow.addColorStop(0, pearl);
    glow.addColorStop(.13, color + 'c0');
    glow.addColorStop(.39, color + '40');
    glow.addColorStop(1, color + '00');
    ctx.fillStyle = glow;
    ctx.fillRect(i * 64, 0, 64, 64);
  });
  return sheet;
}

function glow(ctx, x, y, radius, alpha, cool = false) {
  ctx.globalAlpha = alpha;
  ctx.drawImage(brushes, cool ? 64 : 0, 0, 64, 64, x - radius, y - radius, radius * 2, radius * 2);
}

function star(ctx, x, y, r, alpha) {
  glow(ctx, x, y, r * 3, alpha * .6);
  ctx.fillStyle = pearl;
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.moveTo(x, y - r * 1.4);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r * 1.4);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r * 1.4);
  ctx.fill();
}

// Fins and tail echo the wave travelling down the spine, with a phase lag.
function fish(ctx, points, t, x, y, size, cool) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-.27 + .06 * sin(t * .35));
  ctx.scale(size, size);
  ctx.strokeStyle = cool ? opal : gold;
  const tail = 14 * sin(t);
  const tip = 26 * sin(t - 1.45);
  glow(ctx, 10, 0, 86, .21, cool);
  for (let j = -8; j <= 8; j++) {
    const k = j / 8;
    const edge = Math.abs(k);
    ctx.beginPath();
    ctx.moveTo(89, 0);
    ctx.bezierCurveTo(69, 45 * k, 1, 18 * k, -68, tail + 2 * k);
    ctx.bezierCurveTo(-95, tail, -117, tip + k * 12, -136 - 29 * edge, tip + 40 * k);
    ctx.lineWidth = edge === 1 ? 1.6 : 1;
    ctx.globalAlpha = edge === 1 ? .9 : .31;
    ctx.stroke();
  }
  for (const sign of [-1, 1]) {
    for (let j = 0; j < 8; j++) {
      ctx.beginPath();
      ctx.moveTo(37 - j * 6, sign * (23 - j));
      ctx.quadraticCurveTo(-9, sign * (61 - j * 5), -53, sign * (29 - j * 3 + 5 * sin(t)));
      ctx.stroke();
    }
  }
  for (let i = 0; i < (size === 1 ? 112 : 66); i++) {
    const { a, b, c } = points[i];
    const u = 1 - a;
    // Sample the same cubic as the body so the luminous scales stay inside.
    const px = 89 * u ** 3 + 207 * a * u * u + 3 * a * a * u - 68 * a ** 3;
    const py = a ** 3 * tail + (2 * b - 1) * a * (135 * u * u + 54 * u * a + 2 * a * a);
    glow(ctx, px, py, 1.5 + 5 * c, .85, cool);
    const f = (a + t * .046) % 1;
    glow(ctx, -75 - 233 * f, tail * (1 - f) + (b - .5) * (43 + 54 * f)
      + 28 * f * sin(4 * f - t * .36), 2 + 5 * c, (1 - f) * .79, cool);
  }
  star(ctx, 66, -4, 4, 1);
  ctx.restore();
}

function ocean(ctx, points, t) {
  const x = 35 + 23 * sin(t * .52);
  const y = -29 + 17 * cos(t * .49);
  fish(ctx, points, 1.6 * t, x, y, 1, false);
  fish(ctx, points, 2 * t + 1, x - 99, y + 83 + 10 * sin(.7 * t), .55, true);
  fish(ctx, points, 1.73 * t + 2, x + 91, y + 53 - 12 * sin(.5 * t), .37, false);
}

function forest(ctx, points, t, lantern = false) {
  const [x0, y0] = lantern ? [1418, 706] : [194, 139];
  if (lantern) glow(ctx, 1340, 192, 150, .15 + .09 * sin(t * tau / 9));
  glow(ctx, x0, y0, lantern ? 120 : 58, .42 + .24 * cos(t * tau / 2.6));
  for (const { a, b, c } of points) {
    const f = (a + t * .038) % 1;
    const x = x0 - (lantern ? 670 : 422) * f + 32 * sin(14 * f) + 71 * sin(t * .45 + b * tau) * f;
    const y = y0 - (lantern ? 448 : 215) * sin(f * PI * .85) - 53 * f + 30 * cos(10 * f + t * .45) + 55 * (b - .5);
    const alpha = sin(PI * f) * (.63 + .36 * sin(t * 1.5 + c * tau));
    glow(ctx, x, y, 3 + 11 * c, alpha);
    if (c > .89) glow(ctx, x, y, 23, alpha * .4);
  }
}

function book(ctx, points, t, journal = false) {
  const path = journal ? bookStars : stars;
  const spread = journal ? 0 : 1;
  const phase = t / 8 % 1;
  ctx.strokeStyle = gold;
  ctx.lineWidth = 1.2;
  const cycle = phase * (path.length + 3);
  const fade = min(1, cycle, path.length + 3 - cycle);
  path.forEach(([u, v], i) => {
    if (i > cycle) return;
    const x = u + spread * 36 * (points[i].a - .5);
    const y = v + spread * 46 * (points[i].b - .5);
    const f = min(1, cycle - i);
    if (i < path.length - 1) {
      const [a, b] = path[i + 1];
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + f * (a + spread * 36 * (points[i + 1].a - .5) - x), y + f * (b + spread * 46 * (points[i + 1].b - .5) - y));
      ctx.globalAlpha = .57 * fade;
      ctx.stroke();
    }
    star(ctx, x, y, 5 + 9 * sin(PI * f), .96 * fade);
  });
  if (journal) {
    glow(ctx, 310, 312, 124, .29 + .11 * sin(t * .7));
    ctx.translate(315, 151);
  }
  for (const { a, b, c } of points) {
    const f = (a + t * .054) % 1;
    glow(ctx, 223 * f * sin(f * 7 + b * tau), 143 - 308 * f, 2 + c * 6, sin(PI * f) * .8, b < .4);
  }
}

function moonlight(ctx, points, t) {
  glow(ctx, 1356, 190, 130, .18 + .07 * sin(t * tau / 8));
  ctx.fillStyle = pearl;
  for (const { a, b, c } of points) {
    const x = 1342 + (b - .5) * (.3 + a) * 112;
    ctx.globalAlpha = sin(c * 15 + t * (.7 + b)) ** 6 * .78;
    ctx.fillRect(x, 600 + 230 * a + 1.6 * sin(32 * c + t * 2), 3 + 12 * a, 1.3);
  }
  ctx.strokeStyle = gold;
  ctx.lineWidth = 1.5;
  for (const [x, y, radius] of stones) {
    const f = (t * .21 + x * .333) % 1;
    ctx.globalAlpha = .58 * (1 - f);
    ctx.beginPath();
    ctx.ellipse(x, y, radius * f, radius * f * .11, 0, 0, tau);
    ctx.stroke();
  }
}

function sky(ctx, points, t) {
  ctx.fillStyle = pearl;
  for (let i = 0; i < 7; i++) {
    const { a, b } = points[i];
    const f = (t / 14 + 1 - i * .048) % 1;
    const x = -269 + f * 540;
    const y = 95 - 179 * f + 34 * sin(tau * f) + (i % 2 ? -1 : 1) * i * 10 + a * 16;
    const size = 22 - i * 2;
    const lift = .36 + .66 * sin(t * 4.5 + b * tau);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-.18 + .19 * cos(f * tau));
    ctx.scale(size, size);
    ctx.globalAlpha = sin(f * PI) * .92;
    ctx.beginPath();
    ctx.moveTo(-1, -lift);
    ctx.quadraticCurveTo(-.5, -.11 - lift * .67, -.07, -.05);
    ctx.quadraticCurveTo(.04, -.2, .26, -.06);
    ctx.quadraticCurveTo(.54, -.28 - lift * .56, 1, -.15 - lift * .9);
    ctx.quadraticCurveTo(.65, -.01 - lift * .53, .25, .08);
    ctx.lineTo(-.38, .4);
    ctx.lineTo(-.26, .17);
    ctx.lineTo(-.48, .17);
    ctx.lineTo(-.17, .03);
    ctx.quadraticCurveTo(-.6, -.09 - lift * .25, -1, -lift);
    ctx.fill();
    ctx.restore();
  }
}

function ember(ctx, points, t) {
  glow(ctx, 15, 127, 110, .32 + .07 * sin(t * 1.4));
  for (const { a, b, c } of points) {
    const f = (a + t * (.065 + c * .045)) % 1;
    const x = 15 + (b - .5) * (86 + 320 * f) + 68 * f * sin(8 * f + t * .72);
    const y = 127 - (245 + c * 62) * f;
    const alpha = (.74 + .25 * cos(a * 31 + t * 2)) * sin(f * PI);
    glow(ctx, x, y, 3 + 9 * c, alpha);
    if (c > .8) glow(ctx, x + 1, y + 5, 6, alpha * .54);
  }
}

function night(ctx, points, t) {
  for (let i = 0; i < 3; i++) {
    const { a, b } = points[i];
    const f = ((t / 12 + i / 3) % 1) * 3.8;
    if (f >= 1) continue;
    const x = 174 + a * 58 - f * 472;
    const y = -145 + b * 76 + 165 * f;
    const alpha = sin(f * PI);
    ctx.strokeStyle = i === 1 ? opal : gold;
    for (let j = 0; j < 32; j++) {
      const k = 1 - j / 32;
      ctx.globalAlpha = k * k * alpha;
      ctx.lineWidth = 1.9 * k;
      ctx.beginPath();
      ctx.moveTo(x + j * 4, y - j * 1.4);
      ctx.lineTo(x + j * 4 + 4, y - j * 1.4 - 1.4);
      ctx.stroke();
    }
    star(ctx, x, y, 7, alpha);
  }
}

function petals(ctx, points, t) {
  for (let i = 0; i < 21; i++) {
    const { a, b, c } = points[i];
    const f = (a + t * (.043 + .038 * c)) % 1;
    const angle = f * tau + b * 7 + t * .7;
    const x = (b - .5) * 365 + 81 * f + 44 * cos(angle);
    const y = 322 * f - 161 + 13 * sin(angle);
    const size = 4 + 8 * c;
    glow(ctx, x, y, 2 * size, .24 * sin(f * PI), i % 2);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(size, size * (.22 + .7 * Math.abs(cos(angle * 1.37))));
    ctx.globalAlpha = sin(f * PI) * .76;
    ctx.fillStyle = i % 2 ? opal : gold;
    ctx.beginPath();
    ctx.moveTo(-1, 0);
    ctx.bezierCurveTo(-.2, -.24, .69, -1.2, 1, -.15);
    ctx.bezierCurveTo(.57, .81, 0, .38, -1, 0);
    ctx.fill();
    ctx.restore();
  }
}

function water(ctx, points, t) {
  ctx.strokeStyle = gold;
  ctx.fillStyle = pearl;
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 4; i++) {
    const { a, b } = points[i];
    const f = (t / 5 + i * .25) % 1;
    const x = 292 * (a - .5);
    const y = 185 * (b - .5);
    star(ctx, x, y, 11 * (1 - f), (1 - f) ** 3);
    for (let ring = 0; ring < 3; ring++) {
      const r = (106 - 19 * ring) * f;
      ctx.globalAlpha = (1 - f) * .66;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * .17, 0, 0, tau);
      ctx.stroke();
    }
  }
  for (const { a, b, c } of points) {
    const x = (a - .5) * (82 + b * 257) + 29 * sin(5 * b + t * .4);
    const y = b * 249 - 117 + 3 * sin(45 * a + t * 1.2);
    const glint = sin(c * 15 + t * (.6 + a)) ** 6;
    glow(ctx, x, y, 8, glint * .43);
    ctx.globalAlpha = glint * .81;
    ctx.fillRect(x, y, 3 + 12 * b, 1.25);
  }
}

const motifs = { ocean, forest, book, sky, ember, night, petals, water };

export function createPainter(canvas, motif, seed) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  brushes ??= makeBrushes();
  if (!brushes) return () => {};
  const paint = Object.prototype.hasOwnProperty.call(motifs, motif) ? motifs[motif] : night;
  let state = seed >>> 0;
  const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
  const points = Array.from({ length: 112 }, () => ({ a: random(), b: random(), c: random() }));
  const offset = random() * 12;

  return (width, height, seconds, frame) => {
    if (!(width > 0 && height > 0)) return;
    const ratio = min(2, window.devicePixelRatio || 1, 1600 / max(width, height));
    const w = max(1, Math.round(width * ratio));
    const h = max(1, Math.round(height * ratio));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.clearRect(0, 0, w, h);
    const portrait = width <= 700 || width <= height * 1.1;
    const scale = portrait ? min(width / 610, height / 790) : min(width / 1180, height / 640);
    const t = seconds + offset;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.scale(w / width, h / height);
    const anchor = motif === 'water' ? .56 : portrait && !frame ? .31 : .42;
    ctx.translate(width * (portrait ? .5 : .73), height * anchor);
    ctx.scale(scale, scale);
    for (let i = 0; i < 48; i++) {
      const { a, b, c } = points[i];
      const x = (a - .5) * 540;
      const y = (b - .5) * 326;
      const pulse = .46 + .36 * sin(t * .86 + i);
      if (i % 11 === 0) star(ctx, x, y, 3 + pulse * 3, pulse);
      else glow(ctx, x, y, 2.7 + 4.1 * c, pulse, c < .4);
    }
    if (!frame || motif === 'ocean') paint(ctx, points, t);
    ctx.restore();
    if (frame) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.scale(w / width, h / height);
      ctx.translate(frame.x, frame.y);
      ctx.scale(frame.scale, frame.scale);
      (motif === 'ocean' ? moonlight : paint)(ctx, points, t, true);
      ctx.restore();
    }
  };
}
