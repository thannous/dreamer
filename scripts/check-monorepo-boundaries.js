#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
// Meditation CI installs only its own lockfile. Never require root dependencies there.
const ts = require(require.resolve('typescript', { paths: [process.argv.includes('--meditation') ? path.join(root, 'apps/meditation') : root] }));

// Journal code still in the root folders; what has moved is covered by the apps/dreamer/ prefix.
const journal = /^(hooks\/useDream|services\/(?:dream|analysis)|lib\/(?:analysisRequest|analysisJobPolling))(?:.*)$/;
const pure = new Set(['apps/dreamer/core/lib/dateUtils.ts', 'shared/network/circuitBreaker.ts', 'shared/auth/validation.ts']);
// Lucid Trainer is its own app under apps/lucid/ (routes, core and features).
const LUCID = 'apps/lucid/';
// Lucid domain files: core/lib/ and each feature's model.ts stay free of UI, hooks and context.
const lucidPure = (file) => /^apps\/lucid\/core\/lib\//.test(file) || /^apps\/lucid\/features\/[^/]+\/model(?:\.[cm]?[jt]sx?)?$/.test(file);
// Components, contexts and hooks keep counting as application code after a move from components/,
// context/ or hooks/ to shared/.
const sharedApplication = (target) => /^shared\/ui\//.test(target) || /^shared\/(?:[^/]+\/)+(?:use[A-Z-][^/]*|[A-Z][A-Za-z]*Context)(?:\.[cm]?[jt]sx?)?$/.test(target);
const lucidApplication = (target) => /^apps\/lucid\/(?:app|core\/(?:ui|hooks|context))\//.test(target) || /^apps\/lucid\/features\/[^/]+\/(?:use[A-Z]|[A-Z])/.test(target);
// Dreamer code never reaches into Lucid. One exception: the shared auth sheet
// renders Lucid's own sheet in the Lucid build (metro.config.js empties it elsewhere).
const ROOT_APPLICATION = /^(?:app|apps\/dreamer|components|constants|context|hooks|lib|services|shared)\//;
const ROOT_TO_LUCID = new Set([
  'components/auth/AuthBottomSheet.tsx -> apps/lucid/core/ui/LucidAuthBottomSheet',
]);

function targetOf(source, specifier) {
  const base = source.startsWith('apps/meditation/') ? 'apps/meditation/' : '';
  if (specifier.startsWith('@/')) return path.posix.normalize(base + specifier.slice(2));
  if (specifier.startsWith('.')) return path.posix.normalize(path.posix.join(path.posix.dirname(source), specifier));
  return null;
}

/** Every module specifier of a file: imports, re-exports, require() and import(). */
function specifiersOf(source, text) {
  const file = ts.createSourceFile(source, text, ts.ScriptTarget.Latest, true);
  const found = [];
  const add = (node) => { if (node && ts.isStringLiteralLike(node)) found.push(node.text); };
  function visit(node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) add(node.moduleSpecifier);
    if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) add(node.moduleReference.expression);
    if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === 'require'))) add(node.arguments[0]);
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) add(node.argument.literal);
    ts.forEachChild(node, visit);
  }
  visit(file);
  return found;
}

const MODULE_SUFFIXES = ['', '.ts', '.tsx', '.js', '.jsx', '.web.ts', '.web.tsx', '.native.ts', '.native.tsx', '.ios.ts', '.ios.tsx', '.android.ts', '.android.tsx'];

/**
 * ADR-003: Lucid's bundle holds none of Dreamer's code, even through a shared file.
 * Follows every import, type-only ones included, from the given files (all platform
 * variants) and returns one import chain for each file reached under apps/dreamer/.
 *
 * run() starts from Lucid's own files and from index.ts, the entry both apps share, and
 * skips what the Lucid build loads as empty modules (DREAMER_ONLY_FILES in
 * scripts/metro-native-stubs.js): the result is a statement about Lucid's bundle.
 */
