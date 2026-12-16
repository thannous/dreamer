/* eslint-disable @typescript-eslint/no-require-imports -- Exercise the CommonJS Expo prebuild plugin. */
import { expo } from '../../app.json';

const withAndroidImageMemory = require('../../plugins/withAndroidImageMemory');

it('releases and restores the Expo Image requests once per process visibility change', async () => {
  expect(expo.plugins).toContain('./plugins/withAndroidImageMemory');
  const config = withAndroidImageMemory(withAndroidImageMemory({}));
  const source = {
    language: 'kt',
    contents: `package com.noctalia.meditation
class MainApplication : Application() {
  override fun onCreate() {
    super.onCreate()
    ApplicationLifecycleDispatcher.onApplicationCreate(this)
  }
}`,
  };
  const gradle = {
    language: 'groovy',
    contents: 'dependencies {\n    implementation("com.facebook.react:react-android")\n}',
  };
  await config.mods.android.appBuildGradle({ modResults: gradle });
  await config.mods.android.mainApplication({ modResults: source });
  expect(gradle.contents.match(/androidx\.lifecycle:lifecycle-process:/g)).toHaveLength(1);
  expect(gradle.contents).toContain('com.facebook.react:react-android');

  expect(source.contents.match(/ProcessLifecycleOwner\.get\(\)/g)).toHaveLength(1);
  expect(source.contents).toContain('ApplicationLifecycleDispatcher.onApplicationCreate(this)');
  const stop = source.contents.split('override fun onStop')[1].split('}')[0];
  expect(stop).toContain('Glide.with(applicationContext)');
  expect(stop).toMatch(/images\.pauseAllRequests\(\)[\s\S]*pausedImages = images[\s\S]*clearMemory\(\)/);
  const start = source.contents.split('override fun onStart')[1].split('}')[0];
  expect(start).toContain('pausedImages?.resumeRequests()');
  expect(source.contents).not.toContain('clearDiskCache');
});
