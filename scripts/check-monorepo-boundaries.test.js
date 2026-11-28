const fs = require('node:fs');
const path = require('node:path');
const { inspect, ROOT_TO_LUCID } = require('./check-monorepo-boundaries');

const syntaxes = [
  "import { useDreams } from '@/context/DreamsContext'",
  "export * from '../../../../context/DreamsContext'",
  "const x = require('@/context/DreamsContext')",
  "const x = import('@/context/DreamsContext')",
  "import x = require('@/context/DreamsContext')",
];
test.each(syntaxes)('Lucid blocks Journal access: %s', source => {
  expect(inspect('apps/lucid/core/lib/example.ts', source)).toEqual([expect.stringMatching(/apps\/lucid\/core\/lib\/example.ts:1 -> context\/DreamsContext \[(domain-no-application|lucid-no-journal-runtime)\]/)]);
});
test.each(['apps/lucid/app/lucid/example.tsx', 'apps/lucid/core/context/LucidTrainerContext.tsx', 'apps/lucid/core/ui/example.tsx', 'apps/lucid/features/dream-atlas/useLucidExample.ts'])('Lucid consumer %s cannot access Journal', source => {
  expect(inspect(source, "import x from '@/services/storageService'")).toEqual([expect.stringContaining('[lucid-no-journal-runtime]')]);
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
test('Dreamer code cannot import Lucid outside the listed exceptions', () => {
  expect(inspect('components/journal/Example.tsx', "import x from '@/apps/lucid/core/lib/example'")).toEqual([expect.stringContaining('[dreamer-no-lucid-runtime]')]);
  expect(inspect('services/nested/example.ts', "import x from '../../apps/lucid/core/services/missing'")).toEqual([expect.stringContaining('[dreamer-no-lucid-runtime]')]);
  for (const pair of ROOT_TO_LUCID) {
    const [source, target] = pair.split(' -> ');
    expect(inspect(source, `import x from '@/${target}'`)).toEqual([]);
  }
  expect(inspect('apps/lucid/core/ui/Example.tsx', "import { useTheme } from '@/context/ThemeContext'")).toEqual([]);
});
test('Lucid imports nothing from Dreamer', () => {
  expect(inspect('apps/lucid/core/lib/example.ts', "import x from '@/apps/dreamer/features/journal/example'")).toEqual([expect.stringContaining('[lucid-no-journal-runtime]')]);
  expect(inspect('apps/dreamer/core/example.ts', "import x from '@/apps/lucid/core/lib/example'")).toEqual([expect.stringContaining('[dreamer-no-lucid-runtime]')]);
});
test('shared code imports no app', () => {
  expect(inspect('shared/storage/example.ts', "import x from '@/apps/lucid/core/lib/example'")).toEqual([expect.stringContaining('[shared-no-app]')]);
  expect(inspect('shared/storage/example.ts', "import x from '../../apps/dreamer/features/journal/example'")).toEqual([expect.stringContaining('[shared-no-app]')]);
  expect(inspect('shared/storage/example.ts', "import { example } from '@/lib/example'")).toEqual([]);
});
test('pure primitives cannot depend on application providers', () => {
  expect(inspect('lib/dateUtils.ts', "import x from '././../context/ThemeContext'")).toEqual([expect.stringContaining('[domain-no-application]')]);
});
test('own observations and neutral contracts remain permitted; comments are not imports', () => {
  expect(inspect('apps/lucid/core/lib/example.ts', "import type { LucidObservation } from './observations'; import type { Language } from '@/lib/types'; // import x from '@/context/DreamsContext'" )).toEqual([]);
});
test('the device lock stays a root runner dependency, not a Meditation script', () => {
  const root = path.resolve(__dirname, '..');
  // Meditation's only use was its Maestro scripts, retired on 2026-10-14.
  expect(fs.readFileSync(path.join(root, 'apps/meditation/package.json'), 'utf8')).not.toContain('scripts/android-device-lock.js');
  expect(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).toContain('scripts/expo-safe-runner.js');
  expect(fs.readFileSync(path.join(root, 'scripts/expo-safe-runner.js'), 'utf8')).toContain("require('./android-device-lock')");
});

test.each(["import x from '@/services/supabaseDreamService'", "export * from '../../../../services/supabaseDreamService'", "const x = import('@/services/supabaseDreamService')", "const x = require('../../../../services/supabaseDreamService')"] )('Journal remote access is forbidden: %s', text => {
  expect(inspect('apps/lucid/app/lucid/example.tsx', text)).toEqual([expect.stringContaining('[lucid-no-journal-runtime]')]);
});

test('package aliases still match the resolver contract', () => {
  const root = path.resolve(__dirname, '..');
  for (const config of ['tsconfig.json', 'apps/meditation/tsconfig.json']) {
    const paths = JSON.parse(fs.readFileSync(path.join(root, config), 'utf8')).compilerOptions.paths;
    expect(paths).toEqual({ '@/*': ['./*'] });
  }
});
