// Le moteur : monte un canevas sur une peinture, tient la caméra, les lumières, l'horloge et les garde-fous.
//
// Réglages de symbol-relief.json (symbol-matter.json a les siens, dans matter.js et air.js) ; points en fractions de la peinture :
//   life.bursts = [[x, y, rayon (hauteurs de peinture), période, phase, r, g, b]…] gerbes ou guirlandes peintes
//   life.burstK = [niveau éteint, éclat, vitesse du front, éclair], life.warm : seuls les tons chauds s'embrasent (guirlande)
//   life.sky = [x0, y0, x1, y1] où naissent les gerbes nouvelles, life.skyR leur rayon, life.skyHide la profondeur qui les masque
//   life.water = [ligne d'horizon y, colonne de référence x, force des reflets]
//   life.lamps = [[x, y, rayon, force, r, g, b, vitesse]…], life.rays = { from, angle, spread, strength, z, count, reach, color }
//   life.flows = [{ box: [x0, y0, x1, y1], amp: [x, y], scale, speed, ref: colonne ou -1, lum: [bas, haut], kind: 1 eau | 2 étoffe }]
//   layer = { src, box: [x, y, w, h] (fractions de la peinture), motion: 'drift'|'flow'|'pulse',
//             move?: [dx, dy] (en boîtes), dur, op: [min, max], copies?, blend?: 'screen',
//             z?: distance du plan (0 loin … 1 proche), attach?: true (fixé à la surface),
//             behind?: profondeur au-delà de laquelle la scène masque le calque,
//             lit?: [bas, haut] luminance de la peinture sous laquelle le calque disparaît (derrière une vitre) }
import { SCENE_VERT, QUAD_VERT, sceneFrag, NORMAL_FRAG, BLUR_FRAG, SHAFT_FRAG, compFrag } from './shaders.js';
import { airOf, airVert, airFrag } from './air.js';
import { readDepth } from './depth.js';

const root = window;
const MQ_REDUCED = '(prefers-reduced-motion: reduce)';
const MAX_LAYERS = 2, MAX_COPIES = 2, DOLLY = 0.03;
// Unités de texture : 0 peinture, 1 profondeur, 2-3 textures du pack, 4 fond prolongé, 5-7 post-production, 8 bornes, 9 masque, 10 bruit, 11 normales, 12 faisceaux.
const U = { img: 0, depth: 1, tex0: 2, tex1: 3, back: 4, post: 5, bound: 8, mask: 9, noise: 10, nrm: 11, b3: 12, shaft: 13 };

const mql = (q) => (root.matchMedia ? root.matchMedia(q) : null);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const or = (v, d) => (v == null ? d : v);

// Un rendu logiciel se reconnaît aussi à son nom : certains navigateurs l'accordent sans signaler de réserve.
function software(gl) {
  let name = '';
  try {
    name = String(gl.getParameter(gl.RENDERER) || '');
    // Chrome et Safari ne donnent ici qu'un nom générique ; Firefox donne le vrai et déconseille l'extension.
    if (!name || /^webkit webgl$/i.test(name)) {
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      if (info) name = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) || '');
    }
  } catch { return false; }
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.decoding = 'async';
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('relief: ' + src));
    im.src = src;
  });
}
async function fetchBlob(src) {
  const r = await fetch(src, { mode: 'cors', credentials: 'omit' });
  if (!r.ok) throw new Error('relief: ' + src);
  return r.blob();
}
async function decodeBlob(blob) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); } catch { /* ancien navigateur : par une image */ }
  }
  const url = URL.createObjectURL(blob);
  try { return await loadImage(url); } finally { URL.revokeObjectURL(url); }
}
// Le décodage se fait hors du fil principal ; à défaut, par une image ordinaire.
const loadBitmap = (src) => fetchBlob(src).then(decodeBlob).catch(() => loadImage(src));

function ready(img) {
  if (img.complete && img.naturalWidth) return Promise.resolve(img);
  return new Promise((resolve, reject) => {
    img.addEventListener('load', () => resolve(img), { once: true });
    img.addEventListener('error', () => reject(new Error('relief: image')), { once: true });
  });
}

// L'état d'un calque à l'instant t : décalages (en boîtes) et opacité de ses copies.
// Mêmes cycles que le moteur CSS : drift en aller-retour, flow en passage avec fondu, pulse en respiration.
function copies(layer, t, out, at) {
  const move = layer.move || [0, 0], op = layer.op || [1, 1], dur = layer.dur || 10;
  const n = layer.motion === 'flow' ? Math.min(MAX_COPIES, Math.max(1, layer.copies || 1)) : 1;
  for (let j = 0; j < MAX_COPIES; j++) {
    const o = (at + j) * 4;
    if (j >= n) { out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 0; continue; }
    if (layer.motion === 'flow') {
      const ph = ((t / dur + 0.5 + j / n) % 1 + 1) % 1, mid = (op[0] + op[1]) / 2;
      const k = ph < 0.18 ? ph / 0.18 * op[1]
        : ph < 0.5 ? op[1] + (ph - 0.18) / 0.32 * (mid - op[1])
          : ph < 0.82 ? mid + (ph - 0.5) / 0.32 * (op[1] - mid)
            : (1 - ph) / 0.18 * op[1];
      out[o] = move[0] * (ph * 2 - 1); out[o + 1] = move[1] * (ph * 2 - 1); out[o + 2] = k;
    } else {
      let c = (t / dur + 0.5) % 2; if (c > 1) c = 2 - c;
      const e = ease(c);
      out[o] = layer.motion === 'drift' ? move[0] * (e * 2 - 1) : 0;
      out[o + 1] = layer.motion === 'drift' ? move[1] * (e * 2 - 1) : 0;
      out[o + 2] = op[0] + (op[1] - op[0]) * e;
    }
    out[o + 3] = 0;
  }
}

