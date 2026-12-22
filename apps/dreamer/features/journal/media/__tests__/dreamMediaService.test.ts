import { createDreamMediaResolver, getDirectDreamMediaUrl } from '../dreamMediaService';

jest.mock('@/shared/auth/guestSession', () => ({ getGuestMediaOwner: jest.fn() }));

jest.mock('@/shared/network/supabase', () => ({ supabase: { storage: { from: jest.fn() } } }));

const ref = (path: string) => `supabase-storage://dream-images/${path}`;
const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
function setup() {
  let time = 0;
  const sign = jest.fn(async (_bucket: string, paths: string[]) => ({
    data: paths.map(path => ({ path, signedUrl: `https://signed.test/${path}` })), error: null,
  }));
  const resolver = createDreamMediaResolver({ sign, now: () => time, storageOrigin: 'https://project.test' });
  resolver.setDreamMediaScope('A');
  return { resolver, sign, advance: (ms: number) => { time += ms; } };
}

describe('dream media resolver', () => {
  it('keeps authorized cache identity stable across signatures and changes it with content or account', async () => {
    const { resolver, advance } = setup();
    const dream = { imageUrl: ref('A/image.png'), thumbnailUrl: ref('A/thumb.png'), imageUpdatedAt: 1 };
    const first = await resolver.resolveDreamMedia(dream, 'A');
    advance(24 * 60 * 60 * 1000);
    const refreshed = await resolver.resolveDreamMedia(dream, 'A');
    expect(first.imageCacheKey).toBeTruthy();
    expect(refreshed.imageCacheKey).toBe(first.imageCacheKey);
    expect(first.thumbnailCacheKey).not.toBe(first.imageCacheKey);
    const changed = await resolver.resolveDreamMedia({ ...dream, imageUpdatedAt: 2 }, 'A');
    expect(changed.imageCacheKey).not.toBe(first.imageCacheKey);
    resolver.setDreamMediaScope('B');
    const denied = await resolver.resolveDreamMedia(dream, 'B');
    expect(denied.imageUrl).toBe('');
    expect(denied.imageCacheKey).toBeUndefined();
  });

  it('stores a painting that is its own thumbnail once, under the entry journal cards already filled', async () => {
    const { resolver } = setup();
    const painting = { imageUrl: ref('A/image.png'), thumbnailUrl: ref('A/image.png'), imageUpdatedAt: 1 };
    const media = await resolver.resolveDreamMedia(painting, 'A');
    expect(media.imageCacheKey).toBe(media.thumbnailCacheKey);
    // Spelled out: another spelling downloads every painting again after an update.
    expect(media.thumbnailCacheKey).toBe(JSON.stringify(
      ['dream-media-v1', 'https://project.test', 'A', 'dream-images', 'A/image.png', 'thumbnail', 1]));
    // The same painting reached without its thumbnail (a share, a letter) is the same entry.
    expect((await resolver.resolveDreamMedia({ ...painting, thumbnailUrl: undefined }, 'A')).imageCacheKey).toBe(media.imageCacheKey);
    // Painted again, even over the same file, it is another picture.
    const repainted = await resolver.resolveDreamMedia({ ...painting, imageUpdatedAt: 2 }, 'A');
    expect(repainted.imageCacheKey).not.toBe(media.imageCacheKey);
    expect(repainted.imageCacheKey).toBe(repainted.thumbnailCacheKey);
  });

  it.each([10, 100, 1000])('batches %i reference pairs with bounded cache', async count => {
    const { resolver, sign } = setup();
    const results = await Promise.all(Array.from({ length: count }, (_, i) => resolver.resolveDreamMedia({
      imageUrl: ref(`A/${i}.png`), thumbnailUrl: ref(`A/${i}-thumb.png`),
    }, 'A')));
    expect(results.every(result => result.imageStatus === 'ready' && result.thumbnailStatus === 'ready')).toBe(true);
    expect(sign).toHaveBeenCalledTimes(Math.ceil(count * 2 / 50));
    expect(sign.mock.calls.every(call => call[1].length <= 50)).toBe(true);
    expect(resolver.getDreamMediaMetrics().cacheEntries).toBe(Math.min(count * 2, 256));
  });

  it.each([10, 100, 1000])('deduplicates %i identical image/thumbnail pairs before batching', async count => {
    const { resolver, sign } = setup();
    await Promise.all(Array.from({ length: count }, (_, i) => resolver.resolveDreamMedia({
      imageUrl: ref(`A/${i}.png`), thumbnailUrl: ref(`A/${i}.png`),
    }, 'A')));
    expect(sign).toHaveBeenCalledTimes(Math.ceil(count / 50));
    expect(resolver.getDreamMediaMetrics().signedPaths).toBe(count);
  });

  it('does not start an old-account batch if scope changes in the dispatch microtask gap', async () => {
    const { resolver, sign } = setup();
    const result = resolver.resolveDreamMedia({ imageUrl: ref('A/a') }, 'A');
    // pump has reserved a batch, but its signer microtask has not run yet.
    await Promise.resolve();
    resolver.setDreamMediaScope('B');
    expect((await result).imageStatus).toBe('error');
    await flush();
    expect(sign).not.toHaveBeenCalled();
    expect(resolver.getDreamMediaMetrics().batches).toBe(0);
  });

  it('exposes only directly displayable values synchronously', () => {
    expect(getDirectDreamMediaUrl(ref('A/private'))).toBeUndefined();
    expect(getDirectDreamMediaUrl('https://cdn.test/image')).toBe('https://cdn.test/image');
    expect(getDirectDreamMediaUrl('file:///local.png')).toBe('file:///local.png');
    expect(getDirectDreamMediaUrl('bad value')).toBeUndefined();
  });

  it('rejects stale callers without switching the active account', async () => {
    const { resolver, sign } = setup();
    resolver.setDreamMediaScope('B');
    expect((await resolver.resolveDreamMedia({ imageUrl: ref('A/a') }, 'A')).imageStatus).toBe('error');
    expect(sign).not.toHaveBeenCalled();
    expect((await resolver.resolveDreamMedia({ imageUrl: ref('B/b') }, 'B')).imageStatus).toBe('ready');
    resolver.setDreamMediaScope(null);
    expect(resolver.getDreamMediaMetrics().cacheEntries).toBe(0);
  });

  it('deduplicates concurrent image/thumbnail requests and renews before expiry', async () => {
    const { resolver, sign, advance } = setup();
    const dream = { imageUrl: ref('A/a.png'), thumbnailUrl: ref('A/a.png') };
    await Promise.all([resolver.resolveDreamMedia(dream, 'A'), resolver.resolveDreamMedia(dream, 'A')]);
    expect(sign).toHaveBeenCalledTimes(1);
    expect(sign.mock.calls[0][1]).toEqual(['A/a.png']);
    await resolver.resolveDreamMedia(dream, 'A');
    expect(sign).toHaveBeenCalledTimes(1);
    advance(86_400_000 - 60_000);
    await resolver.resolveDreamMedia(dream, 'A');
    expect(sign).toHaveBeenCalledTimes(2);
  });

  it('returns the earliest private expiration, including cached resources', async () => {
    const { resolver, advance } = setup();
    const first = await resolver.resolveDreamMedia({ imageUrl: ref('A/a') }, 'A');
    expect(first.expiresAt).toBe(86_340_000);
    advance(1000);
    const mixed = await resolver.resolveDreamMedia({ imageUrl: ref('A/a'), thumbnailUrl: ref('A/b') }, 'A');
    expect(mixed.expiresAt).toBe(first.expiresAt);
    expect((await resolver.resolveDreamMedia({ imageUrl: 'https://cdn.test/a' }, 'A')).expiresAt).toBeUndefined();
  });

  it('limits in-flight batches to two', async () => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const sign = jest.fn(async (_bucket: string, paths: string[]) => {
      await gate;
      return { data: paths.map(path => ({ path, signedUrl: `https://signed.test/${path}` })), error: null };
    });
    const resolver = createDreamMediaResolver({ sign });
    resolver.setDreamMediaScope('A');
    const promises = Array.from({ length: 120 }, (_, i) => resolver.resolveDreamMedia({ imageUrl: ref(`A/${i}`) }, 'A'));
    await flush();
    expect(sign).toHaveBeenCalledTimes(2);
    expect(resolver.getDreamMediaMetrics().activeBatches).toBe(2);
    release();
    await Promise.all(promises);
    expect(sign).toHaveBeenCalledTimes(3);
  });

  it.each(['B', null])('invalidates pending responses across A → %s → A', async intermediate => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const sign = jest.fn(async (_bucket: string, paths: string[]) => {
      await gate;
      return { data: paths.map(path => ({ path, signedUrl: 'https://old.test' })), error: null };
    });
    const resolver = createDreamMediaResolver({ sign });
    resolver.setDreamMediaScope('A');
    const old = resolver.resolveDreamMedia({ imageUrl: ref('A/a') }, 'A');
    await flush();
    resolver.setDreamMediaScope(intermediate);
    resolver.setDreamMediaScope('A');
    release();
    expect((await old).imageStatus).toBe('error');
    await flush();
    expect(resolver.getDreamMediaMetrics().cacheEntries).toBe(0);
  });

  it('handles partial failures without discarding successful image', async () => {
    const resolver = createDreamMediaResolver({ sign: async () => ({ data: [
      { path: 'A/a', signedUrl: 'https://signed.test/a' }, { path: 'A/b', error: 'missing' },
    ], error: null }) });
    resolver.setDreamMediaScope('A');
    expect(await resolver.resolveDreamMedia({ imageUrl: ref('A/a'), thumbnailUrl: ref('A/b') }, 'A')).toMatchObject({
      imageUrl: 'https://signed.test/a', thumbnailUrl: undefined, imageStatus: 'ready', thumbnailStatus: 'error',
    });
  });

  it('retries batch failures and never exposes private references', async () => {
    const { resolver, sign } = setup();
    sign.mockRejectedValueOnce(new Error('network'));
    expect((await resolver.resolveDreamMedia({ imageUrl: ref('A/a') }, 'A')).imageUrl).toBe('');
    expect((await resolver.resolveDreamMedia({ imageUrl: ref('A/a') }, 'A')).imageStatus).toBe('ready');
  });

  it('keeps external/local URLs, re-signs own URLs and rejects malformed/wrong-owner refs', async () => {
    const { resolver, sign } = setup();
    for (const imageUrl of ['https://cdn.test/a', 'file:///image.png', 'data:image/png;base64,AA']) {
      expect((await resolver.resolveDreamMedia({ imageUrl }, 'A')).imageUrl).toBe(imageUrl);
    }
    for (const imageUrl of [ref('A/%ZZ'), ref('B/a'), ref('A/../a'), 'supabase-storage://other/A/a']) {
      expect((await resolver.resolveDreamMedia({ imageUrl }, 'A')).imageStatus).toBe('error');
    }
    expect(sign).not.toHaveBeenCalled();
    await resolver.resolveDreamMedia({ imageUrl: 'https://project.test/storage/v1/object/sign/dream-images/A/a?token=expired' }, 'A');
    expect(sign.mock.calls[0][1]).toEqual(['A/a']);
  });

  it('reads a picture made as a guest from the account folder the server copied it into', async () => {
    const { resolver, sign } = setup();
    // The dream kept its guest path through sign-up; the account cannot sign that folder.
    const guestSigned = 'https://project.test/storage/v1/object/sign/dream-images/guest_device/dream.webp?token=old';
    for (const imageUrl of [ref('guest_device/dream.webp'), guestSigned]) {
      const media = await resolver.resolveDreamMedia({ imageUrl }, 'A');
      expect(media.imageUrl).toBe('https://signed.test/A/dream.webp');
    }
    expect(sign.mock.calls.flatMap(call => call[1])).toEqual(['A/dream.webp']);
    // Another account's folder is never reachable this way.
    expect((await resolver.resolveDreamMedia({ imageUrl: ref('B/dream.webp') }, 'A')).imageStatus).toBe('error');
    expect((await resolver.resolveDreamMedia({ imageUrl: ref('guest_device') }, 'A')).imageStatus).toBe('error');
  });

  it.each(['imageUpdatedAt', 'analysisRequestId', 'analyzedAt'] as const)('invalidates an in-flight same-path replacement using %s', async marker => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    let calls = 0;
    const resolver = createDreamMediaResolver({ sign: async (_bucket, paths) => {
      const attempt = ++calls;
      if (attempt === 1) await gate;
      return { data: paths.map(path => ({ path, signedUrl: `https://signed.test/v${attempt}` })), error: null };
    } });
    resolver.setDreamMediaScope('A');
    const old = resolver.resolveDreamMedia({ imageUrl: ref('A/a'), [marker]: marker === 'analysisRequestId' ? 'request-1' : 1 }, 'A');
    await flush();
    const fresh = await resolver.resolveDreamMedia({ imageUrl: ref('A/a'), [marker]: marker === 'analysisRequestId' ? 'request-2' : 2 }, 'A');
    release();
    expect((await old).imageStatus).toBe('error');
    expect(fresh.imageUrl).toBe('https://signed.test/v2');
    expect((await resolver.resolveDreamMedia({ imageUrl: ref('A/a'), [marker]: marker === 'analysisRequestId' ? 'request-2' : 2 }, 'A')).imageUrl).toBe(fresh.imageUrl);
  });

  it('evicts least recently used entries and explicitly invalidates values', async () => {
    const { resolver, sign } = setup();
    await Promise.all(Array.from({ length: 256 }, (_, i) => resolver.resolveDreamMedia({ imageUrl: ref(`A/${i}`) }, 'A')));
    await resolver.resolveDreamMedia({ imageUrl: ref('A/0') }, 'A');
    await resolver.resolveDreamMedia({ imageUrl: ref('A/256') }, 'A');
    sign.mockClear();
    await resolver.resolveDreamMedia({ imageUrl: ref('A/0') }, 'A');
    expect(sign).not.toHaveBeenCalled();
    await resolver.resolveDreamMedia({ imageUrl: ref('A/1') }, 'A');
    expect(sign).toHaveBeenCalledTimes(1);
    resolver.invalidateDreamMedia(ref('A/0'));
    await resolver.resolveDreamMedia({ imageUrl: ref('A/0') }, 'A');
    expect(sign).toHaveBeenCalledTimes(2);
    resolver.invalidateDreamMedia();
    expect(resolver.getDreamMediaMetrics().cacheEntries).toBe(0);
  });
});


