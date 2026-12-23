#!/usr/bin/env node


const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { readMedia, hydrate, mediaCacheDir, rewriteWebMedia, verifyLocal: verifyMediaLocal } = require('./lib/site-media');
const { spawnSync } = require('child_process');
const {
  DATA_DIR,
  DOCS_DIR,
  DOCS_SRC_DIR,
  ROOT_DIR,
  getStaticPageConfig,
  loadLocales,
  siteConfig,
  staticPagesConfig,
} = require('./lib/docs-site-config');
const { connectAtlasCovers } = require('./lib/docs-components/atlas-covers');
const { renderManagedPage } = require('./lib/docs-renderer');
const { comparisonChartPath, renderComparisonChart } = require('./lib/alternatives-table');
const { buildFirstStar, firstStarInputs } = require('./lib/docs-components/first-star');
const { writeLandingStylesheet } = require('./lib/landing-stylesheet');
const { buildObservatory, observatoryInputs } = require('./lib/docs-components/observatory-assets');
const { buildReverie, reverieInputs } = require('./lib/build-reverie');
const { minifyStaticStylesheets } = require('./lib/minify-static-stylesheets');
const { buildSymbolAtlas, buildSymbolContentByLanguage } = require('./sync-app-symbol-dictionary');
const { staticPageLanguages } = require('./lib/site-manifest');
const {
  copyDir,
  copyFile,
  ensureDir,
  readJson,
  readSourceDocument,
} = require('./lib/docs-source-utils');
const {
  markDocsBuildFailed,
  markDocsBuildStarted,
  markDocsBuildSucceeded,
} = require('./lib/docs-check-helpers');

// Publish the transparent signature and the journal painting from Dreamer.
const dreamerArt = [
  ['assets/images/icon-transparent.webp', 'logo/icon-transparent.webp'],
  ['assets/images/dreamer/journal-v1.webp', 'screenshot/journal-v1.webp'],
];

function hashAssetFiles() {
  const hash = crypto.createHash('sha256');
  const assetInputs = [
    ...reverieInputs(ROOT_DIR),
    ...observatoryInputs(ROOT_DIR),
    ...firstStarInputs(ROOT_DIR),
    ...dreamerArt.map(([source]) => path.join(ROOT_DIR, source)),
    path.join(DOCS_SRC_DIR, 'static', 'css'),
    path.join(DOCS_SRC_DIR, 'static', 'js'),
    path.join(DOCS_SRC_DIR, 'static', 'img', 'seo'),
    path.join(DOCS_SRC_DIR, 'static', 'img', 'og', 'noctalia-dreamscape-v2-1200x630.jpg'),
    path.join(DOCS_SRC_DIR, 'config', 'image-assets.json'),
    path.join(DOCS_SRC_DIR, 'config', 'site-media.json'),
    path.join(DOCS_SRC_DIR, 'config', 'site-media-storage.json'),
    // It transforms the css sources into landing.css, so a change there must
    // move ?v= too, or the edge keeps serving the old immutable bundle.
    path.join(ROOT_DIR, 'scripts', 'lib', 'landing-stylesheet.js'),
    path.join(ROOT_DIR, 'scripts', 'lib', 'minify-static-stylesheets.js'),
    path.join(ROOT_DIR, 'scripts', 'lib', 'site-media.js'),
  ];

  function hashInput(inputPath) {
    if (!fs.existsSync(inputPath)) return;
    if (fs.statSync(inputPath).isFile()) {
      hash.update(path.relative(DOCS_SRC_DIR, inputPath));
      hash.update(fs.readFileSync(inputPath));
      return;
    }
    for (const entry of fs.readdirSync(inputPath).sort()) {
      hashInput(path.join(inputPath, entry));
    }
  }

  for (const inputPath of assetInputs) hashInput(inputPath);
  return hash.digest('hex').slice(0, 12);
}

function resolveBuildVersion() {
  if (process.env.VERIFY_LOCAL_SITE_RELEASE) return require('./lib/site-release').generateReleaseVersion();
  const fromEnv = process.env.DOCS_BUILD_VERSION;
  if (typeof fromEnv === 'string' && fromEnv.trim() !== '') {
    return fromEnv.trim();
  }
  return hashAssetFiles();
}

function runNodeScript(relativeScriptPath, args = []) {
  const scriptPath = path.join(ROOT_DIR, relativeScriptPath);
  const result = spawnSync(process.execPath, [scriptPath, ...args], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
  });

  if (result.status !== 0) {
    throw new Error(`Script failed: ${relativeScriptPath}`);
  }
}

