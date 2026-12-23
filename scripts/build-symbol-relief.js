#!/usr/bin/env node

/**
 * Bundles the symbol paintings' relief engine (docs-src/symbol-relief/) with esbuild.
 *
 * The output is one script in a folder named after its own hash, under
 * docs-src/static/js/symbol-relief/, so /js/* can stay immutable. It is tracked like the
 * landing bundle: the pages find the folder themselves (scripts/lib/symbol-relief.js) and
 * scripts/build-symbol-relief.test.js refuses a bundle that is not its sources' own.
 *
 * Runs inside `npm run docs:build` and standalone via `npm run docs:build:relief`.
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const esbuild = require('../apps/site/dependencies')('esbuild');

const ROOT_DIR = path.resolve(__dirname, '..');
const SOURCE_DIR = path.join(ROOT_DIR, 'docs-src', 'symbol-relief');
const OUT_DIR = path.join(ROOT_DIR, 'docs-src', 'static', 'js', 'symbol-relief');
const SCRIPT = 'symbol-relief.js';

// The shaders travel as text: esbuild keeps template strings untouched, so their comments
// and indentation are dropped here.
const shaders = {
  name: 'shader-text',
  setup(build) {
    build.onLoad({ filter: /[\\/](?:shaders|matter|air)\.js$/ }, ({ path: file }) => ({
      contents: fs.readFileSync(file, 'utf8').split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith('//')).join('\n'),
      loader: 'js',
    }));
  },
};

async function bundleSymbolRelief() {
  const result = await esbuild.build({
    absWorkingDir: ROOT_DIR,
    entryPoints: [path.join(SOURCE_DIR, 'index.js')],
    bundle: true,
    format: 'iife',
    minify: true,
    target: 'es2020',
    legalComments: 'none',
    tsconfigRaw: {},
    write: false,
    logLevel: 'warning',
    plugins: [shaders],
  });
  const code = Buffer.from(result.outputFiles[0].contents);
  return { code, hash: crypto.createHash('sha256').update(code).digest('hex').slice(0, 12) };
}

async function buildSymbolRelief() {
  const { code, hash } = await bundleSymbolRelief();
  // Only the engine folders are ours: maps/ sits beside them.
  for (const entry of fs.readdirSync(OUT_DIR, { withFileTypes: true })) {
    if (entry.isDirectory() && /^[a-f0-9]{12}$/.test(entry.name) && entry.name !== hash) fs.rmSync(path.join(OUT_DIR, entry.name), { recursive: true });
  }
  const file = path.join(OUT_DIR, hash, SCRIPT);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!fs.existsSync(file) || !fs.readFileSync(file).equals(code)) fs.writeFileSync(file, code);
  console.log(`[build-symbol-relief] ${path.relative(ROOT_DIR, file)} (${(code.length / 1024).toFixed(1)} kB)`);
}

if (require.main === module) {
  buildSymbolRelief().catch((error) => {
    console.error('[build-symbol-relief] failed:', error.message);
    process.exit(1);
  });
}

module.exports = { bundleSymbolRelief, buildSymbolRelief };