describe('guest signed media', () => {
  const signed = (owner: string, exp = 3600, tokenPath = `${owner}/image.png`) => {
    const token = `header.${btoa(JSON.stringify({ exp, url: `dream-images/${tokenPath}` }))}.signature`;
    return `https://project.test/storage/v1/object/sign/dream-images/${owner}/image.png?token=${token}`;
  };
  it.each([false, true])('cacheOnly=%s preserves unexpired locally owned guest media without anonymous signing, then expires', async cacheOnly => {
    let now = 0;
    const sign = jest.fn();
    const resolver = createDreamMediaResolver({ sign, now: () => now, storageOrigin: 'https://project.test', guestOwner: async () => 'guest_device' });
    const imageUrl = signed('guest_device');
    expect(await resolver.resolveDreamMedia({ imageUrl }, null, { cacheOnly })).toMatchObject({ imageUrl, imageStatus: 'ready', expiresAt: 3540000 });
    now = 3540000;
    expect((await resolver.resolveDreamMedia({ imageUrl }, null, { cacheOnly })).imageStatus).toBe('error');
    expect(sign).not.toHaveBeenCalled();
  });
  it.each([false, true])('cacheOnly=%s rejects other guests, path-token mismatch and unsigned references', async cacheOnly => {
    const resolver = createDreamMediaResolver({ sign: jest.fn(), now: () => 0, storageOrigin: 'https://project.test', guestOwner: async () => 'guest_device' });
    for (const imageUrl of [signed('guest_other'), signed('guest_device', 3600, 'guest_other/image.png'), ref('guest_device/image.png')]) {
      expect((await resolver.resolveDreamMedia({ imageUrl }, null, { cacheOnly })).imageStatus).toBe('error');
    }
  });
  it('discards local ownership resolution after account change', async () => {
    let finish!: (value: string) => void;
    const resolver = createDreamMediaResolver({ sign: jest.fn(), now: () => 0, storageOrigin: 'https://project.test', guestOwner: () => new Promise(resolve => { finish = resolve; }) });
    const request = resolver.resolveDreamMedia({ imageUrl: signed('guest_device') }, null);
    resolver.setDreamMediaScope('A');
    finish('guest_device');
    expect((await request).imageStatus).toBe('error');
  });
});

