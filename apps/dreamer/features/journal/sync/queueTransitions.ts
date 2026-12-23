import { retainedImageJobError } from '../storage/snapshotMerge';
/** Journal queue transitions. No React, persistence or network side effects. */
import { type DreamTarget, matchesDreamTarget, resolveDreamTarget } from '@/apps/dreamer/core/dream/identity';
import type { DreamAnalysis, DreamMutation } from '@/apps/dreamer/core/types';
import type { SyncMutationResult } from './contracts';
import {
  applyDreamUpdateIntent,
  buildDreamMutationEntityKey,
  continuedConversation,
  createDreamUpdateIntent,
  generateUUID,
  getMutationDreamTarget,
  getMutationRemoteId,
  getQueuedEdit,
  hasDreamUpdateIntentConflict,
  hasSameWriting,
  mergeAuthoritativeDreamIdentity,
  normalizeDreamImages,
  removeDream,
  setDreamSyncState,
  settleAnalysisState,
  showRefusedEdit,
  startedFromCopy,
  upsertDream,
} from '@/apps/dreamer/core/dream/utils';

export const mergeServerDreamWithLocalState = (
  serverDream: DreamAnalysis,
  localDream?: DreamAnalysis
): DreamAnalysis =>
  setDreamSyncState(
    {
      ...serverDream,
      id: localDream?.id ?? serverDream.id,
      captureOriginalTranscript: localDream?.captureOriginalTranscript,
      memory: serverDream.memory ?? localDream?.memory,
      imageUpdatedAt: localDream?.imageUpdatedAt ?? serverDream.imageUpdatedAt,
      imageSource: localDream?.imageSource ?? serverDream.imageSource,
      imageJobId: localDream?.imageJobId,
      imageJobStatus: localDream?.imageJobStatus,
      imageJobRequestId: localDream?.imageJobRequestId,
      imageJobErrorCode: retainedImageJobError(serverDream, localDream),
      imageJobErrorMessage: localDream?.imageJobErrorMessage,
    },
    'clean',
    {
      lastSyncedAt: Date.now(),
      lastSyncError: undefined,
      conflictRemoteDream: undefined,
    }
  );

/** What an analysis gives a dream, apart from the name and the theme the person can change. */
const pickReading = ({
  interpretation, shareableQuote, symbols, emotions, reflectionQuestions, promptVersion,
  analysisTranscriptHash, isAnalyzed, analyzedAt, analysisStatus, analysisRequestId,
}: DreamAnalysis): Partial<DreamAnalysis> => ({
  interpretation, shareableQuote, symbols, emotions, reflectionQuestions, promptVersion,
  analysisTranscriptHash, isAnalyzed, analyzedAt, analysisStatus, analysisRequestId,
});

export const normalizeMutation = (mutation: DreamMutation, userScope?: string | null): DreamMutation => {
  const legacyMutation = mutation as DreamMutation & {
    dream?: DreamAnalysis;
    dreamId?: number;
    remoteId?: number;
    type?: DreamMutation['operation'];
  };
  const payload =
    mutation.payload && typeof mutation.payload === 'object'
      ? mutation.payload
      : {
          ...(legacyMutation.dream ? { dream: legacyMutation.dream } : {}),
          ...(legacyMutation.dreamId != null ? { dreamId: legacyMutation.dreamId } : {}),
          ...(legacyMutation.remoteId != null ? { remoteId: legacyMutation.remoteId } : {}),
        };
  const dream = payload.dream;
  const tombstone = payload.tombstone;
  const operation = mutation.operation ?? legacyMutation.type ?? 'update';
  const entityKey =
    mutation.entityKey ||
    (dream ? buildDreamMutationEntityKey(dream) : payload.remoteId != null
      ? `remote:${payload.remoteId}`
      : `local:${payload.dreamId ?? mutation.id}`);

  // The mutation receipt key is distinct from the dream's idempotency key.
  // Legacy guest migration uploads ID-less dreams using this deterministic key.
  const entityClientRequestId = dream?.clientRequestId ?? tombstone?.clientRequestId ??
    ((dream || tombstone) && getMutationRemoteId(mutation) == null ? `dream-${(dream ?? tombstone)!.id}` : undefined);
  const clientRequestId = mutation.clientRequestId || entityClientRequestId || generateUUID();
  const normalizedPayload = {
    ...payload,
    ...(dream ? { dream: { ...dream, clientRequestId: entityClientRequestId } } : {}),
    ...(tombstone
      ? { tombstone: { ...tombstone, clientRequestId: entityClientRequestId } }
      : {}),
  };

  return {
    ...mutation,
    version: 1,
    userScope: mutation.userScope || userScope || 'user:unknown',
    entityType: 'dream',
    entityKey,
    operation,
    clientRequestId,
    payload: normalizedPayload,
    clientUpdatedAt:
      mutation.clientUpdatedAt ||
      dream?.clientUpdatedAt ||
      tombstone?.clientUpdatedAt ||
      mutation.createdAt,
    status: mutation.status ?? 'pending',
    retryCount: mutation.retryCount ?? 0,
    type: operation,
    dream: normalizedPayload.dream,
    dreamId: normalizedPayload.dreamId,
    remoteId: normalizedPayload.remoteId,
  } as DreamMutation;
};

