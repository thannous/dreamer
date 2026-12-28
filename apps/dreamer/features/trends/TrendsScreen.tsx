import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { useTabBarInSideColumn } from '@/apps/dreamer/core/navigation/SideColumnTabBarContext';
import { JournalCompletenessNotice } from '@/apps/dreamer/features/journal/ui/JournalCompletenessNotice';
import { DreamSymbolSheet } from '@/apps/dreamer/features/journal/symbols/DreamSymbolSheet';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React, { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Platform,
  Text,
  View,
  type ScrollViewInstance,
  type ViewInstance,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { JournalTabHeader } from '@/apps/dreamer/features/journal/ui/JournalTabHeader';
import { journalAppearance } from '@/apps/dreamer/features/journal/ui/journalAppearance';
import { JournalPaper } from '@/apps/dreamer/features/journal/ui/JournalPaper';
import { JournalSeparator } from '@/apps/dreamer/features/journal/ui/JournalSeparator';
import { ScreenContainer } from '@/shared/ui/ScreenContainer';
import { sparklePath } from '@/apps/dreamer/features/journal/story/sparkle';
import { PressableScale } from '@/shared/ui/motion';
import { getFreeAnalysesNudge } from '@/apps/dreamer/features/quota/FreeAnalysesNudge';
import { GuestAccountRow } from '@/apps/dreamer/features/settings/GuestAccountRow';
import { PeriodSeal, PERIOD_SEAL_SIZE } from '@/apps/dreamer/features/trends/PeriodSeal';
import { TrendsConstellations } from '@/apps/dreamer/features/trends/TrendsConstellations';
import { TrendsDreamPreview } from '@/apps/dreamer/features/trends/TrendsDreamPreview';
import { TrendsFold } from './TrendsFold';
import { TrendsFigures } from '@/apps/dreamer/features/trends/TrendsFigures';
import { TrendsMoonLetters } from '@/apps/dreamer/features/trends/TrendsMoonLetters';
import { TrendsNights } from '@/apps/dreamer/features/trends/TrendsNights';
import { TrendsPeriodSwitch } from '@/apps/dreamer/features/trends/TrendsPeriodSwitch';
import { SkyJourney } from '@/apps/dreamer/features/trends/SkyJourney';
import { SkyPreviewOpen } from '@/apps/dreamer/features/trends/useSkyVisible';
import { useEndOfLocalDay } from '@/apps/dreamer/features/trends/useEndOfLocalDay';
import { useTrendsReveal } from '@/apps/dreamer/features/trends/useTrendsReveal';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { DESKTOP_BREAKPOINT, getBottomNavigationLayout, getTabletTabLayout, isTabletWindow } from '@/shared/design/layout';
import { ThemeLayout } from '@/shared/design/journalTheme';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useAuth } from '@/shared/auth/AuthContext';
import { useDreams, useDreamsData } from '@/apps/dreamer/features/journal/DreamsContext';
import { useTheme } from '@/shared/design/ThemeContext';
import { useClearWebFocus } from '@/apps/dreamer/core/hooks/useClearWebFocus';
import { useLocaleFormatting } from '@/apps/dreamer/core/hooks/useLocaleFormatting';
import { useQuota } from '@/apps/dreamer/features/quota/useQuota';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { getDreamThemeLabel } from '@/apps/dreamer/core/dream/labels';
import { getDreamRouteParams, resolveDreamRoute, type DreamRouteParams } from '@/apps/dreamer/core/dream/route';
import { buildPaywallHref } from '@/apps/dreamer/features/paywall/route';
import { formatQuotaResetDate } from '@/apps/dreamer/features/quota/reset';
import { buildDreamSky } from '@/apps/dreamer/features/trends/sky';
import { findSkyPair } from './skyPair';
import { MOON_LETTER_ROUTE, moonCycleAt } from '@/apps/dreamer/features/recap/moonLetter';
import {
  buildDreamTrends,
  DEFAULT_DREAM_TRENDS_PERIOD,
  getLocalDateKey,
  MIN_DREAMS_FOR_TRENDS,
  type DreamTrends,
  type DreamTrendsPeriod,
} from '@/apps/dreamer/features/trends/model';
import { toJournalFilterParams, type JournalFilterRequest } from '@/apps/dreamer/features/journal/filterLink';
import { getSymbolIndex } from '@/apps/dreamer/features/symbols/links';
import { AtlasEntryRow } from '@/apps/dreamer/features/atlas/AtlasEntryRow';
import { ATLAS_ROUTE, countConstellations } from '@/apps/dreamer/features/atlas/model';
import { recordBadgeEvent } from '@/apps/dreamer/features/badges/ledgerStore';
import { getPeriodSymbols } from '@/apps/dreamer/features/trends/symbols';
import { TID } from '@/shared/platform/testIDs';
import type { DreamAnalysis, DreamTheme, DreamType } from '@/apps/dreamer/core/types';
import type { WeekNights } from '@/apps/dreamer/features/trends/weekConstellations';
import { HeaderScrollView, useHeaderScroll, useOnScreen } from '@/shared/ui/headerStretch';
import { useHeaderScrollY } from '@/shared/ui/scrollDepth';