it('cache-only reads enforce owner, version and expiration without requests', async () => {
  const { resolver, sign, advance } = setup();
  const dream = { imageUrl: ref('A/offline'), imageUpdatedAt: 1 };
  await resolver.resolveDreamMedia(dream, 'A');
  expect((await resolver.resolveDreamMedia(dream, 'A', { cacheOnly: true })).imageStatus).toBe('ready');
  expect((await resolver.resolveDreamMedia({ ...dream, imageUpdatedAt: 2 }, 'A', { cacheOnly: true })).imageStatus).toBe('error');
  expect((await resolver.resolveDreamMedia({ imageUrl: ref('A/missing') }, 'A', { cacheOnly: true })).imageStatus).toBe('error');
  expect((await resolver.resolveDreamMedia(dream, 'B', { cacheOnly: true })).imageStatus).toBe('error');
  advance(86_340_000);
  expect((await resolver.resolveDreamMedia(dream, 'A', { cacheOnly: true })).imageStatus).toBe('error');
  resolver.setDreamMediaScope('B');
  expect((await resolver.resolveDreamMedia(dream, 'A', { cacheOnly: true })).imageStatus).toBe('error');
  expect((await resolver.resolveDreamMedia(dream, 'B', { cacheOnly: true })).imageStatus).toBe('error');
  expect(sign).toHaveBeenCalledTimes(1);
});
it('cache-only guest misses read only existing local identity without signing', async () => {
  const sign = jest.fn(); const guestOwner = jest.fn(async () => null);
  const resolver = createDreamMediaResolver({ sign, guestOwner });
  expect((await resolver.resolveDreamMedia({ imageUrl: ref('guest/image') }, null, { cacheOnly: true })).imageStatus).toBe('error');
  expect(sign).not.toHaveBeenCalled();
  expect(guestOwner).toHaveBeenCalledTimes(1);
});
