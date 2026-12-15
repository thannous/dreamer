import {
  canAccessLucidSession,
  canUseLucidNightSignals,
  canUseLucidWbtb,
  DEFAULT_LUCID_SAFETY_FACTS,
  evaluateLucidSafetyPolicy,
  evaluateLucidSafetyPolicyFromState,
  evaluateLucidSessionAccess,
  getLucidNightProtection,
  getLucidNightSignalIntensity,
  getLucidSequentialSessionCursor,
  getLucidWbtbDenialReason,
  isLucidEmergencyNightStopAllowed,
  isLucidNightSignalIntensityReduced,
  LUCID_SAFETY_REASON_CODES,
  resolveLucidSafetyFacts,
  type LucidSafetyFacts,
  type LucidSafetyPolicy,
} from '@/apps/lucid/core/lib/safety';
import { createLucidGuidedRitualPlan } from '@/apps/lucid/core/lib/guidedRitual';
import { getLucidNightWakeDate } from '@/apps/lucid/core/lib/personalization';

describe('Lucid session access policy', () => {
  const progress = {
    currentDay: 3,
    completedExerciseIds: ['mild-01', 'mild-02'],
    status: 'active' as const,
  };

  it('keeps the current sequential session open even if the calendar still says upcoming', () => {
    expect(
      evaluateLucidSessionAccess({
        sessionNumber: 3,
        sessionCount: 7,
        exerciseId: 'mild-03',
        progress,
        calendarStatus: 'upcoming',
      })
    ).toEqual({ allowed: true, reason: 'current' });
  });

  it('reopens a completed session and blocks a later sequential session', () => {
    expect(
      evaluateLucidSessionAccess({
        sessionNumber: 1,
        sessionCount: 7,
        exerciseId: 'mild-01',
        progress,
        calendarStatus: 'upcoming',
      })
    ).toEqual({ allowed: true, reason: 'completed' });

    expect(
      evaluateLucidSessionAccess({
        sessionNumber: 4,
        sessionCount: 7,
        exerciseId: 'mild-04',
        progress,
        calendarStatus: 'available',
      })
    ).toEqual({ allowed: false, reason: 'sequential_lock' });
  });

  it('does not treat a recommended calendar date as a sequential lock', () => {
    expect(
      canAccessLucidSession({
        sessionNumber: 1,
        sessionCount: 7,
        exerciseId: 'mild-01',
        progress: { currentDay: 1, completedExerciseIds: [], status: 'active' as const },
        calendarStatus: 'upcoming',
      })
    ).toBe(true);
    expect(getLucidSequentialSessionCursor(undefined)).toBe(1);
  });

  it('rejects an out-of-range session number', () => {
    expect(
      evaluateLucidSessionAccess({
        sessionNumber: 8,
        sessionCount: 7,
        progress,
      })
    ).toEqual({ allowed: false, reason: 'invalid' });
  });

  it('blocks the current session of a paused program while keeping completed history open', () => {
    const paused = {
      currentDay: 3,
      completedExerciseIds: ['mild-01', 'mild-02'],
      status: 'paused' as const,
    };

    expect(
      evaluateLucidSessionAccess({
        sessionNumber: 3,
        sessionCount: 7,
        exerciseId: 'mild-03',
        progress: paused,
      })
    ).toEqual({ allowed: false, reason: 'paused' });

    expect(
      evaluateLucidSessionAccess({
        sessionNumber: 2,
        sessionCount: 7,
        exerciseId: 'mild-02',
        progress: paused,
      })
    ).toEqual({ allowed: true, reason: 'completed' });

    expect(
      canAccessLucidSession({
        sessionNumber: 3,
        sessionCount: 7,
        exerciseId: 'mild-03',
        progress: paused,
      })
    ).toBe(false);
  });
});

