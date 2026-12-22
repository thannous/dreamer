#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');

const packages = {
  noctalia: 'com.tanuki75.noctalia',
  lucid: 'com.tanuki75.noctalia.lucid',
  meditation: 'com.noctalia.meditation',
};

// https://support.google.com/googleplay/android-developer/answer/18852573
// Apps only. Check the raw ratios before rounding them for display.
function assessDex(report, app, expected = {}) {
  const result = report?.results?.length === 1 && report.results[0];
  const info = result?.basic?.appInfo;
  const analysis = result?.optimization?.bundleAnalysisResult;
  if (!Object.hasOwn(packages, app) || info?.packageName !== packages[app]
    || (expected.version && info.versionName !== expected.version)
    || (expected.code && String(info.versionCode) !== String(expected.code))) {
    throw new Error('Expected one Android App Bundle matching the selected app and release.');
  }
  const bytes = Number(analysis?.uncompressedDexSizeBytes);
  if (!Number.isSafeInteger(bytes) || bytes <= 0) throw new Error('Missing or invalid uncompressed DEX size.');
  const summary = { app, packageName: info.packageName, version: info.versionName, code: info.versionCode, bytes };
  if (bytes <= 10_000_000) return { ...summary, applicable: false };

  const r8 = analysis.r8Json;
  if (r8 && r8.r8DexChecksumStatus !== 'EXACT_MATCH') throw new Error('Unverified R8 metadata for this DEX.');
  const stats = r8?.stats;
  const ratios = {
    obfuscation: r8 ? stats?.obfuscationRatio : analysis.mappingObfuscationRatio ?? analysis.dexHeuristicObfuscationRatio,
    optimization: stats?.optimizationRatio,
    shrinking: stats?.shrinkingRatio,
  };
  for (const [metric, value] of Object.entries(ratios)) {
    // Play can omit optimization and shrinking for bundles without R8 statistics.
    if (metric !== 'obfuscation' && value === undefined) continue;
    if (!Number.isFinite(value) || value < 0 || value > 1) throw new Error('Missing or invalid DEX ' + metric);
    if (value < 0.25) throw new Error('DEX ' + metric + ' below 25% (' + value * 100 + '%).');
  }
  return { ...summary, applicable: true, ratios };
}

function checkBundle(file, app, expected) {
  if (path.extname(file) !== '.aab' || !fs.statSync(file).isFile()) throw new Error('Expected an .aab file.');
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  const installed = sdk && path.join(sdk, 'cmdline-tools', 'latest', 'bin', 'android');
  const cli = installed && fs.existsSync(installed) ? installed : 'android';
  const result = spawnSync(cli, ['--no-metrics', 'analyze', '--format=json', '--analysis=basic,optimization', path.resolve(file)],
    { encoding: 'utf8', timeout: 300_000, stdio: ['ignore', 'pipe', 'inherit'] });
  if (result.status !== 0) throw new Error('Android CLI analysis failed. Install Android CLI with android analyze support.');
  const summary = assessDex(JSON.parse(result.stdout), app, expected);
  const sha256 = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  console.log(JSON.stringify({ ...summary, sha256 }));
}

// Recheck even older builds by exact EAS ID, including a submission dry run.
// The artifact URL may be signed. Keep it out of process arguments and diagnostics.
function checkSubmission(build, id, app = 'noctalia', run = spawnSync, check = checkBundle) {
  if (build.id !== id || !/^[1-9]\d*$/.test(build.appBuildVersion)) throw new Error('Missing or mismatched Android build identity.');
  const url = new URL(build.artifacts.buildUrl);
  if (url.protocol !== 'https:' || url.username || url.password || url.port
    || !['expo.dev', 'expo.io', 'storage.googleapis.com'].includes(url.hostname)) throw new Error('Unexpected EAS artifact location.');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'noctalia-dex-'));
  try {
    const file = path.join(dir, 'release.aab');
    const download = run('curl', ['--disable', '--fail', '--silent', '--location', '--proto', '=https',
      '--max-time', '300', '--max-filesize', '524288000', '--output', file, '--config', '-'],
    { input: 'url = ' + JSON.stringify(url.href) + '\n', stdio: ['pipe', 'ignore', 'ignore'] });
    if (download.status !== 0) throw new Error('Could not download the selected EAS bundle for DEX verification.');
    check(file, app, { version: build.appVersion, code: build.appBuildVersion });
  } finally {
    fs.rmSync(dir, { force: true, recursive: true });
  }
}

// EAS runs post-install after prebuild and before Gradle. A finalizer also
// runs for an up-to-date bundle, without affecting assembleRelease (APK).
function installGate(root, app, platform) {
  if (platform === 'ios') return;
  if (platform !== 'android' || !Object.hasOwn(packages, app)) throw new Error('Missing EAS build target.');
  const dir = path.join(root, 'android/app');
  const gradle = path.join(dir, 'build.gradle');
  const script = path.relative(dir, __filename).split(path.sep).join('/');
  const marker = '// Noctalia Play DEX gate';
  if (fs.readFileSync(gradle, 'utf8').includes(marker)) return;
  fs.appendFileSync(gradle, `
${marker}
def verifyPlayDex = tasks.register("verifyPlayDex", Exec) {
    workingDir projectDir
    commandLine "node", "${script}", "${app}", layout.buildDirectory.file("outputs/bundle/release/app-release.aab").get().asFile
}
tasks.matching { it.name == "bundleRelease" }.configureEach {
    finalizedBy verifyPlayDex
}
`);
}

if (require.main === module) {
  try {
    const [app, file] = process.argv.slice(2);
    if (file === '--install') installGate(process.cwd(), app === 'noctalia' && process.env.NOCTALIA_APP_VARIANT === 'lucid'
      ? 'lucid' : app, process.env.EAS_BUILD_PLATFORM);
    else checkBundle(file, app);
  } catch (error) {
    console.error('Android DEX check failed:', error.message);
    process.exitCode = 1;
  }
}
module.exports = { assessDex, checkSubmission, installGate };
