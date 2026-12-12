#!/usr/bin/env node
// A file moved or deleted while a guide or a build configuration still names it
// fails silently: the guide sends an agent to a path that is gone, Metro stubs
// nothing, an e2e zone matches no file. This check reads the paths those files
// name and refuses the ones the Git index does not hold.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

// The guides: relative links, anchors and backticked paths. AGENTS.md is loaded
// into every agent session; the others are opened on demand.
const GUIDES = [
  'AGENTS.md', 'README.md', 'scripts/README.md', 'supabase/README.md',
  'doc_web_interne/docs/repository-operations.md',
  'tools/e2e/README.md', 'tools/e2e/CAMPAIGN.md', 'tools/e2e/SDK-NOTES.md',
];

const INSTRUCTION_FILE = 'AGENTS.md';
const INSTRUCTION_BUDGET = 1280;
const overBudget = (markdown) => Buffer.byteLength(markdown, 'utf8') > INSTRUCTION_BUDGET;

// Build and test configuration that names repository files in string literals.
// `relative: false` leaves out the './x' literals of a file where they are
// module specifiers matched inside node_modules, not paths of this repository.
const CONFIGS = [
  { file: 'metro.config.js' },
  { file: 'scripts/metro-native-stubs.js', relative: false },
  { file: 'babel.config.js' },
  { file: 'tools/e2e/zones.mjs' },
  { file: 'scripts/check-mobile-security.js' },
  { file: 'scripts/mobile-release.js' },
  { file: 'scripts/check-monorepo-boundaries.js' },
  { file: 'global.css' },
];

// Paths a clean checkout does not hold: generated, installed or local output.
// Keep this list short; a path that belongs here is one Git ignores on purpose.
const UNTRACKED_ON_PURPOSE = [
  /(^|\/)node_modules(\/|$)/, /(^|\/)\.e2e(\/|$)/, /(^|\/)\.expo(\/|$)/, /(^|\/)\.auth(\/|$)/,
  /^(docs|outputs|screenshots|test-results|dist|web-build|android|ios)(\/|$)/,
  /^apps\/meditation\/(android|ios|dist|web-build)(\/|$)/,
  /(^|\/)uniwind-types\.d\.ts$/, /(^|\/)\.env(\.[\w.-]+)?$/,
  /^\.(git|cache|vercel|codex)\//,
];

// What may follow a module path named without its extension.
const MODULE_SUFFIXES = [
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json',
  '.web.ts', '.web.tsx', '.native.ts', '.native.tsx', '.ios.ts', '.ios.tsx', '.android.ts', '.android.tsx',
  '/index.ts', '/index.tsx', '/index.js',
];
const PATH_EXTENSION = /\.(?:[cm]?[jt]sx?|json|md|mdx|css|sh|toml|ya?ml|sql|html|png|webp|svg)$/;

function indexOf(files) {
  const directories = new Set();
  for (const file of files) {
    const parts = file.split('/');
    for (let depth = 1; depth < parts.length; depth += 1) directories.add(parts.slice(0, depth).join('/'));
  }
  return { files: new Set(files), directories, list: files };
}

function trackedIndex(root) {
  return indexOf(execFileSync('git', ['ls-files', '--cached', '-z'], {
    cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
  }).split('\0').filter(Boolean));
}

