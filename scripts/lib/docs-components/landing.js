const { escapeHtml } = require('../docs-source-utils');
const { getAndroidStoreUrl } = require('../docs-site-config');
const { horizon, renderLandscape, renderSymbolIndex } = require('./landing-atlas');
const { renderDreams } = require('./landing-dreams');

// The preview links to the very same entries as the night journey. Their
// translations, artwork, transcription and symbols all live in page.home.
const SAMPLES = ['harbour', 'doors', 'floating'];

// The example at dawn follows the same story as the first journal entry.
// The waveform is illustrative. No microphone is accessed on the site.
function renderVoice(copy) {
  const bars = [14, 23, 40, 26, 54, 72, 48, 24, 43, 61, 83, 100, 65, 36, 57, 78, 45, 28, 42, 64, 34, 24, 14];
  const text = copy.harbour.excerpt.map(part => typeof part === 'string' ? part : Object.values(part)[0]).join('');
  return `<div class="oh-wake-object reveal">
      <figure class="oh-rec">
        <figcaption class="oh-rec-head"><i data-lucide="mic"></i>${escapeHtml(copy.labels.transcript)}</figcaption>
        <div class="oh-rec-wave" aria-hidden="true">${bars.map((h, i) => `<span style="--h:${h}%;--i:${i}"></span>`).join('')}</div>
        <blockquote class="oh-rec-text">${text.split(' ').map((word, i) => `<span class="oh-rec-word" style="--i:${i}">${escapeHtml(word)}</span>`).join(' ')}</blockquote>
      </figure>
    </div>`;
}

function renderScreen({ lang, meta }, name) {
  const alt = meta.landingScreens[name];
  if (!alt) throw new Error(`Missing ${lang} landing screen ${name}`);
  return `<img src="/screenshot/dreamer-4.1-20261212/${lang}/${name}.webp" width="648" height="1152"
    alt="${escapeHtml(alt)}" loading="lazy" decoding="async" fetchpriority="low">`;
}

function renderSamples(dreams, copy) {
  return SAMPLES.map((id, index) => {
    const title = dreams[id]?.title;
    const image = `/img/dreams/${id}-480w.webp`;
    if (!title) throw new Error(`Missing illustrated landing entry #dream-${id}`);
    return `<a class="oh-sample" href="#dream-${id}"${index ? ' hidden' : ''}>
      <img src="${image}" alt="" width="480" height="600" decoding="async" loading="${index ? 'lazy' : 'eager'}">
      <span class="oh-sample-copy">
        <span class="oh-sample-label">${copy.excerpt}</span>
        <span class="oh-sample-title">${escapeHtml(title)}</span>
        <span class="oh-sample-read">${copy.read} <i data-lucide="arrow-up-right"></i></span>
      </span>
    </a>`;
  }).join('\n');
}

// Fine engraved orbit around the journal. Keep the artwork inline and inert.
const orbit = `<svg class="oh-orbit" viewBox="0 0 600 600" aria-hidden="true" fill="none" stroke="currentColor">
  <defs>
    <path id="oh-star" d="M0 -15 Q1 -1 11 0 Q1 1 0 15 Q-1 1 -11 0 Q-1 -1 0 -15Z" stroke="none" fill="currentColor"/>
    <linearGradient id="oh-trail">
      <stop stop-color="currentColor" stop-opacity="0"/>
      <stop offset="1" stop-color="currentColor"/>
    </linearGradient>
    <radialGradient id="oh-halo">
      <stop stop-color="currentColor" stop-opacity=".85"/>
      <stop offset="1" stop-color="currentColor" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <g stroke-width=".8">
    <circle cx="300" cy="300" r="272" opacity=".27"/>
    <circle cx="300" cy="300" r="281" opacity=".35" stroke-dasharray="1 9" stroke-linecap="round"/>
    <path d="M92 124 A272 272 0 0 1 196 49 M508 476 A272 272 0 0 1 417 546" opacity=".65"/>
    <path d="M45 394 9 316 64 303 45 260 M527 181 581 201 559 235 592 310" opacity=".42"/>
  </g>
  <g fill="currentColor" stroke="none">
    <circle cx="9" cy="316" r="2"/><circle cx="64" cy="303" r="3"/><circle cx="45" cy="260" r="1.8"/>
    <circle cx="527" cy="181" r="2"/><circle cx="559" cy="235" r="3"/><circle cx="592" cy="310" r="1.8"/>
    <circle cx="92" cy="124" r="3"/><circle cx="508" cy="476" r="3"/>
  </g>
  <g class="oh-stars">
    <use href="#oh-star" x="581" y="201"/><use href="#oh-star" x="45" y="394"/>
    <use href="#oh-star" x="300" y="28"/>
    <g class="oh-spark" opacity="0">
      <path d="M164 64.44 A272 272 0 0 1 300 28" stroke="url(#oh-trail)" stroke-width="2.5"/>
      <circle cx="300" cy="28" r="28" fill="url(#oh-halo)" stroke="none"/>
      <use href="#oh-star" x="300" y="28"/>
    </g>
  </g>
</svg>`;

