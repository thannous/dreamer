// Préparation de la carte de profondeur, hors du fil principal quand le navigateur le permet.
// La carte arrive sur 8 bits : dans une pente douce, ses paliers dessineraient des bandes dès que le tableau se décale.
// On la relit en nombres à virgule et on lisse les seules zones presque plates ; les contours restent nets.
// `prepare` est aussi envoyée telle quelle dans un Worker : elle ne doit rien utiliser d'extérieur.
function prepare(px, w, h, exact) {
  let n = w * h, R = 5, d = new Float32Array(n), i, x, y, k;
  for (i = 0; i < n; i++) d[i] = px[i * 4] / 255;
  function meanH(src) {
    let out = new Float32Array(n);
    for (y = 0; y < h; y++) {
      let o = y * w, s = 0, c = 0;
      for (x = 0; x <= R && x < w; x++) { s += src[o + x]; c++; }
      for (x = 0; x < w; x++) {
        out[o + x] = s / c;
        if (x + R + 1 < w) { s += src[o + x + R + 1]; c++; }
        if (x - R >= 0) { s -= src[o + x - R]; c--; }
      }
    }
    return out;
  }
  function meanV(src) {
    let out = new Float32Array(n), s = new Float64Array(w), c = 0, o, a;
    for (y = 0; y <= R && y < h; y++) { o = y * w; for (x = 0; x < w; x++) s[x] += src[o + x]; c++; }
    for (y = 0; y < h; y++) {
      o = y * w; for (x = 0; x < w; x++) out[o + x] = s[x] / c;
      if (y + R + 1 < h) { a = (y + R + 1) * w; for (x = 0; x < w; x++) s[x] += src[a + x]; c++; }
      if (y - R >= 0) { a = (y - R) * w; for (x = 0; x < w; x++) s[x] -= src[a + x]; c--; }
    }
    return out;
  }
  // Extremum sur 11 : 1 → 2 → 4 → 8, puis deux fenêtres de 8 qui se recouvrent ; les bords répètent le dernier pixel.
  function ext(src, max) {
    let W = w + 2 * R, line = new Float32Array(W), mid = new Float32Array(n), out = new Float32Array(n), g, v, u, o, a, b;
    for (y = 0; y < h; y++) {
      o = y * w;
      for (k = 0; k < W; k++) line[k] = src[o + (k < R ? 0 : k >= R + w ? w - 1 : k - R)];
      for (g = 1; g <= 4; g *= 2) for (k = 0; k + g < W; k++) { u = line[k + g]; v = line[k]; line[k] = max ? (u > v ? u : v) : (u < v ? u : v); }
      for (x = 0; x < w; x++) { v = line[x]; u = line[x + 3]; mid[o + x] = max ? (u > v ? u : v) : (u < v ? u : v); }
    }
    let H2 = h + 2 * R, col = new Float32Array(H2 * w);
    for (k = 0; k < H2; k++) { o = (k < R ? 0 : k >= R + h ? h - 1 : k - R) * w; col.set(mid.subarray(o, o + w), k * w); }
    for (g = 1; g <= 4; g *= 2) for (k = 0; k + g < H2; k++) { a = k * w; b = (k + g) * w; for (x = 0; x < w; x++) { u = col[b + x]; v = col[a + x]; col[a + x] = max ? (u > v ? u : v) : (u < v ? u : v); } }
    for (y = 0; y < h; y++) { a = y * w; b = (y + 3) * w; for (x = 0; x < w; x++) { v = col[a + x]; u = col[b + x]; out[a + x] = max ? (u > v ? u : v) : (u < v ? u : v); } }
    return out;
  }
  function box(src) { return meanV(meanH(meanV(meanH(src)))); }
  let lo = ext(d, false), hi = ext(d, true), keep = new Float32Array(n), mean, part, m, t;
  for (i = 0; i < n; i++) { t = (hi[i] - lo[i] - 6 / 255) / (18 / 255); t = t < 0 ? 0 : t > 1 ? 1 : t; keep[i] = t * t * (3 - 2 * t); }
  if (exact) mean = box(d);
  else {
    // La moyenne ne traverse pas un contour : sinon un poteau ou un montant étroit se creuse en son milieu et se fend.
    mean = new Float32Array(n); part = new Float32Array(n);
    for (i = 0; i < n; i++) { part[i] = 1 - keep[i]; mean[i] = d[i] * part[i]; }
    mean = box(mean); part = box(part);
    for (i = 0; i < n; i++) { m = part[i] > 1e-4 ? mean[i] / part[i] : d[i]; mean[i] = m < lo[i] ? lo[i] : m > hi[i] ? hi[i] : m; }
  }
  for (i = 0; i < n; i++) d[i] = mean[i] + (d[i] - mean[i]) * keep[i];
  // Bornes : minimum et maximum de la carte par case, en pyramide ; le lancer de rayon y saute les niveaux vides.
  let W0 = 128, H0 = 64, M = 3, levels = [], bl = new Uint8Array(W0 * H0), bh = new Uint8Array(W0 * H0), j, q;
  for (y = 0; y < H0; y++) for (x = 0; x < W0; x++) {
    let x0 = Math.max(0, Math.floor(x * w / W0) - M), x1 = Math.min(w - 1, Math.ceil((x + 1) * w / W0) + M);
    let y0 = Math.max(0, Math.floor(y * h / H0) - M), y1 = Math.min(h - 1, Math.ceil((y + 1) * h / H0) + M), mn = 9, mx = -9;
    for (j = y0; j <= y1; j++) for (i = x0; i <= x1; i++) { let e = d[j * w + i]; if (e < mn) mn = e; if (e > mx) mx = e; }
    bl[y * W0 + x] = Math.max(0, Math.floor(mn * 255 - 1e-3)); bh[y * W0 + x] = Math.min(255, Math.ceil(mx * 255 + 1e-3));
  }
  for (;;) {
    let rg = new Uint8Array(W0 * H0 * 2);
    for (i = 0; i < W0 * H0; i++) { rg[i * 2] = bl[i]; rg[i * 2 + 1] = bh[i]; }
    levels.push({ w: W0, h: H0, data: rg });
    if (levels.length === 7) break;
    let W2 = Math.max(1, W0 >> 1), H2 = Math.max(1, H0 >> 1), l2 = new Uint8Array(W2 * H2), h2 = new Uint8Array(W2 * H2);
    for (y = 0; y < H2; y++) for (x = 0; x < W2; x++) {
      let p = 255, r = 0;
      for (j = 0; j < 2; j++) for (i = 0; i < 2; i++) { q = Math.min(H0 - 1, y * 2 + j) * W0 + Math.min(W0 - 1, x * 2 + i); if (bl[q] < p) p = bl[q]; if (bh[q] > r) r = bh[q]; }
      l2[y * W2 + x] = p; h2[y * W2 + x] = r;
    }
    bl = l2; bh = h2; W0 = W2; H0 = H2;
  }
  return { data: d, width: w, height: h, levels: levels };
}

