import { DreamFilm } from '@/apps/dreamer/features/guides/films/DreamFilms';
import { EASE } from '@/shared/ui/motion/motion';
import { LivingPainting } from '@/apps/dreamer/features/symbols/ui/LivingPainting';
import { SymbolArtwork } from '@/apps/dreamer/features/symbols/ui/SymbolArtwork';
import {
  SymbolInterpretation,
  SymbolInterpretationUnavailable,
  SymbolQuestions,
  SymbolSection,
  SymbolVariations,
} from '@/apps/dreamer/features/symbols/ui/SymbolReading';
import { readScenes, SymbolScenes } from '@/apps/dreamer/features/symbols/ui/SymbolScenes';
import { MarkdownText } from '@/apps/dreamer/core/ui/MarkdownText';
import { DreamerArtworkWindow } from '@/shared/ui/DreamerBackground';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { DarkTheme, ThemeLayout } from '@/shared/design/journalTheme';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { getSymbolIllustration } from '@/apps/dreamer/features/symbols/illustrations';
import { DREAMER_ARTWORK } from '@/shared/design/dreamerArtwork';
import { Fonts } from '@/shared/design/theme';
import { SPREAD_GUTTER } from '@/shared/design/layout';
import { useContentWindow, useSideGutters } from '@/shared/design/ContentWindowContext';
import { ScrollPerfProvider } from '@/apps/dreamer/core/ui/ScrollPerfContext';
import { useOnboarding } from '@/apps/dreamer/features/onboarding/OnboardingContext';
import { ThemeModeScope } from '@/shared/design/ThemeContext';
import { ScopedTheme } from 'uniwind';
import { useExtendedSymbolContent } from '@/apps/dreamer/features/symbols/useExtendedSymbolContent';
import { useScrollIdle } from '@/apps/dreamer/core/ui/useScrollIdle';
import { useSymbolContent } from '@/apps/dreamer/features/symbols/useSymbolContent';
import { useSymbolAtlasEntry } from '@/apps/dreamer/features/symbols/useSymbolAtlas';
import { getSymbolSpread } from '@/apps/dreamer/features/symbols/symbolGrid';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { buildFirstValueProperties } from '@/apps/dreamer/core/lib/activationAnalytics';
import { trackProductEvent } from '@/shared/analytics/analytics';
import { useBadgeReading } from '@/apps/dreamer/features/badges/useBadgeReading';
import { TID } from '@/shared/platform/testIDs';
import { recordBadgeEvent } from '@/apps/dreamer/features/badges/ledgerStore';
import type { DreamSymbol, SymbolLanguage } from '@/apps/dreamer/features/symbols/types';
import {
  getCategoryName,
  getRelatedSymbols,
  getSymbolById,
} from '@/apps/dreamer/features/symbols/dictionary';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Link, router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { usePaintingArrival } from '@/shared/ui/headerStretch';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TypeScale } from '@/shared/design/typeScale';

// The reading page continues the painting in every journal theme.
const NIGHT = '#0D0919';
const INK = getNoctaliaDesignTokens(DarkTheme, 'dark');
const SKY_FALLBACK = DREAMER_ARTWORK.symbols;
const TOP_BAR_HEIGHT = 52;
// How much of the painting, from its foot, the title and description may cover before the
// painting grows to hold them.
const HERO_COPY_SHARE = 0.55;
// The painting's veil is dark enough to read on over about its lower 40 %: copy that climbs
// higher brings a veil of its own.
const VEIL_DARK_SHARE = 0.4;
// How far above the title the copy's own veil starts to darken.
const COPY_VEIL_LEAD = 48;
const BODY_GUTTER = 24;
const BODY_MAX_WIDTH = 680;
// The painted scenes keep a reading size on a wide window.
const SCENES_MAX_WIDTH = 640;
// Turning the window lays the reading out again in a few passes: its place is kept through them.
const KEEP_PLACE_MS = 1500;

// Over a living painting the name rises just after the sheet opens, so the painting is
// seen first. One object, so a render never starts it again.
const COPY_RISE = {
  animationName: {
    from: { opacity: 0, transform: [{ translateY: 14 }] },
    to: { opacity: 1, transform: [{ translateY: 0 }] },
  },
  animationDuration: 700,
  animationDelay: 320,
  animationTimingFunction: EASE.out,
  animationFillMode: 'both',
} as const;

