const path = require('node:path');
const { renderDreamWriter } = require('./landing-dreams');
const { escapeHtml, readSourceDocument } = require('../docs-source-utils');
const { getLanguageTag, DOCS_SRC_DIR } = require('../docs-site-config');
const editions = require('./observatory-copy');
const { illustrateChapters } = require('./observatory-scenes');
const { mapPicture, renderMap, observatoryNavigation } = require('./observatory-map');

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
      <a class="ob-open" href="#atlas"><i data-lucide="map"></i><span>${copy.explore}</span></a>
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
  const map = renderMap(context, copy, assetVersion);
  const intro = `<header class="ob-intro" data-image-seo-hero="true">
    <figure class="ob-room" data-image-seo-role="editorial">
      <picture class="ob-telescope">
        <source type="image/avif" srcset="/css/observatory/telescope.avif?v=${assetVersion}">
        <img src="/css/observatory/telescope.webp?v=${assetVersion}" width="1672" height="941" sizes="100vw" alt="${escapeHtml(copy.landscape)}" fetchpriority="high">
      </picture>
      <span class="ob-gallery" aria-hidden="true"></span>
    </figure>
    ${readingRail(toc, copy)}
    <div class="article-hero-copy">
    ${kicker}
    <h1 class="ob-title">${question}<span class="sr-only"> ${rest}</span></h1>
    <details class="ob-credit">
      <summary>${copy.by} ${escapeHtml(meta.author)} <time datetime="${meta.publishedTime}">${date}</time> <i data-lucide="chevron-down"></i></summary>
      <p>${author}</p>${topic}
    </details>
    </div>
  </header>`;

  const end = `<a class="ob-end ob-open" href="#atlas">
    ${mapPicture(assetVersion)}
    <span><i data-lucide="compass"></i>${copy.explore} <i data-lucide="arrow-up-right"></i></span>
  </a>`;
  const article = source
    .replace(/<article\b[^>]*>/, '<article id="article" tabindex="-1">')
    .replace(crumbs, '')
    .replace(cover, () => intro)
    .replace(byline, '')
    .replace(toc, () => `<div class="ob-lead">${paragraphs}</div>`)
    .replace('<!-- Related Symbols Start -->', () => `${end}\n<!-- Related Symbols Start -->`)
    .replace('</article>', () => `<div class="ob-crumbs">${crumbs}</div>\n</article>`);
  const reading = illustrateChapters(article, assetVersion)
    .replace(/(<h2 id="brain-activity">[^<]*<\/h2>[\s\S]*?<\/p>)/, paragraph => `${paragraph}\n${figure}`);
  return `${reading}\n${map}`;
}

module.exports = { observatoryEdition, observatoryHeader, renderObservatory };
