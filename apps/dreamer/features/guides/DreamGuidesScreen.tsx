import React, { useCallback, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useGuideReading } from '@/apps/dreamer/features/guides/useGuideReading';
import { GUIDE_READING_IDS, guideReadingStatus } from '@/apps/dreamer/features/guides/reading';
import { getGuideReadingCopy } from '@/apps/dreamer/features/guides/readingCopy';
import { retryGuideReading } from '@/apps/dreamer/features/guides/readingStore';
import { DreamGuideCard } from '@/apps/dreamer/features/guides/DreamGuideCard';
import { BOOK_MEASURE } from '@/apps/dreamer/features/journal/ui/JournalBook';
import { DreamerArtworkWindow } from '@/shared/ui/DreamerBackground';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { ThemeLayout } from '@/shared/design/journalTheme';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { Fonts } from '@/shared/design/theme';
import { ScrollPerfProvider } from '@/apps/dreamer/core/ui/ScrollPerfContext';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { getTabletTabLayout } from '@/shared/design/layout';
import { useTheme } from '@/shared/design/ThemeContext';
import { useScrollIdle } from '@/apps/dreamer/core/ui/useScrollIdle';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { getDreamGuideCopy } from '@/apps/dreamer/features/guides/copy';
import type { DreamGuideLanguage } from '@/apps/dreamer/features/guides/types';
import { getGeneralDreamGuides, getImportantDreamGuides } from '@/apps/dreamer/features/guides/service';
import { getAllSymbols } from '@/apps/dreamer/features/symbols/dictionary';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HeaderScrollView, useHeaderScroll } from '@/shared/ui/headerStretch';
import { TypeScale } from '@/shared/design/typeScale';

/** Two columns of guides, each still a comfortable reading width. */
const TWO_COLUMNS_MAX_WIDTH = 1000;
const COLUMN_GAP = 40;

