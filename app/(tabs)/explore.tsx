import type { ViewInstance } from 'react-native';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { getCaptureOverhang } from '@/apps/dreamer/core/navigation/tabBarMetrics';
import { useTabBarInSideColumn } from '@/apps/dreamer/core/navigation/SideColumnTabBarContext';
import { CollectionFan, COLLECTION_ROUTE, useCollectionEntrySummary } from '@/apps/dreamer/features/badges/CollectionEntry';
import { journalAppearance, journalPaper } from '@/apps/dreamer/features/journal/ui/journalAppearance';
import { JournalPaintingEdge } from '@/apps/dreamer/features/journal/ui/JournalPaintingEdge';
import { JournalPaper } from '@/apps/dreamer/features/journal/ui/JournalPaper';
import { JournalSeparator } from '@/apps/dreamer/features/journal/ui/JournalSeparator';
import { getTabPaintingRise, JournalTabHeader } from '@/apps/dreamer/features/journal/ui/JournalTabHeader';
import { Image } from 'expo-image';
import { getSleepSoundCopy } from '@/shared/sleep-sounds/copy';
import { PressableScale } from '@/shared/ui/motion';
import { getDreamerArtwork } from '@/shared/design/dreamerArtwork';
import { RitualPickerSheet } from '@/apps/dreamer/features/ritual/RitualPickerSheet';
import { ScreenContainer } from '@/shared/ui/ScreenContainer';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import {
  DESKTOP_BREAKPOINT, EXPANDED_WINDOW_MIN_HEIGHT, getBottomNavigationLayout, getTabletTabLayout, TABLET_BREAKPOINT,
} from '@/shared/design/layout';
import { ThemeLayout } from '@/shared/design/journalTheme';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { RITUALS, type RitualId } from '@/apps/dreamer/features/ritual/rituals';
import { isSleepSoundsAvailable } from '@/apps/dreamer/features/sleep-sounds/feature';
import { TID } from '@/shared/platform/testIDs';
import { getRitualPreference, saveRitualPreference } from '@/apps/dreamer/core/preferences';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Platform, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HeaderScrollView, useHeaderScroll } from '@/shared/ui/headerStretch';
import { withHeaderScroll } from '@/shared/ui/HeaderScrollScope';

// TalkBack rejects input-focus events while its window transition is unstable.
// Its WindowEventInterpreter uses 550 ms; leave one small scheduling margin.
// https://github.com/google/talkback/blob/master/utils/src/main/java/com/google/android/accessibility/utils/input/WindowEventInterpreter.java
const TALKBACK_WINDOW_SETTLE_MS = 600;

const CARD_GAP = 24;
/** A card's copy under its painting: the space above it, its title and one or two lines. */
const CARD_COPY_HEIGHT = 92;
/** The ritual's two actions, where its card has no room beside its painting. */
const RITUAL_ACTIONS_HEIGHT = 120;

/**
 * The size of a large window's cards, two abreast and three on its side. The paintings
 * share the height the page has left, within what suits a card's width; longer text
 * grows its card and the page scrolls.
 */
export function getExploreCards({ width, height, entries, columns }: {
  /** The width the cards share. */
  width: number;
  /** The height left to them between the page's title and the navigation. */
  height: number;
  /** How many entries, the ritual included. */
  entries: number;
  columns: number;
}) {
  const cardWidth = Math.floor((width - (columns - 1) * CARD_GAP) / columns);
  // The ritual comes last and brings its two actions: it takes all that is left of its row.
  const ritualColumns = columns - (entries - 1) % columns;
  const rows = Math.ceil(entries / columns);
  // Alone on its row the ritual has its copy beside its painting, not under it.
  const copyRows = ritualColumns === columns ? rows - 1 : rows;
  const share = (height - (rows - 1) * CARD_GAP - copyRows * CARD_COPY_HEIGHT
    - (ritualColumns === 1 ? RITUAL_ACTIONS_HEIGHT : 0)) / rows;
  return {
    cardWidth,
    paintingHeight: Math.round(Math.max(cardWidth * 0.42, Math.min(cardWidth * 0.64, share))),
    ritualColumns,
  };
}

type ExplorerRowProps = {
  title: string;
  body: string;
  artwork: number;
  collection?: boolean;
  motif?: number;
  stacked: boolean;
  size: number;
  /** On a large window the entry is a card: its painting above its copy, or beside it across several columns. */
  card?: { width: number; paintingHeight: number; columns: number };
  testID: string;
  onPress?: () => void;
  /** Actions that belong to the entry, under its copy. */
  children?: React.ReactNode;
};

