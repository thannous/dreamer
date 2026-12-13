const path = require('node:path');
const { renderDreamWriter } = require('./landing-dreams');
const { escapeHtml, readSourceDocument } = require('../docs-source-utils');
const { getLanguageTag, DOCS_SRC_DIR } = require('../docs-site-config');
const editions = require('./observatory-copy');
const { renderMap, observatoryNavigation } = require('./observatory-map');

function observatoryEdition(meta) {
  return meta.layout === 'blogArticle' && meta.pageId === 'blog.why-we-dream-science'
    ? editions[meta.lang] : null;
}

function observatoryHeader(meta) {
  const { landingDreams } = readSourceDocument(
    path.join(DOCS_SRC_DIR, 'content', 'pages', 'page.home', meta.lang + '.md')
  ).meta;
  return {
    actions: observatoryNavigation(observatoryEdition(meta), landingDreams.firstStar.personal),
    writer: renderDreamWriter(landingDreams),
  };
}

// Extract only the published front matter. The long-form body, FAQ, citations,
// related articles, disclosure and their stable deep links stay in the document.
function extract(source, pattern) {
  const match = source.match(pattern);
  if (!match) throw new Error(`Missing observatory article fragment: ${pattern}`);
  return match[1].trim();
}

function readingRail(toc, copy) {
  const entries = Array.from(toc.matchAll(/<a\b[^>]*href="#([^"]+)"[^>]*>([^<]+)<\/a>/g));
  if (entries.length !== copy.chapters.length) {
    throw new Error('Review the observatory chapter labels against the published table of contents');
  }
  const links = entries.map(([, id, text], i) => {
    const title = text.replaceAll('"', '&quot;');
    return `<li><a href="#${id}" title="${title}" aria-label="${copy.chapters[i]} · ${title}">${copy.chapters[i]}</a></li>`;
  });
  return `<div class="ob-rail">
    <nav class="ob-guide" aria-label="${copy.contents}">
      <a class="ob-back" href="#atlas"><i data-lucide="arrow-left"></i>${copy.back}</a>
      <details class="ob-chapters">
        <summary>${copy.contents} <i data-lucide="chevron-down"></i></summary>
        <ol>
          <li><a href="#article" aria-current="location">${copy.intro}</a></li>
          ${links.join('\n')}
          <li><a href="#sources">${copy.sources}</a></li>
        </ol>
      </details>
    </nav>
  </div>`;
}

function renderObservatory(source, context, assetVersion) {
  const { meta, lang } = context;
  const copy = observatoryEdition(meta);
  const crumbs = extract(source, /<!-- Breadcrumb -->\s*(<nav\b[\s\S]*?<\/nav>)/);
  const cover = extract(source, /(<header\b[\s\S]*?<\/header>)/);
  const byline = extract(source, /<!-- Author Byline.*?-->([\s\S]*?)<!-- Quick Answer/);
  const toc = extract(source, /<!-- Table of Contents -->\s*(<nav\b[\s\S]*?<\/nav>)/);
  const figure = extract(cover, /(<figure\b[\s\S]*?<\/figure>)/)
    .replace(' data-image-seo-role="editorial"', '')
    .replace('fetchpriority="high"', 'loading="lazy"')
    .replaceAll('sizes="100vw"', 'sizes="(min-width: 64rem) 40vw, 100vw"');

  const headline = extract(cover, /<h1\b[^>]*>([\s\S]*?)<\/h1>/);
  const title = extract(headline, /^([^?]+\?)/);
  if (!title.startsWith(copy.lead + ' ')) {
    throw new Error('Review the observatory title split for ' + lang);
  }
  const rest = headline.slice(title.length).trim();
  const minutes = extract(cover, /article-hero-details[\s\S]*?(\d+)\s*[Mm]in/);
  const topic = extract(cover, /article-hero-taxonomy[\s\S]*?(<a\b[^>]*>[^<]+<\/a>)/);
  const author = extract(byline, /<span class="block[^"]*">([\s\S]*?)<\/span>/);
  const date = new Intl.DateTimeFormat(getLanguageTag(lang), { dateStyle: 'long', timeZone: 'UTC' })
    .format(new Date(meta.publishedTime));
  const lead = extract(cover, /<p\b[^>]*>([\s\S]*?)<\/p>/);
  const paragraphs = lead.split(/(?<=\.)\s+(?=[^.]*\?)/).map(text => `<p>${text}</p>`).join('\n');

  const kicker = `<div class="ob-kicker">${copy.science}<span>${minutes} min</span></div>`;
  const question = `${copy.lead} <em>${title.slice(copy.lead.length).trim()}</em>`;
  const map = renderMap(context, copy, assetVersion, `${kicker}<p class="ob-title">${question}</p>`, title);
  const intro = `<header class="ob-intro">
    ${kicker}
    <h1 class="ob-title">${question}<span class="sr-only"> ${rest}</span></h1>
    <details class="ob-credit">
      <summary>${copy.by} ${escapeHtml(meta.author)} <time datetime="${meta.publishedTime}">${date}</time> <i data-lucide="chevron-down"></i></summary>
      <p>${author}</p>${topic}
    </details>
    ${paragraphs}
  </header>`;

  return source
    .replace(/<article\b[^>]*>/, () => `${map}\n<article id="article" tabindex="-1">\n${readingRail(toc, copy)}`)
    .replace(crumbs, '')
    .replace(cover, () => intro)
    .replace(byline, '')
    .replace(toc, '')
    .replace(/<h2 id="brain-activity">[^<]*<\/h2>/, heading => `${heading}\n${figure}`)
    .replace('</article>', () => `<div class="ob-crumbs">${crumbs}</div>\n</article>`);
}

module.exports = { observatoryEdition, observatoryHeader, renderObservatory };
