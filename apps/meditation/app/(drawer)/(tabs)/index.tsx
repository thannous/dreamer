import { Image, type ImageProps } from 'expo-image';
import { useIsFocused, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';

import { ProgramsEntry } from '@/components/programs/ProgramsEntry';
import { StudioEntry } from '@/components/studio/StudioEntry';
import { DailyRitualShelf } from '@/components/journey/DailyRitualShelf';
import { UpcomingJourneyRail } from '@/components/journey/UpcomingJourneyRail';
import { WorldJourneyPicker } from '@/components/journey/WorldJourneyPicker';
import { WorldPreviewShelf } from '@/components/journey/WorldPreviewShelf';
import { Button, Card, IconSymbol, Tag, Text } from '@/components/ui';
import { WorldScene } from '@/components/worlds/WorldScene';
import { Themes } from '@/constants/theme';
import { DEFAULT_WORLD_ID, WORLD_BY_ID, WORLD_IDS, type WorldId } from '@/constants/worlds';
import { useTranslation } from '@/context/LanguageContext';
import { useLibrary } from '@/context/LibraryContext';
import { useOnboarding } from '@/context/OnboardingContext';
import { usePlayerState } from '@/context/PlayerContext';
import { useSubscription } from '@/context/SubscriptionContext';
import { useWorld } from '@/context/WorldContext';
import { useWorldPurchases } from '@/context/WorldPurchaseContext';
import { useTabBarInset } from '@/hooks/useTabBarInset';
import type { TranslationKey } from '@/lib/i18n';
import type { MeditationSession } from '@/lib/types';
import { resumableSession } from '@/lib/library';
import { toLocalDay } from '@/lib/streak';
import { TID } from '@/lib/testIDs';
import {
  homeRecommendationForWorld,
  resumableSessionForWorld,
  isSessionIncludedInOwnedWorld,
  upcomingSessionsForWorld,
} from '@/lib/worldJourneys';

const WORLDS = WORLD_IDS.map((worldId) => WORLD_BY_ID[worldId]);
const SHORT_VIEWPORT_HEIGHT = 700;
export const WORLD_INDEX_TOGGLE_TEST_ID = 'home.world-switcher.toggle';
const WORLD_INDEX_TOGGLE_SLOP = { left: 6, right: 12 } as const;

export default function HomeTab() {
  const router = useRouter();
  const { t } = useTranslation();
  const tabBarInset = useTabBarInset();
  const { height, fontScale } = useWindowDimensions();
  const compactViewport = height < SHORT_VIEWPORT_HEIGHT || fontScale > 1.15;
  const player = usePlayerState();
  const dockedId = player.status === 'idle' || player.status === 'unavailable' ? null : player.session?.id;
  const { progress } = useLibrary();
  const { state: onboarding } = useOnboarding();
  const {
    gateForSession,
    openPaywall,
    remainingPlays,
    quotaResetDay,
    isPlus,
    subscriptionsEnabled = true,
  } = useSubscription();
  const {
    worldId,
    previewWorldId,
    presentationWorldId,
    presentationWorld,
    setWorld,
    setPreviewWorld,
  } = useWorld();
  const {
    ownershipStatus,
    offersStatus,
    isWorldOwned,
    worldAccess,
    offerForWorld,
    retryOwnership,
    retryOffers,
    restoreWorlds,
  } = useWorldPurchases();
  const resolveWorldAccess = useMemo(
    () =>
      typeof worldAccess === 'function'
        ? worldAccess
        : (nextWorldId: WorldId) => (isWorldOwned(nextWorldId) ? 'owned' : 'not-owned'),
    [isWorldOwned, worldAccess]
  );
  const focused = useIsFocused();
  const selectedWorldAccess = resolveWorldAccess(worldId);
  const selectedWorldId = selectedWorldAccess === 'not-owned' ? DEFAULT_WORLD_ID : worldId;
  const activeWorldId = presentationWorldId;
  const world = presentationWorld;
  const worldName = t(world.nameKey);
  const [worldRecoveryBusy, setWorldRecoveryBusy] = useState(false);
  const [worldRecoveryMessage, setWorldRecoveryMessage] = useState<TranslationKey | null>(null);
  // The six world names stay folded behind one row. Open, they took three
  // rows of the hero and pushed « Begin » under the tab bar on a short phone;
  // the index is for comparing worlds, not for every visit.
  const [worldIndexOpen, setWorldIndexOpen] = useState(false);

  // Android Back closes the open list first; it used to leave the app.
  useEffect(() => {
    if (!worldIndexOpen || !focused) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      setWorldIndexOpen(false);
      return true;
    });
    return () => back.remove();
  }, [focused, worldIndexOpen]);

  useEffect(() => {
    if (
      ownershipStatus === 'ready' &&
      selectedWorldAccess === 'not-owned' &&
      !previewWorldId &&
      worldId !== selectedWorldId
    ) {
      void setWorld(selectedWorldId);
    }
  }, [ownershipStatus, previewWorldId, selectedWorldAccess, selectedWorldId, setWorld, worldId]);

  useEffect(() => {
    if (!focused && previewWorldId) {
      setPreviewWorld(null);
    }
  }, [focused, previewWorldId, setPreviewWorld]);

  // It stays open while the listener compares worlds and folds once they
  // leave the home, so the next visit starts on today's practice again.
  // Adjusted while rendering rather than in an effect: the fold belongs to
  // the same render that learns the home lost focus.
  const [wasFocused, setWasFocused] = useState(focused);
  if (wasFocused !== focused) {
    setWasFocused(focused);
    if (!focused) setWorldIndexOpen(false);
  }

  // The recommendation stays stable for the whole visit. Use the local day:
  // a late-night ritual must belong to the evening the listener is living.
  const [now] = useState(() => new Date());
  const today = toLocalDay(now);

  const isPlayable = useCallback(
    (session: MeditationSession) => {
      if (!subscriptionsEnabled) {
        return true;
      }
      if (isSessionIncludedInOwnedWorld(activeWorldId, session.id, isWorldOwned)) {
        return true;
      }
      return gateForSession(session).allowed;
    },
    [activeWorldId, gateForSession, isWorldOwned, subscriptionsEnabled]
  );
  const recommendationPreference = useMemo(
    () => ({
      goals: onboarding.goals,
      dailyIntentionMin: onboarding.dailyIntentionMin,
      lockToWorld: world.access === 'purchase' && isWorldOwned(activeWorldId),
    }),
    [activeWorldId, isWorldOwned, onboarding.dailyIntentionMin, onboarding.goals, world.access]
  );
  // The dock already owns the active audio. Use the main slot for another
  // practice until the user closes it, even on a different world.
  const recommendation = useMemo(() => homeRecommendationForWorld(
    activeWorldId, today, progress,
    (session) => session.id !== dockedId && isPlayable(session),
    recommendationPreference
  ), [activeWorldId, dockedId, isPlayable, progress, recommendationPreference, today]);
  const todaySession = recommendation.session;
  const resume = useMemo(() => {
    if (dockedId) return null;
    return recommendationPreference.lockToWorld
      ? resumableSessionForWorld(activeWorldId, progress)
      : resumableSession(progress);
  }, [activeWorldId, dockedId, progress, recommendationPreference.lockToWorld]);
  const activeSession = resume?.session ?? todaySession;
  const activeProgress = progress[activeSession.id];
  const upcoming = useMemo(
    () => upcomingSessionsForWorld(activeWorldId, activeSession.id, progress).filter((s) => s.id !== dockedId),
    [activeSession.id, activeWorldId, dockedId, progress]
  );

  const openActive = useCallback(
    () => {
      if (
        subscriptionsEnabled &&
        !isSessionIncludedInOwnedWorld(activeWorldId, activeSession.id, isWorldOwned)
      ) {
        const gate = gateForSession(activeSession);
        if (!gate.allowed) {
          openPaywall(gate.reason);
          return;
        }
      }

      router.push(`/player/${activeSession.id}?worldId=${activeWorldId}&intent=resume`);
    },
    [
      activeSession,
      activeWorldId,
      gateForSession,
      isWorldOwned,
      openPaywall,
      router,
      subscriptionsEnabled,
    ]
  );

  const handleSelectWorld = useCallback(
    (nextWorldId: WorldId) => {
      const nextAccess = resolveWorldAccess(nextWorldId);
      if (nextAccess !== 'free' && nextAccess !== 'owned') {
        setPreviewWorld(nextWorldId);
        return;
      }

      void setWorld(nextWorldId);
    },
    [resolveWorldAccess, setPreviewWorld, setWorld]
  );

  const handlePreviewWorld = useCallback(
    (nextWorldId: WorldId) => {
      router.push(`/world/${nextWorldId}`);
    },
    [router]
  );
  const activeWorldAccess = resolveWorldAccess(activeWorldId);
  const worldLocked = world.access === 'purchase' && activeWorldAccess === 'not-owned';
  const worldAccessUnknown = world.access === 'purchase' && activeWorldAccess === 'unknown';
  const worldOffer = offerForWorld(activeWorldId);

  const handleRetryWorldAccess = useCallback(async () => {
    setWorldRecoveryBusy(true);
    setWorldRecoveryMessage(null);
    try {
      await retryOwnership();
    } finally {
      setWorldRecoveryBusy(false);
    }
  }, [retryOwnership]);

  const handleRestoreWorldAccess = useCallback(async () => {
    setWorldRecoveryBusy(true);
    setWorldRecoveryMessage(null);
    try {
      const restored = await restoreWorlds();
      if (!restored.includes(activeWorldId)) {
        setWorldRecoveryMessage('world.purchase.restore.empty');
      }
    } catch {
      setWorldRecoveryMessage('world.purchase.error');
    } finally {
      setWorldRecoveryBusy(false);
    }
  }, [activeWorldId, restoreWorlds]);

  const handleRetryWorldOffer = useCallback(async () => {
    setWorldRecoveryBusy(true);
    setWorldRecoveryMessage(null);
    try {
      await retryOffers();
    } finally {
      setWorldRecoveryBusy(false);
    }
  }, [retryOffers]);

  return (
    <WorldScene video="home"
      world={world}
      artwork="journey"
      quietGround
      edges={['top']}
      className="flex-1">
      <ScrollView
        testID={TID.Screen.Home}
        contentContainerClassName="px-gutter pb-4 pt-2"
        contentContainerStyle={{ paddingBottom: tabBarInset }}
        alwaysBounceVertical={false}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">
        <View testID="home.world.hero" className="w-full max-w-md self-center">
          <View className="flex-row flex-wrap items-center gap-2 pr-16">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${t('home.world.change')}. ${worldName}`}
              accessibilityState={{ expanded: worldIndexOpen }}
              hitSlop={WORLD_INDEX_TOGGLE_SLOP}
              onPress={() => setWorldIndexOpen((open) => !open)}
              className="min-h-12 max-w-full flex-row items-center gap-2 active:opacity-70"
              testID={WORLD_INDEX_TOGGLE_TEST_ID}>
              <Image source={world.thumbnail as ImageProps['source']} accessible={false}
                style={{ width: 34, height: 34, borderRadius: 17, borderWidth: 1,
                  borderColor: Themes[world.appearance].accentBorder }} />
              <Text variant="label" testID="home.world.name" className="shrink">
                {worldName}
              </Text>
              <IconSymbol name={worldIndexOpen ? 'chevron.up' : 'chevron.down'}
                size={17} color={Themes[world.appearance].accentText} />
            </Pressable>
            {world.access === 'purchase' && activeWorldAccess === 'owned' ? (
              <Tag label={t('world.purchase.owned')} testID="home.world.owned" />
            ) : null}
          </View>
          {worldIndexOpen ? (
            <WorldJourneyPicker
              worlds={WORLDS}
              selectedWorldId={selectedWorldId}
              previewedWorldId={previewWorldId}
              onSelect={handleSelectWorld}
              isWorldOwned={isWorldOwned}
              worldAccess={resolveWorldAccess}
              offersStatus={offersStatus}
              priceForWorld={(nextWorldId) => offerForWorld(nextWorldId)?.priceLabel}
              appearance={world.appearance}
              accessibilityLabel={t('home.journey.worldLabel')}
              testID="home.world-switcher"
            />
          ) : null}
        </View>

        <View
          className="mt-3 gap-3"
          testID="home.journey.deck">
          {worldAccessUnknown ? (
            <Card
              accessibilityLiveRegion="polite"
              testID="home.world-access-recovery">
              <View className="gap-3">
                <Text variant="h3">{t('world.purchase.access.title')}</Text>
                <Text variant="bodySm" tone="muted">
                  {t(
                    ownershipStatus === 'loading'
                      ? 'world.purchase.access.checking'
                      : 'world.purchase.access.unavailable'
                  )}
                </Text>
                <View className="gap-2">
                  <Button
                    label={t('world.purchase.access.retry')}
                    variant="secondary"
                    loading={worldRecoveryBusy && ownershipStatus === 'loading'}
                    disabled={worldRecoveryBusy}
                    onPress={() => void handleRetryWorldAccess()}
                  />
                  <Button
                    label={t('world.purchase.restore')}
                    variant="ghost"
                    disabled={worldRecoveryBusy}
                    onPress={() => void handleRestoreWorldAccess()}
                  />
                </View>
                {worldRecoveryMessage ? (
                  <Text variant="caption" tone="muted">
                    {t(worldRecoveryMessage)}
                  </Text>
                ) : null}
              </View>
            </Card>
          ) : worldLocked && !worldOffer ? (
            <Card
              accessibilityLiveRegion="polite"
              testID="home.world-offer-recovery">
              <View className="gap-3">
                <Text variant="h3">
                  {t(
                    offersStatus === 'loading'
                      ? 'world.purchase.offer.checking'
                      : 'world.purchase.offer.unavailable'
                  )}
                </Text>
                <Button
                  label={t('world.purchase.offer.retry')}
                  variant="secondary"
                  loading={worldRecoveryBusy && offersStatus === 'loading'}
                  disabled={worldRecoveryBusy || offersStatus === 'loading'}
                  onPress={() => void handleRetryWorldOffer()}
                />
                <Button
                  label={t('world.purchase.restore')}
                  variant="ghost"
                  disabled={worldRecoveryBusy}
                  onPress={() => void handleRestoreWorldAccess()}
                />
                {worldRecoveryMessage ? (
                  <Text variant="caption" tone="muted">
                    {t(worldRecoveryMessage)}
                  </Text>
                ) : null}
              </View>
            </Card>
          ) : worldLocked && worldOffer ? (
            <WorldPreviewShelf
              world={world}
              priceLabel={worldOffer.priceLabel}
              onPreview={() => handlePreviewWorld(activeWorldId)}
            />
          ) : (
            <DailyRitualShelf
              world={world}
              session={activeSession}
              sessionProgress={activeProgress}
              journeyProgress={progress}
              onDetails={() => router.push(`/session/${activeSession.id}?worldId=${activeWorldId}`)}
              isSessionIncluded={(sessionId) =>
                isSessionIncludedInOwnedWorld(activeWorldId, sessionId, isWorldOwned)
              }
              accessGate={
                subscriptionsEnabled ? gateForSession(activeSession) : { allowed: true }
              }
              remainingPlays={remainingPlays}
              quotaResetDay={quotaResetDay}
              isPlus={isPlus}
              subscriptionsEnabled={subscriptionsEnabled}
              onOpenJourney={() => router.push(`/journey?worldId=${activeWorldId}&suggestion=${activeSession.id}`)}
              onOpen={openActive}
              onOpenPaywall={openPaywall}
              onOpenAlternative={() => router.push('/breathe')}
            />
          )}
        </View>

        {!worldLocked && !worldAccessUnknown ? (
          <View className={compactViewport ? 'mt-1 gap-3' : 'mt-3 gap-4'}>
            <ProgramsEntry />
            <StudioEntry />
            <UpcomingJourneyRail
              sessions={upcoming}
              appearance={world.appearance}
              isSessionIncluded={(sessionId) =>
                isSessionIncludedInOwnedWorld(activeWorldId, sessionId, isWorldOwned)
              }
              accessForSession={(session) =>
                !subscriptionsEnabled ||
                isSessionIncludedInOwnedWorld(activeWorldId, session.id, isWorldOwned)
                  ? { allowed: true }
                  : gateForSession(session)
              }
              subscriptionsEnabled={subscriptionsEnabled}
              onOpen={(sessionId) =>
                router.push(`/session/${sessionId}?worldId=${activeWorldId}`)
              }
            />
          </View>
        ) : null}
      </ScrollView>
    </WorldScene>
  );
}
