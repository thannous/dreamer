/**
 * Image utility functions for optimizing image loading and display
 */

type DreamImageVersionSource = {
  imageUpdatedAt?: number | null;
  analysisRequestId?: string | null;
  analyzedAt?: number | null;
  id?: number | null;
};

/**
 * Thumbnail dimensions for list views
 * Optimized for 80x80 display with 2x pixel density = 160x160 actual pixels
 */
export const THUMBNAIL_SIZE = 160;

export const getDreamImageVersion = (dream: DreamImageVersionSource): string | number | undefined => {
  return dream.imageUpdatedAt ?? dream.analysisRequestId ?? dream.analyzedAt ?? dream.id ?? undefined;
};

/** One entry per version of a painting whose address cannot carry the version. */
const getDreamImageCacheKey = (dream: DreamImageVersionSource & { imageUrl?: string | null }): string | undefined => {
  if (!dream.imageUrl) return undefined;
  const version = getDreamImageVersion(dream);
  return version ? `${dream.imageUrl}|${version}` : undefined;
};

export const withCacheBuster = (url: string, version?: string | number): string => {
  if (!version) return url;
  if (url.startsWith('data:') || url.startsWith('file:')) return url;
  try {
    const parsed = new URL(url);
    parsed.searchParams.set('v', String(version));
    return parsed.toString();
  } catch {
    const separator = url.includes('?') ? '&' : '?';
    return `${url}${separator}v=${version}`;
  }
};

/** Use the same authorized original and version across previews and the journal page. */
export function getDreamOriginalImageSource(
  dream: (DreamImageVersionSource & { imageUrl?: string | null }) | undefined,
  media: { imageUrl: string; imageCacheKey?: string },
): { uri: string; cacheKey?: string } | null {
  if (!dream?.imageUrl || !media.imageUrl) return null;
  const uri = withCacheBuster(media.imageUrl, getDreamImageVersion(dream));
  // A versioned address is its own entry, the one the journal card fills. A legacy private
  // reference can also resolve without a scoped key: there too Expo Image uses the authorized
  // URI, where the stored reference alone is ambiguous.
  const directKey = uri === dream.imageUrl.trim() ? getDreamImageCacheKey(dream) : undefined;
  return { uri, cacheKey: media.imageCacheKey ?? directKey };
}

/**
 * Generate a thumbnail URL from a full-size image URL
 * This uses URL parameters for services that support dynamic resizing,
 * or returns the original URL as fallback
 *
 * @param imageUrl - The full-size image URL
 * @param size - Desired thumbnail size in pixels (default: 160)
 * @returns Thumbnail URL or original URL
 */