function ExplorerRow({ artwork, motif, collection, title, body, testID, onPress, stacked, size, card, children }: ExplorerRowProps) {
  const { mode, ambience } = useTheme();
  const ink = journalAppearance(mode, ambience);
  const centered = stacked || Boolean(card);
  const beside = card !== undefined && card.columns > 1;
  const cardStyle = card ? { width: card.width * card.columns + CARD_GAP * (card.columns - 1) } : undefined;
  const painting = card ? { width: card.width, height: card.paintingHeight } : { width: size, height: size };
  const content = (
    <View className={card ? (beside ? 'flex-row gap-6' : 'gap-3')
      : stacked ? 'items-center gap-2 py-3' : 'flex-row items-center gap-3 py-1'}>
      <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        className="shrink-0 items-center justify-center"
        style={card && !ink.light ? { ...painting, borderRadius: 24, overflow: 'hidden' } : painting}>
        <Image testID={testID + '.art'} accessible={false} source={artwork} contentFit="cover"
          contentPosition={card ? { left: '50%', top: '30%' } : 'center'}
          cachePolicy="memory" style={painting} />
        <JournalPaintingEdge paper={ink.paper} wash={!card || ink.light} bottom={painting.height * 0.42} />
        {motif ? (
          <Image accessible={false} source={motif} contentFit="contain" cachePolicy="memory"
            style={{ position: 'absolute', width: painting.height * (card ? 0.66 : 0.78), height: painting.height * (card ? 0.66 : 0.78) }} />
        ) : null}
        {collection ? (
          <View className="absolute">
            <CollectionFan width={Math.round(painting.height * (card ? 0.86 : 0.7))} />
          </View>
        ) : null}
      </View>
      <View className={beside ? 'min-w-0 flex-1 justify-center gap-1' : centered ? 'w-full gap-1' : 'min-w-0 flex-1 gap-1'}>
        <Text accessibilityRole={onPress ? undefined : 'header'} className="font-display text-[23px] leading-[29px]"
          style={{ color: ink.title, textAlign: centered ? 'center' : 'left' }}>{title}</Text>
        <Text className="font-sans text-[15px] leading-[21px]"
          style={{ color: ink.secondary, textAlign: centered ? 'center' : 'left' }}>{body}</Text>
        {card ? children : null}
      </View>
      {onPress && !centered ? <IconSymbol name="chevron.right" size={16} color={ink.accent} /> : null}
    </View>
  );

  // The ritual has its own pair of actions immediately below its painting.
  if (!onPress) return <View testID={testID} style={cardStyle}>{content}{card ? null : children}</View>;
  return (
    <PressableScale onPress={onPress} testID={testID} accessibilityRole="button" style={cardStyle}
      accessibilityLabel={collection ? title + '. ' + body : title}
      accessibilityHint={collection ? undefined : body} haptic="light">
      {content}
    </PressableScale>
  );
}

