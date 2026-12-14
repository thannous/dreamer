const path = require('node:path');
const esbuild = require('../../../apps/site/dependencies')('esbuild');

const sources = 'docs-src/experience/observatory';

function observatoryInputs(root) {
  return [__filename, path.join(root, sources), path.join(root, 'docs-src/experience/dream-writer.js')];
}

// A separate entry keeps the article independent of the landing's scroll engine.
// The shared writer resolves its lazy first-star.json relative to /js/experience.
function buildObservatory(root, output) {
  esbuild.buildSync({
    entryPoints: {
      'css/observatory/reader': path.join(root, sources, 'reader.css'),
      'js/experience/observatory': path.join(root, sources, 'index.js'),
    },
    outdir: output, bundle: true, minify: true, tsconfigRaw: {}, format: 'esm',
    legalComments: 'none',
  });
}

module.exports = { buildObservatory, observatoryInputs };
