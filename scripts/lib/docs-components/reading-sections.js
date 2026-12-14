const { picture: symbolPicture } = require('./guide-scenes');
const { escapeHtml } = require('../docs-source-utils');
const { explorationLinks } = require('./exploration');
const { territoryFor, icons } = require('./atlas-readings');
const editions = require('./observatory-copy');

function readingNav(context, chapters, start) {
  const copy = editions[context.lang];
  const place = territoryFor(context.entryId);
  const map = explorationLinks(context).find(link => link.key === 'map');
  const territory = map ? `<a class="reading-region" href="${escapeHtml(map.href)}">
      <i data-lucide="${icons[place]}"></i>${escapeHtml(copy.regions[place].name.join(' '))}</a>` : '';
  const items = [{ id: start, label: copy.intro }, ...chapters].map(({ id, label }, i) =>
    `<li><a class="toc-link" href="#${escapeHtml(id)}"${i ? '' : ' aria-current="location"'}>${escapeHtml(label)}</a></li>`);
  return `<nav class="reading-nav" aria-label="${escapeHtml(copy.contents)}">
    ${territory}
    <details class="reading-index">
      <summary>${escapeHtml(copy.contents)} <i data-lucide="chevron-down"></i></summary>
      <ol>${items.join('\n')}</ol>
    </details>
  </nav>`;
}

function readingMotifs(items) {
  return `<div class="reading-motifs">
    ${items.map(({ heading, body }, i) => `<details${i === 0 ? ' open' : ''}>
      <summary>${heading}</summary>${body}
    </details>`).join('\n')}
  </div>`;
}

function heading(title, original) {
  if (Array.isArray(title) && title.length === 2 && title.every(part => typeof part === 'string' && part.trim())) {
    return `${escapeHtml(title[0])} <em>${escapeHtml(title[1])}</em>`;
  }
  const [first, rest] = original.split(/(?<=:)\s+(.+)/u);
  return rest && rest.length < 65
    ? `${escapeHtml(first)} <em>${escapeHtml(rest)}</em>` : escapeHtml(original);
}

function readingHeader(context, fields) {
  const { meta, lang } = context;
  const { title, subject, duration, dates, credit, topic, picture, nav, headingId } = fields;
  const copy = editions[lang];
  const name = meta.author ? escapeHtml(copy.by + ' ' + meta.author) : '';
  if (!dates.length && meta.publishedTime) {
    const date = new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: 'UTC' });
    dates.push(`<time datetime="${escapeHtml(meta.publishedTime)}">${date.format(new Date(meta.publishedTime))}</time>`);
  }
  const minutes = meta.reading?.minutes;
  const length = duration || (Number.isInteger(minutes) && minutes > 0 ? minutes + ' min' : '');
  const stamp = [name, dates[0]].filter(Boolean).join(' · ');
  const info = [credit, topic, ...dates.slice(1)].filter(Boolean).join('\n');
  return `<header class="reading-header" data-image-seo-hero="true">
    ${picture}
    ${nav}
    <div class="article-hero-copy">
      <div class="reading-topic"><i data-lucide="sparkle"></i>${escapeHtml(meta.reading?.topic || subject || copy.articles)}${length ? ' · ' + escapeHtml(length) : ''}</div>
      <h1${headingId ? ` id="${escapeHtml(headingId)}"` : ''}>${heading(meta.reading?.title, title)}</h1>
      <div class="article-hero-details">${info ? `<details class="reading-credit">
        <summary>${stamp}<i data-lucide="chevron-down"></i></summary>${info}
      </details>` : stamp}</div>
    </div>
  </header>`;
}

function readingIllustration(symbol) {
  return symbolPicture(symbol, '(max-width: 42rem) 100vw, 40rem', 'reading-scene');
}

module.exports = { readingNav, readingHeader, readingMotifs, readingIllustration };
