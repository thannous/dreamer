/** Durable Journal replay engine. No React, native storage or network imports. */
import { normalizeMutation, isRetryableMutation, applyAckedMutation, applyFailedMutation, followAcceptedChanges, hasWaitingCreation, moveConflictedEdits, recoverIncompleteAck } from './queueTransitions';
import { type DreamTarget, matchesDreamTarget, getDreamIdentityKey } from '@/apps/dreamer/core/dream/identity';
import { DreamPersistenceError } from '../storage/storageRead';
import type { DreamAnalysis, DreamMutation } from '@/apps/dreamer/core/types';
import type { SyncMutationResult } from './contracts';
import { type DreamListUpdater, generateMutationId, getMutationDreamTarget, getMutationRemoteId, resolveDreamListUpdater, upsertDream, generateUUID } from '@/apps/dreamer/core/dream/utils';
import type { recordSyncReplayMetrics as recordMetrics, reportSyncQueueMetrics as reportMetrics } from './observability';

export type JournalSyncOptions = {
  canUseRemoteSync: boolean;
  hasNetwork: boolean;
  userScope?: string | null;
  persistRemoteDreams: (updater: DreamListUpdater) => Promise<void>;
  resolveRemoteId: (dreamId: DreamTarget) => number | undefined;
  remoteSnapshot?: { userScope: string | null; dreams: DreamAnalysis[] } | null;
  initialMutations?: DreamMutation[];
  initialMutationsLoaded?: boolean;
  initialMutationsScope?: string | null;
};

export type JournalSyncDependencies = {
  savePendingDreamMutations: (mutations: DreamMutation[], scope?: string | null) => Promise<void>;
  createDreamInSupabase: (dream: DreamAnalysis, userId: string) => Promise<DreamAnalysis>;
  updateDreamInSupabase: (dream: DreamAnalysis) => Promise<DreamAnalysis>;
  deleteDreamFromSupabase: (remoteId: number) => Promise<void>;
  syncDreamMutationsInSupabase?: (mutations: DreamMutation[], userId: string, options?: { keepLocalImageOnUploadFailure?: boolean }) => Promise<SyncMutationResult[]>;
  /** False while the token of the signed-in account cannot be renewed. */
  canSendForAccount?: () => Promise<boolean>;
  reportSyncQueueMetrics: typeof reportMetrics;
  recordSyncReplayMetrics: typeof recordMetrics;
  logger: {
    warn: (message: string, error?: unknown) => void;
    debug?: (message: string) => void;
  };
};

export function matchesInitialJournalScope({ initialMutations = [], initialMutationsLoaded = true,
  userScope, initialMutationsScope = userScope }: JournalSyncOptions): boolean {
  return initialMutationsLoaded && initialMutationsScope === userScope &&
    initialMutations.every((mutation) => !userScope || !mutation.userScope || mutation.userScope === userScope);
}

/** Per run: a chat turn changes the server row when it starts and again when it ends. */
const MAX_EDIT_MOVES = 2;

/** The base of an edit made from no row of the server: never the current one, so it cannot replace it unseen. */
const NO_REVISION = 'none';

const cell = <T>(current: T): { current: T } => ({ current });

