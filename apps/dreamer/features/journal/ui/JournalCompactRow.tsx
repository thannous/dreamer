import { Image } from 'expo-image';
import { JournalPaintingEdge } from './JournalPaintingEdge';
import { journalAppearance } from './journalAppearance';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { formatLocaleDate } from '@/apps/dreamer/core/lib/dateUtils';
import { getFormattingLocale } from '@/apps/dreamer/core/lib/locale';
import { userTextDirectionStyle } from '@/apps/dreamer/core/dream/textDirection';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { PressableScale } from '@/shared/ui/motion';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useTheme } from '@/shared/design/ThemeContext';
import { useDreamMedia } from '@/apps/dreamer/features/journal/media/useDreamMedia';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { getDreamIdentityKey } from '@/apps/dreamer/core/dream/identity';
import { repeatsOpening } from '@/apps/dreamer/core/lib/textPreview';
import { getDreamThemeLabel } from '@/apps/dreamer/core/dream/labels';
import { getJournalBadgeStatus } from '@/apps/dreamer/features/journal/usage';
import { getDreamSyncState } from '@/apps/dreamer/core/dream/utils';
import { isMockModeEnabled } from '@/shared/platform/env';
import {
  getDreamImageVersion,
  getDreamThumbnailCacheKey,
  getDreamThumbnailUri,
  getImageConfig,
  withCacheBuster,
} from '@/apps/dreamer/core/dream/images';
import { getCardPictureKey, rememberCardPicture } from '@/apps/dreamer/features/journal/cardPictures';
import { thumbnailFailures } from '@/apps/dreamer/features/journal/media/thumbnailFailureCache';
import type { findDreamExcerpt } from '../filters';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';

interface JournalCompactRowProps {
  dream: DreamAnalysis;
  dateLabel: string;
  /** The month heading above the first dream of each month; omitted in a grid. */
  sectionLabel?: string | null;
  onPress: (dream: DreamAnalysis) => void;
  onEdit?: (dream: DreamAnalysis) => void;
  onToggleFavorite?: (dream: DreamAnalysis) => void;
  testID?: string;
  onShare?: (dream: DreamAnalysis) => void;
  searchExcerpt?: ReturnType<typeof findDreamExcerpt>;
}

/** expo-image is not a Uniwind component, so its fill style stays an object. */
const THUMBNAIL_IMAGE_STYLE = { width: '100%', height: '100%' } as const;
const THUMBNAIL_PLACEHOLDER = { blurhash: 'L6PZfSi_.AyE_3t7t7R**0o#DgR4' };
// Native Text lays out the whole string behind numberOfLines: two lines never need more.
const EXCERPT_LENGTH = 280;

const SYNC_ICONS = {
  pending: 'arrow.triangle.2.circlepath',
  failed: 'exclamationmark.triangle.fill',
  conflict: 'exclamationmark.octagon.fill',
} as const;

/**
 * The journal's compact layout: one dense row per dream, its painting as a small square,
 * so many dreams can be reread at a glance.
 */
