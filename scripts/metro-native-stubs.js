'use strict';

// Metro resolver stubs for native bundles. Kept out of metro.config.js so the
// decision is unit-testable without booting Metro.

const fs = require('node:fs');
const path = require('node:path');

const RC_WEB_SDK = '@revenuecat/purchases-js-hybrid-mappings';
const MATERIAL_SYMBOLS_FONT = '@expo-google-fonts/material-symbols/400Regular';
const RC_WEB_STUB_OPT_OUT = 'NOCTALIA_DISABLE_RC_WEB_STUB';
const SHIMS_DIR = path.join(__dirname, 'metro-shims');
const SHIMS = {
  characterEntities: path.join(SHIMS_DIR, 'character-entities-lite.js'),
  culori: path.join(SHIMS_DIR, 'culori-lite.js'),
  expoGoMarkdown: path.join(SHIMS_DIR, 'expo-go-markdown.js'),
  framerMotionPresence: path.join(SHIMS_DIR, 'framer-motion-presence.js'),
  qaLabsOff: path.join(SHIMS_DIR, 'qa-labs-off.js'),
  supabaseRealtime: path.join(SHIMS_DIR, 'supabase-realtime.js'),
};

// Reanimated's index re-exports every layout-animation preset. The app only
// uses FadeIn/FadeOut, LinearTransition and the keyframe/CSS APIs, so the other
// preset files and the screen-transition helpers resolve to empty modules on
// native. eslint.config.js bans importing the names they export; re-check the
// importers below on every Reanimated upgrade.
const REANIMATED_STUBBED_MODULES = {
  'src/layoutReanimation/defaultAnimations/index.ts': [
    './Bounce', './Flip', './Lightspeed', './Pinwheel', './Roll', './Rotate', './Slide', './Stretch', './Zoom',
  ],
  'src/layoutReanimation/defaultTransitions/index.ts': [
    './CurvedTransition', './FadingTransition', './JumpingTransition', './SequencedTransition',
  ],
  'src/index.ts': ['./screenTransition'],
};
const REANIMATED_STUBBED_EXPORTS = [
  'BounceIn', 'BounceInDown', 'BounceInUp', 'BounceInLeft', 'BounceInRight',
  'BounceOut', 'BounceOutDown', 'BounceOutUp', 'BounceOutLeft', 'BounceOutRight',
  'FlipInXUp', 'FlipInYLeft', 'FlipInXDown', 'FlipInYRight', 'FlipInEasyX', 'FlipInEasyY',
  'FlipOutXUp', 'FlipOutYLeft', 'FlipOutXDown', 'FlipOutYRight', 'FlipOutEasyX', 'FlipOutEasyY',
  'LightSpeedInRight', 'LightSpeedInLeft', 'LightSpeedOutRight', 'LightSpeedOutLeft',
  'PinwheelIn', 'PinwheelOut',
  'RollInLeft', 'RollInRight', 'RollOutLeft', 'RollOutRight',
  'RotateInDownLeft', 'RotateInDownRight', 'RotateInUpLeft', 'RotateInUpRight',
  'RotateOutDownLeft', 'RotateOutDownRight', 'RotateOutUpLeft', 'RotateOutUpRight',
  'SlideInRight', 'SlideInLeft', 'SlideOutRight', 'SlideOutLeft',
  'SlideInUp', 'SlideInDown', 'SlideOutUp', 'SlideOutDown',
  'StretchInX', 'StretchInY', 'StretchOutX', 'StretchOutY',
  'ZoomIn', 'ZoomInRotate', 'ZoomInLeft', 'ZoomInRight', 'ZoomInUp', 'ZoomInDown',
  'ZoomInEasyUp', 'ZoomInEasyDown', 'ZoomOut', 'ZoomOutRotate', 'ZoomOutLeft',
  'ZoomOutRight', 'ZoomOutUp', 'ZoomOutDown', 'ZoomOutEasyUp', 'ZoomOutEasyDown',
  'CurvedTransition', 'FadingTransition', 'JumpingTransition', 'SequencedTransition',
  'ScreenTransition', 'startScreenTransition', 'finishScreenTransition',
];