describe('LucidSafetyPolicy', () => {
  function facts(overrides: Partial<LucidSafetyFacts> = {}): LucidSafetyFacts {
    return { ...DEFAULT_LUCID_SAFETY_FACTS, ...overrides };
  }

  function consentedFacts(overrides: Partial<LucidSafetyFacts> = {}): LucidSafetyFacts {
    return facts({ ...overrides, audioConsented: true });
  }

  function expectAuthorizations(
    policy: LucidSafetyPolicy,
    expected: Pick<LucidSafetyPolicy, 'allowWbtb' | 'allowNightSignals' | 'nightSignalIntensity'>
  ) {
    expect(policy.allowWbtb).toBe(expected.allowWbtb);
    expect(policy.allowNightSignals).toBe(expected.allowNightSignals);
    expect(policy.nightSignalIntensity).toBe(expected.nightSignalIntensity);
    expect(policy.emergencyStopAllowed).toBe(true);
  }

  describe('mode precedence', () => {
    it('keeps the current safe night behavior in normal mode when audio is explicitly consented', () => {
      expect(evaluateLucidSafetyPolicy(consentedFacts())).toEqual({
        mode: 'normal',
        allowWbtb: true,
        allowNightSignals: true,
        nightSignalIntensity: 'normal',
        emergencyStopAllowed: true,
        reasons: [],
      });
    });

    it('fail-closes DEFAULT_LUCID_SAFETY_FACTS without explicit audio consent', () => {
      const policy = evaluateLucidSafetyPolicy(DEFAULT_LUCID_SAFETY_FACTS);
      expect(DEFAULT_LUCID_SAFETY_FACTS.audioConsented).toBe(false);
      expect(policy.mode).toBe('nightFeaturesBlocked');
      expect(policy.allowNightSignals).toBe(false);
      expect(policy.reasons).toEqual(['audio_not_consented']);
    });

    it('keeps recovery independent of audio consent or hearing concerns', () => {
      expect(
        evaluateLucidSafetyPolicy(
          facts({
            audioConsented: false,
            hearingConcern: true,
            recoveryRequested: true,
            recentSleepDegraded: true,
            sleepIsFragile: true,
          })
        ).mode
      ).toBe('recovery');

      expect(
        evaluateLucidSafetyPolicy(facts({ audioConsented: false, recoveryRequested: true })).mode
      ).toBe('recovery');

      expect(
        evaluateLucidSafetyPolicy(
          consentedFacts({ hearingConcern: true, recentSleepDegraded: true })
        ).mode
      ).toBe('recovery');
    });

    it.each([true, false])('uses the same replacement and blocks cues with audio consent %s', (audioSafetyAccepted) => {
      const policy = evaluateLucidSafetyPolicyFromState({
        onboarding: { audioSafetyAccepted },
        experiments: [{ id: 'check-in', occurredAt: 1, factors: ['sleep_debt'] }],
      });
      expect(policy).toMatchObject({ mode: 'recovery', allowNightSignals: false, allowWbtb: false });
      for (const technique of ['mild', 'ssild'] as const) {
        expect(createLucidGuidedRitualPlan(technique, policy)).toMatchObject({
          status: 'ready', mode: 'replacement', totalDurationSeconds: 180, soundAllowed: false,
        });
      }
    });

    it('selects recovery over reduced intensity', () => {
      expect(
        evaluateLucidSafetyPolicy(
          consentedFacts({ recoveryRequested: true, recentSleepDegraded: true })
        ).mode
      ).toBe('recovery');
      expect(
        evaluateLucidSafetyPolicy(consentedFacts({ recoveryRequested: true, sleepIsFragile: true }))
          .mode
      ).toBe('recovery');
      expect(
        evaluateLucidSafetyPolicy(
          consentedFacts({ recentSleepDegraded: true, repeatedSignalWakeups: true })
        ).mode
      ).toBe('recovery');
    });

    it('selects reducedIntensity over normal for fragile sleep or repeated cue wakeups', () => {
      expect(evaluateLucidSafetyPolicy(consentedFacts({ sleepIsFragile: true })).mode).toBe(
        'reducedIntensity'
      );
      expect(
        evaluateLucidSafetyPolicy(consentedFacts({ repeatedSignalWakeups: true })).mode
      ).toBe('reducedIntensity');
    });
  });

  describe('reason determinism and order', () => {
    it('emits only canonical codes in a fixed order', () => {
      const policy = evaluateLucidSafetyPolicy(
        facts({
          recentSleepDegraded: true,
          recoveryRequested: true,
          sleepIsFragile: true,
          hearingConcern: true,
          audioConsented: false,
          repeatedSignalWakeups: true,
          invalidSleepWindow: true,
        })
      );

      expect(policy.reasons).toEqual([...LUCID_SAFETY_REASON_CODES]);
      expect(policy.reasons).toEqual([
        'audio_not_consented',
        'hearing_concern',
        'recovery_requested',
        'fragile_sleep',
        'recent_sleep_degraded',
        'repeated_signal_wakeups',
        'invalid_sleep_window',
      ]);
    });

    it('is deterministic regardless of input property order', () => {
      const left = evaluateLucidSafetyPolicy({
        recentSleepDegraded: true,
        hearingConcern: true,
        audioConsented: true,
        sleepIsFragile: false,
        recoveryRequested: true,
        repeatedSignalWakeups: false,
      });
      const right = evaluateLucidSafetyPolicy({
        audioConsented: true,
        recoveryRequested: true,
        sleepIsFragile: false,
        hearingConcern: true,
        recentSleepDegraded: true,
        repeatedSignalWakeups: false,
      });

      expect(left).toEqual(right);
      expect(left.reasons).toEqual(['hearing_concern', 'recovery_requested', 'recent_sleep_degraded']);
      expect(evaluateLucidSafetyPolicy(consentedFacts({ recoveryRequested: true }))).toEqual(
        evaluateLucidSafetyPolicy(consentedFacts({ recoveryRequested: true }))
      );
    });
  });

  describe('WBTB, night signals, and emergency stop', () => {
    it('blocks WBTB and signals in recovery', () => {
      const policy = evaluateLucidSafetyPolicy(consentedFacts({ recoveryRequested: true }));
      expect(policy.mode).toBe('recovery');
      expect(policy.reasons).toEqual(['recovery_requested']);
      expectAuthorizations(policy, {
        allowWbtb: false,
        allowNightSignals: false,
        nightSignalIntensity: 'blocked',
      });
    });

    it('blocks WBTB and signals when night features are blocked', () => {
      const policy = evaluateLucidSafetyPolicy(facts({ audioConsented: false }));
      expect(policy.mode).toBe('nightFeaturesBlocked');
      expectAuthorizations(policy, {
        allowWbtb: false,
        allowNightSignals: false,
        nightSignalIntensity: 'blocked',
      });
    });

    it('blocks WBTB and night signals when recent sleep is degraded', () => {
      const policy = evaluateLucidSafetyPolicy(consentedFacts({ recentSleepDegraded: true }));
      expect(policy.mode).toBe('recovery');
      expect(policy.reasons).toEqual(['recent_sleep_degraded']);
      expectAuthorizations(policy, {
        allowWbtb: false,
        allowNightSignals: false,
        nightSignalIntensity: 'blocked',
      });
    });

    it('blocks signals after repeated cue wakeups without leaving reducedIntensity', () => {
      const policy = evaluateLucidSafetyPolicy(consentedFacts({ repeatedSignalWakeups: true }));
      expect(policy.mode).toBe('reducedIntensity');
      expect(policy.reasons).toEqual(['repeated_signal_wakeups']);
      expectAuthorizations(policy, {
        allowWbtb: false,
        allowNightSignals: false,
        nightSignalIntensity: 'blocked',
      });
    });

    it('blocks signals in reducedIntensity when a safety fact requires it', () => {
      const policy = evaluateLucidSafetyPolicy(consentedFacts({ sleepIsFragile: true }));
      expect(policy.mode).toBe('reducedIntensity');
      expect(policy.reasons).toEqual(['fragile_sleep']);
      expectAuthorizations(policy, {
        allowWbtb: false,
        allowNightSignals: false,
        nightSignalIntensity: 'blocked',
      });
    });

    it('keeps the emergency night stop available in every mode', () => {
      const cases: LucidSafetyFacts[] = [
        consentedFacts(),
        consentedFacts({ recentSleepDegraded: true }),
        consentedFacts({ recoveryRequested: true }),
        facts({ audioConsented: false }),
        consentedFacts({ hearingConcern: true }),
        consentedFacts({ sleepIsFragile: true }),
      ];

      for (const input of cases) {
        const policy = evaluateLucidSafetyPolicy(input);
        expect(policy.emergencyStopAllowed).toBe(true);
        expect(isLucidEmergencyNightStopAllowed(input)).toBe(true);
        expect(isLucidEmergencyNightStopAllowed(policy)).toBe(true);
      }

      expect(isLucidEmergencyNightStopAllowed()).toBe(true);
    });
  });

  describe('audio consent, fragile sleep, and hearing concern', () => {

    it('blocks night signals for fragile sleep without leaving reducedIntensity', () => {
      const policy = evaluateLucidSafetyPolicy(
        consentedFacts({ sleepIsFragile: true, repeatedSignalWakeups: true })
      );
      expect(policy.mode).toBe('reducedIntensity');
      expect(policy.reasons).toEqual(['fragile_sleep', 'repeated_signal_wakeups']);
      expect(policy.allowWbtb).toBe(false);
      expect(policy.allowNightSignals).toBe(false);
      expect(policy.nightSignalIntensity).toBe('blocked');
    });

    it('blocks night features when a hearing concern is present', () => {
      const policy = evaluateLucidSafetyPolicy(consentedFacts({ hearingConcern: true }));
      expect(policy.mode).toBe('nightFeaturesBlocked');
      expect(policy.reasons).toEqual(['hearing_concern']);
      expect(policy.allowWbtb).toBe(false);
      expect(policy.allowNightSignals).toBe(false);
    });
  });

  describe('route and audio helpers', () => {
    it('mirrors policy decisions for WBTB, signals, and reduced intensity', () => {
      const normal = consentedFacts();
      const reduced = consentedFacts({ repeatedSignalWakeups: true });
      const recovery = consentedFacts({ recentSleepDegraded: true });
      const blocked = consentedFacts({ hearingConcern: true });

      expect(canUseLucidWbtb(normal)).toBe(true);
      expect(canUseLucidNightSignals(normal)).toBe(true);
      expect(getLucidNightSignalIntensity(normal)).toBe('normal');
      expect(isLucidNightSignalIntensityReduced(normal)).toBe(false);

      expect(canUseLucidWbtb(reduced)).toBe(false);
      expect(canUseLucidNightSignals(reduced)).toBe(false);
      expect(getLucidNightSignalIntensity(reduced)).toBe('blocked');
      expect(isLucidNightSignalIntensityReduced(reduced)).toBe(false);

      expect(canUseLucidWbtb(recovery)).toBe(false);
      expect(canUseLucidNightSignals(recovery)).toBe(false);
      expect(getLucidNightSignalIntensity(recovery)).toBe('blocked');

      const blockedPolicy = evaluateLucidSafetyPolicy(blocked);
      expect(canUseLucidWbtb(blockedPolicy)).toBe(false);
      expect(canUseLucidNightSignals(blockedPolicy)).toBe(false);
      expect(getLucidNightSignalIntensity(blockedPolicy)).toBe('blocked');
      expect(isLucidNightSignalIntensityReduced(blockedPolicy)).toBe(false);
    });
  });

  describe('persisted-state adapter', () => {
    it('maps only audioSafetyAccepted from persisted onboarding and fail-closes the rest', () => {
      expect(resolveLucidSafetyFacts()).toEqual(DEFAULT_LUCID_SAFETY_FACTS);
      expect(resolveLucidSafetyFacts({ onboarding: { audioSafetyAccepted: false } })).toEqual(
        DEFAULT_LUCID_SAFETY_FACTS
      );
      expect(resolveLucidSafetyFacts({ onboarding: { audioSafetyAccepted: true } })).toEqual({
        recoveryRequested: false,
        recentSleepDegraded: false,
        sleepIsFragile: false,
        hearingConcern: false,
        audioConsented: true,
        repeatedSignalWakeups: false,
        invalidSleepWindow: false,
      });
      expect(evaluateLucidSafetyPolicyFromState({ onboarding: { audioSafetyAccepted: true } })).toEqual(
        evaluateLucidSafetyPolicy(consentedFacts())
      );
    });

    it('maps persisted wakeSensitivity without inventing fragility for absent or not_sensitive answers', () => {
      expect(
        resolveLucidSafetyFacts({
          onboarding: { audioSafetyAccepted: true, wakeSensitivity: 'sensitive' },
        }).sleepIsFragile
      ).toBe(true);
      expect(
        evaluateLucidSafetyPolicyFromState({
          onboarding: { audioSafetyAccepted: true, wakeSensitivity: 'sensitive' },
        })
      ).toMatchObject({
        mode: 'reducedIntensity',
        reasons: ['fragile_sleep'],
        allowWbtb: false,
        allowNightSignals: false,
      });

      expect(
        resolveLucidSafetyFacts({
          onboarding: { audioSafetyAccepted: true, wakeSensitivity: 'not_sensitive' },
        }).sleepIsFragile
      ).toBe(false);
      expect(
        resolveLucidSafetyFacts({
          onboarding: { audioSafetyAccepted: true },
        }).sleepIsFragile
      ).toBe(false);
      expect(
        resolveLucidSafetyFacts({
          onboarding: { audioSafetyAccepted: true, wakeSensitivity: null },
        }).sleepIsFragile
      ).toBe(false);

      expect(
        resolveLucidSafetyFacts(
          { onboarding: { audioSafetyAccepted: true, wakeSensitivity: 'sensitive' } },
          { sleepIsFragile: false }
        ).sleepIsFragile
      ).toBe(true);
      expect(
        resolveLucidSafetyFacts(
          { onboarding: { audioSafetyAccepted: true, wakeSensitivity: 'not_sensitive' } },
          { sleepIsFragile: true }
        ).sleepIsFragile
      ).toBe(true);
    });

    it('protects historical profiles with identical sleep hours without erasing their history', () => {
      const state = {
        onboarding: {
          audioSafetyAccepted: true,
          sleepSchedule: { bedtime: '22:30', wakeTime: '22:30', timeZone: 'Europe/Paris' },
        },
      };
      expect(evaluateLucidSafetyPolicyFromState(state)).toMatchObject({
        allowWbtb: false, allowNightSignals: false, reasons: ['invalid_sleep_window'],
      });
      state.onboarding.sleepSchedule.wakeTime = '07:00';
      expect(evaluateLucidSafetyPolicyFromState(state)).toMatchObject({
        allowWbtb: true, allowNightSignals: true,
      });
    });

    it('combines habitual and nightly sensitivity and keeps it across reloads', () => {
      const sleepSchedule = { bedtime: '22:30', wakeTime: '07:00', timeZone: 'Europe/Paris' };
      const wakeDate = getLucidNightWakeDate(Date.now(), sleepSchedule);
      for (const wakeSensitivity of ['sensitive', 'not_sensitive'] as const) {
        for (const sleepIsFragile of [true, false]) {
          const state = {
            onboarding: { wakeSensitivity, sleepSchedule, audioSafetyAccepted: true },
            localNightProtection: { wakeDate, sleepIsFragile, hearingConcern: false },
          };
          const blocked = wakeSensitivity === 'sensitive' || sleepIsFragile;
          for (const snapshot of [state, JSON.parse(JSON.stringify(state))]) {
            expect(evaluateLucidSafetyPolicyFromState(snapshot, { sleepIsFragile: false })).toMatchObject({
              mode: blocked ? 'reducedIntensity' : 'normal',
              allowNightSignals: !blocked,
              allowWbtb: !blocked,
            });
          }
        }
      }
    });

    it('retains the declared concerns across midnight and expires them at the next local wake', () => {
      const sleepSchedule = { bedtime: '22:30', wakeTime: '07:00', timeZone: 'Europe/Paris' };
      const wakeDate = getLucidNightWakeDate(Date.parse('2026-03-28T22:00:00Z'), sleepSchedule);
      expect(wakeDate).toBe('2026-03-29');
      const state = {
        onboarding: { sleepSchedule },
        localNightProtection: { wakeDate, sleepIsFragile: true, hearingConcern: true },
      };
      expect(getLucidNightProtection(state, Date.parse('2026-03-29T04:59:59Z'))).toEqual(state.localNightProtection);
      expect(getLucidNightProtection(state, Date.parse('2026-03-29T05:00:00Z'))).toBeUndefined();
    });

    it('lets current observations add restrictions and update consent', () => {
      expect(
        resolveLucidSafetyFacts(
          { onboarding: { audioSafetyAccepted: false } },
          {
            audioConsented: true,
            recoveryRequested: true,
            recentSleepDegraded: true,
            sleepIsFragile: true,
            hearingConcern: true,
            repeatedSignalWakeups: true,
          }
        )
      ).toEqual({
        recoveryRequested: true,
        recentSleepDegraded: true,
        sleepIsFragile: true,
        hearingConcern: true,
        audioConsented: true,
        repeatedSignalWakeups: true,
        invalidSleepWindow: false,
      });

      expect(
        resolveLucidSafetyFacts(
          { onboarding: { audioSafetyAccepted: true } },
          { audioConsented: false, recentSleepDegraded: false }
        )
      ).toEqual(DEFAULT_LUCID_SAFETY_FACTS);

      const recoveryFromSleep = evaluateLucidSafetyPolicyFromState(
        { onboarding: { audioSafetyAccepted: true } },
        { recentSleepDegraded: true }
      );
      expect(recoveryFromSleep.mode).toBe('recovery');
      expect(recoveryFromSleep.allowWbtb).toBe(false);
      expect(recoveryFromSleep.allowNightSignals).toBe(false);
      expect(recoveryFromSleep.nightSignalIntensity).toBe('blocked');
      expect(getLucidWbtbDenialReason(recoveryFromSleep)).toBe('recent_sleep_degraded');

      const reduced = evaluateLucidSafetyPolicyFromState(
        { onboarding: { audioSafetyAccepted: true } },
        { repeatedSignalWakeups: true }
      );
      expect(reduced.mode).toBe('reducedIntensity');
      expect(reduced.allowWbtb).toBe(false);
      expect(reduced.allowNightSignals).toBe(false);
      expect(reduced.nightSignalIntensity).toBe('blocked');
      expect(getLucidWbtbDenialReason(reduced)).toBe('repeated_signal_wakeups');

      const recovery = evaluateLucidSafetyPolicyFromState(
        { onboarding: { audioSafetyAccepted: true } },
        { recoveryRequested: true }
      );
      expect(recovery.mode).toBe('recovery');
      expect(recovery.allowWbtb).toBe(false);
      expect(recovery.allowNightSignals).toBe(false);
      expect(getLucidWbtbDenialReason(recovery)).toBe('recovery_requested');
      expect(getLucidWbtbDenialReason(consentedFacts())).toBeNull();
    });

    it('derives degraded sleep and repeated cue wakeups from experiments without mutating them', () => {
      const experiments = [
        {
          id: 'older',
          occurredAt: 1,
          updatedAt: 1,
          sleepQuality: 5,
          factors: [],
          cueOutcome: 'not_heard' as const,
        },
        {
          id: 'mid',
          occurredAt: 2,
          updatedAt: 2,
          sleepQuality: 4,
          factors: [],
          cueOutcome: 'heard_woke' as const,
        },
        {
          id: 'newest',
          occurredAt: 3,
          updatedAt: 3,
          sleepQuality: 1,
          factors: ['sleep_debt' as const],
          cueOutcome: 'heard_woke' as const,
        },
      ];
      const snapshot = JSON.parse(JSON.stringify(experiments));

      const policy = evaluateLucidSafetyPolicyFromState({
        onboarding: { audioSafetyAccepted: true },
        experiments,
      });
      expect(policy.mode).toBe('recovery');
      expect(policy.reasons).toEqual(['recent_sleep_degraded', 'repeated_signal_wakeups']);
      expect(policy.allowWbtb).toBe(false);
      expect(policy.allowNightSignals).toBe(false);
      expect(experiments).toEqual(snapshot);
    });

    it('lets current false override derived sleep and cue facts', () => {
      const experiments = [
        {
          id: 'a',
          occurredAt: 10,
          updatedAt: 10,
          sleepQuality: 1,
          factors: ['sleep_debt' as const],
          cueOutcome: 'heard_woke' as const,
        },
        {
          id: 'b',
          occurredAt: 11,
          updatedAt: 11,
          sleepQuality: 1,
          factors: [],
          cueOutcome: 'heard_woke' as const,
        },
      ];

      const overridden = evaluateLucidSafetyPolicyFromState(
        { onboarding: { audioSafetyAccepted: true }, experiments },
        { recentSleepDegraded: false, repeatedSignalWakeups: false }
      );
      expect(overridden.mode).toBe('normal');
      expect(overridden.reasons).toEqual([]);
      expect(overridden.allowWbtb).toBe(true);
      expect(overridden.allowNightSignals).toBe(true);
    });
  });
});
