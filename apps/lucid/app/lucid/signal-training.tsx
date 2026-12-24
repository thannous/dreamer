import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useLucidTrainer } from '@/apps/lucid/core/context/LucidTrainerContext';
import { MAX_LUCID_NIGHT_VOLUME, resolveLucidNightCueCalibration } from '@/apps/lucid/core/lib/audio';
import { closeLucidRoute } from '@/apps/lucid/core/lib/routes';
import { canUseLucidNightSignals, evaluateLucidSafetyPolicyFromState } from '@/apps/lucid/core/lib/safety';
import { getLucidPalette, LUCID_NIGHT_GROUND, LucidPress, LucidRadius, LucidScene, LucidSpace, LucidType } from '@/apps/lucid/core/theme';
import { LucidArtStatusBar, type LucidArtStatusBarController } from '@/apps/lucid/core/ui/LucidArtStatusBar';
import { LucidButton, LucidCard, LucidChoiceCard, LucidIconAction, LucidScreen, LucidToggleRow } from '@/apps/lucid/core/ui/LucidUI';
import { signalTrainingCopy } from '@/apps/lucid/features/signal-training/copy';
import {
  createLucidSignalTrainingPlan,
  LUCID_SIGNAL_TRAINING_LENGTHS,
  type LucidSignalTrainingLength,
} from '@/apps/lucid/features/signal-training/model';
import {
  loadLucidSignalTrainingCompletedAt,
  saveLucidSignalTrainingCompletedAt,
} from '@/apps/lucid/features/signal-training/storage';
import { useLucidSignalTraining } from '@/apps/lucid/features/signal-training/useLucidSignalTraining';
import { useTheme } from '@/shared/design/ThemeContext';

const NIGHT_HREF = '/lucid/(tabs)/night';
/** The instruction is announced after the chime, not over it. */
const ANNOUNCE_DELAY_MS = 1_500;

