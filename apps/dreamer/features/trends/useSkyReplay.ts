import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { SkyReplayPlan } from '@/apps/dreamer/features/trends/sky';

/** At most eight light taps a second: past that, haptics blur into a buzz. */
export const REPLAY_HAPTIC_GAP_MS = 125;
/** The last star's flash is seen before the threads draw and today's place returns. */
export const REPLAY_SETTLE_MS = 300;

type Run = { plan: SkyReplayPlan; step: number };

export type SkyReplay = {
  playing: boolean;
  /** Stars lit, oldest first, while playing. */
  shown: number;
  /** Nights of the rail reached, oldest first, while playing. */
  nights: number;
  /** The step the replay is on, -1 on the cleared sky: a new one flashes its newest star. */
  step: number;
  /** The last replay was cut short: the sky comes back drawn at once, without its threads' draw. */
  cut: boolean;
  start: () => void;
  stop: () => void;
};

/**
 * Plays a replay plan on a timer chain, one step at a time. It ends by itself after the
 * last step, with a success haptic; `stop` or `active` turning false (the sky out of
 * sight) ends it at once, and so does a new plan (another period). Nothing outlives the
 * hook: its timer is cleared on every step and on unmount.
 */
export function useSkyReplay(plan: SkyReplayPlan, { active, haptics }: { active: boolean; haptics: boolean }): SkyReplay {
  const [run, setRun] = useState<Run | null>(null);
  const [cut, setCut] = useState(false);
  if (run && (!active || run.plan !== plan)) {
    setRun(null);
    // Another period draws its own sky as usual; the same sky gone from sight comes back whole.
    setCut(run.plan === plan);
  }
  const startedAt = useRef(0);
  const lastHaptic = useRef(Number.NEGATIVE_INFINITY);
  const running = useRef(false);
  useLayoutEffect(() => {
    running.current = run !== null;
  });

  const start = useCallback(() => {
    if (plan.steps.length === 0) return;
    startedAt.current = Date.now();
    lastHaptic.current = Number.NEGATIVE_INFINITY;
    setCut(false);
    setRun({ plan, step: -1 });
  }, [plan]);
  const stop = useCallback(() => {
    if (!running.current) return;
    running.current = false;
    setRun(null);
    setCut(true);
  }, []);

  useEffect(() => {
    if (!run) return;
    const next = run.step + 1;
    const elapsed = Date.now() - startedAt.current;
    if (next < run.plan.steps.length) {
      const timer = setTimeout(() => {
        const now = Date.now();
        if (haptics && now - lastHaptic.current >= REPLAY_HAPTIC_GAP_MS) {
          lastHaptic.current = now;
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        }
        setRun({ plan: run.plan, step: next });
      }, Math.max(0, run.plan.steps[next].at - elapsed));
      return () => clearTimeout(timer);
    }
    const timer = setTimeout(() => {
      if (haptics) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      running.current = false;
      setRun(null);
    }, REPLAY_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [haptics, run]);

  const current = run && run.step >= 0 ? run.plan.steps[run.step] : null;
  return {
    playing: run !== null,
    shown: current?.shown ?? 0,
    nights: current?.nights ?? 0,
    step: run?.step ?? -1,
    cut,
    start,
    stop,
  };
}
