/** @jest-environment node */
// Failure model: a cold start re-signed every private image (one storage request per
// 50 paths, images blank until it returned) although expo-image already held the bytes
// on disk under the same account-scoped key. The E2E web journeys cannot see the native
// disk cache, so this counts storage requests directly.
const mockSign = jest.fn();
const mockCachePath = jest.fn();

process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://project.supabase.co';
jest.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { extra: {} } } }));
jest.mock('expo-image', () => ({ Image: { getCachePathAsync: (key: string) => mockCachePath(key) } }));
jest.mock('@/shared/auth/guestSession', () => ({ getGuestMediaOwner: async () => 'guest_device' }));
jest.mock('@/shared/network/supabase', () => ({
  supabase: { storage: { from: () => ({ createSignedUrls: (paths: string[], ttl: number) => mockSign(paths, ttl) }) } },
}));

const { resolveWithDiskCache } = require('@/apps/dreamer/features/journal/media/diskCache');
const { thumbnailFailures } = require('@/apps/dreamer/features/journal/media/thumbnailFailureCache');
const { resolveDreamMedia, setDreamMediaScope, invalidateDreamMedia } = require('@/apps/dreamer/features/journal/media/dreamMediaService');

const dreams = Array.from({ length: 20 }, (_, index) => ({
  imageUrl: `supabase-storage://dream-images/user-1/dream-${index}.png`,
  thumbnailUrl: `supabase-storage://dream-images/user-1/dream-${index}-thumb.png`,
  analyzedAt: 1_000 + index,
}));
// What the server writes for a generated painting: one file for the card and the page.
const painting = {
  imageUrl: 'supabase-storage://dream-images/user-1/painting.png',
  thumbnailUrl: 'supabase-storage://dream-images/user-1/painting.png',
  imageUpdatedAt: 7,
};
const entryOf = (path: string, entry: 'thumbnail' | 'original', version: number, account = 'user-1') =>
  JSON.stringify(['dream-media-v1', 'https://project.supabase.co', account, 'dream-images', path, entry, version]);
const holdOnDisk = (...entries: string[]) => mockCachePath.mockImplementation(
  async (key: string) => entries.includes(key) ? `/cache/${entries.indexOf(key)}` : null);
const signedPaths = () => mockSign.mock.calls.reduce((total, [paths]) => total + paths.length, 0);

beforeEach(() => {
  setDreamMediaScope(null);
  setDreamMediaScope('user-1');
  invalidateDreamMedia();
  mockSign.mockReset().mockImplementation(async (paths: string[]) => ({
    data: paths.map(path => ({ path, signedUrl: `https://project.supabase.co/storage/v1/object/sign/dream-images/${path}?token=t` })),
    error: null,
  }));
  mockCachePath.mockReset().mockResolvedValue(null);
});

it('signs every image on a cold start when nothing is on disk', async () => {
  const results = await Promise.all(dreams.map(dream => resolveWithDiskCache(dream, 'user-1', false)));
  expect(mockSign).toHaveBeenCalledTimes(1);
  expect(signedPaths()).toBe(40);
  expect(results.every((media: { imageUrl: string }) => media.imageUrl.startsWith('https://'))).toBe(true);
});

// The native image-cache and private signing path are not observable in the web
// journeys. Count authorized paths here; image loading/fallback stays an E2E check.
it('warms twenty thumbnails without signing twenty unused originals', async () => {
  const results = await Promise.all(dreams.map(dream => resolveWithDiskCache(dream, 'user-1', false, { variant: 'thumbnail' })));
  expect(mockSign).toHaveBeenCalledTimes(1);
  expect(signedPaths()).toBe(20);
  expect(mockSign.mock.calls[0][0].every((path: string) => path.endsWith('-thumb.png'))).toBe(true);
  expect(results.every((media: { thumbnailUrl?: string }) => media.thumbnailUrl?.startsWith('https://'))).toBe(true);
});

