// Two interiors share a sky and a palette. All movement depends on the film
// clock (seconds), so seeking, replay and the still posters use the same frame.
type Paint = string | CanvasGradient;
const ink = '#0b0c21';
const gold = '#ffdc9e';
const { sin, cos, PI } = Math;
const noise = (i: number) => Math.abs(sin(i * 13.53) * 1537.28) % 1;
function ease(a: number, b: number, t: number) {
  const u = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
}

export function createInterior(canvas: HTMLCanvasElement, film: 'exam' | 'awakening') {
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas unavailable');
  const draw = film === 'exam' ? classroom : bedroom;
  const paint = brushes(ctx);
  return {
    resize() {
      const { clientWidth: w, clientHeight: h } = canvas;
      if (!w || !h) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 800 / Math.max(w, h));
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    },
    draw(ms: number) {
      const { width, height } = canvas;
      const scale = Math.max(width / 840, Math.min(width, height) / 640);
      ctx.setTransform(scale, 0, 0, scale, width / 2 - 320 * scale, height / 2 - 320 * scale);
      ctx.save();
      draw(paint, ms / 1000);
      ctx.restore();
      const shade = ctx.createRadialGradient(320, 310, 110, 320, 310, 465);
      shade.addColorStop(0, '#06081700');
      shade.addColorStop(1, '#060817cb');
      paint.rect(shade, -150, -40, 940, 720);
    },
    dispose() { canvas.width = canvas.height = 0; },
  };
}

function brushes(c: CanvasRenderingContext2D) {
  const rect = (fill: Paint, x: number, y: number, w: number, h: number, radius = 0) => {
    c.fillStyle = fill;
    if (!radius) return c.fillRect(x, y, w, h);
    c.beginPath();
    c.roundRect(x, y, w, h, radius);
    c.fill();
  };
  const gradient = (y: number, h: number, ...colors: string[]) => {
    const g = c.createLinearGradient(0, y, 0, y + h);
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
    return g;
  };
  const disk = (color: Paint, x: number, y: number, r: number) => {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, 2 * PI);
    c.fill();
  };
  const glow = (x: number, y: number, radius: number, color: string) => {
    const g = c.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, color);
    g.addColorStop(1, color.slice(0, 7) + '00');
    disk(g, x, y, radius);
  };
  const shape = (fill: Paint, ...xy: number[]) => {
    c.beginPath();
    for (let i = 0; i < xy.length; i += 2) c.lineTo(xy[i], xy[i + 1]);
    c.fillStyle = fill;
    c.fill();
  };
  const line = (color: Paint, width: number, ...xy: number[]) => {
    c.beginPath();
    for (let i = 0; i < xy.length; i += 2) c.lineTo(xy[i], xy[i + 1]);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  };
  return { c, rect, gradient, glow, disk, shape, line };
}
type Brushes = ReturnType<typeof brushes>;

// The skyline passes more slowly than the window frame.
function city({ c, rect, gradient, disk, glow }: Brushes, t: number, dawn: number) {
  rect(gradient(0, 345, '#101938', '#524374', '#bb758e', '#ffce92'), -200, -100, 1040, 900);
  c.save();
  c.globalAlpha = dawn;
  rect(gradient(0, 350, '#344877', '#d896a4', '#ffde9e'), -200, -100, 1040, 900);
  c.restore();
  for (let i = 1; i < 96; i++) {
    disk('#fff8e5a0', noise(i) * 860 - 110, noise(i + 124) * 270, 0.4 + noise(i * 4) * 1.1);
  }
  glow(218, 172, 146, '#ffcc9488');
  disk(gradient(133, 78, '#fff7d6', '#f9b793'), 218, 172, 39);
  for (let i = 1; i < 20; i++) {
    const x = 900 * noise(i) - 210 + t * (1 + noise(i) * 2);
    const y = 110 + 145 * noise(i + 30);
    c.save();
    c.translate(x, y);
    c.scale(1, 0.075);
    glow(0, 0, 118, '#ffdfca60');
    c.restore();
  }
  for (let layer = 0; layer < 3; layer++) {
    for (let i = 0; i < 33; i++) {
      const x = i * 32 - 190 - layer * t * 0.52;
      const y = 284 + layer * 52 - 62 * noise(i + 7 * layer);
      rect(['#925c80', '#583e6b', '#2b294e'][layer], x, y, 34, 210);
      if (i % 5 === 2) rect('#533e67', x + 11, y - 14, 2, 15);
      for (let j = 0; j < 6; j++) {
        if (noise(i * 3 + j + layer) > 0.57) rect('#ffe7a896', x + 6 + 11 * (j % 2), y + 6 + 9 * (j >> 1), 4, 4);
      }
    }
  }
}

