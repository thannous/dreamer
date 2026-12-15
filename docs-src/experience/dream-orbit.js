// A tilted ring of dust wraps round the painting. Project its particles in
// camera space, occluding the far arc behind the globe until it dissolves.
// There is no clock loop. Scroll and pointer input share one scheduled frame.
const turn = Math.PI * 2;
const clamp = x => Math.max(0, Math.min(1, x));

function dust(count) {
  let seed = 41;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  return Array.from({ length: count }, (_, i) => {
    const spread = random() ** 3;
    return {
      angle: i * 2.4,
      radius: 1.33 + (random() - 0.5) * (0.08 + spread * 0.48),
      height: (random() - 0.5) * (0.025 + spread * 0.45),
      size: 0.32 + random() ** 4 * 1.15,
      light: 0.22 + random() * 0.7,
    };
  });
}

export function createDreamOrbit(stage) {
  const canvas = document.createElement('canvas');
  canvas.className = 'oh-orbit-dust';
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d');
  const full = window.__EXP_TIER__ === 'full';
  const points = dust(full ? 680 : 300);
  const fine = window.matchMedia('(pointer: fine)');
  let surface, frame = 0, visible = false, size = 0;
  let travel = 0, x = 0, y = 0, aimX = 0, aimY = 0;
  let map = false;
  const request = () => {
    if (visible && !frame && !document.hidden) frame = requestAnimationFrame(paint);
  };

  function paint() {
    frame = 0;
    if (!surface || !visible || !size) return;
    x += (aimX - x) * 0.15;
    y += (aimY - y) * 0.15;
    if (Math.abs(x - aimX) + Math.abs(y - aimY) > 0.004) request();
    const { image, lens } = surface;
    const zoom = 1.03 + travel * 0.13;
    lens.style.transform = `rotateX(${-y * 6}deg) rotateY(${x * 7}deg)`;
    image.style.transform = `translate3d(${-x * 1.3}%,${-y * 1.3}%,0) scale(${zoom})`;
    if (!ctx) return;

    // World radius = 1. The canvas is wider than the globe to leave room
    // for the near side of the projected ellipse, including its halo.
    const center = canvas.width / 2;
    const unit = canvas.width / 3.6;
    const pitch = 0.29 + travel * 0.18 + y * 0.1;
    const roll = -0.37 + travel * 0.24 + x * 0.09;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const cr = Math.cos(roll), sr = Math.sin(roll);
    const phase = travel * 1.4 + x * 0.12;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(unit, 0, 0, unit, center, center);
    const project = (angle, radius, height = 0) => {
      const px = radius * Math.cos(angle);
      const depth = radius * Math.sin(angle);
      const py = depth * sp + height * cp;
      const z = depth * cp - height * sp;
      const scale = 5 / (5 - z);
      const u = (px * cr - py * sr) * scale;
      const v = (px * sr + py * cr) * scale;
      const light = z > 0 || map ? 1 : clamp((Math.hypot(u, v) - 0.99) * 28);
      return { u, v, scale, light };
    };

    for (const radius of [1.315, 1.355]) {
      ctx.beginPath();
      for (let i = 0; i <= 144; i++) {
        const { u, v, light } = project(i / 144 * turn, radius);
        if (!light || !i) ctx.moveTo(u, v);
        else ctx.lineTo(u, v);
      }
      ctx.lineWidth = 0.003;
      ctx.strokeStyle = 'rgba(255,215,164,.34)';
      ctx.stroke();
    }
    ctx.fillStyle = '#ffe1b9';
    for (const point of points) {
      const { u, v, scale, light } = project(point.angle + phase, point.radius, point.height);
      if (!light) continue;
      const radius = point.size * scale * 0.005;
      ctx.globalAlpha = light * point.light;
      ctx.beginPath();
      ctx.arc(u, v, radius, 0, turn);
      ctx.fill();
    }
    // A guide star and its diminishing tail keep their bearings on reversal.
    const guide = 2.42 - phase;
    for (let i = 36; i >= 0; i--) {
      const { u, v, scale } = project(guide + i * 0.009, 1.335);
      ctx.globalAlpha = (1 - i / 37) ** 2;
      ctx.beginPath();
      ctx.arc(u, v, 0.007 * scale, 0, turn);
      ctx.fill();
      if (i) continue;
      const glow = ctx.createRadialGradient(u, v, 0, u, v, 0.19);
      glow.addColorStop(0, 'rgba(255,251,233,1)');
      glow.addColorStop(0.18, 'rgba(255,202,135,.62)');
      glow.addColorStop(1, 'rgba(255,186,119,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(u - 0.19, v - 0.19, 0.38, 0.38);
      ctx.fillStyle = '#fff9ef';
      ctx.translate(u, v);
      ctx.beginPath();
      for (let j = 0; j < 8; j++) {
        const r = j % 2 ? 0.012 : 0.064;
        ctx.lineTo(Math.cos(j * turn / 8) * r, Math.sin(j * turn / 8) * r * 1.35);
      }
      ctx.fill();
    }
    ctx.resetTransform();
  }

  const sizing = new ResizeObserver(([entry]) => {
    size = entry.contentRect.width;
    if (!size) return;
    const resolution = Math.min(full ? 1440 : 850, Math.round(size * Math.min(devicePixelRatio, 2)));
    if (canvas.width !== resolution) canvas.width = canvas.height = resolution;
    request();
  });
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    request();
  });
  const point = event => {
    if (!fine.matches || event.pointerType === 'touch') return;
    aimX = event.clientX / window.innerWidth * 2 - 1;
    aimY = event.clientY / window.innerHeight * 2 - 1;
    request();
  };
  const reset = () => { aimX = aimY = 0; request(); };
  sizing.observe(canvas);
  visibility.observe(stage);
  stage.addEventListener('pointermove', point, { passive: true });
  stage.addEventListener('pointerleave', reset);
  document.addEventListener('visibilitychange', request);
  return {
    select(entry) {
      surface = entry;
      entry.portrait.append(canvas);
      request();
    },
    update(position, isMap) {
      if (position === travel && isMap === map) return;
      travel = position;
      map = isMap;
      request();
    },
    destroy() {
      cancelAnimationFrame(frame);
      sizing.disconnect();
      visibility.disconnect();
      document.removeEventListener('visibilitychange', request);
      stage.removeEventListener('pointermove', point);
      stage.removeEventListener('pointerleave', reset);
      canvas.remove();
    },
  };
}