/** Renew a positively incomplete receipt, never an ambiguous network failure.
 * Keeping the queue ID and dream key stable makes restart/retry idempotent; the
 * acknowledged revision turns even a legacy create into a conflict-aware update.
 */
export const recoverIncompleteAck = (
  mutation: DreamMutation,
  result: SyncMutationResult,
  receiptId?: string
): DreamMutation => {
  const identity = result.status === 'failed' ? result.incompleteAck : undefined;
  if (!identity || !mutation.payload.dream || mutation.operation === 'delete') return mutation;
  const dream = { ...mutation.payload.dream, remoteId: identity.remoteId, revisionId: identity.revisionId };
  return normalizeMutation({
    ...mutation,
    clientRequestId: receiptId ?? generateUUID(),
    operation: 'update',
    entityKey: buildDreamMutationEntityKey(dream),
    baseRevision: identity.revisionId,
    // This edit now also carries the notes the server did not take from earlier ones, which its own
    // `before` does not list: moved to another row, it would lose them.
    before: undefined,
    payload: { ...mutation.payload, remoteId: identity.remoteId, dream },
  }, mutation.userScope);
};

/** What an edit must keep to be moved later: the fields it changed, as they were in `base`. */
export const valuesBeforeEdit = (base: DreamAnalysis, edited: DreamAnalysis): DreamMutation['before'] => {
  const { personalNoteChanges, ...changed } = createDreamUpdateIntent(base, edited);
  const fields = Object.keys(changed) as (keyof DreamAnalysis)[];
  if (personalNoteChanges) fields.push('personalNotes');
  const values = fields.map((field) => [field, base[field] ?? null] as const);
  // A picture held inside its field would weigh megabytes in the stored queue.
  if (values.some(([, value]) => typeof value === 'string' && value.startsWith('data:'))) return undefined;
  return Object.fromEntries(values);
};

/** The refused request already stored its picture: point to it instead of uploading the file again. */
const withUploadedImage = (mutation: DreamMutation, uploaded: ReadonlyMap<unknown, string>): DreamMutation => {
  const { before, payload } = mutation;
  const imageUrl = uploaded.get(payload.dream?.imageUrl);
  const replaced = uploaded.get(before?.imageUrl);
  return {
    ...mutation,
    ...(replaced ? { before: { ...before, imageUrl: replaced } } : {}),
    ...(imageUrl && payload.dream ? { payload: { ...payload, dream: { ...payload.dream, imageUrl, thumbnailUrl: imageUrl } } } : {}),
  };
};

/** Applies one queued change to a newer row of its dream; null when both changed the same thing. */
const moveQueuedChange = (mutation: DreamMutation, latest: DreamAnalysis): DreamMutation | null => {
  const { dream, tombstone } = mutation.payload;
  if (mutation.status === 'blocked') return null;
  // The server keeps its answer to each request: the same id would only return the conflict again.
  const again = { ...mutation, clientRequestId: generateUUID(), status: 'pending' as const, lastError: undefined };
  if (mutation.operation === 'delete') {
    if (!tombstone || !hasSameWriting(tombstone, latest)) return null;
    return { ...again, baseRevision: latest.revisionId, payload: { ...mutation.payload, tombstone: { ...tombstone, revisionId: latest.revisionId } } };
  }
  const edit = getQueuedEdit(mutation);
  if (!edit || !dream) return null;
  const intent = settleAnalysisState(edit.base, latest, edit.intent);
  if (hasDreamUpdateIntentConflict(edit.base, latest, intent)) return null;
  const onto = mergeServerDreamWithLocalState(latest, dream);
  let moved: DreamAnalysis;
  try {
    moved = applyDreamUpdateIntent(onto, intent);
  } catch {
    return null; // Together, the notes of both sides exceed what a dream can hold.
  }
  moved = setDreamSyncState(mergeAuthoritativeDreamIdentity(normalizeDreamImages({
    ...moved,
    clientUpdatedAt: Math.max(latest.clientUpdatedAt ?? 0, dream.clientUpdatedAt ?? 0),
  }), dream), 'pending');
  return {
    ...again,
    baseRevision: moved.revisionId,
    before: valuesBeforeEdit(onto, moved),
    payload: { ...mutation.payload, dream: moved },
  };
};

