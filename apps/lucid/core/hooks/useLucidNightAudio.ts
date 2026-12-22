import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useLucidCuePlayer } from '@/apps/lucid/core/hooks/useLucidCuePlayer';
import {
  createLucidNightSignalPlan,
  createLucidPreviewPlan,
  getLucidNightSoundFile,
  LUCID_TLR_CUE_DURATION_MS,
  LUCID_TLR_SOUND_ID,
  MAX_LUCID_REDUCED_NIGHT_VOLUME,
  resolveLucidNightCueCalibration,
  shouldRestoreLucidNightSignalPlan,
  type LucidAudioSafety,
  type LucidHeardWokeObservation,
  type LucidNightSignalPlan,
} from '@/apps/lucid/core/lib/audio';
import { canUseLucidNightSignals, type LucidSafetyPolicy } from '@/apps/lucid/core/lib/safety';
import {
  cancelLucidNightCues,
  restoreLucidNightSignalPlan,
  scheduleLucidNightCues,
} from '@/apps/lucid/core/services/notifications';

// The countdown renders hours and minutes only, so a second-by-second tick would
// buy nothing and cost ~28 800 wake-ups over an eight-hour night.
const TICK_MS = 15_000;

export type LucidNightAudioExperiment = LucidHeardWokeObservation;

function isStaleRestoredPlan(
  plan: LucidNightSignalPlan,
  calibration: ReturnType<typeof resolveLucidNightCueCalibration>
): boolean {
  if (calibration.status === 'suspended') return true;
  if (calibration.status === 'reduced') {
    return plan.volume > MAX_LUCID_REDUCED_NIGHT_VOLUME || plan.cues.length > calibration.maxCues;
  }
  return false;
}

function currentPlanBlockReason(
  policy: LucidSafetyPolicy,
  calibration: ReturnType<typeof resolveLucidNightCueCalibration>
): string | null {
  if (calibration.status === 'suspended') return 'no_safe_signals';
  if (!canUseLucidNightSignals(policy)) return policy.reasons[0] ?? 'night_signals_blocked';
  return null;
}

// The remaining seconds live outside React state: only the leaf that draws the
// countdown subscribes, so a tick never re-renders the whole night screen.
export type LucidNightRemaining = {
  getSnapshot: () => number;
  subscribe: (listener: () => void) => () => void;
};