const COMPACT_BREAKPOINT = 360;
/** Two columns as wide as a small phone: the nights and the weeks then stand side by side, even upright. */
const PAIRED_FOLDS_MIN_WIDTH = 720;
/** Clear room kept around the sky when the screen scrolls it into sight for a replay. */
const SKY_VIEW_MARGIN = 16;
/** A short smooth scroll has settled by then: the replay starts on a still sky. */
const SKY_SCROLL_SETTLE_MS = 420;

type Translate = (key: string, params?: Record<string, string | number>) => string;
type StarArrival = DreamRouteParams & { storyY?: string; storySource?: 'home' };
type DreamPreview = { dreams: readonly DreamAnalysis[]; week?: WeekNights; together?: boolean };

/** The journal opened on some of the period's dreams; `all` carries no dates. */
function openJournal(trends: DreamTrends, request: JournalFilterRequest) {
  const dates = trends.period === 'all' ? {} : {
    from: getLocalDateKey(trends.range.start),
    to: getLocalDateKey(trends.range.end),
  };
  router.navigate({
    pathname: '/(tabs)/journal',
    params: toJournalFilterParams({ ...request, ...dates }, String(Date.now())),
  });
}

/** The sentence under the seal: what leads, what the chosen sign holds, or why nothing leads yet. */
function sealSentence(trends: DreamTrends, selected: DreamTheme | null, t: Translate, formatNumber: (value: number) => string) {
  const { counts, total, dominant, previousCounts } = trends.themes;
  if (trends.count === 0) return t('trends.seal.quiet');
  const theme = selected ?? dominant;
  if (!theme) {
    if (total === 0) return t('trends.seal.unthemed');
    if (total < MIN_DREAMS_FOR_TRENDS) {
      const missing = MIN_DREAMS_FOR_TRENDS - total;
      return t(missing === 1 ? 'trends.seal.early_one' : 'trends.seal.early', { count: formatNumber(missing) });
    }
    return t('trends.seal.tied');
  }
  const count = counts[theme];
  const sentence = selected
    ? t(count === 0 ? 'trends.seal.theme_zero' : count === 1 ? 'trends.seal.theme_one' : 'trends.seal.theme', {
      theme: getDreamThemeLabel(theme, t) ?? theme,
      count: formatNumber(count),
      total: formatNumber(trends.count),
    })
    : t('trends.seal.leans', {
      scope: t(`trends.scope.${trends.period}`),
      toward: t(`trends.seal.toward.${theme}`),
      count: formatNumber(count),
      total: formatNumber(trends.count),
    });
  if (!previousCounts || trends.period === 'all') return `${sentence}.`;
  const change = count - previousCounts[theme];
  const previous = t(`trends.previous.${trends.period}`);
  const compare = change > 0 ? t('trends.compare.more', { count: formatNumber(change), previous })
    : change < 0 ? t('trends.compare.fewer', { count: formatNumber(-change), previous })
      : t('trends.compare.same', { previous });
  return `${sentence}, ${compare}.`;
}

