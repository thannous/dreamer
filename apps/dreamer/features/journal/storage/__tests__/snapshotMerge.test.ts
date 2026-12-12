import { matchesDreamTarget } from '@/apps/dreamer/core/dream/identity';
import { mergeDreamSnapshot, retainCaptureSources, retainedImageJobError } from '../snapshotMerge';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';

const dream = (id: number, remoteId?: number): DreamAnalysis => ({
  id, remoteId, title: 'original', transcript: 'complete transcript', interpretation: '',
  shareableQuote: '', imageUrl: '', chatHistory: [], dreamType: 'Symbolic Dream',
});

describe('retainCaptureSources', () => {
  it('does not rescan the cache for every server receipt', () => {
    const remote = Array.from({ length: 100 }, (_, id) => dream(id, id));
    let identityReads = 0;
    // The Expo test transform turns object spread into Object.assign, which
    // evaluates a getter during setup. Install the probe on the final object.
    const local = remote.map(row => Object.defineProperty({
      ...row, captureOriginalTranscript: String(row.id),
    }, 'remoteId', { get() { identityReads++; return row.remoteId; } })).reverse();

    const merged = retainCaptureSources(remote, local);
    expect(merged.map(row => row.captureOriginalTranscript)).toEqual(remote.map(row => String(row.id)));
    expect(identityReads).toBeLessThanOrEqual(10 * local.length);
  });

  it('uses the first matching receipt, pending capture or legacy identity in cache order', () => {
    const identities = [
      { ...dream(1, 10), clientRequestId: 'aa' },
      { ...dream(2, 10), clientRequestId: 'bb' },
      { ...dream(1, 20), clientRequestId: 'aa' },
      { ...dream(3), clientRequestId: 'aa' },
      { ...dream(1), clientRequestId: 'dream-1' },
      dream(1),
      dream(3),
      dream(1, 30),
    ];
    const local = identities.map((row, i) => ({ ...row, captureOriginalTranscript: String(i) }));
    for (const first of local) {
      for (const second of local) {
        const cached = [first, second];
        const merged = retainCaptureSources(identities, cached);
        expect(merged.map(row => row.captureOriginalTranscript)).toEqual(identities.map(row =>
          cached.find(candidate => matchesDreamTarget(candidate, row))?.captureOriginalTranscript
        ));
      }
    }
  });

  it('preserves server and cache inputs, including a first match without a capture source', () => {
    const remote = Object.freeze({ ...dream(1, 10), clientRequestId: 'aa' });
    const pending = Object.freeze({ ...dream(2), clientRequestId: 'aa', captureOriginalTranscript: 'dictated' });
    expect(retainCaptureSources([remote], [remote, pending])[0]).toBe(remote);
    expect(retainCaptureSources([remote], [pending, remote])).toEqual([{ ...remote, captureOriginalTranscript: 'dictated' }]);
    expect(remote).not.toHaveProperty('captureOriginalTranscript');

    const failed = Object.freeze({ ...remote, imageGenerationFailed: true });
    expect(retainCaptureSources([failed], [])[0]).toHaveProperty('imageJobErrorCode', undefined);
    expect(failed).not.toHaveProperty('imageJobErrorCode');
  });
});

