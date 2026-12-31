const { createHash } = require('node:crypto');
const { getDefaultConfig } = require('expo/metro-config');
const { withQaMasterStatus } = require('./scripts/metro-qa-master');
const { withUniwindConfig } = require('uniwind/metro');
const mobileArtwork = require('./assets/mobile/quality.json');
const {
  RC_WEB_STUB_OPT_OUT,
  isDreamerExpoGoPreview,
  isMockModeBuild,
  isQaEnvironmentPickerBuild,
  isRevenueCatWebStubDisabled,
  resolveBuildFlagStub,
  resolveNativeStub,
} = require('./scripts/metro-native-stubs');

// The native film player brings its own HTML and script. Expo also copies
// the whole public folder into www.bundle, including the PWA icons and worker.
// Reserve a separate, optional directory for files needed by embedded pages.
if (process.argv[2] === 'export:embed') {
  process.env.EXPO_PUBLIC_FOLDER ??= 'public-native';
}

const config = getDefaultConfig(__dirname);

// Release export may reuse Metro transforms in CI. Include every statically
// inlined public input so Dreamer/Lucid and their mock/story profiles cannot
// consume another profile's compiled constants. Retain the upstream cache seed;
// only a digest is exposed, never environment values.
const publicBuildInputs = Object.entries(process.env)
  .filter(([key]) => ['NOCTALIA_APP_VARIANT', 'NOCTALIA_DREAMER_QA_BUILD', 'EXPO_ROUTER_APP_ROOT', 'EXPO_ROUTER_IMPORT_MODE'].includes(key) || key.startsWith('EXPO_PUBLIC_'))
  .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0);
config.cacheVersion = createHash('sha256')
  .update(JSON.stringify([config.cacheVersion, publicBuildInputs, isRevenueCatWebStubDisabled(), isDreamerExpoGoPreview()]))
  .digest('hex');

// `expo-sqlite` imports a `.wasm` asset for the web worker (wa-sqlite).
// Expo's default Metro config doesn't include `wasm` in assetExts yet.
// `txt` carries the per-language symbol content (data/app/symbol-content/):
// requiring a .json would compile it into the JavaScript bundle instead.
config.resolver.assetExts = Array.from(new Set([...config.resolver.assetExts, 'wasm', 'txt']));
// Windows can leave transient hidden entries in node_modules/.bin that break Metro's fallback watcher.
config.resolver.blockList = [
  /node_modules[\\/]\.bin[\\/]\.[^\\/]+$/,
  /[\\/]\.env(?:\.[^\\/]*)?$/,
  // The meditation app is a second Expo project inside this repo. Its own
  // node_modules would collide with this one in Metro's haste map.
  /apps[\\/]meditation[\\/].*/,
];

// Native-only stubs and shims (RevenueCat web SDK, Android Material Symbols,
// unused Reanimated presets, Supabase Realtime, release-only dev tooling...)
// and the mock/QA-lab stubs keyed on build flags live in
// scripts/metro-native-stubs.js. Local Expo Go can opt out of the RevenueCat
// stub with NOCTALIA_DISABLE_RC_WEB_STUB=1 (see doc_web_interne/docs/repository-operations.md).
const upstreamResolveRequest = config.resolver.resolveRequest;
const isDreamer = [process.env.NOCTALIA_APP_VARIANT, process.env.EXPO_PUBLIC_APP_VARIANT]
  .every(variant => !variant || variant === 'noctalia');
// The web worker also needs both themes on the first offline visit. Use
// the same-dimension, size-checked encodings for these startup assets only.
const webStartupArtwork = new Set([
  'dreamer/journal-v1.webp', 'dreamer/journal-light-v1.webp',
  'dreamer/reverie-light-v1.webp', 'dreamer/capture-light-v1.webp',
  'onboarding-reverie-background.webp', 'onboarding-capture-background.webp',
  'journal-first-page.webp', 'journal-wash.webp',
  'dream-seal-book.webp', 'dream-seal-book-night.webp',
]);
if (isRevenueCatWebStubDisabled()) {
  console.warn(`[metro] ${RC_WEB_STUB_OPT_OUT}=1: bundling the real RevenueCat web SDK for native (Expo Go only).`);
}
config.resolver.resolveRequest = (context, moduleName, platform) => {
  // Resolve only one copy of each offline illustration. Lucid keeps the originals.
  if (isDreamer && moduleName.startsWith('@/assets/images/')) {
    const file = moduleName.slice('@/assets/images/'.length);
    if ((platform === 'ios' || platform === 'android' || (platform === 'web' && webStartupArtwork.has(file))) &&
        Object.hasOwn(mobileArtwork, file)) moduleName = '@/assets/mobile/' + file;
  }
  // Dreamer on iOS can use the same WOFF2 subsets as the web. Keep TTF
  // for Android and Lucid on iOS. Only rewrite the app's text font manifest.
  if ((platform === 'web' || (platform === 'ios' && isDreamer)) && moduleName.endsWith('.ttf') &&
      /[\\/]shared[\\/]design[\\/]appFonts\.ts$/.test(context.originModulePath)) {
    moduleName = moduleName.replace(/([^/]+)\.ttf$/, 'web/$1.woff2');
  }
  const stub = resolveNativeStub(moduleName, platform, process.env, context);
  if (stub) {
    return stub;
  }
  // Mock journals and the QA development client use the demo dream art.
  if (
    !isMockModeBuild() && !isQaEnvironmentPickerBuild(process.env, context) &&
    moduleName.startsWith('@/apps/dreamer/core/mock-data/assets/dreams/')
  ) {
    return { type: 'empty' };
  }
  const resolution = (upstreamResolveRequest ?? context.resolveRequest)(context, moduleName, platform);
  return resolveBuildFlagStub(__dirname, resolution, platform, process.env, context) ?? resolution;
};

withQaMasterStatus(config, __dirname);

// `withUniwindConfig` must stay the outermost wrapper.
module.exports = withUniwindConfig(config, {
  cssEntryFile: './global.css',
  dtsFile: './uniwind-types.d.ts',
  extraThemes: ['morning', 'afterglow'],
});
