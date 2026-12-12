import ocean from '../../assets/images/dreamer/sleep-v1.webp';
import forest from '../../assets/images/dreamer/ritual-v1.webp';
import book from '../../assets/images/dreamer/discover/guides-v2.webp';

const paintings = [
  { src: ocean, motif: 'ocean', time: '02:17' },
  { src: forest, motif: 'forest', time: '03:42' },
  { src: book, motif: 'book', time: '05:08' },
];

export function journalFor(locale, motif) {
  const chapters = locale.dreams.map((story, i) => ({
    ...paintings[i], ...story, detail: story.intro + '\n\n' + story.text,
  }));
  const first = { water: 0, ocean: 0, sky: 0, night: 1, forest: 1, petals: 1, ember: 1, book: 2 }[motif] ?? 0;
  return chapters.slice(first).concat(chapters.slice(0, first));
}

function text(root, selector) {
  return root.querySelector(selector)?.textContent.trim().replace(/\s+/g, ' ') || '';
}

// The real atlas is the single source of artwork, scene order and translation.
// Do not duplicate its live layers, ids or controls in the full-screen reader.
export function atlasFor(motif) {
  const picture = document.querySelector('.symbol-hero-media img');
  if (!picture) return [];
  const title = text(document, '.symbol-heading');
  const lead = text(document, '.atlas-lead');
  const intro = lead.match(/^.*?[.!?…](?=\s|$)/)?.[0] || lead;
  const scenes = [{ title, intro, detail: lead, motif, picture }];
  for (const result of document.querySelectorAll('.atlas-scene-result')) {
    const key = result.dataset.scene;
    const input = document.getElementById('atlas-scene-' + key);
    const choice = input?.labels?.[0];
    const art = result.querySelector('.atlas-scene-art > img');
    if (!choice || !art) continue;
    const intro = text(choice, '.atlas-scene-label');
    const question = text(result, '.atlas-scene-question');
    const excerpt = text(result, '.atlas-scene-excerpt');
    scenes.push({
      title, intro, picture: art, motif, key,
      thumb: choice.querySelector('.atlas-scene-thumb > img'),
      detail: [intro, question, excerpt].filter(Boolean).join('\n\n'),
    });
  }
  return scenes;
}

export function painting(chapter, thumbnail = false) {
  const source = thumbnail && chapter.thumb || chapter.picture;
  const image = new Image();
  image.alt = '';
  image.decoding = 'async';
  if (source) {
    if (source.crossOrigin) image.crossOrigin = source.crossOrigin;
    if (thumbnail && source.currentSrc) {
      image.src = source.currentSrc;
      return image;
    }
    image.sizes = thumbnail ? '64px' : '100vw';
    // Keep the art-directed portrait and landscape, including a rotation
    // while reading. The fallback WebP can be a different illustration.
    if (!thumbnail && source.parentElement.tagName === 'PICTURE') {
      const picture = document.createElement('picture');
      for (const variant of source.parentElement.querySelectorAll('source')) {
        const candidate = variant.cloneNode();
        candidate.sizes = image.sizes;
        picture.append(candidate);
      }
      picture.append(image);
    }
    image.srcset = source.srcset;
  }
  image.src = source?.src || chapter.src;
  return image;
}
