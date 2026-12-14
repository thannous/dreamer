// Join a few waypoints with tangent curves. The line bends through the
// unlabelled parts of the painting and runs underneath both brass rims.
function curve(x, y, points, endX, endY) {
  let d = `M${x} ${y}`;
  points.forEach(([cx, cy], i) => {
    const next = points[i + 1];
    const px = next ? (cx + next[0]) / 2 : endX;
    const py = next ? (cy + next[1]) / 2 : endY;
    d += ` Q${cx} ${cy} ${px} ${py}`;
  });
  return d;
}

function route(map, place, x, y, endX, endY) {
  const box = map.getBoundingClientRect();
  const width = box.width;
  const label = id => map.querySelector(`.ob-${id} .ob-name`).getBoundingClientRect();
  const forest = label('forest');
  const shore = forest.bottom - box.top;
  const draw = (...points) => curve(x, y, points, endX, endY);
  if (getComputedStyle(map).getPropertyValue('--ob-stacked').trim() === '1') {
    // The left bank stays clear even on a narrow phone. The lighthouse
    // and telescope take the channel between the eastern shore and ocean.
    const bank = Math.max(4, Math.min(endX / 2, (forest.left - box.left) / 2));
    if (place === 'forest' || place === 'isles') {
      return draw([bank, y], [bank, shore], [bank, endY - 38]);
    }
    const sea = label('ocean');
    const water = Math.min(endY - 14, (sea.bottom - box.top + endY) / 2);
    const channel = (width / 2 + 16 + label('library').left - box.left) / 2;
    const tail = [[channel, water], [endX, water]];
    if (place === 'ocean') return draw([x, water], [endX, water]);
    if (place === 'library') return draw([channel, y], [channel, y + 32], ...tail);
    const gap = (forest.right + label('observatory').left) / 2 - box.left;
    return draw([gap, y], [gap, shore - 18], [channel, shore + 8], ...tail);
  }

  if (place === 'forest') return draw([endX, y]);
  const level = Math.min(endY - 12, (shore + endY) / 2);
  const mid = Math.max(forest.right - box.left + 18, width * .35);
  const tail = [[mid, level], [endX, level]];
  if (place === 'ocean') return draw([x * .8, level], ...tail);
  if (place === 'library') {
    const turn = (label('observatory').right + label('library').left) / 2 - box.left;
    const passage = Math.min(level, label('ocean').top - box.top - 48);
    return draw([turn, y], [turn, passage], [mid, passage], [endX, level]);
  }
  if (place === 'isles') {
    // The short landscape layout puts the label beside the island.
    if (label('isles').top - box.top < y) {
      return draw([x - 6, y + 24], [mid + 40, y + 45], [mid + 40, level], ...tail);
    }
    const turn = label('isles').right - box.left + 18;
    return draw([turn, y], [turn, y + 42], [turn, shore], ...tail);
  }
  return draw([mid + 52, y], ...tail);
}

export function readingConnection(map, trails) {
  const path = map.querySelector('.ob-connection path');
  const frame = map.querySelector('.ob-frame');

  function draw(animate = false) {
    if (!map.closest('dialog[open]') || map.dataset.view !== 'map') return;
    const pin = map.querySelector('.ob-place[aria-pressed="true"]');
    const mark = map.querySelector('.ob-shelf:not([hidden]) .ob-location .ob-pin');
    // Layout offsets exclude entrance transforms and the pin's glowing rim.
    const block = mark.offsetParent;
    if (!block) return;
    const d = route(map, pin.dataset.place, frame.offsetLeft + pin.offsetLeft, frame.offsetTop + pin.offsetTop,
      block.offsetLeft + mark.offsetLeft + mark.offsetWidth / 2,
      block.offsetTop + mark.offsetTop + mark.offsetHeight / 2);
    if (d !== path.getAttribute('d')) {
      path.setAttribute('d', d);
      if (!animate) trails.retarget(path);
    }
    if (animate) trails.guide(path, mark);
  }

  // Also catch font loading, text zoom and browser chrome resizing on phones.
  const observer = new ResizeObserver(() => draw());
  observer.observe(frame);
  for (const guides of map.querySelectorAll('.ob-guides')) observer.observe(guides);
  return draw;
}