export function SymbolDetailScreen() {
  // Scope both token consumers and utility classes, leaving the underlying dictionary alone.
  return (
    <ThemeModeScope mode="dark">
      <ScopedTheme theme="dark">
        <SymbolDetailContent />
      </ScopedTheme>
    </ThemeModeScope>
  );
}

function SymbolDetailContent() {
  const { id, source } = useLocalSearchParams<{ id: string; source?: string }>();
  const { state: onboardingState } = useOnboarding();
  const { t, currentLang } = useTranslation();
  // Direct assignment on purpose: it is a compile error if AppLanguage ever
  // gains a language the bundled dictionary has no content for.
  const lang: SymbolLanguage = currentLang;
  const scrollPerf = useScrollIdle();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight, fontScale } = useContentWindow();
  const gutters = useSideGutters();
  // A tablet on its side sets the painting, upright as it was painted, facing the reading.
  const spread = useMemo(() => getSymbolSpread({
    width: windowWidth, height: windowHeight, fontScale,
    windowWidth: windowWidth + gutters.left + gutters.right, leftInset: gutters.left, web: Platform.OS === 'web',
  }), [fontScale, gutters, windowHeight, windowWidth]);
  const spreadOpen = spread !== null;
  // Turning the window hands the painting to its new page: it arrives only as the sheet opens.
  const [openedAsSpread] = useState(spreadOpen);
  const [turned, setTurned] = useState(false);
  if (!turned && spreadOpen !== openedAsSpread) setTurned(true);
  // Measured, since a wide web window may give the screen less than the window.
  const [heroWidth, setHeroWidth] = useState(windowWidth);
  const [heroCopyHeight, setHeroCopyHeight] = useState(0);
  const [bodyWidth, setBodyWidth] = useState(windowWidth);
  const reducedMotion = useReducedMotion();
  const trackedSymbolRef = useRef<string | null>(null);
  const scrollY = useSharedValue(0);

  const symbol = useMemo(() => getSymbolById(id!), [id]);
  const { content: extended, status: extendedStatus } = useExtendedSymbolContent(id, lang);
  // Bundled, read once per language: only the very first symbol opened waits a moment.
  const reading = useSymbolContent(lang)?.[id!];
  const relatedSymbols = useMemo(() => (symbol ? getRelatedSymbols(symbol) : []), [symbol]);
  // The symbols the site paints alive open on that painting, held upright for a phone.
  // The sheet keeps the look it opened with: an atlas that arrives while it is open (a
  // first launch) shows from the next visit instead of reshaping the page under the reader.
  const latestLiving = useSymbolAtlasEntry(symbol?.id);
  const [openedWith] = useState(() => ({ id: symbol?.id, living: latestLiving }));
  const living = openedWith.id === symbol?.id ? openedWith.living : latestLiving;
  const variations = extended?.variations;
  const sceneReadings = useMemo(
    () => (living && variations ? readScenes(living.entry.scenes, variations, lang) : []),
    [lang, living, variations],
  );

  useEffect(() => {
    if (!symbol || trackedSymbolRef.current === symbol.id) return;
    trackedSymbolRef.current = symbol.id;

    const analyticsSource =
      source === 'onboarding' ||
      source === 'dictionary' ||
      source === 'search' ||
      source === 'guide'
        ? source
        : 'unknown';
    void trackProductEvent('symbol_detail_viewed', { source: analyticsSource });

    if (source === 'onboarding' && onboardingState.completionReason === 'dictionary') {
      void trackProductEvent(
        'first_value_viewed',
        buildFirstValueProperties(onboardingState, 'symbol_detail')
      );
    }
  }, [onboardingState, source, symbol]);
  // For the collection: an entry read to its end, whichever way it was opened. The end of
  // the text is compared on the UI thread; React hears of it once, when it comes into view.
  const symbolId = symbol?.id ?? null;
  // Only a loaded entry has an end: while its interpretation loads, or offline, the short body
  // a tall window shows whole is not the entry read.
  const textLoaded = extendedStatus === 'ready';
  const hasFullText = Boolean(extended?.fullInterpretation);
  const textEndY = useSharedValue(Number.POSITIVE_INFINITY);
  const body = useRef({ y: 0, height: Number.POSITIVE_INFINITY });
  useEffect(() => {
    // Without a full interpretation the body keeps the layout it had while loading.
    if (textLoaded && !hasFullText) textEndY.set(body.current.y + body.current.height);
  }, [hasFullText, textEndY, textLoaded]);
  const viewportHeight = useSharedValue(0);
  const [readToEndOf, setReadToEndOf] = useState<string | null>(null);
  useBadgeReading(symbolId !== null && readToEndOf === symbolId ? symbolId : null, () => {
    if (symbolId) recordBadgeEvent({ type: 'symbol_read', symbolId });
  });

  // The reading keeps its place as the painting above it moves to a page of its own, or back.
  const scrollView = useRef<React.ComponentRef<typeof Animated.ScrollView>>(null);
  const spreadShown = useRef(spreadOpen);
  const keptPlace = useRef<{ share: number; until: number } | null>(null);
  useLayoutEffect(() => {
    if (spreadShown.current === spreadOpen) return;
    spreadShown.current = spreadOpen;
    const { y, height } = body.current;
    keptPlace.current = { share: (scrollY.get() - y) / height, until: Date.now() + KEEP_PLACE_MS };
  }, [scrollY, spreadOpen]);

  // A living painting takes most of the screen: the page opens inside it.
  const paintingHeight = living
    ? Math.max(460, windowHeight * 0.72)
    : Math.min(560, Math.max(380, windowHeight * 0.58));
  // The copy rests on the painting's darkened lower part. A short, narrow window (the folded
  // iPhone Duo) wraps the description into more lines than that part holds, so the painting
  // grows instead of laying the copy over its bright middle.
  const copyFitHeight = Math.min(windowHeight * 0.9, heroCopyHeight / HERO_COPY_SHARE);
  const heroHeight = spreadOpen ? windowHeight : Math.round(Math.max(
    paintingHeight, copyFitHeight, heroCopyHeight + insets.top + TOP_BAR_HEIGHT + 16,
  ));
  // Even grown (up to 90 % of the window), the painting can leave a long description's title
  // and first lines on its lighter middle: the copy then brings a veil of its own, deeper the
  // higher it climbs. Measured against the whole hero, as the painting's own veil is.
  const copyShare = heroHeight > 0 ? heroCopyHeight / heroHeight : 0;
  const copyVeil = Math.min(1, Math.max(0, (copyShare - VEIL_DARK_SHARE) / 0.15)) * 0.5;
  const paintingWidth = spread?.spine ?? heroWidth;
  const heroFrame = useMemo(() => ({ width: paintingWidth, height: heroHeight }), [heroHeight, paintingWidth]);
  const collapseAt = heroHeight - insets.top - TOP_BAR_HEIGHT;
  // Facing its painting, the reading passes under the status bar from its first line.
  const barAt = spreadOpen ? 28 : collapseAt;
  const barFrom = spreadOpen ? 4 : collapseAt - 48;

  const onScroll = useAnimatedScrollHandler((event) => {
    scrollY.set(event.contentOffset.y);
  });
  useAnimatedReaction(() => scrollY.get() + viewportHeight.get() >= textEndY.get(), (reached, previous) => {
    if (reached && !previous && symbolId) scheduleOnRN(setReadToEndOf, symbolId);
  }, [symbolId]);

  // Scroll-derived, so it runs on the UI thread. The artwork drifts at a third of
  // the scroll speed and the page reads as a window onto the sky; reduce motion
  // keeps it pinned to the content. On its own page the painting does not scroll.
  // Like every painting, the hero settles as the sheet opens.
  const heroArrival = usePaintingArrival();
  const heroArtStyle = useAnimatedStyle(() => {
    if (reducedMotion) return {};
    if (spreadOpen) return { transform: [{ translateY: 0 }, { scale: 1 }] };
    const y = scrollY.get();
    return {
      transform: [
        { translateY: y > 0 ? y * 0.35 : y },
        { scale: y < 0 ? 1 + -y / heroHeight : 1 },
      ],
    };
  });

  // State indication: once the hero has scrolled away, a solid bar with the
  // symbol's name takes over so the content never runs under the status bar.
  const barStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.get(), [barFrom, barAt], [0, 1], Extrapolation.CLAMP),
  }));

  if (!symbol) {
    return (
      <View style={[styles.emptyState, { backgroundColor: NIGHT }]}>
        <DreamerArtworkWindow scene="symbols" />
        <Text style={[styles.emptyText, { color: INK.text.secondary }]}>
          {t('symbols.not_found')}
        </Text>
      </View>
    );
  }

  const name = symbol.names[lang] ?? symbol.names.en;
  const categoryName = getCategoryName(symbol.category, lang);
  const illustration = getSymbolIllustration(symbol.id, 'hero');

  const heroCopy = (
    <Animated.View
      onLayout={(event: LayoutChangeEvent) => setHeroCopyHeight(Math.ceil(event.nativeEvent.layout.height))}
      style={[styles.heroCopy, spreadOpen && { paddingBottom: insets.bottom + 28 }, living && !reducedMotion && !turned ? COPY_RISE : null]}>
      <View style={styles.category}>
        <View style={styles.categoryLine} />
        <Text style={styles.categoryText}>{categoryName}</Text>
      </View>
      <Text
        selectable
        accessibilityRole="header"
        style={[styles.title, { color: INK.text.primary }]}
      >
        {name}
      </Text>
      <MarkdownText
        selectable
        style={styles.lede}
      >
        {reading?.shortDescription ?? ''}
      </MarkdownText>
    </Animated.View>
  );

  const hero = (
    <View style={[styles.hero, { height: heroHeight }]} onLayout={(event: LayoutChangeEvent) => setHeroWidth(event.nativeEvent.layout.width)}>
      {/* Opened from a thumbnail on iOS 18 and later, the sheet grows out of it into
          this painting, and shrinks back into it on the way back. */}
      <Link.AppleZoomTarget>
        <Animated.View
          style={[StyleSheet.absoluteFill, heroArtStyle]}
          accessible={false}
          importantForAccessibility="no-hide-descendants"
        >
          <Animated.View style={[StyleSheet.absoluteFill, turned ? null : heroArrival]}>
            {living ? (
              <LivingPainting
                atlas={living.atlas}
                symbolId={symbol.id}
                picture={living.entry.portrait}
                position={living.entry.portrait.position}
                layers={living.entry.layers}
                frame={heroFrame}
                arrive={!turned}
                placeholder={SKY_FALLBACK}
                transition={200}
              />
            ) : (
              <Image
                source={illustration ?? SKY_FALLBACK}
                // Offline before the first visit, the sheet keeps its night sky.
                placeholder={illustration ? SKY_FALLBACK : undefined}
                placeholderContentFit="cover"
                contentFit="cover"
                contentPosition={illustration ? 'center' : 'top'}
                transition={illustration ? 200 : 0}
                style={StyleSheet.absoluteFill}
              />
            )}
          </Animated.View>
        </Animated.View>
      </Link.AppleZoomTarget>
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(8,3,15,0.55)', 'rgba(8,3,15,0.04)', 'rgba(8,3,15,0.45)', 'rgba(13,9,25,0.94)']}
        locations={[0, 0.3, 0.56, 0.9]}
        style={StyleSheet.absoluteFill}
      />
      {copyVeil > 0 ? (
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(9,4,19,0)', `rgba(9,4,19,${copyVeil.toFixed(2)})`]}
          locations={[0, COPY_VEIL_LEAD / (heroCopyHeight + COPY_VEIL_LEAD)]}
          style={[styles.copyVeil, { height: heroCopyHeight + COPY_VEIL_LEAD }]}
        />
      ) : null}
      <LinearGradient
        pointerEvents="none"
        colors={[`${NIGHT}00`, NIGHT]}
        style={styles.heroFade}
      />
      {spreadOpen ? (
        <LinearGradient pointerEvents="none" start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
          colors={[`${NIGHT}00`, NIGHT]} style={styles.paintingEdge} />
      ) : null}
      {spreadOpen ? null : heroCopy}
    </View>
  );

  return (
    <ScrollPerfProvider activity={scrollPerf.activity}>
      <View style={styles.screen} testID={TID.Screen.SymbolDetail}>
        {/* The reading scrolls over the whole window, so a drag on the painting moves it too. */}
        {spread ? <View style={[styles.paintingPage, { width: spread.spine }]}>{hero}</View> : null}
        <Animated.ScrollView
          ref={scrollView}
          style={styles.scrollView}
          contentContainerStyle={[
            { paddingBottom: insets.bottom + 56 },
            spread && { paddingTop: insets.top + 16, paddingLeft: spread.spine + SPREAD_GUTTER - BODY_GUTTER },
          ]}
          contentInsetAdjustmentBehavior="never"
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={onScroll}
          onLayout={(event: LayoutChangeEvent) => viewportHeight.set(event.nativeEvent.layout.height)}
          onScrollBeginDrag={() => { keptPlace.current = null; scrollPerf.onScrollBeginDrag(); }}
          onScrollEndDrag={scrollPerf.onScrollEndDrag}
          onMomentumScrollBegin={scrollPerf.onMomentumScrollBegin}
          onMomentumScrollEnd={scrollPerf.onMomentumScrollEnd}
        >
          {spreadOpen ? null : hero}

          <View style={styles.body} onLayout={(event: LayoutChangeEvent) => {
            const { y, width, height } = event.nativeEvent.layout;
            setBodyWidth(width);
            body.current = { y, height };
            if (textLoaded) textEndY.set(y + height);
            const kept = keptPlace.current;
            if (kept && Date.now() < kept.until) {
              scrollView.current?.scrollTo({ y: kept.share <= 0 ? 0 : y + kept.share * height, animated: false });
            }
          }}>
            {/* The hero has given the symbol's sense. The interpretation follows, closed on
                its opening; then the reader finds their own dream (its scene, its
                situation, a few questions). */}
            {extended?.fullInterpretation ? (
              <SymbolInterpretation html={extended.fullInterpretation} ink={INK} />
            ) : extendedStatus === 'unavailable' ? (
              <SymbolInterpretationUnavailable />
            ) : null}

            {symbol.id === 'ocean' && <DreamFilm id="meaning" language={lang} />}

            {living && sceneReadings.length > 0 ? (
              <SymbolSection label={t('symbols.scenes')}>
                <SymbolScenes
                  atlas={living.atlas}
                  symbolId={symbol.id}
                  readings={sceneReadings}
                  width={Math.min(SCENES_MAX_WIDTH, bodyWidth - BODY_GUTTER * 2)}
                  noctalia={INK}
                />
              </SymbolSection>
            ) : null}

            {extended?.variations && extended.variations.length > 0 ? (
              <SymbolVariations variations={extended.variations} ink={INK} />
            ) : null}

            {reading && reading.askYourself.length > 0 ? (
              <SymbolQuestions questions={reading.askYourself} ink={INK} />
            ) : null}

            {relatedSymbols.length > 0 ? (
              <SymbolSection label={t('symbols.related')}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.relatedScroller}
                  contentContainerStyle={styles.relatedPosters}
                >
                  {relatedSymbols.map((related) => (
                    <RelatedPoster key={related.id} symbol={related} lang={lang} />
                  ))}
                </ScrollView>
              </SymbolSection>
            ) : null}
            {/* The entry's last line: reaching it is reading the entry to its end. */}
            <View testID="symbol.detail.end" />
          </View>
        </Animated.ScrollView>
        {/* The words on the painting's page lie over the reading, so they can be selected, and
            scroll where large text makes them taller than the page. */}
        {spread ? (
          <ScrollView testID="symbol.detail.painting.copy" alwaysBounceVertical={false} showsVerticalScrollIndicator={false}
            contentInsetAdjustmentBehavior="never"
            style={[styles.paintingCopy, { width: spread.spine, maxHeight: windowHeight - insets.top - TOP_BAR_HEIGHT }]}>
            {heroCopy}
          </ScrollView>
        ) : null}

        <View pointerEvents="box-none" style={[styles.topBar, { paddingTop: insets.top, height: insets.top + TOP_BAR_HEIGHT }]}>
          <Animated.View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, spread && { left: spread.spine, bottom: TOP_BAR_HEIGHT - 8 }, barStyle]}
          >
            <View style={[StyleSheet.absoluteFill, { backgroundColor: NIGHT }]} />
            <LinearGradient
              colors={[NIGHT, `${NIGHT}00`]}
              style={styles.topBarEdge}
            />
          </Animated.View>
          <Pressable
            onPress={() => router.back()}
            style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={t('journal.back_button')}
            hitSlop={8}
          >
            <IconSymbol name="chevron.left" size={21} color={INK.text.primary} />
          </Pressable>
          {/* The painting's page always shows the name. */}
          {spreadOpen ? null : (
            <Animated.Text
              numberOfLines={1}
              accessible={false}
              importantForAccessibility="no"
              style={[styles.barTitle, { color: INK.text.primary }, barStyle]}
            >
              {name}
            </Animated.Text>
          )}
        </View>
      </View>
    </ScrollPerfProvider>
  );
}

