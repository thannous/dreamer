// A journey finds its controls by test ID, written as a string. When the app renames or
// drops an ID, the journey only fails minutes into a run, and only when that run is launched.
// This test reads the sources instead: every literal ID a journey asks for, directly or
// through one of its helpers, must still be written in the app, or be composed there from
// a template. A registry entry (`TID.Button.SaveDream`) counts only while the app uses it.
//
// Limits: it reads text, not JSX. Every string literal in the app sources counts as written,
// not only test IDs, so an ID that survives as another string (a key, a route) still passes.
// IDs listed in an array and unpacked in a loop are not collected, and a helper called as a
// method (`fixtures.tap(id)`) is not followed. An ID composed after a variable
// (`${testID}.option.${value}`) is checked up to the next variable, not beyond.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, posix, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseSync, visitorKeys } from 'oxc-parser';

const root = fileURLToPath(new URL('../../', import.meta.url));
const here = fileURLToPath(new URL('.', import.meta.url));

function files(dir, keep, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '__tests__' || entry.name.startsWith('.')) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files(path, keep, out);
    else if (keep(entry.name)) out.push(path);
  }
  return out;
}

// Where the three apps and the site write their test IDs.
const APP_SOURCES = ['app', 'apps/dreamer', 'apps/lucid', 'shared', 'widgets', 'apps/meditation', 'docs-src'];
const isSource = name => /\.(tsx?|jsx?|mjs|cjs|html|njk)$/.test(name) && !/\.test\./.test(name);

// The ID registries, and the sources whose `TID.…` each one resolves: Meditation has its own.
const MEDITATION = 'apps/meditation/';
const REGISTRIES = [
  { file: 'shared/platform/testIDs.ts', reads: file => !file.startsWith(MEDITATION) },
  { file: `${MEDITATION}lib/testIDs.ts`, reads: file => file.startsWith(MEDITATION) },
];

// IDs the app does not write: the operating system's own controls.
const OUTSIDE_THE_APP = new Set([
  'com.android.permissioncontroller:id/permission_message',
  'com.android.permissioncontroller:id/permission_deny_button',
  'Return',
]);

function parse(text, name = 'source.ts') {
  const { program, errors } = parseSync(name, text);
  assert.deepEqual(errors, [], `Could not parse ${name} for test IDs`);
  return program;
}

// Link parents so a call can be traced back to its enclosing function or assertion.
function visit(node, each, parent) {
  if (!node) return;
  node.parent = parent;
  each(node);
  for (const key of visitorKeys[node.type]) {
    const child = node[key];
    if (Array.isArray(child)) {
      for (const item of child) visit(item, each, node);
    } else visit(child, each, node);
  }
}

/** The registry's entries: `TID.Button.SaveDream` → the text that writes its ID ('btn.saveDream', or a template). */
export function registryEntries(text) {
  const entries = new Map();
  const source = node => text.slice(node.start, node.end);
  const walk = (object, path) => {
    for (const property of object.properties) {
      if (property.type !== 'Property' || property.method || property.shorthand || property.computed) continue;
      const key = [...path, source(property.key)];
      if (property.value.type === 'ObjectExpression') walk(property.value, key);
      else entries.set(key.join('.'), source(property.value));
    }
  };
  visit(parse(text), node => {
    if (node.type !== 'VariableDeclarator' || node.id.name !== 'TID') return;
    let value = node.init;
    while (value?.type === 'TSAsExpression' || value?.type === 'TSSatisfiesExpression') value = value.expression;
    if (value?.type === 'ObjectExpression') walk(value, ['TID']);
  });
  return entries;
}

/**
 * The text in which the app writes its IDs: its sources outside the registries, and the
 * registry entries those sources use. The app reads its registries only as `TID.Group.Key`
 * (or `TID.Group.Key(id)`): an entry nothing reads that way no longer reaches a screen.
 */
