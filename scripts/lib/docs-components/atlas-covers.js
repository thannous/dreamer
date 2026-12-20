const fs = require('node:fs');
const path = require('node:path');
const { DOCS_DIR, DOCS_SRC_DIR } = require('../docs-site-config');
const { readings, regions } = require('./atlas-readings');
const editions = require('./observatory-copy');

// Articles, hubs and guides have different renderers. Take the finished
// picture before CDN rewriting, so the browser makes the very same choice
// (format, breakpoints, pixel density, CORS) on both sides of the journey.
function readingPicture(html, id) {
  const match = html.match(/<figure\b[^>]*(?:data-image-seo-role="editorial"|class="page-hero-illustration")[^>]*>\s*(<picture\b[^>]*>[\s\S]*?<\/picture>)/);
  if (!match) throw new Error(`Missing atlas cover for ${id}`);
  return match[1];
}

function fillCovers(map, pictures) {
  return map.replace(/<template data-cover="([^"]+)"><\/template>/g, (_, id) => {
    const picture = pictures.get(id);
    if (!picture) throw new Error(`Unknown atlas reading: ${id}`);
    // Keep only the responsive sources. No article styling or duplicate
    // accessible name, and no competing high-priority image on the map.
    const preview = picture.replace(/<picture\b[^>]*>/, '<picture>')
      .replace(/<img\b[^>]*>/, tag => {
        const attrs = tag.match(/\s(?:src|srcset|sizes|crossorigin)="[^"]*"/g);
        return `<img${attrs.join('')} alt="" decoding="async" fetchpriority="low">`;
      });
    return `<template data-cover="${id}">${preview}</template>`;
  });
}

function renderAtlasArrival() {
  const esbuild = require('../../../apps/site/dependencies')('esbuild');
  const inline = loader => {
    const src = path.join(DOCS_SRC_DIR, 'experience', 'observatory', 'arrival.' + loader);
    return esbuild.transformSync(fs.readFileSync(src, 'utf8'), { loader, minify: true }).code.trim();
  };
  return { script: `<script>${inline('js')}</script>`, styles: `<style>${inline('css')}</style>` };
}

function connectAtlasCovers({ collections }) {
  const file = (id, lang) => {
    const entry = collections.blog.entries[id] || collections.guides.entries[id];
    const route = entry.locales[lang].path;
    return path.join(DOCS_DIR, route + (route.endsWith('/') ? 'index.html' : '.html'));
  };
  const { script, styles } = renderAtlasArrival();
  const reader = regions.observatory[0];
  const order = [...readings.keys()].filter(id => id !== reader).concat(reader);
  for (const lang of Object.keys(editions)) {
    const pictures = new Map();
    // Write the reader last, once all of its inert templates can be filled.
    for (const id of order) {
      const target = file(id, lang);
      const html = fs.readFileSync(target, 'utf8');
      const picture = readingPicture(html, id);
      pictures.set(id, picture);
      const page = html.replace('</head>', () => styles + '\n</head>')
        .replace(picture, () => picture + script);
      fs.writeFileSync(target, id === reader ? fillCovers(page, pictures) : page);
    }
  }
}

module.exports = { connectAtlasCovers, readingPicture, fillCovers, renderAtlasArrival };
