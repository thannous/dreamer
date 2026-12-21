/**
 * Bundle the shell once for every page and minify per-template styles. Sources in
 * docs-src/static/css stay readable; only the copies in docs/ are rewritten.
 * esbuild gets no target, so no syntax is lowered, as for the landing bundle.
 */

const fs = require('fs');
const path = require('path');
const esbuild = require('../../apps/site/dependencies')('esbuild');

const MINIFIED_STYLESHEETS = [
  'css/alternatives-table.css',
  'css/blog-article.css',
  'css/blog-premium.css',
  'css/guides.css',
  'css/dictionary.css',
  'css/symbol.css',
  'css/symbol-reading.css',
];

// Append to the frozen Tailwind base. The shell stays cacheable across layouts
// without an extra blocking request or a repeated inline style on every page.
const SHARED_STYLESHEETS = [
  'css/system/tokens.css',
  'css/system/base.css',
  'css/system/navigation.css',
  'css/language-dropdown.css',
  'css/system/consent.css',
  'css/system/footer.css',
  'css/system/illustrated-hero.css',
  'css/system/reverie.css',
];

function minifyStaticStylesheets(outputDir) {
  const shared = SHARED_STYLESHEETS.map(file =>
    fs.readFileSync(path.join(outputDir, file), 'utf8')
  ).join('\n');
  const shell = esbuild.transformSync(shared, { loader: 'css', minify: true });
  fs.appendFileSync(path.join(outputDir, 'css/styles.min.css'), shell.code);

  // Bundle shared scene styles into the three indexes without another blocking request.
  const scene = fs.readFileSync(path.join(outputDir, 'css/system/guide-scene.css'), 'utf8');
  for (const relativePath of MINIFIED_STYLESHEETS) {
    const filePath = path.join(outputDir, relativePath);
    const base = ['css/guides.css', 'css/dictionary.css', 'css/blog-premium.css'].includes(relativePath) ? scene : '';
    const reading = relativePath === 'css/blog-article.css'
      ? fs.readFileSync(path.join(outputDir, 'css/system/reading.css'), 'utf8') : '';
    const { code } = esbuild.transformSync([base, fs.readFileSync(filePath, 'utf8'), reading].join('\n'), {
      loader: 'css',
      minify: true,
      legalComments: 'none',
    });
    fs.writeFileSync(filePath, code, 'utf8');
  }
}

module.exports = { MINIFIED_STYLESHEETS, minifyStaticStylesheets };
