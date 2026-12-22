import { useMemo } from 'react';
import type { ImageSource } from 'expo-image';

import { useDreamMedia } from '@/apps/dreamer/features/journal/media/useDreamMedia';
import { getDreamThumbnailCacheKey, getDreamThumbnailUri } from '@/apps/dreamer/core/dream/images';
import { getCardPictureKey, recallCardPicture } from '@/apps/dreamer/features/journal/cardPictures';
import { isSquareDreamThumbnail } from '@/apps/dreamer/features/journal/media/imageReference';
import { thumbnailFailures } from '@/apps/dreamer/features/journal/media/thumbnailFailureCache';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';

/**
 * What a dream's plate shows while its original resolves and loads: the painting its journal
 * card already holds, from the same source and cache, so the page opens on the painting and
 * only sharpens. The picture a card has shown is known from the page's first frame; otherwise
 * it is resolved as the card would. Without one, the plate shows the page's own ground.
 */
export function useDreamCoverPlaceholder(dream?: DreamAnalysis | null): ImageSource | null {
  // An uploaded image's square thumbnail is squeezed: the page waits for its original instead.
  const square = isSquareDreamThumbnail(dream?.thumbnailUrl);
  const media = useDreamMedia(square ? null : dream, { variant: 'thumbnail' });
  const id = dream?.id;
  const imageUpdatedAt = dream?.imageUpdatedAt;
  const analysisRequestId = dream?.analysisRequestId;
  const analyzedAt = dream?.analyzedAt;
  const cacheKey = getDreamThumbnailCacheKey(media);
  const thumbnailUri = useMemo(() => (id === undefined ? undefined : getDreamThumbnailUri({
    thumbnailUrl: media.thumbnailUrl,
    imageUrl: media.imageUrl,
    imageUpdatedAt,
    analysisRequestId,
    analyzedAt,
    id,
  })), [analysisRequestId, analyzedAt, id, imageUpdatedAt, media.imageUrl, media.thumbnailUrl]);
  // So it does after the card's picture failed to load.
  const failedThumbnail = Boolean(thumbnailUri)
    && thumbnailFailures.has(media.accessScope ?? null, cacheKey ?? thumbnailUri?.trim() ?? '');
  const shown = dream ? recallCardPicture(getCardPictureKey(media.accessScope ?? null, dream)) : undefined;
  return useMemo(() => {
    if (shown) return shown;
    return thumbnailUri && !failedThumbnail ? { uri: thumbnailUri, cacheKey } : null;
  }, [cacheKey, failedThumbnail, shown, thumbnailUri]);
}
