/**
 * Bedtime pairing of the night cue with a lucid state of mind, after the home protocol
 * of Konkoly et al. (2024): a few presentations with guidance, then the sound alone at
 * uneven intervals while the person rests, asleep or not.
 */
export const LUCID_SIGNAL_TRAINING_LENGTHS = ['full', 'short'] as const;
export type LucidSignalTrainingLength = (typeof LUCID_SIGNAL_TRAINING_LENGTHS)[number];

const SETTLE_MS = 5_000;
/** Time to read one instruction, then the 45-second pause of the protocol. */
const GUIDED_MS = 60_000;
export const LUCID_SIGNAL_TRAINING_GUIDED_STEPS = 4;
/** Rest after each unguided sound, in seconds. */
const REST_SECONDS = [45, 70, 55, 65, 70, 80, 65, 60, 75, 75, 90, 120] as const;
const SHORT_REST_COUNT = 4;

export type LucidSignalTrainingCue = {
  atMs: number;
  /** Instruction shown with this sound; `recap` sums them up once they are known. */
  guidance: number | 'recap' | null;
};

export type LucidSignalTrainingPlan = {
  cues: readonly LucidSignalTrainingCue[];
  durationMs: number;
};

export type LucidSignalTrainingMoment =
  | { phase: 'settle' }
  | { phase: 'guided'; guidance: number | 'recap' }
  | { phase: 'rest' }
  | { phase: 'done' };

export function createLucidSignalTrainingPlan(input: {
  length: LucidSignalTrainingLength;
  practicedBefore: boolean;
}): LucidSignalTrainingPlan {
  const cues: LucidSignalTrainingCue[] = [];
  let atMs = SETTLE_MS;
  const guided = input.practicedBefore
    ? (['recap'] as const)
    : Array.from({ length: LUCID_SIGNAL_TRAINING_GUIDED_STEPS }, (_, step) => step);
  for (const guidance of guided) {
    cues.push({ atMs, guidance });
    atMs += GUIDED_MS;
  }
  const rests = input.length === 'full' ? REST_SECONDS : REST_SECONDS.slice(0, SHORT_REST_COUNT);
  for (const seconds of rests) {
    cues.push({ atMs, guidance: null });
    atMs += seconds * 1_000;
  }
  return { cues, durationMs: atMs };
}

/** Index of the latest cue reached, or -1. A late timer therefore never plays a burst. */
export function latestLucidSignalTrainingCue(
  plan: LucidSignalTrainingPlan,
  elapsedMs: number
): number {
  let latest = -1;
  plan.cues.forEach((cue, index) => {
    if (elapsedMs >= cue.atMs) latest = index;
  });
  return latest;
}

export function resolveLucidSignalTrainingMoment(
  plan: LucidSignalTrainingPlan,
  elapsedMs: number
): LucidSignalTrainingMoment {
  if (elapsedMs >= plan.durationMs) return { phase: 'done' };
  const cue = plan.cues[latestLucidSignalTrainingCue(plan, elapsedMs)];
  if (!cue) return { phase: 'settle' };
  return cue.guidance === null ? { phase: 'rest' } : { phase: 'guided', guidance: cue.guidance };
}
