const fs = require('node:fs');
const path = require('node:path');
const { IOSConfig, withFinalizedMod, withPodfile, withXcodeProject } = require('expo/config-plugins');

const POD_MARKER = '# Noctalia Dreamer Release Swift optimization';
// Dreamer opens the App Store with Linking and receives notification replies
// in the app on iOS. Only the Android integrations need these two modules
// and TaskManager's loader. Lucid uses WebBrowser and omits this plugin.
const DREAMER_AUTOLINK = 'use_expo_modules!(exclude: %w[expo-task-manager expo-web-browser unimodules-app-loader])';
const POST_INSTALL = /^([ \t]*)post_install do \|installer\|[ \t]*\n([\s\S]*?)^\1end[ \t]*$/m;
// ThinLTO needs matching compiler and linker settings on the source pods
// and the executables. Prebuilt dynamic frameworks remain separate.
const NATIVE_RELEASE_SETTINGS = {
  GCC_OPTIMIZATION_LEVEL: 'z',
  LLVM_LTO: 'YES_THIN',
  SWIFT_LTO: 'YES_THIN',
};

// Expo regenerates these PNGs from the originals on every prebuild. Xcode
// stores the 1024 px icon as ZIP even with space optimization. A dithered
// palette makes both the icon and the launch artwork smaller in Assets.car
// without changing their dimensions or requiring a different runtime decoder.
async function optimizeIosCatalog(catalog, sharp = require('sharp')) {
  for (const set of ['AppIcon.appiconset', 'SplashScreenLogo.imageset']) {
    const directory = path.join(catalog, set);
    if (!fs.existsSync(directory)) continue;
    for (const name of fs.readdirSync(directory)) {
      if (!name.endsWith('.png')) continue;
      const file = path.join(directory, name);
      const original = fs.readFileSync(file);
      const image = sharp(original);
      if ((await image.metadata()).isPalette) continue;
      const encoded = await image.png({ palette: true, colours: 256, dither: 1, effort: 10 }).toBuffer();
      if (encoded.length < original.length) fs.writeFileSync(file, encoded);
    }
  }
}

function optimizePodfile(contents) {
  const hook = contents.match(POST_INSTALL);
  if (!hook || !hook[2].includes('react_native_post_install(')) {
    throw new Error('Unable to find the CocoaPods post_install block for Dreamer.');
  }
  const podfile = contents.replace(/^([ \t]*)use_expo_modules![ \t]*$/m, (_, indent) => indent + DREAMER_AUTOLINK);
  if (!podfile.includes(DREAMER_AUTOLINK)) {
    throw new Error('Unable to configure use_expo_modules! for Dreamer.');
  }

  // React Native sets -O2 for its pods in react_native_post_install. Apply
  // our Release settings afterwards, including on an existing Expo prebuild.
  const [, indent, body] = hook;
  const previous = /^[ \t]*# Noctalia Dreamer Release Swift optimization\n[\s\S]*?^[ \t]*DreamerIosFrameworkSymbols\.configure\(installer\)\n/m;
  const settings = [
    POD_MARKER,
    'installer.pods_project.targets.each do |target|',
    '  target.build_configurations.each do |configuration|',
    '    next unless configuration.type == :release',
    "    configuration.build_settings['SWIFT_OPTIMIZATION_LEVEL'] = '-Osize'",
    ...Object.entries(NATIVE_RELEASE_SETTINGS).map(([name, value]) =>
      `    configuration.build_settings['${name}'] = '${value}'`
    ),
    '  end',
    'end',
    "require_relative '../plugins/trimDreamerMarkdownEditor'",
    'DreamerMarkdownEditor.configure(installer)',
    "require_relative '../plugins/stripDreamerIosFrameworkSymbols'",
    'DreamerIosFrameworkSymbols.configure(installer)',
  ];
  return podfile.replace(POST_INSTALL, () =>
    `${indent}post_install do |installer|\n${body.replace(previous, '')}` +
    settings.map((entry) => `${indent}  ${entry}\n`).join('') +
    `${indent}end`
  );
}

function optimizeReleaseSettings(configurations) {
  for (const configuration of Object.values(configurations)) {
    if (configuration.name !== 'Release' || !configuration.buildSettings) continue;
    const settings = configuration.buildSettings;
    settings.SWIFT_OPTIMIZATION_LEVEL = '"-Osize"';
    Object.assign(settings, NATIVE_RELEASE_SETTINGS);
    settings.ASSETCATALOG_COMPILER_OPTIMIZATION = 'space';
    // Keep Expo's graph optimization scoped to Dreamer Release. React Native's
    // Xcode script normally skips Metro minification when Hermes is enabled.
    // EXTRA_PACKAGER_ARGS follows that default, before hermesc runs with -O.
    if (settings.PRODUCT_NAME === 'Noctalia') {
      settings.EXPO_UNSTABLE_METRO_OPTIMIZE_GRAPH = '1';
      settings.EXPO_UNSTABLE_TREE_SHAKING = '1';
      settings.EXTRA_PACKAGER_ARGS = '"$(inherited) --minify true"';
    }
    // Both executables consume Swift pods statically. Their Swift definitions
    // need no dynamic exports. Leave ObjC and coalesced C++ symbols alone.
    settings.UNEXPORTED_SYMBOLS_FILE = '"$(SRCROOT)/../plugins/dreamer-private-swift-symbols.txt"';
  }
}

module.exports = function withDreamerIosSizeOptimization(config) {
  const withReleaseProject = withXcodeProject(config, (modConfig) => {
    // Target settings also cover the widget extension, which has its own Release config.
    optimizeReleaseSettings(modConfig.modResults.pbxXCBuildConfigurationSection());
    return modConfig;
  });

  const withReleasePods = withPodfile(withReleaseProject, (modConfig) => {
    modConfig.modResults.contents = optimizePodfile(modConfig.modResults.contents);
    return modConfig;
  });

  return withFinalizedMod(withReleasePods, ['ios', async (modConfig) => {
    const sourceRoot = IOSConfig.Paths.getSourceRoot(modConfig.modRequest.projectRoot);
    await optimizeIosCatalog(path.join(sourceRoot, 'Images.xcassets'));
    return modConfig;
  }]);
};

module.exports.optimizeIosCatalog = optimizeIosCatalog;
module.exports.optimizePodfile = optimizePodfile;
module.exports.optimizeReleaseSettings = optimizeReleaseSettings;
