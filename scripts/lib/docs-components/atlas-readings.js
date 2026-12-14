const editions = require('./observatory-copy');
const atlas = require('../../../docs-src/config/symbol-atlas-six-assets.json');

const regions = {
  observatory: ['blog.why-we-dream-science', 'blog.rem-sleep-dreams', 'blog.why-we-forget-dreams'],
  forest: ['guide.dictionary', 'blog.dream-meanings', 'guide.most-common-dream-symbols'],
  ocean: ['blog.recurring-dreams-meaning', 'blog.dream-emotion-regulation-study', 'blog.stop-nightmares-guide'],
  isles: ['blog.lucid-dreaming-beginners-guide', 'blog.dream-control-problem-solving', 'blog.false-awakening-dreams'],
  library: ['guide.index', 'blog.dream-journal-guide', 'blog.index'],
};

const readings = new Map(Object.entries(regions).flatMap(([place, ids]) => ids.map(id => [id, place])));

// The last frame on the map and first frame of the reading use the same
// illustration, crop and vanishing point. Portraits are separately painted.
function passageArt(place, version) {
  const [subject, focus, foreground = subject] = {
    observatory: [null, '70% 45%', 'stars'],
    forest: ['tree', '50% 71%'],
    ocean: ['waves', '65% 43%'],
    isles: ['flying', '72% 31%'],
    library: ['library', '71% 53%'],
  }[place];
  const wide = subject ? atlas[subject].hero.webp[1200] : `/css/observatory/telescope.avif?v=${version}`;
  const tall = subject ? atlas[subject].portrait.webp[800] : wide;
  return { wide, tall, focus, layer: atlas[foreground].layer.webp[960] };
}

// Cross-document snapshots are disabled on this site. A short-lived, single-use
// handoff activates the matching painting before first paint on this route only.
// No inline CSS from storage, and no illustration request on an ordinary visit.
function renderArrival(id, lang, version) {
  const place = readings.get(id);
  if (!place || !editions[lang]) return '';
  const { wide, tall, focus } = passageArt(place, version);
  const local = id === regions.observatory[0];
  const arrival = `    <style>
      @media (prefers-reduced-motion: no-preference) {
        html.ob-arriving::after {
          content: ""; position: fixed; inset: 0; z-index: 2147483646; pointer-events: none;
          background: url("${wide}") ${focus}/cover no-repeat;
          transform-origin: ${focus}; opacity: 0;
          animation: ob-arrive 620ms cubic-bezier(.35,.04,.24,1);
        }
        @media (orientation: portrait) {
          html.ob-arriving::after { background-image: url("${tall}"); }
        }
        @keyframes ob-arrive {
          from { transform: scale(1.14); opacity: 1; }
          to { transform: scale(1.34); opacity: 0; }
        }
      }
    </style>`;
  if (local) return arrival;
  return `${arrival}
    <script>
      try {
        const key = 'noctalia:atlas-entry';
        const marker = sessionStorage.getItem(key);
        if (marker) {
          sessionStorage.removeItem(key);
          const [path, time] = JSON.parse(marker);
          const age = Date.now() - time;
          if (path === location.pathname && age >= 0 && age < 6000 &&
              matchMedia('(prefers-reduced-motion: no-preference)').matches) {
            const art = new Image();
            art.src = matchMedia('(orientation: portrait)').matches ? '${tall}' : '${wide}';
            const root = document.documentElement;
            const clear = () => root.classList.remove('ob-arriving');
            root.classList.add('ob-arriving');
            requestAnimationFrame(() => { if (!art.naturalWidth) clear(); });
            setTimeout(clear, 1000);
            window.addEventListener('pagehide', clear, { once: true });
          }
        }
      } catch {}
    </script>`;
}

module.exports = { regions, readings, passageArt, renderArrival };
