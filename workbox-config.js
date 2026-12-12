module.exports = {
  globDirectory: 'dist',
  globPatterns: [
    '**/*.{js,css,html,png,svg,ico,json,txt,webp,woff2,woff}'
  ],
  globIgnores: ['symbol-readings/**'],
  swDest: 'dist/sw.js',
  clientsClaim: true,
  skipWaiting: true,
  navigateFallback: '/index.html',
  runtimeCaching: [
    {
      // Only cache visited readings. The path changes when the dictionary changes.
      urlPattern: /\/symbol-readings\/[a-f0-9]{16}\/[a-z]{2}\/[a-z0-9-]+\.json$/,
      handler: 'CacheFirst',
      options: {
        cacheName: 'symbol-readings',
        expiration: { maxEntries: 240 },
        cacheableResponse: { statuses: [200] }
      }
    },
    {
      urlPattern: /^https?:\/\/.*/i,
      handler: 'NetworkFirst',
      options: {
        cacheName: 'http-cache',
        networkTimeoutSeconds: 10,
        expiration: {
          maxEntries: 200,
          maxAgeSeconds: 24 * 60 * 60
        },
        cacheableResponse: {
          statuses: [0, 200]
        }
      }
    }
  ]
};
