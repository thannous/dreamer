import type { LucidSleepSchedule } from '@/apps/lucid/core/lib/model';
import {
  countLucidHeardWokeCues,
  minutesUntilLucidClock,
} from '@/apps/lucid/core/lib/personalization';
import {
  canUseLucidNightSignals,
  isLucidNightSignalIntensityReduced,
  type LucidSafetyPolicy,
} from '@/apps/lucid/core/lib/safety';

export const MAX_LUCID_NIGHT_VOLUME = 0.3;
export const MAX_LUCID_PREVIEW_VOLUME = 0.3;
/** Top of the `very_low` band — reduced-intensity night signals stay here. */
export const MAX_LUCID_REDUCED_NIGHT_VOLUME = 0.15;
/** Real WAV length. Preview and night use this exact short cue; never a 7s promise. */
export const LUCID_TLR_CUE_DURATION_MS = 1_200;
export const MAX_LUCID_PREVIEW_DURATION_MS = LUCID_TLR_CUE_DURATION_MS;
export const MAX_LUCID_CUE_DURATION_MS = LUCID_TLR_CUE_DURATION_MS;
const MIN_LUCID_FIRST_CUE_DELAY_MINUTES = 90;
export const MIN_LUCID_FIRST_CUE_DELAY_MS = MIN_LUCID_FIRST_CUE_DELAY_MINUTES * 60 * 1000;
export const MIN_LUCID_CUE_GAP_MS = 45 * 60 * 1000;
export const LUCID_QUIET_BEFORE_TIMER_END_MS = 30 * 60 * 1000;
export const MAX_LUCID_NIGHT_CUES = 4;
export const MIN_LUCID_TIMER_MINUTES = 120;
/** Cues count back from the wake time, so a night may be prepared the day before (25 h with DST). */
export const MAX_LUCID_TIMER_MINUTES = 1_500;
/** The last cue leaves room to fall back asleep before the night window ends. */
export const LUCID_LAST_CUE_BEFORE_TIMER_END_MINUTES = 45;
export const LUCID_NIGHT_CUE_SPACING_MINUTES = 60;
export const LUCID_REDUCED_NIGHT_CUE_SPACING_MINUTES = 90;
const LUCID_REDUCED_NIGHT_CUES = 2;

export const LUCID_NIGHT_SOUND_IDS = ['chime', 'rain', 'ocean', 'brown-noise'] as const;
export type LucidNightSoundId = (typeof LUCID_NIGHT_SOUND_IDS)[number];
/**
 * The one sound used for preview, bedtime training and night cues. It matches no
 * ambience and no ritual transition, so it can be learned as a signal. The other
 * ids stay readable: a cue scheduled by an earlier version must still be restored
 * or cancelled.
 */
export const LUCID_TLR_SOUND_ID = 'chime' satisfies LucidNightSoundId;

export const LUCID_NIGHT_VOLUME_BANDS = ['very_low', 'low', 'gentle'] as const;
export type LucidNightVolumeBand = (typeof LUCID_NIGHT_VOLUME_BANDS)[number];

export const LUCID_NIGHT_SOUND_FILES: Readonly<
  Record<LucidNightSoundId, Readonly<Record<LucidNightVolumeBand, string>>>
> = {
  chime: {
    very_low: 'lucid_cue_chime_very_low.wav',
    low: 'lucid_cue_chime_low.wav',
    gentle: 'lucid_cue_chime.wav',
  },
  rain: {
    very_low: 'lucid_cue_rain_very_low.wav',
    low: 'lucid_cue_rain_low.wav',
    gentle: 'lucid_cue_rain.wav',
  },
  ocean: {
    very_low: 'lucid_cue_ocean_very_low.wav',
    low: 'lucid_cue_ocean_low.wav',
    gentle: 'lucid_cue_ocean.wav',
  },
  'brown-noise': {
    very_low: 'lucid_cue_brown_noise_very_low.wav',
    low: 'lucid_cue_brown_noise_low.wav',
    gentle: 'lucid_cue_brown_noise.wav',
  },
};

