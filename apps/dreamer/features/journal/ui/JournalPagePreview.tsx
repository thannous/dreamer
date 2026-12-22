import { Image } from 'expo-image';
import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DreamAnalysisContent, DreamQuote } from '@/apps/dreamer/features/journal/ui/DreamAnalysisContent';
import { BOOK_MEASURE, BookOrnament, BookProse, BookSectionMark } from '@/apps/dreamer/features/journal/ui/JournalBook';
import { journalAppearance, journalCoverHeight } from './journalAppearance';
import { JournalReadingLayout } from './JournalReadingLayout';
import { JournalCoverHeading } from './JournalCoverHeading';
import { JournalCoverPlate } from '@/apps/dreamer/features/journal/ui/JournalCoverPlate';
import { JournalEditLink } from '@/apps/dreamer/features/journal/ui/JournalEditLink';
import { JournalSealShare } from '@/apps/dreamer/features/journal/share/JournalSealShare';
import { JournalFolio } from '@/apps/dreamer/features/journal/ui/JournalFolio';
import { JournalPageEdges } from '@/apps/dreamer/features/journal/ui/JournalPageEdges';
import { JournalPaper } from '@/apps/dreamer/features/journal/ui/JournalPaper';
import { JournalRunningHead, RUNNING_HEAD_GAP, RUNNING_HEAD_HEIGHT } from '@/apps/dreamer/features/journal/ui/JournalRunningHead';
import { DecorativeCopy } from '@/apps/dreamer/features/journal/ui/DecorativeCopy';
import { READING_SEAL_SCALE, SavedDreamMoment, useJournalSeal } from '@/apps/dreamer/features/journal/ui/SavedDreamMoment';
import { SEAL_HEADING_GAP, SEAL_NAME_TOP, sealTextScales } from '@/apps/dreamer/features/journal/story/sealMarks';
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
import { isDreamAnalyzed } from '@/apps/dreamer/features/journal/usage';
import { getDreamOriginalImageSource, getPictureCachePolicy } from '@/apps/dreamer/core/dream/images';
import { shouldShowCompletedJournalReading } from '@/apps/dreamer/features/journal/illustrationPolicy';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';

/** How far down its page a likeness is drawn: its story, what comes next to it, then everything. */
const STORY = 0;
const NEXT = 1;
const WHOLE = 2;
/** The space left under what is drawn, into which the next block may come up. */
const TRAILING_SPACE = 40;

