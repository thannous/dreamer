/* global __dirname */
module.exports = function (api) {
  const isTest = api.env('test');
  return {
    presets: ['babel-preset-expo'],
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
