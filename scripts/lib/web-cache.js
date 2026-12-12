'use strict';

// This plugin sees the static precache only. Use a distinct representation
// in Cache Storage and restore the original script MIME type on every read.
// Streaming keeps the full decoded entry out of the worker's JS heap.
const scriptCompression = {
  async cacheWillUpdate({ request, response }) {
    if (response.status !== 200) return null;
    if (!new URL(request.url).pathname.endsWith('.js')) return response;
    const type = response.headers.get('content-type');
    if (!type || !/^(?:text|application)\/(?:x-)?(?:java|ecma)script\b/i.test(type)) return null;
    if (!response.body || typeof CompressionStream === 'undefined' || typeof DecompressionStream === 'undefined') {
      return response;
    }
    const headers = new Headers(response.headers);
    // Fetch has already decoded the HTTP content encoding.
    headers.delete('content-encoding');
    headers.delete('content-length');
    headers.set('x-noctalia-script', type);
    headers.set('content-type', 'application/gzip');
    return new Response(response.body.pipeThrough(new CompressionStream('gzip')), { headers });
  },

  async cachedResponseWillBeUsed({ cachedResponse }) {
    const type = cachedResponse?.headers.get('x-noctalia-script');
    if (!type) return cachedResponse;
    if (!cachedResponse.body || typeof DecompressionStream === 'undefined') return;
    const headers = new Headers(cachedResponse.headers);
    headers.delete('x-noctalia-script');
    headers.set('content-type', type);
    return new Response(cachedResponse.body.pipeThrough(new DecompressionStream('gzip')), { headers });
  },
};

// Only cache immutable public assets requested by visitors. Avoid keeping
// private API responses or an HTML fallback for a missing reading.
const visited = [
  {
    cacheName: 'symbol-readings', maxEntries: 240,
    path: /^\/symbol-readings\/[a-f0-9]{16}\/[a-z]{2}\/[a-z0-9-]+\.json$/,
  },
  {
    cacheName: 'dreamer-assets', maxEntries: 160,
    path: /^\/(?:_expo\/static|assets)\/.+[.-][a-f0-9]{32}(?:@[1-9][0-9]*x)?\.(?:js|css|webp|woff2|ttf|txt|svg|png)$/,
  },
];

const publicFile = {
  async cacheWillUpdate({ response }) {
    const type = response.headers.get('content-type') ?? '';
    return response.status === 200 && !/^text\/html\b/i.test(type) ? response : null;
  },
};

module.exports = { scriptCompression, visited, publicFile };
