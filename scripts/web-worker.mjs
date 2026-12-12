import { clientsClaim } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import { addPlugins, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import cache from './lib/web-cache.js';

self.skipWaiting();
clientsClaim();
addPlugins([cache.scriptCompression]);
precacheAndRoute(self.__WB_MANIFEST);
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html')));

for (const { path, cacheName, maxEntries } of cache.visited) {
  registerRoute(
    ({ sameOrigin, url }) => sameOrigin && !url.search && path.test(url.pathname),
    new CacheFirst({ cacheName, plugins: [cache.publicFile, new ExpirationPlugin({ maxEntries })] }),
  );
}