const EMPTY = Object.freeze({ type: 'empty' });

// Expo Go has no RevenueCat native module, so react-native-purchases falls back
// to its browser mode and needs the real web SDK. Opt-out is for local Expo Go
// only: EAS build workers set EAS_BUILD, and the stub always stays on there.
function isRevenueCatWebStubDisabled(env = process.env) {
  if (env[RC_WEB_STUB_OPT_OUT] !== '1') return false;
  return !env.EAS_BUILD;
}

// expo-safe-runner loads the chosen profile before starting the Expo CLI.
// A mock profile alone must never replace a development build's native reader.
function isDreamerExpoGoPreview(env = process.env, argv = process.argv) {
  return !env.EAS_BUILD && isMockModeBuild(env)
    && (!env.NOCTALIA_APP_VARIANT || env.NOCTALIA_APP_VARIANT === 'noctalia')
    && (!env.EXPO_PUBLIC_APP_VARIANT || env.EXPO_PUBLIC_APP_VARIANT === 'noctalia')
    && argv[2] === 'start' && argv.includes('--go') && !argv.includes('--dev-client');
}

function toPosix(filePath) {
  return String(filePath ?? '').replace(/\\/g, '/');
}

function originIn(originModulePath, packageFile) {
  return toPosix(originModulePath).endsWith(`/node_modules/${packageFile}`);
}

function originInsidePackage(originModulePath, packageName) {
  return toPosix(originModulePath).includes(`/node_modules/${packageName}/`);
}

function sourceFile(filePath) {
  return { type: 'sourceFile', filePath };
}

function resolveReanimatedPresetStub(moduleName, originModulePath) {
  for (const [file, stubbed] of Object.entries(REANIMATED_STUBBED_MODULES)) {
    if (stubbed.includes(moduleName) && originIn(originModulePath, `react-native-reanimated/${file}`)) {
      return EMPTY;
    }
  }
  return null;
}

function isDreamerRelease(env, context) {
  return context.dev === false
    && (!env.NOCTALIA_APP_VARIANT || env.NOCTALIA_APP_VARIANT === 'noctalia')
    && (!env.EXPO_PUBLIC_APP_VARIANT || env.EXPO_PUBLIC_APP_VARIANT === 'noctalia');
}

// Only these native branches refer to SQLite. Browser storage uses IndexedDB
// or localStorage. Keep any future SQLite web import and its WASM worker intact.
const NATIVE_SQLITE_KV_IMPORTERS = new Set([
  'shared/storage/deviceStore.ts',
  'shared/storage/keyValueStorage.ts',
  'shared/platform/qaEnvironmentBootstrap.ts',
]);

/**
 * @param {string} moduleName
 * @param {string} platform
 * @param {Record<string, string | undefined>} [env]
 * @param {{ originModulePath?: string, dev?: boolean }} [context] Metro resolution context.
 * @param {string[]} [argv] Expo CLI invocation.
 */