export function TrendsScreen() {
  const { dreams, loaded } = useDreamsData();
  const { sessionGeneration } = useAuth();
  const { star, remoteId, clientRequestId, storyY, storySource } = useLocalSearchParams();
  const active = useOnScreen();
  const scrollY = useHeaderScrollY();
  const [arrival, setArrival] = useState<{ route: StarArrival; generation: number; visit: number } | null>(null);
  const [selection, setSelection] = useState<{ generation: number; preview: DreamPreview } | null>(null);
  const showPreview = useCallback((preview: DreamPreview) => setSelection({ generation: sessionGeneration, preview }), [sessionGeneration]);
  const closePreview = useCallback(() => setSelection(null), []);
  // Consume each arrival once, including a second trip to the same star. A fresh scroll
  // view and sky clear the previous tab's position, period, lens and replay together.
  const request = active && loaded && star !== undefined ? JSON.stringify([star, remoteId, clientRequestId, storyY, storySource]) : null;
  const [handled, setHandled] = useState<string | null>(null);
  if (handled !== request) {
    setHandled(request);
    const dream = request && resolveDreamRoute(dreams, { id: star, remoteId, clientRequestId });
    if (dream) {
      setSelection(null);
      const route = getDreamRouteParams(dream);
      const offset = typeof storyY === 'string' ? Number(storyY) : 0;
      const y = Number.isSafeInteger(offset) && offset > 0 ? String(offset) : undefined;
      setArrival(previous => ({
        route: { ...route, storyY: y, storySource: storySource === 'home' ? 'home' : undefined },
        generation: sessionGeneration, visit: (previous?.visit ?? 0) + 1,
      }));
    } else if (request) {
      setArrival(null);
    }
  }
  useEffect(() => {
    if (!request) return;
    scrollY.set(0);
    router.setParams({ star: undefined, remoteId: undefined, clientRequestId: undefined, storyY: undefined, storySource: undefined });
  }, [request, scrollY]);
  const visit = arrival?.generation === sessionGeneration ? arrival : null;
  const dreamPreview = loaded && selection && selection.generation === sessionGeneration ? selection.preview : null;
  const week = dreamPreview?.week;
  return (
    <>
      <SkyPreviewOpen.Provider value={dreamPreview !== null}>
        <TrendsScreenContent key={`${sessionGeneration}:${visit?.visit ?? 0}`} onPreview={showPreview} arrival={visit?.route} />
      </SkyPreviewOpen.Provider>
      {dreamPreview && (
        <TrendsDreamPreview dreams={dreamPreview.dreams} together={dreamPreview.together} onClose={closePreview}
          onOpenDream={dream => openDream(dream, true)} onOpenWeek={week ? () => openWeek(week) : undefined} />
      )}
    </>
  );
}

function openDream(dream: DreamAnalysis, previewed = false) {
  router.push({
    pathname: '/journal/[id]',
    params: {
      ...getDreamRouteParams(dream),
      returnTo: 'trends',
      ...(previewed && Platform.OS === 'ios' ? { fromTrendsPreview: '1' } : {}),
    },
  });
}

/**
 * A full moon's letter. The current cycle's is opened as the latest letter is, unnamed, so the
 * screen may write it; an earlier one is named, and only read.
 */
function openMoonLetter(fullMoonAt: number) {
  const current = moonCycleAt(Date.now()).fullMoonAt;
  router.push(Math.abs(fullMoonAt - current) < 60 * 60 * 1000 ? MOON_LETTER_ROUTE
    : { pathname: MOON_LETTER_ROUTE, params: { fullMoonAt: new Date(fullMoonAt).toISOString() } });
}

function openWeek(week: WeekNights) {
  router.navigate({
    pathname: '/(tabs)/journal',
    params: toJournalFilterParams({ from: getLocalDateKey(week.start), to: getLocalDateKey(week.end - 1) }, String(Date.now())),
  });
}

/** A visit from the journal returns to its source, even after exploring another star. */
function BackToDream({ dream, origin, symbolOpen }: { dream: DreamAnalysis; origin?: StarArrival; symbolOpen: boolean }) {
  const { t } = useTranslation();
  const { colors, mode } = useTheme();
  const previewOpen = React.useContext(SkyPreviewOpen);
  const goBack = useCallback(() => {
    // Mark the visit even at the top of the page, where no scroll offset is needed.
    router.push({ pathname: '/journal/[id]', params: {
      ...getDreamRouteParams(dream), fromSky: '1',
      ...(origin?.storyY ? { storyY: origin.storyY } : {}),
      ...(origin?.storySource === 'home' ? { returnTo: 'home' } : {}),
    } });
  }, [dream, origin]);
  useEffect(() => {
    if (Platform.OS !== 'android' || symbolOpen || previewOpen) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { goBack(); return true; });
    return () => subscription.remove();
  }, [goBack, previewOpen, symbolOpen]);

  return (
    <PressableScale testID="trends.sky.backToDream" accessibilityRole="button"
      accessibilityLabel={t('trends.sky.back_to_dream')} onPress={goBack}
      className="min-h-[44px] min-w-0 shrink flex-row items-center gap-1">
      <IconSymbol name="chevron.left" size={18} color={getNoctaliaDesignTokens(colors, mode).text.primary} />
      <Text className="shrink font-sans-medium text-body-sm text-ivory">{t('trends.sky.back_to_dream')}</Text>
    </PressableScale>
  );
}