export const LUCID_AUDIO_SAFETY_RULES = [
  'low_volume',
  'speaker_only',
  'stop_if_sleep_disrupted',
  'no_medical_claim',
] as const;

export type LucidAudioSafetyRule =
  (typeof LUCID_AUDIO_SAFETY_RULES)[number];

export type LucidAudioSafety = {
  acknowledged: boolean;
  playbackRoute: 'speaker' | 'headphones' | 'unknown';
  sleepIsFragile: boolean;
  hearingConcern: boolean;
};

export type LucidAudioBlockReason =
  | 'disabled'
  | 'safety_not_acknowledged'
  | 'unsafe_route'
  | 'fragile_sleep'
  | 'hearing_concern'
  | 'recovery_requested'
  | 'night_signals_blocked'
  | 'invalid_deadline'
  | 'invalid_timer'
  | 'invalid_volume'
  | 'invalid_duration'
  | 'no_safe_signals';

export type LucidAudioBlocked = {
  status: 'blocked';
  reason: LucidAudioBlockReason;
};

export type LucidPreviewPlan = {
  startsAt: number;
  stopAt: number;
  volume: number;
  volumeBand: LucidNightVolumeBand;
  soundId: LucidNightSoundId;
  soundFile: string;
  safetyRules: readonly LucidAudioSafetyRule[];
};

export type LucidPreviewPlanResult =
  | LucidAudioBlocked
  | { status: 'ready'; plan: LucidPreviewPlan };

export type LucidNightCueRejectionReason =
  | 'invalid_offset'
  | 'too_early'
  | 'too_late'
  | 'too_close'
  | 'limit_reached';

export type LucidNightCueRejection = {
  requestedIndex: number;
  reason: LucidNightCueRejectionReason;
};

export type LucidNightCue = {
  id: string;
  requestedIndex: number;
  startsAt: number;
  stopAt: number;
};

export type LucidNightSignalPlan = {
  sessionId: string;
  sessionStartAt: number;
  timerEndsAt: number;
  volume: number;
  volumeBand: LucidNightVolumeBand;
  soundId: LucidNightSoundId;
  soundFile: string;
  cues: readonly LucidNightCue[];
  rejectedCues: readonly LucidNightCueRejection[];
  safetyRules: readonly LucidAudioSafetyRule[];
};

export type LucidNightSignalPlanResult =
  | LucidAudioBlocked
  | { status: 'ready'; plan: LucidNightSignalPlan };

export type LucidHeardWokeObservation = {
  cueOutcome?: string | null;
};

export type LucidPreviewRequest = {
  nowAt: number;
  requestedVolume: number;
  requestedDurationMs?: number;
  soundId: LucidNightSoundId;
  safety: LucidAudioSafety;
  policy: LucidSafetyPolicy;
  heardWokeCount?: number;
  experiments?: readonly LucidHeardWokeObservation[] | null;
};

export type LucidNightSignalRequest = {
  enabled: boolean;
  sessionStartAt: number;
  timerMinutes: number;
  /** Earliest generated cue; ignored when `cueOffsetsMinutes` is given. */
  firstCueMinutes?: number;
  cueOffsetsMinutes?: readonly number[];
  requestedVolume: number;
  requestedCueDurationMs?: number;
  soundId: LucidNightSoundId;
  safety: LucidAudioSafety;
  policy: LucidSafetyPolicy;
  heardWokeCount?: number;
  experiments?: readonly LucidHeardWokeObservation[] | null;
};

export type LucidNightCueCalibration = {
  status: 'normal' | 'reduced' | 'suspended';
  heardWokeCount: number;
  volume: number;
  maxCues: number;
  cueDurationMs: number;
};

export type LucidNightSignalState =
  | {
      status: 'due';
      cue: LucidNightCue;
      expiredCueIds: readonly string[];
    }
  | {
      status: 'waiting';
      nextAt: number;
      expiredCueIds: readonly string[];
    }
  | {
      status: 'complete';
      reason: 'timer_elapsed' | 'all_cues_handled';
      expiredCueIds: readonly string[];
    };

