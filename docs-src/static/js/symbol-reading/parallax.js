(() => {
  // Les miniatures partagent leurs cartes avec les grandes images sans créer d'autres contextes WebGL.
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const nodes = [...document.querySelectorAll('.mini,.paysage,.atlas-decor--living')];
  const visible = new Set();
  const near = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const el = entry.target;
      if (entry.isIntersecting) visible.add(el);
      else {
        visible.delete(el);
        el.removeAttribute('data-actif');
        el.removeAttribute('data-vivant');
        el.style.removeProperty('--dx');
        el.style.removeProperty('--dy');
      }
    }
    update();
  });
  const point = new WeakMap();
  const clamp = (x) => Math.min(1, Math.max(-1, x));
  let frame = 0;
  function paint() {
    frame = 0;
    if (document.hidden || reduced.matches) return;
    const queue = [];
    const dialog = document.querySelector('#lecteur[open]');
    for (const el of visible) {
      if (dialog && !dialog.contains(el)) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const p = point.get(el);
      const y = clamp((2 * (r.top + r.height * 0.5)) / innerHeight - 1);
      const x = p ? clamp(((p.x - r.left) / r.width) * 2 - 1) : -0.22 * y;
      const v = p ? clamp(((p.y - r.top) / r.height) * 2 - 1) : y;
      queue.push([el, x, v, p]);
    }
    for (const [el, x, y, p] of queue) {
      const img = el.dataset.plan && !el.style.getPropertyValue('--source') && el.querySelector('img');
      if (img) {
        el.style.setProperty('--source', 'url("' + img.src + '")');
        el.style.setProperty('--carte', 'url("' + el.dataset.plan + '")');
      }
      el.toggleAttribute('data-vivant', true);
      el.toggleAttribute('data-actif', !!p);
      el.style.setProperty('--dx', x.toFixed(3));
      el.style.setProperty('--dy', y.toFixed(3));
    }
  }
  function update() {
    if (!frame && !document.hidden && !reduced.matches) frame = requestAnimationFrame(paint);
  }
  for (const el of nodes) {
    near.observe(el);
    const target = el.closest('button,a') || el;
    function enter(e) {
      if (reduced.matches) return;
      point.set(el, { x: e.clientX, y: e.clientY });
      update();
    }
    function leave() {
      point.delete(el);
      update();
    }
    target.addEventListener('pointermove', enter, { passive: true });
    target.addEventListener('pointerdown', enter, { passive: true });
    target.addEventListener('pointerleave', leave, { passive: true });
    target.addEventListener('pointercancel', leave, { passive: true });
    target.addEventListener(
      'pointerup',
      (e) => {
        if (e.pointerType === 'touch') leave();
      },
      { passive: true },
    );
  }
  window.addEventListener('resize', update, { passive: true });
  window.addEventListener('scroll', update, { passive: true });
  document.addEventListener('visibilitychange', update);
  document.querySelector('#lecteur').addEventListener('close', update);
  reduced.addEventListener('change', () => {
    for (const el of nodes) point.delete(el);
    update();
  });
})();