describe('mergeDreamSnapshot', () => {
  it('does not rescan the journal when a capture awaits its receipt during refresh', () => {
    let reads = 0;
    const baseline = Array.from({ length: 500 }, (_, id) => Object.defineProperty({
      ...dream(id), clientRequestId: 'entry-' + id,
    }, 'remoteId', { get() { reads++; return id + 1; } }));
    const pending = { ...dream(600), clientRequestId: 'new' };
    const receipt = { ...pending, remoteId: 800, id: 650 };
    const changed = { ...baseline[3], title: 'server edit' };
    const edited = { ...baseline[1], title: 'new edit' };
    const remote: DreamAnalysis[] = [receipt, ...baseline];
    remote[4] = changed;
    const local = [pending, edited, ...baseline.slice(2)];
    reads = 0;
    const merged = mergeDreamSnapshot(baseline, local, remote);
    expect(reads).toBeLessThan(30 * baseline.length);
    expect(merged).toEqual([baseline[2], changed, ...baseline.slice(4), edited, pending]);
  });

  it('merges synced journals in order without rescanning unchanged references', () => {
    let reads = 0;
    const baseline = Array.from({ length: 200 }, (_, id) =>
      Object.defineProperty(dream(id), 'remoteId', { get() { reads++; return id; } }));
    const first = { ...baseline[3], title: 'first edit' };
    const second = { ...baseline[8], title: 'second edit' };
    const added = dream(90, 300);
    const local = [added, second, first, { ...baseline[7] }, ...baseline.slice(10).reverse()];
    const remote = [dream(99, 900), ...baseline, added].map(row => ({ ...row, title: 'server' }));
    reads = 0;
    const result = mergeDreamSnapshot(baseline, local, remote);
    expect(reads).toBeLessThan(12 * baseline.length);
    // Row 7 is a distinct but equal object. It still accepts the server change.
    expect(result).toEqual([remote[0], remote[8], ...remote.slice(11, -1), first, second, added]);
  });

  it('preserves first-match and client identities when remote IDs alone are ambiguous', () => {
    const before = { ...dream(1, 10), clientRequestId: 'key' };
    const edited = { ...before, title: 'first edit' };
    const duplicate = { ...before, title: 'other edit' };
    expect(mergeDreamSnapshot([before], [edited, duplicate], [before])).toEqual([edited]);
    const pending = { ...dream(2), clientRequestId: 'key' };
    expect(mergeDreamSnapshot([before], [edited], [pending])).toEqual([edited]);
    expect(mergeDreamSnapshot([before], [pending], [before])).toEqual([pending]);
  });

  it('keeps local edits, additions and deletions while accepting unrelated server changes', () => {
    const baseline = [dream(1, 11), dream(2, 12), dream(3, 13)];
    const local = [{ ...baseline[0], title: 'local edit' }, baseline[2], dream(4)];
    const remote = [...baseline.slice(0, 2), { ...baseline[2], title: 'server edit' }, dream(5, 15)];
    const result = mergeDreamSnapshot(baseline, local, remote);
    expect(result).toEqual(expect.arrayContaining([
      local[0], local[2], { ...baseline[2], title: 'server edit' }, remote[3],
    ]));
    expect(result).toHaveLength(4);
    expect(result.some((row) => row.remoteId === 12)).toBe(false);
  });

  it('does not collapse separate remote rows with the same timestamp identifier', () => {
    const first = dream(1, 11);
    const second = dream(1, 12);
    expect(mergeDreamSnapshot([first, second], [{ ...first, title: 'local' }, second], [first, second]))
      .toEqual(expect.arrayContaining([{ ...first, title: 'local' }, second]));
  });

  it('matches a local create to its receipt by client request identity', () => {
    const local = { ...dream(1), clientRequestId: 'stable' };
    expect(mergeDreamSnapshot([], [local], [{ ...local, id: 2, remoteId: 12 }])).toEqual([local]);
  });
});

it('retains the device source when a clean server snapshot changes the formatted account', () => {
  const local = { ...dream(1, 11), captureOriginalTranscript: 'Original exchanges' };
  const remote = { ...dream(1, 11), transcript: 'Updated from another device' };
  expect(mergeDreamSnapshot([local], [local], [remote])).toEqual([
    { ...remote, captureOriginalTranscript: 'Original exchanges' },
  ]);
});


it('keeps a legacy local failure after reload but gives server outcomes precedence', () => {
  const cached = { ...dream(1, 11), imageGenerationFailed: true, analysisRequestId: 'same', imageJobErrorCode: 'FREE_IMAGE_ANALYSIS_CLAIM_PENDING' };
  const remote = { ...dream(1, 11), imageGenerationFailed: true, analysisRequestId: 'same' };
  expect(mergeDreamSnapshot([cached], [cached], [remote])[0].imageJobErrorCode).toBe(cached.imageJobErrorCode);
  expect(retainedImageJobError({ ...remote, imageJobErrorCode: 'AI_JOB_ATTEMPTS_EXHAUSTED' }, cached)).toBe('AI_JOB_ATTEMPTS_EXHAUSTED');
  expect(retainedImageJobError({ ...remote, imageJobErrorCode: undefined }, cached)).toBeUndefined();
  expect(retainedImageJobError({ ...remote, analysisRequestId: 'new-analysis' }, cached)).toBeUndefined();
  expect(retainedImageJobError({ ...remote, imageUrl: 'existing-image' }, cached)).toBeUndefined();
});