export function createJournalSyncEngine(dependencies: JournalSyncDependencies, initialOptions: JournalSyncOptions) {
  const { savePendingDreamMutations, createDreamInSupabase, updateDreamInSupabase,
    deleteDreamFromSupabase, syncDreamMutationsInSupabase, canSendForAccount, reportSyncQueueMetrics,
    recordSyncReplayMetrics, logger } = dependencies;
  const { userScope, initialMutations = [] } = initialOptions;
  const initialSnapshotMatchesScope = matchesInitialJournalScope(initialOptions);
  const pendingMutationsRef = cell<DreamMutation[]>(
    initialSnapshotMatchesScope
      ? initialMutations.map((mutation) => normalizeMutation(mutation, userScope))
      : []
  );
  const resolveSnapshotDependenciesRef = cell<(() => void) | null>(null);
  // Only entries proven never attempted may be cancelled during durable preparation.
  const preparingCreatesRef = cell(new Set<string>());
  const syncTokenRef = cell(0);
  const flights = new Set<{ mutations: DreamMutation[]; promise: Promise<void> }>();
  const mountedRef = cell(true);
  const mutationsLoadedRef = cell(initialSnapshotMatchesScope);
  const mutationScopeRef = cell(userScope);
  const activeUserScopeRef = cell(userScope);
  const mutationWriteTailsRef = cell<Map<string, Promise<void>>>(new Map());

  const activate = (userScope: JournalSyncOptions['userScope'], initialSnapshotMatchesScope: boolean) => {
    activeUserScopeRef.current = userScope;
    if (mutationScopeRef.current !== userScope) {
      mutationScopeRef.current = userScope;
      pendingMutationsRef.current = [];
      syncTokenRef.current += 1;
      // An old account's unresolved request must not hold the new account hostage.
      flights.clear();
      preparingCreatesRef.current.clear();
    }
    mutationsLoadedRef.current = initialSnapshotMatchesScope;
  };

  // Bindings create closures only. Scope changes become active after React commits.
  const bindPersistence = ({ canUseRemoteSync, userScope }:
    Pick<JournalSyncOptions, 'canUseRemoteSync' | 'userScope'>) => {
    const persistPendingMutations = async (mutations: DreamMutation[]) => {
      if (activeUserScopeRef.current !== userScope) {
        throw new DreamPersistenceError('read', 'remote-cache');
      }
      if (!mutationsLoadedRef.current) {
        throw new DreamPersistenceError('read', 'remote-cache');
      }
      if (
        userScope &&
        mutations.some((mutation) => mutation.userScope && mutation.userScope !== userScope)
      ) {
        throw new DreamPersistenceError('read', 'remote-cache');
      }
      const normalized = mutations.map((mutation) => normalizeMutation(mutation, userScope));
      pendingMutationsRef.current = normalized;
      reportSyncQueueMetrics({
        alertOnStalePending: canUseRemoteSync,
        mutations: normalized,
        reason: 'persist_pending_mutations',
        userScope,
      });
      if (!canUseRemoteSync) return;
      const scopeKey = userScope ?? 'anonymous';
      const previous = mutationWriteTailsRef.current.get(scopeKey) ?? Promise.resolve();
      const run = previous
        .catch(() => undefined)
        .then(() => savePendingDreamMutations(normalized, userScope));
      mutationWriteTailsRef.current.set(
        scopeKey,
        run.then(
          () => undefined,
          () => undefined
        )
      );
      try {
        await run;
        if (mountedRef.current && activeUserScopeRef.current === userScope) {
          resolveSnapshotDependenciesRef.current?.();
        }
      } catch {
        throw new DreamPersistenceError('write', 'remote-cache');
      }
    };

    const setPendingMutations = (mutations: DreamMutation[]) => {
      if (activeUserScopeRef.current !== userScope) return;
      if (
        userScope &&
        mutations.some((mutation) => mutation.userScope && mutation.userScope !== userScope)
      ) {
        throw new DreamPersistenceError('read', 'remote-cache');
      }
      const normalized = mutations.map((mutation) => normalizeMutation(mutation, userScope));
      pendingMutationsRef.current = normalized;
      reportSyncQueueMetrics({
        alertOnStalePending: canUseRemoteSync,
        mutations: normalized,
        reason: 'hydrate_pending_mutations',
        userScope,
      });
      resolveSnapshotDependenciesRef.current?.();
    };


    const appendPendingMutation = async (mutation: DreamMutation) => {
      const current = pendingMutationsRef.current;
      if (mutation.operation === 'delete') {
        const neverSentCreate = current.find((entry) =>
          matchesDreamTarget(getMutationDreamTarget(entry), getMutationDreamTarget(mutation)) &&
          entry.operation === 'create' && (preparingCreatesRef.current.has(entry.id) ||
            (entry.status === 'pending' && entry.lastAttemptAt == null && entry.retryCount === 0))
        );
        await persistPendingMutations([
          ...current.filter((entry) => !matchesDreamTarget(getMutationDreamTarget(entry), getMutationDreamTarget(mutation))),
          ...(neverSentCreate ? [] : [mutation]),
        ]);
        return;
      }
      const existingIndex = mutation.operation === 'create'
        ? current.findIndex((entry) =>
          entry.operation === 'create' &&
          entry.userScope === mutation.userScope &&
          entry.clientRequestId === mutation.clientRequestId
        )
        : -1;
      if (existingIndex >= 0) {
        const existing = current[existingIndex];
        const retried = {
          ...mutation,
          // A server receipt refers to the original mutation ID even after retry.
          id: existing.id,
          createdAt: existing.createdAt,
          retryCount: existing.retryCount,
          lastAttemptAt: existing.lastAttemptAt ?? mutation.lastAttemptAt,
        };
        await persistPendingMutations(current.map((entry, index) =>
          index === existingIndex ? retried : entry
        ));
        return;
      }
      await persistPendingMutations([...current, mutation]);
    };

    const queueOfflineOperation = async (mutation: DreamMutation, updater: DreamListUpdater, persistRemoteDreams: JournalSyncOptions['persistRemoteDreams']) => {
      await appendPendingMutation(normalizeMutation(mutation, userScope));
      // While this edit was being stored, the answer to an earlier one may have moved it onto a newer server row.
      const queued = pendingMutationsRef.current.find((entry) => entry.id === mutation.id);
      const moved = queued?.baseRevision !== mutation.baseRevision ? queued?.payload.dream : undefined;
      await persistRemoteDreams(moved ? (prev) => upsertDream(resolveDreamListUpdater(updater, prev), moved) : updater);
    };

    const clearQueuedMutationsForDream = async (dreamId: DreamTarget): Promise<boolean> => {
      if (typeof dreamId === 'number') {
        const keys = new Set(pendingMutationsRef.current.filter((entry) =>
          matchesDreamTarget(getMutationDreamTarget(entry), dreamId)
        ).map((entry) => getDreamIdentityKey(getMutationDreamTarget(entry))));
        if (keys.size > 1) throw new Error('Dream identity is ambiguous or missing');
      }
      const filtered = pendingMutationsRef.current.filter((mutation) => !matchesDreamTarget(getMutationDreamTarget(mutation), dreamId));
      const changed = filtered.length !== pendingMutationsRef.current.length;
      if (changed) {
        await persistPendingMutations(filtered);
      }
      return changed;
    };

    const retryDreamMutations = async (dreamId: DreamTarget): Promise<boolean> => {
      if (typeof dreamId === 'number') {
        const keys = new Set(pendingMutationsRef.current.filter((entry) =>
          matchesDreamTarget(getMutationDreamTarget(entry), dreamId)
        ).map((entry) => getDreamIdentityKey(getMutationDreamTarget(entry))));
        if (keys.size > 1) throw new Error('Dream identity is ambiguous or missing');
      }
      let matched = false;
      const nextQueue: DreamMutation[] = pendingMutationsRef.current.map((mutation) => {
        if (
          !matchesDreamTarget(getMutationDreamTarget(mutation), dreamId) ||
          !['pending', 'sending', 'failed'].includes(mutation.status)
        ) {
          return mutation;
        }

        matched = true;
        return {
          ...mutation,
          status: 'pending',
          lastError: undefined,
        };
      });

      if (!matched) {
        return false;
      }

      await persistPendingMutations(nextQueue);
      return true;
    };

    const hydrate = (initialMutations: DreamMutation[], initialSnapshotMatchesScope: boolean) => {
      if (!initialSnapshotMatchesScope || activeUserScopeRef.current !== userScope) return;
      const current = pendingMutationsRef.current.map((mutation) => normalizeMutation(mutation, userScope));
      const mergedById = new Map<string, DreamMutation>();
      const deletions = current.filter((entry) => entry.operation === 'delete');
      [...initialMutations.filter((entry) => entry.operation === 'delete' || !deletions.some((deleted) => matchesDreamTarget(getMutationDreamTarget(entry), getMutationDreamTarget(deleted)))).map((mutation) => normalizeMutation(mutation, userScope)), ...current].forEach((mutation) => {
        mergedById.set(mutation.id, mutation);
      });

      const merged = Array.from(mergedById.values()).sort(
        (a, b) => a.clientUpdatedAt - b.clientUpdatedAt
      );

      const changed =
        merged.length !== current.length ||
        merged.some((mutation, index) => mutation.id !== current[index]?.id);

      if (changed) {
        setPendingMutations(merged);
        void persistPendingMutations(merged).catch(() => {
          logger.warn('Pending dream changes could not be persisted');
        });
      }
    };

    return {
      pendingMutationsRef, persistPendingMutations, queueOfflineOperation,
      clearQueuedMutationsForDream, retryDreamMutations, generateMutationId,
      setPendingMutations, hydrate
    };
  };

  const bind = ({ canUseRemoteSync, hasNetwork, userScope, persistRemoteDreams }:
    Pick<JournalSyncOptions, 'canUseRemoteSync' | 'hasNetwork' | 'userScope' | 'persistRemoteDreams'>,
    user: { id: string } | null | undefined,
    persistence = bindPersistence({ canUseRemoteSync, userScope })) => {
    const { persistPendingMutations } = persistence;
    const replayPendingMutations = async (target: DreamTarget | undefined, movesLeft: number): Promise<void> => {
      if (!pendingMutationsRef.current.length && !flights.size) return;
      const deferredReason = !canUseRemoteSync || !user ? 'session_unavailable'
        : !hasNetwork ? 'offline_snapshot'
          : activeUserScopeRef.current !== userScope ? 'account_changed' : null;
      if (deferredReason || !user) {
        logger.warn('Journal sync deferred', { reason: deferredReason, pendingCount: pendingMutationsRef.current.length });
        return;
      }
      // Ask before anything is marked as sent: waiting for the token is not a failed attempt,
      // and must not use up the tries after which a dream leaves without its picture.
      if (canSendForAccount && !await canSendForAccount()) {
        logger.warn('Journal sync deferred', { reason: 'session_unavailable', pendingCount: pendingMutationsRef.current.length });
        return;
      }

      // Wait only for receipts that can affect this identity. A background
      // batch containing the target remains a dependency until its response.
      const matchesTarget = (entry: DreamMutation) => target === undefined ||
        matchesDreamTarget(getMutationDreamTarget(entry), target);
      for (;;) {
        const dependencies = [...flights].filter(flight => flight.mutations.some(matchesTarget));
        if (!dependencies.length) break;
        await Promise.all(dependencies.map(flight => flight.promise));
        if (!mountedRef.current || activeUserScopeRef.current !== userScope) return;
      }
      if (!mountedRef.current || activeUserScopeRef.current !== userScope) return;
      const eligibleMutations = pendingMutationsRef.current.filter((entry) => matchesTarget(entry) &&
        isRetryableMutation(entry) &&
        (!['delete', 'update'].includes(entry.operation) || getMutationRemoteId(entry) != null));
      if (!eligibleMutations.length) return;
      const currentToken = syncTokenRef.current;
      const flight = { mutations: eligibleMutations, promise: Promise.resolve() as Promise<void> };

      const markMutationState = (
        mutation: DreamMutation,
        status: DreamMutation['status'],
        extras: Partial<Pick<DreamMutation, 'lastError' | 'lastAttemptAt' | 'retryCount'>> = {}
      ): DreamMutation => ({
        ...mutation,
        status,
        lastError: extras.lastError,
        lastAttemptAt: extras.lastAttemptAt ?? Date.now(),
        retryCount: extras.retryCount ?? mutation.retryCount,
      });

      const applyFailureToLatestDream = (
        list: DreamAnalysis[],
        sent: DreamMutation,
        state: 'failed' | 'conflict',
        message: string,
        remoteDream?: DreamAnalysis,
        acceptedIds?: ReadonlySet<string>
      ): DreamAnalysis[] => {
        const queue = pendingMutationsRef.current;
        const sentIndex = queue.findIndex(entry => entry.id === sent.id);
        if (sentIndex < 0) return list;
        // Rehydration or an edit can place newer durable content behind an
        // in-flight create/update. Its failure only changes sync metadata;
        // it must not restore the earlier payload over that newer intent.
        const isOfDream = (entry: DreamMutation) =>
          matchesDreamTarget(getMutationDreamTarget(entry), getMutationDreamTarget(sent));
        const latest = queue.slice(sentIndex).filter(isOfDream).at(-1) ?? sent;
        if (latest.operation === 'delete' && latest.id !== sent.id) return list;
        return applyFailedMutation(list, latest, state, message, remoteDream,
          queue.filter(entry => isOfDream(entry) && !acceptedIds?.has(entry.id)));
      };

      let resolvedDependencies = false;
      let movedDreams: DreamTarget[] = [];
      const syncPromise = (async () => {
        const startedAt = Date.now();
        const sendingIds = new Set(eligibleMutations.map((mutation) => mutation.id));
        const sendingQueue = pendingMutationsRef.current.map((mutation) =>
          sendingIds.has(mutation.id) ? markMutationState(mutation, 'sending') : mutation
        );
        eligibleMutations.forEach((mutation) => {
          if (mutation.operation === 'create' && mutation.status === 'pending' &&
            mutation.lastAttemptAt == null && mutation.retryCount === 0) {
            preparingCreatesRef.current.add(mutation.id);
          }
        });
        let networkStarted = false;
        try {
          await persistPendingMutations(sendingQueue);
          if (!mountedRef.current || syncTokenRef.current !== currentToken || activeUserScopeRef.current !== userScope) return;
          // A deletion can cancel a never-sent create while its sending marker is being saved.
          const stillQueued = eligibleMutations.filter((mutation) =>
            pendingMutationsRef.current.some((entry) => entry.id === mutation.id));
          eligibleMutations.splice(0, eligibleMutations.length, ...stillQueued);
          if (!eligibleMutations.length) return;
          eligibleMutations.forEach(mutation => preparingCreatesRef.current.delete(mutation.id));
          networkStarted = true;
          const canUseBatchSync = userScope && typeof syncDreamMutationsInSupabase === 'function';
          const received = canUseBatchSync
            // A thrown upload keeps these mutations queued with their retry count,
            // so a picture Storage could not take is tried again, then let go.
            ? await syncDreamMutationsInSupabase(eligibleMutations, user.id, { keepLocalImageOnUploadFailure: true })
            : await (async (): Promise<SyncMutationResult[]> => {
              const legacyResults: SyncMutationResult[] = [];
              const workingMutations = eligibleMutations.map((mutation) => normalizeMutation(mutation, userScope));

              for (let index = 0; index < workingMutations.length; index += 1) {
                if (!mountedRef.current || syncTokenRef.current !== currentToken || activeUserScopeRef.current !== userScope) return legacyResults;
                const mutation = workingMutations[index];

                if (mutation.operation === 'create' && mutation.payload.dream) {
                  const dream = await createDreamInSupabase(mutation.payload.dream, user.id);
                  legacyResults.push({
                    mutationId: mutation.id,
                    clientRequestId: mutation.clientRequestId,
                    operation: mutation.operation,
                    status: 'ack',
                    dream,
                    remoteId: dream.remoteId,
                  });

                  workingMutations.slice(index + 1).forEach((entry) => {
                    const sameDream = matchesDreamTarget(getMutationDreamTarget(entry), getMutationDreamTarget(mutation));
                    if (!sameDream || dream.remoteId == null) {
                      return;
                    }

                    if (entry.payload.dream) {
                      entry.payload = {
                        ...entry.payload,
                        dream: {
                          ...entry.payload.dream,
                          remoteId: dream.remoteId,
                        },
                      };
                    } else {
                      entry.payload = {
                        ...entry.payload,
                        remoteId: dream.remoteId,
                      };
                    }
                  });
                  continue;
                }

                if (mutation.operation === 'update' && mutation.payload.dream) {
                  const remoteId = mutation.payload.dream.remoteId ?? mutation.payload.remoteId;
                  if (remoteId == null) {
                    legacyResults.push({
                      mutationId: mutation.id,
                      clientRequestId: mutation.clientRequestId,
                      operation: mutation.operation,
                      status: 'failed',
                      error: 'Missing remote id for update',
                    });
                    continue;
                  }

                  const dream = await updateDreamInSupabase({
                    ...mutation.payload.dream,
                    remoteId,
                  });
                  legacyResults.push({
                    mutationId: mutation.id,
                    clientRequestId: mutation.clientRequestId,
                    operation: mutation.operation,
                    status: 'ack',
                    dream,
                    remoteId: dream.remoteId,
                  });
                  continue;
                }

                if (mutation.operation === 'delete') {
                  const remoteId = mutation.payload.remoteId ?? mutation.payload.tombstone?.remoteId;
                  if (remoteId == null) {
                    legacyResults.push({
                      mutationId: mutation.id,
                      clientRequestId: mutation.clientRequestId,
                      operation: mutation.operation,
                      status: 'failed',
                      error: 'Missing remote id for delete',
                    });
                    continue;
                  }
                  await deleteDreamFromSupabase(remoteId);
                  legacyResults.push({
                    mutationId: mutation.id,
                    clientRequestId: mutation.clientRequestId,
                    operation: mutation.operation,
                    status: 'ack',
                    remoteId,
                  });
                  continue;
                }

                legacyResults.push({
                  mutationId: mutation.id,
                  clientRequestId: mutation.clientRequestId,
                  operation: mutation.operation,
                  status: 'failed',
                  error: 'Malformed mutation payload',
                });
              }

              return legacyResults;
            })();

          if (!mountedRef.current || syncTokenRef.current !== currentToken) {
            return;
          }

          // Queue and journal move in the same step: an edit made from here on starts from the
          // server's row, never from the copy it replaces.
          let foundIds = false;
          const followAccepted = () => {
            const queue = pendingMutationsRef.current;
            const followed = followAcceptedChanges(queue, eligibleMutations, received);
            foundIds ||= followed.some((mutation, index) => getMutationRemoteId(mutation) !== getMutationRemoteId(queue[index]));
            return followed;
          };
          const followed = followAccepted();
          const movedEdits = new Map((movesLeft > 0 ? moveConflictedEdits(followed, received) : [])
            .map((mutation) => [mutation.id, mutation]));
          pendingMutationsRef.current = followed.map((mutation) => movedEdits.get(mutation.id) ?? mutation);
          const results = received.filter((result) => !movedEdits.has(result.mutationId));
          const resultsById = new Map(results.map((result) => [result.mutationId, result]));
          const recoveryReceiptIds = new Map(results.filter(result => result.incompleteAck)
            .map(result => [result.mutationId, generateUUID()]));
          // A later acknowledged full notes snapshot replaces an earlier incomplete
          // write. Retrying both would manufacture a conflict against the later revision.
          const supersededIncompleteIds = new Set(eligibleMutations.filter((mutation, index) =>
            resultsById.get(mutation.id)?.incompleteAck && eligibleMutations.slice(index + 1).some(later => {
              const result = resultsById.get(later.id);
              return (result?.status === 'ack' || result?.incompleteAck) &&
                (later.operation === 'delete' || later.payload.dream?.personalNotes !== undefined) &&
                matchesDreamTarget(getMutationDreamTarget(mutation), getMutationDreamTarget(later));
            })).map(mutation => mutation.id));
          // A change queued while the journal was being written has not learned from the answers yet.
          const buildNextQueue = () => followAccepted()
            .map((mutation) => {
              const result = resultsById.get(mutation.id);
              if (!result) return mutation;

              if (result.status === 'ack' || supersededIncompleteIds.has(mutation.id)) {
                return markMutationState(mutation, 'acked', { lastError: undefined });
              }

              if (result.status === 'conflict') {
                return markMutationState(mutation, 'blocked', {
                  lastError: result.error ?? 'Conflict detected during sync',
                });
              }

              return markMutationState(recoverIncompleteAck(mutation, result, recoveryReceiptIds.get(mutation.id)), 'failed', {
                lastError: result.error ?? 'Failed to sync mutation',
                retryCount: mutation.retryCount + 1,
              });
            })
            .filter((mutation) => mutation.status !== 'acked');

          const acceptedIds = new Set(results.filter((result) => result.status === 'ack').map((result) => result.mutationId));
          await persistRemoteDreams((prev) => {
            let nextDreams = prev;
            results.forEach((result) => {
              const mutation = pendingMutationsRef.current.find((entry) => entry.id === result.mutationId);
              if (!mutation || supersededIncompleteIds.has(mutation.id) ||
                !eligibleMutations.some((entry) => entry.id === mutation.id)) {
                return;
              }

              if (result.status === 'ack') {
                const currentIndex = pendingMutationsRef.current.findIndex((entry) => entry.id === mutation.id);
                const laterMutation = pendingMutationsRef.current.slice(currentIndex + 1).filter((entry) =>
                  matchesDreamTarget(getMutationDreamTarget(entry), getMutationDreamTarget(mutation))).at(-1);
                if (laterMutation?.operation === 'delete') return;
                if (laterMutation?.payload.dream && result.remoteId != null) {
                  nextDreams = upsertDream(nextDreams, { ...laterMutation.payload.dream, remoteId: result.remoteId });
                } else {
                  nextDreams = applyAckedMutation(nextDreams, mutation, result);
                }
                return;
              }

              if (result.status === 'conflict') {
                nextDreams = applyFailureToLatestDream(
                  nextDreams,
                  mutation,
                  'conflict',
                  result.error ?? 'Conflict detected during sync',
                  result.dream,
                  acceptedIds
                );
                return;
              }

              let failedMutation = recoverIncompleteAck(mutation, result, recoveryReceiptIds.get(mutation.id));
              if (result.incompleteAck) {
                const currentIndex = pendingMutationsRef.current.findIndex((entry) => entry.id === mutation.id);
                const laterMutation = pendingMutationsRef.current.slice(currentIndex + 1).filter((entry) =>
                  matchesDreamTarget(getMutationDreamTarget(entry), getMutationDreamTarget(mutation))).at(-1);
                if (laterMutation?.operation === 'delete') return;
                if (laterMutation?.payload.dream) failedMutation = laterMutation;
              }
              // An incomplete receipt carries recovered server identity not yet
              // present in the queue. Preserve it; ordinary failures use the
              // newest durable edit instead of the older in-flight payload.
              const applyFailure = result.incompleteAck ? applyFailedMutation : applyFailureToLatestDream;
              nextDreams = applyFailure(
                nextDreams,
                failedMutation,
                'failed',
                result.error ?? 'Failed to sync mutation'
              );
            });
            movedEdits.forEach(({ payload }) => {
              if (payload.dream) nextDreams = upsertDream(nextDreams, payload.dream);
            });
            return nextDreams;
          });

          const nextQueue = buildNextQueue();
          resolvedDependencies = foundIds;
          await persistPendingMutations(nextQueue);
          movedDreams = [...new Map([...movedEdits.values()].map(getMutationDreamTarget)
            .map((dream) => [getDreamIdentityKey(dream), dream])).values()];
          recordSyncReplayMetrics({
            // An edit that moved is counted with the answer to its new request.
            attemptedCount: eligibleMutations.length - (received.length - results.length),
            ackCount: results.filter((result) => result.status === 'ack').length,
            failedCount: results.filter((result) => result.status === 'failed').length,
            conflictCount: results.filter((result) => result.status === 'conflict').length,
            durationMs: Date.now() - startedAt,
            pendingMutationsAfter: nextQueue,
            reason: 'sync_batch_completed',
            userScope,
          });
        } catch (error) {
          if (!mountedRef.current || syncTokenRef.current !== currentToken) {
            return;
          }
          logger.warn('Failed to sync offline mutations', error);
          const message = error instanceof Error ? error.message : 'Failed to sync mutation batch';
          const buildNextQueue = () => pendingMutationsRef.current.map((mutation) => {
            if (!sendingIds.has(mutation.id)) {
              return mutation;
            }
            if (!networkStarted) {
              const original = eligibleMutations.find((entry) => entry.id === mutation.id);
              if (original) return original;
            }
            return markMutationState(mutation, 'failed', {
              lastError: message,
              retryCount: mutation.retryCount + 1,
            });
          });

          await persistRemoteDreams((prev) => {
            let nextDreams = prev;
            eligibleMutations.forEach((mutation) => {
              if (!pendingMutationsRef.current.some((entry) => entry.id === mutation.id)) return;
              nextDreams = applyFailureToLatestDream(nextDreams, mutation, 'failed', message);
            });
            return nextDreams;
          });

          const nextQueue = buildNextQueue();
          await persistPendingMutations(nextQueue);
          recordSyncReplayMetrics({
            attemptedCount: eligibleMutations.length,
            ackCount: 0,
            failedCount: eligibleMutations.length,
            conflictCount: 0,
            durationMs: Date.now() - startedAt,
            pendingMutationsAfter: nextQueue,
            reason: 'sync_batch_failed',
            userScope,
          });
        } finally {
          if (syncTokenRef.current === currentToken) {
            eligibleMutations.forEach(mutation => preparingCreatesRef.current.delete(mutation.id));
            flights.delete(flight);
          }
          if (networkStarted && (!mountedRef.current || syncTokenRef.current !== currentToken)) {
            logger.debug?.('[JournalSync] Replay settled after scope change');
          }
        }
      })();

      flight.promise = syncPromise;
      flights.add(flight);
      await syncPromise;
      for (const next of resolvedDependencies ? [target] : movedDreams) {
        if (!mountedRef.current || activeUserScopeRef.current !== userScope) return;
        await replayPendingMutations(next, movedDreams.length ? movesLeft - 1 : movesLeft);
      }
    };
    const syncPendingMutations = (target?: DreamTarget) => replayPendingMutations(target, MAX_EDIT_MOVES);

    const subscribeSnapshot = (remoteSnapshot: JournalSyncOptions['remoteSnapshot'], initialSnapshotMatchesScope: boolean) => {
      const resolveDependencies = () => {
        if (activeUserScopeRef.current !== userScope || !remoteSnapshot || remoteSnapshot.userScope !== userScope || !initialSnapshotMatchesScope) return;
        let changed = false;
        const resolved = pendingMutationsRef.current.map((mutation) => {
          if (!['delete', 'update'].includes(mutation.operation) || getMutationRemoteId(mutation) != null) return mutation;
          const tombstone = mutation.payload.tombstone ?? mutation.payload.dream;
          if (!tombstone) return mutation;
          const clientId = tombstone.clientRequestId ?? `dream-${tombstone.id}`;
          const remote = remoteSnapshot.dreams.find((dream) => dream.clientRequestId === clientId);
          if (remote?.remoteId == null) return mutation;
          // The creation's own answer gives the revision this edit was made from. The row read here can
          // already hold an exchange the edit does not know, and would lose it.
          if (mutation.operation === 'update' && hasWaitingCreation(pendingMutationsRef.current, getMutationDreamTarget(mutation))) return mutation;
          changed = true;
          // Nor was it made from the row read here, when no creation waits: refused, it moves onto it.
          const revisionId = mutation.operation === 'update' ? NO_REVISION : remote.revisionId;
          return {
            ...mutation,
            status: 'pending' as const,
            lastError: undefined,
            baseRevision: revisionId,
            payload: {
              ...mutation.payload,
              remoteId: remote.remoteId,
              ...(mutation.payload.dream ? { dream: { ...mutation.payload.dream, remoteId: remote.remoteId, revisionId } } : {}),
            },
          };
        });
        if (!changed) return;
        // Make the resolved identity durable before allowing normal queue replay.
        void persistPendingMutations(resolved).then(() => {
          if (mountedRef.current && activeUserScopeRef.current === userScope) return syncPendingMutations();
        }).catch(() => logger.warn('Pending deletion identity could not be persisted'));
      };
      resolveSnapshotDependenciesRef.current = resolveDependencies;
      resolveDependencies();
      return () => { resolveSnapshotDependenciesRef.current = null; };
    };

    return {
      ...persistence,
      queueOfflineOperation: (mutation: DreamMutation, updater: DreamListUpdater) =>
        persistence.queueOfflineOperation(mutation, updater, persistRemoteDreams),
      syncPendingMutations, subscribeSnapshot
    };
  };
  return { bindPersistence, bind, activate, setMounted: (mounted: boolean) => { mountedRef.current = mounted; } };
}
