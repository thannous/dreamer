const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { test } = require('node:test');
const { ACCEPTED, checkPlatformSiblings, runtimeExports, siblingGroups, staleAccepted } = require('./check-platform-siblings.cjs');

// tsc resolves x.ts, Jest loads one sibling and Metro serves the other: only a
// comparison of the files sees an export that one platform lacks.
const sources = {
  'shared/auth/auth.ts': 'export function signIn() {}\nexport const setMockProfileHost = () => undefined;\nexport type Session = { id: string };',
  'shared/auth/auth.web.ts': 'export function signIn() {}',
  'shared/ui/Sheet.tsx': 'export function Sheet() { return null; }\nexport default Sheet;',
  'shared/ui/Sheet.ios.tsx': 'function Sheet() { return null; }\nexport { Sheet };\nexport default Sheet;',
  'shared/ui/Sheet.android.tsx': 'const Sheet = () => null;\nexport { Sheet, Sheet as default };',
  'shared/ui/Sheet.types.ts': 'export type SheetProps = { open: boolean };',
  'shared/ui/__tests__/Sheet.web.test.tsx': 'export const onlyInTest = 1;',
  'apps/meditation/lib/env.ts': 'export const a = 1;',
  'apps/meditation/lib/env.web.ts': 'export const b = 1;',
};
const files = Object.keys(sources);
const read = (file) => sources[file];

test('a sibling group is a module with at least one platform file; tests, types and Meditation stay out', () => {
  assert.deepEqual(siblingGroups(files), [
    { base: 'shared/auth/auth', members: ['shared/auth/auth.ts', 'shared/auth/auth.web.ts'] },
    { base: 'shared/ui/Sheet', members: ['shared/ui/Sheet.android.tsx', 'shared/ui/Sheet.ios.tsx', 'shared/ui/Sheet.tsx'] },
  ]);
});

test('runtime exports follow every export form and leave types out', () => {
  const text = [
    'export function a() {}', 'export async function b() {}', 'export const { c, d: [e] } = source;', 'export class F {}',
    'export enum G { One }', 'export type H = string;', 'export interface I {}', 'export { j, k as l, type M };',
    'export type { N } from "./n";', 'export * from "./o";', 'export * as p from "./p";', 'export default a;',
    'export declare const q: number;',
  ].join('\n');
  assert.deepEqual([...runtimeExports('x.ts', text)].sort(), ['* from ./o', 'F', 'G', 'a', 'b', 'c', 'default', 'e', 'j', 'l', 'p']);
});

test('an export added to one sibling alone is refused, the way setMockProfileHost broke the web', () => {
  assert.deepEqual(checkPlatformSiblings(files, read, {}), [
    { base: 'shared/auth/auth', file: 'shared/auth/auth.web.ts', missing: ['setMockProfileHost'], exportedBy: ['shared/auth/auth.ts'] },
  ]);
  // The same three export forms on three platforms are one set of names.
  assert.deepEqual(checkPlatformSiblings(files.filter((file) => file.startsWith('shared/ui/')), read, {}), []);
});

test('an accepted difference passes, and must leave the table once it is gone', () => {
  const accepted = { 'shared/auth/auth.web.ts': ['setMockProfileHost'] };
  assert.deepEqual(checkPlatformSiblings(files, read, accepted), []);
  assert.deepEqual(staleAccepted(files, read, accepted), []);
  assert.deepEqual(staleAccepted(files, read, { 'shared/auth/auth.web.ts': ['signIn'], 'shared/gone.web.ts': ['x'] }), [
    { file: 'shared/auth/auth.web.ts', names: ['signIn'], reason: 'no longer differs' },
    { file: 'shared/gone.web.ts', names: ['x'], reason: 'no sibling group' },
  ]);
});

test('this repository passes with its accepted differences, and the command line says so', () => {
  // Every accepted difference still names a real one: a stale entry fails the command below.
  assert.ok(Object.values(ACCEPTED).every((names) => names.length > 0));
  const run = spawnSync(process.execPath, [path.join(__dirname, 'check-platform-siblings.cjs')], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /Platform siblings passed \(\d+ groups/);
});
