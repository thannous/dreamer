'use strict';
/* global describe, expect, it */

const fs = require('node:fs');
const path = require('node:path');

const {
  MATERIAL_SYMBOLS_FONT,
  DREAMER_ONLY_FILES,
  MOCK_ONLY_FILES,
  REANIMATED_STUBBED_EXPORTS,
  REANIMATED_STUBBED_MODULES,
  RC_WEB_SDK,
  SHIMS,
  isRevenueCatWebStubDisabled,
  resolveBuildFlagStub,
  resolveNativeStub,
} = require('./metro-native-stubs');

const EMPTY = { type: 'empty' };
const ROOT = path.resolve(__dirname, '..');
const NM = path.join(ROOT, 'node_modules');
const from = (file) => ({ originModulePath: path.join(NM, file), dev: false });
const fromDev = (file) => ({ originModulePath: path.join(NM, file), dev: true });
const NATIVE = ['android', 'ios'];

describe('metro native stubs', () => {
  describe('RevenueCat web SDK', () => {
    it('stubs the web SDK on native when the flag is unset', () => {
      expect(resolveNativeStub(RC_WEB_SDK, 'android', {})).toEqual(EMPTY);
      expect(resolveNativeStub(RC_WEB_SDK, 'ios', {})).toEqual(EMPTY);
    });

    it('never stubs the web SDK on web', () => {
      expect(resolveNativeStub(RC_WEB_SDK, 'web', {})).toBeNull();
      expect(resolveNativeStub(RC_WEB_SDK, 'web', { NOCTALIA_DISABLE_RC_WEB_STUB: '1' })).toBeNull();
    });

    it('resolves the real SDK on native when NOCTALIA_DISABLE_RC_WEB_STUB=1', () => {
      const env = { NOCTALIA_DISABLE_RC_WEB_STUB: '1' };
      expect(isRevenueCatWebStubDisabled(env)).toBe(true);
      expect(resolveNativeStub(RC_WEB_SDK, 'android', env)).toBeNull();
      expect(resolveNativeStub(RC_WEB_SDK, 'ios', env)).toBeNull();
    });

    it('only accepts the exact value 1', () => {
      for (const value of ['', '0', 'true', 'yes']) {
        expect(resolveNativeStub(RC_WEB_SDK, 'android', { NOCTALIA_DISABLE_RC_WEB_STUB: value })).toEqual(EMPTY);
      }
    });

    it('keeps the stub on EAS build workers even if the flag leaks in', () => {
      const env = { NOCTALIA_DISABLE_RC_WEB_STUB: '1', EAS_BUILD: 'true' };
      expect(isRevenueCatWebStubDisabled(env)).toBe(false);
      expect(resolveNativeStub(RC_WEB_SDK, 'android', env)).toEqual(EMPTY);
    });
  });

  it('stubs the Material Symbols font on Android only, regardless of the flag', () => {
    const env = { NOCTALIA_DISABLE_RC_WEB_STUB: '1' };
    expect(resolveNativeStub(MATERIAL_SYMBOLS_FONT, 'android', {})).toEqual(EMPTY);
    expect(resolveNativeStub(MATERIAL_SYMBOLS_FONT, 'android', env)).toEqual(EMPTY);
    expect(resolveNativeStub(MATERIAL_SYMBOLS_FONT, 'ios', {})).toBeNull();
    expect(resolveNativeStub(MATERIAL_SYMBOLS_FONT, 'web', {})).toBeNull();
  });

  it('stubs expo-symbols on Android only when expo-router\'s optional loader asks', () => {
    const origin = from('expo-router/build/optional-libraries/expo-symbols.js');
    expect(resolveNativeStub('expo-symbols', 'android', {}, origin)).toEqual(EMPTY);
    expect(resolveNativeStub('expo-symbols', 'ios', {}, origin)).toBeNull();
    expect(resolveNativeStub('expo-symbols', 'web', {}, origin)).toBeNull();
    expect(resolveNativeStub('expo-symbols', 'android', {}, { originModulePath: path.join(ROOT, 'shared/ui/icon-symbol.tsx') })).toBeNull();
  });

  it('stubs RevenueCat\'s browser module next to the web SDK, with the same opt-out', () => {
    const origin = from('react-native-purchases/dist/purchases.js');
    for (const platform of NATIVE) {
      expect(resolveNativeStub('./browser/nativeModule', platform, {}, origin)).toEqual(EMPTY);
    }
    expect(resolveNativeStub('./browser/nativeModule', 'web', {}, origin)).toBeNull();
    expect(resolveNativeStub('./browser/nativeModule', 'ios', { NOCTALIA_DISABLE_RC_WEB_STUB: '1' }, origin)).toBeNull();
    expect(resolveNativeStub('./browser/nativeModule', 'ios', {}, from('other/dist/purchases.js'))).toBeNull();
  });

  it('omits the SQLite web worker only for Dreamer imports guarded by native platform checks', () => {
    for (const [moduleName, origin] of [
      ['expo-sqlite/kv-store', 'shared/storage/deviceStore.ts'],
      ['expo-sqlite/kv-store', 'shared/storage/keyValueStorage.ts'],
      ['expo-sqlite/kv-store', 'shared/platform/qaEnvironmentBootstrap.ts'],
      ['expo-sqlite', 'apps/dreamer/features/journal/storage/real.ts'],
    ]) {
      const context = { originModulePath: path.join(ROOT, origin), dev: false };
      expect(resolveNativeStub(moduleName, 'web', {}, context)).toEqual(EMPTY);
      expect(resolveNativeStub(moduleName, 'web', { NOCTALIA_APP_VARIANT: 'lucid' }, context)).toBeNull();
      expect(resolveNativeStub(moduleName, 'web', { EXPO_PUBLIC_APP_VARIANT: 'lucid' }, context)).toBeNull();
      expect(resolveNativeStub(moduleName, 'web', {}, { ...context, dev: true })).toBeNull();
      expect(resolveNativeStub(moduleName, 'web', {}, { ...context, originModulePath: 'another/file.ts' })).toBeNull();
      for (const platform of NATIVE) expect(resolveNativeStub(moduleName, platform, {}, context)).toBeNull();
    }
  });

  it('loads Framer Motion’s actual presence exports for Moti without its DOM bundle', () => {
    const shim = SHIMS.framerMotionPresence;
    const origin = from('moti/build/core/motify.js');
    const moduleNames = Array.from(fs.readFileSync(shim, 'utf8').matchAll(/from '(framer-motion\/[^']+)'/g),
      ([, moduleName]) => moduleName);
    expect(moduleNames).toHaveLength(3);
    for (const platform of [...NATIVE, 'web']) {
      expect(resolveNativeStub('framer-motion', platform, {}, origin)).toEqual({ type: 'sourceFile', filePath: shim });
      for (const moduleName of moduleNames) {
        expect(fs.existsSync(resolveNativeStub(moduleName, platform, {}, { originModulePath: shim }).filePath)).toBe(true);
      }
    }
    expect(resolveNativeStub('framer-motion', 'ios', {}, from('another-package/index.js'))).toBeNull();
    expect(resolveNativeStub('framer-motion', 'web', {}, from('another-package/index.js'))).toBeNull();
  });

  describe('Reanimated presets', () => {
    it('stubs the unused preset files on native only', () => {
      for (const [file, modules] of Object.entries(REANIMATED_STUBBED_MODULES)) {
        const origin = from(`react-native-reanimated/${file}`);
        for (const moduleName of modules) {
          for (const platform of NATIVE) {
            expect(resolveNativeStub(moduleName, platform, {}, origin)).toEqual(EMPTY);
          }
          expect(resolveNativeStub(moduleName, 'web', {}, origin)).toBeNull();
        }
      }
    });

    it('keeps Fade, LinearTransition and EntryExitTransition', () => {
      const animations = from('react-native-reanimated/src/layoutReanimation/defaultAnimations/index.ts');
      const transitions = from('react-native-reanimated/src/layoutReanimation/defaultTransitions/index.ts');
      expect(resolveNativeStub('./Fade', 'ios', {}, animations)).toBeNull();
      expect(resolveNativeStub('./utils', 'ios', {}, animations)).toBeNull();
      expect(resolveNativeStub('./LinearTransition', 'ios', {}, transitions)).toBeNull();
      expect(resolveNativeStub('./EntryExitTransition', 'ios', {}, transitions)).toBeNull();
    });

    it('lists exactly the exports of the stubbed files, which the ESLint ban uses', () => {
      const exported = new Set();
      for (const [file, modules] of Object.entries(REANIMATED_STUBBED_MODULES)) {
        for (const moduleName of modules) {
          const base = path.join(NM, 'react-native-reanimated', path.dirname(file), moduleName);
          const source = fs.existsSync(`${base}.ts`) ? fs.readFileSync(`${base}.ts`, 'utf8') : fs.readFileSync(path.join(base, 'index.ts'), 'utf8');
          for (const match of source.matchAll(/^export class (\w+)/gm)) exported.add(match[1]);
          for (const match of source.matchAll(/^export \{([^}]+)\}/gm)) {
            for (const name of match[1].split(',')) if (name.trim()) exported.add(name.trim());
          }
        }
      }
      expect([...exported].sort()).toEqual([...REANIMATED_STUBBED_EXPORTS].sort());
    });

    it('is not imported by app code', () => {
      const banned = new Set(REANIMATED_STUBBED_EXPORTS);
      const offenders = [];
      const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            if (entry.name !== '__tests__') walk(full);
          } else if (/\.(t|j)sx?$/.test(entry.name) && !/\.test\./.test(entry.name)) {
            const source = fs.readFileSync(full, 'utf8');
            for (const match of source.matchAll(/import\s+(?:\w+\s*,\s*)?\{([^}]*)\}\s+from\s+'react-native-reanimated'/g)) {
              for (const name of match[1].split(',').map((part) => part.trim().split(/\s+as\s+/)[0].replace(/^type\s+/, ''))) {
                if (banned.has(name)) offenders.push(`${path.relative(ROOT, full)}: ${name}`);
              }
            }
          }
        }
      };
      for (const dir of ['app', 'apps/dreamer', 'apps/lucid', 'shared']) walk(path.join(ROOT, dir));
      expect(offenders).toEqual([]);
    });
  });

  it('keeps private job updates in native Dreamer and the real environment of the QA client', () => {
    const supabase = from('@supabase/supabase-js/dist/index.mjs');
    const storage = from('@supabase/storage-js/dist/index.mjs');
    for (const platform of NATIVE) {
      for (const env of [{}, { NOCTALIA_APP_VARIANT: 'noctalia', EXPO_PUBLIC_MOCK_MODE: 'false' }]) {
        expect(resolveNativeStub('@supabase/realtime-js', platform, env, supabase)).toBeNull();
      }
      const mock = { EXPO_PUBLIC_MOCK_MODE: 'true' };
      expect(resolveNativeStub('@supabase/realtime-js', platform,
        { ...mock, NOCTALIA_DREAMER_QA_BUILD: '1' }, { ...supabase, dev: true })).toBeNull();
      for (const env of [mock, { NOCTALIA_APP_VARIANT: 'lucid' }]) {
        expect(resolveNativeStub('@supabase/realtime-js', platform, env, supabase))
          .toEqual({ type: 'sourceFile', filePath: SHIMS.supabaseRealtime });
      }
      expect(resolveNativeStub('iceberg-js', platform, {}, storage)).toEqual(EMPTY);
    }
    expect(resolveNativeStub('@supabase/realtime-js', 'web', {}, supabase)).toBeNull();
    expect(resolveNativeStub('iceberg-js', 'web', {}, storage)).toBeNull();
    expect(resolveNativeStub('@supabase/realtime-js', 'ios', {}, { originModulePath: path.join(ROOT, 'shared/network/supabase.ts') })).toBeNull();
  });

  it('shims culori for Uniwind\'s native runtime and character-entities for micromark', () => {
    const uniwind = from('uniwind/src/core/native/native-utils.ts');
    const decoder = from('decode-named-character-reference/index.js');
    expect(resolveNativeStub('culori', 'ios', {}, uniwind)).toEqual({ type: 'sourceFile', filePath: SHIMS.culori });
    expect(resolveNativeStub('culori', 'web', {}, from('uniwind/src/core/web/webUtils.ts'))).toBeNull();
    expect(resolveNativeStub('culori', 'ios', {}, { originModulePath: path.join(ROOT, 'lib/colors.ts') })).toBeNull();
    expect(resolveNativeStub('character-entities', 'android', {}, decoder)).toEqual({ type: 'sourceFile', filePath: SHIMS.characterEntities });
    expect(resolveNativeStub('character-entities', 'web', {}, decoder)).toBeNull();
    for (const file of Object.values(SHIMS)) expect(fs.existsSync(file)).toBe(true);
  });

  it('only shims culori names that the shim exports', () => {
    const imported = new Set();
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else for (const match of fs.readFileSync(full, 'utf8').matchAll(/import\s+\{([^}]*)\}\s+from\s+'culori'/g)) {
          for (const name of match[1].split(',')) if (name.trim()) imported.add(name.trim());
        }
      }
    };
    walk(path.join(NM, 'uniwind/src/core/native'));
    const shim = fs.readFileSync(SHIMS.culori, 'utf8');
    for (const name of imported) expect(shim).toMatch(new RegExp(`\\b${name}\\b`));
    expect([...imported].sort()).toEqual(['formatHex', 'formatHex8', 'interpolate', 'parse']);
    // Its relative imports bypass culori's exports map; they must still exist.
    for (const match of shim.matchAll(/from '([^']+)'/g)) {
      expect(fs.existsSync(path.resolve(path.dirname(SHIMS.culori), match[1]))).toBe(true);
    }
  });

  it('only replaces the Dreamer Markdown reader in a local mock Expo Go preview', () => {
    const request = 'react-native-enriched-markdown';
    const reader = { originModulePath: path.join(ROOT, 'apps/dreamer/core/ui/MarkdownText.tsx'), dev: true };
    const mock = { EXPO_PUBLIC_MOCK_MODE: 'true' };
    const go = ['node', 'expo', 'start', '--go'];
    for (const platform of NATIVE) {
      expect(resolveNativeStub(request, platform, mock, reader, go))
        .toEqual({ type: 'sourceFile', filePath: SHIMS.expoGoMarkdown });
    }
    expect(resolveNativeStub(request, 'web', mock, reader, go)).toBeNull();
    expect(resolveNativeStub(request, 'android', mock, { ...reader, dev: false }, go)).toBeNull();
    expect(resolveNativeStub(request, 'android', mock, fromDev('some-other-importer/index.js'), go)).toBeNull();
    for (const env of [{}, { ...mock, EAS_BUILD: 'true' }, { ...mock, NOCTALIA_APP_VARIANT: 'lucid' },
      { ...mock, EXPO_PUBLIC_APP_VARIANT: 'lucid-trainer' }]) {
      expect(resolveNativeStub(request, 'android', env, reader, go)).toBeNull();
    }
    for (const args of [['start'], ['start', '--dev-client'], ['export', '--go']]) {
      expect(resolveNativeStub(request, 'android', mock, reader, ['node', 'expo', ...args])).toBeNull();
    }
  });

  // The specifiers come from the installed index, so a package update that
  // rewrites its imports (1.2.0 dropped `.js` from the editor's) fails here.
  it('limits the native enriched-markdown editor rule to the native entry', () => {
    const origin = from('react-native-enriched-markdown/lib/module/index.js');
    const index = fs.readFileSync(origin.originModulePath, 'utf8');
    const reexportedFrom = (name) => index.match(new RegExp(`export\\s*\\{[^}]*\\b${name}\\b[^}]*\\}\\s*from\\s*['"]([^'"]+)['"]`))?.[1];
    const editor = reexportedFrom('EnrichedMarkdownTextInput');
    const renderer = reexportedFrom('EnrichedMarkdownText');
    if (!editor) throw new Error('react-native-enriched-markdown\'s index no longer re-exports EnrichedMarkdownTextInput: the editor stub is dead, remove or retarget it.');
    expect(renderer).toBeDefined();
    for (const platform of NATIVE) {
      expect([platform, resolveNativeStub(editor, platform, {}, origin)]).toEqual([platform, EMPTY]);
      expect([platform, resolveNativeStub(renderer, platform, {}, origin)]).toEqual([platform, null]);
    }
    expect(resolveNativeStub(editor, 'web', {}, origin)).toBeNull();
  });

  it('omits the web Markdown editor and keeps the separate web renderer', () => {
    const origin = from('react-native-enriched-markdown/lib/module/index.web.js');
    const index = fs.readFileSync(origin.originModulePath, 'utf8');
    expect(index).toContain('from "./EnrichedMarkdownTextInput.web.js"');
    expect(resolveNativeStub('./EnrichedMarkdownTextInput.web.js', 'web', {}, origin)).toEqual(EMPTY);
    expect(resolveNativeStub('./web/EnrichedMarkdownText.js', 'web', {}, origin)).toBeNull();
  });

  it('stubs dev-only tooling in release bundles and keeps it in development', () => {
    const cases = [
      ['../Libraries/Utilities/HMRClient', 'react-native/src/unstable-internals-do-not-use.js'],
      ['expo/devtools', 'expo-sqlite/build/SQLiteDevToolsClient.js'],
      ['react-native-reanimated/scripts/validate-worklets-version', 'react-native-reanimated/src/platform-specific/workletsVersion.ts'],
    ];
    for (const [moduleName, origin] of cases) {
      for (const platform of NATIVE) {
        expect(resolveNativeStub(moduleName, platform, {}, from(origin))).toEqual(EMPTY);
        expect(resolveNativeStub(moduleName, platform, {}, fromDev(origin))).toBeNull();
      }
      expect(resolveNativeStub(moduleName, 'web', {}, from(origin))).toBeNull();
    }
    expect(resolveNativeStub('../Libraries/Utilities/HMRClient', 'ios', {}, from('react-native/Libraries/Core/setUpBatchedBridge.js'))).toBeNull();
  });

  it('passes every other module through', () => {
    expect(resolveNativeStub('react-native-purchases', 'android', {})).toBeNull();
    expect(resolveNativeStub('@revenuecat/purchases-js', 'android', {})).toBeNull();
  });
});

