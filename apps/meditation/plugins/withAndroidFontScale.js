const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

/**
 * ReactActivity forwards configuration changes to React Native. Fabric updates
 * the text layout, and DeviceInfo refreshes the JS font scale on resume. This
 * keeps the router, active audio handle and sleep timer alive across Settings.
 */
module.exports = function withAndroidFontScale(config) {
  return withAndroidManifest(config, (mod) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(mod.modResults);
    const key = 'android:configChanges';
    const changes = new Set((activity.$[key] ?? '').split('|').filter(Boolean));
    changes.add('fontScale');
    activity.$[key] = [...changes].join('|');
    return mod;
  });
};