export function DreamGuidesScreen() {
  // This screen's own scroll, published to its header painting and title.
  const onHeaderScroll = useHeaderScroll();
  const { colors, mode } = useTheme();
  const insets = useSafeAreaInsets();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const { currentLang, t } = useTranslation();
  const language = (currentLang ?? 'en') as DreamGuideLanguage;
  const copy = getDreamGuideCopy(language);
  const generalGuides = getGeneralDreamGuides();
  const symbolGuides = getImportantDreamGuides();
  const scrollPerf = useScrollIdle();
  const reading = useGuideReading();
  const readingCopy = getGuideReadingCopy(language);
  const completedCount = Object.values(reading.entries).filter(entry => entry?.completedAt).length;
  const resumeGuide = [...generalGuides, ...symbolGuides].filter(guide => {
    const entry = reading.entries[guide.id];
    return entry && !entry.completedAt;
  }).sort((a, b) => reading.entries[b.id]!.updatedAt - reading.entries[a.id]!.updatedAt)[0];

  const { width, height, fontScale } = useContentWindow();
  const { twoColumns } = getTabletTabLayout(width, height, fontScale);
  const column = useMemo(() => twoColumns
    ? { width: Math.floor((Math.min(TWO_COLUMNS_MAX_WIDTH, width - ThemeLayout.spacing.lg20 * 2) - COLUMN_GAP) / 2) }
    : undefined, [twoColumns, width]);
  // The last row closes its section without a rule under it.
  const beforeLastRow = (index: number, count: number) => index < count - (twoColumns ? count % 2 || 2 : 1);

  const handleGuidePress = useCallback((id: string) => {
    router.push({ pathname: '/dream-guide/[id]', params: { id } });
  }, []);
  // Resuming opens the guide at its bookmark, not at its top.
  const resumeReading = useCallback((id: string) => {
    router.push({ pathname: '/dream-guide/[id]', params: { id, resume: '1' } });
  }, []);

  return (
    <ScrollPerfProvider activity={scrollPerf.activity}>
      <View
        style={[styles.container, { backgroundColor: noctalia.screen.background }]}
        testID="screen.dreamGuides"
      >
        <HeaderScrollView
          style={styles.scrollView}
          onScroll={onHeaderScroll}
          scrollEventThrottle={16}
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={[
            styles.scrollContent,
            { paddingTop: insets.top + 20, paddingBottom: insets.bottom + ThemeLayout.spacing.xl },
          ]}
          showsVerticalScrollIndicator={false}
          onScrollBeginDrag={scrollPerf.onScrollBeginDrag}
          onScrollEndDrag={scrollPerf.onScrollEndDrag}
          onMomentumScrollBegin={scrollPerf.onMomentumScrollBegin}
          onMomentumScrollEnd={scrollPerf.onMomentumScrollEnd}
        >
          <DreamerArtworkWindow scene="path" style={{ marginHorizontal: -20 }} bleedTop={insets.top + 20} />
          {/* On a wide window the guides keep a reading measure under the full-width artwork. */}
          <View style={[styles.measure, twoColumns && styles.wideMeasure]}>
            <View style={styles.headerRow}>
              <Pressable
                onPress={() => router.back()}
                accessibilityRole="button"
                accessibilityLabel={t('navigation.back')}
                style={[
                  styles.backButton,
                  { backgroundColor: noctalia.surface.raised, borderColor: noctalia.surface.border },
                ]}
              >
                <IconSymbol name="chevron.left" size={21} color={noctalia.text.secondary} />
              </Pressable>
              <Text selectable accessibilityRole="header" style={[styles.title, { color: noctalia.text.primary }]}>
                {copy.screenTitle}
              </Text>
            </View>

            <View style={[styles.intro, twoColumns && styles.introColumns]}>
              <Text selectable style={[styles.subtitle, column, { color: noctalia.text.secondary }]}>
                {copy.screenSubtitle}
              </Text>

              {reading.ready ? <View style={[styles.readingProgress, column]}>
                <Text testID="guides.reading.summary" accessibilityLiveRegion="polite" style={[styles.subtitle, { color: noctalia.text.primary }]}>{readingCopy.progress(completedCount)}</Text>
                {/* One step per guide, filled once it is completed; the sentence above says it. */}
                <View accessible={false} style={styles.meter}>
                  {GUIDE_READING_IDS.map((id, index) => (
                    <View key={id} style={[styles.meterStep, { backgroundColor: index < completedCount ? noctalia.accent.base : noctalia.surface.border }]} />
                  ))}
                </View>
                {resumeGuide ? <Pressable accessibilityRole="button" testID="guides.reading.resume"
                  accessibilityLabel={`${readingCopy.resume}. ${resumeGuide[language].title}`}
                  onPress={() => resumeReading(resumeGuide.id)}
                  style={({ pressed }) => [styles.resumeCard, { backgroundColor: noctalia.surface.raised, borderColor: noctalia.surface.border }, pressed && styles.pressed]}>
                  <View accessible={false} style={[styles.resumeIcon, { backgroundColor: noctalia.surface.soft }]}>
                    <IconSymbol name="book.closed.fill" size={18} color={noctalia.accent.text} />
                  </View>
                  <View style={styles.resumeCopy}>
                    <Text style={[styles.resumeLabel, { color: noctalia.accent.text }]}>{readingCopy.resume}</Text>
                    <Text style={[styles.resumeTitle, { color: noctalia.text.primary }]}>{resumeGuide[language].title}</Text>
                  </View>
                  <View accessible={false}>
                    <IconSymbol name="chevron.right" size={18} color={noctalia.text.tertiary} />
                  </View>
                </Pressable> : null}
              </View> : null}
            </View>
            {reading.error ? <View style={styles.readingProgress}>
              <Text accessibilityRole="alert" style={[styles.dictionaryBody, { color: noctalia.text.secondary }]}>{readingCopy.pending}</Text>
              <Pressable accessibilityRole="button" onPress={() => { void retryGuideReading(reading.scope); }} style={styles.readingAction}><Text style={{ color: noctalia.accent.text }}>{readingCopy.retry}</Text></Pressable>
            </View> : null}

            <View>
              <Text accessibilityRole="header" style={[styles.sectionLabel, { color: noctalia.accent.text }]}>
                {copy.practicalLabel}
              </Text>
              <View style={twoColumns ? styles.guideColumns : undefined}>
                {generalGuides.map((guide, index) => (
                  <DreamGuideCard
                    key={guide.id}
                    guide={guide}
                    language={language}
                    progressLabel={reading.ready ? readingCopy.status[guideReadingStatus(reading.entries[guide.id])] : undefined}
                    status={reading.ready ? guideReadingStatus(reading.entries[guide.id]) : undefined}
                    onPress={handleGuidePress}
                    showSeparator={beforeLastRow(index, generalGuides.length)}
                    style={column}
                  />
                ))}
              </View>
            </View>

            <View
              style={[
                styles.dictionaryCard,
                twoColumns && styles.dictionaryCardWide,
                { backgroundColor: noctalia.surface.raised, borderColor: noctalia.surface.border },
              ]}
            >
              <View style={[styles.dictionaryCopy, twoColumns && styles.dictionaryCopyWide]}>
                <View style={styles.dictionaryHeader}>
                  <View accessible={false} style={styles.dictionaryIcon}>
                    <IconSymbol name="book.closed.fill" size={26} color={noctalia.accent.text} />
                  </View>
                  <Text style={[styles.dictionaryTitle, { color: noctalia.text.primary }]}>
                    {copy.dictionaryTitle}
                  </Text>
                </View>
                <Text style={[styles.dictionaryBody, { color: noctalia.text.secondary }]}>
                  {copy.dictionaryBody(getAllSymbols().length)}
                </Text>
              </View>
              <Pressable
                onPress={() => router.push('/symbol-dictionary')}
                accessibilityRole="button"
                testID="btn.dreamGuides.dictionary"
                style={({ pressed }) => [
                  styles.dictionaryButton,
                  { backgroundColor: noctalia.action.primary, borderColor: noctalia.action.primaryBorder },
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.dictionaryButtonText, { color: noctalia.action.primaryText }]}>
                  {copy.dictionaryCta}
                </Text>
                <View accessible={false}>
                  <IconSymbol name="arrow.right" size={17} color={noctalia.action.primaryText} />
                </View>
              </Pressable>
            </View>

            <View>
              <Text accessibilityRole="header" style={[styles.sectionLabel, { color: noctalia.accent.text }]}>
                {copy.symbolGuidesLabel}
              </Text>
              <View style={twoColumns ? styles.guideColumns : undefined}>
                {symbolGuides.map((guide, index) => (
                  <DreamGuideCard
                    key={guide.id}
                    guide={guide}
                    language={language}
                    progressLabel={reading.ready ? readingCopy.status[guideReadingStatus(reading.entries[guide.id])] : undefined}
                    status={reading.ready ? guideReadingStatus(reading.entries[guide.id]) : undefined}
                    metaLabel={copy.symbolCount(guide.symbols.length)}
                    onPress={handleGuidePress}
                    showSeparator={beforeLastRow(index, symbolGuides.length)}
                    style={column}
                  />
                ))}
              </View>
            </View>
          </View>
        </HeaderScrollView>
      </View>
    </ScrollPerfProvider>
  );
}

