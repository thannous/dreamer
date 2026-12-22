import {
  createLucidNightSignalPlan,
  createLucidPreviewPlan,
  getLucidNightCueOffsets,
  getLucidNightSoundFile,
  getLucidNightVolumeBand,
  LUCID_NIGHT_SOUND_IDS,
  LUCID_TLR_CUE_DURATION_MS,
  LUCID_TLR_SOUND_ID,
  MAX_LUCID_CUE_DURATION_MS,
  MAX_LUCID_NIGHT_VOLUME,
  MAX_LUCID_PREVIEW_DURATION_MS,
  MAX_LUCID_PREVIEW_VOLUME,
  MAX_LUCID_REDUCED_NIGHT_VOLUME,
  resolveLucidNightCueCalibration,
  resolveLucidNightSignalState,
  resolveLucidNightWindow,
  shouldRestoreLucidNightSignalPlan,
  type LucidAudioSafety,
  type LucidNightSignalRequest,
  type LucidPreviewRequest,
} from '@/apps/lucid/core/lib/audio';
import { evaluateLucidSafetyPolicy, type LucidSafetyFacts } from '@/apps/lucid/core/lib/safety';

const MINUTE = 60 * 1000;
const START = 1_700_000_000_000;
const safeAudio: LucidAudioSafety = {
  acknowledged: true,
  playbackRoute: 'speaker',
  sleepIsFragile: false,
  hearingConcern: false,
};

function policyFrom(overrides: Partial<LucidSafetyFacts> = {}) {
  return evaluateLucidSafetyPolicy({
    recoveryRequested: false,
    recentSleepDegraded: false,
    sleepIsFragile: false,
    hearingConcern: false,
    audioConsented: true,
    ...overrides,
  });
}

function reducedAllowingPolicy() {
  return {
    ...policyFrom(),
    mode: 'reducedIntensity' as const,
    allowWbtb: false,
    allowNightSignals: true,
    nightSignalIntensity: 'reduced' as const,
    reasons: ['repeated_signal_wakeups'] as const,
  };
}

const normalPolicy = policyFrom();