function chainsIntoDreamer(entries, { read, isFile }) {
  const previous = new Map(entries.map((entry) => [entry, null]));
  const queue = [...entries];
  const chains = [];
  while (queue.length) {
    const source = queue.shift();
    if (source.startsWith('apps/dreamer/')) {
      const chain = [source];
      for (let at = previous.get(source); at; at = previous.get(at)) chain.unshift(at);
      chains.push(chain);
      continue;
    }
    for (const specifier of specifiersOf(source, read(source))) {
      const target = targetOf(source, specifier);
      if (!target) continue;
      for (const candidate of [...MODULE_SUFFIXES.map((suffix) => target + suffix), ...MODULE_SUFFIXES.slice(1).map((suffix) => `${target}/index${suffix}`)]) {
        if (!/\.[cm]?[jt]sx?$/.test(candidate) || previous.has(candidate) || !isFile(candidate)) continue;
        previous.set(candidate, source);
        queue.push(candidate);
      }
    }
  }
  return chains;
}

function inspect(source, text) {
  const file = ts.createSourceFile(source, text, ts.ScriptTarget.Latest, true);
  const errors = [];
  function check(node) {
    if (!node || !ts.isStringLiteralLike(node)) return;
    const target = targetOf(source, node.text);
    if (!target) return;
    let rule;
    if (source.startsWith('apps/meditation/') && !target.startsWith('apps/meditation/')) rule = 'meditation-owned-runtime';
    if (source.startsWith(LUCID) && (journal.test(target) || target.startsWith('apps/dreamer/'))) rule = 'lucid-no-journal-runtime';
    if ((pure.has(source) || lucidPure(source)) && (/^(app|context|hooks|components)\//.test(target) || sharedApplication(target) || lucidApplication(target))) rule = 'domain-no-application';
    if (ROOT_APPLICATION.test(source) && target.startsWith(LUCID) && !ROOT_TO_LUCID.has(`${source} -> ${target}`)) rule = 'dreamer-no-lucid-runtime';
    // ADR-003: shared code imports no app; an app hands it what it needs.
    if (source.startsWith('shared/') && target.startsWith('apps/')) rule = 'shared-no-app';
    if (rule) errors.push(`${source}:${file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1} -> ${target} [${rule}]`);
  }
  function visit(node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) check(node.moduleSpecifier);
    if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) check(node.moduleReference.expression);
    if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === 'require'))) check(node.arguments[0]);
    ts.forEachChild(node, visit);
  }
  visit(file);
  return errors;
}

function files(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    if (['node_modules', '__tests__', '.expo', 'android', 'ios', 'coverage', 'dist'].includes(entry.name)) return [];
    const full = path.join(directory, entry.name);
    return entry.isDirectory() ? files(full) : /\.[cm]?[jt]sx?$/.test(entry.name) && !/\.(test|spec)\./.test(entry.name) ? [full] : [];
  });
}

function run() {
  const surfaces = process.argv.includes('--meditation') ? ['apps/meditation/app', 'apps/meditation/components', 'apps/meditation/context', 'apps/meditation/hooks', 'apps/meditation/lib', 'apps/meditation/services'] : ['apps/lucid', 'apps/dreamer', 'app', 'components', 'constants', 'context', 'hooks', 'lib', 'services', 'shared', 'apps/meditation/app', 'apps/meditation/components', 'apps/meditation/context', 'apps/meditation/hooks', 'apps/meditation/lib', 'apps/meditation/services'];
  const sources = surfaces.flatMap(item => { const full = path.join(root, item); return fs.existsSync(full) && fs.statSync(full).isFile() ? [full] : files(full); });
  const errors = sources.flatMap(full => inspect(path.relative(root, full).split(path.sep).join('/'), fs.readFileSync(full, 'utf8')));
  if (!process.argv.includes('--meditation')) {
    const relative = full => path.relative(root, full).split(path.sep).join('/');
    const { DREAMER_ONLY_FILES } = require('./metro-native-stubs');
    const chains = chainsIntoDreamer(['index.ts', ...files(path.join(root, 'apps/lucid')).map(relative)], {
      read: file => fs.readFileSync(path.join(root, file), 'utf8'),
      isFile: file => { if (DREAMER_ONLY_FILES.includes(file)) return false; try { return fs.statSync(path.join(root, file)).isFile(); } catch { return false; } },
    });
    errors.push(...chains.map(chain => `${chain.join(' -> ')} [lucid-reaches-dreamer]`));
  }
  if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
  else console.log(`Import boundaries passed (${sources.length} source files).`);
}
if (require.main === module) run();
module.exports = { inspect, targetOf, ROOT_TO_LUCID, chainsIntoDreamer };