export function getThumbnailUrl(imageUrl: string, size: number = THUMBNAIL_SIZE): string {
  if (!imageUrl) return imageUrl;
  if (imageUrl.startsWith('data:') || imageUrl.startsWith('file:')) return imageUrl;

  // Handle known providers with regex/string fallbacks first so this still works when URL parsing is unavailable.
  const imgurMatch = /^(https?:\/\/[^/?#]*imgur\.com\/[^?#]+?)(\.[a-zA-Z0-9]+)(\?.*)?$/i.exec(imageUrl);
  if (imgurMatch) {
    const [, basePath, ext, query = ''] = imgurMatch;
    return `${basePath}s${ext}${query}`; // 's' suffix = small square (90x90)
  }

  if (/cloudinary\.com/i.test(imageUrl) && imageUrl.includes('/upload/')) {
    return imageUrl.replace('/upload/', `/upload/w_${size},h_${size},c_fill/`);
  }

  const isGoogleOrFirebase =
    /storage\.googleapis\.com/i.test(imageUrl) || /firebasestorage\.app/i.test(imageUrl);
  if (isGoogleOrFirebase) {
    try {
      const parsed = new URL(imageUrl);
      parsed.searchParams.set('size', `${size}x${size}`);
      return parsed.toString();
    } catch {
      const [base, query = ''] = imageUrl.split('?');
      const queryParts = query
        .split('&')
        .map((part) => part.trim())
        .filter((part) => part.length > 0 && !part.startsWith('size='));
      queryParts.push(`size=${size}x${size}`);
      return `${base}?${queryParts.join('&')}`;
    }
  }

  try {
    const url = new URL(imageUrl);

    // Handle different image hosting services

    // Imgur - supports size suffixes
    if (url.hostname.includes('imgur.com')) {
      const path = url.pathname;
      const ext = path.substring(path.lastIndexOf('.'));
      const pathWithoutExt = path.substring(0, path.lastIndexOf('.'));
      return `https://${url.hostname}${pathWithoutExt}s${ext}`; // 's' suffix = small square (90x90)
    }

    // Cloudinary - supports transformation parameters
    if (url.hostname.includes('cloudinary.com')) {
      const path = url.pathname;
      // Insert transformation parameters before the image path
      const transformedPath = path.replace('/upload/', `/upload/w_${size},h_${size},c_fill/`);
      return `https://${url.hostname}${transformedPath}`;
    }

    // Google Cloud Storage / Firebase Storage - supports resize parameter
    if (url.hostname.includes('googleapis.com') || url.hostname.includes('firebasestorage.app')) {
      url.searchParams.set('size', `${size}x${size}`);
      return url.toString();
    }

    // For data URLs or unsupported services, return original
    // expo-image will handle caching and optimization
    return imageUrl;

  } catch {
    // If URL parsing fails (e.g., data URL), return original
    return imageUrl;
  }
}

export function getDreamThumbnailUri(dream: {
  thumbnailUrl?: string | null;
  imageUrl?: string | null;
} & DreamImageVersionSource): string | null {
  const version = getDreamImageVersion(dream);
  const thumbnailUrl = dream.thumbnailUrl ?? '';
  if (thumbnailUrl) {
    return withCacheBuster(thumbnailUrl, version);
  }

  const imageUrl = dream.imageUrl ?? '';
  if (!imageUrl) {
    return null;
  }

  return withCacheBuster(getThumbnailUrl(imageUrl), version);
}

/** On Android, a picture read from the phone is saved again at full quality, once per size it is shown at. */
const isAndroidLocalPicture = (uri: string | null | undefined, platform: string | undefined): boolean =>
  platform === 'android' && Boolean(uri && /^(?:file|content|data):/.test(uri));

/** Bytes already on the phone are kept in memory only; the others are kept on disk too. */
export const getPictureCachePolicy = (uri?: string | null, platform: string | undefined = process.env.EXPO_OS) =>
  isAndroidLocalPicture(uri, platform) ? 'memory' as const : 'memory-disk' as const;

/**
 * Get optimized image configuration for expo-image based on view type
 *
 * @param uri - The address shown: one already on the phone needs neither a copy nor a fade
 */
export function getImageConfig(
  viewType: 'thumbnail' | 'full',
  uri?: string | null,
  platform: string | undefined = process.env.EXPO_OS,
) {
  const cachePolicy = getPictureCachePolicy(uri, platform);
  // Cached images (a revisit, a scroll back) appear at once; only network loads fade in.
  // Android does not count a local file as cached.
  const fade = (duration: number) => ({ duration: isAndroidLocalPicture(uri, platform) ? 0 : duration, skipOnCacheHit: 'all' as const });
  if (viewType === 'thumbnail') {
    return {
      cachePolicy,
      priority: 'normal' as const,
      // A list hands its native view from one painting to the next. On Android a painting shown at
      // once in a view that is still fading out ends up transparent, for good: nothing fades there.
      transition: fade(platform === 'android' ? 0 : 200),
      // Thumbnail-specific: reduce quality slightly for smaller file size
      contentFit: 'cover' as const,
    };
  }

  return {
    cachePolicy,
    priority: 'high' as const,
    transition: fade(300),
    contentFit: 'cover' as const,
  };
}

/**
 * Preload images to warm up the cache
 * Useful for preloading thumbnails before they enter viewport
 */
export function getDreamThumbnailCacheKey(media: { thumbnailUrl?: string; thumbnailCacheKey?: string; imageCacheKey?: string }): string | undefined {
  // Only a private painting has a scoped key, and its derived thumbnail is the painting itself.
  return media.thumbnailUrl ? media.thumbnailCacheKey : media.imageCacheKey;
}

export async function preloadImage(uri: string, cacheKey?: string): Promise<void> {
  try {
    const { Image } = await import('expo-image');
    if (cacheKey) {
      // prefetch accepts URLs only. loadAsync uses the same source identity as
      // the card and bounds the decoded bitmap while warming the native cache.
      const image = await Image.loadAsync({ uri, cacheKey }, { maxWidth: THUMBNAIL_SIZE, maxHeight: THUMBNAIL_SIZE });
      image.release();
    } else await Image.prefetch(uri);
  } catch (error) {
    // Silently fail - image will load when needed
    if (__DEV__) {
      console.warn('Failed to preload image:', uri, error);
    }
  }
}
