/* global __dirname */
module.exports = function (api) {
  const isTest = api.env('test');
  const dreamer = api.cache.using(() =>
    (!process.env.NOCTALIA_APP_VARIANT || process.env.NOCTALIA_APP_VARIANT === 'noctalia') &&
    (!process.env.EXPO_PUBLIC_APP_VARIANT || process.env.EXPO_PUBLIC_APP_VARIANT === 'noctalia')
  );
  const nativeRelease = dreamer && !isTest && api.caller(caller =>
    caller?.name === 'metro' && caller.isDev === false &&
    (caller.platform === 'ios' || caller.platform === 'android')
  );
  return {
    presets: ['babel-preset-expo'],
    ...(nativeRelease ? {
      overrides: [{
        test: /[\\/]shared[\\/]i18n[\\/]locales[\\/](de|es|fr|it|pt)\.ts$/,
        plugins: [require.resolve('./scripts/compact-native-locales')],
      }, {
        exclude: /[\\/]node_modules[\\/]/,
        plugins: [require.resolve('./scripts/native-svg-imports')],
      }],
    } : {}),
    ...(isTest
      ? {
          overrides: [{
            // Resolve deferred imports via Jest's CJS loader in these modules only.
            test: [
              require('node:path').resolve(__dirname, 'apps/dreamer/core/ui/DreamerRootLayout.tsx'),
              require('node:path').resolve(__dirname, 'apps/dreamer/core/lib/productBootstrap.ts'),
              require('node:path').resolve(__dirname, 'shared/i18n/i18n.ts'),
              require('node:path').resolve(__dirname, 'apps/dreamer/features/journal/share/shareViewImage.ts'),
              require('node:path').resolve(__dirname, 'apps/dreamer/features/symbols/extendedContent.web.ts'),
            ],
            plugins: ['@babel/plugin-transform-dynamic-import'],
          }],
        }
      : {}),
  };
};
