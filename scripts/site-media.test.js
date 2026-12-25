const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { inventory, entriesDigest, readMedia, hydrate, verifyLocal, mediaCacheDir, sha256, localPath, cdnRedirect, publishedMediaPaths, mediaUrl, rewriteMediaReferences, rewriteWebMedia, mediaCorsHtml } = require('./lib/site-media');
const { detach, verifyRemote } = require('./site-media');
const { createDeployStaging } = require('./lib/docs-deploy-staging');

// Browser journeys prove decoded paintings and effects. They cannot prove a failed
// restore preserves an artist's local edit, reject path traversal, or protect Git's index.
describe('media preservation and recovery', () => {
  let root;
  const original = Buffer.from('original image bytes');
  const relative = 'img/symbols/gift.webp';
  function setup({ delivery = 'local', publicOrigin = 'https://media.example.com' } = {}) {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'site-media-'));
    fs.mkdirSync(path.join(root, 'docs-src/config'), { recursive: true });
    fs.mkdirSync(path.join(root, 'docs-src/static/img/symbols'), { recursive: true });
    fs.writeFileSync(localPath(root, relative), original);
    fs.writeFileSync(path.join(root, 'docs-src/config/site-media.json'), JSON.stringify(inventory(root)));
    fs.writeFileSync(path.join(root, 'docs-src/config/site-media-storage.json'), JSON.stringify({ schema: 1, delivery, publicOrigin }));
    fs.writeFileSync(path.join(root, '.gitignore'), '.cache/\n');
  }
  const response = data => ({ ok: true, status: 200,
    headers: new Map([['content-type', 'image/webp'], ['content-length', String(data.length)]]),
    body: (async function* () { yield data; })() });
  afterEach(() => { if (root) fs.rmSync(root, { recursive: true, force: true }); });


  it('delivers only known site images directly, preserving external URLs, inline fallbacks, queries and source paths', () => {
    setup({ delivery: 'cdn' });
    const media = readMedia(root);
    const cdn = mediaUrl(media, '/' + relative);
    const input = `<picture><source srcset="/${relative} 480w"><img src="data:image/gif;base64,AA=="></picture>
      <link as="image" href="/${relative}?v=1"><meta property="og:image" content="https://noctalia.app/${relative}">
      <div data-textures="{&quot;src&quot;:&quot;/${relative}&quot;}"></div>
      <script type="application/ld+json">{"image":"https://noctalia.app/${relative}"}</script>
      <a href="https://elsewhere.example/${relative}">external</a><img src="/img/missing.webp">`;
    const output = rewriteMediaReferences(input, media);
    expect(output.match(new RegExp(cdn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'))).toHaveLength(5);
    expect(output).toContain(cdn + '?v=1');
    expect(output).toContain('data:image/gif;base64,AA==');
    expect(output).toContain('https://elsewhere.example/' + relative);
    expect(output).toContain('/img/missing.webp');
    for (const untouched of [
      `https://foreign.example/?url=/${relative}`,
      `https://foreign.example/#/${relative}`,
      `/${relative}%2Fother`,
      `/${relative};other`,
    ]) expect(rewriteMediaReferences(`<a href="${untouched}">keep</a>`, media)).toBe(`<a href="${untouched}">keep</a>`);
    expect(rewriteMediaReferences(output, media)).toBe(output);
    expect(rewriteMediaReferences(`url('../../${relative}')`, media, 'https://noctalia.app/fr/blog/article.html')).toBe(`url('${cdn}')`);
    expect(rewriteMediaReferences(input, { ...media, config: { ...media.config, delivery: 'local' } })).toBe(input);
  });

  it('rewrites published HTML, CSS and sitemap while preserving the native atlas and original bytes', async () => {
    setup({ delivery: 'cdn' });
    await verifyRemote(root, { fetcher: async () => response(original) });
    const docs = path.join(root, 'docs');
    fs.mkdirSync(path.join(docs, 'content/symbols'), { recursive: true });
    const native = JSON.stringify({ base: '/img/symbols', file: 'gift.webp' });
    fs.writeFileSync(path.join(docs, 'content/symbols/atlas-v1.json'), native);
    fs.writeFileSync(path.join(docs, 'index.html'), `<img src="/${relative}">`);
    fs.writeFileSync(path.join(docs, 'styles.css'), `body{background:url('/${relative}')}`);
    fs.writeFileSync(path.join(docs, 'sitemap.xml'), `<image:loc>https://noctalia.app/${relative}</image:loc>`);
    rewriteWebMedia(root, docs);
    const cdn = mediaUrl(readMedia(root), '/' + relative);
    expect(fs.readFileSync(path.join(docs, 'index.html'), 'utf8')).toBe(`<img crossorigin="anonymous" src="${cdn}">`);
    expect(fs.readFileSync(path.join(docs, 'styles.css'), 'utf8')).toContain(cdn);
    expect(fs.readFileSync(path.join(docs, 'sitemap.xml'), 'utf8')).toContain(cdn);
    expect(fs.readFileSync(path.join(docs, 'content/symbols/atlas-v1.json'), 'utf8')).toBe(native);
    expect(fs.readFileSync(localPath(root, relative))).toEqual(original);
  });

  it('matches preload credentials to the consumer and opens the image connection once', () => {
    const origin = 'https://media.example.com';
    const background = '<link rel="preload" href="/img/hero/photo.webp" as="image" data-css-background>';
    const html = `<head><meta charset="UTF-8">${background}<link href="/${relative}" as="image"></head><img src="/${relative}">`;
    const output = mediaCorsHtml(html, origin);
    expect(output).toContain(background);
    expect(output).toContain(`<link crossorigin="anonymous" href="/${relative}" as="image">`);
    expect(output).toContain(`<img crossorigin="anonymous" src="/${relative}">`);
    expect(output).toContain(`<link rel="preconnect" href="${origin}" crossorigin>`);
    expect(mediaCorsHtml(output, origin)).toBe(output);
    expect(mediaCorsHtml('<meta charset="UTF-8">' + background, origin)).not.toContain('preconnect');
  });

  it('restores a missing image byte-for-byte, then reuses it offline', async () => {
    setup();
    fs.unlinkSync(localPath(root, relative));
    const fetcher = jest.fn(async () => response(original));
    await hydrate(root, { fetcher, log: () => {} });
    expect(fs.readFileSync(localPath(root, relative))).toEqual(original);
    const offline = jest.fn(() => { throw new Error('offline'); });
    await hydrate(root, { fetcher: offline, log: () => {} });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(offline).not.toHaveBeenCalled();
  });

  it('keeps verified downloads in the verify cache, so the next fresh copy restores them offline', async () => {
    setup();
    const cacheDir = path.join(root, 'verify-cache', 'site-media');
    fs.unlinkSync(localPath(root, relative));
    const fetcher = jest.fn(async () => response(original));
    const lines = [];
    await hydrate(root, { fetcher, log: line => lines.push(line), cacheDir });
    expect(fs.readFileSync(path.join(cacheDir, sha256(original)))).toEqual(original);
    expect(lines).toEqual(['[site-media] 1 checked, 1 restored without re-encoding (0 from the verify cache).']);

    fs.unlinkSync(localPath(root, relative));
    const offline = jest.fn(() => { throw new Error('offline'); });
    await hydrate(root, { fetcher: offline, log: line => lines.push(line), cacheDir });
    expect(offline).not.toHaveBeenCalled();
    expect(fs.readFileSync(localPath(root, relative))).toEqual(original);
    expect(lines[1]).toBe('[site-media] 1 checked, 1 restored without re-encoding (1 from the verify cache).');
    // Two names for the same bytes, never one shared file a later edit could reach.
    expect(fs.statSync(localPath(root, relative)).ino).not.toBe(fs.statSync(path.join(cacheDir, sha256(original))).ino);
    expect(fs.readdirSync(path.dirname(localPath(root, relative)))).toEqual(['gift.webp']);
  });

  it('seeds a fresh verification from the primary checkout only for the exact manifest bytes', async () => {
    setup();
    const primary = path.join(root, 'primary');
    const cacheDir = mediaCacheDir({ VERIFY_LOCAL_COMMON_DIR: path.join(primary, '.git') });
    const input = path.join(primary, 'docs-src/static', relative);
    const output = localPath(root, relative);
    fs.mkdirSync(path.dirname(input), { recursive: true });
    fs.writeFileSync(input, original);
    fs.unlinkSync(output);
    const fetcher = jest.fn(async () => response(original));
    await hydrate(root, { fetcher, log: () => {}, cacheDir });
    expect(fetcher).not.toHaveBeenCalled();
    expect(fs.readFileSync(output)).toEqual(original);
    expect(fs.statSync(output).ino).not.toBe(fs.statSync(input).ino);
    fs.writeFileSync(output, 'edit in verification');
    expect(fs.readFileSync(input)).toEqual(original);

    fs.unlinkSync(output);
    const edited = Buffer.from('corrupted same size!');
    fs.writeFileSync(input, edited);
    await hydrate(root, { fetcher, log: () => {}, cacheDir });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fs.readFileSync(output)).toEqual(original);
    expect(fs.readFileSync(input)).toEqual(edited);
    fs.writeFileSync(output, edited);
    expect(fs.readFileSync(path.join(cacheDir, sha256(original)))).toEqual(original);
  });

  it('downloads again over a corrupt cache entry, and drops bytes the manifest no longer names', async () => {
    setup();
    const cacheDir = path.join(root, 'verify-cache', 'site-media');
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(path.join(cacheDir, sha256(original)), 'corrupted same size!');
    const stale = path.join(cacheDir, sha256(Buffer.from('an older painting')));
    fs.writeFileSync(stale, 'an older painting');
    fs.unlinkSync(localPath(root, relative));
    const fetcher = jest.fn(async () => response(original));
    await hydrate(root, { fetcher, log: () => {}, cacheDir });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fs.readFileSync(localPath(root, relative))).toEqual(original);
    expect(fs.readFileSync(path.join(cacheDir, sha256(original)))).toEqual(original);
    expect(fs.existsSync(stale)).toBe(false);
  });

  it('uses the verify cache only inside a verify run, in its shared git directory', () => {
    expect(mediaCacheDir({})).toBeNull();
    expect(mediaCacheDir({ VERIFY_LOCAL_COMMON_DIR: '/repo/.git' })).toBe(path.join('/repo/.git', 'verify-cache', 'site-media'));
    expect(fs.readFileSync(path.join(__dirname, 'docs-build.js'), 'utf8')).toContain('await hydrate(ROOT_DIR, { cacheDir: mediaCacheDir() });');
  });

  it('rejects corrupt downloads without leaving a bogus image or success receipt', async () => {
    setup();
    fs.unlinkSync(localPath(root, relative));
    const corrupt = Buffer.from('corrupted same size!');
    await expect(hydrate(root, { fetcher: async () => response(corrupt), log: () => {} })).rejects.toThrow(/mismatch/);
    expect(fs.existsSync(localPath(root, relative))).toBe(false);
    await expect(verifyRemote(root, { fetcher: async () => response(corrupt) })).rejects.toThrow(/mismatch/);
    expect(fs.existsSync(path.join(root, 'docs-src/config/site-media-verification.json'))).toBe(false);
  });

  it('recovers a transient network interruption but fails immediately for a missing image', async () => {
    setup();
    fs.unlinkSync(localPath(root, relative));
    const fetcher = jest.fn().mockRejectedValueOnce(new TypeError('fetch failed')).mockResolvedValue(response(original));
    await hydrate(root, { fetcher, log: () => {} });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fs.readFileSync(localPath(root, relative))).toEqual(original);
    fs.unlinkSync(localPath(root, relative));
    const missing = jest.fn(async () => ({ ok: false, status: 404, headers: new Map() }));
    await expect(hydrate(root, { fetcher: missing, log: () => {} })).rejects.toThrow(`Media response invalid (404): ${relative}`);
    expect(missing).toHaveBeenCalledTimes(1);
    expect(fs.existsSync(localPath(root, relative))).toBe(false);
  });

  it('preserves a changed local painting instead of silently replacing it', async () => {
    setup();
    const edit = Buffer.from('new painting by the artist');
    fs.writeFileSync(localPath(root, relative), edit);
    const fetcher = jest.fn();
    await expect(hydrate(root, { fetcher, log: () => {} })).rejects.toThrow('Local media changed');
    expect(fetcher).not.toHaveBeenCalled();
    expect(fs.readFileSync(localPath(root, relative))).toEqual(edit);
  });

  it('reads each CDN asset once per verification and detects same-size changes on the next pass', () => {
    setup({ delivery: 'cdn' });
    const file = localPath(root, relative);
    const reads = jest.spyOn(fs, 'readFileSync');
    try {
      verifyLocal(root);
      expect(reads.mock.calls.filter(([name]) => name === file)).toHaveLength(1);
    } finally {
      reads.mockRestore();
    }
    fs.writeFileSync(file, Buffer.alloc(original.length));
    expect(() => verifyLocal(root)).toThrow(`Media missing or changed: ${relative}`);
    fs.writeFileSync(file, 'shorter');
    expect(() => verifyLocal(root)).toThrow(`Media missing or changed: ${relative}`);
    fs.unlinkSync(file);
    expect(() => verifyLocal(root)).toThrow(`Media missing or changed: ${relative}`);
  });

  it('detects an extra CDN path even when another illustration has exactly the same bytes', () => {
    setup({ delivery: 'cdn' });
    fs.writeFileSync(localPath(root, 'img/symbols/copy.webp'), original);
    expect(() => verifyLocal(root)).toThrow('Media inventory changed');
  });

  it('requires canonical CDN inventory order even when the manifest digest is internally consistent', () => {
    setup({ delivery: 'cdn' });
    fs.writeFileSync(localPath(root, 'img/symbols/copy.webp'), original);
    const manifest = inventory(root);
    manifest.files.reverse();
    manifest.release = entriesDigest(manifest.files);
    fs.writeFileSync(path.join(root, 'docs-src/config/site-media.json'), JSON.stringify(manifest));
    expect(() => verifyLocal(root)).toThrow('Media inventory changed');
  });

  it('rejects a static directory replaced by a symlink after a valid pass', async () => {
    setup({ delivery: 'cdn' });
    verifyLocal(root);
    const dir = path.join(root, 'docs-src/static');
    const moved = path.join(root, 'moved');
    fs.renameSync(dir, moved);
    fs.symlinkSync(moved, dir, process.platform === 'win32' ? 'junction' : 'dir');
    expect(() => verifyLocal(root)).toThrow('Static directory cannot use symlinks');
    await expect(hydrate(root)).rejects.toThrow('Static directory cannot use symlinks');
  });

  it('allows extra local media but still checks every named image', () => {
    setup();
    fs.writeFileSync(localPath(root, 'img/symbols/extra.webp'), original);
    verifyLocal(root);
    fs.unlinkSync(localPath(root, relative));
    expect(() => verifyLocal(root)).toThrow(`Media missing or changed: ${relative}`);
  });

  it('rejects paths outside media and production r2.dev origins', () => {
    setup();
    expect(() => localPath(root, 'img/../../.env')).toThrow('Invalid media path');
    expect(() => localPath(root, 'img/%2e%2e/secret.webp')).toThrow('Invalid media path');
    fs.writeFileSync(path.join(root, 'docs-src/config/site-media-storage.json'), JSON.stringify({ schema: 1, delivery: 'cdn', publicOrigin: 'https://test.r2.dev' }));
    expect(() => readMedia(root)).toThrow('not r2.dev');
  });

  it('requires full remote verification before index removal, preserving all local bytes and Git history', async () => {
    setup({ delivery: 'cdn' });
    const git = args => {
      const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
      if (result.status !== 0) throw new Error(result.stderr);
      return result.stdout.trim();
    };
    git(['init', '-q']);
    git(['add', '.']);
    git(['-c', 'user.name=Media Test', '-c', 'user.email=media@example.com', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture']);
    const head = git(['rev-parse', 'HEAD']);
    expect(() => detach(root)).toThrow('Full CDN verification');
    expect(git(['ls-files', 'docs-src/static/img/symbols/gift.webp'])).not.toBe('');
    await verifyRemote(root, { fetcher: async () => response(original) });
    expect(detach(root)).toEqual({ detached: 1, localFilesPreserved: true });
    expect(git(['ls-files', 'docs-src/static/img/symbols/gift.webp'])).toBe('');
    expect(fs.readFileSync(localPath(root, relative))).toEqual(original);
    expect(git(['rev-parse', 'HEAD'])).toBe(head);
  });

  it('keeps native bundled images tracked even when all site copies use the CDN', async () => {
    setup({ delivery: 'cdn' });
    const configFile = path.join(root, 'docs-src/config/site-media-storage.json');
    const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
    fs.writeFileSync(configFile, JSON.stringify({ ...config, bundledPaths: [relative] }));
    const git = args => {
      const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
      if (result.status !== 0) throw new Error(result.stderr);
      return result.stdout.trim();
    };
    git(['init', '-q']); git(['add', '.']);
    git(['-c', 'user.name=Media Test', '-c', 'user.email=media@example.com', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture']);
    await verifyRemote(root, { fetcher: async () => response(original) });
    expect(detach(root)).toEqual({ detached: 0, localFilesPreserved: true });
    expect(git(['ls-files', 'docs-src/static/' + relative])).toBe('docs-src/static/' + relative);
    expect(fs.readFileSync(localPath(root, relative))).toEqual(original);
  });

  it('stages a CDN redirect without image binaries only after full verification, preserving the built files', async () => {
    setup({ delivery: 'cdn' });
    const docsDir = path.join(root, 'docs');
    for (const dir of ['css', 'js', 'en', 'fr', 'es', 'de', 'it', 'img/symbols']) fs.mkdirSync(path.join(docsDir, dir), { recursive: true });
    for (const dir of ['css', 'js', 'en', 'fr', 'es', 'de', 'it']) fs.writeFileSync(path.join(docsDir, dir, 'index.html'), 'fixture');
    for (const name of ['index.html', 'sitemap.xml', 'robots.txt', '_headers', '_redirects', 'llms.txt']) fs.writeFileSync(path.join(docsDir, name), name === '_redirects' ? '/old /new 301\n' : 'fixture');
    fs.writeFileSync(path.join(docsDir, '_headers'), '/img/*\n  Cache-Control: public, max-age=31536000, immutable\n  X-Audit: retain\n/css/*\n  Cache-Control: public, max-age=31536000, immutable\n');
    fs.writeFileSync(path.join(docsDir, relative), original);
    expect(() => createDeployStaging({ docsDir, rootDir: root, tempRoot: path.join(root, 'refused') })).toThrow('Full CDN verification');
    await verifyRemote(root, { fetcher: async () => response(original) });
    const stage = createDeployStaging({ docsDir, rootDir: root, tempRoot: path.join(root, 'stage') });
    expect(fs.existsSync(path.join(stage.deployDir, relative))).toBe(false);
    expect(sha256(fs.readFileSync(path.join(docsDir, relative)))).toBe(sha256(original));
    expect(fs.readFileSync(path.join(stage.deployDir, '_redirects'), 'utf8')).toBe(`${cdnRedirect(readMedia(root))}\n/old /new 301\n`);
    expect(fs.readFileSync(path.join(stage.deployDir, '_headers'), 'utf8')).toContain('/img/*\n  Cache-Control: public, max-age=300, must-revalidate\n  X-Audit: retain\n/css/*\n  Cache-Control: public, max-age=31536000, immutable');
    expect(publishedMediaPaths(root, stage.deployDir).has(relative)).toBe(true);
    expect(publishedMediaPaths(root, stage.deployDir).has('img/nonexistent.webp')).toBe(false);
  });
});
