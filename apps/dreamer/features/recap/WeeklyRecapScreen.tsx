import { getDreamRouteParams } from '@/apps/dreamer/core/dream/route';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DreamerArtworkWindow } from '@/shared/ui/DreamerBackground';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { Reveal } from '@/shared/ui/motion';
import { ThemeLayout } from '@/shared/design/journalTheme';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { Fonts } from '@/shared/design/theme';
import { useDreamsData } from '@/apps/dreamer/features/journal/DreamsContext';
import { useTheme } from '@/shared/design/ThemeContext';
import { getFreeAnalysesNudge } from '@/apps/dreamer/features/quota/FreeAnalysesNudge';
import { useAuth } from '@/shared/auth/AuthContext';
import { useLocaleFormatting } from '@/apps/dreamer/core/hooks/useLocaleFormatting';
import { useQuota } from '@/apps/dreamer/features/quota/useQuota';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { isResumableAnalysisRequest } from '@/apps/dreamer/features/analysis/request';
import { getDreamThemeLabel, getEmotionFamilyLabel } from '@/apps/dreamer/core/dream/labels';
import { buildAnalysisPaywallHref } from '@/apps/dreamer/features/paywall/analysisOffer';
import { TID } from '@/shared/platform/testIDs';
import { requestStoreReviewIfDue } from '@/apps/dreamer/core/lib/storeReview';
import { buildWeeklyRecap } from '@/apps/dreamer/features/recap/weeklyRecap';
import { HeaderScrollView, useHeaderScroll } from '@/shared/ui/headerStretch';
import { withHeaderScroll } from '@/shared/ui/HeaderScrollScope';
import { TypeScale } from '@/shared/design/typeScale';

/**
 * "Your week in dreams": the Sunday-morning recap opened from the weekly push
 * or from the home screen. Everyone sees rhythm, theme, symbol and emotion, as
 * in Trends. Plus appears only when the dream left to analyse cannot be read
 * this month: its button then opens that dream's own offer.
 */
