// The art is shared across editions. Coordinates are fractions of the painting
// in percent, in reading order. Both light and paint use the same crop.
const scenes = {
  mystery: ['mystery', [[46, 81], [53, 73], [49, 66], [50, 59], [50, 46]]],
  'activation-synthesis': ['imagery', [[78, 64], [59, 49], [34, 36], [23, 24], [14, 15]]],
  'memory-consolidation': ['memory', [[37, 84], [47, 70], [51, 60], [57, 53], [62, 47], [51, 38]]],
  'threat-simulation': ['threat', [[52, 48], [45, 37], [42, 27], [54, 29], [71, 46], [92, 36]]],
  'emotional-regulation': ['emotion', [[64, 69], [42, 64], [30, 55], [47, 47], [62, 35], [78, 27]]],
  'brain-activity': ['brain', [[55, 55], [42, 45], [38, 38], [55, 35], [66, 29], [78, 33]]],
  evolution: ['evolution', [[35, 70], [49, 60], [62, 57], [64, 51], [72, 39], [83, 24]]],
  consciousness: ['consciousness', [[51, 78], [53, 64], [45, 52], [52, 46], [61, 39], [58, 35]]],
  sources: ['library', [[55, 65], [52, 56], [46, 50], [62, 45], [68, 34], [74, 28]]],
};

function chapterArt(id, version) {
  const [name, path] = scenes[id];
  const art = `/css/observatory/${name}`;
  return `<span class="ob-window" data-chapter="${id}" aria-hidden="true">
    <span class="ob-scene">
      <span class="ob-canvas">
        <picture>
          <source type="image/avif" sizes="(max-width: 40rem) 100vw, (max-width: 64rem) 38rem, 45vw" srcset="${art}-600.avif?v=${version} 600w, ${art}-1000.avif?v=${version} 1000w">
          <img alt="" src="${art}.webp?v=${version}" width="880" height="1100" decoding="async" loading="lazy" fetchpriority="low">
        </picture>
        <span class="ob-thread" data-path="${JSON.stringify(path)}"></span>
      </span>
    </span>
  </span>`;
}

function illustrateChapters(body, version) {
  return body.replace(/<h2 id="([^"]+)">[^<]*<\/h2>|<section\b[^>]* id="sources"[^>]*>/g,
    (heading, id = 'sources') => {
      if (!Object.hasOwn(scenes, id)) throw new Error(`Unmapped observatory chapter: ${id}`);
      return `${heading}\n${chapterArt(id, version)}`;
    });
}

module.exports = { illustrateChapters };
