import { indexDreamTargets, matchesDreamTarget } from '@/apps/dreamer/core/dream/identity';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';

/** Server failures win. A legacy server without the new column keeps a matching cached reason. */
export function retainedImageJobError(remote: DreamAnalysis, local?: DreamAnalysis): string | undefined {
  if (remote.imageUrl || !remote.imageGenerationFailed) return undefined;
  if (Object.prototype.hasOwnProperty.call(remote, 'imageJobErrorCode')) return remote.imageJobErrorCode;
  return remote.analysisRequestId === local?.analysisRequestId ? local?.imageJobErrorCode : undefined;
}

function retainCaptureSource(dream: DreamAnalysis, cached?: DreamAnalysis): DreamAnalysis {
  const transcript = cached?.captureOriginalTranscript;
  if (!dream.imageGenerationFailed && (!transcript || transcript === dream.captureOriginalTranscript)) return dream;
  return {
    ...dream,
    ...(transcript ? { captureOriginalTranscript: transcript } : {}),
    ...(dream.imageGenerationFailed ? { imageJobErrorCode: retainedImageJobError(dream, cached) } : {}),
  };
}

/** Device-only capture sources and legacy diagnostics survive a remote refresh. */
export function retainCaptureSources(remote: DreamAnalysis[], local: DreamAnalysis[]): DreamAnalysis[] {
  if (!local.some(row => row.captureOriginalTranscript || row.imageJobErrorCode !== undefined)) {
    if (!remote.some(row => row.imageGenerationFailed)) return remote;
    return remote.map(row => retainCaptureSource(row));
  }
  const lookup = indexDreamTargets(local);
  return remote.map(row => retainCaptureSource(row, local[lookup(row)]));
}

const unchanged = (before: DreamAnalysis, after: DreamAnalysis) =>
  before === after || JSON.stringify(after) === JSON.stringify(before);

/** Apply only local changes since the read began, retaining unrelated server rows. */
export const mergeDreamSnapshot = (
  baseline: DreamAnalysis[],
  local: DreamAnalysis[],
  remote: DreamAnalysis[]
): DreamAnalysis[] => {
  const merged = retainCaptureSources(remote, local);
  const current = indexDreamTargets(local);
  const matched = new Uint8Array(local.length);
  const removed: DreamAnalysis[] = [];
  const replacements: (DreamAnalysis | undefined)[] = [];
  for (const before of baseline) {
    const position = current(before);
    if (position >= 0) matched[position] = 1;
    const after = local[position];
    if (!after || !unchanged(before, after)) {
      removed.push(before);
      replacements.push(after);
    }
  }
  // Most rows already matched above. Only a second unmatched row warrants
  // indexing the baseline (a duplicate can still have a match there).
  let previous: ReturnType<typeof indexDreamTargets> | undefined;
  let scanned = false;
  for (let i = 0; i < local.length; i++) {
    if (matched[i]) continue;
    const row = local[i];
    if (scanned) previous ??= indexDreamTargets(baseline);
    scanned = true;
    if (previous ? previous(row) < 0 : !baseline.some(before => matchesDreamTarget(before, row))) {
      removed.push(row);
      replacements.push(row);
    }
  }
  if (!removed.length) return merged;

  // Each operation removes *all* matches, then appends its replacement. A
  // pending capture can match two different receipts that don't match each
  // other. Look up the last removal, including for previously appended rows.
  const last = indexDreamTargets(removed.reverse());
  const result = merged.filter(row => last(row) < 0);
  for (let i = 0; i < replacements.length; i++) {
    const row = replacements[i];
    if (!row) continue;
    const removal = last(row);
    if (removal < 0 || removal >= removed.length - 1 - i) result.push(row);
  }
  return result;
};
