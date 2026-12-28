import { thumbnailFailures } from '@/apps/dreamer/features/journal/media/thumbnailFailureCache';
import { getDreamIdentityKey } from '@/apps/dreamer/core/dream/identity';
import { useDreamMedia } from '@/apps/dreamer/features/journal/media/useDreamMedia';
import { PressableScale } from '@/shared/ui/motion';
import { DreamStoryHalo } from '@/apps/dreamer/features/journal/story/DreamStoryHalo';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { isTabletWindow } from '@/shared/design/layout';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { getDreamThemeLabel, getDreamTypeLabel } from '@/apps/dreamer/core/dream/labels';
import { formatLocaleDate } from '@/apps/dreamer/core/lib/dateUtils';
import { repeatsOpening } from '@/apps/dreamer/core/lib/textPreview';
import { getFormattingLocale } from '@/apps/dreamer/core/lib/locale';
import { areDreamMemoryMetadataEqual, getDreamSyncState } from '@/apps/dreamer/core/dream/utils';
import { getShownDreamType, isRememberedDream, isRecurringDream } from '@/apps/dreamer/features/journal/filters';
import { getJournalBadgeStatus } from '@/apps/dreamer/features/journal/usage';
import { isMockModeEnabled } from '@/shared/platform/env';
import { getDreamImageVersion, getDreamThumbnailCacheKey, getDreamThumbnailUri, getImageConfig, withCacheBuster } from '@/apps/dreamer/core/dream/images';
import { getCardPictureKey, rememberCardPicture } from '@/apps/dreamer/features/journal/cardPictures';
import { isSquareDreamThumbnail } from '@/apps/dreamer/features/journal/media/imageReference';
import { DreamAnalysis } from '@/apps/dreamer/core/types';
import { Image } from 'expo-image';
import { journalAppearance } from './journalAppearance';
import { JournalPaintingEdge } from './JournalPaintingEdge';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dimensions, Platform, Pressable, Text, View, type TextStyle } from 'react-native';
import { JournalCardSeal } from '@/apps/dreamer/features/journal/ui/JournalCardSeal';
import { FullMoonSeal } from '@/apps/dreamer/core/ui/FullMoonSeal';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { isFullMoonDream } from '@/apps/dreamer/core/dream/fullMoon';
import { userTextDirectionStyle } from '@/apps/dreamer/core/dream/textDirection';

const WEB_HYPHENATE = { hyphens: 'auto' } as unknown as TextStyle;
/**
 * A word wider than a card line (a German compound) otherwise breaks mid-word. Only such
 * titles are hyphenated, on the web, so every ordinary title keeps its exact line breaks.
 * Native Text keeps the mid-word break: iOS has no setting, and Android's would hyphenate
 * every title with the phone's language rules.
 */
const VERY_LONG_WORD = /\p{L}{18,}/u;
const shouldHyphenateTitle = (title: string) => Platform.OS === 'web' && VERY_LONG_WORD.test(title);

export type DreamCardVariant = 'standard' | 'featured';

interface DreamCardProps {
  dream: DreamAnalysis;
  onPress: (dream: DreamAnalysis) => void;
  onEdit?: (dream: DreamAnalysis) => void;
  /** Opens the dream's share sheet; an icon at the card's top right. */
  onShare?: (dream: DreamAnalysis) => void;
  /** Adds or removes the dream from favourites; the heart beside the share icon. */
  onToggleFavorite?: (dream: DreamAnalysis) => void;
  testID?: string;
  /** Date string to display as an overline above the title */
  dateLabel?: string;
  /** Card variant: 'featured' for first card, 'standard' for rest */
  variant?: DreamCardVariant;
  /** The dream story's epilogue: this card glows once. */
  glow?: boolean;
  /** Called once the glow has played on this card. */
  onGlowDone?: () => void;
  /**
   * The tallest the card may stand, in points. A row of cards on a tablet lying on its side
   * passes the height left between the status bar and the tab bar, so a card's name and
   * first lines show without scrolling.
   */
  maxHeight?: number;
  /** The width of the grid's column the card is first drawn in; without it, the screen's. */
  columnWidth?: number;
}


