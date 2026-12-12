// The same flecks of light rise over the valley and settle onto the lake.
// Each position depends only on scroll. Reversing the gesture retraces it,
// and the canvas costs no frames while the reader is still.
const tau = Math.PI * 2;
const unit = value => Math.max(0, Math.min(1, value));
const wave = value => Math.sin(tau * value);

// Fixed spacing keeps the flight formation intact on resize.
const flock = [
  [0, 0, 1], [-.043, .048, .72], [-.062, -.022, .62],
  [-.094, .073, .93], [-.127, .05, .48], [-.16, .107, .58], [-.19, .085, .38],
];

function swallow(ctx, size, phase) {
  const lift = .28 + .58 * wave(phase);
  ctx.scale(size, size);
  ctx.rotate(-.25 + .16 * wave(phase * .43));
  ctx.beginPath();
  // Swept primaries, shoulder, short beak and forked tail.
  ctx.moveTo(-1, -lift);
  ctx.quadraticCurveTo(-.52, -.11 - lift * .67, -.07, -.05);
  ctx.quadraticCurveTo(.04, -.2, .17, -.08);
  ctx.lineTo(.31, -.06);
  ctx.quadraticCurveTo(.54, -.28 - lift * .56, 1, -.15 - lift * .9);
  ctx.quadraticCurveTo(.65, -.01 - lift * .53, .31, .06);
  ctx.lineTo(.04, .11);
  ctx.lineTo(-.38, .4);
  ctx.lineTo(-.26, .17);
  ctx.lineTo(-.48, .17);
  ctx.lineTo(-.17, .03);
  ctx.quadraticCurveTo(-.6, -.09 - lift * .25, -1, -lift);
  ctx.fill();
}

function drawFlight(ctx, width, height, progress, portrait, palette) {
  const scale = Math.min(1.35, width / 1100);
  const travel = unit((progress - .1) / .8);
  const x = .49 + travel * .59;
  const y = (portrait ? .76 : .67) - .56 * travel + .04 * wave(travel);
  const spread = portrait ? 1.45 : 1;
  ctx.fillStyle = portrait ? palette.gold : palette.ink;
  flock.forEach(([dx, dy, size], i) => {
    ctx.save();
    ctx.translate((x + dx * spread) * width, (y + dy + .014 * wave(travel * 2 + i)) * height);
    ctx.globalAlpha = unit((travel - i * .028) * 6) * (.5 + size * .47);
    swallow(ctx, (5 + 9 * scale) * size, travel * 6 + i * .43);
    ctx.restore();
  });
}

function drawLight(ctx, width, height, progress, portrait, sunrise, palette) {
  const drift = progress - .5;
  // Match object-fit: cover and the moon painting's horizontal focal point.
  const moon = portrait ? .72 * width : .9 * width - .23 * Math.max(width, height * 1.16 * 16 / 9);
  const count = portrait ? 78 : 150;
  ctx.fillStyle = palette.gold;
  for (let i = 1; i <= count; i++) {
    const seed = i * .618034 % 1;
    const t = (seed + .36 * progress) % 1;
    const scatter = wave(i * .317) * wave(i * .719);
    const glint = .5 + .5 * wave(i * .29 + progress * (2 + seed * 3));
    const size = .35 + glint * glint * 1.1;
    ctx.globalAlpha = Math.sin(t * Math.PI) * (.23 + .77 * glint);
    if (!sunrise && !portrait) {
      // Short horizontal glints widen as the water nears the viewer.
      const x = moon + scatter * width * (.035 + .105 * t);
      const y = height * (.59 + t * .3 + drift * .14);
      ctx.fillRect(x, y, size * (2 + t * 7), size * .8);
      continue;
    }
    const x = sunrise ? width * (.12 + t * .65) : moon + width * (.29 * t + scatter * .09);
    const y = height * (sunrise
      ? .84 - t * t * .4 + .045 * wave(t * 1.1 + drift) - .13 * drift + scatter * .09
      : .36 - t * .28 + scatter * .09 + drift * .08);
    const radius = size * 5;
    ctx.drawImage(palette.glow, x - radius, y - radius, radius * 2, radius * 2);
  }
  ctx.globalAlpha = 1;
}

// Paint one soft-edged mote once and reuse it across all scroll frames.
function makeGlow(color, edge) {
  const image = document.createElement('canvas');
  image.width = image.height = 32;
  const ctx = image.getContext('2d');
  const glow = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  glow.addColorStop(0, color);
  glow.addColorStop(.15, color);
  glow.addColorStop(.36, edge);
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 32, 32);
  return image;
}

export function createLandscapeLight(scene, sunrise) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const styles = getComputedStyle(scene);
  const palette = { ink: styles.getPropertyValue('--oh-ink'), gold: styles.getPropertyValue('--oh-champagne-light') };
  palette.glow = makeGlow(palette.gold, styles.getPropertyValue('--oh-line-strong'));
  const portrait = window.matchMedia('(max-width: 47.999rem)');
  let last;
  return ({ width, height }, progress) => {
    if (progress === 0 || progress === 1 || !width || !height) return;
    if (last?.width === width && last.height === height && last.progress === progress) return;
    last = { width, height, progress };
    if (!canvas.isConnected) scene.append(canvas);
    const ratio = Math.min(window.devicePixelRatio || 1, 2, 1600 / Math.max(width, height));
    const w = Math.round(width * ratio);
    const h = Math.round(height * ratio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      ctx.setTransform(w / width, 0, 0, h / height, 0, 0);
    } else {
      ctx.clearRect(0, 0, width, height);
    }
    drawLight(ctx, width, height, progress, portrait.matches, sunrise, palette);
    if (sunrise) drawFlight(ctx, width, height, progress, portrait.matches, palette);
  };
}
