// One image per chapter. The same picture can sit in the margin on wide
// screens or in the flow on a phone. Keep its light track in painting space.
function lightTrack(scene) {
  const thread = scene.querySelector('.ob-thread');
  const points = JSON.parse(thread.dataset.path);
  const lights = points.map(([x, y]) => {
    const node = document.createElement('i');
    node.style.left = x + '%';
    node.style.top = y + '%';
    thread.append(node);
    return node;
  });
  const spark = document.createElement('span');
  thread.append(spark);
  return progress => {
    const t = progress * (points.length - 1);
    const i = Math.min(points.length - 2, Math.floor(t));
    const lerp = axis => points[i][axis] + (points[i + 1][axis] - points[i][axis]) * (t - i);
    // A plane the size of the picture keeps the transform in percentages.
    spark.style.transform = `translate3d(${lerp(0)}%, ${lerp(1)}%, 0)`;
    spark.style.opacity = Math.min(1, progress * 8, (1 - progress) * 8);
    lights.forEach((star, n) => {
      const power = Math.max(0, 1 - Math.abs(t - n));
      star.style.opacity = (n <= t ? 0.38 : 0) + power * 0.62;
      star.style.transform = `translate(-50%, -50%) scale(${0.6 + power})`;
    });
  };
}

function illustration(slot) {
  const scene = slot.firstElementChild;
  const canvas = scene.firstElementChild;
  const image = canvas.querySelector('img');
  let draw;
  let previous;
  let ready;
  return {
    slot, scene,
    load() {
      if (!ready) {
        image.loading = 'eager';
        ready = image.decode().then(() => true, () => false);
      }
      return ready;
    },
    paint(progress) {
      const t = Math.min(1, Math.max(0, progress));
      if (previous === t) return;
      previous = t;
      draw ??= lightTrack(scene);
      canvas.style.transform = `translate3d(-50%, ${-47 - t * 6}%, 0) scale(1.075)`;
      draw(t);
    },
  };
}

export function createCamera(compact, reduced) {
  const gallery = document.querySelector('.ob-gallery');
  const art = Array.from(document.querySelectorAll('.ob-window'), illustration);
  let requested;
  let visible;
  let centers;
  function show(next) {
    if (requested === next) return;
    requested = next;
    // Hold the previous painting until its successor is decoded. A quick
    // jump through several chapters must not paint an earlier slow response.
    const reveal = () => {
      if (requested !== next || compact.matches || visible === next) return;
      visible?.scene.classList.remove('ob-shown');
      visible = next;
      if (next) {
        gallery.append(next.scene);
        next.scene.classList.add('ob-shown');
      }
      gallery.classList.toggle('ob-lit', !!next);
    };
    if (next) next.load().then(ok => { if (ok) reveal(); });
    else reveal();
  }

  function measure(y) {
    if (compact.matches) {
      requested = visible = undefined;
      gallery.classList.remove('ob-lit');
      for (const { slot, scene } of art) {
        scene.classList.remove('ob-shown');
        if (scene.parentNode !== slot) slot.append(scene);
      }
      centers = art.map(({ slot }) => {
        const rect = slot.getBoundingClientRect();
        return y + rect.top + rect.height / 2;
      });
    }
  }

  function paint(current, y, height, stops) {
    if (compact.matches) {
      if (reduced.matches) return;
      centers.forEach((center, i) => {
        const t = (y + height * 1.3 - center) / (height * 1.6);
        if (t >= 0 && t <= 1) art[i].paint(t);
      });
      return;
    }
    const active = art[current - 1];
    show(active);
    if (active && !reduced.matches) {
      const span = Math.max(1, stops[current + 1] - stops[current]);
      active.paint((y + height * 0.18 - stops[current]) / span);
    }
    if (art[current] && stops[current + 1] - y < height * 1.2) art[current].load();
  }

  return { measure, paint };
}