function globToRegExp(glob) {
  let source = '';
  for (let index = 0; index < glob.length; index += 1) {
    const char = glob[index];
    if (char === '*' && glob[index + 1] === '*') {
      source += glob[index + 2] === '/' ? '(?:.*/)?' : '.*';
      index += glob[index + 2] === '/' ? 2 : 1;
    } else if (char === '*') source += '[^/]*';
    else if (char === '?') source += '[^/]';
    else if (char === '{') source += '(?:';
    else if (char === '}') source += ')';
    else if (char === ',') source += '|';
    else source += char.replace(/[.+^$()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${source}$`);
}

// A named path exists when the index holds it as a file, a directory, a module
// named without its extension, or a glob that matches at least one file.
function exists(index, named) {
  const target = named.replace(/\/+$/, '');
  if (target === '' || target === '.') return true;
  if (UNTRACKED_ON_PURPOSE.some((pattern) => pattern.test(target))) return true;
  if (/[*?{]/.test(target)) {
    const pattern = globToRegExp(target);
    return index.list.some((file) => pattern.test(file));
  }
  if (index.files.has(target) || index.directories.has(target)) return true;
  return !named.endsWith('/') && MODULE_SUFFIXES.some((suffix) => index.files.has(`${target}${suffix}`));
}

function normalize(file) {
  const normalized = path.posix.normalize(file);
  return normalized.startsWith('../') || normalized === '..' ? null : normalized;
}

// GitHub's heading anchors: lower case, punctuation dropped, spaces to hyphens.
function anchorsOf(markdown) {
  return new Set([...markdown.matchAll(/^#{1,6}\s+(.*)$/gm)].map((match) => match[1].trim().toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-')));
}

function guidePaths(guide, markdown, index, read, { linksOnly = false } = {}) {
  const base = path.posix.dirname(guide);
  const fromGuide = (target) => normalize(path.posix.join(base, target));
  const problems = [];
  for (const match of markdown.matchAll(/\]\(([^)\s]+)\)/g)) {
    const link = match[1];
    if (/^[a-z][a-z0-9+.-]*:/i.test(link)) continue;
    const [target, anchor] = link.split('#');
    const file = target === '' ? guide : fromGuide(decodeURI(target));
    if (file === null || !exists(index, file)) { problems.push({ file: guide, named: link, reason: 'link target not tracked' }); continue; }
    if (anchor && file.endsWith('.md') && index.files.has(file) && !anchorsOf(read(file)).has(anchor)) {
      problems.push({ file: guide, named: link, reason: 'no such heading' });
    }
  }
  if (linksOnly) return problems;
  const topLevel = new Set(index.list.map((file) => file.split('/')[0]));
  const besideGuide = new Set(index.list.filter((file) => base !== '.' && file.startsWith(`${base}/`)).map((file) => file.slice(base.length + 1).split('/')[0]));
  for (const match of markdown.matchAll(/`([^`\s]+)`/g)) {
    const token = match[1];
    if (!token.includes('/') || /[<>=$|;,]|:\/\//.test(token) || token.startsWith('-') || token.startsWith('~') || token.startsWith('/')) continue;
    const relative = token.startsWith('./') || token.startsWith('../');
    const segments = token.replace(/\/+$/, '').split('/');
    // `core/` alone is prose about a folder of the app being described; a longer
    // path, a file name or a known first folder is a path of this repository.
    const pathLike = relative || topLevel.has(segments[0]) || besideGuide.has(segments[0])
      || (segments.length > 1 && (token.endsWith('/') || PATH_EXTENSION.test(token)));
    if (!pathLike) continue;
    const candidates = relative ? [fromGuide(token)] : [normalize(token), fromGuide(token)];
    if (!candidates.some((candidate) => candidate !== null && exists(index, candidate))) {
      problems.push({ file: guide, named: token, reason: 'path not tracked' });
    }
  }
  return problems;
}

function configPaths(config, source, index, { relative: checkRelative = true } = {}) {
  const base = path.posix.dirname(config);
  const topLevel = new Set(index.list.map((file) => file.split('/')[0]));
  // A stylesheet's `@source not` lines exclude folders from class detection,
  // local untracked ones included: only what it reads has to exist.
  const text = config.endsWith('.css') ? source.replace(/^\s*@source\s+not\b.*$/gm, '') : source;
  const problems = [];
  const seen = new Set();
  for (const match of text.matchAll(/(["'`])((?:\.{1,2}\/)?[\w.@-]+(?:\/[\w.*@{},[\]()+-]*)+)\1/g)) {
    const literal = match[2];
    if (seen.has(literal)) continue;
    seen.add(literal);
    const relative = literal.startsWith('./') || literal.startsWith('../');
    if (relative ? !checkRelative : !topLevel.has(literal.split('/')[0])) continue;
    const target = relative ? normalize(path.posix.join(base, literal)) : normalize(literal);
    if (target === null || !exists(index, target)) problems.push({ file: config, named: literal, reason: 'path not tracked' });
  }
  return problems;
}

function checkNamedPaths(root, { guides = GUIDES, configs = CONFIGS } = {}) {
  const index = trackedIndex(root);
  const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
  const problems = [];
  const skills = index.list.filter(file => /(?:^|\/)\.agents\/skills\/.+\.md$/.test(file));
  for (const guide of new Set([...guides, ...skills])) {
    if (!index.files.has(guide)) {
      problems.push({ file: guide, named: guide, reason: 'guide not tracked: update GUIDES in scripts/check-named-paths.cjs' });
      continue;
    }
    const markdown = read(guide);
    problems.push(...guidePaths(guide, markdown, index, read));
    if (guide === INSTRUCTION_FILE && overBudget(markdown)) {
      problems.push({
        file: guide, named: `${Buffer.byteLength(markdown, 'utf8')} bytes`,
        reason: `over its ${INSTRUCTION_BUDGET}-byte budget: it is loaded into every agent session, so move the rule into a lint, a type or a test, or remove text of the same size`,
      });
    }
  }
  // Architecture records can mention retired paths in examples. Their links still need to resolve.
  for (const file of index.list) {
    if (!file.endsWith('.md') || guides.includes(file)) continue;
    if (/^(specs\/|doc_web_interne\/docs\/(?:architecture\/|MOBILE_VERSIONING|LUCID_TRAINER)|apps\/.*README\.md|tools\/e2e\/)/.test(file)) {
      problems.push(...guidePaths(file, read(file), index, read, { linksOnly: true }));
    }
  }
  for (const { file, ...options } of configs) {
    if (index.files.has(file)) problems.push(...configPaths(file, read(file), index, options));
    else problems.push({ file, named: file, reason: 'configuration file not tracked: update CONFIGS in scripts/check-named-paths.cjs' });
  }
  return problems;
}

function main(root = path.resolve(__dirname, '..')) {
  let problems;
  try {
    problems = checkNamedPaths(root);
  } catch (error) {
    console.error(`Named paths could not be checked: ${error.message}`);
    process.exitCode = 1;
    return;
  }
  if (problems.length === 0) {
    console.log(`Named paths passed (guides, skills and ${CONFIGS.length} configuration files).`);
    return;
  }
  console.error('These guides and configuration files need attention:');
  for (const problem of problems) console.error(`  ${problem.file}: ${problem.named} [${problem.reason}]`);
  console.error('Update the name to where the file lives now, or remove it. A path Git ignores on purpose goes in UNTRACKED_ON_PURPOSE.');
  process.exitCode = 1;
}

if (require.main === module) main();
module.exports = { GUIDES, CONFIGS, INSTRUCTION_BUDGET, overBudget, anchorsOf, checkNamedPaths, configPaths, exists, globToRegExp, guidePaths, indexOf, trackedIndex };