/**
 * A conflict settled in favour of this phone: the server's newest row with the person's refused
 * edits over it. What the dream received from elsewhere since stays: a conversation, a reading.
 */
export const keepOwnEdits = (
  queue: readonly DreamMutation[],
  local: DreamAnalysis,
  server: DreamAnalysis
): DreamAnalysis => {
  const edits = queue
    .filter((entry) => matchesDreamTarget(getMutationDreamTarget(entry), local))
    .map(getQueuedEdit);
  let kept: DreamAnalysis | undefined;
  if (edits.length) {
    try {
      kept = edits.reduce<DreamAnalysis | undefined>((dream, edit) => dream && edit
        ? applyDreamUpdateIntent(dream, settleAnalysisState(edit.base, dream, edit.intent), { force: true })
        : undefined, mergeServerDreamWithLocalState(server, local));
    } catch {
      kept = undefined; // Together, the notes of both sides exceed what a dream can hold.
    }
  }
  // A refused deletion holds edits never sent, and an edit queued by an older version does not
  // say what it changed: the whole copy is kept.
  kept ??= { ...local, ...(server.isAnalyzed && !local.isAnalyzed ? pickReading(server) : {}) };
  return {
    ...kept,
    chatHistory: continuedConversation(kept.chatHistory, server.chatHistory) ?? kept.chatHistory,
    revisionId: server.revisionId,
    updatedAt: server.updatedAt,
  };
};

/**
 * What the accepted changes teach the ones waiting behind them: the id of a dream just created, and
 * the new revision for the edits that started from the same copy. An edit made from another copy
 * keeps its base: with the new revision, its older row would pass for current. So does a refused
 * edit, which moves onto the row it was refused for.
 */
export const followAcceptedChanges = (
  queue: readonly DreamMutation[],
  sent: readonly DreamMutation[],
  results: readonly SyncMutationResult[]
): DreamMutation[] => {
  const resultsById = new Map(results.map((result) => [result.mutationId, result]));
  const accepted = sent.flatMap((mutation) => {
    const result = resultsById.get(mutation.id);
    const identity = result?.status === 'ack'
      ? { remoteId: result.remoteId, revisionId: result.dream?.revisionId } : result?.incompleteAck;
    return identity?.remoteId != null ? [{ mutation, identity }] : [];
  });
  return queue.map((entry, index) => {
    const needsId = entry.operation !== 'create' && getMutationRemoteId(entry) == null;
    if (!needsId && (entry.operation !== 'update' || resultsById.get(entry.id)?.status === 'conflict')) return entry;
    const followed = accepted.filter(({ mutation }) =>
      matchesDreamTarget(getMutationDreamTarget(mutation), getMutationDreamTarget(entry)) && (needsId
        ? mutation.operation === 'create'
        : startedFromCopy(entry, mutation.baseRevision) && queue.findIndex(({ id }) => id === mutation.id) < index)).at(-1);
    if (!followed) return entry;
    const { remoteId, revisionId = entry.baseRevision } = followed.identity;
    return {
      ...entry,
      baseRevision: revisionId,
      payload: {
        ...entry.payload,
        remoteId,
        ...(entry.payload.dream ? { dream: { ...entry.payload.dream, remoteId, revisionId } } : {}),
      },
    };
  });
};

/**
 * The queued edits to send again after a conflict that is not one: the server row moved on only in
 * fields they left alone, as after a chat turn. Every waiting edit of the dream moves, in order,
 * each onto the result of the previous one. If one of them really conflicts, none moves and the
 * conflict is shown. A deletion moves in the same way while the writing it deletes is unchanged.
 */
export const moveConflictedEdits = (
  queue: readonly DreamMutation[],
  results: readonly SyncMutationResult[]
): DreamMutation[] => {
  const resultsById = new Map(results.map((result) => [result.mutationId, result]));
  const statusOf = (entry: DreamMutation) => resultsById.get(entry.id)?.status;
  // The last refusal of a dream holds its newest row.
  const newestRows = new Map(results.flatMap((result) =>
    result.status === 'conflict' && result.dream?.remoteId != null ? [[result.dream.remoteId, result.dream] as const] : []));
  return [...newestRows.values()].flatMap((row) => {
    const edits = queue.filter((entry) => matchesDreamTarget(getMutationDreamTarget(entry), row));
    const waiting = edits.slice(edits.filter((entry) => statusOf(entry) === 'ack').length);
    // An accepted edit left in there was made after a refused one: moved past it, the older would undo it.
    if (waiting.some((entry) => statusOf(entry) === 'ack' || statusOf(entry) === 'failed')) return [];
    const uploaded = new Map(waiting.flatMap((entry) => {
      const stored = resultsById.get(entry.id)?.uploadedImageUrl;
      return stored ? [[entry.payload.dream?.imageUrl, stored] as const] : [];
    }));
    let latest = row;
    const moved: DreamMutation[] = [];
    for (const entry of waiting) {
      const next = moveQueuedChange(entry, latest);
      if (!next) return [];
      moved.push(next);
      latest = next.payload.dream ?? latest;
    }
    return moved.map((entry) => withUploadedImage(entry, uploaded));
  });
};