function resolveNativeStub(moduleName, platform, env = process.env, context = {}, argv = process.argv) {
  const originModulePath = context.originModulePath ?? '';
  const isNative = platform !== 'web';
  if (moduleName === 'react-native-enriched-markdown'
    && (platform === 'android' || platform === 'ios') && context.dev === true
    && toPosix(originModulePath).endsWith('/apps/dreamer/core/ui/MarkdownText.tsx')
    && isDreamerExpoGoPreview(env, argv)) {
    return sourceFile(SHIMS.expoGoMarkdown);
  }
  // react-native-purchases(-ui) statically import RevenueCat's web SDK (~840 KB
  // minified) for Browser/Preview API mode, which they only enter on web, in
  // Expo Go or in the Rork sandbox. Native builds always ship the native
  // modules, so resolve the web SDK to an empty module everywhere but web. The
  // browser module that wraps it is read only in browser mode as well.
  if (isNative && !isRevenueCatWebStubDisabled(env)) {
    if (moduleName === RC_WEB_SDK) return EMPTY;
    if (moduleName === './browser/nativeModule' && originIn(originModulePath, 'react-native-purchases/dist/purchases.js')) {
      return EMPTY;
    }
  }
  // expo-router's native tabs import expo-symbols, whose Android build pulls the
  // Material Symbols font (~970 KB) and its 79 KB glyph map. The app uses
  // neither native tabs nor SymbolView on Android (icon-symbol.tsx maps onto
  // MaterialIcons there), and expo-router wraps the require in try, so
  // requireExpoSymbols() only throws if native tabs with `md` icons are adopted.
  if (platform === 'android') {
    if (moduleName === MATERIAL_SYMBOLS_FONT) return EMPTY;
    if (moduleName === 'expo-symbols' && originIn(originModulePath, 'expo-router/build/optional-libraries/expo-symbols.js')) {
      return EMPTY;
    }
  }
  // Moti animates through Reanimated and uses only Framer Motion's React presence
  // exports. Load those same exports without traversing the DOM motion bundle.
  if (moduleName === 'framer-motion' && originInsidePackage(originModulePath, 'moti')) {
    return sourceFile(SHIMS.framerMotionPresence);
  }
  if (originModulePath === SHIMS.framerMotionPresence && moduleName.startsWith('framer-motion/dist/es/')) {
    const motiDirectory = path.dirname(require.resolve('moti'));
    const manifest = require.resolve('framer-motion/package.json', { paths: [motiDirectory] });
    return sourceFile(path.resolve(path.dirname(manifest), moduleName.slice('framer-motion/'.length)));
  }
  if (!isNative) {
    if ((moduleName === 'expo-sqlite' || moduleName === 'expo-sqlite/kv-store') && isDreamerRelease(env, context)) {
      const importer = toPosix(path.relative(path.dirname(__dirname), originModulePath));
      if (moduleName === 'expo-sqlite/kv-store' && NATIVE_SQLITE_KV_IMPORTERS.has(importer)) return EMPTY;
      if (moduleName === 'expo-sqlite' && importer === 'apps/dreamer/features/journal/storage/real.ts') return EMPTY;
    }
    if (moduleName === './EnrichedMarkdownTextInput.web.js' &&
        originIn(originModulePath, 'react-native-enriched-markdown/lib/module/index.web.js')) return EMPTY;
    return null;
  }

  const reanimated = resolveReanimatedPresetStub(moduleName, originModulePath);
  if (reanimated) return reanimated;

  // Signed-in Dreamer uses private broadcasts to wake job status reads. Lucid
  // and a fixed mock build never subscribe. The QA picker can switch to real.
  if (moduleName === '@supabase/realtime-js' && originInsidePackage(originModulePath, '@supabase/supabase-js')
    && (env.NOCTALIA_APP_VARIANT === 'lucid' || (isMockModeBuild(env) && !isQaEnvironmentPickerBuild(env, context)))) {
    return sourceFile(SHIMS.supabaseRealtime);
  }
  // storage-js only touches iceberg-js inside its analytics-bucket method.
  if (moduleName === 'iceberg-js' && originInsidePackage(originModulePath, '@supabase/storage-js')) {
    return EMPTY;
  }
  // The package index re-exports the Markdown editor; the app only renders
  // EnrichedMarkdownText (eslint.config.js bans importing the editor).
  if ((moduleName === './EnrichedMarkdownTextInput' || moduleName === './EnrichedMarkdownTextInput.js') &&
      originIn(originModulePath, 'react-native-enriched-markdown/lib/module/index.js')) {
    return EMPTY;
  }
  // Uniwind's native runtime only parses hex/rgb/hsl colours and mixes them.
  // Its Node-side CSS compiler keeps the full culori.
  if (moduleName === 'culori' && originInsidePackage(originModulePath, 'uniwind')) {
    return sourceFile(SHIMS.culori);
  }
  // micromark's named-reference decoder ships all 2,125 HTML entities. The
  // Markdown policy pass only needs the common ones; md4c renders the rest.
  if (moduleName === 'character-entities' && originInsidePackage(originModulePath, 'decode-named-character-reference')) {
    return sourceFile(SHIMS.characterEntities);
  }

  if (!context.dev) {
    // Release has its own HMRClient shim (setUpBatchedBridge); only the
    // unstable-internals getter still pulls Expo's dev HMR client.
    if (moduleName === '../Libraries/Utilities/HMRClient' && originIn(originModulePath, 'react-native/src/unstable-internals-do-not-use.js')) {
      return EMPTY;
    }
    // expo-sqlite only requires its devtools client under __DEV__.
    if (moduleName === 'expo/devtools' && /\/node_modules\/expo-sqlite\/build\/SQLiteDevToolsClient\.js$/.test(toPosix(originModulePath))) {
      return EMPTY;
    }
    // Reanimated only checks the worklets version under __DEV__.
    if (moduleName === 'react-native-reanimated/scripts/validate-worklets-version') {
      return EMPTY;
    }
  }
  return null;
}