// Un navigateur qui se protège du pistage rend de faux pixels sans le dire : on relit d'abord une couleur connue.
// Comme `prepare`, cette fonction part aussi dans le Worker.
function pixels(c, source) {
  let cx = c.getContext('2d', { willReadFrequently: true }), known, i;
  cx.fillStyle = '#808080'; cx.fillRect(0, 0, 8, 1);
  known = cx.getImageData(0, 0, 8, 1).data;
  for (i = 0; i < 32; i++) if (i % 4 < 3 && Math.abs(known[i] - 128) > 4) throw new Error('relief: lecture');
  cx.drawImage(source, 0, 0);
  return cx.getImageData(0, 0, c.width, c.height).data;
}

function inWorker(blob, exact) {
  return new Promise((resolve, reject) => {
    let url, worker;
    const done = (fn, value) => { if (worker) worker.terminate(); if (url) URL.revokeObjectURL(url); fn(value); };
    try {
      const body = 'var prepare=' + prepare.toString() + ',pixels=' + pixels.toString() + ';onmessage=function(e){createImageBitmap(e.data.blob,{premultiplyAlpha:"none",colorSpaceConversion:"none"}).then(function(b){' +
        'var r=prepare(pixels(new OffscreenCanvas(b.width,b.height),b),b.width,b.height,e.data.exact);postMessage(r,[r.data.buffer]);}).catch(function(){postMessage(null);});};';
      url = URL.createObjectURL(new Blob([body], { type: 'text/javascript' }));
      worker = new Worker(url);
      worker.onmessage = (e) => (e.data ? done(resolve, e.data) : done(reject, new Error('relief: carte')));
      worker.onerror = () => done(reject, new Error('relief: worker'));
      worker.postMessage({ blob: blob, exact: exact });
    } catch (e) { done(reject, e); }
  });
}

// Lit la carte et rend { data, width, height, levels } ; sans Worker ou sans OffscreenCanvas, le calcul se fait ici.
async function readDepth(blob, decode, exact) {
  if (typeof Worker === 'function' && typeof OffscreenCanvas === 'function' && typeof createImageBitmap === 'function') {
    try { return await inWorker(blob, exact); } catch { /* on continue sur le fil principal */ }
  }
  const im = await decode(blob);
  const c = document.createElement('canvas'); c.width = im.naturalWidth || im.width; c.height = im.naturalHeight || im.height;
  return prepare(pixels(c, im), c.width, c.height, exact);
}

export { prepare, readDepth };
