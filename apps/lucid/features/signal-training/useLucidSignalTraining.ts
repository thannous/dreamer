import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { useLucidCuePlayer } from '@/apps/lucid/core/hooks/useLucidCuePlayer';
import {
  createLucidPreviewPlan,
  getLucidNightSoundFile,
  LUCID_TLR_SOUND_ID,
  resolveLucidNightCueCalibration,
  type LucidAudioSafety,
  type LucidHeardWokeObservation,
} from '@/apps/lucid/core/lib/audio';
import type { LucidSafetyPolicy } from '@/apps/lucid/core/lib/safety';
import {
  latestLucidSignalTrainingCue,
  resolveLucidSignalTrainingMoment,
  type LucidSignalTrainingMoment,
  type LucidSignalTrainingPlan,
} from '@/apps/lucid/features/signal-training/model';

const TICK_MS = 500;
const KEEP_AWAKE_TAG = 'lucid-signal-training';

export type LucidSignalTrainingStatus = 'idle' | 'running' | 'paused' | 'done';

/**
 * Runs one training in the foreground. The screen is kept awake because timers stop
 * with the app; leaving or locking pauses instead of skipping sounds.
 */
export function useLucidSignalTraining(params: {
  volume: number;
  safety: LucidAudioSafety;
  policy: LucidSafetyPolicy;
  experiments: readonly LucidHeardWokeObservation[];
  onComplete: () => void;
}) {
  const { experiments, onComplete, policy, safety, volume } = params;
  const calibration = useMemo(
    () => resolveLucidNightCueCalibration({ requestedVolume: volume, policy, experiments }),
    [experiments, policy, volume]
  );
  const { isLoaded, play, stop: stopSound } = useLucidCuePlayer(
    getLucidNightSoundFile(LUCID_TLR_SOUND_ID, calibration.volume || volume)
  );
  const [status, setStatus] = useState<LucidSignalTrainingStatus>('idle');
  const [moment, setMoment] = useState<LucidSignalTrainingMoment>({ phase: 'settle' });
  const [failed, setFailed] = useState(false);
  const planRef = useRef<LucidSignalTrainingPlan | null>(null);
  const elapsedRef = useRef(0);
  const resumedAtRef = useRef(0);
  const playedRef = useRef(-1);
  const runRef = useRef(0);

  const pause = useCallback(() => {
    void stopSound();
    setStatus((current) => (current === 'running' ? 'paused' : current));
  }, [stopSound]);

  const start = useCallback((plan: LucidSignalTrainingPlan) => {
    runRef.current += 1;
    planRef.current = plan;
    elapsedRef.current = 0;
    playedRef.current = -1;
    setFailed(false);
    setMoment({ phase: 'settle' });
    setStatus('running');
  }, []);

  const resume = useCallback(() => {
    setFailed(false);
    setStatus((current) => (current === 'paused' ? 'running' : current));
  }, []);

  const stop = useCallback(() => {
    void stopSound();
    runRef.current += 1;
    planRef.current = null;
    setStatus('idle');
  }, [stopSound]);

  const playCue = useCallback(async (cue: number) => {
    const run = runRef.current;
    // Checked again at every sound: a concern saved meanwhile stops the training.
    const result = createLucidPreviewPlan({
      nowAt: Date.now(),
      requestedVolume: volume,
      soundId: LUCID_TLR_SOUND_ID,
      safety,
      policy,
      experiments,
    });
    const outcome =
      result.status === 'ready'
        ? await play(result.plan.soundFile, result.plan.stopAt - result.plan.startsAt).then(
            (sounded) => (sounded ? 'heard' : 'cancelled'),
            () => 'failed'
          )
        : 'failed';
    // A late answer from a training already stopped must not touch the next one.
    if (outcome === 'heard' || run !== runRef.current) return;
    // Resuming plays this sound again.
    if (playedRef.current === cue) playedRef.current = cue - 1;
    if (outcome === 'cancelled') return;
    setFailed(true);
    pause();
  }, [experiments, pause, play, policy, safety, volume]);

  const handlersRef = useRef({ onComplete, playCue });
  useEffect(() => {
    handlersRef.current = { onComplete, playCue };
  }, [onComplete, playCue]);

  useEffect(() => {
    const plan = planRef.current;
    if (status !== 'running' || !plan) return;
    resumedAtRef.current = Date.now();
    const base = elapsedRef.current;
    const tick = () => {
      const elapsed = base + Math.max(0, Date.now() - resumedAtRef.current);
      elapsedRef.current = elapsed;
      const next = resolveLucidSignalTrainingMoment(plan, elapsed);
      setMoment((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
      if (next.phase === 'done') {
        setStatus('done');
        handlersRef.current.onComplete();
        return;
      }
      const latest = latestLucidSignalTrainingCue(plan, elapsed);
      if (latest > playedRef.current) {
        playedRef.current = latest;
        void handlersRef.current.playCue(latest);
      }
    };
    tick();
    const interval = setInterval(tick, TICK_MS);
    return () => clearInterval(interval);
  }, [status]);

  useEffect(() => {
    if (status !== 'running') return;
    // Best effort: without it the phone may lock, which only pauses the training.
    void activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => undefined);
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'background') pause();
    });
    return () => {
      subscription.remove();
      void Promise.resolve(deactivateKeepAwake(KEEP_AWAKE_TAG)).catch(() => undefined);
    };
  }, [pause, status]);

  return { failed, isLoaded, moment, pause, resume, start, status, stop };
}