/** Expo media components keep their geometry as native props. */
const CARD_IMAGE_STYLE = { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' } as const;
// The actions at the card's top right each have a 44 pt touch target.
const CARD_ACTION_STYLE = { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' } as const;
const CARD_DATE_STYLE = { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 9, flexShrink: 1, minWidth: 0 } as const;
// Below this card width (scaled with the text), the date names its month and year only.
const CARD_DATE_FULL_WIDTH = 340;
// The arrow beside the dream's last line: 28 pt wide, grown to a 44 pt touch target.
const EXPAND_ARROW_WIDTH = 28;
// The reading block's side and bottom padding (px-6, pb-6) and the gap between its lines (gap-2).
const READING_INSET = 24;
const READING_GAP = 8;
const EXPAND_HIT_SLOP = { top: 11, bottom: 11, left: 8, right: 8 } as const;
// Narrower than any letter of the reading face, in ems: four lines of it overflow any three.
const NARROWEST_LETTER_EM = 0.18;
const MIN_FOLD_LENGTH = 240;
const CARD_IMAGE_PLACEHOLDER = { blurhash: 'L6PZfSi_.AyE_3t7t7R**0o#DgR4' };

type BadgeVariant = 'secondary' | 'warning' | 'danger';

export const DreamCard = memo(function DreamCard({
  dream,
  onPress,
  onEdit,
  onShare,
  onToggleFavorite,
  testID,
  dateLabel,
  variant = 'standard',
  glow = false,
  onGlowDone,
  maxHeight,
  columnWidth,
}: DreamCardProps) {
  const { colors, mode, ambience } = useTheme();
  const ink = journalAppearance(mode, ambience);
  const { fontScale, width: windowWidth, height: windowHeight } = useContentWindow();
  const compactTextScale = Math.min(1.4, Math.max(1, fontScale));
  const readingScale = Math.min(2, Math.max(1, fontScale));
  const titleTextScale = Math.min(1.4, Math.max(1, fontScale));
  const captionStyle = { fontSize: 13 * compactTextScale, lineHeight: 18 * compactTextScale, color: ink.accent };
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const { t, currentLang } = useTranslation();
  // The card shows the whole painting at 9:16: an uploaded image's square thumbnail would be
  // cropped and enlarged there, so such a dream loads its original instead.
  const squareThumbnail = isSquareDreamThumbnail(dream.thumbnailUrl);
  const media = useDreamMedia(dream, squareThumbnail ? undefined : { variant: 'thumbnail' });
  const { loadOriginal } = media;
  const handlePress = useCallback(() => {
    onPress(dream);
  }, [onPress, dream]);

  // Use thumbnail URL for list view, fallback to generating one from full URL
  const imageVersion = useMemo(
    () => getDreamImageVersion(dream),
    [dream]
  );
  const thumbnailUri = useMemo(() => (
    getDreamThumbnailUri({
      thumbnailUrl: media.thumbnailUrl,
      imageUrl: media.imageUrl,
      imageUpdatedAt: dream.imageUpdatedAt,
      analysisRequestId: dream.analysisRequestId,
      analyzedAt: dream.analyzedAt,
      id: dream.id,
    }) ?? ''
  ), [media.thumbnailUrl, media.imageUrl, dream.imageUpdatedAt, dream.analysisRequestId, dream.analyzedAt, dream.id]);
  const fullImageUri = useMemo(() => {
    const uri = media.imageUrl?.trim() ?? '';
    return uri ? withCacheBuster(uri, imageVersion) : '';
  }, [media.imageUrl, imageVersion]);
  const trimmedThumbnailUri = thumbnailUri.trim();

  const accessScope = media.accessScope ?? null;
  const thumbnailCacheKey = getDreamThumbnailCacheKey(media);
  const failureKey = thumbnailCacheKey ?? trimmedThumbnailUri;
  const retryIdentity = JSON.stringify([accessScope, failureKey]);
  const retriedThumbnail = useRef<string | null>(null);

  // Initialize state with known failed status to avoid double-render on mount
  const [useFullImage, setUseFullImage] = useState(() => {
    return !!trimmedThumbnailUri && thumbnailFailures.has(accessScope, failureKey);
  });

  useEffect(() => {
    const shouldFallback = !!trimmedThumbnailUri && thumbnailFailures.has(accessScope, failureKey);
    if (shouldFallback) loadOriginal();
    // Only update if state doesn't match derived reality
    if (useFullImage !== shouldFallback) {
      setUseFullImage(shouldFallback);
    }
  }, [trimmedThumbnailUri, fullImageUri, useFullImage, accessScope, failureKey, loadOriginal]);

  // The original first for a square thumbnail, while it resolves and loads: offline or after
  // a failed load, the square still shows the painting.
  const [failedOriginal, setFailedOriginal] = useState<string | null>(null);
  const originalAttemptKey = JSON.stringify([accessScope, getDreamIdentityKey(dream), imageVersion, fullImageUri]);
  const preferOriginal = squareThumbnail && Boolean(fullImageUri) && failedOriginal !== originalAttemptKey;
  const preferFullImage = useFullImage || preferOriginal || (trimmedThumbnailUri && thumbnailFailures.has(accessScope, failureKey));
  const imageUri = preferFullImage
    ? fullImageUri
    : (trimmedThumbnailUri || fullImageUri);
  // A recycled card or refreshed signed URL gets its own failure state. Keeping
  // the account in this identity prevents a previous user's load from hiding media.
  const imageAttemptKey = JSON.stringify([accessScope, getDreamIdentityKey(dream), imageVersion, imageUri]);
  const imageCacheKey = preferFullImage ? media.imageCacheKey : thumbnailCacheKey;
  const imageSource = useMemo(() => (imageUri ? { uri: imageUri, cacheKey: imageCacheKey } : null), [imageCacheKey, imageUri]);
  const [failedImageAttempt, setFailedImageAttempt] = useState<string | null>(null);
  // A phone list's card spans the screen less its 16 pt sides: right from the first frame.
  // A tablet's grid says how wide its columns are, less the 4 pt on each side of a card.
  const [coverWidth, setCoverWidth] = useState(() => (columnWidth ? columnWidth - 8 : windowWidth - 32));
  // Native Text still shapes long inputs behind numberOfLines. Four lines of the narrowest
  // letters always reach past the three shown, so more text changes neither what the card
  // shows nor whether its arrow appears: the card's width sets how much to keep. Navigation
  // and storage retain the complete dream.
  const foldLength = Math.max(MIN_FOLD_LENGTH, Math.ceil(4 * Math.max(0, coverWidth - 2 * READING_INSET)
    / (NARROWEST_LETTER_EM * 16 * readingScale)));
  const transcriptPreview = useMemo(() => dream.transcript.length > foldLength
    ? `${dream.transcript.slice(0, foldLength).replace(/[\uD800-\uDBFF]$/u, '')}…`
    : dream.transcript, [dream.transcript, foldLength]);
  // Keep the journal's 9:16 card rhythm. The full illustration opens from the dream page.
  // Never taller than most of the screen, so a short screen still sees the dream's text. On
  // the web the screen, not the window: a mobile browser's window follows its toolbars and
  // keyboard. A native window keeps its height under the keyboard, and on the iPhone Duo,
  // whose two displays make "the screen" ambiguous, it is the display the dream is on.
  const coverMaxHeight = Platform.OS === 'web' ? Dimensions.get('screen').height : windowHeight;
  const coverMinHeight = Math.min(coverWidth * 16 / 9, Math.round(coverMaxHeight * 0.8), maxHeight ?? Infinity);
  // The whole dream can be read in place; the arrow shows only when three lines cut it.
  // FlashList can reuse this component for another dream without unmounting it: an unfolded
  // dream folds again, while whether three lines cut the text stays the last measure's verdict.
  // A measure reports a layout only when its height changes, and the same height gives the
  // same verdict, so a recycled card renders once, not again for its arrow.
  const readingKey = `${getDreamIdentityKey(dream)}:${readingScale}:${dream.transcript}`;
  const frameHeight = useRef(0);
  const [reading, setReading] = useState({ key: readingKey, expanded: false, canExpand: false, frame: 0 });
  const expanded = reading.key === readingKey && reading.expanded;
  const { canExpand } = reading;
  // A dream unfolded here folds again once the card shows another one: only then does the card
  // render again for it, so it comes back folded whichever card it lands in.
  useEffect(() => {
    if (reading.expanded && reading.key !== readingKey) setReading((previous) => ({ ...previous, expanded: false }));
  }, [reading.expanded, reading.key, readingKey]);
  // The dream's last line ends just above its labels, at the foot of the card: their height
  // alone places the arrow beside it. Sizes, not positions, because the web reports a layout
  // only when a size changes, while a recycled card or a resized list can move the text.
  const [metadataHeight, setMetadataHeight] = useState<number | null>(null);
  const hasImage = (Boolean(imageUri) || (media.loading && Boolean(dream.imageUrl || dream.thumbnailUrl)))
    && failedImageAttempt !== imageAttemptKey;


  useEffect(() => {
    if ((!useFullImage && failedImageAttempt !== imageAttemptKey)
      || retriedThumbnail.current === retryIdentity) return;
    const timer = setTimeout(() => {
      retriedThumbnail.current = retryIdentity;
      thumbnailFailures.remove(accessScope, failureKey);
      setUseFullImage(false);
      setFailedImageAttempt(null);
    }, thumbnailFailures.ttlMs);
    return () => clearTimeout(timer);
  }, [useFullImage, failedImageAttempt, imageAttemptKey, retryIdentity, accessScope, failureKey]);

  const themeLabel = useMemo(() => getDreamThemeLabel(dream.theme, t) ?? dream.theme, [dream.theme, t]);

  // Get optimized image config for thumbnails
  const imageConfig = useMemo(() => getImageConfig('thumbnail', imageUri), [imageUri]);
  const imageRecyclingKey = JSON.stringify([accessScope, getDreamIdentityKey(dream), imageVersion ?? 0]);
  const imageTransition = imageConfig.transition;
  const imagePlaceholder = CARD_IMAGE_PLACEHOLDER;
  const imagePriority = imageConfig.priority;

  const isRemembered = isRememberedDream(dream);
  const isRecurring = isRecurringDream(dream);
  const isFavorite = !!dream.isFavorite;
  const badgeStatus = getJournalBadgeStatus(dream);
  const dreamType = getShownDreamType(dream) ?? 'Unknown';
  const typeLabel = getDreamTypeLabel(dreamType, t);
  const locale = getFormattingLocale(currentLang ?? 'en');
  // An almanac leaf: the day's numeral, then its weekday over its month and year; a narrow card
  // keeps the month and year only.
  const fullDate = coverWidth >= CARD_DATE_FULL_WIDTH * compactTextScale;
  const dateDay = String(new Date(dream.id).getDate());
  const dateEyebrow = formatLocaleDate(dream.id, locale, fullDate ? { weekday: 'long' } : { month: 'short' });
  const dateFoot = formatLocaleDate(dream.id, locale, fullDate ? { month: 'long', year: 'numeric' } : { year: 'numeric' });
  const syncState = isMockModeEnabled() ? 'clean' : getDreamSyncState(dream);
  const fullMoon = isFullMoonDream(dream.id);

  const badges = useMemo(() => {
    const list: {
      label?: string;
      icon?: Parameters<typeof IconSymbol>[0]['name'];
      variant: BadgeVariant;
    }[] = [];
    // An analysed or deepened dream is the usual case: its card names no state (owner
    // decisions 2026-10-20).
    if (badgeStatus !== undefined) {
      list.push({
        label: badgeStatus === 'pending'
          ? t('journal.detail.action.pending.cta')
          : badgeStatus === 'failed'
            ? t('analysis_error.title')
            : t('journal.badge.unanalyzed'),
        icon: badgeStatus === 'pending' ? 'hourglass' : undefined,
        variant: 'secondary',
      });
    }
    if (syncState === 'pending') {
      list.push({
        label: t('journal.badge.sync_pending'),
        icon: 'arrow.triangle.2.circlepath',
        variant: 'secondary',
      });
    } else if (syncState === 'failed') {
      list.push({
        label: t('journal.badge.sync_failed'),
        icon: 'exclamationmark.triangle.fill',
        variant: 'warning',
      });
    } else if (syncState === 'conflict') {
      list.push({
        label: t('journal.badge.sync_conflict'),
        icon: 'exclamationmark.octagon.fill',
        variant: 'danger',
      });
    }
    return list;
  }, [badgeStatus, syncState, t]);

  const getBadgeIconColor = (variant: BadgeVariant) => {
    if (variant === 'danger') return noctalia.status.danger.text;
    if (variant === 'warning') return noctalia.status.warning.text;
    return ink.secondary;
  };

  const badgeList = badges.map((badge, i) => {
    const key = badge.label || badge.icon || String(i);

    return (
      <View
        key={key}
        className="max-w-full flex-row items-center gap-1.5"
        testID={testID && `journal.badge.${testID}.${i}`}
      >
        {badge.icon && (
          <IconSymbol name={badge.icon} size={13} color={getBadgeIconColor(badge.variant)} />
        )}
        {badge.label && (
          <Text allowFontScaling={false} style={[captionStyle, { color: getBadgeIconColor(badge.variant) }]} className="min-w-0 shrink font-sans">
            {badge.label}
          </Text>
        )}
      </View>
    );
  });

  const recurringLabel = isRecurring && dreamType !== 'Recurring Dream'
    ? t('journal.badge.recurring')
    : undefined;
  const memoryLabel = isRemembered ? t('recording.activation_insight.signal.memory') : undefined;
  const accessibilityLabel = [
    dream.title || t('journal.card.accessibility.open'),
    dateLabel ?? formatLocaleDate(dream.id, locale, { day: 'numeric', month: 'long', year: 'numeric' }),
    isFavorite ? t('journal.badge.favorite') : undefined,
    fullMoon ? t('full_moon.seal') : undefined,
    typeLabel, recurringLabel, memoryLabel, themeLabel,
    ...badges.map((badge) => badge.label),
  ].filter(Boolean).join(', ');

  const hyphenateTitle = shouldHyphenateTitle(dream.title);
  const paperTitle = ink.light && hasImage;
  const actionCount = Number(Boolean(onToggleFavorite || isFavorite)) + Number(Boolean(onEdit)) + Number(Boolean(onShare));
  const controlsWidth = actionCount * 44;
  const stackControls = paperTitle && actionCount > 0 && coverWidth - controlsWidth - 2 * READING_INSET < 165 * compactTextScale;
  const actionFooter = stackControls ? 48 : 0;
  const lineHeight = (ink.light ? 24 : 22) * readingScale;
  const excerptStyle = { color: ink.prose, fontSize: 16 * readingScale, lineHeight };
  const titleSize = (variant === 'featured' ? 33 : 30) * titleTextScale;
  const title = (
    <>
      {repeatsOpening(dream.title, dream.transcript) ? null : <Text
        key={`title-${fontScale}`}
        allowFontScaling={false}
        {...(hyphenateTitle ? { lang: currentLang ?? 'en' } : null)}
        style={[{ fontSize: titleSize, lineHeight: Math.ceil(titleSize * 1.17), color: ink.title, letterSpacing: -0.75,
          textAlign: paperTitle ? 'center' : 'auto' }, hyphenateTitle ? WEB_HYPHENATE : null, userTextDirectionStyle(dream.title)]}
        className="font-display"
        numberOfLines={expanded || readingScale > 1.3 ? undefined : 2}
        testID={testID && `journal.title.${testID}`}
      >
        {/* A dream saved without a name still has a heading the card can be found by. */}
        {dream.title.trim() || t('journal.detail.untitled_dream')}
      </Text>}
    </>
  );
  const readingText = (
    <>
      {paperTitle ? null : title}
      {/* The arrow's column is kept even when the dream fits, so the text never rewraps once measured. */}
      <View className="flex-row items-end gap-1">
      <View className="relative min-w-0 flex-1">
      <Text accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        allowFontScaling={false} pointerEvents="none"
        style={{ position: 'absolute', top: 0, left: 0, right: 0, opacity: 0,
          ...excerptStyle }}
        className={ink.light ? 'font-serif' : 'font-sans'} testID={testID && `journal.measure.${testID}`}
        numberOfLines={4}
        onLayout={(event) => {
          // A page hidden behind another route (on the web) lays its cards out at zero
          // size: keep the last real measure instead of rendering the card twice.
          const { width, height } = event.nativeEvent.layout;
          if (width <= 0 || height <= 0) return;
          const overflows = height > 3 * lineHeight + 1;
          setReading((previous) => previous.canExpand === overflows ? previous : { ...previous, canExpand: overflows });
        }}>
        {transcriptPreview}
      </Text>
      <Text
        key={`preview-${fontScale}`}
        testID={testID && `journal.preview.${testID}`}
        allowFontScaling={false}
        style={[excerptStyle, userTextDirectionStyle(dream.transcript)]}
        className={ink.light ? 'font-serif' : 'font-sans'}
        // At least three lines of the dream, with or without an illustration; all of it once unfolded.
        numberOfLines={expanded ? undefined : 3}
      >
        {expanded ? dream.transcript : transcriptPreview}
      </Text>
      </View>
      <View style={{ width: EXPAND_ARROW_WIDTH }} />
      </View>
    </>
  );
  const labelClass = 'min-w-0 shrink font-sans';
  const labelIconColor = ink.accent;
  // What the dream is, below its text: its kind, theme, signals and state.
  const metadata = (
    <View key={`metadata-${fontScale}`} className="flex-row flex-wrap items-center gap-x-2 gap-y-1"
      style={paperTitle && !stackControls && actionCount ? { paddingRight: controlsWidth, minHeight: 44, alignContent: 'center' } : undefined} testID={testID && `journal.metadata.${testID}`}
      onLayout={(event) => {
        // A retained web page can report zero width but *positive* height:
        // its labels have wrapped one character per line behind another route.
        const { width, height } = event.nativeEvent.layout;
        if (width > 0 && height > 0) setMetadataHeight((previous) => previous === height ? previous : height);
      }}>
      <Text allowFontScaling={false} style={captionStyle} className="min-w-0 shrink font-sans-medium">{typeLabel}</Text>
      {themeLabel ? (
        <View className="max-w-full flex-row items-center gap-2">
          <View accessible={false} style={{ width: 4, height: 4, transform: [{ rotate: '45deg' }], backgroundColor: ink.accent }} />
          <Text allowFontScaling={false} style={captionStyle} className={labelClass}>{themeLabel}</Text>
        </View>
      ) : null}
      {recurringLabel ? (
        <View className="flex-row items-center gap-1">
          <IconSymbol name="arrow.triangle.2.circlepath" size={12} color={labelIconColor} />
          <Text allowFontScaling={false} style={captionStyle} className={labelClass}>{recurringLabel}</Text>
        </View>
      ) : null}
      {memoryLabel ? (
        <View className="flex-row items-center gap-1">
          <IconSymbol name="moon.stars.fill" size={12} color={labelIconColor} />
          <Text allowFontScaling={false} style={captionStyle} className={labelClass}>{memoryLabel}</Text>
        </View>
      ) : null}
      {badgeList}
    </View>
  );
  const actionStyle = CARD_ACTION_STYLE;
  const dateChip = (
    <View key={`date-${fontScale}`} style={CARD_DATE_STYLE} pointerEvents="none"
      accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID={testID && `journal.date.${testID}`}>
      <Text allowFontScaling={false} style={{ fontSize: 32 * compactTextScale, lineHeight: 36 * compactTextScale, color: ink.accent }}
        className="font-display">
        {dateDay}
      </Text>
      <View className="min-w-0 shrink">
        <Text allowFontScaling={false} numberOfLines={1} style={{ fontSize: 11 * compactTextScale, lineHeight: 14 * compactTextScale, letterSpacing: 1.4, color: ink.title }}
          className="font-sans-medium uppercase">
          {dateEyebrow}
        </Text>
        <Text allowFontScaling={false} numberOfLines={1} style={{ fontSize: 12 * compactTextScale, lineHeight: 16 * compactTextScale, color: ink.secondary }}
          className="font-sans">
          {dateFoot}
        </Text>
      </View>
      {/* A dream noted after a full moon's night keeps its silver seal on the date. */}
      {fullMoon ? <FullMoonSeal size={22 * compactTextScale} /> : null}
    </View>
  );
  const actions = (
    <View className="absolute flex-row items-center justify-between gap-2" pointerEvents="box-none"
      style={paperTitle
        ? { bottom: READING_INSET, right: READING_INSET - 10 }
        : { top: 8, left: 20, right: 12 }}>
      {paperTitle ? null : dateChip}
      <View className="flex-row">
      {onToggleFavorite ? (
        <Pressable accessibilityRole="button" accessibilityState={{ selected: isFavorite }} aria-pressed={isFavorite}
          accessibilityLabel={t('journal.badge.favorite')} onPress={(event) => { event.stopPropagation(); onToggleFavorite(dream); }}
          testID={testID && `journal.favorite.${testID}`} style={actionStyle}>
          <IconSymbol name={isFavorite ? 'heart.fill' : 'heart'} size={22} color={isFavorite ? ink.accent : ink.title} />
        </Pressable>
      ) : isFavorite ? (
        <View style={actionStyle}><IconSymbol name="heart.fill" size={22} color={ink.accent} /></View>
      ) : null}
      {onEdit ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t('journal.detail.edit_page_accessibility')}
          onPress={(event) => { event.stopPropagation(); onEdit(dream); }}
          testID={testID && `journal.edit.${testID}`} style={actionStyle}>
          <IconSymbol name="pencil" size={20} color={labelIconColor} />
        </Pressable>
      ) : null}
      {onShare ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t('journal.detail.share.button_default')}
          onPress={(event) => { event.stopPropagation(); onShare(dream); }} testID={testID && `journal.share.${testID}`} style={actionStyle}>
          <IconSymbol name="square.and.arrow.up" size={21} color={labelIconColor} />
        </Pressable>
      ) : null}
      </View>
    </View>
  );
  // Over the card rather than inside its button: a button never holds another one.
  const expandControl = canExpand && metadataHeight !== null ? (
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
      accessibilityLabel={t(expanded ? 'journal.card.collapse' : 'journal.card.expand')}
      hitSlop={EXPAND_HIT_SLOP}
      onPress={(event) => {
        event.stopPropagation();
        // Keep the picture in place when the reader unfolds a long entry.
        const frame = frameHeight.current;
        setReading(previous => ({ ...previous, frame, key: readingKey, expanded: !expanded }));
      }}
      testID={testID && `journal.expand.${testID}`} className="absolute items-end justify-center"
      style={{ right: READING_INSET, bottom: READING_INSET + metadataHeight + actionFooter + READING_GAP, width: EXPAND_ARROW_WIDTH, height: lineHeight }}
    >
      <IconSymbol name={expanded ? 'chevron.up' : 'chevron.down'} size={20} color={ink.accent} />
    </Pressable>
  ) : null;
  return (
    <PressableScale onPress={handlePress} accessible={false} testID={testID}>
      <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel}
        onPress={(event) => { event.stopPropagation(); handlePress(); }}>
      {/* Every card has the painting's frame: without a painting, the dream's seal stands in it. */}
      <View
        className="w-full justify-end overflow-hidden"
        style={{ minHeight: coverMinHeight, backgroundColor: ink.paper }}
        onLayout={(event) => {
          if (event.nativeEvent.layout.width > 0) setCoverWidth(event.nativeEvent.layout.width);
        }}
        testID={testID && `journal.cover.${testID}`}
      >
        {paperTitle ? (
          <View className="items-center gap-1 px-5 pt-1">
            <View className="flex-row items-center justify-center gap-2" testID={testID && `journal.date.${testID}`}>
              <Text allowFontScaling={false} className="shrink text-center font-sans-medium uppercase"
                style={{ ...captionStyle, letterSpacing: 1.4 }}>
                {formatLocaleDate(dream.id, locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
              </Text>
              {fullMoon ? <FullMoonSeal size={22 * compactTextScale} /> : null}
            </View>
            {title}
          </View>
        ) : null}
        <View className="relative grow overflow-hidden"
          testID={hasImage && testID ? `journal.painting.${testID}` : undefined}
          style={{ minHeight: Math.max(156, coverMinHeight * 0.4, expanded ? Math.min(coverMinHeight, reading.frame) : 0) }}
          onLayout={({ nativeEvent: { layout } }) => {
            if (!expanded && layout.height > 0) frameHeight.current = layout.height;
          }}>
          {hasImage ? <>
            <Image
              source={imageSource}
              style={CARD_IMAGE_STYLE}
              pointerEvents="none"
              contentFit={imageConfig.contentFit}
              transition={imageTransition}
              cachePolicy={imageConfig.cachePolicy}
              priority={imagePriority}
              recyclingKey={imageRecyclingKey}
              onError={() => {
                if (!preferFullImage && trimmedThumbnailUri && trimmedThumbnailUri !== fullImageUri) {
                  thumbnailFailures.record(accessScope, failureKey);
                }
                if (!preferFullImage && (fullImageUri || dream.imageUrl?.trim()) && imageUri !== fullImageUri) {
                  loadOriginal();
                  setUseFullImage(true);
                } else if (preferOriginal && trimmedThumbnailUri && trimmedThumbnailUri !== fullImageUri) {
                  setFailedOriginal(originalAttemptKey);
                } else {
                  // Both sources failed (or the only source failed). Do not keep
                  // presenting the blurhash as if an illustration were available.
                  setFailedImageAttempt(imageAttemptKey);
                }
              }}
              // The dream's page opens on what the card shows, from the same source and cache.
              onDisplay={() => {
                if (imageSource) rememberCardPicture(getCardPictureKey(accessScope, dream), imageSource);
              }}
              placeholder={imagePlaceholder}
              accessible={false}
              importantForAccessibility="no"
            />
            <JournalPaintingEdge paper={ink.paper} wash={paperTitle} top={155} bottom={116}
              shallow={isTabletWindow(windowWidth, windowHeight)} />
          </> : (
            <JournalCardSeal theme={dream.theme} testID={testID && `journal.seal.${testID}`}
              fadeSides={isTabletWindow(windowWidth, windowHeight)} />
          )}
        </View>
        {/* On an opaque ground, even a white window or black sky cannot wash out the story. */}
        <View className="gap-2 px-6" testID={testID && `journal.text.${testID}`}
          style={{ backgroundColor: ink.paper, paddingBottom: READING_INSET + actionFooter }}>
          {readingText}
          {metadata}
        </View>
      </View>
      </Pressable>
      {actions}
      {expandControl}
      {glow ? <DreamStoryHalo onDone={onGlowDone} /> : null}
    </PressableScale>
  );
}, (prev, next) => {
  if (prev === next) return true;
  if (prev.onPress !== next.onPress) return false;
  if (prev.onEdit !== next.onEdit) return false;
  if (prev.onShare !== next.onShare) return false;
  if (prev.onToggleFavorite !== next.onToggleFavorite) return false;
  if (prev.testID !== next.testID) return false;
  if (prev.dateLabel !== next.dateLabel) return false;
  if (prev.variant !== next.variant || prev.maxHeight !== next.maxHeight) return false;
  if (prev.glow !== next.glow) return false;
  if (prev.onGlowDone !== next.onGlowDone) return false;

  const prevDream = prev.dream;
  const nextDream = next.dream;
  if (prevDream === nextDream) return true;

  const prevHasModelMessage = prevDream.chatHistory?.some((message) => message.role === 'model') ?? false;
  const nextHasModelMessage = nextDream.chatHistory?.some((message) => message.role === 'model') ?? false;

  return (
    prevDream.id === nextDream.id
    && prevDream.title === nextDream.title
    && prevDream.transcript === nextDream.transcript
    && prevDream.theme === nextDream.theme
    && prevDream.dreamType === nextDream.dreamType
    && prevDream.isFavorite === nextDream.isFavorite
    && prevDream.thumbnailUrl === nextDream.thumbnailUrl
    && prevDream.imageUrl === nextDream.imageUrl
    && prevDream.imageUpdatedAt === nextDream.imageUpdatedAt
    && prevDream.analysisRequestId === nextDream.analysisRequestId
    && prevDream.analyzedAt === nextDream.analyzedAt
    && prevDream.isAnalyzed === nextDream.isAnalyzed
    && prevDream.analysisStatus === nextDream.analysisStatus
    && prevDream.explorationStartedAt === nextDream.explorationStartedAt
    && prevDream.shareableQuote === nextDream.shareableQuote
    && areDreamMemoryMetadataEqual(prevDream.memory, nextDream.memory)
    && prevDream.syncState === nextDream.syncState
    && prevDream.lastSyncError === nextDream.lastSyncError
    && prevHasModelMessage === nextHasModelMessage
  );
});
