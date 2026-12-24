// Le relief sur une fiche du site : une balise <script type="application/json" id="symbol-relief-config"> donne les
// cadrages du héros et les scènes ; le relief suit l'image réellement affichée, et une seule scène à la fois.
import { mount } from './mount.js';

const root = window, STYLE_ID = 'symbol-relief-style';
const STYLE = '[data-relief]{touch-action:pan-y pinch-zoom}' +
  '[data-relief="running"] .slp-stage,[data-relief="paused"] .slp-stage{visibility:hidden}' +
  '@media print{.srl-canvas{display:none!important}}';

const merge = (...parts) => Object.assign({}, ...parts);
const fileOf = (src) => String(src || '').split(/[?#]/)[0].split('/').pop();
// Le cadrage de la page : object-position de l'image, lu au moment de mesurer.
const positionOf = (img) => () => {
  const m = /^(-?[\d.]+)% (-?[\d.]+)%$/.exec(root.getComputedStyle(img).objectPosition || '');
  return m ? [m[1] / 100, m[2] / 100] : [0.5, 0.5];
};

function site(page, SymbolRelief) {
  // Essais : window.SymbolReliefOptions = { software, unguarded, capture } avant le chargement de la page.
  const opts = root.SymbolReliefOptions || {};
  // Économie de données ou réseau très lent : la fiche garde ses images, sans les cartes du relief. Le navigateur
  // annonce souvent « 3g » par prudence au premier chargement : à une centaine de Ko au plus, le relief n'en tient pas compte.
  const net = root.navigator && root.navigator.connection;
  if (net && (net.saveData || /(^|-)2g$/.test(net.effectiveType || ''))) return;
  const common = { cors: true, hardware: !opts.software, guard: !opts.unguarded, capture: !!opts.capture, intensity: page.intensity, cine: page.cine, spark: page.spark, motes: page.motes, exact: page.exact };
  const api = { hero: null, scene: null };
  // Un appareil qui n'a pas tenu le relief n'est pas relancé au prochain changement de cadrage ou de scène.
  const spent = (relief) => !!relief && relief.state.status === 'off' && (relief.state.reason === 'slow' || relief.state.reason === 'webgl');
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID; style.textContent = STYLE;
    document.head.appendChild(style);
  }

  const hero = document.querySelector('.symbol-hero');
  const picture = hero && hero.querySelector('.symbol-hero-media'), img = picture && picture.querySelector('img');
  let shown = '';
  function viewOf() {
    const file = fileOf(img.currentSrc || img.src);
    for (const name in page.views) if (file.indexOf(page.views[name].match) === 0) return name;
    return '';
  }
  function mountHero() {
    const name = viewOf();
    if (name === shown || spent(api.hero)) return;
    if (api.hero) { api.hero.destroy(); api.hero = null; }
    shown = name;
    if (!name) return;   // la peinture affichée n'est pas un cadrage du pack (image de repli) : pas de relief
    const view = page.views[name], pivot = view.pivot || view.subject;
    api.hero = mount(hero, merge(common, { look: page.look }, view, {
      img, pivot, position: positionOf(img), introSide: pivot && pivot[0] > 0.5 ? 1 : -1,
      insert(canvas) { picture.insertAdjacentElement('afterend', canvas); },
    }));
    follow();
  }
  // En quittant le tableau, la caméra y entre un peu : le défilement la fait avancer vers le sujet.
  function follow() {
    if (!api.hero) return;
    const r = hero.getBoundingClientRect();
    const p = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height)));
    api.hero.drive(p < 0.015 ? null : { dolly: 0.4 + 1.1 * p, zoom: 1 + 0.12 * p * p * (3 - 2 * p) });
  }
  if (hero && img && page.views) {
    img.addEventListener('load', mountHero);
    root.addEventListener('scroll', follow, { passive: true });
    if (img.complete && img.naturalWidth) mountHero();
  }

  const scenes = [];
  let open = null;
  function mountScene(node) {
    if (node === open || spent(api.hero) || spent(api.scene)) return;
    const found = scenes.find((entry) => entry.node === node), im = node.querySelector('img');
    if (!found || !im) return;
    if (api.scene) api.scene.destroy();
    open = node;
    const { depth, focus, far, amplitude } = found.scene;
    api.scene = mount(node, merge(common, {
      img: im, depth, focus, far, amplitude, least: page.exact ? 15 : 0, pivot: [0.5, 0.5], light: [0.5, 0.4], position: positionOf(im), look: page.sceneLook,
      insert(canvas) { im.insertAdjacentElement('afterend', canvas); },
    }));
  }
  if (root.IntersectionObserver && page.scenes) {
    const near = new IntersectionObserver((entries) => {
      entries.forEach((entry) => { if (entry.isIntersecting) mountScene(entry.target); });
    }, { rootMargin: '240px 0px' });
    page.scenes.forEach((scene) => {
      const node = document.querySelector('[data-living-surface="' + scene.surface + '"]');
      if (node) { scenes.push({ node, scene }); near.observe(node); }
    });
  }
  SymbolRelief.page = api;
}

function boot(SymbolRelief) {
  const node = document.getElementById('symbol-relief-config');
  if (!node) return;
  let page;
  try { page = JSON.parse(node.textContent); } catch { return; }
  // Après le chargement de la page : le relief ne dispute rien à son premier affichage. Une page préparée à
  // l'avance par le navigateur attend d'être vraiment ouverte.
  const start = () => {
    if (document.readyState === 'complete') site(page, SymbolRelief);
    else root.addEventListener('load', () => site(page, SymbolRelief), { once: true });
  };
  if (document.prerendering) document.addEventListener('prerenderingchange', start, { once: true });
  else start();
}

export { boot };
