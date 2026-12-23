'use strict';

const { escapeHtml: esc } = require('../docs-source-utils');
const readings = require('../../../docs-src/config/symbol-scene-readings.json');

const controls = {
  fr: ['Plein écran', 'Fermer', 'Précédente', 'Suivante', 'Approfondir le sens', 'Gardez une trace de vos rêves'],
  en: ['Full screen', 'Close', 'Previous', 'Next', 'Explore the meaning', 'Keep a record of your dreams'],
  es: ['Pantalla completa', 'Cerrar', 'Anterior', 'Siguiente', 'Profundizar en el significado', 'Guarda tus sueños'],
  de: ['Vollbild', 'Schließen', 'Zurück', 'Weiter', 'Die Bedeutung vertiefen', 'Halte deine Träume fest'],
  it: ['Schermo intero', 'Chiudi', 'Precedente', 'Successiva', 'Approfondisci il significato', 'Conserva i tuoi sogni'],
  'pt-br': ['Tela cheia', 'Fechar', 'Anterior', 'Próxima', 'Explorar o significado', 'Registre seus sonhos'],
};

// These stock sentences recur in the older dictionary. Leave authored cautions and sources intact.
const reminders = [
  /That is a common (?:association|lead|reading), not a rule\.|These are common (?:associations|leads), not rules\./g,
  /Es una (?:asociación|pista|lectura) frecuente, no una regla\.|Son (?:asociaciones|pistas) frecuentes, no reglas\./g,
  /Das ist eine häufige (?:Verbindung|Spur|Lesart), keine Regel\.|Das sind häufige (?:Verbindungen|Spuren), keine Regeln\./g,
  /È (?:un[’']associazione|una pista|una lettura) frequente, non una regola\.|Sono (?:associazioni|piste) frequenti, non regole\./g,
  /É uma (?:associação|pista|leitura) frequente, não uma regra\.|São (?:associações|pistas) frequentes, não regras\./g,
  /C[’']est une (?:association|piste|lecture) fréquente, pas une règle\./g,
];
function clean(text) {
  return reminders.reduce((copy, pattern) => copy.replace(pattern, ''), text).replace(/ {2,}/g, ' ').trim();
}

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

const normalize = text => text.replace(/[\s\u202f]+/g, ' ').trim();
const plain = html => normalize(html.replace(/<[^>]*>/g, '').replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"'));
const key = text => normalize(text).toLowerCase().replace(/’/g, "'");

// Split only at sentence boundaries. Never cut up a link or inline markup.
function paragraphs(text) {
  const sentences = text.split(/(?<=[.!?])\s+(?=[¿¡\p{Lu}])/u);
  const out = [];
  for (const sentence of sentences) {
    if (!out.length || out.at(-1).length > 115 || (out.length === 1 && out[0].endsWith('?'))) out.push(sentence);
    else out[out.length - 1] += ' ' + sentence;
  }
  return out;
}

function catalogueReading({ symbol, lang, variations, choices, interpretation, contextHtml, sanitize, anchors }) {
  const data = symbol[lang];
  const intro = data.documentIntro;
  const blocks = interpretation.match(/<p>[\s\S]*?<\/p>/g) ?? [];
  if (!blocks.length || normalize(blocks.join('')) !== normalize(interpretation.replace(/<\/p>\s*<p>/g, '</p><p>'))) {
    throw new Error('Unsupported interpretation for ' + symbol.id + '/' + lang);
  }
  const find = choice => {
    const index = variations.findIndex(v => plain(v.context) === normalize(choice.variation));
    if (index < 0) throw new Error('Unknown scene ' + choice.variation + ' on ' + symbol.id);
    return index;
  };
  const art = new Map(choices.map(choice => [find(choice), choice]));
  const guided = new Map((intro?.scenes ?? []).map(choice => [find(choice), choice]));
  const links = new Map((intro?.links ?? []).map(choice => [find(choice), choice]));
  const order = [...new Set([...guided.keys(), ...art.keys(), ...variations.keys()])];
  const scenes = order.map(index => {
    const variation = variations[index];
    const painting = art.get(index);
    const prompt = guided.get(index);
    const link = links.get(index);
    const anchor = painting?.anchor ?? prompt?.anchor ?? link?.anchor ?? 'v-' + (index + 1);
    const title = prompt?.label || painting?.label || sanitize(variation.context);
    const body = paragraphs(clean(sanitize(variation.meaning)));
    const question = !prompt && body.length > 1 && body[0].endsWith('?') ? body.shift() : null;
    const heading = prompt?.question || question || sanitize(variation.context);
    return {
      id: anchor, title, heading, context: sanitize(variation.context),
      contextHtml: contextHtml(variation.context),
      linkLabel: link?.label ?? title, shortcut: !!link,
      paragraphs: prompt ? [prompt.excerpt, ...body] : body,
      role: painting ? 'scene-' + painting.id : null, cover: symbol.id,
      alt: painting ? sanitize(variation.context) : '',
      legacy: anchors.variation + '-' + anchor,
    };
  });

  // Noël has three additional, hand-picked paintings. Only the artwork travels between locales.
  const artwork = readings[symbol.id]?.fr?.scenes;
  if (artwork) {
    const extras = artwork.filter(item => item.cover !== symbol.id);
    const unpainted = scenes.filter(scene => !scene.role);
    if (unpainted.length !== extras.length) throw new Error('Review extra artwork for ' + symbol.id);
    for (const [index, scene] of unpainted.entries()) {
      const { role, cover, focus } = extras[index];
      Object.assign(scene, { role, cover, focus, alt: scene.context });
    }
  }

  const faq = (data.faq ?? []).map(item => {
    const question = sanitize(item.question);
    const answer = clean(sanitize(item.answer));
    // Direct readers only to a scene explicitly named by this question or its answer.
    const match = matchingScene(question, scenes) ?? matchingScene(answer, scenes);
    return { question, answer, scene: match?.id };
  });
  const [opening, ...rest] = blocks.map(clean);
  if (intro?.text && plain(opening) !== normalize(intro.text)) rest.unshift(opening);
  const more = rest.map(p => /^<p>(?:<strong>)?(Méthode|Method|Método|Methode|Metodo)\b/u.test(p)
    ? p.replace('<p>', '<p class="atlas-method">') : p).join('\n');
  // A single vignette leads into the interpretation. The dictionary excerpt
  // would generally repeat the very next sentence on the page.
  const vignette = !intro && opening.match(/^<p><strong>(.+?)<\/strong>\s+(.+)<\/p>$/s);
  const leadHtml = vignette ? vignette[1] : esc(clean(intro?.lead || data.shortDescription.split(/(?<=[.!?])\s+/)[0]));
  const first = vignette ? '<p>' + vignette[2] + '</p>' : intro?.text ? `<p>${esc(intro.text)}</p>` : opening;
  return {
    leadHtml, opening: first, more,
    scenes, faq, questions: data.askYourself, prompt: intro?.scenePrompt, heading: intro?.heading,
    related: symbol.relatedSymbols.slice(0, 6).map(id => ({ symbol: id })),
  };
}

// A match must contain a complete phrase. Short, ambiguous labels are not enough.
function matchingScene(text, scenes) {
  const phrase = key(text);
  return scenes.find(scene => {
    const title = key(scene.context);
    return title.length >= 5 && (' ' + phrase.replace(/[¿¡.,?!:;«»“”]/g, ' ') + ' ').includes(' ' + title + ' ');
  });
}

function prepareReading(options) {
  const { symbol, lang, symbols, living, relief, pack, maps, assets, anchors } = options;
  const custom = readings[symbol.id]?.[lang];
  const reading = custom || catalogueReading(options);
  let extra = 0;
  const scenes = reading.scenes.map(scene => {
    if (!scene.role) {
      // Only three variations have dedicated paintings in most packs. For other readings
      // use the symbol’s own scenery, never an arbitrarily assigned illustrated scene.
      const views = [...new Set([assets.hero, assets.portrait, options.illustrationView])].filter(view => view?.webp);
      const view = views[extra++ % views.length];
      const sizes = Object.keys(view.webp);
      return { ...scene, src: view.webp[sizes[1] ?? sizes[0]], thumb: view.webp[sizes[0]], ambient: true };
    }
    const expanded = scene.role + '-expanded';
    let source = assets;
    if (scene.cover !== symbol.id) {
      const borrowed = pack(scene.cover);
      source = borrowed.assets;
      for (const name of [scene.role, expanded]) {
        const surface = borrowed.surfaces.find(item => item.name === name);
        if (!surface) throw new Error('Missing reading surface: ' + name);
        living.surfaces.push(surface);
      }
      const depth = maps[scene.cover + '-' + scene.role];
      if (!relief || !depth) throw new Error('Missing depth for ' + scene.role);
      relief.scenes.push({ surface: expanded, depth, focus: scene.focus, far: 0.04 });
    }
    const depth = relief?.scenes.find(item => item.surface === expanded)?.depth;
    const image = source[scene.role]?.webp;
    if (!image?.[640]) throw new Error('Missing reading art: ' + scene.role);
    return {
      ...scene, src: image[640], thumb: image[320], depth,
      legacy: scene.legacy ?? anchors.variation + '-' + scene.role.slice(6),
    };
  });
  const related = reading.related.map(({ symbol: id, title }, index) => {
    const { assets: source, surfaces } = pack(id);
    const { slug, name: label } = symbols.find(item => item.id === id)[lang];
    const name = 'symbole-' + id;
    const landscape = surfaces.find(item => item.name === 'hero').scenes.landscape;
    living.surfaces.push({
      name, selector: `[data-living-surface="${name}"]`, img: 'img', clip: true,
      phase: (scenes.length + index) / 16, scenes: { [name]: landscape },
    });
    return { slug, title: title ?? label, name, src: source.hero.webp[400], depth: maps[id] };
  });
  const ids = new Set(scenes.map(scene => scene.id));
  const links = (reading.paragraphs ?? []).flat().filter(part => typeof part !== 'string');
  if (ids.size !== scenes.length || scenes.some(s => !/^[a-z0-9-]+$/.test(s.id) || !s.paragraphs.length)
    || [...links, ...reading.faq].some(item => item.scene && !ids.has(item.scene))) {
    throw new Error('Invalid scene links for ' + symbol.id + '/' + lang);
  }
  return { ...reading, scenes, related, custom: !!custom };
}

const arrow =
  '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>';
const expand =
  '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5"/></svg>';
const plus =
  '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round"><path d="M5 12h14"/><path class="vertical" d="M12 5v14"/></svg>';

function attributes(name, art) {
  return (name ? ` data-living-surface="${esc(name)}"` : '') + (art.depth ? ` data-plan="${esc(art.depth)}"` : '');
}
// reader.js mounts these images once the page has loaded, so none competes with the
// cover. Search engines and visitors without scripts read the copy in <noscript>.
const deferred = image => `<template>${image}</template><noscript>${image}</noscript>`;
// Should reader.js fail to load, its own tag mounts them. Firefox reports the failure while
// the page is still being read, before any of these images exists: the mount then waits.
const MOUNT_WITHOUT_READER = "var mount=function(){document.querySelectorAll('.mini > noscript, .paysage > noscript').forEach(function(copy){var art=copy.previousElementSibling;copy.remove();art.replaceWith(art.content)})};if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount()";
function thumbnail(name, art) {
  const image = `<img crossorigin="anonymous" width="80" height="54" loading="lazy" decoding="async" src="${esc(art.thumb ?? art.src)}" alt="">`;
  // An ambient view repeats the cover: without scripts it stays out, as its large copy does.
  const content = art.ambient ? `<template>${image}</template>` : deferred(image);
  return `<span class="mini"${attributes(name, art)}>${content}</span>`;
}

function sceneMarkup(scene, index) {
  const { id, role, src, alt, title, heading, context, contextHtml, paragraphs: body, legacy } = scene;
  const headingHtml = heading === context ? contextHtml : esc(heading);
  const contextLine = context && title !== context && heading !== context ? `<p class="scene-context">${contextHtml}</p>` : '';
  return `<button class="choix" type="button" aria-expanded="true" id="scene-${id}" aria-controls="texte-${index}" data-scene="${esc(role ? role.slice(6) : id)}" data-legacy="${esc(legacy)}">
      ${thumbnail(role, scene)}
      <span class="scene-label">${esc(title)}</span>${arrow}
    </button>
    <div class="detail" id="texte-${index}" aria-labelledby="scene-${id}" role="region">
      <div class="paysage${scene.ambient ? ' scenery' : ''}"${attributes(role && role + '-expanded', scene)}>
        ${deferred(`<img class="peinture" crossorigin="anonymous" width="640" height="360" src="${esc(src)}" alt="${esc(alt)}" loading="lazy" decoding="async">`)}
      </div>
      <div class="sens-scene">${contextLine}<h3${heading === title && !headingHtml.includes('<a ') ? ' class="repeat-title"' : ''}>${headingHtml}</h3>${body.map(p => `<p>${esc(p)}</p>`).join('')}</div>
    </div>`;
}

function meaningHtml(reading, moreLabel) {
  const { introduction, paragraphs: copy, opening, scenes, more } = reading;
  const link = (id, label) => `<a href="#scene-${id}">${esc(label)}</a>`;
  if (copy) return copy.map((parts, i) =>
    `<p>${i === 0 ? `<strong>${esc(introduction)}</strong>` : ''}${parts.map(part => typeof part === 'string' ? esc(part) : link(part.scene, part.label)).join('')}</p>`).join('');
  const chosen = scenes.some(s => s.shortcut) ? scenes.filter(s => s.shortcut) : scenes.slice(0, 3);
  const pending = new Set(chosen);
  // Link exact mentions within prose without touching existing editorial links.
  let insideLink = false;
  // Keep the first thought short, and leave authored links intact.
  const start = opening.replace(/^<p>([^<>]+?[.!?])\s+(?=[¿¡\p{Lu}])/u, '<p><strong class="first-thought">$1</strong> ');
  const prose = start.split(/(<[^>]+>)/).map(segment => {
    if (segment.startsWith('<')) {
      if (/^<a\b/.test(segment)) insideLink = true;
      if (segment === '</a>') insideLink = false;
      return segment;
    }
    if (insideLink) return segment;
    const scene = chosen.find(s => {
      if (!pending.has(s) || s.shortcut || s.context.length < 5) return false;
      const at = segment.toLowerCase().indexOf(s.context.toLowerCase());
      if (at < 0) return false;
      const adjacent = (segment[at - 1] ?? '') + (segment[at + s.context.length] ?? '');
      return !/[\p{L}\d]/u.test(adjacent);
    });
    if (!scene) return segment;
    const at = segment.toLowerCase().indexOf(scene.context.toLowerCase());
    pending.delete(scene);
    return segment.slice(0, at) + link(scene.id, segment.slice(at, at + scene.context.length)) + segment.slice(at + scene.context.length);
  }).join('');
  const shortcuts = [...pending].map(s => link(s.id, s.linkLabel)).join(' <span aria-hidden="true">·</span> ');
  return prose + (shortcuts ? `<p class="scene-links">${shortcuts}</p>` : '') +
    (more ? `<details class="reading-more"><summary>${esc(moreLabel)}${plus}</summary>${more}</details>` : '');
}

function renderReading(c, atlas) {
  const { lead, scenes, questions, faq, related, custom } = c.reading;
  const { anchors } = atlas;
  const { lang, t } = c;
  const [full, close, previous, next, moreLabel, keep] = controls[lang];
  const title = esc(c.symbolData.name);
  const sections = {
    meaning: c.reading.heading ?? t.section_interpretation,
    scenes: c.reading.prompt ?? atlas.scenes.title,
    questions: t.section_ask_yourself,
    ...(faq.length ? { faq: t.section_faq } : {}),
    [anchors.related]: t.section_related_symbols,
  };
  const display = text => esc(lang === 'fr' ? text.replace(/ ([?!:;])/g, '\u00a0$1') : text);
  const heading = id => `<h2 class="symbol-h2" id="atlas-${id}-title">${display(sections[id])}</h2>`;
  const answer = item => {
    const scene = item.scene && scenes.find(s => s.id === item.scene);
    return `<details class="faq-row">
      <summary>${esc(item.question)}${plus}</summary>
      <div class="answer"><p>${esc(item.answer)}</p>${scene ? `<a class="jump" href="#scene-${scene.id}">${esc(scene.title)} ${arrow}</a>` : ''}</div>
    </details>`;
  };
  const credits = custom ? '<p class="credits"><a href="/fr/methodologie-contenus-reves">Méthodologie des contenus</a> · <a href="/fr/a-propos">Thanh Chau</a></p>' : '';
  const html = `<article class="atlas" data-scene-reading>
    <div class="atlas-top">
      <nav class="atlas-rail" aria-labelledby="atlas-rail-title">
        <p class="atlas-kicker" id="atlas-rail-title">${esc(atlas.navLabel)}</p>
        <ol class="atlas-index">${Object.entries(sections).map(([id, label]) => `<li><a href="#${id}">${display(label)}</a></li>`).join('')}</ol>
      </nav>
      <div class="atlas-plate">
        <div class="atlas-reading">
          <p class="symbol-summary atlas-lead">${c.reading.leadHtml ?? esc(lead)}</p>
          <section id="meaning" class="symbol-meaning atlas-meaning" aria-labelledby="atlas-meaning-title" data-alias="${anchors.reading}">
            ${heading('meaning')}
            <div class="prose prose-invert prose-purple max-w-none leading-relaxed space-y-4">${meaningHtml(c.reading, moreLabel)}</div>
          </section>
        </div>
        ${atlas.decorHtml()}
        <section id="scenes" class="atlas-scenes" aria-labelledby="atlas-scenes-title" data-alias="${anchors.reflection}">
          <div class="titre-scenes">${heading('scenes')}
            <button type="button" class="open-scenes" aria-controls="lecteur" aria-haspopup="dialog">${expand}<span>${esc(full)}</span></button>
          </div>
          <p class="atlas-scenes-hint">${esc(atlas.scenes.hint)}</p>
          <div class="choix-scenes" style="--scene-count:${scenes.length}">${scenes.map(sceneMarkup).join('\n')}</div>
        </section>
      </div>
    </div>
    <section class="symbol-section recit" id="questions" aria-labelledby="atlas-questions-title">
      ${heading('questions')}
      <ul class="rows questions">${questions.map(text => `<li>${esc(text)}</li>`).join('')}</ul>
    </section>
    ${faq.length ? `<section class="symbol-section recit" id="faq" aria-labelledby="atlas-faq-title">
      ${heading('faq')}<div class="rows">${faq.map(answer).join('\n')}</div>
    </section>` : ''}
    <section id="${anchors.related}" data-alias="${anchors.further}" class="symbol-section recit reading-related" aria-labelledby="atlas-${anchors.related}-title">
      ${heading(anchors.related)}
      <div class="rows"><div class="associes-liens">${related.map(item => `<a href="/${lang}/${c.path}/${esc(item.slug)}">${thumbnail(item.name, item)}<span>${esc(item.title)}</span>${arrow}</a>`).join('\n')}</div>
        ${custom ? credits : c.relatedReadingCard + c.guide}
      </div>
    </section>
    <aside class="atlas-keep" id="${anchors.keepFinal}" data-alias="${anchors.keepInline}" aria-labelledby="${anchors.keepFinal}-title">
      <p class="atlas-keep-title" id="${anchors.keepFinal}-title">${esc(keep)}</p>
      <div>${c.conversionActions('final')}</div>
    </aside>
    <div class="mt-10 atlas-back"><a href="/${lang}/guides/${t.dictionary_slug}" class="symbol-back-link">${t.back_to_dictionary}</a></div>
  </article>
  <dialog id="lecteur" aria-label="${esc(atlas.scenes.title)} · ${title}">
    <div class="livre">
      <header><span id="compteur"></span><button aria-label="${esc(close)}" class="fermer" type="button">
        <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M5 5l14 14M5 19 19 5"/></svg>
      </button></header>
      <div class="planche" aria-live="polite" aria-atomic="true"></div>
      <footer><button type="button" class="precedente">${arrow}${esc(previous)}</button><button type="button" class="suivante">${esc(next)}${arrow}</button></footer>
    </div>
  </dialog>`;
  const sceneStyles = `
    <link rel="stylesheet" href="/css/symbol-reading.css?v=${c.version}">
    <script defer src="/js/symbol-reading/parallax.js?v=${c.version}"></script>
    <script defer src="/js/symbol-reading/reader.js?v=${c.version}" onerror="${esc(MOUNT_WITHOUT_READER)}"></script>`;
  return { html, sceneStyles };
}

module.exports = { prepareReading, renderReading, readingMaps };