function RelatedPoster({ symbol, lang }: { symbol: DreamSymbol; lang: SymbolLanguage }) {
  const name = symbol.names[lang] ?? symbol.names.en;
  // Large text widens the poster so a long single word never breaks mid-word.
  const { fontScale } = useWindowDimensions();
  const posterWidth = Math.round(140 * Math.min(Math.max(fontScale, 1), 1.5));
  return (
    <Pressable
      onPress={() => router.replace(`/symbol-detail/${symbol.id}` as any)}
      accessibilityRole="button"
      accessibilityLabel={name}
      style={({ pressed }) => [
        styles.poster,
        { width: posterWidth },
        { backgroundColor: INK.surface.soft, borderColor: INK.surface.border },
        pressed && styles.posterPressed,
      ]}
    >
      <SymbolArtwork symbolId={symbol.id} size="poster" />
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(9,4,19,0)', 'rgba(9,4,19,0.88)']}
        locations={[0.35, 1]}
        style={StyleSheet.absoluteFill}
      />
      <Text style={[styles.posterCategory, { color: INK.accent.text }]} numberOfLines={1}>
        {getCategoryName(symbol.category, lang)}
      </Text>
      <Text
        style={[styles.posterName, { color: INK.text.primary }]}
        numberOfLines={2}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
      >
        {name}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: NIGHT },
  scrollView: { flex: 1 },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: ThemeLayout.spacing.md,
    overflow: 'hidden',
  },
  emptyText: { fontFamily: Fonts.outfit.medium, fontSize: TypeScale.body.fontSize },
  hero: { overflow: 'hidden', justifyContent: 'flex-end', backgroundColor: NIGHT },
  copyVeil: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  heroFade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 80 },
  paintingCopy: { position: 'absolute', left: 0, bottom: 0, flexGrow: 0 },
  paintingPage: { position: 'absolute', top: 0, bottom: 0, left: 0 },
  paintingEdge: { position: 'absolute', top: 0, right: 0, bottom: 0, width: 120 },
  // The same column as the body, so the page reads down one edge.
  heroCopy: { width: '100%', maxWidth: BODY_MAX_WIDTH, alignSelf: 'center', paddingHorizontal: BODY_GUTTER, paddingBottom: 4, gap: 12 },
  category: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  categoryLine: { width: 21, height: 1, backgroundColor: INK.accent.text, opacity: 0.76 },
  categoryText: {
    flexShrink: 1,
    fontFamily: Fonts.outfit.medium,
    fontSize: TypeScale.overline.fontSize,
    lineHeight: TypeScale.overline.lineHeight,
    letterSpacing: 2,
    color: INK.accent.text,
    textTransform: 'uppercase',
  },
  title: {
    fontFamily: Fonts.fraunces.semiBold,
    fontSize: 46,
    // Android cuts a selectable title at its line box: Fraunces needs 57 for its g, p and q.
    lineHeight: 58,
    letterSpacing: -0.5,
    textShadowColor: 'rgba(8,3,15,0.7)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 18,
  },
  lede: { fontFamily: Fonts.fraunces.regular, fontSize: TypeScale.h3.fontSize, lineHeight: 28, color: '#E4DBE8' },
  // A reading measure on a wide window: lines stay short enough to follow.
  body: { width: '100%', maxWidth: BODY_MAX_WIDTH, alignSelf: 'center', paddingHorizontal: BODY_GUTTER },
  relatedScroller: { marginHorizontal: -24 },
  relatedPosters: { gap: 12, paddingHorizontal: 24 },
  poster: { width: 140, height: 184, borderRadius: 16, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', justifyContent: 'flex-end', padding: 12, gap: 4 },
  posterPressed: { opacity: 0.85, transform: [{ scale: 0.97 }] },
  posterCategory: { fontFamily: Fonts.outfit.medium, fontSize: TypeScale.overline.fontSize, lineHeight: TypeScale.overline.lineHeight, letterSpacing: TypeScale.overline.letterSpacing, textTransform: 'uppercase' },
  posterName: { fontFamily: Fonts.fraunces.medium, fontSize: TypeScale.h3.fontSize, lineHeight: 22 },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
  },
  topBarEdge: { position: 'absolute', left: 0, right: 0, bottom: -28, height: 28 },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(9,4,19,0.55)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,247,237,0.28)',
  },
  barTitle: { flex: 1, fontFamily: Fonts.fraunces.semiBold, fontSize: TypeScale.h3.fontSize, lineHeight: TypeScale.h3.lineHeight, paddingRight: 12 },
  pressed: { opacity: 0.72 },
});