export default function LucidSignalTrainingScreen() {
  const { colors, mode } = useTheme();
  const palette = getLucidPalette(colors, mode);
  const insets = useSafeAreaInsets();
  const { content, state, userScope } = useLucidTrainer();
  const copy = signalTrainingCopy[content.locale];
  const [length, setLength] = useState<LucidSignalTrainingLength>('full');
  const [speaker, setSpeaker] = useState(false);
  const [practicedBefore, setPracticedBefore] = useState(false);
  const overNightRef = useRef(true);
  const statusBarRef: LucidArtStatusBarController = useRef(null);

  useEffect(() => {
    let active = true;
    loadLucidSignalTrainingCompletedAt(userScope).then(
      (completedAt) => {
        if (active) setPracticedBefore(completedAt !== null);
      },
      // Unreadable: the full guidance is always a safe start.
      () => undefined
    );
    return () => {
      active = false;
    };
  }, [userScope]);

  const volume = Math.min(MAX_LUCID_NIGHT_VOLUME, state!.preferences.audioVolume);
  const experiments = state!.experiments;
  const policy = useMemo(() => evaluateLucidSafetyPolicyFromState(state), [state]);
  const consented = state!.onboarding.audioSafetyAccepted;
  const safety = useMemo(
    () => ({
      acknowledged: consented,
      playbackRoute: speaker ? ('speaker' as const) : ('unknown' as const),
      sleepIsFragile: policy.reasons.includes('fragile_sleep'),
      hearingConcern: policy.reasons.includes('hearing_concern'),
    }),
    [consented, policy, speaker]
  );
  const suspended =
    resolveLucidNightCueCalibration({ requestedVolume: volume, policy, experiments }).status === 'suspended';
  const onComplete = useCallback(() => {
    // Only shortens the next guidance; losing it costs three extra instructions.
    void saveLucidSignalTrainingCompletedAt(userScope, Date.now()).catch(() => undefined);
  }, [userScope]);
  const training = useLucidSignalTraining({ volume, safety, policy, experiments, onComplete });
  const { moment, pause, status } = training;
  const plans = useMemo(
    () => ({
      full: createLucidSignalTrainingPlan({ length: 'full', practicedBefore }),
      short: createLucidSignalTrainingPlan({ length: 'short', practicedBefore }),
    }),
    [practicedBefore]
  );

  useFocusEffect(useCallback(() => pause, [pause]));

  const instruction =
    status === 'done'
      ? copy.done
      : status === 'paused'
        ? copy.paused
        : moment.phase === 'guided'
          ? moment.guidance === 'recap'
            ? copy.recap
            : copy.steps[moment.guidance]
          : moment.phase === 'rest'
            ? copy.rest
            : copy.settle;

  // Android reads the live region; VoiceOver needs an announcement.
  useEffect(() => {
    if (Platform.OS !== 'ios' || status === 'idle') return;
    const timeout = setTimeout(
      () => AccessibilityInfo.announceForAccessibility(instruction),
      ANNOUNCE_DELAY_MS
    );
    return () => clearTimeout(timeout);
  }, [instruction, status]);

  const close = () => {
    training.stop();
    closeLucidRoute(router, NIGHT_HREF);
  };

  if (status !== 'idle') {
    const action = ({ label, onPress, testID }: { label: string; onPress: () => void; testID: string }) => (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        testID={testID}
        style={({ pressed }) => [styles.nightAction, { opacity: pressed ? LucidPress.opacity : 1 }]}
      >
        <Text style={styles.nightActionLabel}>{label}</Text>
      </Pressable>
    );
    return (
      <View
        testID="lucid-signal-training-session"
        style={[
          styles.night,
          { paddingTop: insets.top + LucidSpace.xl, paddingBottom: insets.bottom + LucidSpace.lg },
        ]}
      >
        <LucidArtStatusBar
          overArtRef={overNightRef}
          controllerRef={statusBarRef}
          pageBar={mode === 'dark' ? 'light' : 'dark'}
        />
        <ScrollView contentContainerStyle={styles.nightContent}>
          <Text accessibilityLiveRegion="polite" style={styles.nightText} testID="lucid-signal-training-instruction">
            {instruction}
          </Text>
          {training.failed ? (
            <Text accessibilityRole="alert" style={styles.nightNote}>{copy.failed}</Text>
          ) : null}
        </ScrollView>
        <View style={styles.nightActions}>
          {status === 'running'
            ? action({ label: copy.pause, onPress: pause, testID: 'lucid-signal-training-pause' })
            : null}
          {status === 'paused'
            ? action({ label: copy.resume, onPress: training.resume, testID: 'lucid-signal-training-resume' })
            : null}
          {status === 'done'
            ? action({ label: copy.close, onPress: close, testID: 'lucid-signal-training-finish' })
            : action({ label: copy.stop, onPress: training.stop, testID: 'lucid-signal-training-stop' })}
        </View>
      </View>
    );
  }

  const blockedReason = !consented
    ? copy.needConsent
    : suspended || !canUseLucidNightSignals(policy)
      ? copy.blocked
      : !speaker
        ? copy.needSpeaker
        : !training.isLoaded
          ? copy.loading
          : undefined;

  return (
    <LucidScreen
      testID="lucid-signal-training"
      eyebrow={copy.eyebrow}
      title={copy.title}
      subtitle={copy.subtitle}
      trailing={<LucidIconAction icon="close" label={copy.close} onPress={close} />}
      footer={
        <LucidButton
          label={copy.start}
          icon="play"
          disabled={blockedReason !== undefined}
          disabledReason={blockedReason}
          onPress={() => training.start(plans[length])}
          testID="lucid-signal-training-start"
        />
      }
    >
      <LucidCard style={styles.notes}>
        {[copy.order, copy.screen, copy.why].map((note) => (
          <Text key={note} style={[styles.note, { color: palette.textSecondary }]}>{note}</Text>
        ))}
      </LucidCard>
      <View accessibilityRole="radiogroup" accessibilityLabel={copy.length} style={styles.lengths}>
        {LUCID_SIGNAL_TRAINING_LENGTHS.map((option) => (
          <LucidChoiceCard
            key={option}
            title={copy[option]}
            description={`${copy.minutes(Math.round(plans[option].durationMs / 60_000))} · ${copy[`${option}Hint`]}`}
            selected={length === option}
            onPress={() => setLength(option)}
            testID={`lucid-signal-training-${option}`}
          />
        ))}
      </View>
      <LucidToggleRow
        title={copy.speaker}
        value={speaker}
        onValueChange={setSpeaker}
        icon="volume-low"
        divider={false}
        testID="lucid-signal-training-speaker"
      />
    </LucidScreen>
  );
}

const styles = StyleSheet.create({
  notes: { gap: LucidSpace.md },
  note: { fontFamily: 'Outfit_400Regular', fontSize: LucidType.bodySm[0], lineHeight: LucidType.bodySm[1] },
  lengths: { gap: LucidSpace.sm },
  night: { flex: 1, backgroundColor: LUCID_NIGHT_GROUND, paddingHorizontal: LucidSpace.gutter },
  nightContent: { flexGrow: 1, justifyContent: 'center', gap: LucidSpace.lg },
  // Muted on purpose: this screen stays lit in a dark bedroom.
  nightText: {
    color: LucidScene.textSecondary,
    fontFamily: 'Fraunces_400Regular',
    fontSize: LucidType.h1[0],
    lineHeight: LucidType.h1[1],
    textAlign: 'center',
  },
  nightNote: {
    color: LucidScene.textSecondary,
    fontFamily: 'Outfit_400Regular',
    fontSize: LucidType.bodySm[0],
    lineHeight: LucidType.bodySm[1],
    textAlign: 'center',
  },
  nightActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: LucidSpace.md },
  nightAction: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: LucidSpace.xl,
    borderRadius: LucidRadius.lg,
    borderWidth: 1,
    borderColor: LucidScene.border,
  },
  nightActionLabel: {
    color: LucidScene.textSecondary,
    fontFamily: 'Outfit_500Medium',
    fontSize: LucidType.body[0],
    lineHeight: LucidType.body[1],
  },
});
