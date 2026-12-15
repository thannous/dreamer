const { renderReverie } = require('./reverie');
const { escapeHtml } = require('../docs-source-utils');

// Coordinates and symbol IDs are shared with the flight animation. Translations
// can move a marked word within the sentence without changing the map.
const STARS = {
  falling: { id: 1, x: 18, y: 31 },
  flying: { id: 2, x: 50, y: 16 },
  ocean: { id: 14, x: 82, y: 32 },
  chase: { id: 13, x: 17, y: 69 },
  door: { id: 10, x: 51, y: 81 },
  forest: { id: 15, x: 82, y: 67 },
};

const DREAMS = [
  { id: 'harbour', emotion: 'serenity', symbols: ['flying', 'ocean'] },
  { id: 'floating', emotion: 'serenity', symbols: ['falling', 'flying'] },
  { id: 'doors', emotion: 'fear', symbols: ['chase', 'forest', 'door'] },
];

function renderEntry({ id, emotion, symbols }, copy, names) {
  const story = copy[id];
  const title = escapeHtml(story.title);
  const date = escapeHtml(story.date);
  const ids = symbols.map(key => STARS[key].id).join(',');
  const meta = `<p class="oh-dream-meta"><time>${date}</time><span class="oh-emotion" data-emotion="${emotion}">${escapeHtml(story.emotion)}</span></p>`;
  // One localized excerpt supplies the journal text as well as the flying words.
  const parts = story.excerpt.map(part => {
    if (typeof part === 'string') return { text: escapeHtml(part) };
    const [key] = Object.keys(part);
    if (!symbols.includes(key)) throw new Error(`Unknown symbol ${key} in dream ${id}`);
    return { text: escapeHtml(part[key]), star: STARS[key].id };
  });
  const excerpt = parts.map(({ text }) => text).join('');
  const marked = parts.map(({ text, star }) => star === undefined
    ? text : `<mark class="oh-sym-word" data-sym="${star}">${text}</mark>`).join('');
  const open = escapeHtml(copy.open);
  return {
    id, title, date, symbols,
    card: `<li class="oh-dream-slot">
      <article class="oh-dream" id="dream-${id}" data-symbols="${ids}" data-emotion="${emotion}">
        <img class="oh-dream-img" src="/img/dreams/${id}-480w.webp" data-full="/img/dreams/${id}-800w.webp" width="480" height="600" loading="lazy" decoding="async" alt="">
        <div class="oh-dream-body">
          ${meta}
          <h3 class="oh-dream-title">${title}</h3>
          <p class="oh-dream-excerpt" data-insight="${escapeHtml(story.insight)}" data-question="${escapeHtml(story.question)}">${excerpt}</p>
          <details class="oh-dream-more">
            <summary>${open}</summary>
            <p class="oh-dream-rest">${escapeHtml(story.rest)}</p>
          </details>
          <ul class="oh-dream-symbols" aria-label="${escapeHtml(copy.labels.symbols)}">${symbols.map(key => `<li>${escapeHtml(names[key].name)}</li>`).join('')}</ul>
        </div>
        <button class="oh-dream-open" type="button" aria-label="${open} · ${title}" hidden></button>
      </article>
    </li>`,
    account: `<li class="oh-starmap-dream" data-symbols="${ids}">
      ${meta}
      <h3 class="oh-starmap-title">${title}</h3>
      <p class="oh-starmap-text">${marked}</p>
    </li>`,
  };
}

function renderLines({ symbols }, index) {
  return symbols.flatMap((first, i) => symbols.slice(i + 1).map(second => {
    const a = STARS[first];
    const b = STARS[second];
    const line = `data-a="${a.id}" data-b="${b.id}" d="M${a.x} ${a.y} L${b.x} ${b.y}" pathLength="1"`;
    return `<path class="oh-link" data-dream="${index}" ${line} style="--w:1.6"/><path class="oh-link-tip" ${line}/>`;
  })).join('');
}

