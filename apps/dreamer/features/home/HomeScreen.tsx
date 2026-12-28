import { useQuickSettings } from '@/apps/dreamer/features/settings/QuickSettingsContext';
import { router, useFocusEffect, useIsFocused } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Platform,
  Pressable,
  Text,
  View,
} from "react-native";
import { ScreenContainer } from "@/shared/ui/ScreenContainer";
import { HomeAnniversaryCard } from "@/apps/dreamer/features/home/HomeAnniversaryCard";
import { HomeDiscoverTiles } from "@/apps/dreamer/features/home/HomeDiscoverTiles";
import { getTodayDreamHref } from "@/apps/dreamer/core/dream/route";
import { getFullMoonMoment } from "@/apps/dreamer/core/dream/fullMoon";
import { HomeFullMoonRow } from "@/apps/dreamer/features/home/HomeFullMoonRow";
import { HomeMoonLetterRow } from "@/apps/dreamer/features/home/HomeMoonLetterRow";
import { HomeRecurringCard } from "@/apps/dreamer/features/home/HomeRecurringCard";
import { HomeWeekNights } from "@/apps/dreamer/features/home/HomeWeekNights";
import { journalAppearance } from "@/apps/dreamer/features/journal/ui/journalAppearance";
import { JournalSeparator } from "@/apps/dreamer/features/journal/ui/JournalSeparator";
import { JournalPaper } from "@/apps/dreamer/features/journal/ui/JournalPaper";
import { TodayHero } from "@/apps/dreamer/features/home/TodayHero";
import { FreeAnalysesNudge, getFreeAnalysesNudge } from "@/apps/dreamer/features/quota/FreeAnalysesNudge";
import { MonthEndAnalysesCard } from "@/apps/dreamer/features/quota/MonthEndAnalysesCard";
import { useNotificationSettingsController } from "@/apps/dreamer/features/settings/useNotificationSettingsController";
import { pickDreamRediscovery } from '@/apps/dreamer/features/home/rediscovery';
import { buildPersonalReading } from "@/apps/dreamer/features/home/personalReading";
import { IconSymbol } from "@/shared/ui/icon-symbol";
import { ThemeLayout } from "@/shared/design/journalTheme";
import {
  DESKTOP_BREAKPOINT,
  getBottomNavigationLayout,
  getTabletTabLayout,
  isTabletWindow,
} from "@/shared/design/layout";
import { useContentWindow } from "@/shared/design/ContentWindowContext";
import { useTabBarInSideColumn } from "@/apps/dreamer/core/navigation/SideColumnTabBarContext";
import { useDreamsData } from "@/apps/dreamer/features/journal/DreamsContext";
import { useTheme } from "@/shared/design/ThemeContext";
import { ScrollPerfProvider } from "@/apps/dreamer/core/ui/ScrollPerfContext";
import { useAppState } from "@/shared/platform/useAppState";
import { useAuth } from "@/shared/auth/AuthContext";
import { useQuota } from "@/apps/dreamer/features/quota/useQuota";
import { useClearWebFocus } from "@/apps/dreamer/core/hooks/useClearWebFocus";
import { useScrollIdle } from "@/apps/dreamer/core/ui/useScrollIdle";
import { useTranslation } from "@/shared/i18n/useTranslation";
import { trackProductEvent } from "@/shared/analytics/analytics";
import { pickDreamAnniversary } from "@/apps/dreamer/features/home/anniversary";
import { getMonthEndAnalyses } from "@/apps/dreamer/features/quota/monthEndAnalyses";
import { getMoonLetterInvite } from "@/apps/dreamer/features/recap/moonLetter";
import { isSleepSoundsAvailable } from "@/apps/dreamer/features/sleep-sounds/feature";
import {
  RITUALS,
  type RitualId,
} from "@/apps/dreamer/features/ritual/rituals";
import {
  getLocalDateKey,
  shouldResetDailyProgress,
} from "@/apps/dreamer/core/lib/ritualProgress";
import { resolveHomeToday } from "@/apps/dreamer/features/home/todayState";
import {
  getRitualPreference,
  getRitualStepProgress,
  saveRitualStepProgress,
} from "@/apps/dreamer/core/preferences";
import { getSavedTranscript } from "@/apps/dreamer/features/capture/draftStorage";
import type { RecordingDraftScope } from "@/apps/dreamer/core/types";
import { useRecordingDraftScope } from "@/apps/dreamer/features/capture/draft/useRecordingDraftScope";
import { HeaderScrollView, useHeaderScroll } from '@/shared/ui/headerStretch';

