#!/usr/bin/env node
'use strict';

// React Compiler leaves out, without a word in the build or the lint, any component or hook it
// cannot compile. This runs the compiler of the build (babel.config.js, through
// babel-preset-expo) and refuses a function it skips unless the baseline already lists it.
//
//   node scripts/check-react-compiler.cjs             every file
//   node scripts/check-react-compiler.cjs --changed   the files changed since the merge base
//   node scripts/check-react-compiler.cjs --prune     drop what compiles again from the baseline

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');

const TARGETS = ['app', 'apps/dreamer', 'apps/lucid', 'shared'];
// File -> how many of its functions the compiler skips. It may only shrink.
const BASELINE = 'scripts/react-compiler-baseline.json';
// A change to one of these can change the result of every file.
const WHOLE_SCOPE = [
  'babel.config.js', 'package.json', 'package-lock.json', 'scripts/check-react-compiler.cjs',
  'scripts/compact-native-locales.js', 'scripts/native-svg-imports.js',
];

// Without a hook or JSX a file holds nothing to compile.
const COMPILABLE = /\buse[A-Z0-9(]|<\/|\/>/;

const isSource = (file) => TARGETS.some((target) => file.startsWith(`${target}/`))
  && /\.[jt]sx?$/.test(file) && !/\.d\.ts$|\.(?:test|spec)\.|(?:^|\/)(?:__tests__|__mocks__|tests)\//.test(file);

// The compiler does its work on entering the file. Babel runs the first preset last, so this one
// then spares the rest of the build.
const stopAfterCompiler = () => ({ plugins: [() => ({ visitor: { Program: (program) => program.stop() } })] });

/** The functions the build's compiler leaves out of one file, and how many it compiles. */
function compileFile(root, file, source = fs.readFileSync(path.join(root, file), 'utf8')) {
  if (!COMPILABLE.test(source)) return { compiled: 0, skipped: [] };
  const skipped = new Map();
  let compiled = 0;
  const logger = {
    logEvent(_file, event) {
      if (event.kind === 'CompileSuccess') compiled += 1;
      else if (/^(?:CompileError|CompileSkip|PipelineError)$/.test(event.kind)) {
        // One function can report several errors: the first names it.
        const line = event.fnLoc?.start.line ?? event.loc?.start.line ?? 0;
        if (!skipped.has(line)) skipped.set(line, event.detail?.reason ?? event.detail?.options?.reason ?? event.reason ?? String(event.data ?? ''));
      }
    },
  };
  // Let Babel resolve the build's cache, caller and file-specific overrides.
  const { options } = babel.loadPartialConfig({
    filename: path.join(root, file),
    cwd: root,
    babelrc: false,
    configFile: path.join(root, 'babel.config.js'),
    envName: 'production',
    // Metro's caller for a native release. The compiler skips the same functions on each platform.
    caller: { name: 'metro', bundler: 'metro', platform: 'ios', engine: 'hermes', isDev: false, isServer: false, projectRoot: root, supportsReactCompiler: true },
  });
  babel.transformSync(source, {
    ...options,
    code: false,
    presets: [stopAfterCompiler, ...options.presets.map(({ value, options: settings = {} }) => [
      value, { ...settings, 'react-compiler': { ...settings['react-compiler'], logger } },
    ])],
  });
  return { compiled, skipped: [...skipped].map(([line, reason]) => ({ line, reason })) };
}

/** Entries the baseline gained since the merge base; a renamed file keeps its own. */
function grownEntries(baseline, previous, renames = new Map()) {
  return Object.keys(baseline).filter((file) => baseline[file] > (previous[renames.get(file) ?? file] ?? 0));
}

function git(root, args) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return result.status === 0 ? result.stdout : null;
}