describe('lucid audio safety plans', () => {
  it('maps every bounded volume to a native amplitude band', () => {
    expect(getLucidNightVolumeBand(0.1)).toBe('very_low');
    expect(getLucidNightVolumeBand(0.15)).toBe('very_low');
    expect(getLucidNightVolumeBand(0.2)).toBe('low');
    expect(getLucidNightVolumeBand(0.25)).toBe('low');
    expect(getLucidNightVolumeBand(0.3)).toBe('gentle');
  });

  it('uses the real 1200ms cue for preview and rejects every other duration', () => {
    expect(MAX_LUCID_PREVIEW_DURATION_MS).toBe(LUCID_TLR_CUE_DURATION_MS);
    expect(MAX_LUCID_CUE_DURATION_MS).toBe(LUCID_TLR_CUE_DURATION_MS);
    expect(
      createLucidPreviewPlan({
        nowAt: START,
        requestedVolume: 1,
        requestedDurationMs: 7_000,
        soundId: 'rain',
        safety: safeAudio,
        policy: normalPolicy,
      })
    ).toEqual({ status: 'blocked', reason: 'invalid_duration' });
    expect(
      createLucidPreviewPlan({
        nowAt: START,
        requestedVolume: 1,
        requestedDurationMs: 600,
        soundId: 'rain',
        safety: safeAudio,
        policy: normalPolicy,
      })
    ).toEqual({ status: 'blocked', reason: 'invalid_duration' });

    const preview = createLucidPreviewPlan({
      nowAt: START,
      requestedVolume: 1,
      soundId: 'rain',
      safety: safeAudio,
      policy: normalPolicy,
    });
    expect(preview).toEqual({
      status: 'ready',
      plan: {
        startsAt: START,
        stopAt: START + LUCID_TLR_CUE_DURATION_MS,
        volume: MAX_LUCID_PREVIEW_VOLUME,
        volumeBand: 'gentle',
        soundId: 'rain',
        soundFile: 'lucid_cue_rain.wav',
        safetyRules: [
          'low_volume',
          'speaker_only',
          'stop_if_sleep_disrupted',
          'no_medical_claim',
        ],
      },
    });
  });

  it.each([
    [{ ...safeAudio, acknowledged: false }, 'safety_not_acknowledged'],
    [{ ...safeAudio, playbackRoute: 'headphones' as const }, 'unsafe_route'],
    [{ ...safeAudio, playbackRoute: 'unknown' as const }, 'unsafe_route'],
    [{ ...safeAudio, sleepIsFragile: true }, 'fragile_sleep'],
    [{ ...safeAudio, hearingConcern: true }, 'hearing_concern'],
  ])('blocks unsafe preview conditions', (safety, reason) => {
    expect(
      createLucidPreviewPlan({
        nowAt: START,
        requestedVolume: 0.1,
        requestedDurationMs: LUCID_TLR_CUE_DURATION_MS,
        soundId: 'rain',
        safety,
        policy: normalPolicy,
      })
    ).toEqual({ status: 'blocked', reason });
  });

  it('builds a bounded night plan and explains rejected cue requests', () => {
    const result = createLucidNightSignalPlan({
      enabled: true,
      sessionStartAt: START,
      timerMinutes: 360,
      cueOffsetsMinutes: [45, 90, 120, 130, 180, 225, 270, 315, 330],
      requestedVolume: 0.9,
      requestedCueDurationMs: LUCID_TLR_CUE_DURATION_MS,
      soundId: 'ocean',
      safety: safeAudio,
      policy: normalPolicy,
    });

    expect(result.status).toBe('ready');
    if (result.status !== 'ready') throw new Error('Expected a safe plan.');
    expect(result.plan.timerEndsAt).toBe(START + 360 * MINUTE);
    expect(result.plan.sessionId).toBe(`lucid-night-${START}`);
    expect(result.plan.volume).toBe(MAX_LUCID_NIGHT_VOLUME);
    expect(result.plan.volumeBand).toBe('gentle');
    expect(result.plan.soundId).toBe('ocean');
    expect(result.plan.soundFile).toBe('lucid_cue_ocean.wav');
    expect(result.plan.cues).toHaveLength(4);
    expect(result.plan.cues.map((cue) => cue.startsAt)).toEqual([
      START + 90 * MINUTE,
      START + 180 * MINUTE,
      START + 225 * MINUTE,
      START + 270 * MINUTE,
    ]);
    expect(
      result.plan.cues.every(
        (cue) => cue.stopAt - cue.startsAt === MAX_LUCID_CUE_DURATION_MS
      )
    ).toBe(true);
    expect(result.plan.rejectedCues).toEqual([
      { requestedIndex: 0, reason: 'too_early' },
      { requestedIndex: 2, reason: 'too_close' },
      { requestedIndex: 3, reason: 'too_close' },
      { requestedIndex: 7, reason: 'limit_reached' },
      { requestedIndex: 8, reason: 'too_late' },
    ]);
  });

  it('blocks disabled, invalid, and empty-safe-window plans', () => {
    const request = {
      enabled: true,
      sessionStartAt: START,
      timerMinutes: 360,
      cueOffsetsMinutes: [90],
      requestedVolume: 0.1,
      soundId: 'rain' as const,
      safety: safeAudio,
      policy: normalPolicy,
    };

    expect(createLucidNightSignalPlan({ ...request, enabled: false })).toEqual({
      status: 'blocked',
      reason: 'disabled',
    });
    expect(createLucidNightSignalPlan({ ...request, timerMinutes: 60 })).toEqual({
      status: 'blocked',
      reason: 'invalid_timer',
    });
    expect(
      createLucidNightSignalPlan({ ...request, cueOffsetsMinutes: [15, 30] })
    ).toEqual({ status: 'blocked', reason: 'no_safe_signals' });
  });

  it('never replays an expired cue and respects completed cue ids', () => {
    const result = createLucidNightSignalPlan({
      enabled: true,
      sessionStartAt: START,
      timerMinutes: 360,
      cueOffsetsMinutes: [90, 180],
      requestedVolume: 0.1,
      soundId: 'brown-noise',
      safety: safeAudio,
      policy: normalPolicy,
    });
    if (result.status !== 'ready') throw new Error('Expected a safe plan.');
    const [firstCue, secondCue] = result.plan.cues;

    expect(resolveLucidNightSignalState(result.plan, START + 100 * MINUTE)).toEqual({
      status: 'waiting',
      nextAt: secondCue.startsAt,
      expiredCueIds: [firstCue.id],
    });
    expect(resolveLucidNightSignalState(result.plan, secondCue.startsAt)).toEqual({
      status: 'due',
      cue: secondCue,
      expiredCueIds: [firstCue.id],
    });
    expect(
      resolveLucidNightSignalState(result.plan, START + 100 * MINUTE, [
        secondCue.id,
      ])
    ).toEqual({
      status: 'complete',
      reason: 'all_cues_handled',
      expiredCueIds: [firstCue.id],
    });
    expect(
      resolveLucidNightSignalState(result.plan, result.plan.timerEndsAt)
    ).toEqual({
      status: 'complete',
      reason: 'timer_elapsed',
      expiredCueIds: [firstCue.id, secondCue.id],
    });
  });
});

