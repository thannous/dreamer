import {
  createLucidSignalTrainingPlan,
  latestLucidSignalTrainingCue,
  resolveLucidSignalTrainingMoment,
} from '@/apps/lucid/features/signal-training/model';

const seconds = (plan: ReturnType<typeof createLucidSignalTrainingPlan>) =>
  plan.cues.map((cue) => cue.atMs / 1_000);

describe('signal training plan', () => {
  it('follows the full protocol the first time: four guided sounds, then twelve alone', () => {
    const plan = createLucidSignalTrainingPlan({ length: 'full', practicedBefore: false });
    expect(plan.cues.map((cue) => cue.guidance)).toEqual([0, 1, 2, 3, ...Array(12).fill(null)]);
    expect(seconds(plan)).toEqual([
      5, 65, 125, 185, 245, 290, 360, 415, 480, 550, 630, 695, 755, 830, 905, 995,
    ]);
    expect(plan.durationMs).toBe(1_115_000);
  });

  it('sums the guidance up once it is known, and offers a shorter evening', () => {
    const full = createLucidSignalTrainingPlan({ length: 'full', practicedBefore: true });
    const short = createLucidSignalTrainingPlan({ length: 'short', practicedBefore: true });
    expect(full.cues.filter((cue) => cue.guidance !== null)).toEqual([{ atMs: 5_000, guidance: 'recap' }]);
    expect(full.cues).toHaveLength(13);
    expect(seconds(short)).toEqual([5, 65, 110, 180, 235]);
    expect(short.durationMs).toBe(300_000);
  });

  it('describes each moment and never returns more than the latest cue', () => {
    const plan = createLucidSignalTrainingPlan({ length: 'short', practicedBefore: false });
    expect(resolveLucidSignalTrainingMoment(plan, 0)).toEqual({ phase: 'settle' });
    expect(latestLucidSignalTrainingCue(plan, 4_999)).toBe(-1);
    expect(resolveLucidSignalTrainingMoment(plan, 5_000)).toEqual({ phase: 'guided', guidance: 0 });
    expect(resolveLucidSignalTrainingMoment(plan, 200_000)).toEqual({ phase: 'guided', guidance: 3 });
    expect(resolveLucidSignalTrainingMoment(plan, 245_000)).toEqual({ phase: 'rest' });
    expect(latestLucidSignalTrainingCue(plan, 300_000)).toBe(5);
    expect(resolveLucidSignalTrainingMoment(plan, plan.durationMs)).toEqual({ phase: 'done' });
  });
});
