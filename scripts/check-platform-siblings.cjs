#!/usr/bin/env node
// Metro serves `x.web.ts` on the web and `x.ts` (or `x.ios.ts`, `x.android.ts`,
// `x.native.ts`) elsewhere, while TypeScript only resolves `x.ts`: an export
// added to one sibling type-checks and then fails at startup on the other
// platform. No unit test sees it, because Jest loads one sibling. This check
// compares the runtime exports of every sibling group.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

// Where the Dreamer and Lucid apps keep code Metro resolves per platform.
const ROOTS = ['app/', 'apps/dreamer/', 'apps/lucid/', 'shared/', 'components/', 'context/', 'hooks/', 'lib/', 'services/', 'constants/'];
const SIBLING = /^(.*?)(?:\.(web|ios|android|native))?\.(ts|tsx)$/;

// Exports one sibling has and another lacks, accepted as they are. Each entry
// names the file that lacks the export and says why no importer can miss it
// (checked on 2026-11-29: each name is read only inside the file that exports it).
const ACCEPTED = {
  // The native e-mail link redirect: the web sign-in redirects through its own bootstrap.
  'shared/auth/auth.web.ts': ['getNativeEmailRedirect'],
  // The web siblings read the bundled copy of the symbol data (a cross-origin
  // fetch to noctalia.app would need CORS headers), so they have no URL to export.
  'apps/dreamer/features/symbols/atlasData.web.ts': ['SYMBOL_ATLAS_URL'],
  'apps/dreamer/features/symbols/extendedContent.web.ts': ['SYMBOL_CONTENT_BASE_URL'],
};

function siblingGroups(files) {
  const groups = new Map();
  for (const file of files) {
    if (!ROOTS.some((root) => file.startsWith(root))) continue;
    if (file.endsWith('.d.ts') || /(^|\/)__tests__\//.test(file) || /\.test\.tsx?$/.test(file)) continue;
    const match = SIBLING.exec(file);
    if (!match) continue;
    if (!groups.has(match[1])) groups.set(match[1], []);
    groups.get(match[1]).push(file);
  }
  return [...groups].filter(([, members]) => members.length > 1 && members.some((file) => SIBLING.exec(file)[2]))
    .map(([base, members]) => ({ base, members: members.sort() }));
}

function bindingNames(name, names) {
  if (ts.isIdentifier(name)) names.add(name.text);
  else for (const element of name.elements) if (!ts.isOmittedExpression(element)) bindingNames(element.name, names);
}

// The names a module exports at runtime: types and interfaces are erased.
function runtimeExports(file, text) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const names = new Set();
  for (const statement of source.statements) {
    const modifiers = ts.canHaveModifiers(statement) ? ts.getModifiers(statement) ?? [] : [];
    const exported = modifiers.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword);
    const isDefault = modifiers.some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword);
    const declared = modifiers.some((modifier) => modifier.kind === ts.SyntaxKind.DeclareKeyword);
    if (ts.isExportAssignment(statement)) names.add('default');
    else if (ts.isExportDeclaration(statement)) {
      if (statement.isTypeOnly) continue;
      if (!statement.exportClause) names.add(`* from ${statement.moduleSpecifier.text}`);
      else if (ts.isNamespaceExport(statement.exportClause)) names.add(statement.exportClause.name.text);
      else for (const element of statement.exportClause.elements) if (!element.isTypeOnly) names.add(element.name.text);
    } else if (!exported || declared) continue;
    else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) bindingNames(declaration.name, names);
    } else if (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement) || ts.isEnumDeclaration(statement)) {
      names.add(isDefault || !statement.name ? 'default' : statement.name.text);
    }
  }
  return names;
}

function checkPlatformSiblings(files, read, accepted = ACCEPTED) {
  const problems = [];
  for (const { base, members } of siblingGroups(files)) {
    const exportsOf = new Map(members.map((file) => [file, runtimeExports(file, read(file))]));
    const all = new Set([...exportsOf.values()].flatMap((names) => [...names]));
    for (const file of members) {
      const allowed = new Set(accepted[file] ?? []);
      const missing = [...all].filter((name) => !exportsOf.get(file).has(name) && !allowed.has(name)).sort();
      if (missing.length) problems.push({ base, file, missing, exportedBy: members.filter((other) => other !== file) });
    }
  }
  return problems;
}

// An accepted difference that no longer exists must leave the table.
function staleAccepted(files, read, accepted = ACCEPTED) {
  const groups = siblingGroups(files);
  const stale = [];
  for (const [file, names] of Object.entries(accepted)) {
    const group = groups.find(({ members }) => members.includes(file));
    if (!group) { stale.push({ file, names, reason: 'no sibling group' }); continue; }
    const own = runtimeExports(file, read(file));
    const others = new Set(group.members.filter((other) => other !== file).flatMap((other) => [...runtimeExports(other, read(other))]));
    const gone = names.filter((name) => own.has(name) || !others.has(name));
    if (gone.length) stale.push({ file, names: gone, reason: 'no longer differs' });
  }
  return stale;
}

function trackedFiles(root) {
  return execFileSync('git', ['ls-files', '--cached', '-z'], {
    cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
  }).split('\0').filter(Boolean);
}

function main(root = path.resolve(__dirname, '..')) {
  let files; let problems; let stale;
  const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
  try {
    files = trackedFiles(root);
    problems = checkPlatformSiblings(files, read);
    stale = staleAccepted(files, read);
  } catch (error) {
    console.error(`Platform siblings could not be checked: ${error.message}`);
    process.exitCode = 1;
    return;
  }
  if (problems.length === 0 && stale.length === 0) {
    console.log(`Platform siblings passed (${siblingGroups(files).length} groups export the same names).`);
    return;
  }
  if (problems.length) {
    console.error('These platform files lack an export their sibling has (the other platform fails at startup):');
    for (const problem of problems) console.error(`  ${problem.file}: ${problem.missing.join(', ')} (exported by ${problem.exportedBy.join(', ')})`);
    console.error('Export the name from every sibling, or record why it differs in ACCEPTED (scripts/check-platform-siblings.cjs).');
  }
  if (stale.length) {
    console.error('These ACCEPTED entries no longer describe a difference; remove them:');
    for (const entry of stale) console.error(`  ${entry.file}: ${entry.names.join(', ')} [${entry.reason}]`);
  }
  process.exitCode = 1;
}

if (require.main === module) main();
module.exports = { ACCEPTED, checkPlatformSiblings, runtimeExports, siblingGroups, staleAccepted };