function ExploreScreen() {
  // This screen's own scroll, published to its header painting and title.
  const onHeaderScroll = useHeaderScroll();
  const collectionSummary = useCollectionEntrySummary();
  const { t, currentLang } = useTranslation();
  const { mode, ambience } = useTheme();
  const ink = journalAppearance(mode, ambience);
  const { width, height, fontScale } = useContentWindow();
  // Browser text zoom can change the heading independently of native fontScale.
  const [largeWebText, setLargeWebText] = useState(false);
  const stacked = width < 600 && (fontScale >= 1.4 || largeWebText);
  const tabletLayout = getTabletTabLayout(width, height, fontScale);
  const insets = useSafeAreaInsets();
  const [selectedRitualId, setSelectedRitualId] = useState<RitualId>('starter');
  const [pickerVisible, setPickerVisible] = useState(false);
  const preferenceRevision = useRef(0);
  const changeRitualRef = useRef<ViewInstance>(null);
  const wasPickerVisible = useRef(false);
  const screenFocused = useRef(false);

  const restoreFocusPending = useRef(false);
  const [androidWindowFocused, setAndroidWindowFocused] = useState(true);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    // Compose presents the sheet in a separate window. Its dismissal can
    // outlive the React render which closes the picker.
    const focus = AppState.addEventListener('focus', () => setAndroidWindowFocused(true));
    const blur = AppState.addEventListener('blur', () => setAndroidWindowFocused(false));
    return () => {
      focus.remove();
      blur.remove();
    };
  }, []);

  useEffect(() => {
    if (wasPickerVisible.current && !pickerVisible) restoreFocusPending.current = true;
    wasPickerVisible.current = pickerVisible;
    if (pickerVisible) {
      restoreFocusPending.current = false;
      return;
    }
    if (!restoreFocusPending.current) return;
    if (Platform.OS === 'android' && !androidWindowFocused) return;

    const restore = () => {
      if (!restoreFocusPending.current) return;
      restoreFocusPending.current = false;
      if (!screenFocused.current) return;
      const trigger = changeRitualRef.current;
      if (!trigger) return;
      if (Platform.OS === 'web') {
        trigger.focus();
      } else {
        // View.focus() sends a TextInput command on native; it does not
        // restore TalkBack focus on a Pressable.
        AccessibilityInfo.sendAccessibilityEvent(trigger, 'focus');
      }
    };
    if (Platform.OS !== 'web') {
      // Activity focus returns before TalkBack's window-stability gate opens.
      // This bounded wait starts only after Android actually regains focus.
      const timer = setTimeout(restore, Platform.OS === 'android' ? TALKBACK_WINDOW_SETTLE_MS : 120);
      return () => clearTimeout(timer);
    }
    // Let the web dialog unmount before focusing its trigger.
    const frame = requestAnimationFrame(restore);
    return () => cancelAnimationFrame(frame);
  }, [pickerVisible, androidWindowFocused]);
  const isDesktopLayout = Platform.OS === 'web' && width >= DESKTOP_BREAKPOINT;
  const navigationLayout = getBottomNavigationLayout(width, height, fontScale);
  const scrollHeader = navigationLayout.compact && navigationLayout.largeText && !isDesktopLayout;
  const tabBarInSideColumn = useTabBarInSideColumn();
  // In the iPhone Duo's side column the navigation leaves the bottom free but for the safe area.
  const navigationClearance = tabBarInSideColumn
    ? insets.bottom
    : navigationLayout.barHeight + Math.max(insets.bottom, navigationLayout.minimumBottomInset);
  const overhang = tabBarInSideColumn || isDesktopLayout ? 0 : getCaptureOverhang(navigationLayout);
  const scrollBottomPadding = isDesktopLayout
    ? ThemeLayout.spacing.xl
    : (scrollHeader ? 0 : navigationClearance) + overhang + ThemeLayout.spacing.lg;
  const sleepSoundsAvailable = isSleepSoundsAvailable(Platform.OS);
  // Reserve the header, both ritual actions, the raised capture button and the Journal separators.
  // Limit only the paintings. Longer text grows its row and the screen scrolls normally.
  const entries = sleepSoundsAvailable ? 5 : 4;
  const readingHeight = height - insets.top - navigationClearance;
  // The sounds description can wrap by one line. On short portrait screens
  // let the art shrink to the text block (29 + 4 + 21) before relying on scroll.
  const textReserve = sleepSoundsAvailable && overhang ? 21 : 0;
  const rowHeight = (readingHeight - 156 - 120 - overhang - (entries - 1) * 17 - textReserve) / entries;
  const minSize = overhang ? 54 : 76;
  const size = stacked ? 100 : Math.max(minSize, Math.min(width < 360 ? 76 : 100, Math.floor(rowHeight) - 8));
  // A large native window shows its entries as cards. A phone on its side is as wide but keeps its list.
  const large = tabletLayout.maxWidth !== undefined && width >= TABLET_BREAKPOINT && height >= EXPANDED_WINDOW_MIN_HEIGHT;
  const grid = large ? getExploreCards({
    width: width - 48,
    height: readingHeight - 192 - getTabPaintingRise(width, height) - overhang,
    entries,
    columns: tabletLayout.twoColumns && width > height ? 3 : 2,
  }) : null;
  const cardOf = (columns: number) => grid ? { width: grid.cardWidth, paintingHeight: grid.paintingHeight, columns } : undefined;
  const row = { size, stacked, card: cardOf(1) };
  const separator = grid ? null : <JournalSeparator testID="explore.section.separator" />;

  useFocusEffect(
    useCallback(() => {
      let active = true;
      screenFocused.current = true;
      const revision = preferenceRevision.current;

      void getRitualPreference()
        .then((preferredRitualId) => {
          if (!active || revision !== preferenceRevision.current) return;
          const preferredRitual = RITUALS.find((ritual) => ritual.id === preferredRitualId);
          setSelectedRitualId(preferredRitual?.id ?? 'starter');
        })
        .catch(() => {
          if (active && revision === preferenceRevision.current) setSelectedRitualId('starter');
        });

      return () => {
        active = false;
        screenFocused.current = false;
        restoreFocusPending.current = false;
      };
    }, [setSelectedRitualId]),
  );

  const ritual = RITUALS.find((entry) => entry.id === selectedRitualId) ?? RITUALS[0];
  const openRitual = t('explore.ritual.open', { ritual: t(ritual.labelKey) });

  return (
    <View className="flex-1" style={{ backgroundColor: ink.paper }} testID={TID.Screen.Explore}>
      <HeaderScrollView
        className="flex-1"
        onScroll={onHeaderScroll}
        scrollEventThrottle={16}
        // The header scrolls away with the resources, as on Today. In short windows
        // the viewport must also end above navigation. The header already owns top
        // safe-area padding; avoid automatically adding that inset a second time.
        style={scrollHeader ? { marginBottom: navigationClearance } : undefined}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{ paddingBottom: scrollBottomPadding }}
        showsVerticalScrollIndicator={false}
      >
        <JournalTabHeader scene="path" titleKey="explore.title" settingsTestID={TID.Button.HeaderExploreSettings}
          brand={!stacked || width >= 420} onLargeWebText={setLargeWebText} />
        <ScreenContainer maxWidth={grid ? tabletLayout.maxWidth : Math.min(tabletLayout.maxWidth ?? 680, 680)} desktopPaddingHorizontal={tabletLayout.gutter(20)}>
          <View className={grid ? 'flex-row flex-wrap px-5 pb-3 pt-2' : 'px-5 pb-3 pt-2'} style={grid ? { gap: CARD_GAP } : undefined}>
            <ExplorerRow {...row} collection artwork={getDreamerArtwork('observatory', mode)}
              title={t('badges.title')} body={collectionSummary} testID="btn.explore.collection"
              onPress={() => router.push(COLLECTION_ROUTE)} />
            {separator}
            <ExplorerRow {...row} artwork={getDreamerArtwork('symbols', mode)}
              motif={require('@/assets/images/dreamer/sky/tiles/engraving-wings.webp')}
              title={t('explore.symbols.title')} body={t('explore.symbols.body')}
              testID={TID.Button.ExplorerSymbols} onPress={() => router.push('/symbol-dictionary')} />
            {separator}
            <ExplorerRow {...row} artwork={require('@/assets/images/dreamer/discover/guides-v2.webp')}
              title={t('explore.guides.title')} body={t('explore.guides.body')}
              testID={TID.Button.ExplorerGuides} onPress={() => router.push('/dream-guides')} />
            {sleepSoundsAvailable ? (
              <>
                {separator}
                <ExplorerRow {...row} artwork={require('@/assets/images/dreamer/discover/sleep-v2.webp')}
                  title={getSleepSoundCopy(currentLang).screenTitle} body={t('explore.sleep_sounds.body')}
                  testID={TID.Button.ExplorerSleepSounds} onPress={() => router.push('/sleep-sounds')} />
              </>
            ) : null}
            {separator}
            <ExplorerRow {...row} card={cardOf(grid?.ritualColumns ?? 1)} artwork={require('@/assets/images/dreamer/discover/ritual-v2.webp')}
              title={t('explore.ritual.title')} body={t('explore.ritual.body')} testID="explore.ritual">
              <View className={grid ? 'w-full max-w-[420px] gap-2 self-center pt-4' : 'gap-2 pt-4'}>
                <PressableScale onPress={() => router.push(`/ritual/${ritual.id}`)} accessibilityRole="button"
                  accessibilityLabel={openRitual}
                  testID={TID.Button.ExplorerRitual}
                  className="min-h-[52px] items-center justify-center rounded-[16px] bg-champagne px-4 py-3">
                  <Text className="text-center font-sans-bold text-body leading-[20px] text-on-champagne">
                    {openRitual}
                  </Text>
                </PressableScale>
                <Pressable ref={changeRitualRef} focusable onPress={() => setPickerVisible(true)} accessibilityRole="button"
                  testID="explorer-change-ritual" className="min-h-11 items-center justify-center rounded-[16px] px-4 py-2 active:opacity-[0.78]">
                  <Text style={{ color: ink.accent }} className="text-center font-sans-medium text-body leading-[22px]">{t('explore.ritual.change')}</Text>
                </Pressable>
              </View>
            </ExplorerRow>
          </View>
        </ScreenContainer>
      </HeaderScrollView>
      <JournalPaper />
      {pickerVisible ? <RitualPickerSheet currentId={selectedRitualId}
        onClose={() => setPickerVisible(false)}
        onConfirm={async (id) => {
          await saveRitualPreference(id);
          preferenceRevision.current++;
          setSelectedRitualId(id);
          setPickerVisible(false);
        }} /> : null}
    </View>
  );
}

export default withHeaderScroll(ExploreScreen, { ground: journalPaper });