export function useLucidNightAudio(params: {
  volume: number;
  timerMinutes: number;
  firstCueMinutes?: number;
  /** Usual night the cues are timed on; a change stops the cues already scheduled. */
  scheduleKey?: string;
  safety: LucidAudioSafety;
  policy: LucidSafetyPolicy;
  notificationTitle: string;
  notificationBody: string;
  experiments?: readonly LucidNightAudioExperiment[] | null;
  /** Ignored: TLR preview/night always use the fixed cue. */
  soundId?: string;
}) {
  const experiments = useMemo(
    () => params.experiments ?? [],
    [params.experiments]
  );
  const calibration = useMemo(
    () =>
      resolveLucidNightCueCalibration({
        requestedVolume: params.volume,
        policy: params.policy,
        experiments,
      }),
    [experiments, params.policy, params.volume]
  );
  const previewSoundFile = getLucidNightSoundFile(LUCID_TLR_SOUND_ID, calibration.volume || params.volume);
  const { isLoaded, isPlaying, play: playPreview, stop: stopPlayback } = useLucidCuePlayer(previewSoundFile);
  const [plan, setPlan] = useState<LucidNightSignalPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isScheduling, setIsScheduling] = useState(false);
  const remainingRef = useRef(0);
  const remainingListenersRef = useRef<Set<() => void>>(new Set());
  const policyRef = useRef(params.policy);
  const calibrationRef = useRef(calibration);
  const nightGenerationRef = useRef(0);
  const startInFlightRef = useRef(false);

  const setRemainingSeconds = useCallback((seconds: number) => {
    if (remainingRef.current === seconds) return;
    remainingRef.current = seconds;
    remainingListenersRef.current.forEach((listener) => listener());
  }, []);

  const remaining = useMemo<LucidNightRemaining>(
    () => ({
      getSnapshot: () => remainingRef.current,
      subscribe: (listener) => {
        remainingListenersRef.current.add(listener);
        return () => {
          remainingListenersRef.current.delete(listener);
        };
      },
    }),
    []
  );

  const preview = useCallback(async () => {
    setError(null);
    const result = createLucidPreviewPlan({
      nowAt: Date.now(),
      requestedVolume: params.volume,
      requestedDurationMs: LUCID_TLR_CUE_DURATION_MS,
      soundId: LUCID_TLR_SOUND_ID,
      safety: params.safety,
      policy: params.policy,
      experiments,
    });
    if (result.status === 'blocked') {
      setError(result.reason);
      return false;
    }
    try {
      return await playPreview(result.plan.soundFile, result.plan.stopAt - result.plan.startsAt);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'playback_failed');
      return false;
    }
  }, [experiments, params.policy, params.safety, params.volume, playPreview]);

  const bumpNightGeneration = useCallback(() => {
    nightGenerationRef.current += 1;
    return nightGenerationRef.current;
  }, []);

  const startNight = useCallback(async () => {
    if (startInFlightRef.current) return false;
    startInFlightRef.current = true;
    setError(null);
    setIsScheduling(true);
    const generation = bumpNightGeneration();
    try {
      const sessionStartAt = Date.now();
      const result = createLucidNightSignalPlan({
        enabled: true,
        sessionStartAt,
        timerMinutes: params.timerMinutes,
        firstCueMinutes: params.firstCueMinutes,
        requestedVolume: params.volume,
        requestedCueDurationMs: LUCID_TLR_CUE_DURATION_MS,
        soundId: LUCID_TLR_SOUND_ID,
        safety: params.safety,
        policy: params.policy,
        experiments,
      });
      if (result.status === 'blocked') {
        setError(result.reason);
        return false;
      }

      await stopPlayback();
      const scheduled = await scheduleLucidNightCues(result.plan, {
        now: sessionStartAt,
        requestPermissionIfNeeded: true,
        content: {
          title: params.notificationTitle,
          body: params.notificationBody,
          url: '/lucid/(tabs)/night',
        },
      });
      if (scheduled.permission !== 'granted' || scheduled.scheduledIds.length === 0) {
        setError(`notifications_${scheduled.permission}`);
        return false;
      }

      const remainingSeconds = Math.max(
        0,
        Math.ceil((result.plan.timerEndsAt - Date.now()) / 1000)
      );
      const cancelNewlyScheduledSession = async (): Promise<'cancelled' | 'failed' | 'superseded'> => {
        const expectedGeneration = nightGenerationRef.current;
        try {
          await cancelLucidNightCues({ sessionId: result.plan.sessionId });
        } catch {
          if (expectedGeneration !== nightGenerationRef.current) return 'superseded';
          setPlan(result.plan);
          setRemainingSeconds(remainingSeconds);
          setError('notification_cancel_failed');
          await stopPlayback();
          return 'failed';
        }
        if (expectedGeneration !== nightGenerationRef.current) return 'superseded';
        return 'cancelled';
      };

      if (generation !== nightGenerationRef.current) {
        await cancelNewlyScheduledSession();
        return false;
      }
      const currentPolicy = policyRef.current;
      const currentCalibration = calibrationRef.current;
      const blockReason = currentPlanBlockReason(currentPolicy, currentCalibration);
      if (blockReason || isStaleRestoredPlan(result.plan, currentCalibration)) {
        const outcome = await cancelNewlyScheduledSession();
        if (outcome === 'cancelled') {
          setError(blockReason ?? 'no_safe_signals');
        }
        return false;
      }
      setPlan(result.plan);
      setRemainingSeconds(remainingSeconds);
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'notification_schedule_failed');
      return false;
    } finally {
      startInFlightRef.current = false;
      setIsScheduling(false);
    }
  }, [
    bumpNightGeneration,
    experiments,
    params.firstCueMinutes,
    params.notificationBody,
    params.notificationTitle,
    params.policy,
    params.safety,
    params.timerMinutes,
    params.volume,
    setRemainingSeconds,
    stopPlayback,
  ]);

  const stopNight = useCallback(async (blockReason?: string | null) => {
    const generation = bumpNightGeneration();
    try {
      await cancelLucidNightCues();
    } catch {
      if (generation !== nightGenerationRef.current) return;
      setError('notification_cancel_failed');
      await stopPlayback();
      return;
    }
    if (generation !== nightGenerationRef.current) return;
    setPlan(null);
    setRemainingSeconds(0);
    setError(blockReason ?? null);
    await stopPlayback();
  }, [bumpNightGeneration, setRemainingSeconds, stopPlayback]);

  useEffect(() => {
    policyRef.current = params.policy;
    calibrationRef.current = calibration;
  }, [calibration, params.policy]);

  useEffect(() => {
    let active = true;
    const generation = nightGenerationRef.current;
    void restoreLucidNightSignalPlan()
      .then(async (restored) => {
        if (!active || generation !== nightGenerationRef.current) return;
        if (!restored) return;
        const currentCalibration = calibrationRef.current;
        const currentPolicy = policyRef.current;
        if (
          !shouldRestoreLucidNightSignalPlan(restored, currentPolicy) ||
          isStaleRestoredPlan(restored, currentCalibration)
        ) {
          try {
            await cancelLucidNightCues();
          } catch {
            if (!active || generation !== nightGenerationRef.current) return;
            setPlan(restored);
            setRemainingSeconds(
              Math.max(0, Math.ceil((restored.timerEndsAt - Date.now()) / 1000))
            );
            setError('notification_cancel_failed');
            await stopPlayback();
            return;
          }
          if (!active || generation !== nightGenerationRef.current) return;
          setPlan(null);
          setRemainingSeconds(0);
          setError(currentPlanBlockReason(currentPolicy, currentCalibration) ?? 'no_safe_signals');
          return;
        }
        setPlan(restored);
        setRemainingSeconds(
          Math.max(0, Math.ceil((restored.timerEndsAt - Date.now()) / 1000))
        );
      })
      .catch((cause: unknown) => {
        if (active && generation === nightGenerationRef.current) {
          setError(cause instanceof Error ? cause.message : 'notification_restore_failed');
        }
      });
    return () => {
      active = false;
    };
  }, [setRemainingSeconds, stopPlayback]);

  useEffect(() => {
    if (!plan) return;
    if (error === 'notification_cancel_failed') return;
    const blockReason = currentPlanBlockReason(params.policy, calibration);
    if (!blockReason && !isStaleRestoredPlan(plan, calibration)) return;
    void stopNight(blockReason ?? 'no_safe_signals');
  }, [calibration, error, plan, params.policy, stopNight]);

  const scheduleKeyRef = useRef(params.scheduleKey);
  useEffect(() => {
    if (scheduleKeyRef.current === params.scheduleKey) return;
    scheduleKeyRef.current = params.scheduleKey;
    // Also without a plan: a start still in progress used the previous hours.
    void stopNight(plan ? 'schedule_changed' : null);
  }, [params.scheduleKey, plan, stopNight]);

  useEffect(() => {
    if (!plan) return;
    const tick = () => {
      const seconds = Math.max(
        0,
        Math.ceil((plan.timerEndsAt - Date.now()) / 1000)
      );
      setRemainingSeconds(seconds);
      if (seconds === 0) void stopNight();
    };
    tick();
    const interval = setInterval(tick, TICK_MS);
    return () => clearInterval(interval);
  }, [plan, setRemainingSeconds, stopNight]);

  return useMemo(
    () => ({
      error,
      isLoaded,
      isPlaying,
      isScheduling,
      plan,
      preview,
      remaining,
      startNight,
      stopNight,
    }),
    [
      error,
      isLoaded,
      isPlaying,
      isScheduling,
      plan,
      preview,
      remaining,
      startNight,
      stopNight,
    ]
  );
}