function getSafetyBlockReason(
  safety: LucidAudioSafety
): LucidAudioBlockReason | null {
  if (!safety.acknowledged) return 'safety_not_acknowledged';
  if (safety.playbackRoute !== 'speaker') return 'unsafe_route';
  if (safety.sleepIsFragile) return 'fragile_sleep';
  if (safety.hearingConcern) return 'hearing_concern';
  return null;
}

function getPolicyNightSignalBlockReason(
  policy: LucidSafetyPolicy | null | undefined
): LucidAudioBlockReason | null {
  if (policy == null || typeof policy !== 'object') return 'night_signals_blocked';
  if (policy.allowNightSignals) return null;
  if (policy.reasons.includes('audio_not_consented')) return 'safety_not_acknowledged';
  if (policy.reasons.includes('hearing_concern')) return 'hearing_concern';
  if (policy.reasons.includes('fragile_sleep')) return 'fragile_sleep';
  if (policy.reasons.includes('recovery_requested')) return 'recovery_requested';
  return 'night_signals_blocked';
}

function isFiniteDeadline(value: number): boolean {
  return Number.isFinite(value) && Number.isSafeInteger(value) && value >= 0;
}

function clampPositive(value: number, maximum: number): number | null {
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.min(value, maximum);
}

function exactPositiveDuration(value: number, expected: number): number | null {
  if (!Number.isFinite(value) || value !== expected) return null;
  return expected;
}

function resolvePlanVolume(
  requestedVolume: number,
  absoluteMax: number,
  policy: LucidSafetyPolicy
): number | null {
  const cap = isLucidNightSignalIntensityReduced(policy)
    ? Math.min(absoluteMax, MAX_LUCID_REDUCED_NIGHT_VOLUME)
    : absoluteMax;
  return clampPositive(requestedVolume, cap);
}

export function shouldRestoreLucidNightSignalPlan(
  plan: LucidNightSignalPlan,
  policy: LucidSafetyPolicy
): boolean {
  if (!canUseLucidNightSignals(policy)) return false;
  if (isLucidNightSignalIntensityReduced(policy) && plan.volume > MAX_LUCID_REDUCED_NIGHT_VOLUME) {
    return false;
  }
  return true;
}

function countHeardWoke(value: unknown): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.floor(Number(value)));
}

export function countLucidHeardWokeExperiments(
  experiments: readonly { cueOutcome?: string | null; occurredAt?: number; id?: string }[] | null | undefined
): number {
  return countLucidHeardWokeCues(
    (experiments ?? []).map((experiment, index) => ({
      id: experiment.id ?? `heard-woke-${index}`,
      occurredAt:
        typeof experiment.occurredAt === 'number' && Number.isFinite(experiment.occurredAt)
          ? experiment.occurredAt
          : index + 1,
      cueOutcome: experiment?.cueOutcome === 'heard_woke' ? 'heard_woke' : undefined,
    }))
  );
}

/**
 * Counts back from the end of the night window, because REM periods get longer
 * toward the morning. This is a clock estimate, never a detected sleep phase.
 */
export function getLucidNightCueOffsets(
  timerMinutes: number,
  maxCues: number,
  firstCueMinutes: number = MIN_LUCID_FIRST_CUE_DELAY_MINUTES
): number[] {
  const spacing =
    maxCues > LUCID_REDUCED_NIGHT_CUES
      ? LUCID_NIGHT_CUE_SPACING_MINUTES
      : LUCID_REDUCED_NIGHT_CUE_SPACING_MINUTES;
  const earliest = Math.max(firstCueMinutes, MIN_LUCID_FIRST_CUE_DELAY_MINUTES);
  const offsets: number[] = [];
  for (
    let offset = timerMinutes - LUCID_LAST_CUE_BEFORE_TIMER_END_MINUTES;
    offset >= earliest && offsets.length < maxCues;
    offset -= spacing
  ) {
    offsets.unshift(offset);
  }
  return offsets;
}

export type LucidNightTimerChoice = 'wake' | number;
export type LucidNightWindow = {
  timerMinutes: number;
  /** Earliest cue after the start; a night prepared early also waits for bedtime. */
  firstCueMinutes: number;
};

