'use strict';

const { escapeHtml: esc } = require('../docs-source-utils');
const readings = require('../../../docs-src/config/symbol-scene-readings.json');

// A web reading can also draw on existing illustrations from a different
// symbol. Keep the original motion layers, only borrowing the named surface.
function readingMaps(address) {
  const maps = {};
  for (const [id, locales] of Object.entries(readings)) {
    for (const { scenes, related } of Object.values(locales)) {
      for (const { cover, role } of scenes) {
        if (cover !== id) maps[cover + '-' + role] = address(id, cover + '-' + role + '.png');
      }
      for (const { symbol } of related) maps[symbol] = address(id, symbol + '-hero.png');
    }
  }
  return maps;
}

function prepareReading({ id, lang, symbols, living, relief, pack, maps }) {
  const reading = readings[id]?.[lang];
  if (!reading) return null;
  const scenes = reading.scenes.map((scene) => {
    const { assets, surfaces } = pack(scene.cover);
    const expanded = scene.role + '-expanded';
    if (scene.cover !== id) {
      for (const name of [scene.role, expanded]) {
        const surface = surfaces.find((item) => item.name === name);
        if (!surface) throw new Error('Missing reading surface: ' + name);
        living.surfaces.push(surface);
      }
      relief.scenes.push({ surface: expanded, depth: maps[scene.cover + '-' + scene.role], focus: scene.focus, far: 0.04 });
    }
    const map = relief.scenes.find((item) => item.surface === expanded);
    if (!map || !assets[scene.role]?.webp[640]) throw new Error('Missing reading art: ' + scene.role);
    return { ...scene, src: assets[scene.role].webp[640], depth: map.depth };
  });
  const related = reading.related.map(({ symbol, title }, index) => {
    const { assets, surfaces } = pack(symbol);
    const slug = symbols.find((item) => item.id === symbol)[lang].slug;
    const name = 'symbole-' + slug;
    const landscape = surfaces.find((item) => item.name === 'hero').scenes.landscape;
    living.surfaces.push({
      name,
      selector: `[data-living-surface="${name}"]`,
      img: 'img',
      clip: true,
      phase: (scenes.length + index) / 14,
      scenes: { [name]: landscape },
    });
    const map = maps[symbol];
    return { slug, title, name, src: assets.hero.webp[400], depth: map };
  });
  const ids = new Set(scenes.map((scene) => scene.id));
  const links = reading.paragraphs.flat().filter((part) => typeof part !== 'string');
  if (
    ids.size !== scenes.length ||
    scenes.some((s) => !/^[a-z0-9-]+$/.test(s.id) || !links.some((l) => l.scene === s.id)) ||
    [...links, ...reading.faq].some((item) => !ids.has(item.scene))
  )
    throw new Error('Invalid scene links for ' + id);
  return { ...reading, scenes, related };
}

const arrow =
  '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>';
const expand =
  '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5"/></svg>';
const plus =
  '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round"><path d="M5 12h14"/><path class="vertical" d="M12 5v14"/></svg>';

function thumbnail(name, art) {
  return `<span class="mini" data-living-surface="${esc(name)}" data-plan="${esc(art.depth)}"><img crossorigin="anonymous" width="80" height="54" loading="lazy" src="${esc(art.src)}" alt=""></span>`;
}

function sceneMarkup(scene, index) {
  const { id, role, src, depth, alt, title, heading, paragraphs } = scene;
  return `<button class="choix" type="button" aria-expanded="true" id="scene-${id}" aria-controls="texte-${index}" data-scene="${esc(role.slice(6))}">
      ${thumbnail(role, scene)}
      <span>${esc(title)}</span>${arrow}
    </button>
    <div class="detail" id="texte-${index}" aria-labelledby="scene-${id}" role="region">
      <div class="paysage" data-living-surface="${esc(role)}-expanded" data-plan="${esc(depth)}">
        <img class="peinture" crossorigin="anonymous" width="640" height="360" src="${esc(src)}" alt="${esc(alt)}" loading="lazy">
      </div>
      <div class="sens-scene"><h3>${esc(heading)}</h3>${paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')}</div>
    </div>`;
}

