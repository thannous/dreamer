const fs = require('node:fs');
const { startupCachePatterns } = require('./scripts/export-web');

// Only the split Dreamer export has this HTML and asset layout.
const dreamer = fs.existsSync('dist/symbol-readings');
const hashed = /[.-][a-f0-9]{32}\./;

module.exports = {
  globDirectory: 'dist',
  globPatterns: dreamer ? startupCachePatterns(fs.readFileSync('dist/index.html', 'utf8')) : [
    '**/*.{js,css,html,png,svg,ico,json,txt,webp,woff2,woff}'
  ],
  globIgnores: ['symbol-readings/**'],
  // The shared entry chunk is larger than Workbox's 2 MiB default. Only
  // selected boot assets are eligible, including when a web store is enabled.
  ...(dreamer && { maximumFileSizeToCacheInBytes: 8 * 1024 * 1024, dontCacheBustURLsMatching: hashed }),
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
    ...(dreamer ? [{
      // Route chunks and illustrations are immutable and requested on demand.
      urlPattern: ({ sameOrigin, url }) => sameOrigin &&
        /^\/(?:_expo\/static|assets)\/.+[.-][a-f0-9]{32}\.(?:js|css|webp|woff2|ttf|txt|svg|png)$/.test(url.pathname),
      handler: 'CacheFirst',
      options: {
        cacheName: 'dreamer-assets',
        expiration: { maxEntries: 160 },
        cacheableResponse: { statuses: [200] }
      }
    }] : []),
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