describe('build-flag stubs', () => {
  const resolved = (file) => ({ type: 'sourceFile', filePath: path.join(ROOT, file) });
  const QA_SHIM = { type: 'sourceFile', filePath: SHIMS.qaLabsOff };
  const release = { dev: false };

  it('shares only identical nested Supabase tslib copies in Dreamer native releases', () => {
    const sdk = name => resolved(`node_modules/@supabase/${name}/node_modules/tslib/tslib.js`);
    const canonical = sdk('auth-js');
    for (const target of [sdk('functions-js'), sdk('realtime-js')]) {
      expect(fs.readFileSync(target.filePath).equals(fs.readFileSync(canonical.filePath))).toBe(true);
      for (const platform of NATIVE) {
        expect(resolveBuildFlagStub(ROOT, target, platform, {}, release)).toEqual(canonical);
      }
      expect(resolveBuildFlagStub(ROOT, target, 'web', {}, release)).toBeNull();
      expect(resolveBuildFlagStub(ROOT, target, 'ios', {}, { dev: true })).toBeNull();
      expect(resolveBuildFlagStub(ROOT, target, 'ios', { NOCTALIA_APP_VARIANT: 'lucid' }, release)).toBeNull();
    }
    expect(resolveBuildFlagStub(ROOT, resolved('node_modules/tslib/tslib.js'), 'ios', {}, release)).toBeNull();
  });

  it('omits the unused store only on keyless or simulated Dreamer web releases', () => {
    const store = resolved('shared/subscription/store/real.ts');
    expect(resolveBuildFlagStub(ROOT, store, 'web', {}, release)).toEqual(EMPTY);
    expect(resolveBuildFlagStub(ROOT, store, 'web', { EXPO_PUBLIC_APP_VARIANT: 'noctalia' }, release)).toEqual(EMPTY);
    expect(resolveBuildFlagStub(ROOT, store, 'web', {
      EXPO_PUBLIC_MOCK_MODE: 'true', EXPO_PUBLIC_REVENUECAT_WEB_KEY: 'mock',
    }, release)).toEqual(EMPTY);
    for (const env of [
      { EXPO_PUBLIC_REVENUECAT_WEB_KEY: 'test-key' },
      { NOCTALIA_APP_VARIANT: 'lucid' },
      { EXPO_PUBLIC_APP_VARIANT: 'lucid-trainer' },
      { EXPO_PUBLIC_APP_VARIANT: 'lucid' },
    ]) {
      expect(resolveBuildFlagStub(ROOT, store, 'web', env, release)).toBeNull();
    }
    expect(resolveBuildFlagStub(ROOT, store, 'web', {}, { dev: true })).toBeNull();
    for (const platform of NATIVE) {
      expect(resolveBuildFlagStub(ROOT, store, platform, {}, release)).toBeNull();
    }
  });

  it('leaves the mock services out unless EXPO_PUBLIC_MOCK_MODE is true, read like shared/platform/env.ts', () => {
    for (const file of MOCK_ONLY_FILES) {
      expect(fs.existsSync(path.join(ROOT, file))).toBe(true);
      for (const platform of [...NATIVE, 'web']) {
        expect(resolveBuildFlagStub(ROOT, resolved(file), platform, {}, release)).toEqual(EMPTY);
        expect(resolveBuildFlagStub(ROOT, resolved(file), platform, { EXPO_PUBLIC_MOCK_MODE: 'false' }, release)).toEqual(EMPTY);
        expect(resolveBuildFlagStub(ROOT, resolved(file), platform, { EXPO_PUBLIC_MOCK_MODE: 'true' }, release)).toBeNull();
        expect(resolveBuildFlagStub(ROOT, resolved(file), platform, { EXPO_PUBLIC_MOCK_MODE: 'TRUE' }, release)).toBeNull();
      }
    }
  });

  it('empties what Dreamer loads from the shared entry in the Lucid build only', () => {
    for (const file of DREAMER_ONLY_FILES) {
      expect(fs.existsSync(path.join(ROOT, file))).toBe(true);
      for (const platform of [...NATIVE, 'web']) {
        expect(resolveBuildFlagStub(ROOT, resolved(file), platform, { NOCTALIA_APP_VARIANT: 'lucid' }, release)).toEqual(EMPTY);
        expect(resolveBuildFlagStub(ROOT, resolved(file), platform, { NOCTALIA_APP_VARIANT: 'lucid' }, { dev: true })).toEqual(EMPTY);
        expect(resolveBuildFlagStub(ROOT, resolved(file), platform, { NOCTALIA_APP_VARIANT: 'noctalia' }, release)).toBeNull();
        expect(resolveBuildFlagStub(ROOT, resolved(file), platform, {}, release)).toBeNull();
      }
    }
    // The entry itself imports them for side effects only: an empty module is a safe stand-in.
    expect(fs.readFileSync(path.join(ROOT, 'index.ts'), 'utf8')).toContain("import './apps/dreamer/core/notifications/dreamTask';");
    expect(fs.readFileSync(path.join(ROOT, 'index.ts'), 'utf8')).toContain("import './apps/dreamer/core/supabaseReturnPaths';");
    expect(fs.readFileSync(path.join(ROOT, 'index.ts'), 'utf8')).toContain("import './apps/dreamer/core/authRedirectAddresses';");
  });

  it('keeps both environments available only in the QA development client', () => {
    const qa = { NOCTALIA_DREAMER_QA_BUILD: '1', EXPO_PUBLIC_MOCK_MODE: 'false' };
    const selector = resolved('apps/dreamer/core/qa/EnvironmentPicker.tsx');
    const bootstrap = resolved('shared/platform/qaEnvironmentBootstrap.ts');
    for (const platform of [...NATIVE, 'web']) {
      expect(resolveBuildFlagStub(ROOT, selector, platform, qa, { dev: true })).toBeNull();
      expect(resolveBuildFlagStub(ROOT, bootstrap, platform, qa, { dev: true })).toBeNull();
      expect(resolveBuildFlagStub(ROOT, selector, platform, qa, release)).toEqual(QA_SHIM);
      expect(resolveBuildFlagStub(ROOT, bootstrap, platform, {}, { dev: true })).toEqual(EMPTY);
      for (const file of MOCK_ONLY_FILES) {
        expect(resolveBuildFlagStub(ROOT, resolved(file), platform, qa, { dev: true })).toBeNull();
        expect(resolveBuildFlagStub(ROOT, resolved(file), platform, qa, release)).toEqual(EMPTY);
      }
    }
  });

  it('omits unreachable Dreamer mock code only in explicitly real native releases', () => {
    const real = { EXPO_PUBLIC_MOCK_MODE: 'false' };
    for (const file of [
      'shared/subscription/store/mock.ts',
      'apps/dreamer/features/quota/providers/MockQuotaEventStore.ts',
      'apps/dreamer/core/mock-data/assets.ts',
      'apps/dreamer/core/mock-data/mockDataset.ts',
      'apps/dreamer/core/qa/MockDataToggle.tsx',
      'apps/dreamer/core/qa/QAMasterStatus.tsx',
    ]) {
      expect(fs.existsSync(path.join(ROOT, file))).toBe(true);
      const target = resolved(file);
      for (const platform of NATIVE) {
        expect(resolveBuildFlagStub(ROOT, target, platform, real, release)).toEqual(EMPTY);
        expect(resolveBuildFlagStub(ROOT, target, platform, {
          ...real, NOCTALIA_APP_VARIANT: 'noctalia', EXPO_PUBLIC_APP_VARIANT: 'noctalia',
        }, release)).toEqual(EMPTY);
        for (const overrides of [
          { EXPO_PUBLIC_MOCK_MODE: 'true' },
          { EXPO_PUBLIC_MOCK_MODE: 'TRUE' },
          { NOCTALIA_DREAMER_QA_BUILD: '1' },
          { EXPO_PUBLIC_SUBSCRIPTION_QA_LAB: 'true' },
          { EXPO_PUBLIC_GUEST_QA_LAB: 'TRUE' },
          { NOCTALIA_APP_VARIANT: 'lucid' },
          { EXPO_PUBLIC_APP_VARIANT: 'lucid-trainer' },
          { NOCTALIA_APP_VARIANT: 'lucid', EXPO_PUBLIC_APP_VARIANT: 'lucid' },
        ]) {
          expect(resolveBuildFlagStub(ROOT, target, platform, { ...real, ...overrides }, release)).toBeNull();
        }
        expect(resolveBuildFlagStub(ROOT, target, platform, {}, release)).toBeNull();
        expect(resolveBuildFlagStub(ROOT, target, platform, real, { dev: true })).toBeNull();
        expect(resolveBuildFlagStub(ROOT, target, platform, real, {})).toBeNull();
      }
      expect(resolveBuildFlagStub(ROOT, target, 'web', real, release)).toBeNull();
    }
  });

  it('keeps the real subscription, journal, quota and preview entry points', () => {
    for (const file of [
      'shared/subscription/store/index.ts', 'shared/subscription/store/real.ts',
      'apps/dreamer/features/journal/storage/index.ts', 'shared/storage/preferences/index.ts',
      'apps/dreamer/features/quota/service.ts', 'apps/dreamer/features/analysis/preview.ts',
      'apps/dreamer/core/mockProfileHost.ts', 'apps/dreamer/core/qa/releaseNotesQaReplay.ts',
    ]) {
      expect(fs.existsSync(path.join(ROOT, file))).toBe(true);
      for (const platform of NATIVE) {
        expect(resolveBuildFlagStub(ROOT, resolved(file), platform, { EXPO_PUBLIC_MOCK_MODE: 'false' }, release)).toBeNull();
      }
    }
    expect(resolveBuildFlagStub(ROOT, EMPTY, 'ios', {}, release)).toBeNull();
  });

  it('renders no subscription QA lab unless mock mode or the lab flag can show it', () => {
    const file = resolved('apps/dreamer/features/paywall/SubscriptionQALab.tsx');
    expect(resolveBuildFlagStub(ROOT, file, 'ios', {}, release)).toEqual(QA_SHIM);
    expect(resolveBuildFlagStub(ROOT, file, 'ios', { EXPO_PUBLIC_SUBSCRIPTION_QA_LAB: 'true' }, release)).toBeNull();
    expect(resolveBuildFlagStub(ROOT, file, 'ios', { EXPO_PUBLIC_MOCK_MODE: 'True' }, release)).toBeNull();
  });

  it('keeps the guest QA lab only in Android builds with its flag', () => {
    const file = resolved('apps/dreamer/core/qa/GuestProdQALab.tsx');
    expect(resolveBuildFlagStub(ROOT, file, 'android', {}, release)).toEqual(QA_SHIM);
    expect(resolveBuildFlagStub(ROOT, file, 'android', { EXPO_PUBLIC_GUEST_QA_LAB: 'true' }, release)).toBeNull();
    expect(resolveBuildFlagStub(ROOT, file, 'android', { EXPO_PUBLIC_GUEST_QA_LAB: 'TRUE' }, release)).toBeNull();
    expect(resolveBuildFlagStub(ROOT, file, 'ios', { EXPO_PUBLIC_GUEST_QA_LAB: 'true' }, release)).toEqual(QA_SHIM);
  });

  it('keeps the guest recording reset in development only', () => {
    const file = resolved('apps/dreamer/core/qa/GuestRecordingQaReset.tsx');
    expect(resolveBuildFlagStub(ROOT, file, 'ios', {}, release)).toEqual(QA_SHIM);
    expect(resolveBuildFlagStub(ROOT, file, 'ios', {}, { dev: true })).toBeNull();
  });

  it('exports every QA lab component the settings screen renders', () => {
    const settings = fs.readFileSync(path.join(ROOT, 'app/settings.tsx'), 'utf8');
    const shim = fs.readFileSync(SHIMS.qaLabsOff, 'utf8');
    // The stubs match by path: a lab moved without its condition would ship in every build.
    for (const file of ['apps/dreamer/features/paywall/SubscriptionQALab.tsx', 'apps/dreamer/core/qa/GuestProdQALab.tsx', 'apps/dreamer/core/qa/GuestRecordingQaReset.tsx']) {
      expect(fs.existsSync(path.join(ROOT, file))).toBe(true);
    }
    for (const name of ['GuestProdQALab', 'GuestRecordingQaReset', 'SubscriptionQALab']) {
      expect(settings).toContain(`import { ${name} }`);
      expect(shim).toContain(`export const ${name} = () => null;`);
    }
  });
});