function writeAssetVersion(version) {
  const versionPath = path.join(DOCS_DIR, 'version.txt');
  ensureDir(path.dirname(versionPath));
  fs.writeFileSync(versionPath, `${version}\n`, 'utf8');
  console.log(`[docs-build] version.txt -> ${version}`);
}

function sourcePath(kind, entryId, lang) {
  return path.join(DOCS_SRC_DIR, 'content', kind, entryId, `${lang}.md`);
}

function outputPathForStaticPage(page, lang) {
  if (page.pageId === 'page.home' && lang === 'en') {
    return path.join(DOCS_DIR, 'index.html');
  }

  const slug = page.slugs[lang];
  return slug
    ? path.join(DOCS_DIR, lang, `${slug}.html`)
    : path.join(DOCS_DIR, lang, 'index.html');
}

function outputPathForBlogEntry(entry, lang) {
  const locale = entry.locales[lang];
  return entry.id === 'blog.index'
    ? path.join(DOCS_DIR, lang, 'blog', 'index.html')
    : path.join(DOCS_DIR, lang, 'blog', `${locale.slug}.html`);
}

function cleanManagedOutputs() {
  for (const lang of siteConfig.languages) {
    const langDir = path.join(DOCS_DIR, lang);
    const blogDir = path.join(langDir, 'blog');

    if (fs.existsSync(langDir)) {
      for (const entry of fs.readdirSync(langDir, { withFileTypes: true })) {
        if (entry.isFile() && entry.name.endsWith('.html')) {
          fs.unlinkSync(path.join(langDir, entry.name));
        }
      }
    }

    if (fs.existsSync(blogDir)) {
      for (const entry of fs.readdirSync(blogDir, { withFileTypes: true })) {
        if (entry.isFile() && entry.name.endsWith('.html')) {
          fs.unlinkSync(path.join(blogDir, entry.name));
        }
      }
    }
  }
}

function writeManagedPages(manifest) {
  const blogEntries = manifest.collections.blog.entries;
  const homeEntry = manifest.collections.pages.entries['page.home'];

  for (const page of staticPagesConfig.pages) {
    // Pages exist exactly in the languages declared in their `slugs` map;
    // a missing <lang>.md source is a hard error, never an English fallback.
    for (const lang of staticPageLanguages(page)) {
      const outputPath = outputPathForStaticPage(page, lang);
      const { meta, body } = readSourceDocument(sourcePath('pages', page.pageId, lang));
      ensureDir(path.dirname(outputPath));
      fs.writeFileSync(
        outputPath,
        renderManagedPage({
          manifest,
          entryId: page.pageId,
          meta,
          bodyHtml: body,
        }),
        'utf8'
      );
    }
  }

  const englishHomeOutputPath = path.join(DOCS_DIR, manifest.defaultLanguage, 'index.html');
  const { meta: englishHomeMeta, body: englishHomeBody } = readSourceDocument(
    sourcePath('pages', 'page.home', manifest.defaultLanguage)
  );

  ensureDir(path.dirname(englishHomeOutputPath));
  fs.writeFileSync(
    englishHomeOutputPath,
    renderManagedPage({
      manifest,
      entryId: 'page.home',
      meta: {
        ...englishHomeMeta,
        robots: 'noindex, follow',
        currentPath: '/',
      },
      bodyHtml: englishHomeBody,
      entryOverride: {
        ...homeEntry,
        locales: {
          ...homeEntry.locales,
          [manifest.defaultLanguage]: {
            ...homeEntry.locales[manifest.defaultLanguage],
            path: '/',
          },
        },
      },
    }),
    'utf8'
  );

  for (const entry of Object.values(blogEntries)) {
    for (const lang of Object.keys(entry.locales)) {
      const outputPath = outputPathForBlogEntry(entry, lang);
      const { meta, body } = readSourceDocument(sourcePath('blog', entry.id, lang));
      ensureDir(path.dirname(outputPath));
      fs.writeFileSync(
        outputPath,
        renderManagedPage({
          manifest,
          entryId: entry.id,
          meta,
          bodyHtml: body,
        }),
        'utf8'
      );
    }
  }
}