describe('lucid audio safety policy', () => {
  const previewRequest = {
    nowAt: START,
    requestedVolume: 1,
    requestedDurationMs: LUCID_TLR_CUE_DURATION_MS,
    soundId: 'rain' as const,
    safety: safeAudio,
    policy: normalPolicy,
  };

  const nightRequest = {
    enabled: true,
    sessionStartAt: START,
    timerMinutes: 360,
    cueOffsetsMinutes: [90, 180],
    requestedVolume: 0.9,
    requestedCueDurationMs: LUCID_TLR_CUE_DURATION_MS,
    soundId: 'ocean' as const,
    safety: safeAudio,
    policy: normalPolicy,
  };

  it('lowers preview and night volume to the lowest prudent band when intensity is reduced', () => {
    const reduced = reducedAllowingPolicy();
    expect(reduced.nightSignalIntensity).toBe('reduced');

    const preview = createLucidPreviewPlan({ ...previewRequest, policy: reduced });
    expect(preview.status).toBe('ready');
    if (preview.status !== 'ready') throw new Error('Expected a reduced preview.');
    expect(preview.plan.volume).toBe(MAX_LUCID_REDUCED_NIGHT_VOLUME);
    expect(preview.plan.volumeBand).toBe('very_low');
    expect(preview.plan.soundFile).toBe('lucid_cue_rain_very_low.wav');

    const night = createLucidNightSignalPlan({ ...nightRequest, policy: reduced });
    expect(night.status).toBe('ready');
    if (night.status !== 'ready') throw new Error('Expected a reduced night plan.');
    expect(night.plan.volume).toBe(MAX_LUCID_REDUCED_NIGHT_VOLUME);
    expect(night.plan.volumeBand).toBe('very_low');
    expect(night.plan.soundFile).toBe('lucid_cue_ocean_very_low.wav');
    expect(night.plan.cues).toHaveLength(2);
  });

  it('keeps a requested volume already inside the reduced band', () => {
    const reduced = reducedAllowingPolicy();
    const preview = createLucidPreviewPlan({
      ...previewRequest,
      requestedVolume: 0.1,
      policy: reduced,
    });
    expect(preview.status).toBe('ready');
    if (preview.status !== 'ready') throw new Error('Expected a reduced preview.');
    expect(preview.plan.volume).toBe(0.1);
    expect(preview.plan.volumeBand).toBe('very_low');
  });

  it('blocks preview and night plans after two derived signal wakes', () => {
    const blocked = policyFrom({ repeatedSignalWakeups: true });
    expect(blocked.mode).toBe('reducedIntensity');
    expect(blocked.allowNightSignals).toBe(false);
    expect(blocked.nightSignalIntensity).toBe('blocked');
    expect(
      createLucidPreviewPlan({
        ...previewRequest,
        policy: blocked,
      })
    ).toEqual({ status: 'blocked', reason: 'night_signals_blocked' });
    expect(
      createLucidNightSignalPlan({
        ...nightRequest,
        policy: blocked,
      })
    ).toEqual({ status: 'blocked', reason: 'night_signals_blocked' });
  });

  it('blocks preview and night plans when the policy forbids night signals', () => {
    expect(
      createLucidPreviewPlan({
        ...previewRequest,
        policy: policyFrom({ recoveryRequested: true }),
      })
    ).toEqual({ status: 'blocked', reason: 'recovery_requested' });

    expect(
      createLucidNightSignalPlan({
        ...nightRequest,
        policy: policyFrom({ recoveryRequested: true }),
      })
    ).toEqual({ status: 'blocked', reason: 'recovery_requested' });

    expect(
      createLucidNightSignalPlan({
        ...nightRequest,
        policy: policyFrom({ sleepIsFragile: true }),
      })
    ).toEqual({ status: 'blocked', reason: 'fragile_sleep' });

    const degradedSleep = policyFrom({ recentSleepDegraded: true });
    expect(degradedSleep.mode).toBe('recovery');
    expect(degradedSleep.allowNightSignals).toBe(false);
    expect(degradedSleep.nightSignalIntensity).toBe('blocked');
    expect(degradedSleep.reasons).toEqual(['recent_sleep_degraded']);
    expect(
      createLucidPreviewPlan({
        ...previewRequest,
        policy: degradedSleep,
      })
    ).toEqual({ status: 'blocked', reason: 'night_signals_blocked' });

    expect(
      createLucidNightSignalPlan({
        ...nightRequest,
        policy: degradedSleep,
      })
    ).toEqual({ status: 'blocked', reason: 'night_signals_blocked' });
  });

  it('still applies speaker, timer, and volume guards ahead of a permissive policy', () => {
    const normal = policyFrom();
    expect(
      createLucidPreviewPlan({
        ...previewRequest,
        safety: { ...safeAudio, playbackRoute: 'headphones' },
        policy: normal,
      })
    ).toEqual({ status: 'blocked', reason: 'unsafe_route' });
    expect(
      createLucidNightSignalPlan({
        ...nightRequest,
        timerMinutes: 60,
        policy: normal,
      })
    ).toEqual({ status: 'blocked', reason: 'invalid_timer' });
  });

  it('restores a plan only when the current policy still allows those cues', () => {
    const ready = createLucidNightSignalPlan(nightRequest);
    if (ready.status !== 'ready') throw new Error('Expected a safe plan.');

    expect(shouldRestoreLucidNightSignalPlan(ready.plan, policyFrom())).toBe(true);
    expect(
      shouldRestoreLucidNightSignalPlan(ready.plan, policyFrom({ recoveryRequested: true }))
    ).toBe(false);
    expect(
      shouldRestoreLucidNightSignalPlan(
        ready.plan,
        policyFrom({ recentSleepDegraded: true })
      )
    ).toBe(false);
    expect(
      shouldRestoreLucidNightSignalPlan(
        { ...ready.plan, volume: MAX_LUCID_REDUCED_NIGHT_VOLUME, volumeBand: 'very_low' },
        policyFrom({ repeatedSignalWakeups: true })
      )
    ).toBe(false);
    expect(
      shouldRestoreLucidNightSignalPlan(
        { ...ready.plan, volume: MAX_LUCID_REDUCED_NIGHT_VOLUME, volumeBand: 'very_low' },
        reducedAllowingPolicy()
      )
    ).toBe(true);
    expect(ready.plan.volume).toBe(MAX_LUCID_NIGHT_VOLUME);
  });

  it('fail-closes preview and night plans when the policy is omitted', () => {
    const { policy: _policy, ...previewWithoutPolicy } = previewRequest;
    const { policy: _nightPolicy, ...nightWithoutPolicy } = nightRequest;

    expect(
      createLucidPreviewPlan(previewWithoutPolicy as unknown as LucidPreviewRequest)
    ).toEqual({
      status: 'blocked',
      reason: 'night_signals_blocked',
    });
    expect(
      createLucidNightSignalPlan(nightWithoutPolicy as unknown as LucidNightSignalRequest)
    ).toEqual({
      status: 'blocked',
      reason: 'night_signals_blocked',
    });
  });
});

