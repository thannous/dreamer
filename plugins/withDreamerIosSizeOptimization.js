const fs = require('node:fs');
const path = require('node:path');
const { IOSConfig, withFinalizedMod, withPodfile, withXcodeProject } = require('expo/config-plugins');

const POD_MARKER = '# Noctalia Dreamer Release Swift optimization';
const POST_INSTALL = /^([ \t]*)post_install do \|installer\|[ \t]*$/m;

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
  if (contents.includes(POD_MARKER)) return contents;
  if (!POST_INSTALL.test(contents)) {
    throw new Error('Unable to find the CocoaPods post_install block for Dreamer.');
  }

  const settings = [
    POD_MARKER,
    'installer.pods_project.targets.each do |target|',
    '  target.build_configurations.each do |configuration|',
    '    next unless configuration.type == :release',
    "    configuration.build_settings['SWIFT_OPTIMIZATION_LEVEL'] = '-Osize'",
    '  end',
    'end',
    "require_relative '../plugins/stripDreamerIosFrameworkSymbols'",
    'DreamerIosFrameworkSymbols.configure(installer)',
  ];
  return contents.replace(POST_INSTALL, (line, indent) =>
    [line, ...settings.map((entry) => `${indent}  ${entry}`)].join('\n')
  );
}

module.exports = function withDreamerIosSizeOptimization(config) {
  const withReleaseProject = withXcodeProject(config, (modConfig) => {
    // Target settings also cover the widget extension, which has its own Release config.
    for (const configuration of Object.values(modConfig.modResults.pbxXCBuildConfigurationSection())) {
      if (configuration.name === 'Release' && configuration.buildSettings) {
        configuration.buildSettings.SWIFT_OPTIMIZATION_LEVEL = '"-Osize"';
        configuration.buildSettings.ASSETCATALOG_COMPILER_OPTIMIZATION = 'space';
      }
    }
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