/**
 * Another dream's page as it lies in the journal, drawn so it can be turned to: the top of
 * its dream page as that page sets it, at the same sizes and places (its running head, its
 * name and date, painting or seal, then the story and any reading). It runs none of
 * the page's work and offers none of its controls. A spread can show just one leaf.
 * What the page's foot cuts off is not drawn: the story alone fills most pages.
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
  const { colors, mode, ambience } = useTheme();
  const ink = journalAppearance(mode, ambience);
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const { formatDreamDate, formatDreamTime, formatDreamStamp } = useLocaleFormatting();
  const media = useDreamMedia(dream);
  const coverPlaceholder = useDreamCoverPlaceholder(dream);
  const [introHeight, setIntroHeight] = useState<number | null>(null);
  const bodyRef = useRef<ViewInstance | null>(null);
  const [filled, setFilled] = useState({ id: dream.id, depth: STORY });
  const depth = filled.id === dream.id ? filled.depth : STORY;
  // A story that leaves room is followed, before the page is seen, by what comes after it.
  // Read again when the text is set anew: another width or text size, a font that came late.
  const fill = () => {
    const body = bodyRef.current;
    if (!body || depth === WHOLE || body.offsetTop + body.offsetHeight - TRAILING_SPACE >= height) return;
    setFilled({ id: dream.id, depth: depth + 1 });
  };
  useLayoutEffect(fill);

  // The dream page's own measures.
  const { compact: compactTextScale, title: titleTextScale } = sealTextScales(window.fontScale);
  const headingPadding = insets.top + SEAL_NAME_TOP - RUNNING_HEAD_HEIGHT - RUNNING_HEAD_GAP;
  const isAnalyzed = isDreamAnalyzed(dream);
  const showReading = shouldShowCompletedJournalReading(dream.analysisStatus, isAnalyzed);
  const pageSeal = useJournalSeal(dream, isAnalyzed);

  // An illustrated dream opens on its plate, as its page does, unless its picture cannot be
  // had; the picture, from the same source and cache as the dream page, shows once resolved,
  // over the painting its card holds. At the top of the page, where a turned-to page opens, it
  // rests undrifted, enlarged as the page's own painting is for its tilt.
  const hasPainting = Boolean(dream.imageUrl?.trim()) && !(media.error && !media.imageUrl);
  const cover = hasPainting ? getDreamOriginalImageSource(dream, media) : null;
  // The page drawn here changes with each turn: another dream's painting never waits on it.
  const recyclingKey = String(dream.id);
  // Two facing pages hold their plate still: it does not drift with the reading beside it.
  const coverHeight = journalCoverHeight(height, Boolean(spread));
  const coverTravel = spread ? 0 : Math.round(coverHeight * 0.06);

  // On two facing pages the journal's name heads the right-hand page instead.
  const head = <JournalRunningHead label={!ink.light || spread ? undefined : t('nav.sidebar_tagline')} />;
  const seal = (
    <View className="-mx-2">
      <SavedDreamMoment phase={showReading ? 'read' : 'saved'} artworkScale={READING_SEAL_SCALE}
        still wordsLine={false} sealing={pageSeal} date={formatDreamStamp(dream.id)} />
      <JournalSealShare />
    </View>
  );
  const entryTitle = dream.title || t('journal.detail.untitled_dream');
  const heading = (
    <View className="w-full self-center" style={{ maxWidth: BOOK_MEASURE - 32 }}
      onLayout={({ nativeEvent: { layout } }) => setIntroHeight(layout.height)}>
      <View className="mx-2" style={{ marginBottom: SEAL_HEADING_GAP }}>
        <JournalCoverHeading title={entryTitle} transcript={dream.transcript} date={formatDreamDate(dream.id)} time={formatDreamTime(dream.id)}
          titleScale={titleTextScale} dateScale={compactTextScale} />
      </View>
      {showReading ? <DreamQuote dream={dream} /> : null}
    </View>
  );

  const foot = (
    <>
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

  // Match the reading order and sizes on the live page during a page turn.
  const body = (
    <>
      <View className="mt-2 mb-5">
        <View className="px-2">
          <BookSectionMark label={t('journal.original_transcript')} scale={compactTextScale} className="mb-5" />
          <BookProse text={dream.transcript} />
        </View>
      </View>

      {depth === STORY ? null : showReading ? <DreamAnalysisContent dream={dream} seal={seal} textOnly={depth === NEXT} />
        : <JournalReadingLayout seal={seal} />}
      {depth === WHOLE ? foot : null}
    </>
  );
  const plate = (
    <JournalCoverPlate height={coverHeight} titleHeight={introHeight} head={head} sealTheme={dream.theme}
      picture={hasPainting ? (
        <View style={{ position: 'absolute', left: 0, right: 0, top: -coverTravel, bottom: -coverTravel }}>
          <PaintingAtRest>
            {coverPlaceholder ? (
              <Image source={coverPlaceholder} recyclingKey={recyclingKey} style={StyleSheet.absoluteFill} contentFit="cover"
                cachePolicy={getPictureCachePolicy(coverPlaceholder.uri)} />
            ) : null}
            {cover ? <Image source={cover} recyclingKey={recyclingKey} style={StyleSheet.absoluteFill} contentFit="cover"
              cachePolicy={getPictureCachePolicy(cover.uri)} /> : null}
          </PaintingAtRest>
        </View>
      ) : null}>
      {spread ? <View style={{ paddingRight: SPREAD_GUTTER - 16 }}>{heading}</View> : heading}
    </JournalCoverPlate>
  );
  // The left-hand page carries the same plate as the one-page layout.
  const leftPage = (
    <View className="flex-1 overflow-hidden" style={{ backgroundColor: ink.paper }}>
      <JournalPaper />
      {plate}
      <JournalPageEdges side="left" />
    </View>
  );
  // The right-hand page: the journal's name at its head, then the reading and the story.
  const rightPage = (
    <View className="flex-1 overflow-hidden" style={{ backgroundColor: ink.paper }}>
      <JournalPaper />
      <View style={{ paddingTop: headingPadding }}>
        <View style={{ marginBottom: RUNNING_HEAD_GAP }}>
          <JournalRunningHead arrow={false} label={t('nav.sidebar_tagline')} />
        </View>
        <View ref={bodyRef} onLayout={fill} className="w-full self-center px-4 pb-6" style={{ maxWidth: BOOK_MEASURE, paddingLeft: SPREAD_GUTTER }}>
          {body}
        </View>
      </View>
      <JournalPageEdges side="right" />
    </View>
  );

  if (spread) {
    return (
      <DecorativeCopy>
        <View className="flex-1 overflow-hidden" style={{ backgroundColor: ink.paper }} accessible={false} importantForAccessibility="no-hide-descendants"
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
      <View className="flex-1 overflow-hidden" style={{ backgroundColor: ink.paper }} accessible={false} importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden {...(Platform.OS === 'web' ? { 'aria-hidden': true, inert: true } : {})}>
        <JournalPaper />
        {plate}
        <View ref={bodyRef} onLayout={fill} className="w-full self-center px-4" style={{ maxWidth: BOOK_MEASURE }}>{body}</View>
        <JournalPageEdges />
      </View>
    </DecorativeCopy>
  );
}