function isEnvTrue(value) {
  return String(value ?? '').toLowerCase() === 'true';
}

// Read like shared/platform/env.ts isMockModeEnabled().
function isMockModeBuild(env = process.env) {
  return isEnvTrue(env.EXPO_PUBLIC_MOCK_MODE);
}

function isQaEnvironmentPickerBuild(env = process.env, context = {}) {
  return context.dev === true && env.NOCTALIA_DREAMER_QA_BUILD === '1';
}

// What Dreamer loads for itself from the entry both apps share (index.ts). The Lucid
// build (NOCTALIA_APP_VARIANT=lucid, checked by app.config.ts) loads these as empty
// modules, so its bundle holds none of Dreamer's code. scripts/check-monorepo-boundaries.js
// reads the same list.
//  - apps/dreamer/core/notifications/dreamTask.ts: Android's reminder-reply task. Only Dreamer
//    registers it (apps/dreamer/core/ui/DreamerRootLayout.tsx), so the system never runs it in Lucid.
//  - apps/dreamer/core/supabaseReturnPaths.ts: Dreamer's web auth return paths. Lucid
//    registers its own (apps/lucid/core/supabaseReturnPaths.ts).
//  - apps/dreamer/core/authRedirectAddresses.ts: Dreamer's auth email and redirect addresses.
//    Lucid registers its own (apps/lucid/core/authRedirectAddresses.ts).
const DREAMER_ONLY_FILES = [
  'apps/dreamer/core/notifications/dreamTask.ts',
  'apps/dreamer/core/supabaseReturnPaths.ts',
  'apps/dreamer/core/authRedirectAddresses.ts',
];

// Mock services and QA labs that a build can never use given its inlined
// flags. Matched on the resolved file, relative to the project root, so every
// import specifier of the same file is covered.
const MOCK_ONLY_FILES = [
  'shared/auth/mockAuth.ts',
  'apps/dreamer/features/analysis/ai/mock.ts',
  'apps/dreamer/core/notifications/mock.ts',
  'shared/storage/mockDeviceStore.ts',
  'shared/storage/preferences/mock.ts',
  'apps/dreamer/core/preferences/mock.ts',
  'apps/dreamer/features/capture/draftStorage/mock.ts',
  'apps/dreamer/features/journal/storage/mock.ts',
  'apps/dreamer/features/quota/providers/MockQuotaProvider.ts',
];

// On native Release the store selector uses the real service even without
// a key. The QA billing panel imports the simulated store directly. Journal,
// chat and preview only call the mock helpers in mock mode, and both panels
// below are behind __DEV__. Keep mockProfileHost: the root passes its loader
// to setMockProfileHost at startup, even when auth will ignore it.
const DREAMER_NATIVE_RELEASE_MOCKS = new Set([
  'shared/subscription/store/mock.ts',
  'apps/dreamer/features/quota/providers/MockQuotaEventStore.ts',
  'apps/dreamer/core/mock-data/assets.ts',
  'apps/dreamer/core/mock-data/mockDataset.ts',
  'apps/dreamer/core/qa/MockDataToggle.tsx',
  'apps/dreamer/core/qa/QAMasterStatus.tsx',
]);

function isRealBuildWithoutLabs(env) {
  return env.EXPO_PUBLIC_MOCK_MODE === 'false'
    && env.NOCTALIA_DREAMER_QA_BUILD !== '1'
    && !isEnvTrue(env.EXPO_PUBLIC_SUBSCRIPTION_QA_LAB)
    && !isEnvTrue(env.EXPO_PUBLIC_GUEST_QA_LAB);
}