it('warms a cached thumbnail without requesting its uncached original', async () => {
  const signed = await resolveDreamMedia(dreams[0], 'user-1');
  invalidateDreamMedia();
  mockSign.mockClear();
  mockCachePath.mockImplementation(async (key: string) => key === signed.thumbnailCacheKey ? '/cache/thumb' : null);

  const media = await resolveWithDiskCache(dreams[0], 'user-1', false, { variant: 'thumbnail' });
  expect(mockSign).not.toHaveBeenCalled();
  expect(media).toMatchObject({ thumbnailUrl: 'file:///cache/thumb', thumbnailCacheKey: signed.thumbnailCacheKey });
});

it('keeps the original available for warm-up when no thumbnail exists', async () => {
  const media = await resolveWithDiskCache({ ...dreams[0], thumbnailUrl: '' }, 'user-1', false, { variant: 'thumbnail' });
  expect(mockSign).toHaveBeenCalledWith(['user-1/dream-0.png'], expect.any(Number));
  expect(media.imageUrl).toMatch(/^https:\/\//);
});

it('shows images already on disk without any storage request, under the keys signing writes', async () => {
  const signed = await resolveDreamMedia(dreams[0], 'user-1');
  const onDisk = new Set([signed.imageCacheKey, signed.thumbnailCacheKey]);
  for (const dream of dreams.slice(1)) {
    const media = await resolveDreamMedia(dream, 'user-1');
    onDisk.add(media.imageCacheKey);
    onDisk.add(media.thumbnailCacheKey);
  }
  // A new launch: the signed URLs lived in memory only, the image bytes stayed on disk.
  invalidateDreamMedia();
  mockSign.mockClear();
  mockCachePath.mockImplementation(async (key: string) => onDisk.has(key) ? `/cache/${onDisk.size}-${key.length}` : null);

  const results = await Promise.all(dreams.map(dream => resolveWithDiskCache(dream, 'user-1', false)));
  expect(mockSign).not.toHaveBeenCalled();
  expect(results[0]).toMatchObject({
    imageUrl: expect.stringMatching(/^file:\/\/\/cache\//), imageCacheKey: signed.imageCacheKey, imageStatus: 'ready',
    thumbnailCacheKey: signed.thumbnailCacheKey, thumbnailStatus: 'ready',
  });
});

it('signs only the variant missing from disk', async () => {
  const signed = await resolveDreamMedia(dreams[0], 'user-1');
  invalidateDreamMedia();
  mockSign.mockClear();
  mockCachePath.mockImplementation(async (key: string) => key === signed.thumbnailCacheKey ? '/cache/thumb' : null);

  const media = await resolveWithDiskCache(dreams[0], 'user-1', false);
  expect(mockSign).toHaveBeenCalledWith(['user-1/dream-0.png'], expect.any(Number));
  expect(media).toMatchObject({ thumbnailUrl: 'file:///cache/thumb', imageStatus: 'ready', imageCacheKey: signed.imageCacheKey });
  expect(media.imageUrl).toMatch(/^https:\/\//);
});

it('never reads another account object or a changed image from disk', async () => {
  mockCachePath.mockResolvedValue('/cache/any');
  const foreign = await resolveWithDiskCache({ ...dreams[0], imageUrl: 'supabase-storage://dream-images/user-2/dream.png', thumbnailUrl: '' }, 'user-1', false);
  expect(foreign.imageUrl).toBe('');
  expect(foreign.imageStatus).toBe('error');
  expect(mockCachePath).not.toHaveBeenCalled();
  const unversioned = await resolveWithDiskCache({ imageUrl: dreams[0].imageUrl }, 'user-1', false);
  expect(unversioned.imageUrl).toMatch(/^https:\/\//);
  expect(mockCachePath).not.toHaveBeenCalled();
});

it('opens offline a dream whose painting only its journal card has loaded', async () => {
  const card = await resolveDreamMedia({ ...painting, imageUrl: '' }, 'user-1');
  invalidateDreamMedia();
  mockSign.mockClear();
  holdOnDisk(card.thumbnailCacheKey);

  const page = await resolveWithDiskCache(painting, 'user-1', true);
  expect(page).toMatchObject({
    imageUrl: 'file:///cache/0', imageStatus: 'ready', imageCacheKey: card.thumbnailCacheKey,
    thumbnailUrl: 'file:///cache/0', thumbnailStatus: 'ready',
  });
  expect(mockSign).not.toHaveBeenCalled();
  expect(mockCachePath).toHaveBeenCalledTimes(1);
});

it.each([
  ['page', undefined, 'imageUrl', 'imageCacheKey'],
  ['card', { variant: 'thumbnail' }, 'thumbnailUrl', 'thumbnailCacheKey'],
] as const)('shows on the %s a painting only the page had stored before the update', async (_reader, options, url, key) => {
  const former = entryOf('user-1/painting.png', 'original', 7);
  holdOnDisk(former);
  const media = await resolveWithDiskCache(painting, 'user-1', false, options);
  expect(media).toMatchObject({ [url]: 'file:///cache/0', [key]: former });
  expect(mockSign).not.toHaveBeenCalled();
});

it('downloads a painting made again instead of showing the one it replaces', async () => {
  holdOnDisk(entryOf('user-1/painting.png', 'thumbnail', 7), entryOf('user-1/painting.png', 'original', 7));
  const media = await resolveWithDiskCache({ ...painting, imageUpdatedAt: 8 }, 'user-1', false);
  expect(media.imageUrl).toMatch(/^https:\/\//);
  expect(signedPaths()).toBe(1);
});

it('fetches anew a stored file that just failed to load, and still offers it offline', async () => {
  const entry = entryOf('user-1/painting.png', 'thumbnail', 7);
  holdOnDisk(entry);
  thumbnailFailures.record('user-1', entry);
  expect((await resolveWithDiskCache(painting, 'user-1', true)).imageUrl).toBe('file:///cache/0');
  const media = await resolveWithDiskCache(painting, 'user-1', false);
  expect(media.imageUrl).toMatch(/^https:\/\//);
  // Under the same entry, which the new download replaces.
  expect(media.imageCacheKey).toBe(entry);
});

it('finds offline the painting of a dream saved as a guest, once it belongs to the account', async () => {
  holdOnDisk(entryOf('guest_device/painting.png', 'thumbnail', 7));
  const guestPath = 'supabase-storage://dream-images/guest_device/painting.png';
  const media = await resolveWithDiskCache({ ...painting, imageUrl: guestPath, thumbnailUrl: guestPath }, 'user-1', true);
  expect(media).toMatchObject({ imageUrl: 'file:///cache/0', imageStatus: 'ready' });
});

it('shows a guest the painting only the page had stored before the update, while its link is valid', async () => {
  setDreamMediaScope(null);
  const path = 'guest_device/painting.png';
  const linkUntil = (exp: number) => 'https://project.supabase.co/storage/v1/object/sign/dream-images/' + path
    + `?token=x.${btoa(JSON.stringify({ exp, url: `dream-images/${path}` }))}.x`;
  const valid = linkUntil(Date.now() / 1000 + 3600);
  const former = entryOf(path, 'original', 7, 'guest');
  const open = (imageUrl: string) => resolveWithDiskCache({ imageUrl, thumbnailUrl: imageUrl, imageUpdatedAt: 7 }, null, true);

  holdOnDisk(former);
  expect(await open(valid)).toMatchObject({ imageUrl: valid, imageStatus: 'ready', imageCacheKey: former });
  expect(await open(linkUntil(0))).toMatchObject({ imageUrl: '', imageStatus: 'error' });
  // Once the card's entry is there too, everyone reads that one.
  const entry = entryOf(path, 'thumbnail', 7, 'guest');
  holdOnDisk(entry, former);
  expect(await open(valid)).toMatchObject({ imageCacheKey: entry, thumbnailCacheKey: entry });
});