export const isRetryableMutation = (mutation: DreamMutation): boolean =>
  mutation.status === 'pending' || mutation.status === 'sending' || mutation.status === 'failed';

/** Whether the queue still has to create this dream: that answer brings its id and its first revision. */
export const hasWaitingCreation = (queue: readonly DreamMutation[], target: DreamTarget): boolean =>
  queue.some((entry) => entry.operation === 'create' && isRetryableMutation(entry) &&
    matchesDreamTarget(getMutationDreamTarget(entry), target));

/** First wait before a failed change is replayed on its own; it doubles after each further failure. */
export const JOURNAL_RETRY_BASE_MS = 15_000;
export const JOURNAL_RETRY_MAX_MS = 15 * 60_000;
/**
 * Failures after which a change stops asking for a timer. It is still replayed
 * by the ordinary triggers (foreground, connectivity, another save, the user's
 * retry), so a change the server keeps refusing cannot keep the device busy.
 */
export const JOURNAL_AUTOMATIC_RETRIES = 8;

/**
 * How long until the queue should be replayed without waiting for an unrelated
 * trigger, or null when no failed change is still due an automatic attempt.
 */
export function nextJournalRetryDelayMs(mutations: readonly DreamMutation[], now: number = Date.now()): number | null {
  let earliest: number | null = null;
  for (const mutation of mutations) {
    if (mutation.status !== 'failed' || mutation.retryCount < 1 || mutation.retryCount > JOURNAL_AUTOMATIC_RETRIES) continue;
    const wait = Math.min(JOURNAL_RETRY_BASE_MS * 2 ** (mutation.retryCount - 1), JOURNAL_RETRY_MAX_MS);
    // A clock moved back must not postpone the attempt beyond one full wait.
    const lastAttemptAt = Math.min(mutation.lastAttemptAt ?? now, now);
    const dueAt = lastAttemptAt + wait;
    earliest = earliest === null ? dueAt : Math.min(earliest, dueAt);
  }
  return earliest === null ? null : Math.max(0, earliest - now);
}

export const applyAckedMutation = (
  list: DreamAnalysis[],
  mutation: DreamMutation,
  result: SyncMutationResult
): DreamAnalysis[] => {
  if (mutation.operation === 'delete') {
    return removeDream(
      list,
      getMutationDreamTarget(mutation),
      result.remoteId ?? getMutationRemoteId(mutation)
    );
  }

  if (!result.dream) {
    return list;
  }

  const saved = mergeServerDreamWithLocalState(result.dream, mutation.payload.dream);
  // A request sent twice gets the answer stored the first time, which can be older than an exchange
  // the phone received since. A conversation only grows: the longer one holds the other.
  const chatHistory = continuedConversation(saved.chatHistory,
    resolveDreamTarget(list, getMutationDreamTarget(mutation))?.chatHistory ?? []) ?? saved.chatHistory;
  return upsertDream(list, chatHistory === saved.chatHistory ? saved : { ...saved, chatHistory });
};

export const applyFailedMutation = (
  list: DreamAnalysis[],
  mutation: DreamMutation,
  syncState: 'failed' | 'conflict',
  error?: string,
  remoteDream?: DreamAnalysis,
  refusedEdits: readonly DreamMutation[] = [mutation]
): DreamAnalysis[] => {
  const copy = mutation.payload.dream ?? mutation.payload.tombstone ?? remoteDream;
  if (!copy) {
    return list;
  }

  const existingDream = resolveDreamTarget(list, copy);
  const localDream = syncState === 'conflict' && remoteDream && mutation.payload.dream
    ? refusedEdits.reduce((row, edit) => showRefusedEdit(edit, row), mergeServerDreamWithLocalState(remoteDream, existingDream ?? copy))
    : copy;

  const nextDream = setDreamSyncState(
    {
      ...existingDream,
      ...localDream,
      remoteId: localDream.remoteId ?? existingDream?.remoteId ?? remoteDream?.remoteId,
      revisionId: localDream.revisionId ?? existingDream?.revisionId ?? remoteDream?.revisionId,
      updatedAt: localDream.updatedAt ?? existingDream?.updatedAt ?? remoteDream?.updatedAt,
    },
    syncState,
    {
      lastSyncError: error,
      conflictRemoteDream: syncState === 'conflict' ? remoteDream : undefined,
    }
  );

  return upsertDream(list, nextDream);
};