function mount(hero, config) {
  const img = config.img, reduced = mql(MQ_REDUCED), life = config.life || {}, look = config.look || {};
  const state = { status: 'pending', fps: 0, scale: 1, reason: '' };
  const canvas = document.createElement('canvas');
  canvas.className = 'srl-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block;pointer-events:none;opacity:0;transition:opacity .9s ease';
  let gl = null, ext = {}, prog = null, normals = null, blur = null, comp = null, shaft = null, airs = [], targets = null, textures = {}, destroyed = false, enabled = true;
  let triangle = null, quad = null;
  // Rendu cinéma et scène vivante : 0 = sans (rendu direct), 1 = tout.
  let cine = or(config.cine, 0), hdr = false;
  let depthMap = null, focusZ = or(config.focus, 0.4), subjectZ = focusZ;
  let zoom = 1, zoomAt = [0.5, 0.5];
  const drive = { dolly: null, zoom: null, focus: null }, frame = { zoom: 1, at: [0.5, 0.5] };
  let aimed = -9, shotN = 0, nextShot = 1.6, seed = 20261219, wave = [0, 0, 0, 0];
  const shots = new Float32Array(12), rip = new Float32Array(16);
  let ripN = 0, ripAt = [-9, -9, -9], bolt = [0, 0, 0, 0], boltAt = -9, nextBolt = 2.5;
  const touch = [0.5, 0.5, 0, 0]; let touched = false, heldK = 0;
  let intensity = or(config.intensity, 1);
  const layers = (config.layers || []).slice(0, MAX_LAYERS), zones = (config.zones || []).slice(0, 3);
  let W = 0, H = 0, dpr = 1, quality = 1, stale = false;
  let raf = 0, last = 0, clock = 0;
  let visible = false, pageVisible = !document.hidden;
  // Caméra : cible (pointeur ou doigt), valeur lissée, poids de la dérive au repos, défilement.
  let cam = [0, 0], target = [0, 0], held = false, idle = 0, scroll = 0, lightK = 0;
  const light = [0.5, 0.4];
  let dolly = 0, introT = 0;
  const copyState = new Float32Array(MAX_LAYERS * MAX_COPIES * 4);
  let slow = 0, fast = 0, drops = 0, low = 0, frames = 0, acc = 0, cap = 60, began = 0;
  let crop = [0, 0, 1, 1], pxToUv = [0, 0];
  // Captures image par image : l'horloge avance seulement par tick().
  const manual = !!config.capture; let fake = 0;

  function fail(reason) {
    if (state.status === 'off') return;   // la première raison reste (un contexte rendu se signale ensuite)
    state.status = 'off'; state.reason = reason;
    hero.setAttribute('data-relief', 'off');
    stop();
    // Chrome peint en blanc une toile dont le contexte est perdu : elle disparaît avant, sans fondu si c'est déjà fait.
    canvas.style.opacity = '0';
    if (reason === 'context') { canvas.style.transition = 'none'; canvas.style.visibility = 'hidden'; }
    else if (gl) {
      // La mémoire de la scène est rendue une fois le fondu terminé.
      const lost = gl;
      dropTargets(); gl = null;
      setTimeout(() => { canvas.style.visibility = 'hidden'; const lose = lost.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); }, 1000);
    }
  }

  function measure() {
    const r = img.getBoundingClientRect(), w = Math.round(r.width), h = Math.round(r.height);
    if (!w || !h) return false;
    W = w; H = h;
    dpr = Math.min(root.devicePixelRatio || 1, 2, Math.sqrt(3.4e6 / (W * H))) * quality;
    const cw = Math.max(2, Math.round(W * dpr)), ch = Math.max(2, Math.round(H * dpr));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; stale = true; }
    // Même cadrage que object-fit: cover et object-position de l'image.
    const iw = img.naturalWidth, ih = img.naturalHeight;
    const pos = typeof config.position === 'function' ? config.position() : (config.position || [0.5, 0.5]);
    const k = Math.max(W / iw, H / ih), dw = iw * k, dh = ih * k;
    crop = [-(W - dw) * pos[0] / dw, -(H - dh) * pos[1] / dh, W / dw, H / dh];
    // Amplitude en pixels d'écran pour une unité de profondeur, convertie en fractions de peinture.
    const amp = clamp(W * 0.024, or(config.least, 15), 42) * intensity * or(config.amplitude, 1);
    // En hauteur, la course est plus courte : le regard plonge moins qu'il ne se décale, et découvre moins de fond.
    pxToUv = [amp / dw, amp * (config.exact ? 1 : 0.65) / dh];
    // La caméra se rapproche du sujet, sans jamais sortir du cadre visible.
    const pv = config.pivot || [0.5, 0.5];
    zoomAt = [clamp(pv[0], crop[0], crop[0] + crop[2]), clamp(pv[1], crop[1], crop[1] + crop[3])];
    if (gl && cine > 0) resizeTargets(cw, ch);
    return true;
  }

  function texture(unit, source, set) {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (set) set();
    else if (source) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    return t;
  }

  // Images hors écran : la scène (couleur et profondeur), trois niveaux de flou de plus en plus larges, les faisceaux.
  function resizeTargets(cw, ch) {
    if (targets && targets.w === cw && targets.h === ch) return;
    dropTargets();
    const make = (w, h, bytes) => {
      const float = hdr && !bytes;
      const t = texture(U.post, null, () => gl.texImage2D(gl.TEXTURE_2D, 0, float ? gl.RGBA16F : gl.RGBA, w, h, 0, gl.RGBA, float ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null));
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return { t, f, w, h, ok: gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE };
    };
    const at = (d) => make(Math.max(2, Math.round(cw / d)), Math.max(2, Math.round(ch / d)));
    const list = [make(cw, ch)].concat([2, 2, 4, 4, 8, 8].map(at));
    if (shaft) list.push(at(4), at(4));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    targets = { w: cw, h: ch, list, ok: list.every((x) => x.ok) };
    if (!targets.ok && hdr) { hdr = false; dropTargets(); resizeTargets(cw, ch); return; }
    state.post = targets.ok; state.hdr = hdr;
  }
  function dropTargets() {
    if (!targets) return;
    targets.list.forEach((x) => { gl.deleteFramebuffer(x.f); gl.deleteTexture(x.t); });
    targets = null;
  }
  function bind(unit, tex) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); }
  function into(dst) { gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.f : null); gl.viewport(0, 0, dst ? dst.w : canvas.width, dst ? dst.h : canvas.height); }
  function pass(dst, src, dx, dy) {
    into(dst); bind(U.post, src.t);
    gl.uniform2f(blur.u.uDir, dx / dst.w, dy / dst.h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // Tirage reproductible (les films image par image donnent toujours la même scène).
  function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
  function launch(x, y) { const o = (shotN++ % 3) * 4; shots[o] = x; shots[o + 1] = y; shots[o + 2] = clock; shots[o + 3] = 1 + rnd() * 9; }
  function depthAt(x, y) {
    if (!depthMap) return or(config.focus, 0.4);
    const px = clamp(Math.round(x * (depthMap.width - 1)), 0, depthMap.width - 1), py = clamp(Math.round(y * (depthMap.height - 1)), 0, depthMap.height - 1);
    return depthMap.data[py * depthMap.width + px];
  }
  // Le point de la peinture sous un point de l'écran (cadrage et zoom compris, décalage du relief négligé).
  function paintAt(clientX, clientY) {
    const r = hero.getBoundingClientRect();
    const x = crop[0] + clamp((clientX - r.left) / r.width, 0, 1) * crop[2], y = crop[1] + clamp((clientY - r.top) / r.height, 0, 1) * crop[3];
    return [frame.at[0] + (x - frame.at[0]) / frame.zoom, frame.at[1] + (y - frame.at[1]) / frame.zoom];
  }

  // Le cadrage : le zoom voulu, plus l'avancée qui garde le cadre plein quand le regard s'écarte. Le lointain entre
  // d'un côté, le proche de l'autre : chaque bord reçoit la marge dont il a besoin, moins celle que le recadrage laisse déjà.
  function reframe() {
    frame.zoom = zoom; frame.at[0] = zoomAt[0]; frame.at[1] = zoomAt[1];
    if (config.exact) return;
    const f = or(config.focus, 0.4), pv = config.pivot || [0.5, 0.5], dig = Math.max(dolly, 0) * DOLLY * intensity * or(config.amplitude, 1) * f;
    const room = [0, 1].map((k) => {
      const s = -cam[k] * pxToUv[k], soft = Math.hypot(s, 0.15 * pxToUv[k]), up = (soft + s) / 2, down = (soft - s) / 2, end = crop[k] + crop[k + 2];
      return [Math.max(0, up * (1 - f) + down * f + Math.max(pv[k] - crop[k], 0) * dig - Math.max(crop[k], 0)),
        Math.max(0, up * f + down * (1 - f) + Math.max(end - pv[k], 0) * dig - Math.max(1 - end, 0))];
    });
    const push = Math.max(1, ...room.map((m, k) => crop[k + 2] / (crop[k + 2] - m[0] - m[1])));
    if (push < 1.0001) return;
    frame.zoom = zoom * push;
    room.forEach((m, k) => {
      const start = crop[k] + m[0] + (crop[k + 2] * (1 - 1 / push) - m[0] - m[1]) / 2;
      frame.at[k] = (zoomAt[k] * (1 - 1 / zoom) + (start - crop[k] / push) / zoom) / (1 - 1 / frame.zoom);
    });
  }

  // Cadence : si l'appareil peine, on rend moins de pixels plutôt que de saccader ; s'il a de la marge, on lui en rend.
  function pace(real) {
    acc += real; frames++;
    if (acc < 1 || manual) return true;
    state.fps = Math.round(frames / acc);
    acc = 0; frames = 0;
    if (state.fps > cap * 1.2) cap = 60;
    if (state.fps < cap * 0.73 && quality > 0.5) {
      fast = 0;
      if (quality === 1) began = state.fps;
      if (++slow >= 2) { quality = Math.max(0.5, quality * 0.8); state.scale = quality; slow = 0; drops++; measure(); }
    } else if (state.fps < cap * 0.73 && state.fps >= 26 && state.fps < began * 1.15) {
      // Quatre fois moins de pixels sans une image de plus : la cadence est plafonnée par le navigateur, pas par la carte.
      cap = state.fps; quality = state.scale = 1; measure();
    } else {
      slow = 0;
      // Une remontée seulement, après une baisse due à un à-coup : si elle échoue, la résolution basse est la bonne.
      fast = state.fps >= cap * 0.95 && quality < 1 && drops < 2 ? fast + 1 : 0;
      if (fast >= 6) { fast = 0; quality = Math.min(1, quality * 1.25); state.scale = quality; measure(); }
    }
    // Garde-fou (config.guard) : trois secondes de suite sous 22 images par seconde, et le rendu cinéma
    // se retire ; trois de plus, et le relief rend la main à l'image d'origine. La résolution s'adapte
    // d'abord : le compte ne court qu'une fois celle-ci au plus bas, ou si la cadence est très loin du compte.
    if (config.guard) {
      low = state.fps < 22 && (quality <= 0.5 || state.fps < 12) ? low + 1 : 0;
      if (low >= 3) {
        low = 0;
        if (cine > 0) { cine = 0; state.guard = 'cine'; dropTargets(); measure(); } else { state.guard = 'off'; fail('slow'); return false; }
      }
    }
    return true;
  }

  // Éclairs lointains : deux lueurs brèves, espacées de plusieurs secondes, jamais plus de deux à la suite.
  function storm() {
    const e = config.flashes;
    if (!e) return;
    if (clock >= nextBolt) {
      const b = e.box || [0, 0, 1, 0.5], p = e.period || [7, 16];
      bolt = [b[0] + rnd() * (b[2] - b[0]), b[1] + rnd() * (b[3] - b[1]), 0, rnd() * 50];
      boltAt = clock; nextBolt = clock + p[0] + rnd() * (p[1] - p[0]);
    }
    const s = clock - boltAt;
    bolt[2] = s < 0 || s > 1.4 ? 0 : (Math.min(1, s / 0.03) * Math.exp(-s * 8) + (s > 0.19 ? 0.75 * Math.min(1, (s - 0.19) / 0.03) * Math.exp(-(s - 0.19) * 5) : 0)) * or(e.strength, 1);
  }

  function draw(now) {
    raf = 0;
    if (!gl || destroyed || (!W && !measure())) return;
    // Le pas d'animation est borné (pas de saut après une image longue), la cadence se mesure sur le temps réel.
    const real = last ? (now - last) / 1000 : 0.016, dt = Math.max(1e-3, Math.min(0.1, real));
    last = now; clock += dt;
    if (!pace(real)) return;
    // Une seule source pilote le cadre : le pointeur ou le doigt quand il est là, la dérive sinon.
    idle += ((held ? 0 : 1) - idle) * (1 - Math.exp(-dt / (held ? 0.18 : 0.9)));
    const tt = clock, PI2 = 2 * Math.PI;
    const dk = or(config.sway, 1), dx = (Math.sin(tt * PI2 / 19) * 0.55 + Math.sin(tt * PI2 / 7.3 + 1.2) * 0.1) * dk, dy = Math.sin(tt * PI2 / 13 + 0.8) * 0.3 * dk;
    introT += dt;
    const it = Math.min(1, introT / 3.6), sweep = Math.sin(Math.PI * it) * (1 - it) * or(config.intro, 1);
    const gx = target[0] * (1 - idle) + dx * idle - sweep * 1.5 * (config.introSide || 1);
    const gy = target[1] * (1 - idle) + dy * idle - scroll * 1.15;
    // La caméra s'avance à l'arrivée, respire au repos, et entre dans la scène au défilement.
    const gd = (drive.dolly == null ? ease(Math.min(1, introT / 3.2)) * 0.4 * dk + scroll * 0.8 : drive.dolly) + Math.sin(tt * PI2 / 23) * 0.14 * idle * dk + (held ? 0.12 : 0);
    dolly += (gd - dolly) * (1 - Math.exp(-dt / 0.35));
    const kf = 1 - Math.exp(-dt / (held ? 0.11 : 0.3));
    cam[0] += (gx - cam[0]) * kf;
    cam[1] += (gy - cam[1]) * kf;
    // Lumière : sous le pointeur, sinon elle suit lentement la dérive autour du point d'ancrage.
    const anchor = config.light || [0.5, 0.42], lk = 1 - Math.exp(-dt / 0.16);
    const lx = held ? light[0] : anchor[0] + dx * 0.16, ly = held ? light[1] : anchor[1] + dy * 0.12;
    state.lx = state.lx == null ? lx : state.lx + (lx - state.lx) * lk;
    state.ly = state.ly == null ? ly : state.ly + (ly - state.ly) * lk;
    lightK += ((held ? 1 : 0.42) - lightK) * (1 - Math.exp(-dt / 0.5));
    // La main : où elle est, et l'élan qu'elle donne aux herbes, aux étoffes, à la brume.
    heldK += ((held && touched ? 1 : 0) - heldK) * (1 - Math.exp(-dt / 0.35));
    if (touched) {
      const kt = 1 - Math.exp(-dt / 0.09), ox = touch[0], oy = touch[1];
      touch[0] += (light[0] - ox) * kt; touch[1] += (light[1] - oy) * kt;
      const asp = img.naturalWidth / img.naturalHeight, kv = 1 - Math.exp(-dt / 0.22);
      touch[2] += (clamp((touch[0] - ox) * asp / dt * 0.05, -0.02, 0.02) - touch[2]) * kv;
      touch[3] += (clamp((touch[1] - oy) / dt * 0.05, -0.02, 0.02) - touch[3]) * kv;
    }
    zoom += (or(drive.zoom, 1) - zoom) * (1 - Math.exp(-dt / 0.3));
    // Mise au point : sur ce que vise le pointeur, sinon sur le plan choisi par la page ou sur le sujet.
    const fz = held && clock - aimed < 1.6 ? depthAt(light[0], light[1]) : or(drive.focus, subjectZ);
    focusZ += (fz - focusZ) * (1 - Math.exp(-dt / (held ? 0.28 : 0.6)));
    state.focusZ = focusZ;
    // Gerbes nouvelles : une de temps en temps, quelque part dans le ciel libre.
    if (cine > 0 && life.sky && clock >= nextShot) {
      launch(life.sky[0] + rnd() * (life.sky[2] - life.sky[0]), life.sky[1] + rnd() * (life.sky[3] - life.sky[1]));
      nextShot = clock + 1.7 + rnd() * 2.6;
    }
    storm();
    paintFrame();
    state.cam = [cam[0], cam[1]];
    // Lire reduced.matches ici peut devancer l'événement « change » du navigateur, qui ne part alors plus :
    // c'est donc la boucle elle-même qui s'arrête et rend l'image d'origine.
    if (state.status === 'ready' && !manual) { if (running()) raf = root.requestAnimationFrame(draw); else stop(); }
  }

  function camera(u) {
    reframe();
    gl.uniform1f(u.uZoom, frame.zoom);
    gl.uniform2f(u.uZoomAt, frame.at[0], frame.at[1]);
    gl.uniform4f(u.uCrop, crop[0], crop[1], crop[2], crop[3]);
    // Regard déplacé vers la droite : le premier plan glisse vers la gauche.
    gl.uniform2f(u.uShift, -cam[0] * pxToUv[0], -cam[1] * pxToUv[1]);
    gl.uniform1f(u.uDolly, dolly * DOLLY * intensity * or(config.amplitude, 1));
    gl.uniform1f(u.uTime, clock);
    gl.uniform4f(u.uTouch, touch[0], touch[1], touch[2], touch[3]);
    gl.uniform1f(u.uHeld, heldK);
  }

  function paintFrame() {
    stale = false;
    const post = cine > 0 && targets && targets.ok, T = post ? targets.list : null, u = prog.u;
    gl.bindVertexArray(triangle);
    gl.useProgram(prog.pr);
    into(post ? T[0] : null);
    camera(u);
    gl.uniform1f(u.uFx, cine);
    gl.uniform1f(u.uWake, config.wake === false ? 9 : introT / 1.5);
    gl.uniform4fv(u.uShot, shots);
    gl.uniform4f(u.uWave, wave[0], wave[1], wave[2], wave[3]);
    gl.uniform4f(u.uBolt, bolt[0], bolt[1], bolt[2], bolt[3]);
    gl.uniform4fv(u.uRip, rip);
    gl.uniform2f(u.uGaze, cam[0], cam[1]);
    gl.uniform3f(u.uLight, state.lx, state.ly, lightK * Math.min(1, intensity) * or(config.lightGain, 1));
    for (let i = 0; i < layers.length; i++) copies(layers[i], clock + (layers[i].phase || 0), copyState, i * MAX_COPIES);
    gl.uniform4fv(u.uCopy, copyState);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (airs.length && cine > 0) {
      // Les particules gardent la profondeur de la scène : seule la couleur est mélangée.
      gl.bindVertexArray(quad);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.colorMask(true, true, true, false);
      for (const a of airs) {
        gl.useProgram(a.pr);
        camera(a.u);
        gl.uniform4f(a.u.uAirQ, focusZ, or(look.dof, 1.7) * cine, clamp((introT - 0.5) / 1.6, 0, 1) * cine, 0);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, a.count);
      }
      gl.disable(gl.BLEND); gl.colorMask(true, true, true, true);
      gl.bindVertexArray(triangle);
    }
    if (!post) return;
    gl.useProgram(blur.pr);
    pass(T[1], T[0], 1, 0); pass(T[2], T[1], 0, 1);
    pass(T[3], T[2], 1, 0); pass(T[4], T[3], 0, 1);
    pass(T[5], T[4], 1, 0); pass(T[6], T[5], 0, 1);
    const f = config.shafts;
    if (shaft && f) {
      // La source suit le relief : elle est peinte au loin.
      const far = or(config.far, 0) - or(config.focus, 0.4), sx = -cam[0] * pxToUv[0], sy = -cam[1] * pxToUv[1];
      const px = f.from[0] + sx * far, py = f.from[1] + sy * far;
      const x = ((px - frame.at[0]) * frame.zoom + frame.at[0] - crop[0]) / crop[2], y = ((py - frame.at[1]) * frame.zoom + frame.at[1] - crop[1]) / crop[3];
      gl.useProgram(shaft.pr);
      const reach = or(f.length, 0.75);
      into(T[7]); bind(U.post, T[4].t);
      gl.uniform4f(shaft.u.uSun, x, y, reach, canvas.width / canvas.height);
      gl.uniform4f(shaft.u.uCut, or(f.threshold, 0.32), or(f.front, 0.45), 1 / Math.pow(or(f.radius, 0.5), 2), 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      into(T[8]); bind(U.post, T[7].t);
      gl.uniform4f(shaft.u.uSun, x, y, reach * 0.12, 1);
      gl.uniform4f(shaft.u.uCut, 0, 0, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    into(null);
    gl.useProgram(comp.pr);
    bind(U.post, T[0].t); bind(6, T[2].t); bind(7, T[4].t); bind(U.b3, T[6].t);
    if (shaft && f) bind(U.shaft, T[8].t);
    const c = f && f.color || [1, 0.92, 0.8];
    gl.uniform1f(comp.u.uCut, f ? or(f.front, 0.45) : 1);
    gl.uniform4f(comp.u.uSh, c[0], c[1], c[2], shaft && f ? or(f.strength, 1) * cine : 0);
    gl.uniform4f(comp.u.uDof, focusZ, or(look.dof, 1.7) * cine, or(look.band, 0.13), or(look.maxBlur, 0.62));
    gl.uniform4f(comp.u.uGrade, or(look.bloomAt, 0.7), or(look.bloom, 0.55) * cine, or(look.vignette, 0.55) * cine, or(look.grain, 0.035) * cine);
    gl.uniform2f(comp.u.uRes, canvas.width, canvas.height);
    gl.uniform1f(comp.u.uTime, clock);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function running() { return enabled && visible && pageVisible && !(reduced && reduced.matches) && !destroyed; }
  function start() {
    if (state.status !== 'ready') return;
    if (!running()) { stop(); return; }
    canvas.style.opacity = '1';
    hero.setAttribute('data-relief', 'running');
    if (!raf && !manual) { last = 0; raf = root.requestAnimationFrame(draw); }
  }
  function stop() {
    if (raf) { root.cancelAnimationFrame(raf); raf = 0; }
    if (!manual) last = 0;   // une pause ne compte pas comme une image longue à la reprise
    // Mouvement réduit en cours de visite : même état qu'à l'arrivée, l'image d'origine seule.
    if (state.status === 'ready') hero.setAttribute('data-relief', reduced && reduced.matches ? 'reduced' : 'paused');
    // Mouvement réduit ou relief coupé : retour immédiat à l'image d'origine.
    if (!enabled || (reduced && reduced.matches)) canvas.style.opacity = '0';
  }

  function onPointer(e) {
    if (e.pointerType === 'touch' && !e.isPrimary) return;
    const r = hero.getBoundingClientRect();
    target[0] = clamp((e.clientX - r.left) / r.width, 0, 1) * 2 - 1;
    // Au doigt, seul l'axe horizontal pilote le regard : le vertical appartient au défilement.
    target[1] = e.pointerType === 'touch' ? 0 : clamp((e.clientY - r.top) / r.height, 0, 1) * 2 - 1;
    // La lumière se pose là où pointe le regard, en coordonnées de peinture.
    const at = paintAt(e.clientX, e.clientY);
    light[0] = at[0]; light[1] = at[1];
    if (!touched) { touch[0] = at[0]; touch[1] = at[1]; touched = true; }
    held = true; aimed = clock;   // la mise au point suit le pointeur tant qu'il bouge, puis revient au plan de la scène
    if (clock - ripAt[2] > 0.13 && Math.hypot(at[0] - ripAt[0], at[1] - ripAt[1]) > 0.018) ripple(at, 0.55);
  }
  function ripple(at, force) { const o = (ripN++ % 4) * 4; rip.set([at[0], at[1], clock + 40, force], o); ripAt = [at[0], at[1], clock]; }
  // Clic ou tape : une onde de lumière part du point touché ; dans le ciel libre, une gerbe y éclate.
  function onClick(e) {
    if (state.status !== 'ready' || cine <= 0 || !running()) return;
    if (e.target && e.target.closest && e.target.closest('a,button,input,select,textarea,label,summary')) return;
    const at = paintAt(e.clientX, e.clientY), z = depthAt(at[0], at[1]);
    wave = [at[0], at[1], z, clock + 1e-3];
    ripple(at, 1.3);
    if (life.sky && z < or(life.skyHide, 0.2) && at[1] < (life.water ? life.water[0] - 0.04 : 1)) launch(at[0], at[1]);
  }
  function onLeave() { held = false; }
  function onScroll() { const r = hero.getBoundingClientRect(); scroll = clamp(-r.top / Math.max(1, r.height), 0, 1); }
  function onResize() { if (state.status === 'ready' && measure() && !raf && running() && !manual) raf = root.requestAnimationFrame(draw); }
  // Changer la taille d'une toile l'efface : on la repeint avant que l'écran ne la montre vide, même en pause.
  function onBox() { onResize(); if (stale && gl && state.status === 'ready' && state.lx != null) paintFrame(); }
  function onVisibility() { pageVisible = !document.hidden; if (pageVisible) start(); else stop(); }
  function onReduced() { if (reduced.matches) stop(); else start(); }
  function onTouchEnd(e) { if (e.pointerType === 'touch') onLeave(); }

  let io = null, ro = null;
  const passive = { passive: true };
  function listen() {
    hero.addEventListener('pointermove', onPointer, passive);
    hero.addEventListener('pointerdown', onPointer, passive);
    hero.addEventListener('pointerleave', onLeave, passive);
    hero.addEventListener('pointerup', onTouchEnd, passive);
    hero.addEventListener('pointercancel', onLeave, passive);
    hero.addEventListener('click', onClick);
    root.addEventListener('scroll', onScroll, passive);
    root.addEventListener('resize', onResize, passive);
    // L'onglet a pu passer devant pendant le chargement des cartes.
    pageVisible = !document.hidden;
    document.addEventListener('visibilitychange', onVisibility);
    if (reduced) reduced.addEventListener('change', onReduced);
    io = new IntersectionObserver((entries) => {
      visible = entries[entries.length - 1].isIntersecting;
      if (visible) start(); else stop();
    }, { threshold: 0.02 });
    io.observe(hero);
    ro = new ResizeObserver(onBox); ro.observe(hero);
    // L'image peut changer de source (portrait ↔ paysage) : la scène est alors reconstruite par l'appelant.
  }

  function context() {
    const opts = { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: manual,
      // Sur le site (config.hardware) : pas de relief sans carte graphique, un rendu logiciel saccaderait.
      failIfMajorPerformanceCaveat: !!config.hardware };
    gl = canvas.getContext('webgl2', opts);
    if (gl && config.hardware && software(gl)) {
      const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
      gl = null;
    }
    if (!gl) return false;
    ext.parallel = gl.getExtension('KHR_parallel_shader_compile');
    // Couleurs au-delà du blanc entre les passes : les lumières rayonnent au lieu d'être coupées avant le halo.
    hdr = !config.exact && !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    return true;
  }

  // Les shaders partent à la compilation dès l'ouverture du contexte, pendant que les images arrivent.
  function compile(vert, frag) {
    const pr = gl.createProgram();
    const shaders = [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]].map(([type, src]) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(pr, s); return s; });
    gl.bindAttribLocation(pr, 0, 'p');
    gl.linkProgram(pr);
    return { pr, shaders, u: null };
  }
  function linked(p) {
    if (!gl.getProgramParameter(p.pr, gl.LINK_STATUS)) throw new Error(p.shaders.map((s) => gl.getShaderInfoLog(s)).join('\n') + (gl.getProgramInfoLog(p.pr) || ''));
    p.shaders.forEach((s) => gl.deleteShader(s));
    p.u = {};
    for (let i = 0, n = gl.getProgramParameter(p.pr, gl.ACTIVE_UNIFORMS); i < n; i++) { const name = gl.getActiveUniform(p.pr, i).name.replace(/\[0\]$/, ''); p.u[name] = gl.getUniformLocation(p.pr, name); }
    // Un réglage que ce tableau n'utilise pas n'existe pas dans son shader : l'écrire est sans effet.
    p.u = new Proxy(p.u, { get: (o, k) => (k in o ? o[k] : null) });
    return p;
  }
  function settled(list) {
    if (!ext.parallel) return Promise.resolve();
    return new Promise((resolve) => {
      const poll = () => { if (destroyed || !gl || gl.isContextLost() || list.every((p) => gl.getProgramParameter(p.pr, ext.parallel.COMPLETION_STATUS_KHR))) resolve(); else setTimeout(poll, 12); };
      poll();
    });
  }

  const coarse = mql('(pointer: coarse)'), small = !!(coarse && coarse.matches);
  function programs() {
    const exact = !!config.exact, rays = life.rays;
    const features = {
      steps: small ? 14 : 20, exact, relight: !exact, shadow: !exact && !small && config.shadows !== false,
      bursts: Math.min(6, (life.bursts || []).length), lamps: Math.min(4, (life.lamps || []).length), flows: Math.min(2, (life.flows || []).length),
      layers: layers.length, sky: life.sky ? 1 : 0, rays: rays && rays.strength > 0 ? 1 : 0, spark: config.spark && config.spark[1] > 0 ? 1 : 0,
      motes: config.motes && config.motes.alpha > 0 ? 1 : 0, water: life.water && life.water[2] > 0 ? 1 : 0, zones,
    };
    prog = compile(SCENE_VERT, sceneFrag(features));
    blur = compile(QUAD_VERT, BLUR_FRAG); comp = compile(QUAD_VERT, compFrag(exact));
    if (!exact) normals = compile(QUAD_VERT, NORMAL_FRAG);
    if (config.shafts) shaft = compile(QUAD_VERT, SHAFT_FRAG);
    airs = (config.air || []).map((entry, i) => { const o = airOf(entry), a = compile(airVert(o, 11 + i * 37), airFrag(o)); a.count = Math.max(1, Math.round(o.count * (small ? 0.6 : 1))); return a; });
    return settled([prog, blur, comp, normals, shaft].concat(airs).filter(Boolean));
  }

  function noise() {
    // Bruit reproductible : quatre valeurs indépendantes par case, 64 x 64, répété.
    const px = new Uint8Array(64 * 64 * 4); let s = 1234567;
    for (let i = 0; i < px.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; px[i] = s >>> 24; }
    return texture(U.noise, null, () => {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 64, 64, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    });
  }

  function init(paint, depth, back, mask, tex) {
    if (destroyed || !gl) return;
    if (gl.isContextLost()) return fail('context');
    try {
      linked(prog); linked(blur); linked(comp); airs.forEach(linked);
      if (normals) linked(normals);
      if (shaft) linked(shaft);
    } catch (e) { state.error = String(e && e.message || e).slice(0, 2000); return fail('shader'); }
    triangle = gl.createVertexArray(); quad = gl.createVertexArray();
    gl.bindVertexArray(triangle);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const pw = paint.naturalWidth || paint.width, ph = paint.naturalHeight || paint.height;
    try {
      // Niveaux réduits de la peinture : rendu plus propre en petit, teintes fondues du voisinage pour les matières.
      textures.img = texture(U.img, paint);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      // Une vague qui lit juste sous le bord y trouve l'eau en miroir, pas une traînée.
      if (!config.exact) { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT); }
      depthMap = depth;
      textures.depth = texture(U.depth, null, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, depth.width, depth.height, 0, gl.RED, gl.FLOAT, depth.data));
      textures.bound = texture(U.bound, null, () => {
        depth.levels.forEach((l, i) => gl.texImage2D(gl.TEXTURE_2D, i, gl.RG8, l.w, l.h, 0, gl.RG, gl.UNSIGNED_BYTE, l.data));
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, depth.levels.length - 1);
      });
      textures.tex0 = texture(U.tex0, tex[0] || null); textures.tex1 = texture(U.tex1, tex[1] || null);
      textures.back = texture(U.back, back || null);
      textures.mask = texture(U.mask, mask || null);
      textures.noise = noise();
      if (normals) {
        const nw = Math.min(pw, 1024), nh = Math.round(ph * nw / pw);
        textures.nrm = texture(U.nrm, null, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, nw, nh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null));
        const fb = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, textures.nrm, 0);
        gl.viewport(0, 0, nw, nh);
        gl.useProgram(normals.pr);
        gl.uniform1i(normals.u.uImg, U.img); gl.uniform1i(normals.u.uDepth, U.depth);
        gl.uniform2f(normals.u.uPx, 1 / pw, 1 / ph); gl.uniform2f(normals.u.uTexel, 1 / depth.width, 1 / depth.height);
        // La texture en cours d'écriture ne doit pas rester liée pendant la passe.
        gl.activeTexture(gl.TEXTURE0 + U.nrm); gl.bindTexture(gl.TEXTURE_2D, null);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb);
        gl.bindTexture(gl.TEXTURE_2D, textures.nrm);
      }
    } catch { return fail('texture'); }
    // Plan net : celui de la page, sinon celui du sujet désigné sur la peinture.
    subjectZ = focusZ = or(config.dofFocus, config.subject ? depthAt(config.subject[0], config.subject[1]) : or(config.focus, 0.4));
    settings(back, tex, depth, pw / ph);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); fail('context'); });
    // Une scène refermée pendant son montage n'a pas de taille : elle sera mesurée à sa réouverture.
    measure();
    if (config.insert) config.insert(canvas); else (config.host || img.parentNode).appendChild(canvas);
    state.status = 'ready';
    hero.setAttribute('data-relief', 'paused');
    listen();
    onScroll();
  }

  // Tout ce qui ne change pas d'une image à l'autre.
  function settings(back, tex, depth, aspect) {
    gl.useProgram(blur.pr); gl.uniform1i(blur.u.uSrc, U.post);
    gl.useProgram(comp.pr); gl.uniform1i(comp.u.uScene, U.post); gl.uniform1i(comp.u.uB1, 6); gl.uniform1i(comp.u.uB2, 7); gl.uniform1i(comp.u.uB3, U.b3); gl.uniform1i(comp.u.uShaft, U.shaft);
    if (shaft) { gl.useProgram(shaft.pr); gl.uniform1i(shaft.u.uSrc, U.post); }
    const pivot = config.pivot || [0.5, 0.5], focus = or(config.focus, 0.4);
    airs.forEach((a) => { gl.useProgram(a.pr); gl.uniform1i(a.u.uImg, U.img); gl.uniform1i(a.u.uDepth, U.depth); gl.uniform2f(a.u.uPivot, pivot[0], pivot[1]); gl.uniform1f(a.u.uFocus, focus); gl.uniform1f(a.u.uAspect, aspect); });
    gl.useProgram(prog.pr);
    const u = prog.u;
    gl.uniform1i(u.uImg, U.img); gl.uniform1i(u.uDepth, U.depth); gl.uniform1i(u.uTex0, U.tex0); gl.uniform1i(u.uTex1, U.tex1); gl.uniform1i(u.uBack, U.back);
    gl.uniform1i(u.uBound, U.bound); gl.uniform1i(u.uMask, U.mask); gl.uniform1i(u.uNoise, U.noise); gl.uniform1i(u.uNrm, U.nrm);
    gl.uniform1f(u.uBackOn, back ? 1 : 0);
    gl.uniform1f(u.uFocus, focus);
    gl.uniform2f(u.uTexel, 1 / depth.width, 1 / depth.height);
    gl.uniform1f(u.uAspect, aspect);
    gl.uniform2f(u.uPivot, pivot[0], pivot[1]);
    const lc = config.lightColor || [1, 0.88, 0.7];
    gl.uniform3f(u.uLightC, lc[0], lc[1], lc[2]);
    const box = new Float32Array(8), lay = new Float32Array(8), gate = new Float32Array([-1, 0, -1, 0]);
    layers.forEach((l, i) => {
      box.set(l.box, i * 4);
      if (l.lit) gate.set(l.lit, i * 2);
      lay.set([l.attach ? -1 : or(l.z, 0.5), or(l.behind, 9), l.blend === 'screen' ? 1 : 0, tex[i] ? 1 : 0], i * 4);
    });
    gl.uniform4fv(u.uBox, box); gl.uniform4fv(u.uLay, lay); gl.uniform2fv(u.uGate, gate);
    const spark = config.spark || [1, 0, 60, 1], dust = config.motes || { density: 8, fall: 0, alpha: 0, radius: 0.08, color: [1, 1, 1] };
    gl.uniform4f(u.uSpark, spark[0], spark[1], spark[2], spark[3]);
    gl.uniform4f(u.uPart, dust.density, dust.fall, dust.alpha, dust.radius);
    gl.uniform3f(u.uPartCol, dust.color[0], dust.color[1], dust.color[2]);
    // Scène vivante.
    const far = or(config.far, 0);
    const bursts = new Float32Array(24), burstC = new Float32Array(24), lamps = new Float32Array(16), lampC = new Float32Array(16);
    (life.bursts || []).slice(0, 6).forEach((b, i) => { bursts.set([b[0], b[1], b[2], b[3]], i * 4); burstC.set([or(b[5], 1), or(b[6], 0.85), or(b[7], 0.6), b[4] || 0], i * 4); });
    (life.lamps || []).slice(0, 4).forEach((l, i) => { lamps.set([l[0], l[1], l[2], l[3]], i * 4); lampC.set([or(l[4], 1), or(l[5], 0.85), or(l[6], 0.6), l[7] || 1], i * 4); });
    gl.uniform4fv(u.uBurst, bursts); gl.uniform4fv(u.uBurstC, burstC);
    const bk = life.burstK || [0.4, 1.6, 3, 1];
    gl.uniform4f(u.uBurstK, bk[0], bk[1], bk[2], bk[3]);
    gl.uniform4fv(u.uLamp, lamps); gl.uniform4fv(u.uLampC, lampC);
    gl.uniform4f(u.uSky, far + 0.02, or(life.skyHide, far + 0.2), life.sky ? (life.skyR || 0.16) : 0, life.warm ? 1 : 0);
    const water = life.water || [2, 0, 0];
    gl.uniform4f(u.uWater, water[0], water[1], water[2], 0);
    const rays = life.rays;
    if (rays) {
      gl.uniform4f(u.uRay, rays.from[0], rays.from[1], rays.angle, rays.spread);
      gl.uniform4f(u.uRayB, rays.strength, rays.z, rays.count || 9, or(rays.reach, 1.2));
      const rc = rays.color || [1, 1, 1];
      gl.uniform3f(u.uRayC, rc[0], rc[1], rc[2]);
    }
    const fBox = new Float32Array(8), fP = new Float32Array(8), fG = new Float32Array(8);
    (life.flows || []).slice(0, 2).forEach((fl, i) => {
      fBox.set(fl.box, i * 4);
      fP.set([fl.amp[0], fl.amp[1], fl.scale || 6, fl.speed || 0.3], i * 4);
      fG.set([or(fl.ref, -1), fl.lum ? fl.lum[0] : 0, fl.lum ? fl.lum[1] : 0, fl.kind || 1], i * 4);
    });
    gl.uniform4fv(u.uFlowBox, fBox); gl.uniform4fv(u.uFlowP, fP); gl.uniform4fv(u.uFlowG, fG);
  }

  hero.setAttribute('data-relief', 'pending');
  let later = null;
  if (reduced && reduced.matches && !config.loadWhenReduced) {
    // Mouvement réduit dès l'arrivée : rien n'est téléchargé tant que le réglage ne change pas.
    later = () => {
      if (destroyed || reduced.matches || state.status !== 'pending' || gl) return;
      reduced.removeEventListener('change', later); later = null;
      boot();
    };
    reduced.addEventListener('change', later);
    hero.setAttribute('data-relief', 'reduced');
  } else boot();

  // La cadence du navigateur, à vide, pendant que les images arrivent : un téléphone en économie d'énergie plafonne à 30.
  function idleRate() {
    const gaps = []; let before = 0;
    const beat = (now) => {
      if (before) gaps.push(now - before);
      before = now;
      if (state.status === 'pending' && !destroyed && gaps.length < 24) root.requestAnimationFrame(beat);
      else if (gaps.length > 3 && gaps.sort((a, b) => a - b)[gaps.length >> 2] > 28) cap = 30;
    };
    root.requestAnimationFrame(beat);
  }

  function boot() {
    // Le contexte d'abord : sans lui, rien n'est téléchargé.
    if (!context()) return fail('webgl');
    if (!manual) idleRate();
    const optional = (src) => (src ? loadBitmap(src).catch(() => null) : Promise.resolve(null));
    // Une image servie par un autre domaine sans accord de lecture ne peut pas devenir une texture :
    // config.cors en charge une copie lisible, à la même adresse (donc depuis le cache du navigateur).
    const paint = ready(img).then(() => (config.cors ? loadBitmap(img.currentSrc || img.src) : img));
    const depth = fetchBlob(config.depth).then((blob) => readDepth(blob, decodeBlob, !!config.exact));
    // La compilation part tout de suite ; si le contexte est déjà perdu, son erreur mène au repli comme les autres.
    const compiled = new Promise((resolve) => { resolve(programs()); });
    // Sans son masque, une fiche garde le relief et la lumière ; les matières restent immobiles.
    Promise.all([paint, depth, optional(config.back), optional(config.mask), Promise.all(layers.map((l) => optional(l.src))), compiled])
      .then((r) => { init(r[0], r[1], r[2], r[3], r[4]); for (const b of [r[0], r[2], r[3]].concat(r[4])) if (b && b.close) b.close(); })
      .catch((e) => { state.error = state.error || String(e && e.message || e); fail('load'); });
  }

  return {
    state, canvas,
    setEnabled(on) { enabled = !!on; if (enabled) start(); else stop(); },
    setIntensity(k) { intensity = k; if (state.status === 'ready') measure(); },
    // Rendu cinéma et scène vivante, de 0 (sans) à 1.
    setCine(k) {
      cine = clamp(k, 0, 1);
      if (state.status !== 'ready') return;
      measure();
      if (!raf && running() && !manual) raf = root.requestAnimationFrame(draw);
    },
    // La page pilote la caméra : avancée, zoom, plan net. Une valeur nulle rend la main au moteur.
    drive(o) { drive.dolly = o ? or(o.dolly, null) : null; drive.zoom = o ? or(o.zoom, null) : null; drive.focus = o ? or(o.focus, null) : null; },
    // Pour les captures : avance l'horloge d'un pas et rend une image.
    tick(ms) { if (state.status !== 'ready' || !manual) return; fake += ms; draw(fake); },
    // Pour les captures : impose le regard, l'heure et la lumière, puis rend une image.
    pose(c, time, lightAt) {
      if (state.status !== 'ready' || !manual) return;
      held = true; idle = 0; clock = time || 0; scroll = 0; introT = 1e3;
      cam = [c[0], c[1]]; target = [c[0], c[1]]; dolly = c[2] || 0; drive.dolly = dolly; nextShot = 1e9;
      if (lightAt) { light[0] = state.lx = lightAt[0]; light[1] = state.ly = lightAt[1]; lightK = or(lightAt[2], 1); }
      canvas.style.transition = 'none'; canvas.style.opacity = '1';
      last = 0; fake += 1e-3; draw(fake);
    },
    destroy() {
      destroyed = true; stop();
      for (const [name, fn] of [['pointermove', onPointer], ['pointerdown', onPointer], ['pointerleave', onLeave], ['pointercancel', onLeave], ['pointerup', onTouchEnd], ['click', onClick]]) hero.removeEventListener(name, fn);
      if (reduced) { reduced.removeEventListener('change', onReduced); if (later) reduced.removeEventListener('change', later); }
      root.removeEventListener('scroll', onScroll); root.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      if (io) io.disconnect(); if (ro) ro.disconnect();
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      hero.removeAttribute('data-relief');
      if (gl) { const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); }
    },
  };
}

export { mount };
