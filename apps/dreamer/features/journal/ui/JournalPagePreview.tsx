import { Image } from 'expo-image';
import React, { useMemo, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DreamAnalysisContent, DreamQuote } from '@/apps/dreamer/features/journal/ui/DreamAnalysisContent';
import { BOOK_MEASURE, BookOrnament, BookSectionMark, BookStar } from '@/apps/dreamer/features/journal/ui/JournalBook';
import { repeatsOpening } from '@/apps/dreamer/core/lib/textPreview';
import { CollapsibleStory } from './CollapsibleStory';
import { JournalCoverPlate } from '@/apps/dreamer/features/journal/ui/JournalCoverPlate';
import { JournalEditLink } from '@/apps/dreamer/features/journal/ui/JournalEditLink';
import { JournalSealShare } from '@/apps/dreamer/features/journal/share/JournalSealShare';
import { JournalFolio } from '@/apps/dreamer/features/journal/ui/JournalFolio';
import { JournalPageEdges } from '@/apps/dreamer/features/journal/ui/JournalPageEdges';
import { JournalPaper } from '@/apps/dreamer/features/journal/ui/JournalPaper';
import { JournalRunningHead, RUNNING_HEAD_GAP, RUNNING_HEAD_HEIGHT } from '@/apps/dreamer/features/journal/ui/JournalRunningHead';
import { DecorativeCopy } from '@/apps/dreamer/features/journal/ui/DecorativeCopy';
import { READING_SEAL_SCALE, SavedDreamMoment } from '@/apps/dreamer/features/journal/ui/SavedDreamMoment';
import { SEAL_EMBLEMS, SEAL_HEADING_GAP, SEAL_NAME_TOP, sealTextScales } from '@/apps/dreamer/features/journal/story/sealMarks';
import { useJournalSpread } from '@/apps/dreamer/features/journal/ui/useJournalSpread';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { PaintingAtRest } from '@/apps/dreamer/core/ui/PaintingTilt';
import { SPREAD_GUTTER } from '@/shared/design/layout';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { useTheme } from '@/shared/design/ThemeContext';
import { useDreamCoverPlaceholder } from '@/apps/dreamer/features/journal/media/useDreamCoverPlaceholder';
import { useDreamMedia } from '@/apps/dreamer/features/journal/media/useDreamMedia';
import { useLocaleFormatting } from '@/apps/dreamer/core/hooks/useLocaleFormatting';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { getDreamThemeLabel, getDreamTypeLabel } from '@/apps/dreamer/core/dream/labels';
import { isDreamAnalyzed } from '@/apps/dreamer/features/journal/usage';
import { getDreamOriginalImageSource } from '@/apps/dreamer/core/dream/images';
import { shouldShowCompletedJournalReading } from '@/apps/dreamer/features/journal/illustrationPolicy';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';

/**
 * Another dream's page as it lies in the journal, drawn so it can be turned to: the top of
 * its dream page as that page sets it, at the same sizes and places (its running head, its
 * name, date and details, on the plate of its illustration when it has one; once read, its
 * seal bearing those details and its reading; its story under "My story", then its
 * actions), so that once turned to, the dream page takes its place without anything moving.
 * It runs none of the page's work and offers none of its controls. On two facing pages it
 * draws both, or the one `side` a leaf of the turn shows: on the left the plate or the name
 * with the dream's quote, on the right the reading and the story.
 */
