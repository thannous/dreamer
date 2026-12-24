import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';

import { EmptyIllustration } from '@/components/atmosphere/EmptyIllustration';
import { Beat } from '@/components/atmosphere/Beat';
import { PracticeCue, PracticePortal, usePortalSize } from '@/components/session/PracticePortal';
import { NarrationControl } from '@/components/narration';
import { MixEditor } from '@/components/studio/MixEditor';
import { isGuidedSession } from '@/content/narration';
import { decodeMix, initialMix, isSilentMix, isSoundMix } from '@/lib/soundMix';
import { PlayerControls } from '@/components/player/PlayerControls';
import { ProgressScrubber } from '@/components/player/ProgressScrubber';
import { BackLink, Button, Chip, Rule, Text } from '@/components/ui';
import { WorldScene } from '@/components/worlds';
import { isFreeTimer, isStory, SESSION_BY_ID } from '@/content/sessions';
import { Atmosphere, Themes } from '@/constants/theme';
import { resolveAccessibleWorld } from '@/constants/worlds';
import { useTranslation } from '@/context/LanguageContext';
import { TID } from '@/lib/testIDs';
import { useLibrary } from '@/context/LibraryContext';
import { useSubscription } from '@/context/SubscriptionContext';
import { usePlayerCommands, usePlayerState, usePlayerProgress } from '@/context/PlayerContext';
import { useWorld } from '@/context/WorldContext';
import { useWorldPurchases } from '@/context/WorldPurchaseContext';
import { availableFadeTimers, formatTime } from '@/lib/audio';
import type { TranslationKey } from '@/lib/i18n';
import { isSessionIncludedInOwnedWorld } from '@/lib/worldJourneys';

