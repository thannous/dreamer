import { matchesDreamTarget as sameIdentity } from '@/apps/dreamer/core/dream/identity';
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
  if (remote.length <= 1 || local.length <= 1) {
    return remote.map(dream => retainCaptureSource(dream, local.find(candidate => sameIdentity(candidate, dream))));
  }
  // A server row can match a cached receipt by remote ID or an unsynced capture
  // by client request ID. Keep the earliest position across both, as find() did.
  const receipts = new Map<number, number>();
  const pendingCaptures = new Map<string, number>();
  for (let index = local.length - 1; index >= 0; index--) {
    const candidate = local[index];
    if (candidate.remoteId != null) receipts.set(candidate.remoteId, index);
    else if (candidate.clientRequestId) pendingCaptures.set(candidate.clientRequestId, index);
  }

  return remote.map((dream) => {
    // A concurrent merge can also supply device-only rows with legacy identities.
    const cached = dream.remoteId == null
      ? local.find((candidate) => sameIdentity(candidate, dream))
      : local[Math.min(
        receipts.get(dream.remoteId) ?? local.length,
        pendingCaptures.get(dream.clientRequestId ?? '') ?? local.length
      )];
    return retainCaptureSource(dream, cached);
  });
}

/** Apply only local changes since the read began, retaining unrelated server rows. */
export const mergeDreamSnapshot = (
  baseline: DreamAnalysis[],
  local: DreamAnalysis[],
  remote: DreamAnalysis[]
): DreamAnalysis[] => {
  let merged = retainCaptureSources(remote, local);
  baseline.forEach((before) => {
    const after = local.find((dream) => sameIdentity(before, dream));
    if (!after || JSON.stringify(after) !== JSON.stringify(before)) {
      merged = merged.filter((dream) => !sameIdentity(before, dream));
      if (after) merged.push(after);
    }
  });
  local.forEach((dream) => {
    if (!baseline.some((before) => sameIdentity(before, dream))) {
      merged = merged.filter((remoteDream) => !sameIdentity(remoteDream, dream));
      merged.push(dream);
    }
  });
  return merged;
};