/**
 * The night window, counted from `now`. It stops at the usual wake time, even when a
 * longer duration was picked, so no cue follows the alarm. An explicit duration that
 * leaves no room in the usual night is taken as it is for a late night or for a nap that
 * ends before bedtime. Otherwise there is no window: its cues would fall in the first
 * ninety minutes of sleep.
 */
export function resolveLucidNightWindow(
  choice: LucidNightTimerChoice,
  now: number,
  schedule: LucidSleepSchedule
): LucidNightWindow | null {
  const untilWake = minutesUntilLucidClock(now, schedule.wakeTime, schedule.timeZone);
  const untilBedtime = minutesUntilLucidClock(now, schedule.bedtime, schedule.timeZone);
  const window = {
    timerMinutes: choice === 'wake' ? untilWake : Math.min(choice, untilWake),
    firstCueMinutes:
      (untilBedtime < untilWake ? untilBedtime : 0) + MIN_LUCID_FIRST_CUE_DELAY_MINUTES,
  };
  if (getLucidNightCueOffsets(window.timerMinutes, 1, window.firstCueMinutes).length > 0) return window;
  const isLateNight = untilWake <= untilBedtime;
  return choice !== 'wake' && (isLateNight || choice <= untilBedtime)
    ? { timerMinutes: choice, firstCueMinutes: MIN_LUCID_FIRST_CUE_DELAY_MINUTES }
    : null;
}

export function resolveLucidNightCueCalibration(input: {
  requestedVolume: number;
  policy: LucidSafetyPolicy;
  heardWokeCount?: number;
  experiments?: readonly { cueOutcome?: string | null }[] | null;
}): LucidNightCueCalibration {
  const heardWokeCount = countHeardWoke(
    input.heardWokeCount ?? countLucidHeardWokeExperiments(input.experiments)
  );
  if (heardWokeCount >= 2) {
    return {
      status: 'suspended',
      heardWokeCount,
      volume: 0,
      maxCues: 0,
      cueDurationMs: LUCID_TLR_CUE_DURATION_MS,
    };
  }

  const reducedByWake = heardWokeCount === 1;
  const reducedByPolicy = isLucidNightSignalIntensityReduced(input.policy);
  const reduced = reducedByWake || reducedByPolicy;
  const volumeCap = reduced
    ? Math.min(MAX_LUCID_NIGHT_VOLUME, MAX_LUCID_REDUCED_NIGHT_VOLUME)
    : MAX_LUCID_NIGHT_VOLUME;
  const volume = clampPositive(input.requestedVolume, volumeCap) ?? 0;
  return {
    status: reduced ? 'reduced' : 'normal',
    heardWokeCount,
    volume,
    maxCues: reduced ? LUCID_REDUCED_NIGHT_CUES : MAX_LUCID_NIGHT_CUES,
    cueDurationMs: LUCID_TLR_CUE_DURATION_MS,
  };
}

export function isLucidNightSoundId(value: unknown): value is LucidNightSoundId {
  return LUCID_NIGHT_SOUND_IDS.includes(value as LucidNightSoundId);
}

export function getLucidNightVolumeBand(volume: number): LucidNightVolumeBand {
  if (volume <= 0.15) return 'very_low';
  if (volume <= 0.25) return 'low';
  return 'gentle';
}

export function getLucidNightSoundFile(
  soundId: LucidNightSoundId,
  volume: number
): string {
  return LUCID_NIGHT_SOUND_FILES[soundId][getLucidNightVolumeBand(volume)];
}