describe('lucid night cue timing', () => {
  const schedule = { bedtime: '22:45', wakeTime: '07:15', timeZone: 'Europe/Paris' };
  const at = (iso: string) => Date.parse(iso);

  it('keeps one learnable sound, apart from every ambience', () => {
    expect(LUCID_TLR_SOUND_ID).toBe('chime');
    // Cues scheduled by an earlier version must stay readable.
    expect(LUCID_NIGHT_SOUND_IDS).toEqual(expect.arrayContaining(['rain', 'ocean', 'brown-noise']));
  });

  it('places cues in the last hours of the night, never right before its end', () => {
    expect(getLucidNightCueOffsets(510, 4)).toEqual([285, 345, 405, 465]);
    expect(getLucidNightCueOffsets(510, 2)).toEqual([375, 465]);
    expect(getLucidNightCueOffsets(240, 4)).toEqual([135, 195]);
    expect(getLucidNightCueOffsets(134, 4)).toEqual([]);
    expect(getLucidNightCueOffsets(0, 4)).toEqual([]);
  });

  it('accepts every generated cue for each possible night window', () => {
    for (let timerMinutes = 135; timerMinutes <= 1_500; timerMinutes += 1) {
      const result = createLucidNightSignalPlan({
        enabled: true,
        sessionStartAt: START,
        timerMinutes,
        requestedVolume: 0.2,
        soundId: LUCID_TLR_SOUND_ID,
        safety: safeAudio,
        policy: normalPolicy,
      });
      if (result.status !== 'ready') throw new Error(`No plan for ${timerMinutes} minutes.`);
      expect(result.plan.rejectedCues).toEqual([]);
    }
  });

  const night = (choice: 'wake' | number, iso: string, sleep = schedule) => {
    const window = resolveLucidNightWindow(choice, at(iso), sleep);
    return window && {
      ...window,
      cues: getLucidNightCueOffsets(window.timerMinutes, 4, window.firstCueMinutes),
    };
  };

  it('ends the window at the usual wake time, even for a longer choice', () => {
    expect(night('wake', '2026-01-14T22:45:00+01:00')?.timerMinutes).toBe(510);
    expect(night(360, '2026-01-14T22:45:00+01:00')?.timerMinutes).toBe(360);
    expect(night(480, '2026-01-15T01:15:00+01:00')?.timerMinutes).toBe(360);
  });

  it('keeps the same cue times when the night is prepared early', () => {
    const atBedtime = night('wake', '2026-01-14T22:45:00+01:00');
    const atNoon = night('wake', '2026-01-14T12:00:00+01:00');
    expect(atBedtime?.cues).toEqual([285, 345, 405, 465]);
    expect(atNoon?.cues.map((cue) => cue - 645)).toEqual(atBedtime?.cues);
  });

  it('leaves the first ninety minutes after bedtime silent on a short night', () => {
    const shortNight = { ...schedule, bedtime: '03:00', wakeTime: '07:00' };
    expect(night('wake', '2026-01-14T21:00:00+01:00', shortNight)).toEqual({
      timerMinutes: 600,
      firstCueMinutes: 450,
      cues: [495, 555],
    });
  });

  it('refuses the wake window when it is too short, but keeps an explicit duration', () => {
    expect(night('wake', '2026-01-15T06:00:00+01:00')).toBeNull();
    expect(night(240, '2026-01-15T06:00:00+01:00')).toMatchObject({ timerMinutes: 240, cues: [135, 195] });
    expect(night(240, '2026-01-14T14:00:00+01:00')).toMatchObject({ timerMinutes: 240, cues: [135, 195] });
  });

  it.each([
    [240, '2026-01-14T20:15:00+01:00'],
    [240, '2026-01-14T20:45:00+01:00'],
    [360, '2026-01-14T18:30:00+01:00'],
  ])('refuses %i minutes from %s, which end in the first sleep', (minutes, iso) => {
    expect(night(minutes, iso)).toBeNull();
  });

  it('follows the wake clock across both DST changes', () => {
    expect(night('wake', '2026-03-28T23:15:00+01:00')?.timerMinutes).toBe(420);
    expect(night('wake', '2026-10-24T23:15:00+02:00')?.timerMinutes).toBe(540);
  });
});