function motes({ c, glow, disk }: Brushes, t: number, intensity: number) {
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (let i = 1; i <= 58; i++) {
    const depth = noise(i);
    const x = noise(i * 7) * 820 - 90 + sin(i + t * 0.39) * 25;
    const y = (noise(i * 3) * 740 + 740 - t * (3 + depth * 9)) % 740;
    c.globalAlpha = (0.35 + 0.3 * sin(t * 1.3 + i)) * intensity;
    if (depth > 0.6) glow(x, y, 14 * depth, '#ffac6380');
    disk(gold, x, y, 0.55 + depth);
  }
  c.restore();
}

// A dolly towards the clock, a slow blink, then the same room in morning light.
function bedroom(b: Brushes, t: number) {
  const { c, rect, gradient, glow, shape, line, disk } = b;
  const awake = ease(16.8, 17.8, t);
  const focus = ease(2, 10, t) - ease(16, 21, t);
  const zoom = 1 + 0.38 * focus;
  const wind = sin(t * 1.12) * 17 + sin(t * 1.8) * 4;
  city(b, t, awake);
  c.save();
  c.translate(320 + 13 * sin(t * 0.34), 320 - 74 * focus);
  c.scale(zoom, zoom);
  c.translate(-320, -320);
  rect(ink, -190, 360, 1060, 510);
  rect('#423350', -190, 364, 1060, 13);
  for (const x of [72, 313, 554]) {
    rect('#29203f', x, -50, 13, 420);
    rect('#f9c89d92', x + 13, -50, 2, 420);
  }
  rect('#231d3c', -180, 83, 970, 11);
  for (const side of [-1, 1]) {
    c.save();
    c.translate(320, 0);
    c.scale(side, 1);
    // Each fold is pulled at the top and billows independently below the tie.
    for (let i = 0; i < 9; i++) {
      const x = 116 + 27 * i;
      const billow = wind * (1 - i / 10);
      const cloth = c.createLinearGradient(x, 0, x + 46, 0);
      cloth.addColorStop(0, i ? '#503659da' : '#ffcaada0');
      cloth.addColorStop(0.38, '#392850c4');
      cloth.addColorStop(1, '#150f32df');
      c.fillStyle = cloth;
      c.beginPath();
      c.moveTo(x, -90);
      c.bezierCurveTo(x + 5, 128, x + 105 + billow, 210, x + 80, 286);
      c.quadraticCurveTo(x + 47 + billow, 382, x + 59 + billow, 444);
      c.lineTo(590, 470);
      c.lineTo(590, -90);
      c.fill();
    }
    c.restore();
  }
  glow(210, 260, 225, awake ? '#ffb057b0' : '#f8ae8555');
  // A brass reading lamp and a pool of light on the nightstand.
  rect(gradient(435, 165, '#a66357', '#56304b', ink), -180, 435, 940, 260);
  rect('#342039', -180, 532, 940, 200);
  rect('#996055', -180, 532, 940, 3);
  glow(527, 424, 145, '#ffad4b80');
  rect('#432332', 469, 453, 119, 12, 5);
  rect('#d58a52', 476, 450, 106, 6, 3);
  rect('#8b4e39', 524, 256, 10, 200);
  rect(gold, 524, 267, 2, 184);
  glow(530, 309, 150, '#ffb448ac');
  disk('#ffe8ad', 529, 304, 20);
  shape(gradient(200, 112, '#773949', '#ef9860', '#ffe0a0'), 483, 200, 576, 200, 615, 312, 444, 312);
  line('#643745', 3, 444, 312, 615, 312);
  // Twin hardbacks, under the clock.
  rect('#170f29', 180, 452, 275, 34, 6);
  rect('#c59076', 186, 457, 260, 16, 4);
  rect('#442440', 198, 432, 240, 25, 3);
  rect('#f2c495', 203, 437, 220, 14, 3);
  rect('#edb784', 201, 325, 220, 111, 17);
  rect(gradient(326, 109, '#623e52', '#191531'), 202, 327, 219, 109, 17);
  rect(ink, 209, 336, 205, 87, 12);
  glow(310, 378, 126, '#f69a5829');
  const numbers = t >= 17.15 ? '0712' : t >= 5.5 ? '0782' : '0711';
  c.shadowBlur = 7;
  c.shadowColor = '#ff9b53';
  for (let n = 0; n < 4; n++) {
    const x = 229 + 41 * n + (n >= 2 ? 12 : 0);
    const segments = { '0': 'abcdef', '1': 'bc', '2': 'abged', '7': 'abc', '8': 'abcdefg' };
    const lit = segments[numbers[n] as keyof typeof segments];
    for (const [i, [dx, dy, w, h]] of [[0, 0, 30, 4], [28, 4, 4, 22], [28, 30, 4, 22],
      [0, 52, 30, 4], [-2, 30, 4, 22], [-2, 4, 4, 22], [0, 26, 30, 4]].entries()) {
      if (lit.includes('abcdefg'[i])) rect('#ffd798', x + dx, 351 + dy, w, h, 2);
    }
  }
  disk(gold, 311, 368, 3);
  disk(gold, 311, 390, 3);
  c.shadowBlur = 0;
  // The edge of a folded duvet passes in front of the nightstand.
  for (let i = 0; i < 5; i++) {
    const y = 452 + i * 40 + sin(1.5 * t) * 2;
    c.fillStyle = gradient(y, 100, '#8d7798', '#393763', '#181730');
    c.beginPath();
    c.moveTo(-150, y);
    c.bezierCurveTo(150, y - 92, 176 + i * 67, y + 83, 850, y + 62);
    c.lineTo(850, 800);
    c.lineTo(-150, 800);
    c.fill();
  }
  c.restore();
  motes(b, t, 0.35 + ease(11, 13, t) * (1 - awake));
  // On recognising the dream, the points of light drift out of the dial.
  const lucid = ease(11.4, 13, t) - ease(15.5, 17.5, t);
  if (lucid > 0) {
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (let i = 1; i <= 42; i++) {
      const phase = (noise(i) + (t - 11) * 0.28) % 1;
      const angle = i * 2.4 + phase * 0.53;
      const x = 320 + cos(angle) * (135 + 285 * phase);
      const y = 345 + sin(angle) * (65 + 265 * phase);
      const r = 2 + noise(i * 8) * 9;
      c.globalAlpha = lucid * sin(phase * PI);
      glow(x, y, r * 1.9, '#fb9a517a');
      shape('#ffe7ba', x, y - r, x + 1, y - 1, x + r, y, x + 1, y + 1,
        x, y + r, x - 1, y + 1, x - r, y, x - 1, y - 1);
    }
    c.restore();
  }
  const blink = ease(16.1, 17, t) - ease(17.25, 18, t);
  c.globalAlpha = blink;
  rect(ink, -150, -30, 940, 720);
}

