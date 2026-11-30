import type { SupabaseClient } from '@supabase/supabase-js';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { DREAM_IMAGE_BUCKET, SQUARE_THUMBNAIL_SUFFIX, isStoredDreamImageValue, buildStorageRef, extractStoragePathFromUrl } from '@/apps/dreamer/features/journal/media/imageReference';
export type WebpOptions = {
  compress?: number;
  /**
   * Resize longest side down to this value. Skipped for small payloads to avoid upscaling.
   */
  maxDimension?: number;
  /**
   * Force square resize (used for thumbnails).
   */
  squareSize?: number;
};


type JournalMediaUploadDependencies = {
  getClient: () => SupabaseClient;
  isConfigured: () => boolean;
  invalidateDreamMedia: (reference: string) => void;
  prepareImage: (uri: string, options: WebpOptions) => Promise<{ bytes: Uint8Array; contentType: string }>;
};

const isDataUriImage = (value?: string | null): value is string =>
  Boolean(value && value.startsWith('data:image'));

const isFileUri = (value?: string | null): value is string =>
  Boolean(value && value.startsWith('file://'));

/** Storage could not take the image; the local copy is intact and the upload can be tried again. */
export class DreamImageUploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DreamImageUploadError';
  }
}

/** How many sync attempts keep a dream waiting for its image before it is sent without it. */
export const DREAM_IMAGE_UPLOAD_ATTEMPTS = 3;

export type EnsureRemoteImageOptions = {
  /** Rethrow an upload failure instead of returning the dream stripped of its image. */
  failOnUploadError?: boolean;
};