describe('lucid night cue calibration', () => {
  const experiments = (outcomes: readonly (string | undefined)[]) =>
    outcomes.map((cueOutcome) => ({ cueOutcome }));

  it('keeps a normal four-cue 1200ms plan when no heard_woke observation exists', () => {
    const calibration = resolveLucidNightCueCalibration({
      requestedVolume: 0.3,
      policy: normalPolicy,
      experiments: experiments(['heard_in_dream', undefined]),
    });
    expect(calibration).toMatchObject({
      status: 'normal',
      heardWokeCount: 0,
      volume: MAX_LUCID_NIGHT_VOLUME,
      maxCues: 4,
      cueDurationMs: LUCID_TLR_CUE_DURATION_MS,
    });

    const night = createLucidNightSignalPlan({
      enabled: true,
      sessionStartAt: START,
      timerMinutes: 360,
      requestedVolume: 0.3,
      soundId: 'rain',
      safety: safeAudio,
      policy: normalPolicy,
      experiments: experiments(['not_heard']),
    });
    expect(night.status).toBe('ready');
    if (night.status !== 'ready') throw new Error('Expected a normal night plan.');
    const preview = createLucidPreviewPlan({
      nowAt: START,
      requestedVolume: 0.3,
      soundId: 'rain',
      safety: safeAudio,
      policy: normalPolicy,
      experiments: experiments(['not_heard']),
    });
    expect(preview.status).toBe('ready');
    if (preview.status !== 'ready') throw new Error('Expected a matching preview.');
    expect(preview.plan.soundFile).toBe(night.plan.soundFile);
    expect(preview.plan.volume).toBe(night.plan.volume);
    expect(preview.plan.volumeBand).toBe(night.plan.volumeBand);
    expect(preview.plan.stopAt - preview.plan.startsAt).toBe(LUCID_TLR_CUE_DURATION_MS);
    expect(night.plan.cues).toHaveLength(4);
    expect(night.plan.cues.map((cue) => (cue.startsAt - START) / MINUTE)).toEqual([
      135, 195, 255, 315,
    ]);
    expect(night.plan.cues.every((cue) => cue.stopAt - cue.startsAt === LUCID_TLR_CUE_DURATION_MS)).toBe(
      true
    );
    expect(night.plan.soundFile).toBe(getLucidNightSoundFile('rain', night.plan.volume));
  });

  it('reduces volume and cue count after one heard_woke observation', () => {
    const night = createLucidNightSignalPlan({
      enabled: true,
      sessionStartAt: START,
      timerMinutes: 360,
      requestedVolume: 0.3,
      soundId: 'ocean',
      safety: safeAudio,
      policy: normalPolicy,
      experiments: experiments(['heard_woke']),
    });
    expect(night.status).toBe('ready');
    if (night.status !== 'ready') throw new Error('Expected a reduced night plan.');
    expect(night.plan.volume).toBe(MAX_LUCID_REDUCED_NIGHT_VOLUME);
    expect(night.plan.volumeBand).toBe('very_low');
    expect(night.plan.soundFile).toBe('lucid_cue_ocean_very_low.wav');
    expect(night.plan.cues).toHaveLength(2);
    expect(night.plan.cues.map((cue) => (cue.startsAt - START) / MINUTE)).toEqual([
      225, 315,
    ]);

    const preview = createLucidPreviewPlan({
      nowAt: START,
      requestedVolume: 0.3,
      soundId: 'ocean',
      safety: safeAudio,
      policy: normalPolicy,
      experiments: experiments(['heard_woke']),
    });
    expect(preview.status).toBe('ready');
    if (preview.status !== 'ready') throw new Error('Expected a reduced preview.');
    expect(preview.plan.volume).toBe(night.plan.volume);
    expect(preview.plan.soundFile).toBe(night.plan.soundFile);
    expect(preview.plan.stopAt - preview.plan.startsAt).toBe(LUCID_TLR_CUE_DURATION_MS);
  });

  it('suspends preview and night cues after two heard_woke observations', () => {
    const experimentsTwo = experiments(['heard_woke', 'heard_in_dream', 'heard_woke']);
    expect(
      resolveLucidNightCueCalibration({
        requestedVolume: 0.3,
        policy: normalPolicy,
        experiments: experimentsTwo,
      }).status
    ).toBe('suspended');
    expect(
      createLucidNightSignalPlan({
        enabled: true,
        sessionStartAt: START,
        timerMinutes: 360,
        requestedVolume: 0.3,
        soundId: 'rain',
        safety: safeAudio,
        policy: normalPolicy,
        experiments: experimentsTwo,
      })
    ).toEqual({ status: 'blocked', reason: 'no_safe_signals' });
    expect(
      createLucidPreviewPlan({
        nowAt: START,
        requestedVolume: 0.3,
        soundId: 'rain',
        safety: safeAudio,
        policy: normalPolicy,
        experiments: experimentsTwo,
      })
    ).toEqual({ status: 'blocked', reason: 'no_safe_signals' });
  });

  it('keeps a persisted night plan shape compatible when restoring a reduced-volume cue', () => {
    const ready = createLucidNightSignalPlan({
      enabled: true,
      sessionStartAt: START,
      timerMinutes: 360,
      requestedVolume: 0.3,
      soundId: 'rain',
      safety: safeAudio,
      policy: normalPolicy,
    });
    if (ready.status !== 'ready') throw new Error('Expected a persisted-compatible plan.');
    expect(ready.plan).toEqual(
      expect.objectContaining({
        sessionId: `lucid-night-${START}`,
        sessionStartAt: START,
        timerEndsAt: START + 360 * MINUTE,
        volume: MAX_LUCID_NIGHT_VOLUME,
        volumeBand: 'gentle',
        soundId: 'rain',
        soundFile: 'lucid_cue_rain.wav',
        safetyRules: [
          'low_volume',
          'speaker_only',
          'stop_if_sleep_disrupted',
          'no_medical_claim',
        ],
      })
    );
    expect(ready.plan.cues[0]).toEqual(
      expect.objectContaining({
        id: `lucid-night-${START}:cue:1`,
        requestedIndex: 0,
        startsAt: START + 135 * MINUTE,
        stopAt: START + 135 * MINUTE + LUCID_TLR_CUE_DURATION_MS,
      })
    );
    expect(
      shouldRestoreLucidNightSignalPlan(
        { ...ready.plan, volume: MAX_LUCID_REDUCED_NIGHT_VOLUME, volumeBand: 'very_low' },
        policyFrom({ repeatedSignalWakeups: true })
      )
    ).toBe(false);
  });
});
