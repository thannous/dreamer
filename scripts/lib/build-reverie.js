const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('../../apps/site/dependencies')('esbuild');

function reverieInputs(root) {
  const folder = path.join(root, 'docs-src/experience');
  return [
    __filename,
    ...fs.readdirSync(folder).filter(name => name.startsWith('reverie')).sort().map(name => path.join(folder, name)),
    ...['sleep-v1', 'ritual-v1', 'discover/guides-v2'].map(name => path.join(root, 'assets/images/dreamer', name + '.webp')),
  ];
}

// Only the launcher joins the existing deferred shell. The paintings, text
// and player are content-addressed modules, fetched on demand. Build from
// the original application artwork instead of keeping a second asset tree.
function buildReverie(root, output) {
  const js = path.join(output, 'js');
  const files = esbuild.buildSync({
    entryPoints: [path.join(root, 'docs-src/experience/reverie-shell.js')],
    tsconfigRaw: {}, target: 'es2020', format: 'esm', bundle: true, minify: true,
    splitting: true, write: false, publicPath: '/js', outdir: js,
    chunkNames: 'reverie/[name]-[hash]', assetNames: 'reverie/[name]-[hash]',
    loader: { '.webp': 'file', '.css': 'text' },
  }).outputFiles;
  const dir = path.join(js, 'reverie');
  fs.rmSync(dir, { force: true, recursive: true });
  fs.mkdirSync(dir);
  const shell = path.join(js, 'site-shell.js');
  const original = fs.readFileSync(path.join(root, 'docs-src/static/js/site-shell.js'));
  for (const file of files) {
    if (file.path === path.join(js, 'reverie-shell.js')) {
      // site-shell is a classic script. Only dynamic imports belong here.
      if (/\b(?:export\b|import\s*[{*])/.test(file.text)) throw new Error('Reverie launcher must be self-contained');
      fs.writeFileSync(shell, original + '\n;(()=>{' + file.text + '})();\n');
    } else {
      fs.writeFileSync(file.path, file.contents);
    }
  }
}

module.exports = { buildReverie, reverieInputs };
