const { parseFragment, serializeOuter } = require('../../../apps/site/dependencies')('parse5');
const { escapeHtml } = require('../docs-source-utils');
const { readingNav, readingHeader, readingMotifs, readingIllustration } = require('./reading-sections');
const editions = require('./observatory-copy');

const attr = (node, key) => node?.attrs?.find(a => a.name === key)?.value;
const has = (node, cls) => attr(node, 'class')?.split(/\s+/).includes(cls);
const children = node => (node?.childNodes || []).filter(child => child.tagName);
const child = (node, tag) => children(node).find(el => el.tagName === tag);
const words = node => node?.value ?? (node?.childNodes || []).map(words).join('');
const label = node => words(node).trim().replace(/\s+/gu, ' ');
const html = node => node ? serializeOuter(node) : '';

const legacyAnswers = new Set([
  'Réponse rapide', 'Quick answer', 'Respuesta rápida', 'Kurzantwort',
  'Kurze Antwort', 'Risposta rapida', 'Risposta breve',
]);

function anchors(article) {
  const used = new Set();
  function visit(node) {
    if (attr(node, 'id')) used.add(attr(node, 'id'));
    children(node).forEach(visit);
  }
  visit(article);
  return (node, base) => {
    if (attr(node, 'id')) return attr(node, 'id');
    let id = base;
    for (let i = 2; used.has(id); i++) id = base + '-' + i;
    used.add(id);
    node.attrs.push({ name: 'id', value: id });
    return id;
  };
}

// Older editions supply hand-written anchors. More recent editions use
// either a prose column or individual sections. Keep their heading order.
function chaptersFor(blocks, toc, anchor, copy) {
  const links = [];
  function collect(node) {
    if (node.tagName === 'a' && attr(node, 'href')?.startsWith('#')) {
      links.push({ id: attr(node, 'href').slice(1), label: label(node).replace(/^\d+[.)]\s*/, '') });
    }
    children(node).forEach(collect);
  }
  if (toc) collect(toc);
  if (links.length) {
    if (blocks.some(el => attr(el, 'id') === 'sources') && !links.some(link => link.id === 'sources')) {
      links.push({ id: 'sources', label: copy.sources });
    }
    return links;
  }

  for (const block of blocks) {
    if (attr(block, 'data-content-hub-module') || block.tagName === 'aside') continue;
    const headings = block.tagName === 'h2' ? [block] : children(block).filter(el => el.tagName === 'h2');
    for (const h of headings) {
      const id = anchor(h, 'chapter-' + (links.length + 1));
      links.push({ id, label: label(h) });
    }
  }
  return links;
}

// Only fold the repeated list of dream examples. Similar grids in other
// articles contain comparisons that need to stay visible side by side.
function motifList(block) {
  if (!has(block, 'grid')) return html(block);
  const cards = children(block);
  if (!cards.length || !cards.every(node => has(node, 'dream-card') && child(child(node, 'div'), 'h3'))) {
    return html(block);
  }
  return readingMotifs(cards.map(card => ({
    heading: html(child(child(card, 'div'), 'h3')),
    body: children(card).slice(1).map(html).join('\n'),
  })));
}

function renderReading(source, context) {
  const { meta, lang } = context;
  if (meta.layout !== 'blogArticle' || meta.ogType !== 'article' || !editions[lang]) return source;
  const doc = parseFragment(source);
  const article = child(doc, 'article');
  const header = child(article, 'header');
  const copy = children(header).find(node => has(node, 'article-hero-copy'));
  const title = child(copy || header, 'h1');
  const picture = children(header).find(node => attr(node, 'data-image-seo-role') === 'editorial');
  if (!title || !picture) return source;
  const anchor = anchors(article);
  const blocks = children(article);
  const crumbs = blocks.find(el => el.tagName === 'nav' && !has(el, 'glass-panel'));
  const toc = blocks.find(el => el.tagName === 'nav' && has(el, 'glass-panel'));
  const byline = blocks.find(el => el.tagName === 'div' && has(el, 'items-center') && has(el, 'text-sm'));
  const prose = blocks.find(el => has(el, 'prose'));
  // Season-specific articles put the short answer inside the prose, after
  // a disclosure. Never treat an arbitrary first paragraph as the answer.
  const answer = blocks.find(el => attr(el, 'aria-labelledby') === 'quick-answer-title' && child(el, 'h2'))
    || children(prose).find(el => has(el, 'glass-panel') && legacyAnswers.has(label(child(el, 'h2'))) && child(el, 'p'));
  if (answer) {
    answer.attrs.push({ name: 'data-reading-answer', value: '' });
    anchor(child(answer, 'h2'), 'quick-answer-title');
    if (answer.parentNode === prose) prose.childNodes = prose.childNodes.filter(el => el !== answer);
  }
  const remaining = blocks.filter(el => ![crumbs, header, byline, answer, toc].includes(el));
  const chapters = chaptersFor(remaining, toc, anchor, editions[lang]);
  const recurring = context.entryId === 'blog.recurring-dreams-meaning';
  if (recurring) {
    const motifs = children(prose).find(el => attr(el, 'id') === 'top10');
    if (motifs) {
      const index = prose.childNodes.indexOf(motifs);
      prose.childNodes.splice(index, 0, ...parseFragment(readingIllustration('falling')).childNodes);
    }
  }
  const start = anchor(article, 'reading');
  const taxonomy = children(copy).find(el => has(el, 'article-hero-taxonomy'));
  const details = children(children(copy).find(el => has(el, 'article-hero-details')));
  const duration = details.length > 1 ? label(details.pop()).replace(/\s*min(?:utes?|uti)?\b.*/i, ' min') : '';
  const intro = children(header).filter(node => ![picture, copy, title].includes(node)).map(html).join('\n');
  const hero = readingHeader(context, {
    picture: html(picture), title: label(title), headingId: attr(title, 'id'),
    subject: label(child(taxonomy, 'span')), topic: html(child(taxonomy, 'a')),
    credit: html(byline), dates: details.map(html), duration,
    nav: readingNav(context, chapters, start),
  });
  const result = `<article class="reading" id="${escapeHtml(start)}">
    ${hero}
    ${html(answer)}
    ${intro ? `<div class="reading-intro">${intro}</div>` : ''}
    ${remaining.map(recurring ? motifList : html).join('\n')}
    ${crumbs ? `<div class="reading-crumbs">${html(crumbs)}</div>` : ''}
  </article>`;
  return doc.childNodes.map(node => node === article ? result : html(node)).join('\n');
}

module.exports = { renderReading };