export function JournalPagePreview({ dream, folio, height, side }: {
  dream: DreamAnalysis;
  folio?: number;
  height: number;
  side?: 'left' | 'right';
}) {
  const window = useContentWindow();
  const spread = useJournalSpread();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const { colors, mode } = useTheme();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const { formatDreamDate, formatDreamTime, formatDreamStamp } = useLocaleFormatting();
  const media = useDreamMedia(dream);
  const coverPlaceholder = useDreamCoverPlaceholder(dream);
  const [introHeight, setIntroHeight] = useState<number | null>(null);

  // The dream page's own measures.
  const { compact: compactTextScale, title: titleTextScale } = sealTextScales(window.fontScale);
  const metadataTextStyle = { fontSize: 14 * compactTextScale, lineHeight: 20 * compactTextScale };
  const headingPadding = insets.top + SEAL_NAME_TOP - RUNNING_HEAD_HEIGHT - RUNNING_HEAD_GAP;
  const isAnalyzed = isDreamAnalyzed(dream);
  const showReading = shouldShowCompletedJournalReading(dream.analysisStatus, isAnalyzed);
  const typeLabel = getDreamTypeLabel(dream.dreamType, t) ?? dream.dreamType;
  const themeLabel = getDreamThemeLabel(dream.theme, t) ?? dream.theme;
  const typeShown = Boolean(dream.dreamType && (dream.dreamType !== 'Symbolic Dream' || isAnalyzed));

  // An illustrated dream opens on its plate, as its page does, unless its picture cannot be
  // had; the picture, from the same source and cache as the dream page, shows once resolved,
  // over the painting its card holds. At the top of the page, where a turned-to page opens, it
  // rests undrifted, enlarged as the page's own painting is for its tilt.
  const plated = Boolean(dream.imageUrl?.trim()) && !(media.error && !media.imageUrl);
  const cover = plated ? getDreamOriginalImageSource(dream, media) : null;
  // Two facing pages hold their plate still: it does not drift with the reading beside it.
  const coverTravel = spread ? 0 : Math.round(height * 0.06);

  // On two facing pages the journal's name heads the right-hand page instead.
  const head = <JournalRunningHead label={plated || spread ? undefined : t('nav.sidebar_tagline')} />;
  // An analysed dream's seal follows its story and carries the details.
  const sealMark = showReading && dream.theme && dream.theme in SEAL_EMBLEMS ? {
    theme: dream.theme,
    legend: [typeShown ? typeLabel : null, themeLabel]
      .filter(Boolean).join(' · '),
  } : null;
  const entryTitle = dream.title || t('journal.detail.untitled_dream');
  const headingText = showReading && !spread && !plated && repeatsOpening(entryTitle, dream.transcript)
    ? formatDreamDate(dream.id) : entryTitle;
  const heading = (
    <View className="w-full self-center" style={{ maxWidth: BOOK_MEASURE - 32 }}
      onLayout={({ nativeEvent: { layout } }) => setIntroHeight(layout.height)}>
      <View className="mx-2" style={{ marginBottom: showReading ? SEAL_HEADING_GAP : 28 }}>
        <View>
          <Text allowFontScaling={false} style={{ fontSize: 26 * titleTextScale, lineHeight: 32 * titleTextScale }}
            className="mb-2 font-display-semibold text-[26px] leading-8 text-ivory">
            {headingText}
          </Text>
        </View>
        {showReading ? null : (
          <View className="mb-5 flex-row items-center justify-between gap-3">
            <Text allowFontScaling={false} style={{ fontSize: 13 * compactTextScale, lineHeight: 20 * compactTextScale }}
              className="shrink font-serif-italic text-[13px] leading-5 text-ivory-muted">
              {formatDreamDate(dream.id)} · {formatDreamTime(dream.id)}
            </Text>
          </View>
        )}
        {sealMark || (!typeShown && !themeLabel) ? null : <View className="flex-row flex-wrap items-center gap-x-2.5 gap-y-2">
          {typeShown ? (
            <Text allowFontScaling={false} style={metadataTextStyle}
              className="max-w-full shrink font-serif-italic text-[14px] text-ivory-muted">{typeLabel}</Text>
          ) : null}
          {typeShown && themeLabel ? <BookStar size={3} opacity={0.7} /> : null}
          {themeLabel ? (
            <Text allowFontScaling={false} style={metadataTextStyle}
              className="max-w-full shrink font-serif-italic text-[14px] text-ivory-muted">{themeLabel}</Text>
          ) : null}
        </View>}
      </View>
      {spread && showReading ? <DreamQuote dream={dream} align="start" className="mx-2 mt-4 mb-6" /> : null}
    </View>
  );

  // Match the reading order and sizes on the live page during a page turn.
  const body = (
    <>
      <View className="mt-2 mb-5">
        <View className="px-2">
          <BookSectionMark label={t('journal.original_transcript')} scale={compactTextScale} className="mb-5" />
          <CollapsibleStory text={dream.transcript} />
        </View>
      </View>

      {showReading ? (
        <>
          <SavedDreamMoment phase="read" artworkScale={READING_SEAL_SCALE} still wordsLine={false} sealing={sealMark ? { mark: sealMark, settled: true } : null}
            date={formatDreamStamp(dream.id)} />
          <JournalSealShare />
          <DreamAnalysisContent dream={dream} withQuote={!spread} />
        </>
      ) : null}

      <BookOrnament className="mt-3 mb-4" />
      <View className="mb-1 flex-row flex-wrap items-center justify-center">
        <View className="min-h-[44px] flex-row items-center justify-center gap-2 px-4">
          <IconSymbol name={dream.isFavorite ? 'heart.fill' : 'heart'} size={18} color={noctalia.accent.text} />
          <Text className="font-serif-italic text-[16px] text-ivory">
            {dream.isFavorite ? t('journal.detail.favorite.on') : t('journal.detail.favorite.off')}
          </Text>
        </View>
        <View className="h-5 w-px bg-line" />
        <View className="min-h-[44px] flex-row items-center justify-center gap-2 px-4">
          <IconSymbol name="square.and.arrow.up" size={18} color={noctalia.accent.text} />
          <Text className="font-serif-italic text-[16px] text-ivory">{t('journal.detail.share.button_default')}</Text>
        </View>
      </View>
      <View className="flex-row items-center justify-center self-center">
        <JournalEditLink />
        <View className="h-5 w-px bg-line" />
        <View className="min-h-[44px] flex-row items-center justify-center gap-1.5 px-3">
          <IconSymbol name="trash" size={16} color={noctalia.status.danger.icon} />
          <Text className="font-serif-italic text-[15px] text-danger-on">{t('journal.menu.delete')}</Text>
        </View>
      </View>
      <JournalFolio folio={folio} className="mt-8" />
    </>
  );
  const plate = (
    <JournalCoverPlate height={height} titleHeight={introHeight} head={head}
      picture={(
        <View style={{ position: 'absolute', left: 0, right: 0, top: -coverTravel, bottom: -coverTravel }}>
          <PaintingAtRest>
            {coverPlaceholder && (coverPlaceholder.cacheKey ?? coverPlaceholder.uri) !== (cover?.cacheKey ?? cover?.uri) ? (
              <Image source={coverPlaceholder} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />
            ) : null}
            {cover ? <Image source={cover} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" /> : null}
          </PaintingAtRest>
        </View>
      )}>
      {spread ? <View style={{ paddingRight: SPREAD_GUTTER - 16 }}>{heading}</View> : heading}
    </JournalCoverPlate>
  );
  // The left-hand page: the plate, or the way back and the name with the dream's quote.
  const leftPage = (
    <View className="flex-1 overflow-hidden bg-ink">
      <JournalPaper />
      {plated ? plate : (
        <View style={{ paddingTop: headingPadding }}>
          <View style={{ marginBottom: RUNNING_HEAD_GAP }}>{head}</View>
          <View className="px-4" style={{ paddingRight: SPREAD_GUTTER }}>{heading}</View>
        </View>
      )}
      <JournalPageEdges side="left" />
    </View>
  );
  // The right-hand page: the journal's name at its head, then the reading and the story.
  const rightPage = (
    <View className="flex-1 overflow-hidden bg-ink">
      <JournalPaper />
      <View style={{ paddingTop: headingPadding }}>
        <View style={{ marginBottom: RUNNING_HEAD_GAP }}>
          <JournalRunningHead arrow={false} label={t('nav.sidebar_tagline')} />
        </View>
        <View className="w-full self-center px-4 pb-6" style={{ maxWidth: BOOK_MEASURE, paddingLeft: SPREAD_GUTTER }}>
          {body}
        </View>
      </View>
      <JournalPageEdges side="right" />
    </View>
  );

  if (spread) {
    return (
      <DecorativeCopy>
        <View className="flex-1 overflow-hidden bg-ink" accessible={false} importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden {...(Platform.OS === 'web' ? { 'aria-hidden': true, inert: true } : {})}>
          {side === 'left' ? leftPage : side === 'right' ? rightPage : (
            <>
              <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: spread.spine }}>{leftPage}</View>
              <View style={{ position: 'absolute', top: 0, bottom: 0, left: spread.spine, right: 0 }}>{rightPage}</View>
            </>
          )}
        </View>
      </DecorativeCopy>
    );
  }

  return (
    <DecorativeCopy>
      <View className="flex-1 overflow-hidden bg-ink" accessible={false} importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden {...(Platform.OS === 'web' ? { 'aria-hidden': true, inert: true } : {})}>
        <JournalPaper />
        {/* The plate fills the page at least: what follows it on the dream page lies below. */}
        {plated ? plate : (
          <View style={{ paddingTop: headingPadding }}>
            <View style={{ marginBottom: RUNNING_HEAD_GAP }}>{head}</View>
            <View className="w-full self-center px-4 pb-6" style={{ maxWidth: BOOK_MEASURE }}>
              {heading}
              {body}
            </View>
          </View>
        )}
        <JournalPageEdges />
      </View>
    </DecorativeCopy>
  );
}
