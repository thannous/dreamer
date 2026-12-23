'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  optimizePodfile,
  optimizeReleaseSettings,
} = require('../plugins/withDreamerIosSizeOptimization');

const PODFILE = `target 'Noctalia' do
  use_expo_modules!
  post_install do |installer|
    expo_widgets_post_install(installer)
    react_native_post_install(
      installer,
      config[:reactNativePath],
    )
  end
end
`;

describe('Dreamer native iOS size', () => {
  it('leaves Android-only services out of the app and preserves widget autolinking', () => {
    const widget = "target 'ExpoWidgetsTarget' do\n  use_expo_modules_widgets!\nend\n";
    const output = optimizePodfile(PODFILE + widget);
    expect(output).toContain('use_expo_modules!(exclude: %w[expo-task-manager expo-web-browser unimodules-app-loader])');
    expect(output).toContain(widget);
    expect(output.match(/DreamerMarkdownEditor.configure/g)).toHaveLength(1);
    expect(optimizePodfile(output)).toBe(output);
    expect(() => optimizePodfile(PODFILE.replace('use_expo_modules!', 'use_expo_modules!(custom)')))
      .toThrow(/use_expo_modules!/);
  });

  it('builds app-only Expo pods from source and keeps the widget runtime shared', () => {
    const patterns = require('../package.json').expo.autolinking.ios.buildFromSource;
    const fromSource = name => patterns.some(pattern => new RegExp(`^${pattern}$`).test(name));
    const appOnly = [
      'EASClient', 'EXManifests', 'EXUpdatesInterface', 'ExpoFileSystem',
      'ExpoFont', 'ExpoMediaSession', 'ExpoStructuredHeaders',
    ];
    expect(appOnly.filter(fromSource)).toEqual(appOnly);
    expect(['ExpoModulesCore', 'ExpoModulesWorklets', 'ExpoModulesJSI'].filter(fromSource)).toEqual([]);
  });

  it('applies size optimization once, after React Native sets its own compiler flags', () => {
    const output = optimizePodfile(PODFILE);
    expect(output).toContain('next unless configuration.type == :release');
    expect(output).toContain("configuration.build_settings['SWIFT_OPTIMIZATION_LEVEL'] = '-Osize'");
    expect(output).toContain("configuration.build_settings['GCC_OPTIMIZATION_LEVEL'] = 'z'");
    expect(output).toContain("configuration.build_settings['LLVM_LTO'] = 'YES_THIN'");
    expect(output).toContain("configuration.build_settings['SWIFT_LTO'] = 'YES_THIN'");
    expect(output.indexOf('GCC_OPTIMIZATION_LEVEL')).toBeGreaterThan(output.indexOf('react_native_post_install('));
    expect(output).toContain('expo_widgets_post_install(installer)');
    expect(output.match(/DreamerIosFrameworkSymbols.configure/g)).toHaveLength(1);
    expect(optimizePodfile(output)).toBe(output);
  });

  it('fails visibly on an unsupported Podfile template', () => {
    expect(() => optimizePodfile("target 'Noctalia' do\nend")).toThrow(/post_install/);
    expect(() => optimizePodfile(PODFILE.replace('react_native_post_install', 'new_hook')))
      .toThrow(/post_install/);
  });

  it('moves an older prebuild’s Swift settings after the React Native hook', () => {
    const previous = PODFILE.replace('    expo_widgets_post_install', `    # Noctalia Dreamer Release Swift optimization
    installer.pods_project.targets.each do |target|
      target.build_configurations.each do |configuration|
        next unless configuration.type == :release
        configuration.build_settings['SWIFT_OPTIMIZATION_LEVEL'] = '-Osize'
      end
    end
    require_relative '../plugins/stripDreamerIosFrameworkSymbols'
    DreamerIosFrameworkSymbols.configure(installer)
    expo_widgets_post_install`);
    expect(optimizePodfile(previous)).toBe(optimizePodfile(PODFILE));
  });

  it('limits export changes to Swift names in Release, preserving reflection and diagnostics', () => {
    const debug = { name: 'Debug', buildSettings: { SWIFT_OPTIMIZATION_LEVEL: '"-Onone"' } };
    const release = { name: 'Release', buildSettings: { PRODUCT_NAME: 'Noctalia', DEBUG_INFORMATION_FORMAT: '"dwarf-with-dsym"' } };
    const widget = { name: 'Release', buildSettings: { PRODUCT_NAME: '"$(TARGET_NAME)"' } };
    const project = { name: 'Release', buildSettings: {} };
    optimizeReleaseSettings({ debug, release, widget, project, comment: 'Release' });
    expect(project.buildSettings.EXTRA_PACKAGER_ARGS).toBeUndefined();
    expect(widget.buildSettings.EXPO_UNSTABLE_TREE_SHAKING).toBeUndefined();
    expect(debug.buildSettings).toEqual({ SWIFT_OPTIMIZATION_LEVEL: '"-Onone"' });
    expect(release.buildSettings).toMatchObject({
      SWIFT_OPTIMIZATION_LEVEL: '"-Osize"',
      GCC_OPTIMIZATION_LEVEL: 'z',
      LLVM_LTO: 'YES_THIN',
      SWIFT_LTO: 'YES_THIN',
      EXPO_UNSTABLE_METRO_OPTIMIZE_GRAPH: '1',
      EXPO_UNSTABLE_TREE_SHAKING: '1',
      EXTRA_PACKAGER_ARGS: '"$(inherited) --minify true"',
      DEBUG_INFORMATION_FORMAT: '"dwarf-with-dsym"',
      ASSETCATALOG_COMPILER_OPTIMIZATION: 'space',
    });
    expect(release.buildSettings.SWIFT_REFLECTION_METADATA_LEVEL).toBeUndefined();
    const file = release.buildSettings.UNEXPORTED_SYMBOLS_FILE.replaceAll('"', '')
      .replace('$(SRCROOT)', path.resolve(__dirname, '../ios'));
    expect(fs.readFileSync(path.normalize(file), 'utf8').trim()).toBe('_$s*');
  });
});