export function createJournalMediaUploadService({
  getClient, isConfigured, invalidateDreamMedia, prepareImage,
}: JournalMediaUploadDependencies) {
  const MAX_UPLOAD_DIMENSION = 1600;
  const THUMBNAIL_SQUARE_SIZE = 320;
  const THUMBNAIL_COMPRESS = 0.7;

  const buildStoragePath = (userId: string, extension: string) =>
    `${userId}/dream-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extension}`;

  const applyVariantToPath = (path: string, variant: 'image' | 'thumbnail') => {
    if (variant !== 'thumbnail') return path;
    const lastDot = path.lastIndexOf('.');
    const base = lastDot === -1 ? path : path.slice(0, lastDot);
    const ext = lastDot === -1 ? '' : path.slice(lastDot);
    if (base.endsWith(SQUARE_THUMBNAIL_SUFFIX)) return `${base}${ext}`;
    return `${base}${SQUARE_THUMBNAIL_SUFFIX}${ext}`;
  };

  const deleteFromBucketIfPossible = async (url?: string | null, ownerId?: string) => {
    if (!url || !isStoredDreamImageValue(url)) return;
    const path = extractStoragePathFromUrl(url);
    if (!path) return;
    if (ownerId && !path.startsWith(`${ownerId}/`)) return;
    try {
      await getClient().storage.from(DREAM_IMAGE_BUCKET).remove([path]);
      invalidateDreamMedia(url);
    } catch {
      console.warn('[supabaseDreamService] failed to delete old image');
    }
  };

  const deriveStoragePath = (params: {
    userId: string;
    contentType: string;
    existingUrl?: string | null;
    remoteId?: number;
    variant?: 'image' | 'thumbnail';
  }) => {
    const { userId, contentType, existingUrl, remoteId, variant = 'image' } = params;
    const extension = (contentType.split('/')[1] ?? 'jpg').split('+')[0];

    if (remoteId) {
      return { path: applyVariantToPath(`${userId}/dream-${remoteId}.${extension}`, variant), extension };
    }
    const existingPath = existingUrl ? extractStoragePathFromUrl(existingUrl) : null;
    if (existingPath && existingPath.startsWith(`${userId}/`)) {
      return { path: applyVariantToPath(existingPath, variant), extension };
    }
    return { path: applyVariantToPath(buildStoragePath(userId, extension), variant), extension };
  };

  const uploadImageToBucket = async (
    data: Uint8Array,
    contentType: string,
    userId: string,
    preferredPath?: string,
    remoteId?: number,
    variant: 'image' | 'thumbnail' = 'image'
  ): Promise<string> => {
    const { path } = deriveStoragePath({
      userId,
      contentType,
      existingUrl: preferredPath,
      remoteId,
      variant,
    });

    let uploaded: Awaited<ReturnType<ReturnType<ReturnType<typeof getClient>['storage']['from']>['upload']>>;
    try {
      uploaded = await getClient()
        .storage
        .from(DREAM_IMAGE_BUCKET)
        .upload(path, data, {
          contentType,
          upsert: true,
        });
    } catch (error) {
      throw new DreamImageUploadError(error instanceof Error ? error.message : 'Failed to upload image');
    }
    const { data: uploadData, error } = uploaded;

    if (error || !uploadData) {
      throw new DreamImageUploadError(error?.message ?? 'Failed to upload image');
    }

    const reference = buildStorageRef(uploadData.path);
    invalidateDreamMedia(reference);
    return reference;
  };

  async function ensureRemoteImage(
    dream: DreamAnalysis,
    userId?: string,
    options: EnsureRemoteImageOptions = {}
  ): Promise<DreamAnalysis> {
    if (!isConfigured()) return dream;

    // Nothing to upload: skip the owner lookup, which is a network request
    // whenever the caller did not pass the user id.
    const hasLocalImage = [dream.imageUrl, dream.thumbnailUrl].some(
      (value) => isDataUriImage(value) || isFileUri(value)
    );
    if (!hasLocalImage) return dream;

    const ownerId = userId ?? (await getClient().auth.getUser()).data.user?.id;
    if (!ownerId) return dream;

    let imageUrl = dream.imageUrl;
    let thumbnailUrl = dream.thumbnailUrl;
    const previousRemoteImageUrl = isStoredDreamImageValue(dream.imageUrl) ? dream.imageUrl : null;
    const previousRemoteThumbnailUrl = isStoredDreamImageValue(dream.thumbnailUrl) ? dream.thumbnailUrl : null;

    const handleFailure = (): DreamAnalysis => ({
      ...dream,
      imageUrl: '',
      thumbnailUrl: undefined,
      imageGenerationFailed: dream.imageGenerationFailed ?? true,
    });

    try {
      const uploadVariant = async (source: string, variant: 'image' | 'thumbnail', previous: string | null) => {
        const image = await prepareImage(source, variant === 'image'
          ? { maxDimension: MAX_UPLOAD_DIMENSION }
          : { squareSize: THUMBNAIL_SQUARE_SIZE, compress: THUMBNAIL_COMPRESS });
        return uploadImageToBucket(image.bytes, image.contentType, ownerId, previous ?? undefined, dream.remoteId, variant);
      };
      if (imageUrl && (isDataUriImage(imageUrl) || isFileUri(imageUrl))) {
        const source = imageUrl;
        imageUrl = await uploadVariant(source, 'image', previousRemoteImageUrl);
        thumbnailUrl = await uploadVariant(source, 'thumbnail', previousRemoteThumbnailUrl);
      } else if (thumbnailUrl && (isDataUriImage(thumbnailUrl) || isFileUri(thumbnailUrl))) {
        thumbnailUrl = await uploadVariant(thumbnailUrl, 'thumbnail', previousRemoteThumbnailUrl);
        if (!isStoredDreamImageValue(imageUrl)) imageUrl = thumbnailUrl;
      }

      if (previousRemoteImageUrl && imageUrl && previousRemoteImageUrl !== imageUrl) {
        await deleteFromBucketIfPossible(previousRemoteImageUrl, ownerId);
      }
      if (previousRemoteThumbnailUrl && thumbnailUrl && previousRemoteThumbnailUrl !== thumbnailUrl) {
        await deleteFromBucketIfPossible(previousRemoteThumbnailUrl, ownerId);
      }

      return {
        ...dream,
        imageUrl,
        thumbnailUrl,
      };
    } catch (error) {
      // Storage was unreachable or refused, but the picture is still on the
      // device: let the caller keep the mutation, and its local file, for
      // another attempt rather than acknowledge the dream without its image.
      if (options.failOnUploadError && error instanceof DreamImageUploadError) throw error;
      if (__DEV__) {
        console.warn('Failed to upload inline image to storage, stripping image to avoid broken sync', error);
      }
      return handleFailure();
    }
  }

  return { ensureRemoteImage };
}