function copyStaticFiles() {
  // `docs/scripts` is generated from `docs-src/static/scripts`. Recreate it so
  // archived or removed maintenance tools cannot survive as stale output.
  fs.rmSync(path.join(DOCS_DIR, 'scripts'), { recursive: true, force: true });
  copyDir(path.join(DOCS_SRC_DIR, 'static'), DOCS_DIR);
  for (const [source, target] of dreamerArt) {
    copyFile(path.join(ROOT_DIR, source), path.join(DOCS_DIR, target));
  }
  writeLandingStylesheet(path.join(DOCS_SRC_DIR, 'static'), DOCS_DIR);
  minifyStaticStylesheets(DOCS_DIR);
  buildReverie(ROOT_DIR, DOCS_DIR);
  buildObservatory(ROOT_DIR, DOCS_DIR);
  buildFirstStar(ROOT_DIR, DOCS_DIR);
  // The app and the site share the same three canonical symbol catalogs.
  // Copy them after static assets so stale snapshots under docs-src/static/data
  // can never drive generated symbol or guide pages.
  for (const fileName of [
    'dream-symbols.json',
    'dream-symbols-extended.json',
    'dream-symbols-extended-tier3.json',
  ]) {
    copyFile(
      path.join(DATA_DIR, fileName),
      path.join(DOCS_DIR, 'data', fileName)
    );
  }
  // Full symbol interpretations the native app downloads per language.
  const symbolContentDir = path.join(DOCS_DIR, 'content', 'symbols');
  fs.rmSync(symbolContentDir, { recursive: true, force: true });
  fs.mkdirSync(symbolContentDir, { recursive: true });
  for (const [language, json] of Object.entries(buildSymbolContentByLanguage())) {
    fs.writeFileSync(path.join(symbolContentDir, `${language}.json`), json);
  }
  // The living paintings and painted scenes the native app reads. The name carries the
  // format's version, so a later format can sit beside it for the builds already installed.
  fs.writeFileSync(path.join(symbolContentDir, 'atlas-v1.json'), `${JSON.stringify(buildSymbolAtlas())}\n`);
}

async function main() {
  markDocsBuildStarted(ROOT_DIR);
  await hydrate(ROOT_DIR, { cacheDir: mediaCacheDir() });

  // Content quality is a hard prerequisite for generating or expanding the
  // programmatic symbol inventory.
  runNodeScript(path.join('scripts', 'check-content-release-gates.js'));
  runNodeScript(path.join('scripts', 'build-content-manifest.js'));
  runNodeScript(path.join('scripts', 'build-site-manifest.js'));
  // A versioned media release is a binary input. Builds restore exactly those bytes;
  // encoding belongs to the explicit docs:media refresh/upload/verify workflow.
  if (!readMedia(ROOT_DIR)) {
    runNodeScript(path.join('scripts', 'generate-image-seo-assets.js'));
    runNodeScript(path.join('scripts', 'generate-symbol-hero-posters.js'));
    runNodeScript(path.join('scripts', 'generate-symbol-responsive-images.js'));
    runNodeScript(path.join('scripts', 'generate-symbol-avif-images.js'));
    runNodeScript(path.join('scripts', 'generate-blog-responsive-images.js'));
  }
  // Bundles docs-src/experience into docs-src/static/js/experience so the
  // output is covered by the asset version hash computed just after.
  runNodeScript(path.join('scripts', 'build-experience.js'));
  // Same for the symbol paintings' relief engine (docs-src/symbol-relief).
  runNodeScript(path.join('scripts', 'build-symbol-relief.js'));

  const version = resolveBuildVersion();
  cleanManagedOutputs();
  copyStaticFiles();
  writeAssetVersion(version);

  const manifest = readJson(path.join(DATA_DIR, 'site-manifest.json'));
  writeManagedPages(manifest);
  const locales = loadLocales();
  for (const lang of Object.keys(getStaticPageConfig('page.alternatives').slugs)) {
    fs.writeFileSync(path.join(DOCS_DIR, comparisonChartPath(lang)), renderComparisonChart(lang, locales[lang]));
  }

  runNodeScript(path.join('docs', 'scripts', 'generate-symbol-pages.js'));
  runNodeScript(path.join('scripts', 'build-guides-pages.js'));
  connectAtlasCovers(manifest);
  runNodeScript(path.join('scripts', 'generate-sitemap-v2.js'));
  rewriteWebMedia(ROOT_DIR, DOCS_DIR, siteConfig.domain);
  runNodeScript(path.join('scripts', 'check-docs-shell.js'));

  verifyMediaLocal(ROOT_DIR);
  markDocsBuildSucceeded(ROOT_DIR, { version });
  console.log('[docs-build] Docs build complete.');
}

main().catch(error => {
  markDocsBuildFailed(ROOT_DIR, error);
  console.error(error);
  process.exitCode = 1;
});