function renderLanding(body, context) {
  const { meta, lang } = context;
  if (!body.includes('<!-- landing:hero -->')) return body;
  const copy = Object.fromEntries(Object.entries(meta.landingHero).map(([key, text]) => [key, escapeHtml(text)]));
  const how = body.match(/<section id="([^"]+)" class="oh-wake"/)?.[1];
  if (!how) throw new Error(`Missing landing chapter in ${lang}`);
  // Keep the App Store URL out of the public page until the listing is live.
  const native = context.siteConfig.storeLinks.iphoneAvailable === true;
  const iphone = native
    ? `<a href="https://apps.apple.com/app/id6805876363" class="oh-btn-quiet oh-iphone">${copy.iphoneDownload} <i data-lucide="arrow-up-right"></i></a>`
    : `<span class="oh-hero-note oh-iphone">${copy.iphonePending}</span>`;
  const stores = `<a href="${escapeHtml(getAndroidStoreUrl(lang))}" class="oh-btn-primary"><i data-lucide="play"></i> ${copy.download}</a>
            ${iphone}`;
  const hero = `<header>
    <div class="oh-hero-inner">
      <div class="oh-hero-foot">
        <p class="oh-kicker hero-anim"><i data-lucide="moon-star"></i> ${copy.eyebrow}</p>
        <h1 class="oh-hero-title hero-anim">
          <span class="oh-hero-line">${copy.title}</span>
          <span class="oh-hero-line oh-accent-line">${copy.accent}</span>
        </h1>
        <div class="oh-hero-intro hero-anim">
          <p class="oh-hero-lede">${copy.lede}</p>
          <div class="oh-hero-cta">
            ${stores}
          </div>
          <a class="oh-btn-quiet oh-hero-scroll" href="#${how}"><i data-lucide="arrow-down"></i> ${copy.how}</a>
        </div>
      </div>
      <div class="oh-preview hero-anim" role="group" aria-label="${copy.excerpt}">
        <div class="oh-preview-art">
          ${orbit}
          <div class="oh-preview-window" aria-live="polite" aria-atomic="true">
            ${renderSamples(meta.landingDreams, copy)}
          </div>
        </div>
        <button type="button" class="oh-dream-play" aria-haspopup="dialog" hidden>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M10 1C9 10 8 11 1 12c7 1 8 2 9 11 1-9 2-10 9-11-7-1-8-2-9-11Zm9 0-1 4-3 1 3 1 1 4 1-4 3-1-3-1Z"/></svg>
          ${escapeHtml(meta.landingDreams.firstStar.launch)}
        </button>
        <div class="oh-preview-controls" hidden>
          <button type="button" aria-label="${copy.previous}" data-step="-1"><i data-lucide="arrow-left"></i></button>
          <span class="oh-preview-dots" aria-hidden="true">${SAMPLES.map((_, i) => `<span${i ? '' : ' class="is-current"'}></span>`).join('')}</span>
          <button type="button" aria-label="${copy.next}" data-step="1"><i data-lucide="arrow-right"></i></button>
        </div>
      </div>
    </div>
  </header>`;

  const journal = renderScreen(context, 'journal');
  return body.replace('<!-- landing:hero -->', () => hero)
    .replace('<!-- landing:stores -->', () => stores)
    .replace('<!-- landing:journal -->', () => `<div class="oh-manifesto-visual reveal"><div class="phone-frame">${journal}</div></div>
        <div class="oh-scene" aria-hidden="true">
            <picture class="oh-landscape"><img src="/screenshot/journal-v1.webp" width="1536" height="1024" alt="" loading="lazy" decoding="async" fetchpriority="low"></picture>
        </div>`)
    .replace('<!-- landing:voice -->', () => renderVoice(meta.landingDreams))
    .replace(/<!-- landing:screen:(\w+) -->/g, (_, name) => `<div class="phone-frame">${renderScreen(context, name)}</div>`)
    .replace('<!-- landing:dreams -->', () => renderDreams(context))
    .replace('<!-- landing:symbols -->', renderSymbolIndex(context))
    .replace('<!-- landing:sunrise -->', renderLandscape('sky') + horizon)
    .replace('<!-- landing:moonrise -->', renderLandscape('moon'))
    .replace('<!-- landing:phone -->', renderScreen(context, 'dream'));
}

module.exports = { renderLanding };