const styles = StyleSheet.create({
  readingProgress: { gap: 12 },
  measure: {
    width: '100%',
    maxWidth: BOOK_MEASURE,
    alignSelf: 'center',
    gap: ThemeLayout.spacing.lg20,
  },
  wideMeasure: { maxWidth: TWO_COLUMNS_MAX_WIDTH },
  intro: { gap: ThemeLayout.spacing.lg20 },
  introColumns: { flexDirection: 'row', gap: COLUMN_GAP },
  guideColumns: { flexDirection: 'row', flexWrap: 'wrap', columnGap: COLUMN_GAP },
  meter: {
    flexDirection: 'row',
    gap: 4,
  },
  meterStep: {
    flex: 1,
    height: 4,
    borderRadius: 2,
  },
  resumeCard: {
    minHeight: 64,
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  resumeIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resumeCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  resumeLabel: {
    fontFamily: Fonts.outfit.bold,
    fontSize: TypeScale.caption.fontSize,
    lineHeight: 16,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  resumeTitle: {
    fontFamily: Fonts.fraunces.semiBold,
    fontSize: TypeScale.body.fontSize,
    lineHeight: TypeScale.body.lineHeight,
  },
  readingAction: { minHeight: 44, justifyContent: 'center' },
  container: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: ThemeLayout.spacing.lg20,
    paddingBottom: ThemeLayout.spacing.xl,
    gap: ThemeLayout.spacing.lg20,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    minWidth: 0,
    fontFamily: Fonts.fraunces.bold,
    fontSize: TypeScale.h1.fontSize,
    lineHeight: TypeScale.h1.lineHeight,
  },
  subtitle: {
    fontFamily: Fonts.outfit.regular,
    fontSize: TypeScale.body.fontSize,
    lineHeight: TypeScale.body.lineHeight,
  },
  sectionLabel: {
    fontFamily: Fonts.outfit.bold,
    fontSize: TypeScale.bodySm.fontSize,
    lineHeight: 20,
    marginBottom: 4,
  },
  dictionaryCard: {
    borderRadius: 20,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: ThemeLayout.spacing.md,
    gap: 12,
  },
  dictionaryCardWide: { flexDirection: 'row', alignItems: 'center', padding: ThemeLayout.spacing.lg20, gap: ThemeLayout.spacing.lg },
  dictionaryCopy: { gap: 12 },
  dictionaryCopyWide: { flex: 1, gap: 4 },
  dictionaryHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  dictionaryIcon: {
    width: 28,
    minHeight: 26,
    flexShrink: 0,
    alignItems: 'center',
  },
  dictionaryTitle: {
    flex: 1,
    minWidth: 0,
    fontFamily: Fonts.fraunces.semiBold,
    fontSize: TypeScale.h3.fontSize,
    lineHeight: TypeScale.h3.lineHeight,
  },
  dictionaryBody: {
    marginLeft: 40,
    fontFamily: Fonts.outfit.regular,
    fontSize: TypeScale.bodySm.fontSize,
    lineHeight: 21,
  },
  dictionaryButton: {
    minHeight: 44,
    borderRadius: 15,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  dictionaryButtonText: {
    flexShrink: 1,
    minWidth: 0,
    fontFamily: Fonts.outfit.bold,
    fontSize: TypeScale.bodySm.fontSize,
    lineHeight: TypeScale.bodySm.lineHeight,
  },
  pressed: {
    opacity: 0.82,
  },
});
