import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TrainerControls } from '@/components/trainer/TrainerControls';
import { TrainerFocus } from '@/components/trainer/TrainerFocus';
import { BackLink, Button, IconSymbol, Text } from '@/components/ui';
import { WorldScene } from '@/components/worlds/WorldScene';
import { Themes } from '@/constants/theme';
import {
  BREATH_DURATIONS,
  isBreathingPatternId,
  PATTERN_BY_ID,
  type BreathDurationMinutes,
} from '@/content/breathing';
import { useTranslation } from '@/context/LanguageContext';
import { TID } from '@/lib/testIDs';
import { useLibrary } from '@/context/LibraryContext';
import { usePlayerCommands, usePlayerState } from '@/context/PlayerContext';
import { useWorld } from '@/context/WorldContext';
import { cycleDurationMs, useBreathEngine } from '@/hooks/useBreathEngine';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useScreenReader } from '@/hooks/useScreenReader';
import { useWorldSoundscape } from '@/hooks/useWorldSoundscape';
import { formatTime } from '@/lib/audio';
import { speakBreathPhase, stopBreathVoice } from '@/lib/breathGuidance';
import type { TranslationKey } from '@/lib/i18n';

export default function BreatheExercise() {
  const router = useRouter();
  const { pattern: patternParam } = useLocalSearchParams<{ pattern: string }>();
  const { language, t } = useTranslation();
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const screenReader = useScreenReader();
  const { recordPractice } = useLibrary();
  const { status: playerStatus } = usePlayerState();
  const { toggle: togglePlayer } = usePlayerCommands();
  const { world } = useWorld();

  const valid = patternParam && isBreathingPatternId(patternParam);
  const pattern = valid ? PATTERN_BY_ID[patternParam] : PATTERN_BY_ID.calm;

  const [durationMin, setDurationMin] = useState<BreathDurationMinutes>(
    pattern.defaultDurationMin
  );
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [hapticEnabled, setHapticEnabled] = useState(true);

  const engine = useBreathEngine({
    pattern,
    durationMin,
    hapticsEnabled: hapticEnabled,
  });
  const soundscape = useWorldSoundscape(
    world.id,
    engine.running && !engine.finished
  );

  /**
   * Speak each phase change once, by one channel only.
   *
   * TalkBack owns the announcement when it is running. Optional TTS is for
   * eyes-closed practice without a screen reader, never both at once.
   */
  const announcedPhaseRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (engine.status !== 'active') {
      announcedPhaseRef.current = null;
      void stopBreathVoice();
      return;
    }

    const phrase = t(`breathe.phase.${engine.state.phase}` as TranslationKey);
    if (screenReader) {
      const phaseKey = `talkback:${engine.state.cycleIndex}:${engine.state.phase}`;
      if (announcedPhaseRef.current !== phaseKey) {
        announcedPhaseRef.current = phaseKey;
        void stopBreathVoice();
        AccessibilityInfo.announceForAccessibility(phrase);
      }
      return () => {
        cancelled = true;
      };
    }

    if (!voiceEnabled) {
      void stopBreathVoice();
      announcedPhaseRef.current = null;
      return;
    }

    const phaseKey = `voice:${engine.state.cycleIndex}:${engine.state.phase}`;
    if (announcedPhaseRef.current === phaseKey) return;
    announcedPhaseRef.current = phaseKey;
    void speakBreathPhase(phrase, language).then(() => {
      if (cancelled) void stopBreathVoice();
    });
    return () => {
      cancelled = true;
      void stopBreathVoice();
    };
  }, [
    engine.status,
    engine.state.cycleIndex,
    engine.state.phase,
    language,
    screenReader,
    t,
    voiceEnabled,
  ]);

  useEffect(() => () => {
    void stopBreathVoice();
  }, []);

  // The provider can refresh while the end screen stays open. A new
  // practice can be credited only after leaving the finished state.
  const recorded = useRef(false);
  useEffect(() => {
    if (!engine.finished) {
      recorded.current = false;
      return;
    }
    if (recorded.current) return;
    recorded.current = true;
    recordPractice({ patternId: pattern.id, seconds: durationMin * 60 }).catch(() => {});
  }, [engine.finished, pattern.id, durationMin, recordPractice]);

  if (!valid) {
    return (
      <WorldScene world={world} artwork="trainer" scrimStrength={1.1}>
        <View className="flex-1">
          <BackLink
            testID={TID.Button.BreatheClose}
            label={t('player.close')}
            fallbackHref="/(drawer)/(tabs)"
            className="px-gutter pt-2"
          />
          <View className="flex-1 items-center justify-center px-gutter">
            <Text variant="h3">{t('search.empty.title')}</Text>
          </View>
        </View>
      </WorldScene>
    );
  }

  if (engine.finished) {
    return (
      <WorldScene world={world} artwork="completion" scrimStrength={1.18} breathMotion={false}>
        <ScrollView
          testID={TID.Screen.BreatheExercise}
          contentContainerClassName="grow justify-between gap-6 px-gutter py-6"
          showsVerticalScrollIndicator={false}>
          <View className="grow items-center justify-center gap-6">
            <View
              className="h-24 w-24 items-center justify-center rounded-full border border-champagne-text bg-ink-card/60"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants">
              <IconSymbol name="checkmark" size={44} color={Themes[world.appearance].accentText} />
            </View>
            <Text
              testID={TID.Text.BreathePhase}
              variant="display"
              accessibilityRole="header"
              accessibilityLiveRegion="polite"
              className="text-center">
              {t(durationMin === 1 ? 'breathe.complete.duration.one' : 'breathe.complete.duration', {
                count: durationMin,
              })}
            </Text>
          </View>
          <View className="gap-2">
            <Button
              testID={TID.Button.BreatheStart}
              label={t('complete.done')}
              luminous
              onPress={() => {
                if (router.canGoBack()) router.back();
                else router.replace('/(drawer)/(tabs)/breathe');
              }}
            />
            <Button
              testID="btn.breathe.duration"
              variant="ghost"
              label={t('breathe.chooseDuration')}
              onPress={engine.reset}
            />
          </View>
        </ScrollView>
      </WorldScene>
    );
  }

  const started = engine.started;
  const paused = engine.status === 'paused';
  const live = engine.status === 'active';
  // Compact reflow only. Never clamp the user's type size: 160% and 200% must
  // still render the full labels, countdown and CTA.
  const compact = fontScale > 1.2 || width < 355 || height < 660;
  // The ring is sized from the height left between the system bars. Sized
  // from the whole window, it pushed the last row of controls under the home
  // indicator on a 6.9 inch iPhone.
  const availableHeight = height - insets.top - insets.bottom;
  const ringSize = Math.min(width - 104, availableHeight * (compact ? 0.33 : 0.39), 320);
  const cycleTotal = Math.max(
    1,
    Math.ceil((durationMin * 60 * 1000) / cycleDurationMs(pattern))
  );
  const cycleCurrent = Math.min(cycleTotal, engine.state.cycleIndex + 1);
  const cycleLabel = t('trainer.cycles', { current: cycleCurrent, total: cycleTotal });
  const phaseLabel = paused
    ? t('breathe.paused')
    : live
      ? t(`breathe.phase.${engine.state.phase}` as TranslationKey)
      : t('breathe.ready');
  const hasHold = pattern.phases.some((phase) => phase.type === 'hold');
  const durationOptions = BREATH_DURATIONS.map((minutes) => ({
    value: minutes,
    label: t('common.minutes', { count: minutes }),
  }));
  const actionLabel = live
    ? t('breathe.pause')
    : paused ? t('breathe.resume') : t('breathe.start');
  const handleAction = () => {
    if (engine.running) {
      engine.pause();
      return;
    }

    // A trainer owns the soundscape while it runs. Preserve the other
    // session's position in the mini-player, but never mix both experiences.
    if (playerStatus === 'playing') togglePlayer();
    engine.start();
  };

  const focus = (
    <TrainerFocus
      accent={pattern.accent}
      compact={compact}
      cycleCurrent={cycleCurrent}
      cycleLabel={cycleLabel}
      cycleTotal={cycleTotal}
      largeText={fontScale > 1.2}
      live={live}
      paused={paused}
      phaseLabel={phaseLabel}
      phaseProgress={live ? engine.state.phaseProgress : 0}
      phaseRemainingSec={live ? engine.state.phaseRemainingSec : 0}
      phaseTestID={TID.Text.BreathePhase}
      reducedMotion={reducedMotion}
      remainingLabel={formatTime(engine.remainingSec)}
      ringSize={ringSize}
      scale={engine.scale}
      worldMotion={world.motion}
    />
  );
  const controls = (
    <TrainerControls
      actionLabel={actionLabel}
      actionQuiet={live}
      appearance={world.appearance}
      compact={compact}
      durationLabel={t('breathe.duration')}
      durationMin={durationMin}
      durations={durationOptions}
      showDurations={engine.status === 'ready'}
      soundEnabled={soundscape.soundEnabled}
      soundLabel={soundscape.soundEnabled ? t('trainer.sound.on') : t('trainer.sound.off')}
      soundName={t('trainer.sound')}
      soundTestID={TID.Button.BreatheSound}
      voiceEnabled={voiceEnabled}
      voiceLabel={voiceEnabled ? t('trainer.voice.on') : t('trainer.voice.off')}
      voiceName={t('trainer.voice')}
      voiceTestID="btn.breathe.voice"
      onToggleVoice={() => setVoiceEnabled((value) => !value)}
      hapticEnabled={hapticEnabled}
      hapticLabel={hapticEnabled ? t('trainer.haptic.on') : t('trainer.haptic.off')}
      hapticName={t('trainer.haptic')}
      hapticTestID="btn.breathe.haptic"
      onToggleHaptic={() => setHapticEnabled((value) => !value)}
      testID={TID.Button.BreatheStart}
      onAction={handleAction}
      onDurationChange={setDurationMin}
      onToggleSound={soundscape.toggleSound}
    />
  );

  const caution =
    !started && hasHold ? (
      <Text
        testID="breathe.caution"
        variant="caption"
        tone="muted"
        className="px-gutter text-center">
        {t('breathe.caution')}
      </Text>
    ) : null;

  return (
    <WorldScene world={world} artwork="trainer" scrimStrength={1.1} breathMotion={false}>
      <View className="flex-1 overflow-hidden">
        {/* « Back » until the first breath, then the exercise is what stops:
            the player's « stop playback » named something this screen never
            plays. */}
        <BackLink
          testID={TID.Button.BreatheClose}
          label={t(started ? 'breathe.stop' : 'common.back')}
          fallbackHref="/(drawer)/(tabs)"
          className="px-gutter pt-2"
        />

        <ScrollView
          testID={TID.Screen.BreatheExercise}
          className="min-h-0 flex-1"
          contentContainerClassName="grow justify-between gap-3 pb-2"
          showsVerticalScrollIndicator={false}
          bounces={false}
          keyboardShouldPersistTaps="handled">
          <View className="grow justify-center gap-3 px-gutter">
            {/* No three-stage marks here: an exercise opened from the Breathe
                tab has no « prepare » before it and no « return » after it, so
                « 2/3 » counted steps that do not exist. */}
            {compact ? null : (
              <View className="items-center gap-1 pt-1">
                <Text variant="overline">
                  {t(`breathe.pattern.${pattern.id}.name` as TranslationKey)}
                </Text>
              </View>
            )}
            {focus}
          </View>
          {caution}
          {controls}
        </ScrollView>
      </View>
    </WorldScene>
  );
}
