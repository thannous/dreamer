import appConfig from '../../app.json';

const plugin = require('../../plugins/withAndroidBuildMemory');

/** An EAS worker has 15.6 GB: unbounded Skia compilation next to R8 killed a store build. */
describe('Android build memory', () => {
  it('is registered for the app build', () => {
    expect(appConfig.expo.plugins).toContain('./plugins/withAndroidBuildMemory');
  });

  it('caps Gradle workers once, even over an existing value', () => {
    const other = { type: 'property', key: 'org.gradle.parallel', value: 'true' };
    const capped = { type: 'property', key: 'org.gradle.workers.max', value: '2' };
    expect(plugin.limitWorkers([{ ...capped, value: '8' }, other])).toEqual([other, capped]);
  });

  it('compiles two Skia files at a time and stays stable across prebuilds', () => {
    const gradle = 'apply plugin: "expo-root-project"\n';
    const output = plugin.limitSkiaCompilation(gradle);
    expect(output.startsWith(gradle)).toBe(true);
    expect(output).toContain('project.name == "shopify_react-native-skia"');
    expect(output).toContain('"-DCMAKE_JOB_POOLS=skia=2", "-DCMAKE_JOB_POOL_COMPILE=skia"');
    expect(plugin.limitSkiaCompilation(output)).toBe(output);
  });
});