export function appText(sources, registries) {
  const outside = sources.filter(({ file }) => !registries.some(registry => registry.file === file));
  const used = registries.flatMap(({ text, reads }) => {
    const read = new Set(outside.filter(({ file }) => reads(file)).flatMap(({ text: source }) => source.match(/\bTID(?:\.\w+)+/g) ?? []));
    return [...registryEntries(text)].filter(([key]) => read.has(key)).map(([, value]) => value);
  });
  return [...outside.map(({ text }) => text), ...used].join('\n');
}

const SEPARATORS = '.-_:';

/**
 * Index the exact strings sourceWrites looks for, including both the shorter
 * literal and its concatenation. Leave the closing quote available to start
 * the next match. Punctuation outside this alphabet uses the original scan.
 */
export function indexTestIds(source) {
  const fragments = new Set();
  for (const [head, end] of source.matchAll(/['"`}][\w.:/-]+(?=(['"`](?: \+)?|\$\{))/g)) {
    fragments.add(head + end);
    if (end.endsWith(' +')) fragments.add(head + end[0]);
  }
  const indexed = { includes: fragment => fragments.has(fragment) };
  return id => sourceWrites(/^[\w.:/-]+$/.test(id) ? indexed : source, id);
}

/**
 * Whether a template writes the end of `id` from `at` after a variable: `${x}-toggle` ends
 * there, or `${x}.option.${y}` goes on with another variable after a separator.
 */
function composedAfter(source, id, at) {
  if (source.includes(`}${id.slice(at)}\``)) return true;
  for (let end = at + 2; end < id.length; end++) {
    if (SEPARATORS.includes(id[end - 1]) && source.includes(`}${id.slice(at, end)}\${`)) return true;
  }
  return false;
}

/** Whether `source` writes `id` in full, or builds it from a template or a concatenation. */
export function sourceWrites(source, id) {
  if ([`'${id}'`, `"${id}"`, `\`${id}\``].some(quoted => source.includes(quoted))) return true;
  for (let at = 1; at < id.length; at++) {
    if (!SEPARATORS.includes(id[at])) continue;
    const head = id.slice(0, at + 1);
    // `prefix.${x}` or 'prefix.' + x.
    if (source.includes(`\`${head}\${`) || source.includes(`'${head}' +`) || source.includes(`"${head}" +`)) return true;
    // `${x}.suffix`: only on a base the app writes itself, or `${x}-toggle` would vouch for
    // every ID ending in `-toggle` once any control composes one.
    if (composedAfter(source, id, at) && sourceWrites(source, id.slice(0, at))) return true;
  }
  return false;
}

const calledName = ({ callee }) => callee.type === 'Identifier' ? callee.name
  : callee.type === 'MemberExpression' && !callee.computed ? callee.property.name : undefined;

/** The strings an argument can be: 'id', `id`, or a choice between them. */
function literals(node) {
  if (node.type === 'Literal' && typeof node.value === 'string') return [node.value];
  if (node.type === 'TemplateLiteral' && !node.expressions.length) return [node.quasis[0].value.cooked];
  if (node.type === 'ParenthesizedExpression') return literals(node.expression);
  if (node.type === 'ConditionalExpression') return [...literals(node.consequent), ...literals(node.alternate)];
  return [];
}

function bindingTarget(binding) {
  if (binding.type === 'AssignmentPattern') return binding.left;
  if (binding.type === 'RestElement') return binding.argument;
  return binding;
}

function bindsName(binding, name) {
  const target = bindingTarget(binding);
  if (target.type === 'ObjectPattern') return target.properties.some(p => bindsName(p.value ?? p, name));
  if (target.type === 'ArrayPattern') return target.elements.some(e => e && bindsName(e, name));
  return target.type === 'Identifier' && target.name === name;
}

function declaresName(node, name) {
  const declares = statement => statement?.type === 'VariableDeclaration' && statement.declarations.some(d => bindsName(d.id, name));
  if (node.type === 'ForStatement') return declares(node.init);
  if (node.type === 'ForOfStatement' || node.type === 'ForInStatement') return declares(node.left);
  if (node.type !== 'BlockStatement' && node.type !== 'Program') return false;
  return node.body.some(statement => declares(statement.declaration ?? statement));
}

const isFunction = node => node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression';

function functionName(fn) {
  if (fn.id) return fn.id.name;
  const { parent } = fn;
  if (parent.type === 'VariableDeclarator') return parent.id.name;
  if ((parent.type === 'Property' || parent.type === 'MethodDefinition') && !parent.computed) return parent.key.name;
  return undefined;
}

/** The named function and the position of the parameter that `identifier` reads, if it reads one. */
function parameterOf(identifier) {
  for (let node = identifier.parent; node; node = node.parent) {
    if (isFunction(node)) {
      const at = node.params.findIndex(parameter => bindsName(parameter, identifier.name));
      // A destructured parameter is not the ID itself.
      if (at >= 0) return bindingTarget(node.params[at]).type === 'Identifier' ? { name: functionName(node), at } : undefined;
    } else if (declaresName(node, identifier.name)) return undefined;
  }
  return undefined;
}

/** Only asserted absent: `expect(getByTestId(id)).toHaveCount(0)`, an ID that may be gone on purpose. */
function assertedAbsent(call) {
  const expectation = call.parent;
  if (expectation.type !== 'CallExpression' || calledName(expectation) !== 'expect' || expectation.arguments[0] !== call) return false;
  const matcher = expectation.parent;
  if (matcher.type !== 'MemberExpression' || matcher.computed || matcher.property.name !== 'toHaveCount') return false;
  const count = matcher.parent;
  return count.type === 'CallExpression' && count.arguments.length === 1 && count.arguments[0].raw === '0';
}

/** Where a relative import of `file` points among the journeys, if it points to one. */
function moduleAt(file, specifier, journeys) {
  if (!specifier.startsWith('.')) return undefined;
  // Sources are named with `/` on every system.
  const base = posix.join(posix.dirname(file), specifier);
  return [base, `${base}.ts`, posix.join(base, 'index.ts')].find(candidate => journeys.has(candidate));
}

/** Each journey file parsed once: its calls, the functions it names, and the names it imports or re-exports. */
function readJourneys(sources) {
  const journeys = new Map(sources.map(({ file, text }) => [file, { ast: parse(text, file), calls: [], defines: new Set(), links: new Map() }]));
  for (const [file, journey] of journeys) {
    visit(journey.ast, node => {
      if (node.type === 'CallExpression') journey.calls.push(node);
      if (isFunction(node) && functionName(node)) journey.defines.add(functionName(node));
      if ((node.type !== 'ImportDeclaration' && node.type !== 'ExportNamedDeclaration') || !node.source) return;
      const from = moduleAt(file, node.source.value, journeys);
      if (!from) return;
      for (const specifier of node.specifiers) {
        if (specifier.type === 'ImportSpecifier') journey.links.set(specifier.local.name, { from, name: specifier.imported.name });
        if (specifier.type === 'ExportSpecifier') journey.links.set(specifier.exported.name, { from, name: specifier.local.name });
      }
    });
  }
  return journeys;
}

/** The function a name called in `file` stands for: one the file defines, or one it imports. */
function definition(journeys, file, name, seen = new Set()) {
  const key = `${file}#${name}`;
  if (journeys.get(file)?.defines.has(name)) return key;
  const link = journeys.get(file)?.links.get(name);
  if (!link || seen.has(key)) return undefined;
  return definition(journeys, link.from, link.name, seen.add(key));
}

/**
 * The helpers that hand one of their parameters to `getByTestId`, directly or through another
 * such helper: `file#name` → the positions of those parameters. Read from the journeys' own
 * code, so a new helper is covered without a list to keep. A name resolves in the file that
 * calls it, so another file's unrelated `box(selector)` is not taken for a helper `box(id)`.
 */
function testIdHelpers(journeys) {
  const helpers = new Map();
  for (let grew = true; grew;) {
    grew = false;
    for (const [file, { calls }] of journeys) {
      for (const call of calls) {
        for (const at of positions(journeys, helpers, file, call)) {
          const argument = call.arguments[at];
          const parameter = argument?.type === 'Identifier' ? parameterOf(argument) : undefined;
          if (!parameter?.name) continue;
          const key = `${file}#${parameter.name}`;
          if (!helpers.has(key)) helpers.set(key, new Set());
          if (helpers.get(key).has(parameter.at)) continue;
          helpers.get(key).add(parameter.at);
          grew = true;
        }
      }
    }
  }
  return helpers;
}

/** The positions at which `call` takes a test ID: `getByTestId`'s first, or a helper's. */
function positions(journeys, helpers, file, call) {
  if (calledName(call) === 'getByTestId') return [0];
  if (call.callee.type !== 'Identifier') return [];
  return [...helpers.get(definition(journeys, file, call.callee.name)) ?? []];
}

/** The literal IDs that journeys expect to find, themselves or through a helper, as [id, file] in reading order. */
export function askedTestIds(sources) {
  const journeys = readJourneys(sources);
  const helpers = testIdHelpers(journeys);
  return [...journeys].flatMap(([file, { calls }]) => calls
    .filter(call => calledName(call) !== 'getByTestId' || !assertedAbsent(call))
    .flatMap(call => positions(journeys, helpers, file, call).flatMap(at => call.arguments[at] ? literals(call.arguments[at]) : []))
    .map(id => [id, file]));
}

/** The literal IDs one journey `text` expects to find. */
export const expectedTestIds = text => askedTestIds([{ file: 'journey.ts', text }]).map(([id]) => id);

/** Every such ID of the journeys and their fixtures, with the files that ask for it. */
export function journeyTestIds() {
  const sources = [...files(join(here, 'tests'), name => name.endsWith('.ts')), ...readdirSync(here).filter(name => name.endsWith('.ts')).map(name => join(here, name))]
    .map(file => ({ file: relative(root, file).split('\\').join('/'), text: readFileSync(file, 'utf8') }));
  const asked = new Map();
  for (const [id, file] of askedTestIds(sources)) {
    if (!asked.has(id)) asked.set(id, []);
    asked.get(id).push(file);
  }
  return asked;
}

test('a composed or renamed test ID is told apart from one the source writes', () => {
  const source = "testID='btn.save' testID='btn.paywall.selectAnnual' testID={`${testID}.price`} testID={`dream.item.${id}`}";
  assert.equal(sourceWrites(source, 'btn.save'), true);
  assert.equal(sourceWrites(source, 'btn.paywall.selectAnnual.price'), true);
  assert.equal(sourceWrites(source, 'dream.item.42'), true);
  assert.equal(sourceWrites(source, 'btn.saveDream'), false);
  assert.equal(sourceWrites(source, 'screen.journal'), false);
});

test('an ID composed after a variable needs a base the app writes, and the rest of the template', () => {
  const source = [
    "<Disclosure testID='sleep-timer' /> <Pressable testID={`${testID}-toggle`} />",
    "<Choice testID='settings-choice' /> <Option testID={`${testID}.option.${option.value}`} />",
  ].join('\n');
  assert.equal(sourceWrites(source, 'sleep-timer-toggle'), true);
  assert.equal(sourceWrites(source, 'sleep-playback-toggle'), false, 'the app writes `-toggle` after a variable, but never `sleep-playback`');
  assert.equal(sourceWrites(source, 'sleep-timer-toggle-extra'), false, 'the template ends at `-toggle`');
  assert.equal(sourceWrites(source, 'settings-choice.option.fr'), true);
  assert.equal(sourceWrites(source, 'settings-choice.option'), false, 'the template goes on with a variable after `.option.`');
  assert.equal(sourceWrites("<Row testID={`${prefix}-timer`} /> testID='sleep' testID={`${testID}-sheet`}", 'sleep-timer-sheet'), true,
    'a base may itself be composed');
  assert.equal(sourceWrites("<Row testID={`${prefix}-timer`} /> testID={`${testID}-sheet`}", 'sleep-timer-sheet'), false,
    'down to a base the app writes');
});

test('a registry entry the app no longer reads is not written by the app', () => {
  const registry = [
    'export const TID = {',
    "  Button: { Save: 'btn.save', Gone: 'btn.gone', Item: (id: string) => `dream.item.${id}` },",
    "  Screen: { Paywall: 'screen.paywall', Journal: 'screen.journal' },",
    '} as const;',
  ].join('\n');
  const sources = [
    { file: 'shared/platform/testIDs.ts', text: registry },
    { file: 'app/save.tsx', text: '<Button testID={TID.Button.Save} /> {dreams.map(d => <Row testID={TID.Button.Item(d.id)} />)}' },
    { file: 'app/legacy.tsx', text: "<Text testID='screen.journal' />" },
    { file: `${MEDITATION}lib/testIDs.ts`, text: registry },
    { file: `${MEDITATION}app/paywall.tsx`, text: '<View testID={TID.Screen.Paywall} />' },
  ];
  const text = appText(sources, [
    { ...REGISTRIES[0], text: registry },
    { ...REGISTRIES[1], text: registry },
  ]);
  assert.equal(sourceWrites(text, 'btn.save'), true);
  assert.equal(sourceWrites(text, 'dream.item.42'), true);
  assert.equal(sourceWrites(text, 'screen.journal'), true, 'written as a literal outside the registry');
  assert.equal(sourceWrites(text, 'screen.paywall'), true, 'read by Meditation from its own registry');
  assert.equal(sourceWrites(text, 'btn.gone'), false, 'still defined, but no screen reads it');
  assert.equal(sourceWrites(appText(sources.slice(0, 3), [{ ...REGISTRIES[0], text: registry }]), 'screen.paywall'), false,
    "Meditation's use does not keep Dreamer's entry alive");
});

test('an ID only asserted absent is not expected in the app', () => {
  const journey = [
    "await expect(screen.getByTestId('btn.removed')).toHaveCount(0);",
    "await expect(screen.getByTestId('btn.kept', { visible: true })).toHaveCount(1);",
    "await screen.getByTestId('btn.save').tap();",
    'await screen.getByTestId(open ? "btn.close" : `btn.open`).tap();',
  ].join('\n');
  assert.deepEqual(expectedTestIds(journey), ['btn.kept', 'btn.save', 'btn.close', 'btn.open']);
});

test("an ID handed to a helper that calls getByTestId is expected, at that helper's position only", () => {
  const fixtures = [
    "export async function billingTap(screen, id: string, direction: 'up' | 'down' = 'down') {",
    '  const target = screen.getByTestId(id, { visible: true });',
    '  await screen.scrollUntilVisible(target, { direction });',
    '}',
    'export const tapAll = async (screen, first: string, ...rest) => { await billingTap(screen, first); };',
    "export async function typeInto(screen, text: string) { await screen.getByTestId('input.dream').fill(text); }",
    'export function shadowed(id: string) { for (const id of ids) screen.getByTestId(id); }',
  ].join('\n');
  const journey = [
    "import { billingTap, tapAll as tapEach, typeInto, shadowed } from '../fixtures';",
    "await billingTap(screen, 'sleep-playback-toggle', 'up');",
    "await tapEach(screen, 'btn.first');",
    "await typeInto(screen, 'a dream about the sea');",
    "shadowed('not.an.id');",
  ].join('\n');
  // Another journey's own `box` reads a CSS selector, not a test ID, whatever `box` means elsewhere.
  const site = "const box = (id: string) => document.querySelector(id); box('.atlas-rail');";
  const explorer = "const box = (id: string) => page.getByTestId(id).boundingBox(); await box('btn.explore');";
  const sources = [['fixtures.ts', fixtures], ['tests/journey.ts', journey], ['tests/site.ts', site], ['tests/explorer.ts', explorer]]
    .map(([file, text]) => ({ file: `tools/e2e/${file}`, text }));
  assert.deepEqual(askedTestIds(sources), [
    ['input.dream', 'tools/e2e/fixtures.ts'],
    ['sleep-playback-toggle', 'tools/e2e/tests/journey.ts'],
    ['btn.first', 'tools/e2e/tests/journey.ts'],
    ['btn.explore', 'tools/e2e/tests/explorer.ts'],
  ]);
});

test('Oxc keeps Unicode offsets, re-exported helper arguments and local bindings distinct', () => {
  const registry = '// 🌙 é\nexport const TID = { Action: { Save: "id.save" } } as const satisfies Registry;';
  assert.equal(registryEntries(registry).get('TID.Action.Save'), '"id.save"');
  const sources = [
    { file: 'lib/helpers.ts', text: `
      export const pick = (context, id = "default") => screen.getByTestId(id);
      export function shadow(id) {
        for (const { key: id } of items) screen.getByTestId(id);
      }
    ` },
    { file: 'lib/index.ts', text: "export { pick as select, shadow } from './helpers';" },
    { file: 'tests/check.ts', text: `
      import { select, shadow } from '../lib';
      select(screen, active ? 'id.écran' : 'id.other');
      shadow('ignored');
    ` },
  ];
  assert.deepEqual(askedTestIds(sources).map(([id]) => id), ['id.écran', 'id.other']);
  assert.throws(() => expectedTestIds('screen.getByTestId("unfinished'), /Could not parse/);
});

test('indexed lookups agree with the text scan for literals, composed IDs and missing controls', () => {
  const source = [
    "'btn.save' \"btn.home\" `btn.new` 'dream.' + id \"row:\" + key",
    "`step/${number}` `${testID}.option.${value}` `${testID}-toggle`",
    "`${prefix}-timer` 'sleep' 'écran' 'choice[0]' 'a'b' 'broken\"",
  ].join('\n');
  const written = indexTestIds(source);
  for (const id of [
    'btn.save', 'btn.home', 'btn.new', 'btn.gone', 'btn', 'dream.', 'dream.42', 'row:7', 'step/1',
    'btn.save.option.fr', 'btn.save.option', 'btn.missing.option.fr', 'btn.home-toggle-extra',
    'sleep-timer-toggle', 'other-timer-toggle', 'écran', 'choice[0]', 'a', 'b', 'broken',
  ]) assert.equal(written(id), sourceWrites(source, id), id);
});

test('every test ID a journey asks for is still written in the app', () => {
  const sources = APP_SOURCES.flatMap(dir => files(join(root, dir), isSource))
    .map(file => ({ file: relative(root, file).split('\\').join('/'), text: readFileSync(file, 'utf8') }));
  const registries = REGISTRIES.map(registry => ({ ...registry, text: readFileSync(join(root, registry.file), 'utf8') }));
  const source = appText(sources, registries);
  const asked = journeyTestIds();
  assert.ok(asked.size > 300, 'the journeys were not read');
  const written = indexTestIds(source);
  const gone = [...asked].filter(([id]) => !OUTSIDE_THE_APP.has(id) && !written(id))
    .map(([id, from]) => `${id} (${[...new Set(from)].join(', ')})`);
  assert.deepEqual(gone, [], 'These test IDs are no longer written in the app. Rename them in the journeys too, or restore them in the app.');
});