// The base of the diff: in verify:pr's isolated copy, the merge base the engine
// scoped the run with, so the files checked match its fingerprint; elsewhere origin/master.
function diffBase(root, env) {
  const base = env.VERIFY_LOCAL_MERGE_BASE;
  if (!base || !/^[0-9a-f]{40,64}$/.test(base) || !env.VERIFY_LOCAL_TREE) return 'origin/master';
  return git(root, ['rev-parse', 'HEAD^{tree}'])?.trim() === env.VERIFY_LOCAL_TREE ? base : 'origin/master';
}

function changedSince(root, env) {
  if (env.VERIFY_LOCAL_KIND === 'release') return null;
  const base = git(root, ['merge-base', 'HEAD', diffBase(root, env)])?.trim();
  const diff = base && git(root, ['diff', '--name-only', '--no-renames', base]);
  if (typeof diff !== 'string') return null;
  const renames = git(root, ['diff', '--name-status', '--diff-filter=R', base]) ?? '';
  const previous = git(root, ['show', `${base}:${BASELINE}`]);
  return {
    files: diff.split('\n').filter(Boolean),
    renames: new Map(renames.split('\n').filter(Boolean).map((line) => line.split('\t').slice(1).reverse())),
    previous: previous && JSON.parse(previous),
  };
}

function main(args = process.argv.slice(2), root = process.cwd(), env = process.env) {
  if (args.length > 1 || (args[0] && !['--changed', '--prune'].includes(args[0]))) {
    throw new Error('Usage: check-react-compiler.cjs [--changed | --prune]');
  }
  const baseline = JSON.parse(fs.readFileSync(path.join(root, BASELINE), 'utf8'));
  const changed = args[0] === '--changed' ? changedSince(root, env) : null;
  const grown = changed?.previous ? grownEntries(baseline, changed.previous, changed.renames) : [];
  const scope = changed && !changed.files.some((file) => WHOLE_SCOPE.includes(file)) ? new Set(changed.files) : null;
  // An entry edited alone is checked against its file too.
  for (const file of Object.keys({ ...changed?.previous, ...baseline })) {
    if (changed?.previous && baseline[file] !== changed.previous[file]) scope?.add(file);
  }
  const files = (git(root, ['ls-files', '--', ...TARGETS]) ?? '').split('\n')
    .filter((file) => isSource(file) && (!scope || scope.has(file)) && fs.existsSync(path.join(root, file)));

  const problems = grown.map((file) => `${file}: ${BASELINE} may only shrink. Make the compiler accept the function instead of listing it.`);
  const found = {};
  let compiled = 0;
  for (const file of files) {
    const result = compileFile(root, file);
    compiled += result.compiled;
    if (result.skipped.length) found[file] = result.skipped.length;
    if (result.skipped.length > (baseline[file] ?? 0)) {
      problems.push(...result.skipped.map(({ line, reason }) => `${file}:${line} is left out by React Compiler: ${reason}`));
    }
  }
  // No function compiled in the whole project: the compiler did not run at all.
  if (!scope && !compiled) problems.push('React Compiler compiled nothing: babel.config.js or babel-preset-expo no longer runs it.');
  for (const problem of problems) console.error(problem);
  if (problems.length) return 1;

  const stale = Object.keys(baseline).filter((file) => (!scope || scope.has(file)) && baseline[file] > (found[file] ?? 0));
  if (stale.length && args[0] !== '--prune') {
    console.error(`No longer skipped, or gone: ${stale.join(', ')}.\nRun node scripts/check-react-compiler.cjs --prune; it only removes entries.`);
    return 1;
  }
  if (stale.length) fs.writeFileSync(path.join(root, BASELINE), `${JSON.stringify(found, null, 2)}\n`);
  console.log(`React Compiler: ${compiled} functions compiled in ${files.length} files${scope ? ' changed since the merge base' : ''}; ${Object.keys(found).length} files with a known skip, none new.`);
  return 0;
}

module.exports = { BASELINE, TARGETS, WHOLE_SCOPE, compileFile, grownEntries, isSource, main };
if (require.main === module) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