function renderReading(c, atlas) {
  const { lead, introduction, paragraphs, scenes, questions, faq, related } = c.reading;
  const title = esc(c.symbolData.name);
  const sections = {
    meaning: 'Que signifie-t-il ?',
    scenes: 'Scènes courantes',
    questions: 'Questions à se poser',
    faq: 'FAQ',
    associes: 'Symboles associés',
  };
  const heading = (id) => `<h2 class="symbol-h2" id="atlas-${id}-title">${sections[id]}</h2>`;
  const paragraph = (parts, i) =>
    `<p>${i === 0 ? `<strong>${esc(introduction)}</strong>` : ''}${parts.map((part) => (typeof part === 'string' ? esc(part) : `<a href="#scene-${part.scene}">${esc(part.label)}</a>`)).join('')}</p>`;
  const answer = (item) => `<details class="faq-row">
      <summary>${esc(item.question)}${plus}</summary>
      <div class="answer"><p>${esc(item.answer)}</p>
        <a class="jump" href="#scene-${item.scene}">${esc(scenes.find((s) => s.id === item.scene).title)} ${arrow}</a>
      </div>
    </details>`;
  const html = `<article class="atlas" data-scene-reading>
    <div class="atlas-top">
      <nav class="atlas-rail" aria-labelledby="atlas-rail-title">
        <p class="atlas-kicker" id="atlas-rail-title">${esc(atlas.navLabel)}</p>
        <ol class="atlas-index">${Object.entries(sections)
          .map(([id, label]) => `<li><a href="#${id}">${label}</a></li>`)
          .join('')}</ol>
      </nav>
      <div class="atlas-plate">
        <div class="atlas-reading">
          <p class="symbol-summary atlas-lead">${esc(lead)}</p>
          <section id="meaning" class="symbol-meaning atlas-meaning" aria-labelledby="atlas-meaning-title">
            ${heading('meaning')}
            <div class="prose prose-invert prose-purple max-w-none leading-relaxed space-y-4">${paragraphs.map(paragraph).join('')}</div>
          </section>
        </div>
        ${atlas.decorHtml()}
        <section id="scenes" class="atlas-scenes" aria-labelledby="atlas-scenes-title">
          <div class="titre-scenes">${heading('scenes')}
            <button type="button" class="open-scenes" aria-controls="lecteur" aria-haspopup="dialog" aria-label="Plein écran pour les scènes de ${title}">${expand}<span>Plein écran</span></button>
          </div>
          <p class="atlas-scenes-hint">Choisissez la scène qui ressemble à votre rêve.</p>
          <div class="choix-scenes">${scenes.map(sceneMarkup).join('\n')}</div>
        </section>
      </div>
    </div>
    <section class="symbol-section recit" id="questions" aria-labelledby="atlas-questions-title">
      ${heading('questions')}
      <ul class="rows questions">${questions.map((text) => `<li>${esc(text)}</li>`).join('')}</ul>
    </section>
    <section class="symbol-section recit" id="faq" aria-labelledby="atlas-faq-title">
      ${heading('faq')}<div class="rows">${faq.map(answer).join('\n')}</div>
    </section>
    <section id="associes" class="symbol-section recit" aria-labelledby="atlas-associes-title">
      ${heading('associes')}
      <div class="rows"><div class="associes-liens">${related.map((item) => `<a href="/fr/symboles/${esc(item.slug)}">${thumbnail(item.name, item)}<span>${esc(item.title)}</span>${arrow}</a>`).join('\n')}</div>
        <p class="credits"><a href="/fr/methodologie-contenus-reves">Méthodologie des contenus</a> · <a href="/fr/a-propos">Thanh Chau</a></p>
      </div>
    </section>
    <aside class="atlas-keep" id="garder-noctalia" aria-labelledby="garder-noctalia-title">
      <p class="atlas-keep-title" id="garder-noctalia-title">Gardez une trace de vos rêves</p>
      <div>${c.conversionActions('final')}</div>
    </aside>
    <div class="mt-10 atlas-back"><a href="/fr/guides/${c.t.dictionary_slug}" class="symbol-back-link">${c.t.back_to_dictionary}</a></div>
  </article>
  <dialog id="lecteur" aria-label="Scènes de ${title}">
    <div class="livre">
      <header><span id="compteur"></span><button aria-label="Fermer" class="fermer" type="button">
        <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M5 5l14 14M5 19 19 5"/></svg>
      </button></header>
      <div class="planche" aria-live="polite" aria-atomic="true"></div>
      <footer><button type="button" class="precedente">${arrow}Précédente</button><button type="button" class="suivante">Suivante${arrow}</button></footer>
    </div>
  </dialog>`;
  const sceneStyles = `
    <link rel="stylesheet" href="/css/symbol-reading.css?v=${c.version}">
    <script defer src="/js/symbol-reading/parallax.js?v=${c.version}"></script>
    <script defer src="/js/symbol-reading/reader.js?v=${c.version}"></script>`;
  return { html, sceneStyles };
}

module.exports = { prepareReading, renderReading, readingMaps };