export default function PlayerScreen() {
  const { id, worldId: worldParam, intent, mix: encodedMix } = useLocalSearchParams<{
    id: string;
    worldId?: string;
    intent?: 'resume' | 'start';
    mix?: string;
  }>();
  const { t } = useTranslation();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [guided, setGuided] = useState(true);
  const { height, fontScale } = useWindowDimensions();
  const size = usePortalSize();
  const compact = height < 750 || fontScale > 1.15;
  const { loaded, progress } = useLibrary();
  const { gateForSession, openPaywall } = useSubscription();
  const state = usePlayerState();
  const commands = usePlayerCommands();
  const player = { ...state, ...commands };
  const { world: selectedWorld } = useWorld();
  const { loaded: worldPurchasesLoaded, isWorldOwned } = useWorldPurchases();
  const requestedWorld = resolveAccessibleWorld([worldParam, selectedWorld.id], isWorldOwned);
  const sameSession = player.session?.id === id;
  // The mini-player reopens its own controls. A deliberate start from a
  // different world must switch both the artwork and the underlying tracks.
  const freshTimer = intent === 'start' && !!id && isFreeTimer(id);
  const switchingWorld = sameSession && intent === 'resume' && worldParam != null &&
    player.worldId != null && player.worldId !== requestedWorld.id;
  const world = sameSession && !switchingWorld && !freshTimer
    ? resolveAccessibleWorld([player.worldId, requestedWorld.id], isWorldOwned)
    : requestedWorld;
  const worldColors = Themes[world.appearance];
  const worldAtmosphere = Atmosphere[world.appearance];

  const session = id ? SESSION_BY_ID[id] : undefined;
  const alreadyOpen = sameSession && !switchingWorld && !freshTimer;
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
    if (!id || !session || startedSessionIdRef.current === id) return;
    if (intent === 'resume' && !worldPurchasesLoaded) return;
    if (alreadyOpen) {
      startedSessionIdRef.current = id;
      // Only a deliberate Resume command should start a paused handle.
      // Opening the mini-player merely shows its controls.
      if (intent === 'resume' && state.status === 'paused') commands.toggle();
      return;
    }
    if (!loaded || !worldPurchasesLoaded) return;
    if (!isSessionIncludedInOwnedWorld(requestedWorld.id, session.id, isWorldOwned)) {
      const gate = gateForSession(session);
      if (!gate.allowed) {
        openPaywall(gate.reason);
        return;
      }
    }
    startedSessionIdRef.current = id;
    const saved = freshTimer ? undefined : progress[id];
    const start = switchingWorld ? 'current' : saved?.positionSec ?? 0;
    const mix = freshTimer ? decodeMix(encodedMix) : saved?.listening?.mix;
    if (isSoundMix(mix) && !switchingWorld) {
      commands.open(id, start, requestedWorld.id, saved?.listening, mix);
    } else {
      commands.open(id, start, requestedWorld.id, saved?.listening);
    }
  }, [
    alreadyOpen,
    encodedMix,
    freshTimer,
    commands,
    gateForSession,
    id,
    intent,
    isWorldOwned,
    loaded,
    openPaywall,
    progress,
    requestedWorld.id,
    session,
    state.status,
    switchingWorld,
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

  const narrated = isGuidedSession(session.id);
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
              onPress={() => {
                const saved = freshTimer ? undefined : progress[session.id];
                player.open(session.id, saved?.positionSec ?? 0, world.id, saved?.listening, player.mix);
              }}
            />
          </View>
        </View>
      </WorldScene>
    );
  }

  return (
    <WorldScene world={world} artwork="trainer" video={session.categorySlug === 'sleep' ? 'sleep' : 'player'}
      quietGround={guided} scrimStrength={1.18}>
        <View testID={TID.Screen.Player} className="flex-1">
          <View className="min-h-12 flex-row flex-wrap items-center justify-between gap-x-4 px-gutter py-2">
            <BackLink
              testID={TID.Button.PlayerClose}
              label={t('player.minimize')}
              iconColor={worldColors.accentText}
              fallbackHref="/(drawer)/(tabs)"
            />
            <Pressable testID="btn.player.guide" accessibilityRole="button"
              accessibilityState={{ expanded: guided }}
              className="min-h-12 justify-center active:opacity-70"
              onPress={() => setGuided((value) => !value)}>
              <Text variant="bodySm" tone="accent">
                {t(guided ? 'session.hideGuide' : 'session.showGuide')}
              </Text>
            </Pressable>
          </View>
          <ScrollView contentContainerClassName="grow justify-end px-gutter pb-4"
            showsVerticalScrollIndicator={false}>
            <View className={`w-full max-w-md grow justify-end self-center ${compact ? 'gap-1' : 'gap-3'}`}>
              <Beat rank={0} className={guided ? 'grow items-center justify-center gap-3 pt-2' : 'hidden'}>
                {guided ? (
                  <PracticePortal session={session} appearance={world.appearance}
                    size={Math.min(size, compact ? 125 : isStory(session.id) ? 152 : narrated ? 196 : 238)}
                    testID="player.artwork" />
                ) : null}
                {guided && !narrated ? <PracticeCue session={session} testID="player.cue" /> : null}
                <NarrationControl sessionId={session.id} hidden={!guided} />
              </Beat>
              <Text variant="chapter" className="text-center">{t(`session.${session.id}.title` as TranslationKey)}</Text>
              <PlayerPosition />

              <PlayerControls
                playing={playing}
                loading={loading}
                onToggle={player.toggle}
                onSkip={player.skip}
                secondaryIconColor={worldColors.accentText}
                primaryIconColor={worldColors.textOnAccent}
              />

              <PlayerOptions onEdit={() => setEditing(true)} />
              {editing && sameSession ? (
                <MixEditor appearance={world.appearance} initial={player.mix ?? initialMix(world.id, session.id)}
                  close={() => setEditing(false)}
                  apply={mix => {
                    setEditing(false);
                    player.open(session.id, 'current', world.id, undefined, mix);
                  }} />
              ) : null}
            </View>
          </ScrollView>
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

function PlayerOptions({ onEdit }: { onEdit: () => void }) {
  const { t, language } = useTranslation();
  const { gateForTimer, openPaywall } = useSubscription();
  const [timerExpanded, setTimerExpanded] = useState(false);
  const { positionSec, fadeRemainingSec } = usePlayerProgress();
  const player = { ...usePlayerState(), ...usePlayerCommands() };
  const remaining = Math.max(0, player.durationSec - positionSec);
  const choices = availableFadeTimers(remaining);
  const selectedMinutes = fadeRemainingSec === null ? null : player.fadeMinutes;
  const silent = !!player.mix && isSilentMix(player.mix);
  const scheduled = selectedMinutes !== null;
  const interactive = scheduled || choices.length > 0;
  // A five-minute session is shorter than every timer: offer none at all.
  const offered = scheduled ||
    availableFadeTimers(player.durationSec || player.session?.durationSec || 0).length > 0;
  // Seeking can bring the natural end ahead of an already selected timer.
  const effective = Math.min(fadeRemainingSec ?? remaining, remaining);

  return (
    <>
      <View className="flex-row flex-wrap justify-center gap-x-2 gap-y-2 pt-2">
        <Chip
          testID={TID.Button.PlayerSound}
          accessibilityRole="switch"
          accessibilityLabel={t(silent ? 'studio.silence' : player.soundEnabled ? 'studio.mute' : 'studio.unmute')}
          accessibilityState={{ checked: !silent && player.soundEnabled, disabled: silent }}
          disabled={silent}
          label={t(silent ? 'studio.silence' : player.soundEnabled ? 'studio.mute' : 'studio.unmute')}
          // An action, so never filled: the fill is kept for the one
          // chosen timer below. Filled, « Mute » read as a selected
          // option sitting next to it.
          selected={false}
          onPress={player.toggleSound}
        />
        <Chip testID="btn.player.mix" label={t('studio.edit')}
          disabled={player.status === 'loading'} onPress={onEdit} />
        {offered ? (
          <Chip
            testID="btn.player.timer"
            label={`${t('player.timer.label')} · ${!scheduled
              ? t('player.timer.none')
              : t('common.minutes', { count: selectedMinutes })}`}
            disabled={!interactive}
            accessibilityState={{ expanded: interactive && timerExpanded, disabled: !interactive }}
            onPress={() => setTimerExpanded((expanded) => !expanded)}
          />
        ) : null}
      </View>

      {timerExpanded && interactive ? (
        <View className="flex-row flex-wrap gap-x-2 gap-y-3" testID="player.timer.options">
          <Chip
            label={t('player.timer.none')}
            selected={!scheduled}
            onPress={() => {
              player.setFadeTimer(null);
              setTimerExpanded(false);
            }}
          />
          {choices.map((minutes) => (
            <Chip
              key={minutes}
              label={t('player.timer.minutes', { count: minutes })}
              selected={selectedMinutes === minutes}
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
      {scheduled ? (
        <Text testID="player.timer.stop" variant="caption" className="text-center">
          {player.status === 'playing'
            ? t('player.timer.stopAt', { time: stopTime(effective, language) })
            : t('player.timer.paused', { time: formatTime(effective) })}
        </Text>
      ) : null}
    </>
  );
}

function stopTime(seconds: number, language: string) {
  const stop = new Date(Date.now() + seconds * 1000);
  return stop.toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit' });
}
