/* eslint-disable @typescript-eslint/no-require-imports -- Exercise the CommonJS Expo prebuild plugin. */
import { expo } from '../../app.json';

const withAndroidFontScale = require('../../plugins/withAndroidFontScale');

it('keeps the player activity alive on a change of text size without replacing Expo flags', async () => {
  expect(expo.plugins).toContain('./plugins/withAndroidFontScale');
  const main = { $: { 'android:name': '.MainActivity', 'android:configChanges': 'keyboard|orientation' } };
  const manifest = { manifest: { application: [{ activity: [main] }] } };
  const config = withAndroidFontScale(withAndroidFontScale({}));
  await config.mods.android.manifest({ modResults: manifest });
  expect(main.$['android:configChanges']).toBe('keyboard|orientation|fontScale');
});
