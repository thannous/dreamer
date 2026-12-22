import { Image } from 'expo-image';
import { Platform } from 'react-native';

import {
  getDreamMediaCacheKeys, resolveDreamMedia, type DreamMediaInput, type DreamMediaResult,
} from '@/apps/dreamer/features/journal/media/dreamMediaService';
import { thumbnailFailures } from '@/apps/dreamer/features/journal/media/thumbnailFailureCache';

/** A picture's bytes on this device, in its entry or in the 'original' one dream pages used to fill. */
async function readDiskCache(
  key: string | undefined, userId: string | null, cacheOnly: boolean,
): Promise<{ url: string; cacheKey: string } | null> {
  if (!key || Platform.OS === 'web') return null;
  // Quotes in a path are escaped, so only the entry's name matches.
  for (const cacheKey of [key, key.replace(',"thumbnail",', ',"original",')]) {
    // A file that just failed to load is fetched anew. Offline, it is the only copy there is.
    if (!cacheOnly && thumbnailFailures.has(userId, cacheKey)) continue;
    const path = await Image.getCachePathAsync(cacheKey).catch(() => null);
    if (path) return { url: path.startsWith('file:') ? path : `file://${path}`, cacheKey };
  }
  return null;
}

/**
 * Bytes this account already has on disk are shown as they are. Only the variants
 * missing from the device ask the server for a signed URL.
 */
export async function resolveWithDiskCache(
  media: DreamMediaInput,
  userId: string | null,
  cacheOnly: boolean,
  options?: { variant: 'thumbnail' },
): Promise<DreamMediaResult> {
  // List warm-up needs one variant. Do not sign/read the original just because
  // it belongs to the same dream; mounted cards retain their normal fallback.
  if (options?.variant === 'thumbnail' && media.thumbnailUrl?.trim()) {
    media = { ...media, imageUrl: '' };
  }
  const keys = getDreamMediaCacheKeys(media, userId);
  const imageRead = readDiskCache(keys.imageCacheKey, userId, cacheOnly);
  // A painting that is its own thumbnail is looked up once.
  const thumbnailRead = keys.imageCacheKey === keys.thumbnailCacheKey
    ? imageRead : readDiskCache(keys.thumbnailCacheKey, userId, cacheOnly);
  const [image, thumbnail] = await Promise.all([imageRead, thumbnailRead]);
  const imageMissing = Boolean(media.imageUrl && !image);
  const thumbnailMissing = Boolean(media.thumbnailUrl && !thumbnail);
  const remote: DreamMediaResult = imageMissing || thumbnailMissing
    ? await resolveDreamMedia({
      ...media,
      imageUrl: imageMissing ? media.imageUrl : '',
      thumbnailUrl: thumbnailMissing ? media.thumbnailUrl : '',
    }, userId, { cacheOnly })
    : { imageUrl: '', imageStatus: 'missing', thumbnailStatus: 'missing' };
  // A guest's picture is looked for only once its link is checked, and keeps that link.
  const guestImage = userId ? null : await readDiskCache(remote.imageCacheKey, userId, cacheOnly);
  return {
    ...remote,
    ...(guestImage ? { imageCacheKey: guestImage.cacheKey } : {}),
    ...(image ? { imageUrl: image.url, imageCacheKey: image.cacheKey, imageStatus: 'ready' as const } : {}),
    ...(thumbnail ? { thumbnailUrl: thumbnail.url, thumbnailCacheKey: thumbnail.cacheKey, thumbnailStatus: 'ready' as const } : {}),
  };
}
