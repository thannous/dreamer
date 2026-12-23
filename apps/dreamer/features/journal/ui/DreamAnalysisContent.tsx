import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, useWindowDimensions, View, type ViewProps } from 'react-native';
import { router } from 'expo-router';
import { getDreamRouteParams } from '@/apps/dreamer/core/dream/route';
import { chatSuggestion } from '@/apps/dreamer/features/chat/suggestions';
import { MarkdownText } from '@/apps/dreamer/core/ui/MarkdownText';
import { useDreamsData } from '@/apps/dreamer/features/journal/DreamsContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { isPoeticDreamQuote } from '@/apps/dreamer/core/dream/quote';
import { markPerformance, markPerformanceAfterFrames, performanceTraceId } from '@/shared/platform/performanceTrace';
import { getSymbolIndex, isNewPersonalSymbol, readingSymbols } from '@/apps/dreamer/features/symbols/links';
import { TID } from '@/shared/platform/testIDs';
import { useIsDecorativeCopy, useLiveTestID } from './DecorativeCopy';
import { JournalReadingLayout } from './JournalReadingLayout';
import { BookOrnament, BookSectionMark, BookStar, BookSubheading, useBookBody } from './JournalBook';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { PressableScale } from '@/shared/ui/motion';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { useTheme } from '@/shared/design/ThemeContext';
import { DreamSymbolConstellation, MAX_CONSTELLATION_STARS } from '@/apps/dreamer/features/journal/story/DreamSymbolConstellation';
import { DreamSymbolEntry } from '@/apps/dreamer/features/journal/symbols/DreamSymbolEntry';
import { DreamSymbolSheet } from '@/apps/dreamer/features/journal/symbols/DreamSymbolSheet';
import { userTextDirectionStyle } from '@/apps/dreamer/core/dream/textDirection';

/** Ready text is readable immediately; the decorative constellation has its own timeline. */
function Chapter({ className, testID, onLayout, children }: {
  className?: string;
  testID?: string;
  onLayout?: ViewProps['onLayout'];
  children: React.ReactNode;
}) {
  return <View className={className} testID={testID} onLayout={onLayout}>{children}</View>;
}

/** The dream's epigraph sits below its title, on both the live and turning pages. */
export function DreamQuote({ dream }: { dream: DreamAnalysis }) {
  const { t } = useTranslation();
  const tid = useLiveTestID();
  const italic = useBookBody(true);
  const quote = dream.shareableQuote?.trim();
  if (!quote) return null;
  return (
    <View className="w-full max-w-[440px] self-center items-center gap-2 px-4 pb-4">
      <BookOrnament width={24} />
      <Text testID={tid(TID.Text.DreamDetailQuote)}
        style={[italic, userTextDirectionStyle(quote), { textAlign: 'center', lineHeight: 26 }]}>
        {t('common.quoted', { text: quote })}
      </Text>
      {isPoeticDreamQuote(dream) ? (
        <Text className="text-center font-serif-italic text-[13px] leading-[18px] text-ivory-muted">
          {t('journal.detail.quote_attribution')}
        </Text>
      ) : null}
    </View>
  );
}