function renderStar(key, entries, names, tooltip) {
  const { id, x, y } = STARS[key];
  const related = entries.filter(entry => entry.symbols.includes(key));
  const neighbors = related.flatMap(entry => entry.symbols).filter(other => other !== key);
  const classes = ['oh-star-item', ...neighbors.map(other => 'nb-' + STARS[other].id), y < 50 ? 'is-card-below' : 'is-card-above'];
  if (x < 30) classes.push('is-card-right');
  if (x > 70) classes.push('is-card-left');
  return `<li class="${classes.join(' ')}" data-sym="${id}" style="--x:${x}%;--y:${y}%;--c:${related.length}">
    <button class="oh-star" type="button" aria-describedby="oh-star-card-${id}">
      <img src="/img/starmap/${key === 'chase' ? 'chased' : key}-160w.webp" width="80" height="80" alt="" loading="lazy" decoding="async">
      <span class="oh-star-name">${escapeHtml(names[key].name)}</span>
    </button>
    <div class="oh-star-card" id="oh-star-card-${id}" role="tooltip">
      <p class="oh-star-card-title">${escapeHtml(tooltip)}</p>
      <ul>${related.map(({ date, title }) => `<li><time>${date}</time> ${title}</li>`).join('')}</ul>
    </div>
  </li>`;
}

function renderDreamWriter(copy) {
  const { writer } = copy;
  return `<dialog class="oh-writer" data-first-star="${escapeHtml(JSON.stringify(copy.firstStar))}" aria-labelledby="oh-writer-title" aria-describedby="oh-writer-note" data-lenis-prevent>
      <button class="oh-writer-close" type="button" aria-label="${escapeHtml(copy.labels.close)}">×</button>
      <h2 id="oh-writer-title">${escapeHtml(writer.heading)}</h2>
      <p id="oh-writer-note">${escapeHtml(writer.note)}</p>
      <iframe class="oh-writer-page" title="${escapeHtml(copy.write)}" sandbox="allow-scripts allow-downloads" referrerpolicy="no-referrer" data-clarity-mask="true"></iframe>
      <template class="oh-writer-sheet">
        <textarea autocomplete="off" spellcheck="false" aria-label="${escapeHtml(copy.write)}" placeholder="${escapeHtml(writer.prompt)}"></textarea>
        <button type="button" disabled>${escapeHtml(writer.save)}</button>
      </template>
    </dialog>`;
}

function renderDreams(context) {
  const { landingDreams: copy, landingSymbols: names } = context.meta;
  const entries = DREAMS.map(dream => renderEntry(dream, copy, names));
  const understand = escapeHtml(copy.understand);
  const dust = Array.from({ length: 40 }, (_, i) =>
    `<circle cx="${(i * 149) % 400}" cy="${(i * i * 19 + 27) % 300}" r="${i % 5 ? '.7' : '1.2'}"/>`).join('');
  return `<section class="oh-section oh-dreams" data-chapter="dream" data-labels="${escapeHtml(JSON.stringify(copy.labels))}">
    <div class="oh-section-head reveal">
      <h2 class="oh-h2">${escapeHtml(copy.illustrate)}</h2>
      <p class="oh-h2 oh-dreams-heading-end">${understand}</p>
    </div>
    <div class="oh-dreamspace">
      <div class="oh-dreamspace-pin">
        <div class="oh-dreamspace-stage">
          <button class="oh-dream-write" type="button" aria-haspopup="dialog" hidden>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
              <path d="M3 21 16 8m-11 11 1-7L15 3a4.25 4.25 0 0 1 6 6l-4 4h-4l2 2-3 3-7 1Z"/>
            </svg>
            <span>${escapeHtml(copy.write)}</span>
          </button>
          <ul class="oh-dream-list" role="list">${entries.map(entry => entry.card).join('\n')}</ul>
        </div>
        <p class="oh-h2 oh-dreams-closing reveal">${understand}</p>
      </div>
    </div>
    ${renderReverie(context)}
    ${renderDreamWriter(copy)}
  </section>
  <section class="oh-section oh-understand" data-chapter="understanding">
    <div class="oh-section-head reveal">
      <div><h2 class="oh-h2">${escapeHtml(copy.mapTitle)}</h2></div>
      <div>
        <p class="oh-lede">${escapeHtml(copy.mapDescription)}</p>
        <p class="oh-starmap-hint">${escapeHtml(copy.mapHint)}</p>
      </div>
    </div>
    <div class="oh-starmap">
      <div class="oh-starmap-stage">
        <div class="oh-starmap-story">
          <ol class="oh-starmap-dreams">${entries.map(entry => entry.account).join('\n')}</ol>
        </div>
        <div class="oh-starmap-map">
          <svg class="oh-starmap-sky" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">${dust}</svg>
          <svg class="oh-starmap-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">${entries.map(renderLines).join('')}</svg>
          <ul class="oh-starmap-stars">${Object.keys(STARS).map(key => renderStar(key, entries, names, copy.tooltip)).join('\n')}</ul>
        </div>
      </div>
    </div>
  </section>`;
}

module.exports = { renderDreams, renderDreamWriter };