function WeeklyRecapContent() {
  // This screen's own scroll, published to its header painting and title.
  const onHeaderScroll = useHeaderScroll();
  const { colors, mode, shadows } = useTheme();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { formatDate } = useLocaleFormatting();
  const { dreams, loaded } = useDreamsData();
  const { user } = useAuth();
  const { tier, usage, loading: quotaLoading, error: quotaError } = useQuota();
  const analysesUsedUp = getFreeAnalysesNudge({
    tier, signedIn: Boolean(user), loading: quotaLoading, error: quotaError, usage, maxRemaining: 0,
  }) !== null;
  const [now] = useState(() => Date.now());

  const recap = useMemo(() => buildWeeklyRecap(dreams, now), [dreams, now]);
  const recapDreamCountRef = useRef(0);
  useEffect(() => {
    recapDreamCountRef.current = loaded ? recap.dreamCount : 0;
  }, [loaded, recap.dreamCount]);

  // A full week is a good moment to ask for a rating, once the recap is closed.
  useEffect(() => () => {
    void requestStoreReviewIfDue({ kind: 'weekly_recap', dreamCount: recapDreamCountRef.current });
  }, []);

  const rangeLabel = useMemo(() => {
    try {
      const start = formatDate(new Date(recap.weekStart), { day: 'numeric', month: 'short' });
      const end = formatDate(new Date(recap.weekEnd), { day: 'numeric', month: 'short' });
      return `${start} – ${end}`;
    } catch {
      return '';
    }
  }, [formatDate, recap.weekEnd, recap.weekStart]);

  const delta = recap.dreamCount - recap.previousWeekCount;
  const deltaLabel =
    recap.previousWeekCount === 0 && recap.dreamCount === 0
      ? null
      : delta > 0
        ? t('weekly_recap.delta.more', { count: delta })
        : delta < 0
          ? t('weekly_recap.delta.fewer', { count: Math.abs(delta) })
          : t('weekly_recap.delta.same');

  const handleBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, []);

  const handleRecord = useCallback(() => {
    router.push('/recording');
  }, []);

  const handleOpenDream = useCallback((dream: DreamAnalysis) => {
    router.push({ pathname: '/journal/[id]', params: getDreamRouteParams(dream) });
  }, []);
  const handleAnalyzeWithPlus = useCallback((dream: DreamAnalysis) => {
    if (user) router.push(buildAnalysisPaywallHref(dream, user.id));
  }, [user]);

  const backButtonTop = insets.top + ThemeLayout.spacing.sm;
  const cardStyle = [
    styles.card,
    { backgroundColor: noctalia.surface.raised, borderColor: noctalia.surface.border },
  ];

  const themeLabel = recap.topTheme ? getDreamThemeLabel(recap.topTheme.theme, t) : null;
  const emotionLabel = recap.topEmotion ? getEmotionFamilyLabel(recap.topEmotion.family, t) : null;
  const nextDream = recap.dreamToExplore ?? recap.dreamToAnalyze;
  // A pending or failed request resumes on the dream page without a new analysis.
  const analyzeWithPlus = !recap.dreamToExplore && analysesUsedUp
    && !(nextDream && isResumableAnalysisRequest(nextDream));

  return (
    <View style={[styles.container, { backgroundColor: noctalia.screen.background }]} testID={TID.Screen.WeeklyRecap}>

      <Pressable
        onPress={handleBack}
        style={[
          styles.floatingBackButton,
          { top: backButtonTop, backgroundColor: noctalia.surface.raised },
          shadows.lg,
        ]}
        accessibilityRole="button"
        accessibilityLabel={t('journal.back_button')}
        testID={TID.Button.WeeklyRecapBack}
      >
        <IconSymbol name="chevron.left" size={22} color={noctalia.accent.text} />
      </Pressable>

      <HeaderScrollView onScroll={onHeaderScroll} scrollEventThrottle={16}
        style={styles.scrollView}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
          paddingBottom: insets.bottom + ThemeLayout.spacing.xl,
          paddingTop: insets.top,
        }}
      >
        <DreamerArtworkWindow scene="astral" bleedTop={insets.top} />
        <View style={styles.content}>
          <Reveal index={0} style={styles.titleSection}>
            <Text style={[styles.eyebrow, { color: noctalia.accent.text }]}>{rangeLabel}</Text>
            <Text style={[styles.title, { color: noctalia.text.primary }]}>{t('weekly_recap.title')}</Text>
            <Text style={[styles.subtitle, { color: noctalia.text.secondary }]}>
              {loaded && recap.dreamCount === 0
                ? t('weekly_recap.empty.subtitle')
                : t('weekly_recap.subtitle')}
            </Text>
          </Reveal>

          <Reveal index={1} style={styles.tiles}>
            <View style={[styles.tile, cardStyle]}>
              <Text style={[styles.tileValue, { color: noctalia.text.primary }]} testID={TID.Text.WeeklyRecapCount}>
                {recap.dreamCount}
              </Text>
              <Text style={[styles.tileLabel, { color: noctalia.text.secondary }]}>
                {recap.dreamCount === 1 ? t('weekly_recap.tile.dreams_one') : t('weekly_recap.tile.dreams')}
              </Text>
              {deltaLabel ? (
                <Text style={[styles.tileHint, { color: noctalia.text.tertiary }]}>{deltaLabel}</Text>
              ) : null}
            </View>
            <View style={[styles.tile, cardStyle]}>
              <Text style={[styles.tileValue, { color: noctalia.text.primary }]}>{recap.currentStreak}</Text>
              <Text style={[styles.tileLabel, { color: noctalia.text.secondary }]}>
                {recap.currentStreak === 1 ? t('weekly_recap.tile.streak_one') : t('weekly_recap.tile.streak')}
              </Text>
            </View>
            <View style={[styles.tile, cardStyle]}>
              <Text style={[styles.tileValue, { color: noctalia.text.primary }]}>{recap.analyzedCount}</Text>
              <Text style={[styles.tileLabel, { color: noctalia.text.secondary }]}>
                {recap.analyzedCount === 1 ? t('weekly_recap.tile.analyzed_one') : t('weekly_recap.tile.analyzed')}
              </Text>
            </View>
          </Reveal>

          {recap.dreamCount === 0 ? (
            <Reveal index={2} style={cardStyle}>
              <Text style={[styles.cardTitle, { color: noctalia.text.primary }]}>{t('weekly_recap.empty.title')}</Text>
              <Text style={[styles.cardBody, { color: noctalia.text.secondary }]}>{t('weekly_recap.empty.body')}</Text>
              <Pressable
                onPress={handleRecord}
                accessibilityRole="button"
                testID={TID.Button.WeeklyRecapRecord}
                style={({ pressed }) => [
                  styles.primary,
                  { backgroundColor: noctalia.action.primary, borderColor: noctalia.action.primaryBorder },
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.primaryLabel, { color: noctalia.action.primaryText }]}>{t('weekly_recap.empty.cta')}</Text>
              </Pressable>
            </Reveal>
          ) : (
            <>
              <Reveal index={2} style={cardStyle}>
                <View style={styles.cardHeader}>
                  <IconSymbol name="sparkles" size={18} color={noctalia.accent.text} />
                  <Text style={[styles.cardEyebrow, { color: noctalia.accent.text }]}>{t('weekly_recap.signals.title')}</Text>
                </View>
                <View style={styles.signalRow}>
                  <Text style={[styles.signalLabel, { color: noctalia.text.secondary }]}>{t('weekly_recap.signals.theme')}</Text>
                  <Text style={[styles.signalValue, { color: noctalia.text.primary }]} testID={TID.Text.WeeklyRecapTheme}>
                    {themeLabel ?? t('weekly_recap.signals.none')}
                  </Text>
                </View>
                <View style={styles.signalRow}>
                  <Text style={[styles.signalLabel, { color: noctalia.text.secondary }]}>{t('weekly_recap.signals.symbol')}</Text>
                  <Text style={[styles.signalValue, { color: noctalia.text.primary }]} testID={TID.Text.WeeklyRecapSymbol}>
                    {recap.topSymbol
                      ? t('weekly_recap.signals.symbol_value', { name: recap.topSymbol.name, count: recap.topSymbol.count })
                      : t('weekly_recap.signals.none')}
                  </Text>
                </View>
                <View style={[styles.signalRow, styles.signalRowLast]}>
                  <Text style={[styles.signalLabel, { color: noctalia.text.secondary }]}>{t('weekly_recap.signals.emotion')}</Text>
                  <Text style={[styles.signalValue, { color: noctalia.text.primary }]} testID={TID.Text.WeeklyRecapEmotion}>
                    {emotionLabel ?? t('weekly_recap.signals.none')}
                  </Text>
                </View>
              </Reveal>

              {nextDream ? (
                <Reveal index={3} style={cardStyle}>
                  <View style={styles.cardHeader}>
                    <IconSymbol name="moon.stars.fill" size={18} color={noctalia.accent.text} />
                    <Text style={[styles.cardEyebrow, { color: noctalia.accent.text }]}>
                      {recap.dreamToExplore ? t('weekly_recap.next.explore_title') : t('weekly_recap.next.analyze_title')}
                    </Text>
                  </View>
                  <Text style={[styles.cardTitle, { color: noctalia.text.primary }]} numberOfLines={2}>
                    {nextDream.title || t('weekly_recap.next.untitled')}
                  </Text>
                  <Text style={[styles.cardBody, { color: noctalia.text.secondary }]} numberOfLines={3}>
                    {nextDream.transcript}
                  </Text>
                  <Pressable
                    onPress={() => (analyzeWithPlus ? handleAnalyzeWithPlus(nextDream) : handleOpenDream(nextDream))}
                    accessibilityRole="button"
                    testID={TID.Button.WeeklyRecapOpenDream}
                    style={({ pressed }) => [
                      styles.primary,
                      { backgroundColor: noctalia.action.primary, borderColor: noctalia.action.primaryBorder },
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={[styles.primaryLabel, { color: noctalia.action.primaryText }]}>
                      {recap.dreamToExplore ? t('weekly_recap.next.explore_cta')
                        : analyzeWithPlus ? t('weekly_recap.next.analyze_cta_plus') : t('weekly_recap.next.analyze_cta')}
                    </Text>
                  </Pressable>
                </Reveal>
              ) : (
                <Reveal index={3} style={cardStyle}>
                  <Text style={[styles.cardTitle, { color: noctalia.text.primary }]}>{t('weekly_recap.next.all_done_title')}</Text>
                  <Text style={[styles.cardBody, { color: noctalia.text.secondary }]}>{t('weekly_recap.next.all_done_body')}</Text>
                  <Pressable
                    onPress={handleRecord}
                    accessibilityRole="button"
                    testID={TID.Button.WeeklyRecapRecord}
                    style={({ pressed }) => [
                      styles.primary,
                      { backgroundColor: noctalia.action.primary, borderColor: noctalia.action.primaryBorder },
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={[styles.primaryLabel, { color: noctalia.action.primaryText }]}>{t('weekly_recap.empty.cta')}</Text>
                  </Pressable>
                </Reveal>
              )}
            </>
          )}
        </View>
      </HeaderScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollView: { flex: 1 },
  floatingBackButton: {
    position: 'absolute',
    left: 20,
    zIndex: 50,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    width: '100%',
    maxWidth: 620,
    alignSelf: 'center',
    paddingHorizontal: 20,
    gap: 18,
  },
  titleSection: {
    gap: 6,
    marginBottom: 4,
  },
  eyebrow: {
    fontFamily: Fonts.outfit.bold,
    fontSize: TypeScale.caption.fontSize,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  title: {
    fontFamily: Fonts.fraunces.bold,
    fontSize: TypeScale.h1.fontSize,
    lineHeight: TypeScale.h1.lineHeight,
  },
  subtitle: {
    fontFamily: Fonts.outfit.regular,
    fontSize: TypeScale.body.fontSize,
    lineHeight: TypeScale.body.lineHeight,
  },
  tiles: {
    flexDirection: 'row',
    gap: 10,
  },
  tile: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 8,
    gap: 2,
  },
  tileValue: {
    fontFamily: Fonts.fraunces.semiBold,
    fontSize: TypeScale.h1.fontSize,
    lineHeight: TypeScale.h1.lineHeight,
  },
  tileLabel: {
    fontFamily: Fonts.outfit.regular,
    fontSize: TypeScale.caption.fontSize,
    textAlign: 'center',
  },
  tileHint: {
    fontFamily: Fonts.outfit.regular,
    fontSize: TypeScale.caption.fontSize,
    textAlign: 'center',
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    gap: 10,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cardEyebrow: {
    fontFamily: Fonts.outfit.bold,
    fontSize: TypeScale.caption.fontSize,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  cardTitle: {
    fontFamily: Fonts.fraunces.semiBold,
    fontSize: TypeScale.h2.fontSize,
    lineHeight: TypeScale.h2.lineHeight,
  },
  cardBody: {
    fontFamily: Fonts.outfit.regular,
    fontSize: TypeScale.bodySm.fontSize,
    lineHeight: 20,
  },
  signalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(127,127,127,0.25)',
  },
  signalRowLast: {
    borderBottomWidth: 0,
  },
  signalLabel: {
    fontFamily: Fonts.outfit.regular,
    fontSize: TypeScale.bodySm.fontSize,
  },
  signalValue: {
    flexShrink: 1,
    textAlign: 'right',
    fontFamily: Fonts.outfit.bold,
    fontSize: TypeScale.body.fontSize,
  },
  primary: {
    marginTop: 6,
    minHeight: 46,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  primaryLabel: {
    fontFamily: Fonts.outfit.bold,
    fontSize: TypeScale.body.fontSize,
  },
  pressed: {
    opacity: 0.85,
  },
});

export const WeeklyRecapScreen = withHeaderScroll(WeeklyRecapContent);
export default WeeklyRecapScreen;
