'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { assessDex, checkSubmission, installGate } = require('./check-android-dex');

const info = { packageName: 'com.noctalia.meditation', versionName: '1.0.0', versionCode: '3' };
const threshold = 10_000_000;
const scores = { optimizationRatio: 0.25, obfuscationRatio: 0.25, shrinkingRatio: 0.25 };
function report(fields = {}, stats = scores) {
  return { results: [{ basic: { appInfo: info }, optimization: { bundleAnalysisResult: {
    uncompressedDexSizeBytes: String(threshold + 1),
    r8Json: { r8DexChecksumStatus: 'EXACT_MATCH', stats },
    ...fields,
  } } }] };
}

describe('Google Play Android DEX', () => {
  it('compares the exact uncompressed size and accepts the exact coverage threshold', () => {
    expect(assessDex(report({ uncompressedDexSizeBytes: String(threshold), r8Json: undefined }), 'meditation').applicable).toBe(false);
    expect(assessDex(report(), 'meditation').applicable).toBe(true);
  });
  it.each(Object.keys(scores))('rejects %s below 25%% even with high scores elsewhere', key => {
    expect(() => assessDex(report({}, { ...scores, [key]: 0.24999 }), 'meditation')).toThrow('below 25%');
  });
  it('checks legacy obfuscation even when the other metrics are unavailable', () => {
    const legacy = { r8Json: undefined, dexHeuristicObfuscationRatio: 0.86 };
    expect(assessDex(report(legacy), 'meditation').ratios.obfuscation).toBe(0.86);
    expect(() => assessDex(report({ ...legacy, mappingObfuscationRatio: 0.02 }), 'meditation')).toThrow('obfuscation');
  });
  it('refuses missing scores, malformed sizes, inconsistent metadata and other builds', () => {
    for (const bad of [{}, { results: [] }, report({ uncompressedDexSizeBytes: 'unknown' }),
      report({ r8Json: undefined }), report({ r8Json: { r8DexChecksumStatus: 'MISMATCH', stats: scores } }),
      report({}, { ...scores, optimizationRatio: null }), report({}, { ...scores, shrinkingRatio: 25 })]) {
      expect(() => assessDex(bad, 'meditation')).toThrow();
    }
    expect(() => assessDex(report(), 'lucid')).toThrow();
    expect(() => assessDex(report(), 'meditation', { code: '4' })).toThrow();
    expect(() => assessDex(report(), 'meditation', { version: '1.1.0' })).toThrow();
  });
  it('installs a single bundle finalizer on Android and leaves iOS alone', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dex-hook-'));
    try {
      installGate(root, 'meditation', 'ios');
      const file = path.join(root, 'android/app/build.gradle');
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, 'android {}');
      for (let i = 0; i < 2; i++) installGate(root, 'meditation', 'android');
      const gradle = fs.readFileSync(file, 'utf8');
      expect(gradle.match(/finalizedBy verifyPlayDex/g)).toHaveLength(1);
      expect(gradle).toContain('bundleRelease');
      expect(gradle).not.toContain('assembleRelease');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it('enables R8 in both projects and installs the gate for every app bundle', () => {
    for (const prefix of ['../', '../apps/meditation/']) {
      const plugins = require(prefix + 'app.json').expo.plugins;
      expect(plugins.find(p => p[0] === 'expo-build-properties')[1].android)
        .toMatchObject({ enableMinifyInReleaseBuilds: true, enableShrinkResourcesInReleaseBuilds: true });
      expect(require(prefix + 'package.json').scripts['eas-build-post-install']).toContain('check-android-dex.js');
    }
  });
  it('binds the download to the requested EAS build and cleans up on refusal', () => {
    const build = { id: 'a', appBuildVersion: '93', appVersion: '4.0.1', artifacts: { buildUrl: 'https://expo.dev/artifacts/app.aab' } };
    let checkedFile;
    expect(() => checkSubmission(build, 'b')).toThrow('identity');
    expect(() => checkSubmission(build, 'a', 'meditation', () => ({ status: 1 }))).toThrow('download');
    expect(() => checkSubmission(build, 'a', 'meditation', () => ({ status: 0 }), (file, app, expected) => {
      checkedFile = file;
      expect(app).toBe('meditation');
      expect(expected).toEqual({ version: '4.0.1', code: '93' });
      throw new Error('bad DEX');
    })).toThrow('bad DEX');
    expect(fs.existsSync(path.dirname(checkedFile))).toBe(false);
  });
});
