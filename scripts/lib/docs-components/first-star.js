const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('../../../apps/site/dependencies')('esbuild');

const sources = 'docs-src/experience/first-star';
const atlas = 'docs-src/static/img/symbols/atlas-six-v2';
const assets = {
  door: atlas + '/door/hero-800-43e7fdded927.webp',
  sea: atlas + '/ocean/hero-800-bd7ba1b64a98.webp',
  forest: atlas + '/forest/hero-800-810df2695df4.webp',
  journal: 'assets/images/dreamer/journal-v1.webp',
  night: 'assets/images/dreamer/observatory-v1.webp',
  vertical: 'assets/images/onboarding-reverie-background.webp',
  sky: 'assets/images/dreamer/dream-sky-orbit.webp',
  paper: 'assets/images/journal-paper.webp',
  display: 'docs-src/static/fonts/Fraunces-Variable.woff2',
  body: 'docs-src/static/fonts/Outfit-Regular.woff2',
  script: 'assets/fonts/Lora_400Regular_Italic.ttf',
};
const licenses = ['Outfit', 'Fraunces', 'Lora'].map(font => 'assets/fonts/OFL-' + font + '.txt');

function firstStarInputs(root) {
  return [__filename, ...[sources, ...Object.values(assets), ...licenses].map(file => path.join(root, file))];
}

// One on-demand document for every locale. Embedding the artwork here means the
// sandbox never needs network access, even while the user is writing a dream.
function buildFirstStar(root, output) {
  const read = file => fs.readFileSync(path.join(root, file), 'utf8');
  const source = file => read(path.join(sources, file));
  const types = { '.webp': 'image/webp', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
  const styles = read('docs-src/static/css/system/tokens.css') + '\n' + source('scene.css');
  const css = esbuild.transformSync(styles, { loader: 'css', minify: true }).code
    .replace(/@(\w+)@/g, (_, key) => {
      const file = assets[key];
      const data = fs.readFileSync(path.join(root, file), 'base64');
      return 'data:' + types[path.extname(file)] + ';base64,' + data;
    });
  const script = esbuild.transformSync(source('motion.js') + '\n' + source('story.js'), {
    format: 'iife', minify: true, target: 'es2020',
  }).code;
  const html = source('scene.html').replace('/* STYLE */', () => css).replace('/* MOTION */', () => script);
  fs.writeFileSync(path.join(output, 'js', 'first-star.json'), JSON.stringify({ html, licenses: licenses.map(read) }));
}

module.exports = { buildFirstStar, firstStarInputs };
