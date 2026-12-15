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

/**
 * The dream's own line, as the reading ends on it: set apart like the last page of a
 * chapter, centred under an ornament. On two facing pages it stands under the dream's name
 * on the left-hand page instead, set as an epigraph (`align="start"`).
 */
export function DreamQuote({ dream, align = 'center', className = '' }: {
  dream: DreamAnalysis;
  align?: 'center' | 'start';
  className?: string;
}) {
  const { t } = useTranslation();
  const tid = useLiveTestID();
  const quote = dream.shareableQuote?.trim();
  if (!quote) return null;
  const centred = align === 'center';
  return (
    <View className={`gap-3 ${centred ? 'items-center px-2' : 'items-start'} ${className}`}>
      {centred ? <BookOrnament /> : <View accessible={false} className="h-px w-8 bg-champagne opacity-40" />}
      <Text testID={tid(TID.Text.DreamDetailQuote)} style={centred ? undefined : userTextDirectionStyle(quote)}
        className={`font-serif-italic text-[18px] leading-7 text-ivory ${centred ? 'text-center' : ''}`}>{t('common.quoted', { text: quote })}</Text>
      {isPoeticDreamQuote(dream) ? (
        <Text className={`font-serif-italic text-[13px] text-ivory-muted ${centred ? 'text-center' : ''}`}>
          {t('journal.detail.quote_attribution')}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * The complete saved reading belongs to the dream, including its reflection prompts.
 * Act II of the dream story opens with the
 * dream's symbols as a constellation and the reading in chapters, ending on its quote.
 * It is set as the rest of the page is, as a book: serif body text, justified, and parts
 * opened by an ornament. Each symbol is followed through the journal: it opens its page,
 * with the dreams it went through.
 */
export function DreamAnalysisContent({ dream, reveal = false, withQuote = true, onLayout, onInterpretationLayout }: {
  dream: DreamAnalysis;
  /** The reading ends on the dream's quote, unless the page sets it elsewhere (beside its name). */
  withQuote?: boolean;
  /** The reading landed while this screen was watching: play the reveal once. */
  reveal?: boolean;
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

  return (
    <View testID={tid(TID.Component.DreamDetailReadingZone)} onLayout={onLayout} className="mx-2 mb-8 gap-5">
      <BookSectionMark label={t('journal.detail.zone.reading')} testID={tid(TID.Text.DreamDetailReadingZone)} />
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
      {dream.reflectionQuestions?.length ? (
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
      ) : null}
      {withQuote && dream.shareableQuote?.trim() ? (
        <Chapter className="mt-4">
          <DreamQuote dream={dream} />
        </Chapter>
      ) : null}
      {decorative ? null : (
        <DreamSymbolSheet index={symbolIndex} dream={dream} linkKey={openSymbol}
          onSelect={setOpenSymbol} onClose={() => setOpenSymbol(null)} />
      )}
    </View>
  );
}
