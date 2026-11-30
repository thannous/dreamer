import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { EmptyIllustration } from '@/components/atmosphere/EmptyIllustration';
import { PlayerControls } from '@/components/player/PlayerControls';
import { ProgressScrubber } from '@/components/player/ProgressScrubber';
import { BackLink, Button, Chip, Rule, Text } from '@/components/ui';
import { WorldScene } from '@/components/worlds';
import { SESSION_BY_ID } from '@/content/sessions';
import { Atmosphere, Themes } from '@/constants/theme';
import { resolveAccessibleWorld } from '@/constants/worlds';
import { useTranslation } from '@/context/LanguageContext';
import { TID } from '@/lib/testIDs';
import { useLibrary } from '@/context/LibraryContext';
import { useSubscription } from '@/context/SubscriptionContext';
import { usePlayerCommands, usePlayerState, usePlayerProgress } from '@/context/PlayerContext';
import { useWorld } from '@/context/WorldContext';
import { useWorldPurchases } from '@/context/WorldPurchaseContext';
import { FADE_TIMERS, formatTime } from '@/lib/audio';
import type { TranslationKey } from '@/lib/i18n';
import { isSessionIncludedInOwnedWorld } from '@/lib/worldJourneys';

export default function PlayerScreen() {
  const { id, worldId: worldParam } = useLocalSearchParams<{
    id: string;
    worldId?: string;
  }>();
  const { t } = useTranslation();
  const router = useRouter();
  const [timerExpanded, setTimerExpanded] = useState(false);
  const { loaded, progress } = useLibrary();
  const { gateForSession, gateForTimer, openPaywall } = useSubscription();
  const state = usePlayerState();
  const commands = usePlayerCommands();
  const player = { ...state, ...commands };
  const { world: selectedWorld } = useWorld();
  const { loaded: worldPurchasesLoaded, isWorldOwned } = useWorldPurchases();
  const requestedWorld = resolveAccessibleWorld([worldParam, selectedWorld.id], isWorldOwned);
  const world = resolveAccessibleWorld([player.worldId, requestedWorld.id], isWorldOwned);
  const worldColors = Themes[world.appearance];
  const worldAtmosphere = Atmosphere[world.appearance];

  const session = id ? SESSION_BY_ID[id] : undefined;
  const alreadyOpen = player.session?.id === id;
  const startedSessionIdRef = useRef<string | null>(null);

  // Opening the screen starts the session; coming back to it from the mini
  // player must NOT restart what is already playing. A natural finish also
  // releases the handle while this route may still be mounted, and must not
  // immediately reopen the same session. Cold start / force-stop can mount
  // this route before LibraryContext hydrates; opening then would lock in
  // position 0 via startedSessionIdRef and ignore the saved resume point.
  // The same cold start can evaluate isWorldOwned before WorldPurchaseContext
  // hydrates, which would send an already-bought world through the session
  // gate and paywall.
  useEffect(() => {
    if (!id || !session) return;
    if (alreadyOpen) {
      startedSessionIdRef.current = id;
      return;
    }
    if (startedSessionIdRef.current === id) return;
    if (!loaded || !worldPurchasesLoaded) return;
    if (!isSessionIncludedInOwnedWorld(requestedWorld.id, session.id, isWorldOwned)) {
      const gate = gateForSession(session);
      if (!gate.allowed) {
        openPaywall(gate.reason);
        return;
      }
    }
    startedSessionIdRef.current = id;
    player.open(id, progress[id]?.positionSec ?? 0, requestedWorld.id);
    // Opening is scoped to the route; hydration and rights are resolved first.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    alreadyOpen,
    gateForSession,
    id,
    isWorldOwned,
    loaded,
    openPaywall,
    requestedWorld.id,
    session,
    worldPurchasesLoaded,
  ]);

  if (!session) {
    return (
      <WorldScene world={world} artwork="trainer" scrimStrength={1.12}>
        <View className="flex-1">
          <BackLink
            label={t('common.back')}
            iconColor={worldColors.accentText}
            fallbackHref="/(drawer)/(tabs)"
            className="px-gutter pt-2"
          />
          <View className="flex-1 items-center justify-center px-gutter">
            <Text variant="h3">{t('notFound.title')}</Text>
            <Button label={t('complete.home')} onPress={() => router.replace('/')} />
          </View>
        </View>
      </WorldScene>
    );
  }

  const playing = player.status === 'playing';
  const loading = player.status === 'loading';

  if (player.status === 'unavailable') {
    return (
      <WorldScene world={world} artwork="trainer" scrimStrength={1.18}>
        <View className="flex-1">
          <BackLink
            label={t('common.back')}
            iconColor={worldColors.accentText}
            fallbackHref="/(drawer)/(tabs)"
            className="px-gutter pt-2"
          />
          <View
            testID={TID.Screen.PlayerUnavailable}
            className="flex-1 items-center justify-center gap-3 px-gutter">
            <EmptyIllustration
              name="offline"
              lineColor={worldColors.accentText}
              dustColor={worldAtmosphere.star}
            />
            <Text variant="h2" className="text-center">
              {t('player.unavailable.title')}
            </Text>
            <Rule />
            <Text variant="bodySm" className="text-center">
              {t('player.unavailable.subtitle')}
            </Text>
            <Button
              label={t('library.persistence.retry')}
              onPress={() => player.open(session.id, progress[session.id]?.positionSec ?? 0, world.id)}
            />
          </View>
        </View>
      </WorldScene>
    );
  }

  return (
    // The selected world is the player artwork. Its dedicated trainer scene is
    // a deeper continuation of the journey card, rather than an unrelated
    // generic video or a second competing illustration.
    <WorldScene world={world} artwork="trainer" scrimStrength={1.18}>
        <View testID={TID.Screen.Player} className="flex-1">
          {/* Essential transport stays visible throughout the practice. */}
          <View className="px-gutter pt-2" style={{ zIndex: 3 }}>
            <BackLink
              testID={TID.Button.PlayerClose}
              label={t('player.minimize')}
              iconColor={worldColors.accentText}
              fallbackHref="/(drawer)/(tabs)"
            />
          </View>

          {/* Keep space for the artwork above the accessible controls. */}
          <View
            className="flex-1"
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />

          <View className="max-h-[72%] pb-4">
            <ScrollView
              contentContainerClassName="gap-5 px-gutter pb-4"
              showsVerticalScrollIndicator={false}>
              <Text variant="h2">{t(`session.${session.id}.title` as TranslationKey)}</Text>

              <PlayerPosition />

              <PlayerControls
                playing={playing}
                loading={loading}
                onToggle={player.toggle}
                onSkip={player.skip}
                secondaryIconColor={worldColors.accentText}
                primaryIconColor={worldColors.textOnAccent}
              />

              <View className="flex-row flex-wrap gap-x-2 gap-y-3 pt-2">
                <Chip
                  testID={TID.Button.PlayerSound}
                  accessibilityRole="switch"
                  accessibilityLabel={
                    player.soundEnabled ? t('trainer.sound.on') : t('trainer.sound.off')
                  }
                  accessibilityState={{ checked: player.soundEnabled }}
                  label={player.soundEnabled ? t('trainer.sound.on') : t('trainer.sound.off')}
                  // An action, so never filled: the fill is kept for the one
                  // chosen timer below. Filled, « Mute » read as a selected
                  // option sitting next to it.
                  selected={false}
                  onPress={player.toggleSound}
                />
                <Chip
                  testID="btn.player.timer"
                  label={`${t('player.timer.label')} · ${player.fadeMinutes === null
                    ? t('player.timer.none')
                    : t('common.minutes', { count: player.fadeMinutes })}`}
                  accessibilityState={{ expanded: timerExpanded }}
                  onPress={() => setTimerExpanded((expanded) => !expanded)}
                />
              </View>

              {timerExpanded ? (
                <View className="flex-row flex-wrap gap-x-2 gap-y-3" testID="player.timer.options">
                  <Chip
                    label={t('player.timer.none')}
                    selected={player.fadeMinutes === null}
                    onPress={() => {
                      player.setFadeTimer(null);
                      setTimerExpanded(false);
                    }}
                  />
                  {FADE_TIMERS.map((minutes) => (
                    <Chip
                      key={minutes}
                      label={t('player.timer.minutes', { count: minutes })}
                      selected={player.fadeMinutes === minutes}
                      onPress={() => {
                        setTimerExpanded(false);
                        const gate = gateForTimer(minutes);
                        if (gate.allowed) player.setFadeTimer(minutes);
                        else openPaywall(gate.reason);
                      }}
                    />
                  ))}
                </View>
              ) : null}

              <PlayerTimerRemaining />
            </ScrollView>
          </View>
        </View>
    </WorldScene>
  );
}

/** Only these small surfaces subscribe to the half-second position updates. */
function PlayerPosition() {
  const { positionSec } = usePlayerProgress();
  const { durationSec } = usePlayerState();
  const { seekTo } = usePlayerCommands();
  return <ProgressScrubber positionSec={positionSec} durationSec={durationSec} onSeek={seekTo} />;
}

function PlayerTimerRemaining() {
  const { fadeRemainingSec } = usePlayerProgress();
  const { t } = useTranslation();
  if (fadeRemainingSec === null) return null;
  return (
    <Text variant="caption" className="text-center">
      {t('player.timer.remaining', { time: formatTime(fadeRemainingSec) })}
    </Text>
  );
}
