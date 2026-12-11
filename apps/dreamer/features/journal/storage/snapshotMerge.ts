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

// A pending capture may match a receipt by its client ID, and duplicate receipts
// need the original first-match semantics. Only index unambiguous synced journals.
function indexReceipts(dreams: DreamAnalysis[]): Map<number, DreamAnalysis> | null {
  const receipts = new Map<number, DreamAnalysis>();
  for (const dream of dreams) {
    const id = dream.remoteId;
    if (id == null || !Number.isFinite(id) || receipts.has(id)) return null;
    receipts.set(id, dream);
  }
  return receipts;
}

const unchanged = (before: DreamAnalysis, after: DreamAnalysis) =>
  before === after || JSON.stringify(after) === JSON.stringify(before);

/** Apply only local changes since the read began, retaining unrelated server rows. */
export const mergeDreamSnapshot = (
  baseline: DreamAnalysis[],
  local: DreamAnalysis[],
  remote: DreamAnalysis[]
): DreamAnalysis[] => {
  let merged = retainCaptureSources(remote, local);
  const previous = indexReceipts(baseline);
  const current = previous && indexReceipts(local);
  if (previous && current && remote.every((row) => row.remoteId != null)) {
    // Keep the original three groups in order: unaffected server rows, edits in
    // baseline order, then new local rows. Remove all replaced rows in one pass.
    const changes = new Map<number, DreamAnalysis | undefined>();
    for (const [id, before] of previous) {
      const after = current.get(id);
      if (!after || !unchanged(before, after)) changes.set(id, after);
    }
    for (const [id, after] of current) {
      if (!previous.has(id)) changes.set(id, after);
    }
    if (!changes.size) return merged;
    const result = merged.filter((row) => row.remoteId == null || !changes.has(row.remoteId));
    for (const after of changes.values()) if (after) result.push(after);
    return result;
  }

  baseline.forEach((before) => {
    const after = local.find((dream) => sameIdentity(before, dream));
    if (!after || !unchanged(before, after)) {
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
