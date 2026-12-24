const { withGradleProperties, withProjectBuildGradle } = require('expo/config-plugins');

// EAS builds on 4 vCPUs and 15.6 GB. Ninja compiles six Skia files at once there: 7.8 GB
// measured, 3.5 GB for RNSkManager.cpp alone. Next to R8, the Kotlin daemon and another
// native module, the Gradle daemon was killed (build 4, 13 December 2026).
const MAX_WORKERS = '2';
const MARKER = '// noctalia: bounded Skia compilation';
const SKIA_POOL = `
${MARKER}
subprojects { project ->
  if (project.name == "shopify_react-native-skia") {
    project.plugins.withId("com.android.library") {
      project.android.defaultConfig.externalNativeBuild.cmake.arguments(
        "-DCMAKE_JOB_POOLS=skia=2", "-DCMAKE_JOB_POOL_COMPILE=skia")
    }
  }
}
`;

function limitWorkers(properties) {
  const key = 'org.gradle.workers.max';
  return [...properties.filter((item) => item.key !== key), { type: 'property', key, value: MAX_WORKERS }];
}

function limitSkiaCompilation(contents) {
  return contents.includes(MARKER) ? contents : `${contents.trimEnd()}\n${SKIA_POOL}`;
}

module.exports = function withAndroidBuildMemory(config) {
  config = withGradleProperties(config, (mod) => {
    mod.modResults = limitWorkers(mod.modResults);
    return mod;
  });
  return withProjectBuildGradle(config, (mod) => {
    if (mod.modResults.language !== 'groovy') throw new Error('Meditation requires a Groovy root build.gradle');
    mod.modResults.contents = limitSkiaCompilation(mod.modResults.contents);
    return mod;
  });
};

module.exports.limitWorkers = limitWorkers;
module.exports.limitSkiaCompilation = limitSkiaCompilation;