export function createLucidPreviewPlan(
  request: LucidPreviewRequest
): LucidPreviewPlanResult {
  const safetyBlock = getSafetyBlockReason(request.safety);
  if (safetyBlock) return { status: 'blocked', reason: safetyBlock };
  const policyBlock = getPolicyNightSignalBlockReason(request.policy);
  if (policyBlock) return { status: 'blocked', reason: policyBlock };
  if (!isFiniteDeadline(request.nowAt)) {
    return { status: 'blocked', reason: 'invalid_deadline' };
  }
  const heardWokeCount = countHeardWoke(
    request.heardWokeCount ?? countLucidHeardWokeExperiments(request.experiments)
  );
  if (heardWokeCount >= 2) {
    return { status: 'blocked', reason: 'no_safe_signals' };
  }
  const calibration = resolveLucidNightCueCalibration({
    requestedVolume: request.requestedVolume,
    policy: request.policy,
    heardWokeCount,
  });
  const volume = resolvePlanVolume(
    request.requestedVolume,
    heardWokeCount === 1 || calibration.status === 'reduced'
      ? Math.min(MAX_LUCID_PREVIEW_VOLUME, MAX_LUCID_REDUCED_NIGHT_VOLUME)
      : MAX_LUCID_PREVIEW_VOLUME,
    request.policy
  );
  if (volume === null) return { status: 'blocked', reason: 'invalid_volume' };
  const duration = exactPositiveDuration(
    request.requestedDurationMs ?? LUCID_TLR_CUE_DURATION_MS,
    LUCID_TLR_CUE_DURATION_MS
  );
  if (duration === null) return { status: 'blocked', reason: 'invalid_duration' };
  if (!isLucidNightSoundId(request.soundId)) {
    return { status: 'blocked', reason: 'no_safe_signals' };
  }
  const volumeBand = getLucidNightVolumeBand(volume);

  const stopAt = request.nowAt + duration;
  if (!isFiniteDeadline(stopAt)) {
    return { status: 'blocked', reason: 'invalid_deadline' };
  }
  return {
    status: 'ready',
    plan: {
      startsAt: request.nowAt,
      stopAt,
      volume,
      volumeBand,
      soundId: request.soundId,
      soundFile: LUCID_NIGHT_SOUND_FILES[request.soundId][volumeBand],
      safetyRules: LUCID_AUDIO_SAFETY_RULES,
    },
  };
}

function rejectCue(
  rejectedCues: LucidNightCueRejection[],
  requestedIndex: number,
  reason: LucidNightCueRejectionReason
): void {
  rejectedCues.push({ requestedIndex, reason });
}