// A shared vanishing point keeps the desks in perspective as the camera
// advances. The blank exam papers meet to form the long conference table.
function classroom(b: Brushes, t: number) {
  const { c, rect, gradient, glow, line, disk, shape } = b;
  const office = ease(10, 14, t);
  const approach = ease(0, 9, t) - 0.55 * ease(14, 22, t);
  const drift = sin(t * 0.23) * 9;
  const zoom = 1 + approach * 0.13;
  city(b, t, office);
  c.translate(320 + drift, 310 - 18 * approach);
  c.scale(zoom, zoom);
  c.translate(-320, -310);
  rect(gradient(60, 282, '#221635', '#604163', '#c97c70'), 143, -90, 740, 449);
  rect(gradient(335, 310, '#442e49', '#865269', '#271630'), -160, 335, 1000, 440);
  for (let i = -6; i <= 6; i++) {
    line('#341e3b99', 2, 320 + 39 * i, 335, 320 + 190 * i, 690);
  }
  for (let i = 0; i < 4; i++) {
    const x = 143 - i * 98;
    rect(ink, x, -60, 13, 420);
    rect('#edb399', x - 2, 0, 2, 348);
  }
  rect('#281e39', -180, 98, 335, 10);
  rect(ink, -180, 328, 335, 15);
  rect('#231530', 143, 309, 687, 26);
  rect('#e09476', 143, 309, 687, 3);
  rect(gradient(0, 109, ink, '#342341'), -160, -110, 1100, 192);
  for (const x of [192, 504]) {
    line(ink, 3, x, 20, x, 115);
    disk('#fff3c1', x, 122, 10);
    shape('#241a32', x - 11, 100, x + 11, 100, x + 37, 124, x - 37, 124);
    rect(gold, x - 36, 124, 72, 3);
    glow(x, 135, 92, '#ffbd6670');
  }
  // The clock above the board tells how long the writer has been waiting.
  disk('#2e1f39', 350, 118, 31);
  disk(gradient(90, 58, '#ffdcaa', '#cf847a'), 350, 118, 27);
  for (let i = 0; i < 12; i++) disk('#61324b', 350 + 22 * sin(i * PI / 6), 118 + 22 * cos(i * PI / 6), 1.2);
  const minute = t * 0.28;
  line('#512242', 3, 338, 112, 350, 118, 350 + 19 * sin(minute), 118 - 19 * cos(minute));
  rect('#321e39', 198, 159, 307, 141, 5);
  rect('#d29b79', 202, 160, 298, 132, 3);
  rect(gradient(164, 125, '#193440', '#376063'), 207, 164, 288, 123);
  c.save();
  c.globalAlpha = office;
  rect(gradient(164, 122, '#fbe7c9', '#cba7ad'), 207, 164, 288, 123);
  for (let i = 0; i < 5; i++) {
    const h = (15 + 7 * i) * ease(12 + i * 0.65, 14 + i * 0.65, t);
    rect('#99547799', 261 + i * 43, 269 - h, 24, h);
  }
  c.restore();
  rect('#80455a', 188, 288, 325, 7, 2);
  // A chalk line becomes a marker line as the surface changes beneath it.
  const progress = ease(5.4, 17, t);
  const trail = (u: number) => 245 - 54 * u + sin(u * 4 * PI) * 13;
  c.beginPath();
  for (let i = 0; i <= 100; i++) {
    const x = progress * i / 100;
    c.lineTo(242 + 216 * x, trail(x) + (noise(i) - 0.5) * 2 * (1 - office));
  }
  c.strokeStyle = t < 12 ? '#ffefd2' : '#463064';
  c.lineWidth = 2.6;
  c.stroke();
  if (t >= 5.4 && t < 17) {
    c.save();
    c.translate(242 + 216 * progress, trail(progress));
    c.rotate(0.62 + sin(t * 2) * 0.15);
    rect('#ffedcf', 0, -3, 20 + 25 * office, 6, 2);
    rect('#3b2448', 3, -3, 8 * office, 6);
    glow(0, 0, 30, '#fff6b9ae');
    c.restore();
  }

  // Back-to-front rows. Their projection expands with depth.
  for (let row = 0; row < 3; row++) {
    const depth = Math.pow(1.63, row);
    const y = 275 + 65 * depth;
    for (const side of [-1, 0, 1]) {
      c.save();
      c.translate(320 + (side * (160 + office * 27) + drift * 0.4) * depth, y);
      c.scale(depth, depth);
      rect('#150f27', -54, 12, 6, 66);
      rect('#150f27', 48, 12, 6, 66);
      rect('#271931', -45, -21, 90, 51, 8);
      rect('#6c3950', -43, -19, 86, 5, 2);
      if (side) c.globalAlpha = 1 - office;
      const half = 64 + 74 * office;
      shape(gradient(0, 24, '#b36d65', '#81405a'), -half * 0.77, 0, half * 0.77, 0, half, 24, -half, 24);
      rect('#321834', -half, 24, half * 2, 9);
      rect('#ffa671', -half, 23, half * 2, 1);
      if (!side && row === 2) {
        shape('#edcfa9', -25, 2, 18, 2, 22, 23, -35, 23);
        line('#ac7067', 0.6, -22, 5, -9, 5);
        line('#291636', 2.2, 33, 6, 28, 19);
        line(gold, 1.1, 32, 7, 31, 10);
      } else {
        shape('#ffe5c2b0', -23, 6, 19, 6, 23, 18, -27, 18);
      }
      c.restore();
    }
  }
  c.save();
  c.globalAlpha = office;
  shape(gradient(335, 335, '#88505f', '#573652', '#1e172d'), 240, 335, 400, 335, 700, 700, -60, 700);
  line('#edac8f', 2, -60, 700, 240, 335, 400, 335, 700, 700);
  // The laptop in the foreground shows the presentation on the whiteboard.
  rect('#17132f', 209, 392, 222, 126, 8);
  rect('#e9c5b4', 216, 399, 208, 111);
  for (let i = 0; i < 5; i++) {
    rect('#804668', 236 + i * 36, 470 - 12 * i, 22, 18 + 12 * i);
  }
  shape('#786280', 209, 518, 431, 518, 471, 569, 169, 569);
  for (let i = 0; i < 4; i++) rect('#251831', 214 - 6 * i, 524 + i * 7, 212 + 12 * i, 5);
  rect('#4f3b62', 286, 555, 68, 11);
  c.restore();
  shape('#ffd89018', -10, 116, 140, 112, 632, 482, 280, 500);
  glow(76, 259, 273, '#ffa9599e');
  motes(b, t, 1.1);
}
