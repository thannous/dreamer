const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { BASELINE, compileFile, grownEntries, isSource } = require('./check-react-compiler.cjs');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT = path.join(__dirname, 'check-react-compiler.cjs');
const COMPILED = `import { useState } from 'react';
import { Text } from 'react-native';
export function Card({ dream }: { dream: { title: string } }) {
  const [open, setOpen] = useState(false);
  return <Text onPress={() => setOpen(!open)}>{open ? dream.title : null}</Text>;
}
`;
const SKIPPED = `import { useState } from 'react';
export function useSave(save: () => Promise<void>) {
  const [saving, setSaving] = useState(false);
  return { saving, run: async () => { setSaving(true); try { await save(); } finally { setSaving(false); } } };
}
`;

test('names the function the compiler of the build leaves out, and its reason', () => {
  assert.deepEqual(compileFile(ROOT, 'shared/ui/Card.tsx', COMPILED), { compiled: 1, skipped: [] });
  const { compiled, skipped } = compileFile(ROOT, 'shared/ui/useSave.ts', SKIPPED);
  assert.deepEqual({ compiled, lines: skipped.map(({ line }) => line) }, { compiled: 0, lines: [2] });
  assert.match(skipped[0].reason, /TryStatement/);
  const optedOut = COMPILED.replace('  const [open', "  'use no memo';\n  const [open");
  assert.match(compileFile(ROOT, 'shared/ui/Card.tsx', optedOut).skipped[0].reason, /directive/);
  assert.deepEqual(compileFile(ROOT, 'shared/ui/values.ts', 'export const values = [1, 2];'), { compiled: 0, skipped: [] });
});

test('covers Dreamer, Lucid and the shared code, without their tests', () => {
  const files = ['app/index.tsx', 'apps/dreamer/a.ts', 'apps/lucid/app/b.tsx', 'shared/c.web.tsx', 'apps/meditation/app/index.tsx',
    'shared/ui/__tests__/d.test.tsx', 'apps/dreamer/tests/e.tsx', 'shared/f.d.ts', 'shared/g.json', 'scripts/h.ts'];
  assert.deepEqual(files.filter(isSource), files.slice(0, 4));
});

test('the baseline gains no entry; a renamed file keeps its own', () => {
  const previous = { 'shared/a.ts': 1, 'shared/b.ts': 2 };
  assert.deepEqual(grownEntries({ 'shared/a.ts': 1, 'shared/b.ts': 1 }, previous), []);
  assert.deepEqual(grownEntries({ 'shared/a.ts': 2, 'shared/c.ts': 1 }, previous), ['shared/a.ts', 'shared/c.ts']);
  assert.deepEqual(grownEntries({ 'shared/c.ts': 1 }, previous, new Map([['shared/c.ts', 'shared/a.ts']])), []);
});

test('a PR fails on a new skip, on an entry added for it and on an entry left behind', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'noctalia-react-compiler-'));
  try {
    const env = { ...process.env, VERIFY_LOCAL_KIND: '', VERIFY_LOCAL_MERGE_BASE: '' };
    const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: root, env, encoding: 'utf8' });
    const write = (file, text) => { fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); fs.writeFileSync(path.join(root, file), text); };
    const list = (entries) => write(BASELINE, JSON.stringify(entries));
    const check = (...args) => {
      git('add', '-A');
      const result = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: root, env, encoding: 'utf8' });
      return { status: result.status, output: result.stdout + result.stderr };
    };
    fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(root, 'node_modules'), 'junction');
    write('.gitignore', 'node_modules\n');
    for (const file of ['babel.config.js', 'scripts/compact-native-locales.js', 'scripts/native-svg-imports.js']) {
      write(file, fs.readFileSync(path.join(ROOT, file), 'utf8'));
    }
    write('shared/useSave.ts', SKIPPED);
    write('shared/Card.tsx', COMPILED);
    list({ 'shared/useSave.ts': 1 });
    git('init', '-q');
    git('add', '-A');
    git('commit', '-qm', 'base');
    git('update-ref', 'refs/remotes/origin/master', 'HEAD');
    assert.match(check().output, /1 functions compiled in 2 files; 1 files with a known skip, none new/);
    assert.match(check('--changed').output, /in 0 files changed/);
    list({});
    assert.match(check('--changed').output, /shared\/useSave\.ts:2 is left out by React Compiler/);
    list({ 'shared/useSave.ts': 1 });

    write('shared/Card.tsx', COMPILED.replace('  const [open', "  'use no memo';\n  const [open"));
    assert.match(check('--changed').output, /shared\/Card\.tsx:3 is left out by React Compiler: .*directive/);
    assert.equal(check('--changed').status, 1);
    list({ 'shared/useSave.ts': 1, 'shared/Card.tsx': 1 });
    assert.match(check('--changed').output, /shared\/Card\.tsx: .* may only shrink/);
    assert.equal(check('--changed').status, 1);

    write('shared/Card.tsx', COMPILED);
    write('shared/useSave.ts', SKIPPED.replace('try { await save(); } finally { setSaving(false); }', 'await save();'));
    list({ 'shared/useSave.ts': 1 });
    assert.deepEqual([check('--changed').status, check().status], [1, 1]);
    assert.equal(check('--prune').status, 0);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, BASELINE), 'utf8')), {});
    assert.equal(check('--changed').status, 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