/** Read the interpretation and its questions before exploring the dream's symbols. */
export function DreamAnalysisContent({ dream, seal, reveal = false, textOnly = false, onLayout, onInterpretationLayout }: {
  dream: DreamAnalysis;
  /** The dated seal and its share action close the interpretation, even without questions. */
  seal?: React.ReactNode;
  /** The reading landed while this screen was watching: play the reveal once. */
  reveal?: boolean;
  /** Only the interpretation and its emotions, for a drawn copy whose page ends there. */
  textOnly?: boolean;
  onLayout?: ViewProps['onLayout'];
  /** Position of ready text within this reading, independent of decorative stars. */
  onInterpretationLayout?: ViewProps['onLayout'];
}) {
  const { t, currentLang } = useTranslation();
  const { dreams } = useDreamsData();
  const symbolIndex = useMemo(() => getSymbolIndex(dreams, currentLang), [currentLang, dreams]);
  const [listExpanded, setListExpanded] = useState(false);
  const { fontScale } = useWindowDimensions();
  const { colors } = useTheme();
  const [openSymbol, setOpenSymbol] = useState<string | null>(null);
  const tid = useLiveTestID();
  const decorative = useIsDecorativeCopy();
  const body = useBookBody();
  const question = useBookBody(true);
  const symbols = readingSymbols(dream.symbols, symbolIndex).map(item => {
    const { insight, linked } = item;
    // Keep historical prose intact. Reuse an existing localized label for navigation.
    if (!linked?.personalKey || !insight.language || insight.language === currentLang) return item;
    return { ...item, insight: { ...insight, name: linked.name } };
  });
  const stars = symbols.map(({ insight, linked }) => ({
    name: insight.name.trim(),
    count: linked?.appearances.length ?? 1,
    fresh: linked ? isNewPersonalSymbol(linked) : false,
    symbol: linked,
  }));
  // Every symbol must be reachable even if the picture cannot fit or link them all.
  const showMap = fontScale < 1.5 && stars.length > 0 && stars.length <= MAX_CONSTELLATION_STARS
    && stars.every(star => star.symbol);
  const emotions = dream.emotions?.map(item => ({ name: item.name, text: item.insight }));
  useEffect(() => {
    if (decorative || !dream.analysisRequestId) return;
    const details = { trace: performanceTraceId(dream.analysisRequestId), reveal_delay_ms: 0 };
    markPerformance('analysis.text_committed', details);
    return markPerformanceAfterFrames('analysis.reveal_window_elapsed', details);
  }, [decorative, dream.analysisRequestId]);

  const analysis = (
    <>
      <BookSectionMark label={t('journal.detail.zone.reading')} testID={tid(TID.Text.DreamDetailReadingZone)} />
      <Chapter testID={tid('component.dreamDetail.interpretation')} onLayout={onInterpretationLayout}>
        <MarkdownText variant="reading" style={body}>{dream.interpretation ?? ''}</MarkdownText>
      </Chapter>
      {emotions?.length ? (
        <Chapter className="mt-3 gap-4">
          <BookSubheading>{t('journal.detail.emotions_header')}</BookSubheading>
          {emotions.map((item, index) => (
            <View key={`${item.name}-${index}`} className="gap-1">
              <Text className="shrink font-serif-bold-italic text-[17px] leading-6 text-ivory">{item.name}</Text>
              <MarkdownText variant="reading" style={body}>{item.text}</MarkdownText>
            </View>
          ))}
        </Chapter>
      ) : null}
    </>
  );
  const questions = dream.reflectionQuestions?.length ? (
    <Chapter className="mt-3">
      <View testID={tid(TID.Component.DreamDetailReflectionZone)} className="gap-3">
        <BookSubheading>{dream.reflectionQuestions.length === 1 ? t('journal.symbols.reflection') : t('journal.detail.reflection_header')}</BookSubheading>
        {dream.reflectionQuestions.map((item, index) => {
          const mode = `reflection-${index}`;
          return (
            <View key={index} className="gap-1">
              <MarkdownText variant="reading" style={question}>{dream.reflectionQuestions?.length === 1 ? item : `${index + 1}. ${item}`}</MarkdownText>
              {chatSuggestion(undefined, mode, dream.reflectionQuestions, t) ? (
                <Pressable testID={tid(`btn.dreamDetail.reflect.${index}`)} disabled={decorative}
                  onPress={decorative ? undefined : () => router.push({
                    pathname: '/dream-chat/[id]', params: { ...getDreamRouteParams(dream), mode },
                  })}
                  accessibilityRole="button" accessibilityLabel={`${t('dream_chat.draft.respond')} · ${item}`}
                  accessibilityHint={t('dream_chat.draft.hint')}
                  className="min-h-11 flex-row items-center gap-2 self-start rounded-full border border-champagne-soft px-4 py-2 active:bg-champagne-soft">
                  <BookStar size={6} />
                  <Text className="shrink font-sans-medium text-[15px] leading-5 text-champagne-on">{t('dream_chat.draft.respond')}</Text>
                </Pressable>
              ) : null}
            </View>
          );
        })}
      </View>
    </Chapter>
  ) : null;
  const symbolSection = (
    <>
      {showMap ? (
        <DreamSymbolConstellation stars={stars} play={reveal} onOpen={decorative ? undefined : setOpenSymbol} />
      ) : null}
      {symbols.length ? (
        <Chapter className="gap-4">
          {showMap ? (
            <PressableScale testID={tid('btn.dreamDetail.symbolList')}
              accessibilityRole="button" accessibilityState={{ expanded: listExpanded }}
              aria-expanded={listExpanded} onPress={() => setListExpanded(value => !value)}
              className="min-h-11 max-w-full flex-row items-center gap-2 self-center rounded-full border border-line px-4 py-2">
              <IconSymbol name="list.bullet.rectangle.fill" size={16} color={colors.accentText} />
              <Text className="shrink font-sans-medium text-[15px] text-champagne-on">
                {t('journal.detail.symbols_header')} · {symbols.length}
              </Text>
              <IconSymbol name={listExpanded ? 'chevron.up' : 'chevron.down'} size={16} color={colors.accentText} />
            </PressableScale>
          ) : <BookSubheading>{t('journal.detail.symbols_header')}</BookSubheading>}
          {!showMap || listExpanded ? symbols.map(({ insight, linked }, index) => (
            <DreamSymbolEntry key={insight.name + index} insight={insight} symbol={linked} index={symbolIndex}
              body={body} onOpen={decorative ? undefined : setOpenSymbol} />
          )) : null}
        </Chapter>
      ) : null}
      {decorative ? null : (
        <DreamSymbolSheet index={symbolIndex} dream={dream} linkKey={openSymbol}
          onSelect={setOpenSymbol} onClose={() => setOpenSymbol(null)} />
      )}
    </>
  );

  return (
    <JournalReadingLayout testID={tid(TID.Component.DreamDetailReadingZone)} onLayout={onLayout}
      analysis={analysis} seal={textOnly ? null : seal} questions={textOnly ? null : questions} symbols={textOnly ? null : symbolSection} />
  );
}