export function createLucidNightSignalPlan(
  request: LucidNightSignalRequest
): LucidNightSignalPlanResult {
  if (!request.enabled) return { status: 'blocked', reason: 'disabled' };
  const safetyBlock = getSafetyBlockReason(request.safety);
  if (safetyBlock) return { status: 'blocked', reason: safetyBlock };
  const policyBlock = getPolicyNightSignalBlockReason(request.policy);
  if (policyBlock) return { status: 'blocked', reason: policyBlock };
  if (!isFiniteDeadline(request.sessionStartAt)) {
    return { status: 'blocked', reason: 'invalid_deadline' };
  }
  if (
    !Number.isInteger(request.timerMinutes) ||
    request.timerMinutes < MIN_LUCID_TIMER_MINUTES ||
    request.timerMinutes > MAX_LUCID_TIMER_MINUTES
  ) {
    return { status: 'blocked', reason: 'invalid_timer' };
  }

  const calibration = resolveLucidNightCueCalibration({
    requestedVolume: request.requestedVolume,
    policy: request.policy,
    heardWokeCount: request.heardWokeCount,
    experiments: request.experiments,
  });
  if (calibration.status === 'suspended') {
    return { status: 'blocked', reason: 'no_safe_signals' };
  }
  const volume = clampPositive(calibration.volume, MAX_LUCID_NIGHT_VOLUME);
  if (volume === null) return { status: 'blocked', reason: 'invalid_volume' };
  const cueDuration = exactPositiveDuration(
    request.requestedCueDurationMs ?? calibration.cueDurationMs,
    LUCID_TLR_CUE_DURATION_MS
  );
  if (cueDuration === null) return { status: 'blocked', reason: 'invalid_duration' };
  if (!isLucidNightSoundId(request.soundId)) {
    return { status: 'blocked', reason: 'no_safe_signals' };
  }
  const volumeBand = getLucidNightVolumeBand(volume);

  const timerEndsAt = request.sessionStartAt + request.timerMinutes * 60 * 1000;
  if (!isFiniteDeadline(timerEndsAt)) {
    return { status: 'blocked', reason: 'invalid_deadline' };
  }

  const requestedOffsets =
    request.cueOffsetsMinutes ??
    getLucidNightCueOffsets(request.timerMinutes, calibration.maxCues, request.firstCueMinutes);
  const requestedCues = requestedOffsets
    .map((offsetMinutes, requestedIndex) => ({ offsetMinutes, requestedIndex }))
    .sort((left, right) => {
      if (!Number.isFinite(left.offsetMinutes)) return 1;
      if (!Number.isFinite(right.offsetMinutes)) return -1;
      return left.offsetMinutes - right.offsetMinutes || left.requestedIndex - right.requestedIndex;
    });
  const cues: LucidNightCue[] = [];
  const rejectedCues: LucidNightCueRejection[] = [];
  let previousStartAt: number | null = null;
  const sessionId = `lucid-night-${request.sessionStartAt}`;

  for (const requestedCue of requestedCues) {
    if (
      !Number.isFinite(requestedCue.offsetMinutes) ||
      requestedCue.offsetMinutes < 0
    ) {
      rejectCue(rejectedCues, requestedCue.requestedIndex, 'invalid_offset');
      continue;
    }
    const startsAt =
      request.sessionStartAt + requestedCue.offsetMinutes * 60 * 1000;
    const stopAt = startsAt + cueDuration;
    if (!isFiniteDeadline(startsAt) || !isFiniteDeadline(stopAt)) {
      rejectCue(rejectedCues, requestedCue.requestedIndex, 'invalid_offset');
      continue;
    }
    if (startsAt - request.sessionStartAt < MIN_LUCID_FIRST_CUE_DELAY_MS) {
      rejectCue(rejectedCues, requestedCue.requestedIndex, 'too_early');
      continue;
    }
    if (stopAt > timerEndsAt - LUCID_QUIET_BEFORE_TIMER_END_MS) {
      rejectCue(rejectedCues, requestedCue.requestedIndex, 'too_late');
      continue;
    }
    if (previousStartAt !== null && startsAt - previousStartAt < MIN_LUCID_CUE_GAP_MS) {
      rejectCue(rejectedCues, requestedCue.requestedIndex, 'too_close');
      continue;
    }
    if (cues.length >= calibration.maxCues) {
      rejectCue(rejectedCues, requestedCue.requestedIndex, 'limit_reached');
      continue;
    }

    cues.push({
      id: `${sessionId}:cue:${requestedCue.requestedIndex + 1}`,
      requestedIndex: requestedCue.requestedIndex,
      startsAt,
      stopAt,
    });
    previousStartAt = startsAt;
  }

  rejectedCues.sort((left, right) => left.requestedIndex - right.requestedIndex);
  if (cues.length === 0) {
    return { status: 'blocked', reason: 'no_safe_signals' };
  }
  return {
    status: 'ready',
    plan: {
      sessionId,
      sessionStartAt: request.sessionStartAt,
      timerEndsAt,
      volume,
      volumeBand,
      soundId: request.soundId,
      soundFile: LUCID_NIGHT_SOUND_FILES[request.soundId][volumeBand],
      cues,
      rejectedCues,
      safetyRules: LUCID_AUDIO_SAFETY_RULES,
    },
  };
}

export function resolveLucidNightSignalState(
  plan: LucidNightSignalPlan,
  nowAt: number,
  completedCueIds: readonly string[] = []
): LucidNightSignalState {
  const completed = new Set(completedCueIds);
  const expiredCueIds: string[] = [];

  for (const cue of plan.cues) {
    if (completed.has(cue.id)) continue;
    if (nowAt >= cue.stopAt) {
      expiredCueIds.push(cue.id);
      continue;
    }
    if (nowAt >= cue.startsAt) {
      return { status: 'due', cue, expiredCueIds };
    }
    return { status: 'waiting', nextAt: cue.startsAt, expiredCueIds };
  }

  return {
    status: 'complete',
    reason: nowAt >= plan.timerEndsAt ? 'timer_elapsed' : 'all_cues_handled',
    expiredCueIds,
  };
}
