const { withPodfile, withXcodeProject } = require('expo/config-plugins');

const POD_MARKER = '# Noctalia Dreamer Release Swift optimization';
const POST_INSTALL = /^([ \t]*)post_install do \|installer\|[ \t]*$/m;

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

  return withPodfile(withReleaseProject, (modConfig) => {
    modConfig.modResults.contents = optimizePodfile(modConfig.modResults.contents);
    return modConfig;
  });
};
