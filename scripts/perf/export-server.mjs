import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff2': 'font/woff2',
  '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wasm': 'application/wasm', '.txt': 'text/plain',
};

// Match the single-page rewrite in vercel.json. Missing versioned files must
// fail instead of returning HTML to a script, font or reading request.
export function serveExport(root, listenPort, { compress = false, onResponse } = {}) {
  const compressed = new Map();
  const server = createServer(async (request, response) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    } catch {
      response.writeHead(400).end();
      return;
    }
    let file = path.join(root, pathname);
    const inside = path.relative(root, file);
    if (inside === '..' || inside.startsWith(`..${path.sep}`) || path.isAbsolute(inside)) {
      response.writeHead(403).end();
      return;
    }
    try {
      if ((await stat(file)).isDirectory()) file = path.join(file, 'index.html');
    } catch {
      if (/^\/(?:assets|_expo\/static|symbol-readings)\//.test(pathname)) {
        response.writeHead(404).end();
        return;
      }
      file = path.join(root, 'index.html');
    }
    try {
      const ext = path.extname(file);
      const headers = { 'content-type': MIME[ext] ?? 'application/octet-stream' };
      let body = compressed.get(file) ?? await readFile(file);
      if (compress && ['.html', '.js', '.css', '.txt', '.json', '.svg'].includes(ext)) {
        if (!compressed.has(file)) {
          body = brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } });
          compressed.set(file, body);
        }
        headers['content-encoding'] = 'br';
      }
      onResponse?.(pathname, body.length);
      response.writeHead(200, headers);
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(listenPort, '127.0.0.1', () => resolve(server));
  });
}
