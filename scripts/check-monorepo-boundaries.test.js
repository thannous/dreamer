const fs = require('node:fs');
const path = require('node:path');
const { inspect, chainsIntoDreamer } = require('./check-monorepo-boundaries');

const syntaxes = [
  "import { useDreams } from '@/apps/dreamer/features/journal/DreamsContext'",
  "export * from '../../../dreamer/features/journal/DreamsContext'",
  "const x = require('@/apps/dreamer/features/journal/DreamsContext')",
  "const x = import('@/apps/dreamer/features/journal/DreamsContext')",
  "import x = require('@/apps/dreamer/features/journal/DreamsContext')",
];
test.each(syntaxes)('Lucid blocks Journal access: %s', source => {
  expect(inspect('apps/lucid/core/lib/example.ts', source)).toEqual([expect.stringMatching(/apps\/lucid\/core\/lib\/example.ts:1 -> apps\/dreamer\/features\/journal\/DreamsContext \[(domain-no-application|lucid-no-journal-runtime)\]/)]);
});
test.each(['apps/lucid/app/lucid/example.tsx', 'apps/lucid/core/context/LucidTrainerContext.tsx', 'apps/lucid/core/ui/example.tsx', 'apps/lucid/features/dream-atlas/useLucidExample.ts'])('Lucid consumer %s cannot access Journal', source => {
  expect(inspect(source, "import x from '@/apps/dreamer/core/example'")).toEqual([expect.stringContaining('[lucid-no-journal-runtime]')]);
});
test('Meditation alias belongs to its package, relative escapes are forbidden', () => {
  expect(inspect('apps/meditation/services/example.ts', "import x from '@/context/WorldPurchaseContext'")).toEqual([]);
  expect(inspect('apps/meditation/services/example.ts', "export * from '../../../context/DreamsContext'")).toEqual([expect.stringContaining('[meditation-owned-runtime]')]);
});
test('Lucid domain files cannot depend on Lucid UI, hooks or context', () => {
  const model = 'apps/lucid/features/dream-atlas/model.ts';
  expect(inspect(model, "import { useExample } from '@/apps/lucid/core/context/ExampleContext'")).toEqual([expect.stringContaining('[domain-no-application]')]);
  expect(inspect(model, "import { LucidGlass } from '../../core/ui/LucidGlass'")).toEqual([expect.stringContaining('[domain-no-application]')]);
  expect(inspect(model, "import { useLucidDreamAtlas } from './useLucidDreamAtlas'")).toEqual([expect.stringContaining('[domain-no-application]')]);
  expect(inspect(model, "import { readAtlas } from './storage'; import { LucidModel } from '../../core/lib/model'")).toEqual([]);
});
test('Dreamer code cannot import Lucid, with no exception', () => {
  expect(inspect('apps/dreamer/features/journal/Example.tsx', "import x from '@/apps/lucid/core/lib/example'")).toEqual([expect.stringContaining('[dreamer-no-lucid-runtime]')]);
  expect(inspect('app/nested/example.ts', "import x from '../../apps/lucid/core/services/missing'")).toEqual([expect.stringContaining('[dreamer-no-lucid-runtime]')]);
  // The former single exception: Lucid's root now provides its sheet to the shared one,
  // which lives in shared code and imports no app.
  // A fictional module name: scripts/verify-local-config.test.js reads this file's quoted
  // specifiers as imports, and a real Lucid file here would join the lint-scripts graph.
  expect(inspect('shared/auth/ui/AuthBottomSheet.tsx', "import ExampleSheet from '@/apps/lucid/core/ui/ExampleSheet'")).toEqual([expect.stringContaining('[shared-no-app]')]);
  expect(inspect('apps/lucid/core/ui/Example.tsx', "import { useTheme } from '@/shared/design/ThemeContext'")).toEqual([]);
});
test('Lucid imports nothing from Dreamer, and may import shared code', () => {
  for (const target of ['@/apps/dreamer/features/journal/dreamExample', '@/apps/dreamer/features/journal/useDreamExample', '@/apps/dreamer/features/analysis/analysisExample']) {
    expect(inspect('apps/lucid/app/lucid/example.tsx', `import x from '${target}'`)).toEqual([expect.stringContaining('[lucid-no-journal-runtime]')]);
  }
  expect(inspect('apps/lucid/app/lucid/example.tsx', "import x from '@/shared/storage/keyValueExample'")).toEqual([]);
  expect(inspect('apps/lucid/core/lib/example.ts', "import x from '@/apps/dreamer/features/journal/example'")).toEqual([expect.stringContaining('[lucid-no-journal-runtime]')]);
  expect(inspect('apps/dreamer/core/example.ts', "import x from '@/apps/lucid/core/lib/example'")).toEqual([expect.stringContaining('[dreamer-no-lucid-runtime]')]);
});
test('Lucid reaches no Dreamer file, even through shared code or a platform variant', () => {
  const tree = {
    'apps/lucid/app/screen.tsx': "import { helper } from '@/lib/exampleHelper'; import type { T } from './types';",
    'apps/lucid/app/types.ts': 'export type T = string;',
    'lib/exampleHelper.ts': "export { helper } from './exampleStore';",
    'lib/exampleStore.ts': 'export const helper = 1;',
    'lib/exampleStore.web.ts': "export { helper } from '@/apps/dreamer/features/journal/exampleOnly';",
    'apps/dreamer/features/journal/exampleOnly.ts': 'export const helper = 2;',
  };
  const host = { read: file => tree[file], isFile: file => Object.hasOwn(tree, file) };
  expect(chainsIntoDreamer(['apps/lucid/app/screen.tsx'], host)).toEqual([
    ['apps/lucid/app/screen.tsx', 'lib/exampleHelper.ts', 'lib/exampleStore.web.ts', 'apps/dreamer/features/journal/exampleOnly.ts'],
  ]);
  delete tree['lib/exampleStore.web.ts'];
  expect(chainsIntoDreamer(['apps/lucid/app/screen.tsx'], host)).toEqual([]);
});
test('shared code imports no app', () => {
  expect(inspect('shared/storage/example.ts', "import x from '@/apps/lucid/core/lib/example'")).toEqual([expect.stringContaining('[shared-no-app]')]);
  expect(inspect('shared/storage/example.ts', "import x from '../../apps/dreamer/features/journal/example'")).toEqual([expect.stringContaining('[shared-no-app]')]);
  expect(inspect('shared/storage/example.ts', "import { example } from '@/lib/example'")).toEqual([]);
});
test('pure primitives cannot depend on application providers', () => {
  expect(inspect('apps/dreamer/core/lib/dateUtils.ts', "import x from '././../../../../app/example'")).toEqual([expect.stringContaining('[domain-no-application]')]);
  expect(inspect('apps/dreamer/core/lib/dateUtils.ts', "import { ExampleContext } from '@/shared/example/ExampleContext'")).toEqual([expect.stringContaining('[domain-no-application]')]);
  expect(inspect('apps/dreamer/core/lib/dateUtils.ts', "import { useExample } from '../../../../shared/example/useExample'")).toEqual([expect.stringContaining('[domain-no-application]')]);
  expect(inspect('apps/dreamer/core/lib/dateUtils.ts', "import { ExampleCard } from '@/shared/ui/example/ExampleCard'")).toEqual([expect.stringContaining('[domain-no-application]')]);
  expect(inspect('apps/dreamer/core/lib/dateUtils.ts', "import { ExampleCard } from '@/shared/example/ui/ExampleCard'")).toEqual([expect.stringContaining('[domain-no-application]')]);
  expect(inspect('apps/dreamer/core/lib/dateUtils.ts', "import { example } from '@/shared/example/example'")).toEqual([]);
});
test('own observations and neutral contracts remain permitted; comments are not imports', () => {
  expect(inspect('apps/lucid/core/lib/example.ts', "import type { LucidObservation } from './observations'; import type { Language } from '@/lib/types'; // import x from '@/apps/dreamer/features/journal/DreamsContext'" )).toEqual([]);
});
test('the device lock stays a root runner dependency, not a Meditation script', () => {
  const root = path.resolve(__dirname, '..');
  // Meditation's only use was its Maestro scripts, retired on 2026-10-14.
  expect(fs.readFileSync(path.join(root, 'apps/meditation/package.json'), 'utf8')).not.toContain('scripts/android-device-lock.js');
  expect(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).toContain('scripts/expo-safe-runner.js');
  expect(fs.readFileSync(path.join(root, 'scripts/expo-safe-runner.js'), 'utf8')).toContain("require('./android-device-lock')");
});

test.each(["import x from '@/apps/dreamer/features/journal/remote/supabaseDreamService'", "export * from '../../../dreamer/features/journal/remote/supabaseDreamService'", "const x = import('@/apps/dreamer/features/journal/remote/supabaseDreamService')", "const x = require('../../../dreamer/features/journal/remote/supabaseDreamService')"] )('Journal remote access is forbidden: %s', text => {
  expect(inspect('apps/lucid/app/lucid/example.tsx', text)).toEqual([expect.stringContaining('[lucid-no-journal-runtime]')]);
});

test('package aliases still match the resolver contract', () => {
  const root = path.resolve(__dirname, '..');
  for (const config of ['tsconfig.json', 'apps/meditation/tsconfig.json']) {
    const paths = JSON.parse(fs.readFileSync(path.join(root, config), 'utf8')).compilerOptions.paths;
    expect(paths).toEqual({ '@/*': ['./*'] });
  }
});