const DATE_CHECK_INTERVAL_MS = 5 * 60 * 1000;

// Storage reads of the Today screen live outside it: React Compiler does not compile a
// component whose try/catch holds a conditional expression, and Home re-renders on focus.
async function readDraftSaved(scope: RecordingDraftScope | null): Promise<boolean | null> {
  // The badge reflects the current account's draft, never another one's.
  if (!scope) return null;
  try {
    const savedTranscript = await getSavedTranscript(scope);
    return savedTranscript.trim().length > 0;
  } catch (error) {
    if (__DEV__) {
      console.error(
        "[InspirationScreen] Failed to read saved transcript",
        error,
      );
    }
    return null;
  }
}

async function loadRitualState() {
  const todayKey = getLocalDateKey(new Date(Date.now()));
  const [storedProgress, preferredRitualId] = await Promise.all([
    getRitualStepProgress(),
    getRitualPreference(),
  ]);

  let nextProgressDate = todayKey;
  if (storedProgress && storedProgress.date === todayKey) {
    nextProgressDate = storedProgress.date;
  } else {
    try {
      await saveRitualStepProgress({ date: todayKey, steps: {} });
    } catch (error) {
      if (__DEV__) {
        console.error(
          "[InspirationScreen] Failed to reset stale ritual progress",
          error,
        );
      }
    }
  }

  const preferredRitual = preferredRitualId
    ? RITUALS.find((ritual) => ritual.id === preferredRitualId)
    : undefined;
  const nextSelectedRitualId: RitualId = preferredRitual?.id ?? "starter";

  return {
    nextProgressDate,
    nextSelectedRitualId,
  };
}

// Keep the line outside the press target. Each visible row gets exactly one,
// including the first row in each column beneath the main action.
function HomeSections({ children }: React.PropsWithChildren) {
  return React.Children.map(children, child => child && (
    <>
      <JournalSeparator testID="home.section.separator" />
      {child}
    </>
  ));
}

/**
 * Inspiration / rituals screen.
 *
 * Tracks daily ritual progress and resets it when the local date changes.
 */
