import type { ViewInstance } from 'react-native';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { getCaptureOverhang } from '@/apps/dreamer/core/navigation/tabBarMetrics';
import { useTabBarInSideColumn } from '@/apps/dreamer/core/navigation/SideColumnTabBarContext';
import { CollectionFan, COLLECTION_ROUTE, useCollectionEntrySummary } from '@/apps/dreamer/features/badges/CollectionEntry';
import { journalAppearance } from '@/apps/dreamer/features/journal/ui/journalAppearance';
import { JournalPaintingEdge } from '@/apps/dreamer/features/journal/ui/JournalPaintingEdge';
import { JournalPaper } from '@/apps/dreamer/features/journal/ui/JournalPaper';
import { JournalSeparator } from '@/apps/dreamer/features/journal/ui/JournalSeparator';
import { JournalTabHeader } from '@/apps/dreamer/features/journal/ui/JournalTabHeader';
import { Image } from 'expo-image';
import { getSleepSoundCopy } from '@/shared/sleep-sounds/copy';
import { PressableScale } from '@/shared/ui/motion';
import { getDreamerArtwork } from '@/shared/design/dreamerArtwork';
import { RitualPickerSheet } from '@/apps/dreamer/features/ritual/RitualPickerSheet';
import { ScreenContainer } from '@/shared/ui/ScreenContainer';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { DESKTOP_BREAKPOINT, getBottomNavigationLayout, getTabletTabLayout } from '@/shared/design/layout';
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

type ExplorerRowProps = {
  title: string;
  body: string;
  artwork: number;
  collection?: boolean;
  motif?: number;
  stacked: boolean;
  size: number;
  testID: string;
  onPress?: () => void;
};

function ExplorerRow({ artwork, motif, collection, title, body, testID, onPress, stacked, size }: ExplorerRowProps) {
  const { mode, ambience } = useTheme();
  const ink = journalAppearance(mode, ambience);
  const content = (
    <View className={stacked ? 'items-center gap-2 py-3' : 'flex-row items-center gap-3 py-1'}>
      <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        className="shrink-0 items-center justify-center" style={{ width: size, height: size }}>
        <Image testID={testID + '.art'} accessible={false} source={artwork} contentFit="cover"
          cachePolicy="memory" style={{ width: size, height: size }} />
        <JournalPaintingEdge paper={ink.paper} wash />
        {motif ? (
          <Image accessible={false} source={motif} contentFit="contain" cachePolicy="memory"
            style={{ position: 'absolute', width: size * 0.78, height: size * 0.78 }} />
        ) : null}
        {collection ? (
          <View className="absolute">
            <CollectionFan width={Math.round(size * 0.7)} />
          </View>
        ) : null}
      </View>
      <View className={stacked ? 'w-full gap-1' : 'min-w-0 flex-1 gap-1'}>
        <Text accessibilityRole={onPress ? undefined : 'header'} className="font-display text-[23px] leading-[29px]"
          style={{ color: ink.title, textAlign: stacked ? 'center' : 'left' }}>{title}</Text>
        <Text className="font-sans text-[15px] leading-[21px]"
          style={{ color: ink.secondary, textAlign: stacked ? 'center' : 'left' }}>{body}</Text>
      </View>
      {onPress && !stacked ? <IconSymbol name="chevron.right" size={16} color={ink.accent} /> : null}
    </View>
  );

  // The ritual has its own pair of actions immediately below its painting.
  if (!onPress) return <View testID={testID}>{content}</View>;
  return (
    <PressableScale onPress={onPress} testID={testID} accessibilityRole="button"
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
  const row = { size, stacked };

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
        <ScreenContainer maxWidth={Math.min(tabletLayout.maxWidth ?? 680, 680)} desktopPaddingHorizontal={tabletLayout.gutter(20)}>
          <View className="px-5 pb-3 pt-2">
            <ExplorerRow {...row} collection artwork={getDreamerArtwork('observatory', mode)}
              title={t('badges.title')} body={collectionSummary} testID="btn.explore.collection"
              onPress={() => router.push(COLLECTION_ROUTE)} />
            <JournalSeparator testID="explore.section.separator" />
            <ExplorerRow {...row} artwork={getDreamerArtwork('symbols', mode)}
              motif={require('@/assets/images/dreamer/sky/tiles/engraving-wings.webp')}
              title={t('explore.symbols.title')} body={t('explore.symbols.body')}
              testID={TID.Button.ExplorerSymbols} onPress={() => router.push('/symbol-dictionary')} />
            <JournalSeparator testID="explore.section.separator" />
            <ExplorerRow {...row} artwork={require('@/assets/images/dreamer/discover/guides-v2.webp')}
              title={t('explore.guides.title')} body={t('explore.guides.body')}
              testID={TID.Button.ExplorerGuides} onPress={() => router.push('/dream-guides')} />
            {sleepSoundsAvailable ? (
              <>
                <JournalSeparator testID="explore.section.separator" />
                <ExplorerRow {...row} artwork={require('@/assets/images/dreamer/discover/sleep-v2.webp')}
                  title={getSleepSoundCopy(currentLang).screenTitle} body={t('explore.sleep_sounds.body')}
                  testID={TID.Button.ExplorerSleepSounds} onPress={() => router.push('/sleep-sounds')} />
              </>
            ) : null}
            <JournalSeparator testID="explore.section.separator" />
            <ExplorerRow {...row} artwork={require('@/assets/images/dreamer/discover/ritual-v2.webp')}
              title={t('explore.ritual.title')} body={t('explore.ritual.body')} testID="explore.ritual" />
            <View className="gap-2 pt-4">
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

export default withHeaderScroll(ExploreScreen);
