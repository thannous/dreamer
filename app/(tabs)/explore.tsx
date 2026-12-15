import type { ViewInstance } from 'react-native';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { useTabBarInSideColumn } from '@/apps/dreamer/core/navigation/SideColumnTabBarContext';
import { useQuickSettings } from '@/apps/dreamer/features/settings/QuickSettingsContext';
import { CollectionEntryCard } from '@/apps/dreamer/features/badges/CollectionEntry';
import { Image } from 'expo-image';
import { getSleepSoundCopy } from '@/shared/sleep-sounds/copy';
import { PressableScale } from '@/shared/ui/motion';
import { NoctaliaScreenHeader } from '@/apps/dreamer/core/ui/NoctaliaScreenHeader';
import { RitualPickerSheet } from '@/apps/dreamer/features/ritual/RitualPickerSheet';
import { ScreenContainer } from '@/shared/ui/ScreenContainer';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { DESKTOP_BREAKPOINT, getBottomNavigationLayout, getTabletTabLayout } from '@/shared/design/layout';
import { ThemeLayout } from '@/shared/design/journalTheme';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { RITUALS, type RitualId } from '@/apps/dreamer/features/ritual/rituals';
import { isSleepSoundsAvailable } from '@/apps/dreamer/features/sleep-sounds/feature';
import { TID } from '@/shared/platform/testIDs';
import { getRitualPreference, saveRitualPreference } from '@/apps/dreamer/core/preferences';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Platform, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HeaderScrollView, useHeaderScroll } from '@/shared/ui/headerStretch';
import { withHeaderScroll } from '@/shared/ui/HeaderScrollScope';

// TalkBack rejects input-focus events while its window transition is unstable.
// Its WindowEventInterpreter uses 550 ms; leave one small scheduling margin.
// https://github.com/google/talkback/blob/master/utils/src/main/java/com/google/android/accessibility/utils/input/WindowEventInterpreter.java
const TALKBACK_WINDOW_SETTLE_MS = 600;

type IconName = Parameters<typeof IconSymbol>[0]['name'];

type ExplorerRowProps = {
  icon: IconName;
  artwork?: number;
  title: string;
  body: string;
  testID: string;
  onPress: () => void;
  separator?: boolean;
};

function ExplorerRow({ icon, artwork, title, body, testID, onPress, separator = false }: ExplorerRowProps) {
  const { colors, mode } = useTheme();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);

  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={body}
      className={`min-h-[88px] flex-row items-center gap-4 py-3 active:opacity-[0.78] ${separator ? 'border-b border-line' : ''}`}
    >
      {artwork ? (
        <Image accessible={false} source={artwork} contentFit="cover" style={{ width: 48, height: 56, borderRadius: 12 }} />
      ) : (
        <View accessible={false} className="w-8 shrink-0 items-center justify-center">
          <IconSymbol name={icon} size={24} color={noctalia.accent.text} />
        </View>
      )}
      <View className="min-w-0 flex-1 gap-1">
        <Text className="text-h3 leading-[24px] font-display-semibold text-ivory">
          {title}
        </Text>
        <Text className="text-body-sm leading-[20px] font-sans text-ivory-muted">
          {body}
        </Text>
      </View>
      <IconSymbol name="chevron.right" size={18} color={noctalia.text.secondary} />
    </Pressable>
  );
}

function ExploreScreen() {
  // This screen's own scroll, published to its header painting and title.
  const onHeaderScroll = useHeaderScroll();
  const openQuickSettings = useQuickSettings();
  const { t, currentLang } = useTranslation();
  const { colors, mode } = useTheme();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const { width, height, fontScale } = useContentWindow();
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
  const scrollBottomPadding = isDesktopLayout
    ? ThemeLayout.spacing.xl
    : (scrollHeader ? 0 : navigationClearance) + ThemeLayout.spacing.lg;
  const sleepSoundsAvailable = isSleepSoundsAvailable(Platform.OS);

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
  const header = (
    <NoctaliaScreenHeader
      scene="path"
      titleKey="explore.title"
      // Compact on every main tab: the first section starts at the same height as the journal's.
      variant="tab"
      actions={[
        {
          icon: 'gear',
          onPress: openQuickSettings,
          accessibilityLabel: t('nav.settings'),
          testID: TID.Button.HeaderExploreSettings,
        },
      ]}
    />
  );

  return (
    <View className="flex-1 bg-ink" testID={TID.Screen.Explore}>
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
        {header}
        <ScreenContainer key="resources" maxWidth={tabletLayout.maxWidth} desktopPaddingHorizontal={tabletLayout.gutter(16)}>
          <View className="gap-5 px-4 pt-3">
            <CollectionEntryCard testID="btn.explore.collection" />
            <View className="border-t border-line">
              <ExplorerRow
                icon="book.closed.fill"
                title={t('explore.symbols.title')}
                body={t('explore.symbols.body')}
                testID={TID.Button.ExplorerSymbols}
                onPress={() => router.push('/symbol-dictionary')}
                separator
              />
              <ExplorerRow
                icon="sparkles"
                title={t('explore.guides.title')}
                body={t('explore.guides.body')}
                testID={TID.Button.ExplorerGuides}
                onPress={() => router.push('/dream-guides')}
                separator={sleepSoundsAvailable}
              />
              {sleepSoundsAvailable ? (
                <ExplorerRow
                  icon="speaker.wave.2.fill"
                  artwork={require('@/assets/images/dreamer/discover/sleep-v2.webp')}
                  title={getSleepSoundCopy(currentLang).screenTitle}
                  body={t('explore.sleep_sounds.body')}
                  testID={TID.Button.ExplorerSleepSounds}
                  onPress={() => router.push('/sleep-sounds')}
                />
              ) : null}
            </View>
            <View className="gap-2 rounded-[20px] border border-line bg-ink-card p-4">
              <View className="flex-row items-center gap-4">
                <View accessible={false} className="h-12 w-12 shrink-0 items-center justify-center rounded-full bg-ink-active">
                  <IconSymbol name="moon.stars.fill" size={28} color={noctalia.accent.text} />
                </View>
                <View className="min-w-0 flex-1 gap-1">
                  <Text accessibilityRole="header" className="font-display-semibold text-h3 leading-[24px] text-ivory">
                    {t('explore.ritual.title')}
                  </Text>
                  <Text className="font-sans text-body leading-[20px] text-ivory-muted">
                    {t(ritual.labelKey)}
                  </Text>
                </View>
              </View>
              <Text className="font-sans text-body-sm leading-[20px] text-ivory-muted">
                {t('explore.ritual.body')}
              </Text>
              <PressableScale onPress={() => router.push(`/ritual/${ritual.id}`)} accessibilityRole="button"
                accessibilityLabel={t('explore.ritual.open', { ritual: t(ritual.labelKey) })}
                testID={TID.Button.ExplorerRitual}
                className="min-h-[52px] items-center justify-center rounded-[16px] bg-champagne px-4 py-3">
                <Text className="text-center font-sans-bold text-body leading-[20px] text-on-champagne">
                  {t('explore.ritual.open', { ritual: t(ritual.labelKey) })}
                </Text>
              </PressableScale>
              <Pressable ref={changeRitualRef} focusable onPress={() => setPickerVisible(true)} accessibilityRole="button"
                testID="explorer-change-ritual" className="min-h-11 items-center justify-center rounded-[16px] px-4 py-2 active:opacity-[0.78]">
                <Text className="text-center font-sans-medium text-body leading-[20px] text-ivory">{t('explore.ritual.change')}</Text>
              </Pressable>
            </View>
          </View>
        </ScreenContainer>
      </HeaderScrollView>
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