// Opening the sheet keeps the already drawn sky and archive below it in place.
const TrendsScreenContent = memo(function TrendsScreenContent({ onPreview, arrival }: {
  onPreview: (preview: DreamPreview) => void;
  arrival?: StarArrival;
}) {
  // This screen's own scroll, published to its header painting and title.
  const onHeaderScroll = useHeaderScroll();
  const { dreams, loaded, completeness, reloadDreams } = useDreams();
  const { t, currentLang } = useTranslation();
  const { formatDate, formatNumber, locale } = useLocaleFormatting();
  const { user } = useAuth();
  const { tier, usage, quotaStatus, loading: quotaLoading, error: quotaError } = useQuota();
  const analysesUsedUp = getFreeAnalysesNudge({
    tier, signedIn: Boolean(user), loading: quotaLoading, error: quotaError, usage, maxRemaining: 0,
  }) !== null;
  const { width, height, fontScale } = useContentWindow();
  const insets = useSafeAreaInsets();
  const { colors, mode, ambience } = useTheme();
  const appearance = journalAppearance(mode, ambience);
  const reduced = useReducedMotion();
  useClearWebFocus();

  const [target, setTarget] = useState(arrival);
  const focusedDream = useMemo(() => target && resolveDreamRoute(dreams, target), [dreams, target]);
  const [page, setPage] = useState(0);
  const [period, setPeriod] = useState<DreamTrendsPeriod>(() => {
    const start = new Date();
    start.setDate(start.getDate() - Number(DEFAULT_DREAM_TRENDS_PERIOD) + 1);
    return focusedDream && focusedDream.id < start.setHours(0, 0, 0, 0) ? 'all' : DEFAULT_DREAM_TRENDS_PERIOD;
  });
  const switchPeriod = useCallback((next: DreamTrendsPeriod) => {
    setTarget(undefined);
    setPage(0);
    setPeriod(next);
  }, []);
  const switchPage = useCallback((next: number) => {
    setTarget(undefined);
    setPage(next);
  }, []);
  // The switch answers a tap at once; the page follows in a render that does not hold it up.
  const shownPeriod = useDeferredValue(period);
  // Until the page has caught up, it still shows the last period: it takes no taps meanwhile.
  const catchingUp = period !== shownPeriod;
  const [selectedTheme, setSelectedTheme] = useState<DreamTheme | null>(null);
  // A sign chosen in one period is let go once the page shows another.
  const [themePeriod, setThemePeriod] = useState(shownPeriod);
  if (themePeriod !== shownPeriod) {
    setThemePeriod(shownPeriod);
    setSelectedTheme(null);
  }
  const [openSymbol, setOpenSymbol] = useState<string | null>(null);

  const compact = width < COMPACT_BREAKPOINT;
  const largeText = Number.isFinite(fontScale) && fontScale >= 1.3;
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const isDesktopLayout = Platform.OS === 'web' && width >= DESKTOP_BREAKPOINT;
  const navigationLayout = getBottomNavigationLayout(width, height, fontScale);
  const tabletLayout = getTabletTabLayout(width, height, fontScale);
  const pairedFolds = tabletLayout.twoColumns
    || (isTabletWindow(width, height) && width >= PAIRED_FOLDS_MIN_WIDTH && fontScale < 1.5);
  const scrollHeader = !isDesktopLayout && navigationLayout.compact && navigationLayout.largeText;
  const tabBarInSideColumn = useTabBarInSideColumn();
  // In the iPhone Duo's side column the navigation leaves the bottom free but for the safe area.
  const navigationClearance = tabBarInSideColumn
    ? insets.bottom
    : navigationLayout.barHeight + Math.max(insets.bottom, navigationLayout.minimumBottomInset);
  const scrollBottomPadding = isDesktopLayout
    ? ThemeLayout.spacing.xl
    : scrollHeader ? ThemeLayout.spacing.lg : navigationClearance + ThemeLayout.spacing.lg;
  const sealSize = Math.min(PERIOD_SEAL_SIZE, Math.max(240, Math.min(width, 640) - 40));

  // Read on today's date, again whenever the journal, the period or the day changes.
  const today = useEndOfLocalDay();
  const trends = useMemo(() => buildDreamTrends(dreams, { period: shownPeriod, now: today }), [dreams, shownPeriod, today]);
  // The journal's symbols, read only once enough dreams are; the index is the one the readings share.
  // An open page keeps it, so the sheet closes as it should even if the period stops being ready.
  const { ready, analyzedIds } = trends.patterns;
  const symbolsShown = ready || openSymbol !== null;
  const symbolIndex = useMemo(
    () => (symbolsShown ? getSymbolIndex(dreams, currentLang) : null),
    [currentLang, dreams, symbolsShown],
  );
  const periodSymbols = useMemo(
    () => (symbolIndex ? getPeriodSymbols(symbolIndex, analyzedIds) : []),
    [analyzedIds, symbolIndex],
  );
  const sky = useMemo(() => buildDreamSky(dreams, trends.range, periodSymbols, focusedDream ?? page),
    [dreams, focusedDream, page, periodSymbols, trends.range]);
  // Keep the period switch still when its result shrinks to a handful of nights.
  const skyFirst = Boolean(arrival) || (dreams.length > 0 && dreams.length <= 3);
  const focusIndex = focusedDream ? sky.stars.findIndex(star => star.dream === focusedDream) : -1;
  const findPair = useCallback(() => {
    // A selected constellation supplies its own pair. Look elsewhere only for an
    // unconnected arrival or a sky without an established constellation.
    if (sky.stars.length < 2 || sky.constellations.some(group => focusIndex < 0 || group.stars.includes(focusIndex))) return null;
    return findSkyPair(sky, getSymbolIndex(dreams, currentLang), currentLang, focusIndex >= 0 ? focusIndex : undefined);
  }, [currentLang, dreams, focusIndex, sky]);
  const nameOfSymbol = useCallback((linkKey: string) => symbolIndex?.symbols.get(linkKey)?.name, [symbolIndex]);
  // The atlas's door counts the journal's constellations; the index is the cached one the readings share.
  const atlasCount = useMemo(() => countConstellations(getSymbolIndex(dreams, currentLang)), [currentLang, dreams]);
  const openAtlas = useCallback(() => router.push(ATLAS_ROUTE), []);
  const shortDate = useCallback((value: number) => formatDate(value, { day: 'numeric', month: 'short' }), [formatDate]);

  const { nightsRef, skyRef, nightsLit, skyLit, onRevealLayout, onRevealScroll } =
    useTrendsReveal(loaded && !trends.empty, !trends.empty);
  const handleScroll = useHeaderScroll(onRevealScroll);

  // A replay is watched on the sky itself: the page brings the whole canvas into sight
  // first, between the safe area and the navigation, then starts it.
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const scrollY = useHeaderScrollY();
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (settleTimer.current) clearTimeout(settleTimer.current);
  }, []);
  const visibleBottom = height - (isDesktopLayout ? 0 : navigationClearance);
  const bringSkyIntoView = useCallback((canvas: ViewInstance, then: () => void, starY?: number) => {
    canvas.measureInWindow((_x, y, _width, canvasHeight) => {
      const top = insets.top + SKY_VIEW_MARGIN;
      const bottom = visibleBottom - SKY_VIEW_MARGIN;
      // Leave the return button in sight if the requested star already fits.
      const starVisible = starY !== undefined && y + starY >= top + 24 && y + starY <= bottom - 24;
      if (!Number.isFinite(y) || !scrollRef.current || starVisible || (y >= top && y + canvasHeight <= bottom)) {
        then();
        return;
      }
      // In landscape the sky itself can be taller than the viewport. Keep the
      // requested light in sight, even when it is near the bottom of the painting.
      const target = starY !== undefined && canvasHeight > bottom - top
        ? Math.min(top, Math.max(bottom - canvasHeight, (top + bottom) / 2 - starY))
        : Math.max(top, (top + bottom - canvasHeight) / 2);
      const animated = starY === undefined && !reduced;
      scrollRef.current.scrollTo({ y: Math.max(0, scrollY.get() + y - target), animated });
      if (settleTimer.current) clearTimeout(settleTimer.current);
      if (animated) settleTimer.current = setTimeout(then, SKY_SCROLL_SETTLE_MS);
      else then();
    });
  }, [insets.top, reduced, scrollY, visibleBottom]);

  // For the collection: Trends opened over the dreamer's own dreams.
  const onScreen = useOnScreen();
  // Keep the tab's filters when leaving, but retire its contextual return.
  const [origin, setOrigin] = useState(arrival);
  if (!onScreen && origin) setOrigin(undefined);
  const sourceDream = useMemo(() => origin && resolveDreamRoute(dreams, origin), [dreams, origin]);
  useEffect(() => {
    if (onScreen && !trends.empty) recordBadgeEvent({ type: 'trends_opened', now: Date.now() });
  }, [onScreen, trends.empty]);


  const chooseTheme = useCallback((theme: DreamTheme) => {
    setSelectedTheme((current) => (current === theme ? null : theme));
  }, []);

  const previewDream = useCallback((dream: DreamAnalysis) => onPreview({ dreams: [dream] }), [onPreview]);
  const previewPair = useCallback((first: DreamAnalysis, second: DreamAnalysis) => {
    onPreview({ dreams: [first, second], together: true });
  }, [onPreview]);
  const previewWeek = useCallback((week: WeekNights) => {
    onPreview({ dreams: [...week.dreams].reverse(), week });
  }, [onPreview]);

  const capture = useCallback(() => {
    router.push('/recording');
  }, []);

  const header = (
    <JournalTabHeader scene="astral" titleKey={skyFirst ? 'trends.sky.header' : 'trends.title'}
      settingsTestID={TID.Button.HeaderTrendsSettings}
      openPainting={loaded && trends.empty && height >= 560}
      leadingSlot={onScreen && loaded && sourceDream ? (
        <BackToDream dream={sourceDream} origin={origin} symbolOpen={openSymbol !== null} />
      ) : undefined} />
  );

  if (!loaded) {
    const loadingMessage = (
      <View className={`${scrollHeader ? 'shrink-0' : 'flex-1'} items-center justify-center px-6`} accessibilityLiveRegion="polite">
        <Text className="text-body font-sans text-ivory-muted text-center">
          {t('trends.loading')}
        </Text>
      </View>
    );
    return (
      <View className="flex-1" style={{ backgroundColor: appearance.paper }} accessible accessibilityRole="progressbar" accessibilityLabel={t('trends.loading')}>
        {scrollHeader ? (
          <HeaderScrollView
            className="flex-1"
            onScroll={onHeaderScroll}
            scrollEventThrottle={16}
            style={{ marginBottom: navigationClearance }}
            contentInsetAdjustmentBehavior="never"
            contentContainerStyle={{ paddingBottom: scrollBottomPadding }}
          >
            {header}
            {loadingMessage}
          </HeaderScrollView>
        ) : (
          <>
            {header}
            {loadingMessage}
          </>
        )}
      </View>
    );
  }

  const ink = appearance.accent;
  const shownTheme = selectedTheme ?? trends.themes.dominant;
  const shownCount = shownTheme ? trends.themes.counts[shownTheme] : 0;
  const rangeLabel = trends.period === 'all'
    ? t('trends.range.since', { date: formatDate(trends.range.start, { day: 'numeric', month: 'short', year: 'numeric' }) })
    : t('trends.range', { start: shortDate(trends.range.start), end: shortDate(trends.range.end) });
  const posterDate = (date: number) => formatDate(date, { day: 'numeric', month: 'short', year: 'numeric' });
  const skyRange = sky.page === undefined ? rangeLabel : sky.start === sky.end ? posterDate(sky.start)
    : t('trends.range', { start: posterDate(sky.start), end: posterDate(sky.end) });
  const monthYear = (value: number) => formatDate(value, { month: 'short', year: 'numeric' });
  // The foot of the seal is short: the whole journal is told in months there.
  const sealDates = trends.period !== 'all'
    ? t('trends.range', { start: shortDate(trends.range.start), end: shortDate(trends.range.end) })
    : monthYear(trends.range.start) === monthYear(trends.range.end)
      ? monthYear(trends.range.end)
      : t('trends.range', { start: monthYear(trends.range.start), end: monthYear(trends.range.end) });
  // The journal's age as it is: nights for its first two weeks, then whole weeks.
  const journalNights = trends.range.nights;
  const journalWeeks = Math.floor(journalNights / 7);
  const compareLabel = trends.period === 'all'
    ? journalNights < 14
      ? t(journalNights === 1 ? 'trends.compare.all_nights_one' : 'trends.compare.all_nights', { count: formatNumber(journalNights) })
      : t('trends.compare.all', { count: formatNumber(journalWeeks) })
    : trends.countDelta != null ? t(`trends.compare.${trends.period}`) : null;

  // Each section is its own element: one that lights or changes redraws only itself.
  const periodSection = (
    <View className="gap-4" testID="trends.section.period" accessible={false} accessibilityRole="none">
      <TrendsPeriodSwitch period={period} onChange={switchPeriod} reduced={reduced} t={t} />
      <Text testID="trends.range" className="text-center text-caption leading-[19px] font-sans-medium"
        style={{ color: appearance.secondary }}>
        <Text className="uppercase tracking-[1.4px]" style={{ color: ink }}>{rangeLabel}</Text>
        {compareLabel ? '\n' + compareLabel : null}
      </Text>
    </View>
  );

  const sealSection = (
    <View className="-mx-4 items-center gap-4 px-4" testID="trends.section.seal" accessible={false} accessibilityRole="none">
      <PeriodSeal
        counts={trends.themes.counts}
        shown={shownTheme}
        selected={selectedTheme}
        onSelect={chooseTheme}
        dates={sealDates}
        themeName={(theme) => getDreamThemeLabel(theme, t) ?? theme}
        medalLabel={(theme) => {
          const count = trends.themes.counts[theme];
          return t(count === 0 ? 'trends.seal.medal_zero' : count === 1 ? 'trends.seal.medal_one' : 'trends.seal.medal', {
            theme: getDreamThemeLabel(theme, t) ?? theme,
            count: formatNumber(count),
          });
        }}
        ink={ink}
        glow={noctalia.atmosphere.glow}
        star={noctalia.atmosphere.star}
        entrance
        reduced={reduced}
        size={sealSize}
      />
      <Text testID="trends.seal.sentence" accessibilityLiveRegion="polite"
        className="max-w-[332px] text-center text-h3 leading-[27px] font-display" style={{ color: appearance.prose }}>
        {sealSentence(trends, selectedTheme, t, formatNumber)}
      </Text>
      {shownTheme && shownCount > 0 ? (
        <PressableScale testID="trends.seal.open" haptic="light" accessibilityRole="button"
          onPress={() => openJournal(trends, { theme: shownTheme })}
          className="min-h-[48px] flex-row items-center gap-2 rounded-full border border-champagne-soft px-5">
          <Text className="text-body font-sans-bold text-champagne-on">
            {t(shownCount === 1 ? 'trends.seal.open_one' : 'trends.seal.open', { count: formatNumber(shownCount) })}
          </Text>
          <IconSymbol name="arrow.right" size={14} color={ink} />
        </PressableScale>
      ) : null}
      {!selectedTheme && trends.themes.dominant ? (
        <Text className="text-center text-caption font-sans text-ivory-muted">{t('trends.seal.hint')}</Text>
      ) : null}
    </View>
  );

  const nightsSection = (
    <View ref={nightsRef} collapsable={false} onLayout={onRevealLayout}>
      <TrendsFold id="nights" title={t('trends.section.nights')} ink={ink} open={pairedFolds}>
        <TrendsNights trends={trends} lit={nightsLit} reduced={reduced} ink={ink} onAccent={noctalia.action.primaryText}
          t={t} formatDate={formatDate} formatNumber={formatNumber} locale={locale}
          onOpenDream={openDream} onCapture={capture} />
      </TrendsFold>
    </View>
  );

  const unreadCount = trends.patterns.unrequested;
  const analysisHint = analysesUsedUp && unreadCount > 0 ? (
    <PressableScale testID="trends.sky.plusHint" accessibilityRole="button"
      onPress={() => router.push(buildPaywallHref('stats_profile'))}
      className="min-h-[60px] w-full max-w-[520px] flex-row items-center gap-3 self-center border-y border-line py-3">
      <IconSymbol name="sparkles" size={18} color={ink} />
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="text-body-sm leading-[20px] font-sans text-ivory">
          {t(unreadCount === 1 ? 'trends.returns.plus_hint_one' : 'trends.returns.plus_hint', {
            date: formatQuotaResetDate(locale), count: formatNumber(unreadCount),
          })}
        </Text>
        <Text className="text-body-sm font-sans-medium text-champagne-on">{t('trends.returns.plus_cta')}</Text>
      </View>
      <IconSymbol name="chevron.right" size={14} color={ink} />
    </PressableScale>
  ) : null;

  const skySection = (
    <View ref={skyRef} collapsable={false} onLayout={onRevealLayout}>
      <SkyJourney sky={sky} journal={dreams} lit={skyLit || skyFirst} onScreen={onScreen && openSymbol === null} reduced={reduced}
        language={currentLang} today={today} printOwner={tier === 'plus' && !quotaLoading && !quotaError ? user?.id : undefined}
        skyTitleInHeader={skyFirst} firstDream={dreams.length === 1} periodUnread={trends.patterns.unanalyzed}
        firstNights={skyFirst && sky.stars.length <= 3} focusIndex={focusIndex} onChangePage={switchPage}
        findPair={findPair} onReadTogether={previewPair} analysisHint={analysisHint}
        t={t} formatNumber={formatNumber}
        formatDate={formatDate} onOpenDream={previewDream}
        onOpenUnanalyzed={() => openJournal(trends, { analysis: 'unanalyzed' })}
        onOpenSymbol={setOpenSymbol} nameOfSymbol={nameOfSymbol}
        onOpenType={(type: DreamType) => openJournal(trends, { dreamType: type, analysis: 'analyzed' })}
        onCaptureDream={capture} onOpenMoonLetter={user ? openMoonLetter : undefined}
        period={skyRange} bringIntoView={bringSkyIntoView} />
    </View>
  );

  const constellationsSection = (
    <View className="gap-2">
      <View className="gap-5" testID="trends.section.constellations" accessible={false} accessibilityRole="none">
        <TrendsFold id="weeks" title={t('trends.section.constellations')} ink={ink}>
          <TrendsConstellations dreams={dreams} onOpenWeek={previewWeek} />
        </TrendsFold>
      </View>
      <AtlasEntryRow count={atlasCount} t={t} formatNumber={formatNumber} chevron={noctalia.text.tertiary} onOpen={openAtlas} />
    </View>
  );

  // Letters are kept with an account; a guest is told what one would add to the trends.
  const moonLettersSection = user ? (
    <TrendsMoonLetters t={t} chevron={noctalia.text.tertiary} onOpen={() => router.push(MOON_LETTER_ROUTE)} />
  ) : <GuestAccountRow reason="trends" quotaStatus={quotaStatus} />;

  return (
    <View className="flex-1" style={{ backgroundColor: appearance.paper }} testID="screen.trends">
      <HeaderScrollView
        ref={scrollRef}
        className="flex-1"
        onScroll={handleScroll}
        onLayout={onRevealLayout}
        onContentSizeChange={onRevealLayout}
        scrollEventThrottle={16}
        style={scrollHeader ? { marginBottom: navigationClearance } : undefined}
        // The header scrolls away with the content, as on Today. It already owns
        // the top safe-area padding, so iOS must not add that inset again.
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{ paddingBottom: scrollBottomPadding }}
        showsVerticalScrollIndicator={false}
      >
        {header}
        <ScreenContainer key="resources" maxWidth={tabletLayout.maxWidth} desktopPaddingHorizontal={tabletLayout.gutter(20)}>
          <JournalCompletenessNotice status={completeness?.status} trends onRetry={() => { void reloadDreams(); }} />
          {trends.empty ? (
            <View className="items-center gap-5 px-6 pb-5 pt-10" testID="trends.empty">
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <Svg width={44} height={44}>
                  <Path d={sparklePath(22, 22, 20)} fill={ink} />
                </Svg>
              </View>
              <Text className="max-w-[320px] text-center text-h3 leading-[26px] font-display-semibold text-ivory">
                {t('trends.empty.body')}
              </Text>
              <PressableScale testID="trends.cta.primary" onPress={capture} accessibilityRole="button"
                accessibilityLabel={t('trends.empty.cta')}
                className="min-h-[50px] items-center justify-center rounded-[18px] border border-champagne-soft bg-champagne px-[22px]">
                <Text className="text-body font-sans-bold text-on-champagne">{t('trends.empty.cta')}</Text>
              </PressableScale>
            </View>
          ) : (
            <View className="px-5 pb-5 pt-2">
              {skyFirst ? (
                <View className="gap-4 pb-4" pointerEvents={catchingUp ? 'none' : 'auto'}>
                  {skySection}
                  <JournalSeparator testID="trends.separator.sky" />
                </View>
              ) : null}
              <View className={tabletLayout.twoColumns ? 'flex-row items-start gap-10' : ''}>
                {/* Beside the seal, centred on its wheel alone: the sentence below the wheel changes
                    height with the period, and the switch must stay under the finger. */}
                <View className={tabletLayout.twoColumns ? 'min-w-0 flex-1 justify-center gap-3' : 'w-full max-w-[520px] self-center gap-3 pb-4'}
                  style={tabletLayout.twoColumns ? { minHeight: sealSize + 24 } : undefined}>
                  {periodSection}
                  <TrendsFigures trends={trends} entrance reduced={reduced} stacked={largeText}
                    t={t} formatNumber={formatNumber} formatDate={formatDate} />
                </View>
                <View className={tabletLayout.twoColumns ? 'min-w-0 flex-1' : ''} pointerEvents={catchingUp ? 'none' : 'auto'}>
                  {tabletLayout.twoColumns ? null : <JournalSeparator testID="trends.separator.seal" />}
                  <View className="pb-5 pt-3">{sealSection}</View>
                </View>
              </View>
              <View pointerEvents={catchingUp ? 'none' : 'auto'}>
                {!skyFirst ? (
                  <View className="gap-4 pb-4">
                    <JournalSeparator testID="trends.separator.sky" />
                    {skySection}
                  </View>
                ) : null}
                <View className={pairedFolds ? 'flex-row items-start gap-10' : ''}>
                  <View className={pairedFolds ? 'min-w-0 flex-1' : ''}>
                    {nightsSection}
                  </View>
                  <View className={pairedFolds ? 'min-w-0 flex-1' : ''}>
                    {constellationsSection}
                    <View className="gap-4 pt-5">
                      <JournalSeparator testID="trends.separator.letters" />
                      {moonLettersSection}
                    </View>
                  </View>
                </View>
              </View>
              {compact ? <View testID="trends.layout.compact" /> : null}
            </View>
          )}
        </ScreenContainer>
      </HeaderScrollView>
      <JournalPaper />
      {symbolIndex ? (
        <DreamSymbolSheet index={symbolIndex} dream={null} linkKey={openSymbol} onSelect={setOpenSymbol}
          onClose={() => setOpenSymbol(null)} onOpenDream={openDream} />
      ) : null}
    </View>
  );
});
