import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { EmptyIllustration } from '@/components/atmosphere/EmptyIllustration';
import { DailyReturnCard } from '@/components/profile/DailyReturnCard';
import { WeeklyJourney } from '@/components/journey/WeeklyJourney';
import { StreakCalendar } from '@/components/profile/StreakCalendar';
import { SettingsRow } from '@/components/settings/SettingsRow';
import { ArtworkGlassPanel, Button, Chip, Rule, Text } from '@/components/ui';
import { WorldScene } from '@/components/worlds/WorldScene';
import { Atmosphere, Themes } from '@/constants/theme';
import { SESSION_BY_ID } from '@/content/sessions';
import { useTranslation } from '@/context/LanguageContext';
import { useLibraryMetadata } from '@/context/LibraryContext';
import { usePlayerState } from '@/context/PlayerContext';
import { useSubscription } from '@/context/SubscriptionContext';
import { useWorld } from '@/context/WorldContext';
import { useCompactLayout } from '@/hooks/useCompactLayout';
import { DrawerButtonClearance, useTabBarInset } from '@/hooks/useTabBarInset';
import {
  calendarDays,
  computeStats,
  computeStreak,
  computeWeekPractice,
  dailyReturnOffer,
  toLocalDay,
} from '@/lib/streak';
import { TID } from '@/lib/testIDs';

export default function ProfileTab() {
  const router = useRouter();
  const { t } = useTranslation();
  const tabBarInset = useTabBarInset();
  const { practiceLog, favorites } = useLibraryMetadata();
  const { session, status } = usePlayerState();
  const hasPlayer = !!session && status !== 'idle' && status !== 'unavailable';
  const { isPlus, subscriptionsEnabled = true } = useSubscription();
  const compact = useCompactLayout();
  const { world } = useWorld();
  const worldColors = Themes[world.appearance];

  // Read once per mount: `new Date()` in a render body is a moving dependency,
  // and the streak must not shift under the user while they read it.
  const [calendarExpanded, setCalendarExpanded] = useState(false);
  const [today] = useState(() => toLocalDay(new Date()));

  const streak = useMemo(() => computeStreak(practiceLog, today), [practiceLog, today]);
  const stats = useMemo(() => computeStats(practiceLog), [practiceLog]);
  const week = useMemo(() => computeWeekPractice(practiceLog, today), [practiceLog, today]);
  const days = useMemo(() => calendarDays(practiceLog, today), [practiceLog, today]);
  const offer = useMemo(
    () => dailyReturnOffer(practiceLog, [...favorites].reverse()),
    [favorites, practiceLog]
  );

  const empty = practiceLog.length === 0;
  const plusRequired = subscriptionsEnabled && !isPlus;
  const lockedOffer = Boolean(offer?.session.isPremium && plusRequired);
  const lockedSavedCount = favorites.filter(
    (id) => SESSION_BY_ID[id]?.isPremium && plusRequired
  ).length;

  return (
    <WorldScene
      world={world}
      artwork="completion"
      edges={['top']}
      scrimStrength={1.08}>
      <ScrollView
        testID={TID.Screen.Profile}
        contentContainerClassName={compact ? 'gap-4 px-4 pt-3' : 'gap-6 px-gutter pt-4'}
        contentContainerStyle={{ paddingBottom: tabBarInset }}
        showsVerticalScrollIndicator={false}>
        <View testID="profile.title-row" className="gap-3" style={{ paddingRight: DrawerButtonClearance }}>
          <Text variant={compact ? 'h2' : 'h1'}>{t('profile.title')}</Text>
          <Rule className="self-start" />
        </View>

        {/* Three places to go, so three rows with a chevron — the same row as
            in Settings. As outlined buttons of equal weight they competed with
            the page's own action, and History opened the page before there
            was anything in it. */}
        <ArtworkGlassPanel appearance={world.appearance} testID="profile.actions-glass">
          <SettingsRow
            testID="btn.profile.favorites"
            label={
              favorites.length > 0
                ? `${t('favorites.title')} · ${favorites.length}`
                : t('favorites.title')
            }
            onPress={() => router.push('/favorites')}
          />
          {lockedSavedCount > 0 ? (
            <Text variant="caption" className="px-gutter pt-3" testID="profile.favorites.locked">
              {t('profile.favorites.locked')}
            </Text>
          ) : null}
          <SettingsRow
            testID="btn.history.open"
            label={t('history.title')}
            onPress={() => router.push('/history')}
          />
          <SettingsRow
            testID={TID.Button.ProfileSettings}
            label={t('profile.settings')}
            onPress={() => router.push('/settings')}
          />
        </ArtworkGlassPanel>

        {!hasPlayer && offer ? (
          <DailyReturnCard
            offer={offer}
            locked={lockedOffer}
            compact={compact}
            appearance={world.appearance}
            onPress={() => {
              if (!lockedOffer && offer.kind === 'saved') {
                router.push(`/player/${offer.session.id}?intent=resume`);
              } else {
                router.push(`/session/${offer.session.id}`);
              }
            }}
          />
        ) : null}
        {empty && !hasPlayer && !offer ? (
          <ArtworkGlassPanel
            appearance={world.appearance}
            contentStyle={styles.emptyState}
            testID="profile.empty-glass">
            <EmptyIllustration
              name="practice"
              lineColor={worldColors.accentText}
              dustColor={Atmosphere[world.appearance].star}
            />
            <Button
              label={t('profile.empty.cta')}
              size="md"
              labelVariant="body"
              onPress={() => router.push('/search')}
            />
          </ArtworkGlassPanel>
        ) : null}
        {!empty ? (
          <ArtworkGlassPanel appearance={world.appearance} contentStyle={styles.panelContent}
            testID="profile.calendar-glass">
            <WeeklyJourney practiceLog={practiceLog} today={today} minutes={week.minutes}
              showDays={!calendarExpanded} />
            <Text variant="bodySm" testID={TID.Text.ProfileStreak}>
              {t('profile.streak.current')} · {streak.current}
            </Text>
            <Chip className="self-start" label={t('profile.calendar.title')}
              testID="btn.profile.calendar"
              accessibilityState={{ expanded: calendarExpanded }}
              onPress={() => setCalendarExpanded((expanded) => !expanded)} />
            {calendarExpanded ? (
              <View className="gap-3">
                <StreakCalendar days={days} />
                <Text variant="bodySm" testID="profile.all-time">
                  {t('profile.total', { count: stats.totalMinutes })}
                </Text>
                <Text variant="bodySm" testID="profile.longest">
                  {streak.longest === 1 ? t('profile.streak.history.one')
                    : t('profile.streak.history', { count: streak.longest })}
                </Text>
              </View>
            ) : null}
          </ArtworkGlassPanel>
        ) : null}

      </ScrollView>
    </WorldScene>
  );
}

const styles = StyleSheet.create({
  emptyState: {
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  panelContent: {
    padding: 20,
    gap: 16,
  },
});