export function HomeScreen() {
  // This screen's own scroll, published to its header painting and title.
  const onHeaderScroll = useHeaderScroll();
  const { mode, ambience } = useTheme();
  const ink = journalAppearance(mode, ambience);
  const openQuickSettings = useQuickSettings();
  const { t } = useTranslation();
  const { width, height, fontScale } = useContentWindow();
  const insets = useSafeAreaInsets();
  const scrollPerf = useScrollIdle();
  const { dreams, loaded: dreamsLoaded } = useDreamsData();
  const { user } = useAuth();
  const draftScope = useRecordingDraftScope();
  const { tier, usage, loading: quotaLoading, error: quotaError } = useQuota();
  const freeAnalysesNudge = getFreeAnalysesNudge({
    tier, signedIn: Boolean(user), loading: quotaLoading, error: quotaError, usage, maxRemaining: 1,
  });
  useClearWebFocus();
  // Note: guestLimitReached was removed - quota is now enforced on analysis, not recording
  const [selectedRitualId, setSelectedRitualId] = useState<RitualId>("starter");
  const [progressDate, setProgressDate] = useState<string>(getLocalDateKey());
  const [hasDraft, setHasDraft] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const isDesktopLayout = Platform.OS === "web" && width >= DESKTOP_BREAKPOINT;
  const navigationLayout = getBottomNavigationLayout(width, height, fontScale);
  const tabletLayout = getTabletTabLayout(width, height, fontScale);
  const scrollHeader = !isDesktopLayout && navigationLayout.compact && navigationLayout.largeText;
  const tabBarInSideColumn = useTabBarInSideColumn();
  // In the iPhone Duo's side column the navigation leaves the bottom free but for the safe area.
  const navigationClearance = tabBarInSideColumn
    ? insets.bottom
    : navigationLayout.barHeight + Math.max(insets.bottom, navigationLayout.minimumBottomInset);

  const scrollContentBottomPadding = isDesktopLayout
    ? ThemeLayout.spacing.xl
    : scrollHeader ? ThemeLayout.spacing.lg : (tabBarInSideColumn
      ? navigationClearance
      : navigationLayout.barHeight + navigationLayout.minimumBottomInset) + ThemeLayout.spacing.lg;
  const personalReading = useMemo(
    () => (dreamsLoaded && dreams.length > 0 ? buildPersonalReading(dreams, now) : null),
    [dreams, dreamsLoaded, now]
  );
  // The dream noted on this date a month or a year ago: today only.
  const anniversary = useMemo(
    () => (dreamsLoaded ? pickDreamAnniversary(dreams, now) : null),
    [dreams, dreamsLoaded, now]
  );
  const rediscovery = useMemo(() => dreamsLoaded && !anniversary ? pickDreamRediscovery(dreams, now) : null, [dreams, dreamsLoaded, anniversary, now]);
  // The morning after a full moon and the two days after, for an account: this cycle's letter.
  const fullMoon = useMemo(() => dreamsLoaded ? getFullMoonMoment(now) : null, [dreamsLoaded, now]);
  const moonLetterInvite = useMemo(
    () => (dreamsLoaded && user ? getMoonLetterInvite(dreams, now) : null),
    [dreams, dreamsLoaded, now, user]
  );
  // In the month's last days, the included analyses left and a dream still to read take the nudge's place.
  const monthEndAnalyses = useMemo(() => (dreamsLoaded ? getMonthEndAnalyses({
    tier, signedIn: Boolean(user), loading: quotaLoading, error: quotaError, usage, dreams, now,
  }) : null), [dreams, dreamsLoaded, now, quotaError, quotaLoading, tier, usage, user]);
  const notificationSettings = useNotificationSettingsController();
  const nextReminderText =
    !notificationSettings.unsupported && notificationSettings.notificationsEnabled && notificationSettings.hasPermissions
      ? notificationSettings.nextReminderText
      : null;
  const today = useMemo(
    () => dreamsLoaded ? resolveHomeToday(dreams, now, hasDraft) : null,
    [dreams, dreamsLoaded, hasDraft, now],
  );
  const todayState = today?.state ?? null;
  // Reported when seen: Home stays mounted behind the other tabs, where every dream saved
  // or synced recomputes this state. Each day's state is reported once while Home is
  // visible, or when Home is shown again after it changed; a new local day is a new view.
  const homeFocused = useIsFocused();
  const reportedTodayStateRef = useRef<string | null>(null);
  useEffect(() => {
    if (!todayState || !homeFocused) return;
    const shown = JSON.stringify([getLocalDateKey(new Date(now)), todayState.id, todayState.reason]);
    if (reportedTodayStateRef.current === shown) return;
    reportedTodayStateRef.current = shown;
    void trackProductEvent("home_today_viewed", {
      state: todayState.id,
      reason: todayState.reason,
    });
  }, [homeFocused, now, todayState]);

  const sleepSoundsAvailable = isSleepSoundsAvailable(Platform.OS);

  const handleTodayCta = useCallback(() => {
    if (!todayState) return;
    void trackProductEvent("home_today_cta_clicked", {
      state: todayState.id,
      reason: todayState.reason,
      action: todayState.action.kind,
    });
    switch (todayState.action.kind) {
      case "resume_recording":
      case "start_capture":
        router.push("/recording" as any);
        return;
      case "open_dream":
        router.push(getTodayDreamHref(today?.featuredDream ?? todayState.action.dreamId));
        return;
      case "open_journal":
        router.push("/journal" as any);
        return;
    }
  }, [today, todayState]);
  const syncTodayClock = useCallback((nextNow = Date.now()) => {
    setNow((current) => {
      const currentKey = getLocalDateKey(new Date(current));
      const nextKey = getLocalDateKey(new Date(nextNow));
      return currentKey === nextKey ? current : nextNow;
    });
  }, []);

  const refreshProgressOnDateChange = useCallback(() => {
    const nextDate = new Date(Date.now());
    if (shouldResetDailyProgress(progressDate, nextDate)) {
      const todayKey = getLocalDateKey(nextDate);
      if (__DEV__) {
        console.log(
          "[InspirationScreen] Date changed, resetting ritual progress",
          {
            old: progressDate,
            new: todayKey,
          },
        );
      }
      setProgressDate(todayKey);
      void saveRitualStepProgress({ date: todayKey, steps: {} }).catch(
        (error) => {
          if (__DEV__) {
            console.error(
              "[InspirationScreen] Failed to reset ritual progress",
              error,
            );
          }
        },
      );
    }
  }, [progressDate]);

  const refreshTodayDraft = useCallback(async (isActive?: () => boolean) => {
    const draftSaved = await readDraftSaved(draftScope);
    if (draftSaved === null || (isActive && !isActive())) return;
    setHasDraft(draftSaved);
  }, [draftScope]);

  const refreshTodayForOpenScreen = useCallback(() => {
    syncTodayClock();
    refreshProgressOnDateChange();
  }, [refreshProgressOnDateChange, syncTodayClock]);

  const refreshTodayOnWake = useCallback(() => {
    refreshTodayForOpenScreen();
    void refreshTodayDraft();
  }, [refreshTodayDraft, refreshTodayForOpenScreen]);

  // Reload progress from storage on focus (picks up changes from ritual detail page)
  useFocusEffect(
    useCallback(() => {
      let isActive = true;
      const stillActive = () => isActive;

      refreshTodayForOpenScreen();
      void refreshTodayDraft(stillActive);
      void (async () => {
        try {
          const state = await loadRitualState();
          if (!isActive) return;
          setProgressDate(state.nextProgressDate);
          setSelectedRitualId(state.nextSelectedRitualId);
        } catch (error) {
          if (__DEV__) {
            console.error(
              "[InspirationScreen] Failed to load ritual state",
              error,
            );
          }
        }
      })();

      return () => {
        isActive = false;
      };
    }, [refreshTodayDraft, refreshTodayForOpenScreen]),
  );

  // Check when returning to foreground
  useAppState(refreshTodayOnWake);

  // Periodic check to reset progress if the date changes while the screen stays open
  useEffect(() => {
    const timer = setInterval(
      refreshTodayForOpenScreen,
      DATE_CHECK_INTERVAL_MS,
    );
    return () => clearInterval(timer);
  }, [refreshTodayForOpenScreen]);

  // What the nights said, then what to do next: one column on a phone, facing columns on a tablet on its side.
  // The doors to discover follow across the page.
  const todayReading = (
    <HomeSections>
      {fullMoon ? <HomeFullMoonRow dreams={dreams} moment={fullMoon} /> : null}
      {moonLetterInvite ? <HomeMoonLetterRow invite={moonLetterInvite} /> : null}
      {anniversary ? <HomeAnniversaryCard anniversary={anniversary} /> : rediscovery ? <HomeAnniversaryCard anniversary={{ dream: rediscovery, span: 'rediscovery' }} /> : null}
      {personalReading ? <HomeWeekNights dreams={dreams} now={now} /> : null}
    </HomeSections>
  );
  const todayNext = (
    <HomeSections>
      {personalReading ? <HomeRecurringCard dreams={dreams} reading={personalReading} now={now} /> : null}
      {monthEndAnalyses ? <MonthEndAnalysesCard offer={monthEndAnalyses} now={now} />
        : freeAnalysesNudge ? <FreeAnalysesNudge nudge={freeAnalysesNudge} divider={false} /> : null}
      {!notificationSettings.unsupported ? <Pressable
        onPress={() => router.push('/settings')}
        accessibilityRole="button" accessibilityLabel={nextReminderText ?? t('home.today.add_reminder')}
        testID="btn.home.reminder"
        className="min-h-[60px] flex-row items-center gap-3 py-4 active:opacity-70">
        <View className="w-10 items-center"><IconSymbol name="bell" size={23} color={ink.accent} /></View>
        <Text style={{ color: ink.secondary }} className="min-w-0 flex-1 font-sans text-body leading-[22px]">
          {nextReminderText ?? t('home.today.add_reminder')}
        </Text>
        <IconSymbol name="chevron.right" size={18} color={ink.secondary} />
      </Pressable> : null}
    </HomeSections>
  );
  // Without a dream there is nothing to read beside the next step: it stands alone under the main action.
  const facingColumns = tabletLayout.twoColumns && dreams.length > 0;
  const nextAlone = tabletLayout.maxWidth !== undefined && dreamsLoaded && dreams.length === 0;
  return (
    <ScrollPerfProvider activity={scrollPerf.activity}>
      <View testID="screen.home" className="flex-1" style={{ backgroundColor: ink.paper }}>
        <HeaderScrollView
          className="flex-1"
          onScroll={onHeaderScroll}
          scrollEventThrottle={16}
          style={scrollHeader ? { marginBottom: navigationClearance } : undefined}
          contentInsetAdjustmentBehavior={scrollHeader ? 'never' : undefined}
          contentContainerStyle={{ paddingBottom: scrollContentBottomPadding }}
          onScrollBeginDrag={scrollPerf.onScrollBeginDrag}
          onScrollEndDrag={scrollPerf.onScrollEndDrag}
          onMomentumScrollBegin={scrollPerf.onMomentumScrollBegin}
          onMomentumScrollEnd={scrollPerf.onMomentumScrollEnd}
        >
          <ScreenContainer maxWidth={tabletLayout.maxWidth ?? 760} desktopPaddingHorizontal={0} className={isDesktopLayout ? 'px-8' : undefined}>
            <TodayHero state={todayState} dream={today?.featuredDream ?? null} now={now}
              onPressCta={handleTodayCta} onOpenSettings={openQuickSettings} />
            <View className="px-6">
              {/* On a tablet on its side, the nights read beside what comes back and what to do next. */}
              <View className={facingColumns ? 'flex-row items-start gap-10'
                : nextAlone ? 'w-full max-w-[540px] self-center' : undefined}>
                <View className={facingColumns ? 'min-w-0 flex-1' : undefined}>{todayReading}</View>
                <View className={facingColumns ? 'min-w-0 flex-1' : undefined}>{todayNext}</View>
              </View>
              <HomeSections>
                <View className="pb-6 pt-2">
                  <HomeDiscoverTiles now={now} selectedRitualId={selectedRitualId}
                    sleepSoundsAvailable={sleepSoundsAvailable}
                    rowWidth={isTabletWindow(width, height) ? width - 2 * ThemeLayout.spacing.lg : undefined} />
                </View>
              </HomeSections>
            </View>
          </ScreenContainer>
        </HeaderScrollView>
        {/* The grain spans both paper and paintings so no straight edge shows through the wash. */}
        <JournalPaper />
      </View>
    </ScrollPerfProvider>
  );
}

// QuickAccess section intentionally removed to keep the home
// focused on guidance, rituals and inspiration rather than navigation.