/**
 * @param {string} projectRoot
 * @param {{ type: string, filePath?: string }} resolution Metro's resolution.
 * @param {string} platform
 * @param {Record<string, string | undefined>} [env]
 * @param {{ dev?: boolean }} [context]
 */
function resolveBuildFlagStub(projectRoot, resolution, platform, env = process.env, context = {}) {
  if (!resolution || resolution.type !== 'sourceFile' || !resolution.filePath) return null;
  const relative = toPosix(path.relative(projectRoot, resolution.filePath));
  if (env.NOCTALIA_APP_VARIANT === 'lucid' && DREAMER_ONLY_FILES.includes(relative)) return EMPTY;
  // shared/subscription/store/index.ts always selects the simulated store on
  // mock and keyless Dreamer web builds. Keep the purchase guards and selector.
  if (relative === 'shared/subscription/store/real.ts' && platform === 'web' && isDreamerRelease(env, context)
    && (isMockModeBuild(env) || !env.EXPO_PUBLIC_REVENUECAT_WEB_KEY)) {
    return EMPTY;
  }
  const qaEnvironmentPicker = isQaEnvironmentPickerBuild(env, context);
  if (!qaEnvironmentPicker && relative === 'shared/platform/qaEnvironmentBootstrap.ts') return EMPTY;
  if (!qaEnvironmentPicker && relative === 'apps/dreamer/core/qa/EnvironmentPicker.tsx') {
    return sourceFile(SHIMS.qaLabsOff);
  }
  const includeMocks = isMockModeBuild(env) || qaEnvironmentPicker;
  // Each importer only reaches these behind `isMockMode` (storage, gemini,
  // notification and quota services, shared/auth/auth*.ts), and a namespace import of
  // an empty module is an empty object, so loading the importer stays safe.
  if (!includeMocks && MOCK_ONLY_FILES.includes(relative)) return EMPTY;
  if ((platform === 'ios' || platform === 'android') && isDreamerRelease(env, context)) {
    if (DREAMER_NATIVE_RELEASE_MOCKS.has(relative) && isRealBuildWithoutLabs(env)) return EMPTY;
    // Supabase ships several copies of the same standalone helpers. The
    // root tslib is a different version. Fall back to Metro on any drift.
    if (/^node_modules\/@supabase\/(functions-js|realtime-js)\/node_modules\/tslib\/tslib\.js$/.test(relative)) {
      const shared = path.join(projectRoot, 'node_modules/@supabase/auth-js/node_modules/tslib/tslib.js');
      if (fs.existsSync(shared) && fs.readFileSync(shared).equals(fs.readFileSync(resolution.filePath))) {
        return sourceFile(shared);
      }
    }
  }
  // Settings renders the labs unconditionally and each one hides itself; the
  // shim renders nothing under the same conditions.
  if (relative === 'apps/dreamer/features/paywall/SubscriptionQALab.tsx'
    && !includeMocks && env.EXPO_PUBLIC_SUBSCRIPTION_QA_LAB !== 'true') {
    return sourceFile(SHIMS.qaLabsOff);
  }
  if (relative === 'apps/dreamer/core/qa/GuestProdQALab.tsx'
    && (platform !== 'android' || !isEnvTrue(env.EXPO_PUBLIC_GUEST_QA_LAB))) {
    return sourceFile(SHIMS.qaLabsOff);
  }
  if (relative === 'apps/dreamer/core/qa/GuestRecordingQaReset.tsx' && !context.dev) {
    return sourceFile(SHIMS.qaLabsOff);
  }
  return null;
}

module.exports = {
  DREAMER_ONLY_FILES,
  MATERIAL_SYMBOLS_FONT,
  MOCK_ONLY_FILES,
  REANIMATED_STUBBED_EXPORTS,
  REANIMATED_STUBBED_MODULES,
  RC_WEB_SDK,
  RC_WEB_STUB_OPT_OUT,
  SHIMS,
  isDreamerExpoGoPreview,
  isMockModeBuild,
  isQaEnvironmentPickerBuild,
  isRevenueCatWebStubDisabled,
  resolveBuildFlagStub,
  resolveNativeStub,
};