export const JournalCompactRow = memo(function JournalCompactRow({
  dream,
  dateLabel,
  sectionLabel,
  onPress,
  onEdit,
  onShare,
  searchExcerpt,
  onToggleFavorite,
  testID,
}: JournalCompactRowProps) {
  const { colors, mode, ambience } = useTheme();
  const ink = journalAppearance(mode, ambience);
  const { width, fontScale } = useContentWindow();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const { t, currentLang } = useTranslation();
  // A square frame: the square thumbnail is exactly what it shows.
  const media = useDreamMedia(dream, { variant: 'thumbnail' });
  const { loadOriginal } = media;

  const imageVersion = useMemo(() => getDreamImageVersion(dream), [dream]);
  const thumbnailUri = useMemo(() => (
    getDreamThumbnailUri({
      thumbnailUrl: media.thumbnailUrl,
      imageUrl: media.imageUrl,
      imageUpdatedAt: dream.imageUpdatedAt,
      analysisRequestId: dream.analysisRequestId,
      analyzedAt: dream.analyzedAt,
      id: dream.id,
    }) ?? ''
  ).trim(), [media.thumbnailUrl, media.imageUrl, dream.imageUpdatedAt, dream.analysisRequestId, dream.analyzedAt, dream.id]);
  const fullImageUri = useMemo(() => {
    const uri = media.imageUrl?.trim() ?? '';
    return uri ? withCacheBuster(uri, imageVersion) : '';
  }, [media.imageUrl, imageVersion]);

  const accessScope = media.accessScope ?? null;
  const thumbnailCacheKey = getDreamThumbnailCacheKey(media);
  const failureKey = thumbnailCacheKey ?? thumbnailUri;
  // A recycled row gets its own fallback: the attempt names the dream and its account.
  const attemptIdentity = JSON.stringify([accessScope, getDreamIdentityKey(dream), imageVersion]);
  const [fallback, setFallback] = useState<{ identity: string; full: boolean; failedUri: string | null } | null>(null);
  const attempt = fallback?.identity === attemptIdentity ? fallback : null;
  const preferFullImage = Boolean(attempt?.full) || (Boolean(thumbnailUri) && thumbnailFailures.has(accessScope, failureKey));
  // A thumbnail-only resolution leaves the original unresolved: ask for it whenever the row
  // falls back, including a row mounted after another one recorded the thumbnail's failure.
  useEffect(() => {
    if (preferFullImage) loadOriginal();
  }, [loadOriginal, preferFullImage]);
  const imageUri = preferFullImage ? fullImageUri : (thumbnailUri || fullImageUri);
  const imageCacheKey = preferFullImage ? media.imageCacheKey : thumbnailCacheKey;
  const imageSource = useMemo(() => (imageUri ? { uri: imageUri, cacheKey: imageCacheKey } : null), [imageCacheKey, imageUri]);
  // A failure belongs to the source that failed: a refreshed or retried link loads again.
  const hasImage = Boolean(imageSource) && attempt?.failedUri !== imageUri;
  const imageConfig = useMemo(() => getImageConfig('thumbnail', imageUri), [imageUri]);

  const handleImageError = useCallback(() => {
    if (!preferFullImage && thumbnailUri && thumbnailUri !== fullImageUri) {
      thumbnailFailures.record(accessScope, failureKey);
    }
    if (!preferFullImage && imageUri !== fullImageUri && (fullImageUri || dream.imageUrl?.trim())) {
      setFallback({ identity: attemptIdentity, full: true, failedUri: null });
    } else {
      setFallback({ identity: attemptIdentity, full: preferFullImage, failedUri: imageUri });
    }
  }, [accessScope, attemptIdentity, dream.imageUrl, failureKey, fullImageUri, imageUri, preferFullImage, thumbnailUri]);

  // As on the cards, the thumbnail is tried once more after the failure cache forgets it.
  const retriedIdentity = useRef<string | null>(null);
  useEffect(() => {
    if (!attempt || retriedIdentity.current === attemptIdentity) return;
    const timer = setTimeout(() => {
      retriedIdentity.current = attemptIdentity;
      thumbnailFailures.remove(accessScope, failureKey);
      setFallback(null);
    }, thumbnailFailures.ttlMs);
    return () => clearTimeout(timer);
  }, [accessScope, attempt, attemptIdentity, failureKey]);

  const handlePress = useCallback(() => onPress(dream), [dream, onPress]);
  const excerpt = useMemo(() => {
    const text = dream.transcript || dream.shareableQuote || '';
    return text.length > EXCERPT_LENGTH
      ? `${text.slice(0, EXCERPT_LENGTH).replace(/[\uD800-\uDBFF]$/u, '')}…`
      : text;
  }, [dream.shareableQuote, dream.transcript]);

  const themeLabel = useMemo(() => getDreamThemeLabel(dream.theme, t) ?? dream.theme, [dream.theme, t]);
  const isFavorite = Boolean(dream.isFavorite);
  const badgeStatus = getJournalBadgeStatus(dream);
  // As on the cards, an analysed or deepened dream names no state.
  const stateLabel = badgeStatus === undefined
    ? undefined
    : badgeStatus === 'pending'
      ? t('journal.detail.action.pending.cta')
      : badgeStatus === 'failed'
        ? t('analysis_error.title')
        : t('journal.badge.unanalyzed');
  const syncState = isMockModeEnabled() ? 'clean' : getDreamSyncState(dream);
  const syncLabel = syncState === 'pending'
    ? t('journal.badge.sync_pending')
    : syncState === 'failed'
      ? t('journal.badge.sync_failed')
      : syncState === 'conflict'
        ? t('journal.badge.sync_conflict')
        : undefined;
  const syncIconColor = syncState === 'failed'
    ? noctalia.status.warning.text
    : syncState === 'conflict'
      ? noctalia.status.danger.text
      : ink.secondary;

  const searching = searchExcerpt !== undefined;
  const matchText = searchExcerpt && searchExcerpt.before + searchExcerpt.match + searchExcerpt.after;
  const duplicateTitle = repeatsOpening(dream.title, matchText || dream.transcript || excerpt);
  const accessibilityLabel = [
    dream.title || t('journal.card.accessibility.open'),
    dateLabel,
    !duplicateTitle && matchText,
    isFavorite ? t('journal.badge.favorite') : undefined,
    themeLabel,
    stateLabel,
    syncLabel,
  ].filter(Boolean).join(', ');

  // The text owns its column even at accessibility sizes. Let the buttons wrap
  // onto their own line before a narrow column would squeeze a word out of view.
  const stacked = searching || !!stateLabel || fontScale > 1.1 || width < 380 || width >= 600;
  const separateDay = ink.light && sectionLabel !== undefined && !searching && width >= 365 && fontScale <= 1.3;
  const imageSize = width < 360 || fontScale > 1.3 ? 68 : 86;
  const imageGap = 9;
  const controls = Number(Boolean(onShare)) + Number(Boolean(onEdit)) + Number(Boolean(onToggleFavorite));
  const thumbnail = (
    <View testID={testID && `journal.cover.${testID}`}
      className="items-center justify-center overflow-hidden"
      style={{ width: imageSize, height: imageSize, backgroundColor: ink.paper }}>
      {hasImage ? (
        <>
          <Image
            source={imageSource}
            style={THUMBNAIL_IMAGE_STYLE}
            pointerEvents="none"
            contentFit="cover"
            transition={imageConfig.transition}
            cachePolicy={imageConfig.cachePolicy}
            priority={imageConfig.priority}
            recyclingKey={JSON.stringify([accessScope, getDreamIdentityKey(dream), imageVersion ?? 0])}
            placeholder={THUMBNAIL_PLACEHOLDER}
            onError={handleImageError}
            onDisplay={() => {
              if (imageSource) rememberCardPicture(getCardPictureKey(accessScope, dream), imageSource);
            }}
            accessible={false}
            importantForAccessibility="no"
          />
          <JournalPaintingEdge paper={ink.paper} wash />
        </>
      ) : (
          <IconSymbol name="moon.stars.fill" size={28} color={ink.accent} />
      )}
    </View>
  );
  const titleStyle = { color: ink.title, fontSize: 19, lineHeight: 24 };
  const dateStyle = { color: ink.accent, fontSize: 12, lineHeight: 17 };

  return (
    <View style={{ backgroundColor: ink.paper }}>
      {sectionLabel ? (
        <View className="flex-row items-center gap-3 pb-2 pt-3">
          {ink.light ? <View className="h-px flex-1 bg-line" /> : null}
          <Text accessibilityRole="header" className="shrink font-sans-medium uppercase"
            style={{ ...dateStyle, letterSpacing: 1.6 }}>{sectionLabel}</Text>
          <View className="h-px flex-1 bg-line" />
        </View>
      ) : null}
      <View className="relative border-b-[length:hairlineWidth()] border-line">
        <PressableScale onPress={handlePress} className="flex-row items-center py-1"
          style={{ gap: imageGap, minHeight: 110 }}
          accessibilityRole="button" accessibilityLabel={accessibilityLabel} testID={testID}>
          {separateDay ? (
            <View className="items-center self-start pt-2" style={{ width: 35 }}>
              <Text className="font-display" style={{ color: ink.accent, fontSize: 24, lineHeight: 30 }}>
                {new Date(dream.id).getDate()}
              </Text>
              <Text className="font-sans" style={dateStyle} numberOfLines={1}>
                {formatLocaleDate(dream.id, getFormattingLocale(currentLang ?? 'en'), { weekday: 'short' })}
              </Text>
            </View>
          ) : null}
          {ink.light ? null : thumbnail}
          <View className="min-w-0 flex-1 gap-0.5 pt-1.5" accessible={false} importantForAccessibility="no-hide-descendants">
            {duplicateTitle ? null : <Text className="font-display" style={[titleStyle, userTextDirectionStyle(dream.title)]}
              numberOfLines={fontScale > 1.3 ? undefined : searching ? 2 : 1}
              testID={testID && `journal.compact.title.${testID}`}>
              {dream.title || t('journal.detail.untitled_dream')}
            </Text>}
            <Text className={duplicateTitle ? 'font-display' : ink.light ? 'font-serif' : 'font-sans'}
              style={[duplicateTitle ? titleStyle : { color: ink.secondary, fontSize: 14, lineHeight: 19 }, userTextDirectionStyle(excerpt)]}
              numberOfLines={fontScale > 1.3 ? 3 : 2}>
              {searchExcerpt ? <>{searchExcerpt.before}<Text
                testID={testID && `journal.match.${testID}`}
                className="bg-champagne font-sans-bold text-on-champagne"
              >{searchExcerpt.match}</Text>{searchExcerpt.after}</> : excerpt}
            </Text>
            <View className="flex-row flex-wrap items-center gap-x-1.5 gap-y-1"
              style={stacked ? { paddingBottom: controls ? 44 : 8, paddingTop: 4 }
                : { minHeight: 44, paddingRight: 44 * controls, alignContent: 'center' }}>
              {separateDay ? null : <Text className="font-sans" style={dateStyle}>{dateLabel}</Text>}
              {themeLabel ? <Text className="max-w-full font-sans-medium" style={dateStyle}>{themeLabel}</Text> : null}
              {stateLabel ? <Text className="max-w-full font-sans" style={{ ...dateStyle, color: ink.secondary }}>{stateLabel}</Text> : null}
              {syncLabel ? <IconSymbol name={SYNC_ICONS[syncState as keyof typeof SYNC_ICONS]} size={13} color={syncIconColor} /> : null}
            </View>
          </View>
          {ink.light ? thumbnail : null}
        </PressableScale>

        <View className="absolute bottom-1 flex-row items-center"
          style={{ right: ink.light ? imageSize + imageGap : 0 }}>
          {onShare ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('journal.detail.share.button_default')}
              onPress={() => onShare(dream)}
              testID={testID && `journal.share.${testID}`}
              className="h-11 w-11 items-center justify-center"
            >
              <IconSymbol name="square.and.arrow.up" size={20} color={ink.secondary} />
            </Pressable>
          ) : null}
          {onEdit ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('journal.detail.edit_page_accessibility')}
              onPress={() => onEdit(dream)}
              testID={testID && `journal.edit.${testID}`}
              className="h-11 w-11 items-center justify-center"
            >
              <IconSymbol name="pencil" size={20} color={ink.secondary} />
            </Pressable>
          ) : null}
          {onToggleFavorite ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: isFavorite }}
              aria-pressed={isFavorite}
              accessibilityLabel={t('journal.badge.favorite')}
              onPress={() => onToggleFavorite(dream)}
              testID={testID && `journal.favorite.${testID}`}
              className="h-11 w-11 items-center justify-center"
            >
              <IconSymbol
                name={isFavorite ? 'heart.fill' : 'heart'}
                size={20}
                color={isFavorite ? ink.accent : ink.secondary}
              />
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
});
