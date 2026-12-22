import { applyJournalAnalysisResult, getAnalysisFailureDisposition, type AnalysisSubmission } from '@/apps/dreamer/features/journal/analysis';
import { markPerformance, performanceTraceId } from '@/shared/platform/performanceTrace';
import { hasWaitingCreation, keepOwnEdits, mergeServerDreamWithLocalState, valuesBeforeEdit } from '@/apps/dreamer/features/journal/sync/queueTransitions';
import { type DreamTarget, matchesDreamTarget, resolveDreamTarget, getDreamIdentityKey } from '@/apps/dreamer/core/dream/identity';
/**
 * useDreamJournal - Main hook for dream journal operations
 *
 * This hook composes:
 * - useDreamPersistence: Storage and loading of dreams
 * - useOfflineSyncQueue: Offline mutation queue and sync
 *
 * And provides high-level CRUD operations for dreams.
 */

import { useNetworkState } from 'expo-network';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/shared/auth/AuthContext';
import { GUEST_DREAM_RECORDING_LIMIT } from '@/apps/dreamer/features/quota/limits';
import { useSubscription } from '@/shared/subscription/useSubscription';
import {
  getDurationMsBucket,
  trackProductEvent,
  type AnalysisSource,
} from '@/shared/analytics/analytics';
import { isAnalysisRequestId, isResumableAnalysisRequest } from '@/apps/dreamer/features/analysis/request';
import { keepsDreamName } from '@/apps/dreamer/core/dream/naming';
import { DreamPersistenceError, requireReadableDreams } from '@/apps/dreamer/features/journal/storage/storageRead';
import { IncompleteJournalAckError } from '@/apps/dreamer/features/journal/remote/errors';
import {
  getAnalysisJobPollDelay,
  liveJobFallbackDelay,
  MAX_ANALYSIS_JOB_POLL_ATTEMPTS,
  waitForAnalysisResult,
} from '@/apps/dreamer/features/analysis/jobPolling';
import { getDeviceFingerprint } from '@/shared/auth/deviceFingerprint';
import { isAnalysisJobsEnabled, isMockModeEnabled } from '@/shared/platform/env';
import { deriveUserTier } from '@/shared/subscription/tier';
import {
  areDreamsEqualForLocalState,
  areDreamsEqualForRemoteSync,
  applyDreamUpdateIntent,
  buildDreamMutationEntityKey,
  clearDreamConflict,
  createDreamUpdateIntent,
  createDreamMutation,
  generateMutationId,
  generateUUID,
  getDreamSyncState,
  getMutationDreamTarget,
  hasDreamUpdateIntentConflict,
  hasSameWriting,
  isConflictError,
  mergeAuthoritativeDreamIdentity,
  normalizeDreamImages,
  removeDream,
  setDreamSyncState,
  settleAnalysisState,
  showRefusedEdit,
  upsertDream,
  type DreamChange,
} from '@/apps/dreamer/core/dream/utils';
import { stampDreamAnalysisTranscript } from '@/apps/dreamer/features/analysis/freshness';
import { collectKnownSymbols } from '@/apps/dreamer/features/symbols/links';
import { AiConsentWithdrawnError, GuestDreamLimitError } from '@/shared/network/errors';
import { coerceQuotaError, QuotaError, QuotaErrorCode } from '@/apps/dreamer/features/quota/errors';
import { wasHttpRequestDispatched } from '@/shared/network/httpDispatch';
import { getThumbnailUrl } from '@/apps/dreamer/core/dream/images';
import { getImageJobPollDelay } from '@/apps/dreamer/features/analysis/imageJobPolling';
import { useDreamJobUpdates } from '@/apps/dreamer/features/analysis/useDreamJobUpdates';
import { logger } from '@/shared/platform/logger';
import type {
  DreamAnalysis,
  DreamCategorization,
  DreamMutation,
  PendingImageJob,
} from '@/apps/dreamer/core/types';
import {
  analyzeDream as analyzeDreamText,
  type AnalysisJobStatusResponse,
  getDreamAnalysisJobStatus,
  getImageGenerationJobStatus,
  submitDreamAnalysisJob,
  submitImageGenerationJob,
} from '@/apps/dreamer/features/analysis/ai';
import {
  incrementLocalAnalysisCount,
  incrementLocalImageCount,
  syncWithServerCount,
} from '@/apps/dreamer/features/quota/providers/GuestAnalysisCounter';
import {
  commitGuestDreamRecording,
  preserveGuestDreamRecordingCountBeforeDeletion,
  reconcilePendingGuestDreamRecording,
  reserveGuestDreamRecording,
  withGuestDreamRecordingLock,
} from '@/apps/dreamer/features/quota/providers/GuestDreamCounter';
import { markMockAnalysis, markMockImage } from '@/apps/dreamer/features/quota/providers/MockQuotaEventStore';
import { quotaService } from '@/apps/dreamer/features/quota/service';
import { remove as removeDreamRecallDraft } from '@/apps/dreamer/features/capture/recall/storage';
import { getDreamRecallStorageId } from '@/apps/dreamer/features/capture/recall/identity';
import {
  getPendingImageJobs,
  getSavedDreams,
  savePendingImageJobs,
} from '@/apps/dreamer/features/journal/storage';
import {
  deleteDreamFromSupabase,
  fetchDreamFromSupabase,
  fetchDreamByClientRequestId,
  updateDreamInSupabase,
} from '@/apps/dreamer/features/journal/remote/supabaseDreamService';

import { useDreamPersistence } from './useDreamPersistence';
import { useOfflineSyncQueue } from './sync/useOfflineSyncQueue';

/** Milestones an analysis reports through `analyzeDream`'s `onProgress` option. */
export enum AnalysisStep {
  IDLE = 'idle',
  ANALYZING = 'analyzing',
  GENERATING_IMAGE = 'generating_image',
  FINALIZING = 'finalizing',
  COMPLETE = 'complete',
  ERROR = 'error',
}

const isActiveImageJobStatus = (
  status: DreamAnalysis['imageJobStatus'] | 'succeeded' | 'failed' | undefined
): status is 'queued' | 'running' => status === 'queued' || status === 'running';

const legacyJobLookup = (error: unknown) => {
  const status = (error as { status?: number } | null)?.status;
  return status === 400 || status === 404;
};

/** A pending image job whose dream has not been seen for this long is no longer waited for. */
const IMAGE_JOB_ABANDONED_AFTER_MS = 24 * 60 * 60 * 1000;
const isAbandonedImageJob = (job: PendingImageJob): boolean =>
  Date.now() - job.requestedAt > IMAGE_JOB_ABANDONED_AFTER_MS;

const asConflict = (dream: DreamAnalysis, remoteDream?: DreamAnalysis, message?: string): DreamAnalysis =>
  setDreamSyncState(dream, 'conflict', {
    lastSyncError: message ?? 'A newer server revision exists for this dream.',
    conflictRemoteDream: remoteDream,
  });

/** Coming back to the app reads the account's journal again at most this often. */
const FOREGROUND_RELOAD_MIN_INTERVAL_MS = 30_000;

export const useDreamJournal = () => {
  const { user, sessionReady } = useAuth();
  const { status: subscriptionStatus } = useSubscription();
  const isAuthenticated = Boolean(user);
  const isMockMode = isMockModeEnabled();
  const canUseRemoteSync = isAuthenticated && !isMockMode;
  const userScope = user?.id ? `user:${user.id}` : null;
  const analysisScopeRef = useRef(userScope);
  const analysisEpochRef = useRef(0);
  useLayoutEffect(() => {
    analysisScopeRef.current = userScope;
    analysisEpochRef.current += 1;
  }, [userScope]);
  const supabaseTier = useMemo(() => deriveUserTier(user), [user]);
  const tier = useMemo(
    () => {
      if (!user) return 'guest';

      // If Supabase already marks the user as paid, treat them as paid immediately.
      // RevenueCat still overrides once it resolves.
      const optimisticPaidTier = supabaseTier === 'plus' ? supabaseTier : null;

      return subscriptionStatus?.tier ?? optimisticPaidTier ?? 'free';
    },
    [subscriptionStatus?.tier, supabaseTier, user]
  );

  const networkState = useNetworkState();
  const hasNetwork = useMemo(() => {
    if (networkState.isInternetReachable != null) {
      return networkState.isInternetReachable;
    }
    if (networkState.isConnected != null) {
      return networkState.isConnected;
    }
    return true;
  }, [networkState.isConnected, networkState.isInternetReachable]);
  const [isAppActive, setIsAppActive] = useState(
    AppState.currentState !== 'background' && AppState.currentState !== 'inactive'
  );
  const isAppActiveRef = useRef(isAppActive);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      const active = state === 'active';
      isAppActiveRef.current = active;
      setIsAppActive(active);
    });
    return () => subscription.remove();
  }, []);

  // Use extracted persistence hook
  const {
    dreams,
    loaded,
    dreamsRef,
    persistLocalDreams,
    persistRemoteDreams,
    persistMigrationResolution,
    pendingMutations,
    pendingMutationsLoaded,
    pendingMutationsScope,
    persistenceState,
    refreshState,
    completeness,
    localFirstPage,
    remotePreviewAllowed,
    remoteSnapshot,
    reloadDreams,
    retryPersistence,
  } = useDreamPersistence({ canUseRemoteSync });

  // A dream saved on another device reaches this one only through a read of the
  // account's journal, which ran at launch alone: back in the app, read it again.
  // The read waits while the network comes back after waking (or the journal
  // loads), and runs once it can, as long as the app is still in front.
  const wasAppActiveRef = useRef(isAppActive);
  const foregroundReloadPendingRef = useRef(false);
  const lastForegroundReloadRef = useRef(0);
  useEffect(() => {
    const wasActive = wasAppActiveRef.current;
    wasAppActiveRef.current = isAppActive;
    if (!isAppActive) {
      foregroundReloadPendingRef.current = false;
      return;
    }
    if (!wasActive) foregroundReloadPendingRef.current = true;
    if (!foregroundReloadPendingRef.current || !canUseRemoteSync || !loaded || !hasNetwork) return;
    foregroundReloadPendingRef.current = false;
    const now = Date.now();
    if (now - lastForegroundReloadRef.current < FOREGROUND_RELOAD_MIN_INTERVAL_MS) return;
    lastForegroundReloadRef.current = now;
    void reloadDreams({ quiet: true }).catch(() => undefined);
  }, [canUseRemoteSync, hasNetwork, isAppActive, loaded, reloadDreams]);

  /**
   * Resolve remoteId from local dreamId
   */
  const resolveRemoteId = useCallback((dreamId: DreamTarget): number | undefined => {
    const target = resolveDreamTarget(dreamsRef.current, dreamId);
    return target?.remoteId;
  }, [dreamsRef]);

  // Use extracted offline sync queue hook
  const {
    pendingMutationsRef: livePendingMutationsRef,
    queueOfflineOperation,
    clearQueuedMutationsForDream,
    retryDreamMutations,
    syncPendingMutations,
  } = useOfflineSyncQueue({
    canUseRemoteSync,
    hasNetwork,
    userScope,
    persistRemoteDreams,
    resolveRemoteId,
    remoteSnapshot,
    initialMutations: pendingMutations,
    initialMutationsLoaded: pendingMutationsLoaded,
    initialMutationsScope: pendingMutationsScope,
  });

  const pendingImageJobsRef = useRef<PendingImageJob[]>([]);
  const imageJobPollAttemptRef = useRef(0);
  const [pendingImageJobsVersion, setPendingImageJobsVersion] = useState(0);
  const analysisStatusOverridesRef = useRef<Map<string, DreamAnalysis['analysisStatus']>>(new Map());
  const analysisRequestIdsRef = useRef<Map<string, string>>(new Map());
  const dreamWriteChainsRef = useRef<Map<string, Promise<void>>>(new Map());
  // In-memory only: lets screens outside recording surface an in-flight
  // analysis (and its outcome) without reading persisted dream state.
  const [activeAnalysis, setActiveAnalysis] = useState<{ dreamId: number } | null>(null);
  const { subscribe: subscribeToJobUpdates, hasLiveUpdates } = useDreamJobUpdates(
    user?.id,
    canUseRemoteSync && isAppActive && hasNetwork && (
      activeAnalysis !== null || dreams.some((dream) => isActiveImageJobStatus(dream.imageJobStatus)
        || (dream.analysisStatus === 'pending' && isResumableAnalysisRequest(dream)))
    ),
  );
  const [lastAnalysisOutcome, setLastAnalysisOutcome] = useState<{
    dreamId: number;
    status: 'done' | 'failed';
    completedAt: number;
  } | null>(null);

  useEffect(() => {
    analysisRequestIdsRef.current.clear();
  }, [userScope]);

  const persistPendingImageJobState = useCallback(async (jobs: PendingImageJob[]) => {
    pendingImageJobsRef.current = jobs;
    if (jobs.length === 0) {
      imageJobPollAttemptRef.current = 0;
    }
    await savePendingImageJobs(jobs);
    setPendingImageJobsVersion((version) => version + 1);
  }, []);

  const persistDreamClientState = useCallback(
    async (dream: DreamAnalysis) => {
      const normalizedDream = normalizeDreamImages(dream);
      if (canUseRemoteSync) {
        await persistRemoteDreams((prev) => upsertDream(prev, normalizedDream));
        return;
      }
      await persistLocalDreams(upsertDream(dreamsRef.current, normalizedDream));
    },
    [canUseRemoteSync, dreamsRef, persistLocalDreams, persistRemoteDreams]
  );

  const resolveCurrentDream = useCallback(
    (dream: DreamAnalysis): DreamAnalysis =>
      resolveDreamTarget(dreamsRef.current, dream) ?? dream,
    [dreamsRef]
  );

  const runSerializedDreamWrite = useCallback(
    async <T,>(entityKey: string, task: () => Promise<T>): Promise<T> => {
      const previous = dreamWriteChainsRef.current.get(entityKey) ?? Promise.resolve();
      const result = previous.catch(() => undefined).then(task);
      const tail = result.then(
        () => undefined,
        () => undefined
      );

      dreamWriteChainsRef.current.set(entityKey, tail);
      try {
        return await result;
      } finally {
        if (dreamWriteChainsRef.current.get(entityKey) === tail) {
          dreamWriteChainsRef.current.delete(entityKey);
        }
      }
    },
    []
  );

  /**
   * With `change`, only that is written, on the dream as it is now. A dream deleted meanwhile stays
   * deleted.
   */
  const applyServerDreamState = useCallback(
    async (dream: DreamAnalysis, change?: DreamChange): Promise<void> => {
      if (change) {
        const current = resolveDreamTarget(dreamsRef.current, dream);
        if (current) await persistDreamClientState(change(current));
        return;
      }
      await persistDreamClientState({
        ...resolveCurrentDream(dream),
        ...dream,
      });
    },
    [dreamsRef, persistDreamClientState, resolveCurrentDream]
  );

  const previewScopeRef = useRef({ userId: user?.id, allowed: remotePreviewAllowed });
  useLayoutEffect(() => {
    previewScopeRef.current = { userId: user?.id, allowed: remotePreviewAllowed };
    return () => { previewScopeRef.current = { userId: undefined, allowed: false }; };
  }, [remotePreviewAllowed, user?.id]);

  const loadRemoteDreamForPreview = useCallback(async (remoteId: number): Promise<DreamAnalysis> => {
    const owner = user?.id;
    const scopeIsCurrent = () => owner && previewScopeRef.current.userId === owner &&
      livePendingMutationsRef.current.length === 0;
    if (!scopeIsCurrent() || !previewScopeRef.current.allowed) {
      throw new Error('Journal preview is no longer available');
    }
    const detail = await fetchDreamFromSupabase(remoteId, owner);
    if (!scopeIsCurrent()) throw new Error('Journal preview scope changed');
    // A complete refresh may finish while the detail is in flight. Prefer its
    // accepted row, never overwrite a newer snapshot with this earlier read.
    const existing = dreamsRef.current.find((dream) => dream.remoteId === remoteId);
    if (existing) return existing;
    if (!previewScopeRef.current.allowed) throw new Error('Journal preview was invalidated');
    await persistDreamClientState(detail);
    if (previewScopeRef.current.userId !== owner) throw new Error('Journal preview scope changed');
    return detail;
  }, [dreamsRef, livePendingMutationsRef, persistDreamClientState, user?.id]);

  const hydratePendingImageJobs = useCallback(async (jobs: PendingImageJob[]) => {
    pendingImageJobsRef.current = jobs;
    setPendingImageJobsVersion((version) => version + 1);

    if (!jobs.length || !dreamsRef.current.length) {
      return;
    }

    const applyJobs = (list: DreamAnalysis[]) => {
      const jobsByDream = new Map<DreamAnalysis, PendingImageJob>();
      jobs.forEach((job) => {
        const selected = resolveDreamTarget(list, job.remoteDreamId != null
          ? { id: job.dreamId, remoteId: job.remoteDreamId } : job.dreamId);
        if (selected) jobsByDream.set(selected, job);
      });
      return list.map((dream) => {
        const pendingJob = jobsByDream.get(dream);
        if (!pendingJob) {
          return dream;
        }
        return {
          ...dream,
          imageJobId: pendingJob.jobId,
          imageJobStatus: pendingJob.status,
          imageJobRequestId: pendingJob.clientRequestId,
        };
      });
    };

    if (canUseRemoteSync) {
      await persistRemoteDreams(applyJobs);
    } else {
      await persistLocalDreams(applyJobs(dreamsRef.current));
    }
  }, [canUseRemoteSync, dreamsRef, persistLocalDreams, persistRemoteDreams]);

  const removePendingImageJob = useCallback(
    async (jobId: string) => {
      const remainingJobs = pendingImageJobsRef.current.filter((job) => job.jobId !== jobId);
      await persistPendingImageJobState(remainingJobs);
    },
    [persistPendingImageJobState]
  );

  const clearPendingImageJobsForDream = useCallback(
    async (target: DreamTarget) => {
      const remainingJobs = pendingImageJobsRef.current.filter((job) => {
        if (job.remoteDreamId != null) return !matchesDreamTarget({ id: job.dreamId, remoteId: job.remoteDreamId }, target);
        const selected = resolveDreamTarget(dreamsRef.current, job.dreamId);
        return !selected || !matchesDreamTarget(selected, target);
      });
      if (remainingJobs.length !== pendingImageJobsRef.current.length) {
        await persistPendingImageJobState(remainingJobs);
      }
    },
    [dreamsRef, persistPendingImageJobState]
  );

  const registerPendingImageJob = useCallback(
    async (
      dream: DreamAnalysis,
      job: Pick<PendingImageJob, 'jobId' | 'clientRequestId' | 'status' | 'analysisRequestId'>
    ) => {
      imageJobPollAttemptRef.current = 0;
      const nextJobs = [
        {
          dreamId: dream.id,
          remoteDreamId: dream.remoteId,
          ...job,
          requestedAt: Date.now(),
        },
        ...pendingImageJobsRef.current.filter(
          (entry) => entry.jobId !== job.jobId && !(entry.remoteDreamId != null
            ? matchesDreamTarget({ id: entry.dreamId, remoteId: entry.remoteDreamId }, dream)
            : resolveDreamTarget(dreamsRef.current, entry.dreamId) === dream)
        ),
      ];

      await persistPendingImageJobState(nextJobs);
      const latestDream = resolveCurrentDream(dream);
      const nextDream: DreamAnalysis = {
        ...latestDream,
        analysisStatus:
          analysisStatusOverridesRef.current.get(getDreamIdentityKey(dream)) ?? latestDream.analysisStatus,
        imageGenerationFailed: false,
        imageJobId: job.jobId,
        imageJobStatus: job.status,
        imageJobRequestId: job.clientRequestId,
        imageJobErrorCode: undefined,
        imageJobErrorMessage: undefined,
      };
      await persistDreamClientState(nextDream);
      return nextDream;
    },
    [dreamsRef, persistDreamClientState, persistPendingImageJobState, resolveCurrentDream]
  );

  const submitImageJobForDream = useCallback(
    async (
      dream: DreamAnalysis,
      request: {
        clientRequestId?: string;
        prompt?: string;
        transcript?: string;
        previousImageUrl?: string;
      }
    ) => {
      const latestDream = resolveCurrentDream(dream);
      const clientRequestId = request.clientRequestId ?? generateUUID();
      const job = await submitImageGenerationJob({
        clientRequestId,
        dreamId: latestDream.remoteId,
        prompt: request.prompt,
        transcript: request.transcript,
        previousImageUrl: request.previousImageUrl,
      });

      const currentDream = resolveCurrentDream(latestDream);
      const nextDream = await registerPendingImageJob(currentDream, {
        jobId: job.jobId,
        clientRequestId: job.clientRequestId,
        status: job.status === 'running' ? 'running' : 'queued',
      });

      return {
        dream: nextDream,
        job,
      };
    },
    [registerPendingImageJob, resolveCurrentDream]
  );

  const markDreamConflict = useCallback(
    async (dream: DreamAnalysis, remoteDream?: DreamAnalysis, message?: string) => {
      await persistRemoteDreams((prev) => upsertDream(prev, asConflict(dream, remoteDream, message)));
    },
    [persistRemoteDreams]
  );

  const buildQueuedMutation = useCallback(
    (
      operation: DreamMutation['operation'],
      dream: DreamAnalysis,
      extras?: { tombstone?: DreamAnalysis; remoteId?: number; dreamId?: number; before?: DreamMutation['before']; clientRequestId?: string }
    ): DreamMutation =>
      createDreamMutation({
        id: generateMutationId(),
        userScope: userScope ?? 'user:unknown',
        entityType: 'dream',
        entityKey: buildDreamMutationEntityKey(dream),
        operation,
        clientRequestId: extras?.clientRequestId ??
          (operation === 'create' ? dream.clientRequestId : undefined) ?? generateUUID(),
        baseRevision: dream.revisionId,
        clientUpdatedAt: dream.clientUpdatedAt ?? Date.now(),
        payload: {
          ...(operation === 'delete'
            ? {
                dreamId: extras?.dreamId ?? dream.id,
                remoteId: extras?.remoteId ?? dream.remoteId,
                tombstone: extras?.tombstone ?? dream,
              }
            : {
                dream,
              }),
        },
        ...(extras?.before ? { before: extras.before } : {}),
        status: 'pending',
        retryCount: 0,
        createdAt: Date.now(),
      }),
    [userScope]
  );

  /**
   * Add a new dream
   */
  const addDream = useCallback(
    async (dream: DreamAnalysis): Promise<DreamAnalysis> => {
      const clientRequestId = dream.clientRequestId ?? generateUUID();
      const normalizedDream = normalizeDreamImages({
        ...dream,
        clientRequestId,
        clientUpdatedAt: dream.clientUpdatedAt ?? Date.now(),
      });

      if (!canUseRemoteSync) {
        if (!user) {
          return withGuestDreamRecordingLock(async () => {
            const currentDreams = dreamsRef.current;
            const alreadyExists = currentDreams.some((existing) => matchesDreamTarget(existing, normalizedDream));
            if (alreadyExists) {
              await persistLocalDreams(upsertDream(currentDreams, normalizedDream));
              return normalizedDream;
            }

            const reloadConfirmedDream = async () => {
              await reloadDreams();
              if (!dreamsRef.current.some((existing) => matchesDreamTarget(existing, normalizedDream))) {
                throw new DreamPersistenceError('read', 'device');
              }
              return normalizedDream;
            };

            // A prior write may have succeeded even if its acknowledgement or
            // the subsequent reload failed. Retry that identity without a new slot.
            let durableDreams: DreamAnalysis[];
            try {
              durableDreams = requireReadableDreams(await getSavedDreams());
            } catch {
              throw new DreamPersistenceError('read', 'device');
            }
            if (durableDreams.some((existing) => matchesDreamTarget(existing, normalizedDream))) {
              return reloadConfirmedDream();
            }

            try {
              await reserveGuestDreamRecording(
                normalizedDream,
                Math.max(dreamsRef.current.length, durableDreams.length),
                GUEST_DREAM_RECORDING_LIMIT
              );
            } catch (error) {
              if (error instanceof GuestDreamLimitError) throw error;
              throw new DreamPersistenceError('write', 'device');
            }

            let confirmedAfterWriteFailure = false;
            try {
              // Other journal writes can finish while the reservation is saved.
              await persistLocalDreams(upsertDream(dreamsRef.current, normalizedDream), {
                publishAfterWrite: true,
                discardFailedWrite: true,
                pendingDream: normalizedDream,
                onPendingWriteFailure: async () => {
                  let outcome: 'saved' | 'absent' | 'none' = 'none';
                  try {
                    outcome = await reconcilePendingGuestDreamRecording();
                  } catch (reconcileError) {
                    logger.warn('Could not reconcile guest recording reservation', reconcileError);
                    return 'unknown';
                  }
                  if (outcome !== 'saved') return outcome === 'absent' ? 'absent' : 'unknown';
                  await reloadConfirmedDream();
                  confirmedAfterWriteFailure = true;
                  return 'saved';
                },
              });
            } catch (error) {
              if (confirmedAfterWriteFailure) return normalizedDream;
              throw error;
            }

            try {
              await commitGuestDreamRecording(normalizedDream);
            } catch (error) {
              // The durable journal still proves this slot was spent. A later
              // quota read or deletion will finish the pending reservation.
              logger.warn('Could not finalize guest recording reservation', error);
            }
            return normalizedDream;
          });
        }

        const currentDreams = dreamsRef.current;
        await persistLocalDreams(upsertDream(currentDreams, normalizedDream));
        return normalizedDream;
      }

      const queueAndPersist = async () => {
        const queuedDream = setDreamSyncState(normalizedDream, 'pending', {
          lastSyncError: undefined,
          conflictRemoteDream: undefined,
        });
        await queueOfflineOperation(
          buildQueuedMutation('create', queuedDream),
          (prev) => upsertDream(prev, queuedDream)
        );
        return queuedDream;
      };

      const queuedDream = await queueAndPersist();
      void syncPendingMutations({ refreshNetworkState: !hasNetwork }).catch((error) => {
        logger.warn('Background dream creation sync failed', error);
      });
      return queuedDream;
    },
    [
      buildQueuedMutation,
      canUseRemoteSync,
      dreamsRef,
      hasNetwork,
      persistLocalDreams,
      queueOfflineOperation,
      reloadDreams,
      syncPendingMutations,
      user,
    ]
  );

  /**
   * Update an existing dream
   */
  const updateDreamFromBase = useCallback(
    async (baseDream: DreamAnalysis, updatedDream: DreamAnalysis, priorTarget?: DreamTarget) => {
      const applyCandidate = (list: DreamAnalysis[], next: DreamAnalysis): DreamAnalysis[] => {
        if (priorTarget === undefined) return upsertDream(list, next);
        const prior = resolveDreamTarget(list, priorTarget);
        if (prior) return list.map((entry) => entry === prior ? next : entry);
        const promoted = resolveDreamTarget(list, next);
        if (!promoted) throw new Error('Dream identity is ambiguous or missing');
        return upsertDream(list, next);
      };
      const normalizedRequestedDream = normalizeDreamImages({
        ...(getDreamSyncState(updatedDream) === 'conflict' ? clearDreamConflict(updatedDream) : updatedDream),
        clientUpdatedAt: updatedDream.clientUpdatedAt ?? Date.now(),
      });

      if (areDreamsEqualForLocalState(baseDream, normalizedRequestedDream)) {
        return;
      }

      const intent = createDreamUpdateIntent(baseDream, normalizedRequestedDream);
      const hasRemoteChanges = !areDreamsEqualForRemoteSync(
        baseDream,
        normalizedRequestedDream
      );
      const entityKey = buildDreamMutationEntityKey(baseDream);

      await runSerializedDreamWrite(entityKey, async () => {
        if (priorTarget !== undefined && !resolveDreamTarget(dreamsRef.current, priorTarget)) {
          throw new Error('Dream identity is ambiguous or missing');
        }
        const buildCandidate = (latestDream: DreamAnalysis, change = intent) => {
          const rebasedDream = applyDreamUpdateIntent(
            getDreamSyncState(latestDream) === 'conflict'
              ? clearDreamConflict(latestDream)
              : latestDream,
            change
          );
          const withIdentity = mergeAuthoritativeDreamIdentity(
            rebasedDream,
            normalizedRequestedDream
          );
          const adoptedServerIdentity =
            rebasedDream.remoteId == null && withIdentity.remoteId != null;
          const candidate = adoptedServerIdentity
            ? setDreamSyncState(withIdentity, 'clean', {
                lastSyncedAt: normalizedRequestedDream.lastSyncedAt ?? Date.now(),
                lastSyncError: undefined,
                conflictRemoteDream: undefined,
              })
            : withIdentity;

          return normalizeDreamImages({
            ...candidate,
            clientUpdatedAt: Math.max(
              latestDream.clientUpdatedAt ?? 0,
              normalizedRequestedDream.clientUpdatedAt ?? 0
            ),
          });
        };

        let candidate = buildCandidate(resolveCurrentDream(baseDream));

        if (!canUseRemoteSync) {
          await persistLocalDreams(
            applyCandidate(dreamsRef.current, candidate)
          );
          return;
        }

        if (candidate.migrationRecovery) {
          const latest = resolveCurrentDream(baseDream);
          candidate = { ...candidate, migrationRecovery: { ...candidate.migrationRecovery,
            localChanges: candidate.migrationRecovery.localChanges || hasRemoteChanges,
          } };
          const retained = getDreamSyncState(latest) === 'conflict'
            ? setDreamSyncState(candidate, 'conflict', { lastSyncError: latest.lastSyncError, conflictRemoteDream: latest.conflictRemoteDream })
            : setDreamSyncState(candidate, 'pending');
          await persistMigrationResolution(latest, retained);
          if (hasNetwork && getDreamSyncState(retained) !== 'conflict') await reloadDreams();
          return;
        }

        const queueAndPersist = async (pendingVersion: DreamAnalysis, clientRequestId?: string) => {
          await queueOfflineOperation(
            buildQueuedMutation('update', pendingVersion, { before: valuesBeforeEdit(baseDream, normalizedRequestedDream), clientRequestId }),
            (prev) => applyCandidate(prev, normalizeDreamImages(pendingVersion))
          );
        };

        if (!hasRemoteChanges) {
          await persistRemoteDreams((prev) => applyCandidate(prev, candidate));
          return;
        }

        const remoteId = candidate.remoteId ?? resolveRemoteId(candidate);
        if (!remoteId || !hasNetwork) {
          const pendingVersion = setDreamSyncState({ ...candidate, remoteId }, 'pending', {
            lastSyncError: undefined,
            conflictRemoteDream: undefined,
          });
          await queueAndPersist(pendingVersion);
          if (!hasNetwork) {
            void syncPendingMutations({ refreshNetworkState: true }).catch((error) => {
              logger.warn('Background dream update sync failed', error);
            });
          }
          return;
        }

        // An earlier change of this dream is still waiting, to be sent or for the
        // person to settle its conflict. Writing this one directly would move the
        // server past the revision the queued one was built on: its replay would
        // come back as a conflict and put the older text over this edit, and a
        // conflict would disappear with its text. Keep the order and send both in turn.
        // Same while the account has no token yet: the direct write would wait for it, with
        // this edit in memory only.
        const queuedTarget = candidate;
        const mustQueue = !sessionReady || livePendingMutationsRef.current.some((mutation) =>
          matchesDreamTarget(getMutationDreamTarget(mutation), queuedTarget));
        if (mustQueue) {
          const pendingVersion = setDreamSyncState({ ...candidate, remoteId }, 'pending', {
            lastSyncError: undefined,
            conflictRemoteDream: undefined,
          });
          await queueAndPersist(pendingVersion);
          void syncPendingMutations({ target: pendingVersion }).catch((error) => {
            logger.warn('Background dream update sync failed', error);
          });
          return;
        }

        for (let attempt = 0; attempt < 2; attempt += 1) {
          const clientRequestId = generateUUID();
          try {
            // If Storage cannot take a newly attached picture, this throws and the
            // edit is queued below with its local file instead of being saved without it.
            const saved = await updateDreamInSupabase({ ...candidate, remoteId }, { keepLocalImageOnUploadFailure: true, clientRequestId });
            const merged = mergeServerDreamWithLocalState(saved, candidate);
            await persistRemoteDreams((prev) => applyCandidate(prev, merged));
            return;
          } catch (error) {
            const settledIntent = isConflictError(error) && error.remoteDream
              ? settleAnalysisState(baseDream, error.remoteDream, intent) : intent;
            const canSafelyRebase =
              attempt === 0 &&
              isConflictError(error) &&
              error.remoteDream != null &&
              !hasDreamUpdateIntentConflict(baseDream, error.remoteDream, settledIntent);

            if (canSafelyRebase && isConflictError(error) && error.remoteDream) {
              const latestRemote = mergeServerDreamWithLocalState(
                error.remoteDream,
                resolveCurrentDream(candidate)
              );
              candidate = buildCandidate(latestRemote, settledIntent);
              if (areDreamsEqualForRemoteSync(error.remoteDream, candidate)) {
                await persistRemoteDreams((prev) => applyCandidate(prev, candidate));
                return;
              }
              continue;
            }

            if (isConflictError(error)) {
              // Kept in the queue until the person chooses: a full read replaces the rest of the journal.
              const refused = {
                ...buildQueuedMutation('update', candidate, { before: valuesBeforeEdit(baseDream, normalizedRequestedDream) }),
                status: 'blocked' as const, lastError: error.message,
              };
              const shown = error.remoteDream
                ? showRefusedEdit(refused, mergeServerDreamWithLocalState(error.remoteDream, candidate)) : candidate;
              await queueOfflineOperation(
                refused,
                (prev) => applyCandidate(prev, asConflict(shown, error.remoteDream, error.message))
              );
              return;
            }

            const quotaError = coerceQuotaError(error, tier);
            if (quotaError) {
              throw quotaError;
            }
            logger.warn('Falling back to offline dream update', error);
            // The server may have made this change and only its answer be lost: the queue asks with
            // the same request, so that a change undone elsewhere since is not made again.
            // The direct online write can also have advanced the server revision while its old
            // schema omitted notes. Queue the same local writing against that acknowledged
            // revision, with buildQueuedMutation's fresh receipt.
            const incompleteAck = error instanceof IncompleteJournalAckError && error.identity.remoteId === remoteId
              ? error.identity : undefined;
            const pendingVersion = setDreamSyncState({ ...candidate, remoteId,
              ...(incompleteAck ? { revisionId: incompleteAck.revisionId } : {}),
            }, 'pending', {
              lastSyncError: undefined,
              conflictRemoteDream: undefined,
            });
            await queueAndPersist(pendingVersion, incompleteAck ? undefined : clientRequestId);
            return;
          }
        }
      });
    },
    [
      buildQueuedMutation,
      canUseRemoteSync,
      dreamsRef,
      hasNetwork,
      livePendingMutationsRef,
      persistLocalDreams,
      persistRemoteDreams,
      persistMigrationResolution,
      reloadDreams,
      queueOfflineOperation,
      resolveRemoteId,
      resolveCurrentDream,
      runSerializedDreamWrite,
      sessionReady,
      syncPendingMutations,
      tier,
    ]
  );

  /**
   * `priorTarget` names the dream when `updatedDream` gives it an identity. With `change`, only that
   * is written, on the dream as it is now.
   */
  const updateDream = useCallback(
    async (updatedDream: DreamAnalysis, priorTarget?: DreamTarget, change?: DreamChange) => {
      if (priorTarget !== undefined) {
        const prior = resolveDreamTarget(dreamsRef.current, priorTarget);
        if (!prior || (prior.remoteId != null && prior.remoteId !== updatedDream.remoteId) ||
          (prior.clientRequestId && prior.clientRequestId !== updatedDream.clientRequestId)) {
          throw new Error('Dream identity is ambiguous or missing');
        }
        if (updatedDream.remoteId == null) {
          await updateDreamFromBase(prior, updatedDream, prior);
          return;
        }
        // The server answers a creation it already knows with the row it stored then, which can be
        // older than the phone's: take the identity from it, never its content.
        if (prior.remoteId != null) return;
        if (hasWaitingCreation(livePendingMutationsRef.current, prior)) {
          // The queue holds this creation and the edits made since: its own answer brings the identity.
          void syncPendingMutations({ target: prior }).catch((error) => {
            logger.warn('Background dream creation sync failed', error);
          });
          return;
        }
        const { remoteId, revisionId, updatedAt } = updatedDream;
        await updateDreamFromBase({ ...updatedDream, remoteId: undefined }, { ...prior, remoteId, revisionId, updatedAt }, prior);
        return;
      }
      const current = resolveDreamTarget(dreamsRef.current, updatedDream);
      if (!current) throw new Error('Dream identity is ambiguous or missing');
      const next = change ? change(current) : updatedDream;
      // A change that no longer applies writes nothing: a waiting conflict stays for the person to settle.
      if (change && next === current) return;
      await updateDreamFromBase(current, next);
    },
    [dreamsRef, livePendingMutationsRef, syncPendingMutations, updateDreamFromBase]
  );

  /**
   * Apply optional quick categorization against the latest dream revision.
   * A late enrichment must never overwrite an analysis that has started or
   * completed since the dream was first saved.
   */
  const applyDreamCategorization = useCallback(
    async (target: DreamTarget, categorization: DreamCategorization): Promise<DreamAnalysis | null> => {
      const currentDream = resolveDreamTarget(dreamsRef.current, target);
      if (!currentDream) {
        return null;
      }

      if (
        currentDream.isAnalyzed
        || currentDream.analysisStatus === 'pending'
        || currentDream.analysisStatus === 'done'
      ) {
        return currentDream;
      }

      const enrichedDream: DreamAnalysis = {
        ...currentDream,
        // A dream keeps the name its pre-analysis gave it on arrival; first words only stand in.
        title: keepsDreamName(currentDream) ? currentDream.title : categorization.title,
        theme: categorization.theme,
        dreamType: currentDream.memory?.origin === 'remembered'
          ? currentDream.dreamType
          : categorization.dreamType,
        hasPerson: categorization.hasPerson,
        hasAnimal: categorization.hasAnimal,
        clientUpdatedAt: Date.now(),
      };

      await updateDream(enrichedDream);
      return enrichedDream;
    },
    [dreamsRef, updateDream]
  );

  /**
   * Delete a dream
   */
  // A recall draft keeps the dream's transcript and every question and answer
  // about it: it goes when the dream goes.
  const recallAccountId = user?.id ?? null;
  const forgetRecallDraft = useCallback(async (dream: DreamAnalysis) => {
    try {
      await removeDreamRecallDraft(getDreamRecallStorageId(dream, recallAccountId));
    } catch {
      // Best-effort: the draft is unreachable once its dream is gone.
    }
  }, [recallAccountId]);

  const deleteDream = useCallback(
    async (target: DreamTarget) => {
      if (!canUseRemoteSync) {
        await withGuestDreamRecordingLock(async () => {
          const currentDreams = dreamsRef.current;
          const existing = resolveDreamTarget(currentDreams, target);
          if (!existing) throw new Error('Dream identity is ambiguous or missing');
          // A failed startup migration may have left a legacy counter behind
          // the durable journal. Preserve that evidence before removing it.
          await preserveGuestDreamRecordingCountBeforeDeletion(currentDreams.length);
          // If finalizing the save previously failed, commit its slot before
          // removing the only durable evidence that it was spent.
          await commitGuestDreamRecording(existing);
          await persistLocalDreams(removeDream(currentDreams, existing), { base: currentDreams });
          await clearPendingImageJobsForDream(target);
          await forgetRecallDraft(existing);
        });
        return;
      }

      const dreamId = typeof target === 'number' ? target : target.id;
      const currentDreams = dreamsRef.current;
      const existing = resolveDreamTarget(currentDreams, target);

      if (!existing) throw new Error('Dream identity is ambiguous or missing');

      if (existing.migrationRecovery) {
        const deleting = setDreamSyncState({ ...existing, migrationRecovery: {
          ...existing.migrationRecovery, operation: 'delete' as const,
          mutationId: generateMutationId(), receiptId: generateMutationId(),
        } }, 'pending');
        await persistMigrationResolution(existing, deleting);
        await reloadDreams();
        await clearPendingImageJobsForDream(target);
        await forgetRecallDraft(existing);
        return;
      }

      const remoteId = resolveRemoteId(target);
      if (!remoteId) {
        if (!existing) throw new Error('Dream identity is ambiguous or missing');
        // An upload may already be in flight. Keep a durable identity-based
        // deletion instead of forgetting the create and resurrecting on refresh.
        await queueOfflineOperation(
          buildQueuedMutation('delete', existing, { dreamId, tombstone: existing }),
          (prev) => removeDream(prev, target)
        );
        await clearPendingImageJobsForDream(target);
        await forgetRecallDraft(existing);
        return;
      }

      const queueAndPersist = async () => {
        await clearQueuedMutationsForDream(target);
        await queueOfflineOperation(
          buildQueuedMutation('delete', existing!, {
            dreamId,
            remoteId,
            tombstone: existing!,
          }),
          (prev) => removeDream(prev, target, remoteId)
        );
        await forgetRecallDraft(existing!);
      };

      if (!hasNetwork || !sessionReady) {
        await queueAndPersist();
        // If the token arrived meanwhile, nothing else would send this deletion.
        if (hasNetwork) {
          void syncPendingMutations().catch((error) => {
            logger.warn('Background dream deletion sync failed', error);
          });
        }
        return;
      }

      try {
        await clearQueuedMutationsForDream(target);
        await deleteDreamFromSupabase(remoteId, existing.revisionId).catch((error) => {
          // The reply to a chat message does not bring the revision it gave the row: deleting the
          // dream just after would be refused, though what the person wrote has not changed.
          if (!isConflictError(error) || !error.remoteDream || !hasSameWriting(existing, error.remoteDream)) throw error;
          return deleteDreamFromSupabase(remoteId, error.remoteDream.revisionId);
        });
        await persistRemoteDreams((prev) => removeDream(prev, target, remoteId));
        await clearPendingImageJobsForDream(target);
        await forgetRecallDraft(existing);
      } catch (error) {
        if (isConflictError(error) && existing) {
          await markDreamConflict(existing, error.remoteDream, error.message);
          return;
        }
        logger.warn('Falling back to offline dream delete', error);
        await queueAndPersist();
      }
    },
    [buildQueuedMutation, canUseRemoteSync, clearPendingImageJobsForDream, clearQueuedMutationsForDream, dreamsRef, forgetRecallDraft, hasNetwork, markDreamConflict, persistLocalDreams, persistRemoteDreams, persistMigrationResolution, reloadDreams, queueOfflineOperation, resolveRemoteId, sessionReady, syncPendingMutations]
  );

  /**
   * Toggle dream favorite status
   */
  const toggleFavorite = useCallback(
    async (target: DreamTarget) => {
      const currentDreams = dreamsRef.current;
      const existing = resolveDreamTarget(currentDreams, target);
      if (!existing) throw new Error('Dream identity is ambiguous or missing');

      const updated = {
        ...existing,
        isFavorite: !existing.isFavorite,
        clientUpdatedAt: Date.now(),
      };
      const optimisticDreams = currentDreams.map((d) =>
        matchesDreamTarget(d, existing) ? updated : d
      );

      if (!canUseRemoteSync) {
        await persistLocalDreams(optimisticDreams);
        return;
      }

      await persistRemoteDreams(optimisticDreams);
      await updateDreamFromBase(existing, updated);
    },
    [canUseRemoteSync, dreamsRef, persistLocalDreams, persistRemoteDreams, updateDreamFromBase]
  );

  const reconcileImageJob = useCallback(
    async (job: PendingImageJob) => {
      const observedDream = resolveDreamTarget(dreamsRef.current, job.remoteDreamId != null
        ? { id: job.dreamId, remoteId: job.remoteDreamId } : job.dreamId);
      if (!observedDream) {
        // Jobs are kept in one list for the device. A dream that is not in the
        // journal on screen may belong to the account that just signed out, or
        // to a guest who is signing up: leave its job for its owner instead of
        // deleting it, and forget it only once it is old.
        if (isAbandonedImageJob(job)) await removePendingImageJob(job.jobId);
        return;
      }

      const accountEpoch = analysisEpochRef.current;
      if (job.analysisRequestId && observedDream.analysisRequestId !== job.analysisRequestId) {
        await removePendingImageJob(job.jobId);
        return;
      }

      let pairedStatus;
      if (job.analysisRequestId && job.remoteDreamId != null) {
        try {
          const workflow = await getDreamAnalysisJobStatus({
            dreamId: job.remoteDreamId, clientRequestId: job.analysisRequestId,
          });
          if (workflow.imageStatus?.jobId === job.jobId) pairedStatus = workflow.imageStatus;
        } catch (error) {
          if (!legacyJobLookup(error)) throw error;
        }
      }
      const status = pairedStatus ?? await getImageGenerationJobStatus(job.jobId);
      if (accountEpoch !== analysisEpochRef.current) return;
      // Never apply the image
      // response to the snapshot captured before the network request: a fast
      // image job can otherwise restore `analysisStatus: pending` after the
      // interpretation has already been persisted.
      const currentDream = resolveDreamTarget(dreamsRef.current, job.remoteDreamId != null
        ? { id: job.dreamId, remoteId: job.remoteDreamId } : job.dreamId);
      if (!currentDream) {
        if (isAbandonedImageJob(job)) await removePendingImageJob(job.jobId);
        return;
      }

      if (job.analysisRequestId && currentDream.analysisRequestId !== job.analysisRequestId) {
        await removePendingImageJob(job.jobId);
        return;
      }

      if (isActiveImageJobStatus(status.status)) {
        const nextStatus = status.status === 'running' ? 'running' : 'queued';
        if (job.status !== nextStatus || currentDream.imageJobStatus !== nextStatus) {
          await persistDreamClientState({
            ...currentDream,
            imageJobId: job.jobId,
            imageJobStatus: nextStatus,
            imageJobRequestId: job.clientRequestId,
          });
          await persistPendingImageJobState(
            pendingImageJobsRef.current.map((entry) =>
              entry.jobId === job.jobId ? { ...entry, status: nextStatus } : entry
            )
          );
        }
        return;
      }

      const finalizeTerminalImageJob = async (recordSuccessfulImage: boolean) => {
        if (recordSuccessfulImage && !user) {
          try {
            await incrementLocalImageCount({ jobId: job.jobId });
          } catch (error) {
            logger.warn('[useDreamJournal] Failed to increment guest image quota', error);
            quotaService.invalidate(user);
            return;
          }
        }
        try {
          await removePendingImageJob(job.jobId);
        } catch (error) {
          logger.warn('[useDreamJournal] Failed to clear pending image job', error);
        }
        if (recordSuccessfulImage && isMockMode) {
          try {
            await markMockImage({ id: job.dreamId });
          } catch (error) {
            logger.warn('[useDreamJournal] Failed to record mock image quota', error);
          }
        }
        quotaService.invalidate(user);
        if (job.analysisRequestId && currentDream.analysisStatus === 'done'
          && accountEpoch === analysisEpochRef.current) {
          setLastAnalysisOutcome({ dreamId: currentDream.id, status: 'done', completedAt: Date.now() });
        }
      };

      if (status.status === 'succeeded' && status.resultPayload?.imageUrl) {
        markPerformance('image.result_observed', {
          trace: performanceTraceId(`image:${currentDream.clientRequestId ?? currentDream.id}`),
        });
        const nextDream: DreamAnalysis = {
          ...currentDream,
          analysisIllustrationJobId: currentDream.analysisIllustrationJobId === job.jobId
            ? undefined : currentDream.analysisIllustrationJobId,
          imageUrl: status.resultPayload.imageUrl,
          thumbnailUrl: getThumbnailUrl(status.resultPayload.imageUrl),
          imageSource: 'ai',
          imageUpdatedAt: Date.now(),
          imageGenerationFailed: false,
          imageJobId: undefined,
          imageJobStatus: undefined,
          imageJobRequestId: undefined,
          imageJobErrorCode: undefined,
          imageJobErrorMessage: undefined,
        };

        if (canUseRemoteSync && currentDream.remoteId != null) {
          try {
            // The worker persists image_url on the dream before marking the job as
            // succeeded. Refresh that server-owned revision instead of sending a
            // redundant stale update that would create a revision conflict.
            const remoteDream = await fetchDreamFromSupabase(currentDream.remoteId, user?.id);
            if (accountEpoch !== analysisEpochRef.current) return;
            const latest = resolveDreamTarget(dreamsRef.current, currentDream);
            if (!latest || (job.analysisRequestId && latest.analysisRequestId !== job.analysisRequestId)) return;
            const refreshedDream = mergeServerDreamWithLocalState(remoteDream, nextDream);
            await persistRemoteDreams((prev) => upsertDream(prev, refreshedDream));
            await finalizeTerminalImageJob(true);
            return;
          } catch (error) {
            if (accountEpoch !== analysisEpochRef.current) return;
            logger.warn('[useDreamJournal] Failed to refresh the completed image job from the server', error);
            await persistDreamClientState(nextDream);
            await finalizeTerminalImageJob(true);
            return;
          }

        }

        try {
          await updateDream(nextDream);
        } catch (error) {
          logger.warn('[useDreamJournal] Failed to persist completed image job', error);
          await persistDreamClientState(nextDream);
        }

        await finalizeTerminalImageJob(true);
        return;
      }

      const failedDream: DreamAnalysis = {
        ...currentDream,
        analysisIllustrationJobId: currentDream.analysisIllustrationJobId === job.jobId
          ? undefined : currentDream.analysisIllustrationJobId,
        imageGenerationFailed: currentDream.imageUrl ? currentDream.imageGenerationFailed : true,
        imageJobId: undefined,
        imageJobStatus: undefined,
        imageJobRequestId: undefined,
        imageJobErrorCode: status.errorCode ?? undefined,
        imageJobErrorMessage: status.errorMessage ?? undefined,
      };

      if (job.analysisRequestId) {
        // Paired success and failure belong to the server's reading transaction.
        await persistDreamClientState(failedDream);
      } else if (!currentDream.imageUrl) {
        try {
          await updateDream(failedDream);
        } catch (error) {
          logger.warn('[useDreamJournal] Failed to persist failed image job', error);
          await persistDreamClientState(failedDream);
        }
      } else {
        await persistDreamClientState(failedDream);
      }

      await finalizeTerminalImageJob(false);
    },
    [
      canUseRemoteSync,
      dreamsRef,
      isMockMode,
      persistDreamClientState,
      persistPendingImageJobState,
      persistRemoteDreams,
      removePendingImageJob,
      updateDream,
      user,
    ]
  );

  // Hydrate persisted jobs once the journal is ready; publish recovered image
  // state through the same guarded storage operations as other journal updates.
  useEffect(() => {
    if (!loaded) {
      return;
    }

    let active = true;
    void getPendingImageJobs().then(jobs => {
      if (active) return hydratePendingImageJobs(jobs);
    }).catch(error => logger.warn('Failed to restore pending image jobs', error));
    return () => { active = false; };
  }, [hydratePendingImageJobs, loaded]);

  // The reading can complete while the app is gone. Its server snapshot names
  // an illustration still in progress, even if the client never saved a job.
  useEffect(() => {
    if (!loaded || !canUseRemoteSync || !isAnalysisJobsEnabled() || pendingImageJobsVersion === 0) return;
    const pending = dreams.find((dream) => dream.remoteId != null && dream.analysisStatus === 'done'
      && getDreamSyncState(dream) === 'clean' && isAnalysisRequestId(dream.analysisRequestId)
      && isAnalysisRequestId(dream.analysisIllustrationJobId)
      && !pendingImageJobsRef.current.some((job) => job.remoteDreamId === dream.remoteId));
    if (!pending || !isAnalysisRequestId(pending.analysisRequestId)) return;
    const jobId = pending.analysisIllustrationJobId;
    if (!isAnalysisRequestId(jobId)) return;
    void registerPendingImageJob(pending, {
      jobId,
      clientRequestId: pending.analysisRequestId,
      analysisRequestId: pending.analysisRequestId,
      status: 'queued',
    }).catch((error) => logger.warn('[useDreamJournal] Failed to recover the paired illustration', error));
  }, [canUseRemoteSync, dreams, loaded, pendingImageJobsVersion, registerPendingImageJob]);

  useEffect(() => {
    if (!loaded || !hasNetwork || !isAppActive || pendingImageJobsRef.current.length === 0) {
      return;
    }

    let cancelled = false;
    let polling = false;
    let refreshRequested = false;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      if (cancelled || polling) return;
      polling = true;
      if (timeoutId) clearTimeout(timeoutId);
      const jobs = [...pendingImageJobsRef.current];
      for (const job of jobs) {
        if (cancelled) {
          return;
        }

        try {
          await reconcileImageJob(job);
        } catch (error) {
          logger.warn('[useDreamJournal] Failed to poll image job', error);
        }
      }

      if (!cancelled && pendingImageJobsRef.current.length > 0) {
        const delayMs = refreshRequested ? 0
          : liveJobFallbackDelay(getImageJobPollDelay(imageJobPollAttemptRef.current), hasLiveUpdates());
        if (!refreshRequested) imageJobPollAttemptRef.current += 1;
        refreshRequested = false;
        timeoutId = setTimeout(() => {
          void poll();
        }, delayMs);
      }
      polling = false;
    };

    const unsubscribe = subscribeToJobUpdates((update) => {
      if (update.jobType !== 'generate_image' || !pendingImageJobsRef.current.some((job) =>
        job.remoteDreamId === update.dreamId && job.clientRequestId === update.requestId)) return;
      if (polling) refreshRequested = true;
      else void poll();
    });
    void poll();

    return () => {
      cancelled = true;
      unsubscribe();
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    };
  }, [hasLiveUpdates, hasNetwork, isAppActive, loaded, pendingImageJobsVersion, reconcileImageJob, subscribeToJobUpdates]);

  // A durable analysis can finish while the process is gone. Reattach to its
  // persisted result without admitting another job or writing server state.
  useEffect(() => {
    if (!loaded || !canUseRemoteSync || !isAnalysisJobsEnabled() || !user ||
      !hasNetwork || !isAppActive || !pendingMutationsLoaded || pendingMutationsScope !== userScope) {
      return;
    }

    const epoch = analysisEpochRef.current;
    let cancelled = false;
    let polling = false;
    let refreshRequested = false;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    const isCurrent = () => !cancelled && isAppActiveRef.current && analysisScopeRef.current === userScope &&
      analysisEpochRef.current === epoch;
    const isObservable = (dream: DreamAnalysis) => dream.remoteId != null &&
      dream.analysisStatus === 'pending' &&
      isResumableAnalysisRequest(dream) &&
      activeAnalysis?.dreamId !== dream.id && getDreamSyncState(dream) === 'clean' &&
      !livePendingMutationsRef.current.some(mutation =>
        matchesDreamTarget(getMutationDreamTarget(mutation), dream));

    const poll = async () => {
      if (cancelled || polling) return;
      polling = true;
      if (timeoutId) clearTimeout(timeoutId);
      const pending = dreamsRef.current.filter(isObservable);
      for (const pendingDream of pending) {
        if (!isCurrent()) return;
        try {
          let workflow: AnalysisJobStatusResponse | undefined;
          try {
            workflow = await getDreamAnalysisJobStatus({
              dreamId: pendingDream.remoteId!, clientRequestId: pendingDream.analysisRequestId!,
            });
          } catch (error) {
            if (!legacyJobLookup(error)) throw error;
          }
          if (workflow?.status === 'queued' || workflow?.status === 'running') continue;
          if (!isCurrent()) return;
          const remoteDream = await fetchDreamFromSupabase(pendingDream.remoteId!, user.id);
          if (!isCurrent()) return;
          if (remoteDream.remoteId !== pendingDream.remoteId ||
            remoteDream.analysisRequestId !== pendingDream.analysisRequestId ||
            remoteDream.transcript !== pendingDream.transcript ||
            (remoteDream.analysisStatus !== 'done' && remoteDream.analysisStatus !== 'failed') ||
            (remoteDream.analysisStatus === 'done' && !remoteDream.isAnalyzed)) {
            continue;
          }
          const latest = resolveDreamTarget(dreamsRef.current, pendingDream);
          if (!latest || !isObservable(latest) || !areDreamsEqualForLocalState(latest, pendingDream)) continue;
          const recoveryBase = latest;
          let recoveredSnapshot: DreamAnalysis | undefined;
          await persistRemoteDreams((previous) => {
            const current = resolveDreamTarget(previous, pendingDream);
            // A response must not overwrite a newer local edit, retry, deletion,
            // or another account, even if that edit finished syncing meanwhile.
            if (!isCurrent() || !current || !isObservable(current) ||
              !areDreamsEqualForLocalState(current, recoveryBase)) return previous;
            const merged = mergeServerDreamWithLocalState(remoteDream, current);
            const recovered = remoteDream.analysisStatus === 'done'
              ? stampDreamAnalysisTranscript(merged, merged.transcript)
              : { ...merged, analysisRequestId: undefined };
            recoveredSnapshot = recovered;
            return upsertDream(previous, recovered);
          });
          // Publishing the recovered dream may clean up this effect. Account
          // and dream identity still guard the outcome after the cache write.
          const published = resolveDreamTarget(dreamsRef.current, pendingDream);
          const reservedRequestId = analysisRequestIdsRef.current.get(getDreamIdentityKey(pendingDream));
          if (recoveredSnapshot && published && areDreamsEqualForLocalState(published, recoveredSnapshot) &&
            (!reservedRequestId || reservedRequestId === pendingDream.analysisRequestId) &&
            analysisScopeRef.current === userScope && analysisEpochRef.current === epoch) {
            analysisStatusOverridesRef.current.delete(getDreamIdentityKey(pendingDream));
            analysisRequestIdsRef.current.delete(getDreamIdentityKey(pendingDream));
            quotaService.invalidate(user);
            if (!isAnalysisRequestId(remoteDream.analysisIllustrationJobId)) {
              setLastAnalysisOutcome({
                dreamId: pendingDream.id,
                status: remoteDream.analysisStatus,
                completedAt: Date.now(),
              });
            }
          }
        } catch (error) {
          if (isCurrent()) logger.warn('[useDreamJournal] Failed to refresh pending analysis', error);
        }
      }
      attempt += 1;
      if (isCurrent() && attempt < MAX_ANALYSIS_JOB_POLL_ATTEMPTS &&
        dreamsRef.current.some(isObservable)) {
        const delay = refreshRequested ? 0
          : liveJobFallbackDelay(getAnalysisJobPollDelay(attempt - 1), hasLiveUpdates());
        timeoutId = setTimeout(() => { void poll(); }, delay);
        refreshRequested = false;
      }
      polling = false;
    };

    const unsubscribe = subscribeToJobUpdates((update) => {
      if (update.jobType !== 'analyze_dream' || !dreamsRef.current.some((dream) =>
        isObservable(dream) && dream.remoteId === update.dreamId && dream.analysisRequestId === update.requestId)) return;
      if (polling) refreshRequested = true;
      else void poll();
    });
    void poll();
    return () => {
      cancelled = true;
      unsubscribe();
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [activeAnalysis, canUseRemoteSync, dreams, dreamsRef, hasLiveUpdates, hasNetwork, isAppActive, loaded,
    livePendingMutationsRef, pendingMutationsLoaded, pendingMutationsScope, persistRemoteDreams, subscribeToJobUpdates, user, userScope]);

  /**
   * Queue async image generation for an existing dream
   */
  const generateDreamImage = useCallback(
    async (
      target: DreamTarget,
      options?: {
        prompt?: string;
        transcript?: string;
        previousImageUrl?: string;
        clientRequestId?: string;
      }
    ): Promise<DreamAnalysis> => {
      const dreamId = typeof target === 'number' ? target : target.id;
      const dream = resolveDreamTarget(dreamsRef.current, target);
      if (!dream) {
        throw new Error(`Dream with id ${dreamId} not found`);
      }

      const prompt = options?.prompt?.trim();
      const transcript = options?.transcript?.trim() ?? dream.transcript?.trim() ?? dream.interpretation?.trim();
      if (!prompt && !transcript) {
        throw new Error('Missing prompt or transcript');
      }

      const result = await submitImageJobForDream(dream, {
        clientRequestId:
          options?.clientRequestId ??
          (tier !== 'plus' && !dream.imageUrl && dream.isAnalyzed ? dream.analysisRequestId : undefined),
        prompt,
        transcript,
        previousImageUrl: options?.previousImageUrl ?? dream.imageUrl,
      });

      return result.dream;
    },
    [dreamsRef, submitImageJobForDream, tier]
  );

  const retryDreamSync = useCallback(
    async (target: DreamTarget) => {
      const dream = resolveDreamTarget(dreamsRef.current, target);
      if (!dream) throw new Error('Dream identity is ambiguous or missing');
      if (dream.migrationRecovery) {
        if (getDreamSyncState(dream) === 'conflict') return;
        // Resume the owner-attributed guest receipt instead of creating a second
        // queue writer for the same unfinished migration.
        await reloadDreams();
        return;
      }

      let retried = await retryDreamMutations(target);
      const resetDream = setDreamSyncState(dream, 'pending', {
        lastSyncError: undefined,
        conflictRemoteDream: undefined,
      });

      if (retried) {
        await persistRemoteDreams((prev) => {
          // An in-flight acknowledgement can land while retry markers are saved.
          // Never overwrite its remote identity/revision with the pre-await dream.
          const latest = resolveDreamTarget(prev, target);
          if (!latest || getDreamSyncState(latest) === 'clean') return prev;
          return upsertDream(prev, setDreamSyncState(latest, 'pending', {
            lastSyncError: undefined,
            conflictRemoteDream: undefined,
          }));
        });
      } else if (getDreamSyncState(dream) !== 'clean') {
        const resolvedDream = {
          ...resetDream,
          remoteId: resetDream.remoteId ?? resolveRemoteId(target),
        };
        await queueOfflineOperation(
          buildQueuedMutation(resolvedDream.remoteId != null ? 'update' : 'create', resolvedDream),
          (prev) => upsertDream(prev, resolvedDream)
        );
        retried = true;
      }

      if (retried) {
        await syncPendingMutations({ refreshNetworkState: true });
      }
    },
    [
      buildQueuedMutation,
      dreamsRef,
      persistRemoteDreams,
      queueOfflineOperation,
      resolveRemoteId,
      retryDreamMutations,
      syncPendingMutations,
      reloadDreams,
    ]
  );

  const resolveDreamConflict = useCallback(
    async (target: DreamTarget, resolution: 'keep_local' | 'use_server') => {
      const dream = resolveDreamTarget(dreamsRef.current, target);
      if (!dream || getDreamSyncState(dream) !== 'conflict') {
        return;
      }

      if (!canUseRemoteSync || !hasNetwork) {
        await markDreamConflict(
          dream,
          dream.conflictRemoteDream,
          'An internet connection is required to resolve this sync conflict.'
        );
        return;
      }

      let remoteConflictDream: DreamAnalysis | undefined;
      try {
        if (!user?.id) return;
        const remoteId = dream.remoteId ?? dream.migrationRecovery?.remoteId;
        remoteConflictDream = (remoteId != null
          ? await fetchDreamFromSupabase(remoteId, user.id)
          : dream.clientRequestId
            ? await fetchDreamByClientRequestId(dream.clientRequestId, user.id)
            : null) ?? undefined;
      } catch (error) {
        logger.warn('[useDreamJournal] Failed to refresh the server dream before conflict resolution', error);
      }

      if (!remoteConflictDream) {
        await markDreamConflict(
          dream,
          dream.conflictRemoteDream,
          'The latest server version could not be loaded. Check your connection and try again.'
        );
        return;
      }

      if (dream.migrationRecovery) {
        const recovery = dream.migrationRecovery;
        if (remoteConflictDream.remoteId !== recovery.remoteId || !remoteConflictDream.revisionId) {
          throw new Error('The server dream identity could not be confirmed');
        }
        const resolved = resolution === 'use_server'
          ? mergeServerDreamWithLocalState(remoteConflictDream, dream)
          : setDreamSyncState({
              ...dream,
              migrationRecovery: {
                ...recovery,
                mutationId: generateMutationId(),
                receiptId: generateMutationId(),
                revisionId: remoteConflictDream.revisionId,
              },
            }, 'pending', { lastSyncError: undefined, conflictRemoteDream: undefined });
        await persistMigrationResolution(dream, resolved);
        await reloadDreams();
        return;
      }

      if (resolution === 'use_server') {
        const resolved = mergeServerDreamWithLocalState(remoteConflictDream, dream);
        await clearQueuedMutationsForDream(target);
        await persistRemoteDreams((prev) => upsertDream(prev, resolved));
        return;
      }

      const retriedDream = setDreamSyncState(
        keepOwnEdits(livePendingMutationsRef.current, dream, remoteConflictDream),
        'pending',
        { lastSyncError: undefined, conflictRemoteDream: undefined }
      );

      await clearQueuedMutationsForDream(target);
      await queueOfflineOperation(
        buildQueuedMutation('update', retriedDream, { before: valuesBeforeEdit(remoteConflictDream, retriedDream) }),
        (prev) => upsertDream(prev, retriedDream)
      );
      await syncPendingMutations();
    },
    [
      buildQueuedMutation,
      canUseRemoteSync,
      clearQueuedMutationsForDream,
      dreamsRef,
      hasNetwork,
      livePendingMutationsRef,
      markDreamConflict,
      persistRemoteDreams,
      persistMigrationResolution,
      reloadDreams,
      queueOfflineOperation,
      syncPendingMutations,
      user,
    ]
  );

  /**
   * Analyze a dream (separate from recording)
   * Checks quota, calls AI analysis API, and updates dream with results
   */
  const analyzeDream = useCallback(
    async (
      target: DreamTarget,
      transcript: string,
      options?: {
        replaceExistingImage?: boolean;
        lang?: string;
        onProgress?: (step: AnalysisStep) => void;
        analyticsSource?: AnalysisSource;
      }
    ): Promise<DreamAnalysis> => {
      const epoch = analysisEpochRef.current;
      const dreamId = typeof target === 'number' ? target : target.id;
      const shouldReplaceImage = options?.replaceExistingImage === true;

      // Find the dream to update
      const dream = resolveDreamTarget(dreamsRef.current, target);
      if (!dream) {
        // Preserve the public quota error contract even while authenticated
        // dreams are still loading from the server.
        const status = await quotaService.getQuotaStatus(user, tier);
        if (!status.canAnalyze) {
          throw new QuotaError(QuotaErrorCode.ANALYSIS_LIMIT_REACHED, tier);
        }
        throw new Error(`Dream with id ${dreamId} not found`);
      }

      const shouldUseServerAnalysis =
        isAnalysisJobsEnabled() && canUseRemoteSync && Boolean(user) && !isMockMode;
      const inMemoryRequestId = analysisRequestIdsRef.current.get(getDreamIdentityKey(dream));
      // An accepted job stays pending through transport failures. A server-backed
      // failed dream is terminal: its refunded receipt needs a new admission.
      const persistedRequestId = isResumableAnalysisRequest(dream)
        && !(shouldUseServerAnalysis && dream.analysisStatus === 'failed')
        ? dream.analysisRequestId
        : undefined;
      const isResumingAnalysis = Boolean(inMemoryRequestId || persistedRequestId);
      const requestId = inMemoryRequestId ?? persistedRequestId ?? generateUUID();
      // Reserve synchronously before the first await so rapid duplicate calls
      // share one server idempotency key.
      analysisRequestIdsRef.current.set(getDreamIdentityKey(dream), requestId);

      if (!isResumingAnalysis && !shouldUseServerAnalysis) {
        // This gate is only for a brand-new attempt. A persisted retry has
        // already claimed (or attempted to claim) quota; the server verifies
        // the idempotency key without charging it again. An unanswered check is
        // not a refusal either: the server counts the claim itself.
        const status = await quotaService.getQuotaStatus(user, tier).catch(() => null);
        if (status && !status.canAnalyze && status.guestBootstrapStatus !== 'degraded') {
          analysisRequestIdsRef.current.delete(getDreamIdentityKey(dream));
          throw new QuotaError(QuotaErrorCode.ANALYSIS_LIMIT_REACHED, tier);
        }
      }

      const analysisTrace = performanceTraceId(requestId);
      const analysisStartedAt = Date.now();
      void trackProductEvent('analysis_started', {
        source: options?.analyticsSource ?? 'unknown',
        tier,
        guest_status: user ? 'signed_in' : 'guest',
      });

      const assertAnalysisScope = () => {
        if (analysisScopeRef.current !== userScope || analysisEpochRef.current !== epoch) throw new Error('Analysis account changed');
      };
      let currentDreamState = dream;
      let analysisBase = dream;
      /** Takes back a request that started nothing, and only it: an edit made meanwhile stays. */
      const withdrawRequest = () => updateDream(currentDreamState, undefined, (latest) =>
        latest.analysisRequestId === requestId
        && (analysisBase.analysisRequestId !== requestId || latest.analysisStatus !== analysisBase.analysisStatus) ? {
          ...latest,
          analysisStatus: analysisBase.analysisStatus,
          analysisRequestId: analysisBase.analysisRequestId,
        } : latest);
      /** Another device's analysis holds the dream, ended or under way: this request gave way to it. */
      const gaveWay = () => {
        const { analysisStatus, analysisRequestId, analyzedAt } = resolveCurrentDream(currentDreamState);
        if (!canUseRemoteSync || analysisRequestId === requestId) return false;
        // A photo added elsewhere also changes the request: the reading asked again is still the same one.
        return analysisStatus === 'pending' || (analysisStatus === 'done'
          && (analysisBase.analysisStatus !== 'done' || analyzedAt !== analysisBase.analyzedAt));
      };
      const forgetRequest = () => {
        analysisRequestIdsRef.current.delete(getDreamIdentityKey(dream));
        analysisStatusOverridesRef.current.delete(getDreamIdentityKey(dream));
      };
      try {
        assertAnalysisScope();
        markPerformance('analysis.requested', { trace: analysisTrace });
        // Resolve the target's existing create/update receipt before a direct write.
        if (canUseRemoteSync) {
          await syncPendingMutations({ target: dream });
          assertAnalysisScope();
          const current = resolveCurrentDream(dream);
          if (current.migrationRecovery || getDreamSyncState(current) === 'conflict' ||
            livePendingMutationsRef.current.some(mutation => matchesDreamTarget(getMutationDreamTarget(mutation), current))) {
            throw new Error('Dream changes must be synchronized before analysis');
          }
        }
        analysisBase = resolveCurrentDream(dream);
        // Initial pending state
        currentDreamState = {
          ...analysisBase,
          analysisStatus: 'pending',
          analysisRequestId: requestId,
          clientUpdatedAt: analysisStartedAt,
        };
        analysisStatusOverridesRef.current.set(getDreamIdentityKey(dream), 'pending');
        await updateDream(currentDreamState);
        assertAnalysisScope();
        await syncPendingMutations({ target: currentDreamState });
        assertAnalysisScope();
        if (canUseRemoteSync && (resolveCurrentDream(currentDreamState).migrationRecovery || livePendingMutationsRef.current.some(mutation =>
          matchesDreamTarget(getMutationDreamTarget(mutation), currentDreamState)))) {
          throw new Error('Dream changes must be synchronized before analysis');
        }
        markPerformance('analysis.target_synced', { trace: analysisTrace });
      } catch (error) {
        if (analysisScopeRef.current === userScope) {
          forgetRequest();
          // Nothing was asked of the server: left waiting, the dream would show a reading in progress.
          await withdrawRequest().catch((withdrawError) => {
            logger.warn('Could not withdraw an analysis request', withdrawError);
          });
        }
        throw error;
      }
      const syncedDream = resolveCurrentDream(currentDreamState);
      if (gaveWay()) {
        // Asking again would be counted twice and replace the reading, or stop the one under way.
        forgetRequest();
        setLastAnalysisOutcome(syncedDream.analysisStatus === 'done' ? { dreamId, status: 'done', completedAt: Date.now() } : null);
        return syncedDream;
      }
      const useServerAnalysisJob =
        shouldUseServerAnalysis && syncedDream.remoteId != null;

      // Get fingerprint for guest users to enable server-side quota tracking
      const fingerprint = !user ? await getDeviceFingerprint() : undefined;

      // Text analysis completes independently. Image jobs are opt-in: only an
      // explicit replaceExistingImage:true submits or registers illustration.
      const progressOrder: AnalysisStep[] = shouldReplaceImage
        ? [
            AnalysisStep.ANALYZING,
            AnalysisStep.GENERATING_IMAGE,
            AnalysisStep.FINALIZING,
            AnalysisStep.COMPLETE,
          ]
        : [
            AnalysisStep.ANALYZING,
            AnalysisStep.FINALIZING,
            AnalysisStep.COMPLETE,
          ];
      let progressIndex = progressOrder.indexOf(AnalysisStep.ANALYZING);
      const emitProgress = (step: AnalysisStep) => {
        if (!options?.onProgress) return;
        const nextIndex = progressOrder.indexOf(step);
        if (nextIndex === -1) return;
        if (nextIndex >= progressIndex) {
          progressIndex = nextIndex;
          options.onProgress(step);
        }
      };

      let submission: AnalysisSubmission = 'direct';

      const finishServerAnalysis = async (remoteDream: DreamAnalysis, latestDream: DreamAnalysis) => {
        assertAnalysisScope();
        // Only the read result may mark it done: a failed read keeps it pending
        // for an image registered before a retry or recovery.
        analysisStatusOverridesRef.current.set(getDreamIdentityKey(dream), 'done');
        const mergedDream = mergeServerDreamWithLocalState(remoteDream, latestDream);
        const stampedDream = stampDreamAnalysisTranscript(mergedDream, mergedDream.transcript);
        // New workers persist the transcript stamp with the reading. The returned
        // snapshot needs no write-back, including its pending illustration marker.
        if (remoteDream.analysisTranscriptHash === stampedDream.analysisTranscriptHash) {
          await persistDreamClientState(stampedDream);
        } else {
          await updateDream(stampedDream);
        }
        await syncPendingMutations({ target: stampedDream });
        const refreshedDream = resolveCurrentDream(stampedDream);

        void trackProductEvent('analysis_completed', {
          duration_ms_bucket: getDurationMsBucket(Date.now() - analysisStartedAt),
          generated_image: Boolean(refreshedDream.imageUrl),
          tier,
        });
        analysisStatusOverridesRef.current.delete(getDreamIdentityKey(dream));
        analysisRequestIdsRef.current.delete(getDreamIdentityKey(dream));
        quotaService.invalidate(user);
        emitProgress(AnalysisStep.COMPLETE);
        if (!pendingImageJobsRef.current.some((job) =>
          job.remoteDreamId === refreshedDream.remoteId && job.analysisRequestId === requestId)) {
          setLastAnalysisOutcome({ dreamId, status: 'done', completedAt: Date.now() });
        }
        return refreshedDream;
      };

      setActiveAnalysis({ dreamId });
      try {
        if (useServerAnalysisJob) {
          assertAnalysisScope();
          markPerformance('analysis.http_started', { trace: analysisTrace });
          submission = 'submitting';
          let command;
          try {
            command = await submitDreamAnalysisJob({
              dreamId: syncedDream.remoteId!,
              analysisRequestId: requestId,
              lang: options?.lang,
              replaceExistingImage: shouldReplaceImage,
            });
          } catch (error) {
            const response = error as { status?: number; body?: { code?: string } } | null;
            if (response?.status === 409 && response.body?.code === 'ANALYSIS_ALREADY_COMPLETE') {
              // A synchronous request may have finished after consent withdrawal.
              // Recover its persisted reading without issuing another analysis.
              let completedDream: DreamAnalysis | undefined;
              try {
                completedDream = await fetchDreamFromSupabase(syncedDream.remoteId!, user?.id);
              } catch (readError) {
                logger.warn('[useDreamJournal] Completed analysis recovery read failed', readError);
              }
              assertAnalysisScope();
              if (completedDream?.isAnalyzed && completedDream.analysisStatus === 'done') {
                return await finishServerAnalysis(completedDream, resolveCurrentDream(syncedDream));
              }
            }
            throw error;
          }
          submission = 'accepted';
          markPerformance('analysis.job_accepted', { trace: analysisTrace });

          const status = await waitForAnalysisResult({
            remoteId: syncedDream.remoteId!, requestId,
            subscribe: subscribeToJobUpdates, hasLiveUpdates,
            isCurrent: () => isAppActiveRef.current && analysisEpochRef.current === epoch,
            read: () => getDreamAnalysisJobStatus(command.jobId),
          });
          assertAnalysisScope();
          markPerformance('analysis.result_observed', { trace: analysisTrace, terminal: Boolean(status) });
          if (!status) {
            throw new Error('Analysis is still running. Reopen the dream to refresh it.');
          }
          if (status.status === 'failed') {
            submission = 'terminal_failure';
            throw Object.assign(new Error(status.errorMessage || 'Dream analysis failed'), { code: status.errorCode });
          }

          let latestDream = resolveCurrentDream(syncedDream);
          const liveImage = status.imageStatus;
          const imageJob = liveImage
            ? { id: liveImage.jobId, status: liveImage.status, client_request_id: liveImage.clientRequestId }
            : status.resultPayload?.imageJob;
          if (
            shouldReplaceImage
            && imageJob
            && (imageJob.status === 'queued' || imageJob.status === 'running')
          ) {
            emitProgress(AnalysisStep.GENERATING_IMAGE);
            latestDream = await registerPendingImageJob(latestDream, {
              jobId: imageJob.id,
              clientRequestId: imageJob.client_request_id,
              analysisRequestId: liveImage ? requestId : undefined,
              status: imageJob.status,
            });
          } else if (shouldReplaceImage && (liveImage?.status === 'failed' || status.resultPayload?.imageJobErrorCode)) {
            latestDream = {
              ...latestDream,
              imageGenerationFailed: !latestDream.imageUrl,
              imageJobErrorCode: liveImage?.errorCode ?? status.resultPayload?.imageJobErrorCode ?? undefined,
            };
            await persistDreamClientState(latestDream);
          }

          emitProgress(AnalysisStep.FINALIZING);
          const remoteDream = await fetchDreamFromSupabase(syncedDream.remoteId!, user?.id);
          return await finishServerAnalysis(remoteDream, latestDream);
        }

        assertAnalysisScope();
        markPerformance('analysis.http_started', { trace: analysisTrace });
        // The dreamer's own symbols, so a returning place or person keeps its key.
        const knownSymbols = collectKnownSymbols(dreamsRef.current);
        const analysis = await analyzeDreamText(transcript, options?.lang, fingerprint, {
          remoteDreamId: syncedDream.remoteId,
          analysisRequestId: requestId,
          ...(knownSymbols.length ? { knownSymbols } : {}),
        });

        assertAnalysisScope();
        markPerformance('analysis.result_observed', { trace: analysisTrace, terminal: true });
        const { imagePrompt, quotaUsed, ...analysisFields } = analysis;
        analysisStatusOverridesRef.current.set(getDreamIdentityKey(dream), 'done');

        // The interpretation is the primary result. Persist it before starting
        // an independent image job so a fast poll, app backgrounding, or an
        // image admission failure cannot leave a successful analysis pending.
        // Text-only analysis must not touch in-flight or failed image state.
        // Never let an analysis payload overwrite the original transcript.
        const latestBeforeAnalysis = resolveCurrentDream(syncedDream);
        let next = applyJournalAnalysisResult(latestBeforeAnalysis, analysisFields, {
          authenticated: Boolean(user),
          replaceImage: shouldReplaceImage,
          analyzedTranscript: transcript,
          now: Date.now(),
        });
        await updateDream(next);
        await syncPendingMutations({ target: dream });
        next = resolveCurrentDream(next);

        if (shouldReplaceImage) {
          emitProgress(AnalysisStep.GENERATING_IMAGE);
          try {
            const submittedImage = await submitImageJobForDream(next, {
              clientRequestId: requestId,
              prompt: imagePrompt,
              previousImageUrl: next.imageUrl || undefined,
            });
            next = resolveCurrentDream(submittedImage.dream);
          } catch (error) {
            // Consent withdrawn before the illustration was sent: the reading stands,
            // and the illustration can still be asked for later rather than shown as failed.
            if (!(error instanceof AiConsentWithdrawnError)) {
              logger.warn('Image job submission failed', error);
              const latestDream = resolveCurrentDream(next);
              next = {
                ...latestDream,
                imageGenerationFailed: !latestDream.imageUrl && !dream.imageUrl,
                imageJobId: undefined,
                imageJobStatus: undefined,
                imageJobRequestId: undefined,
                imageJobErrorCode: 'IMAGE_JOB_SUBMISSION_FAILED',
                imageJobErrorMessage: error instanceof Error ? error.message : undefined,
              };
              await updateDream(next);
            }
          }
        }
        emitProgress(AnalysisStep.FINALIZING);

        if (!user) {
          // Persist local quota usage for offline enforcement
          try {
            const localCount = await incrementLocalAnalysisCount();
            if (quotaUsed?.analysis !== undefined) {
              await syncWithServerCount(
                Math.max(quotaUsed.analysis, localCount),
                'analysis'
              ).catch((err) => {
                logger.warn('[useDreamJournal] Failed to sync quota:', err);
              });
            }
          } catch (err) {
            logger.warn('[useDreamJournal] Failed to increment quota:', err);
          }
        }

        void trackProductEvent('analysis_completed', {
          duration_ms_bucket: getDurationMsBucket(Date.now() - analysisStartedAt),
          generated_image: Boolean(next.imageUrl),
          tier,
        });

        analysisStatusOverridesRef.current.delete(getDreamIdentityKey(dream));
        analysisRequestIdsRef.current.delete(getDreamIdentityKey(dream));

        if (isMockMode) {
          await markMockAnalysis({ id: dreamId }, tier === 'guest' && !dream.isAnalyzed);
        }

        quotaService.invalidate(user);
        emitProgress(AnalysisStep.COMPLETE);
        setLastAnalysisOutcome({ dreamId, status: 'done', completedAt: Date.now() });
        return next;
      } catch (error) {
        assertAnalysisScope();
        const disposition = getAnalysisFailureDisposition({
          error, submission,
          consentWithdrawn: error instanceof AiConsentWithdrawnError,
          requestDispatched: wasHttpRequestDispatched(error),
          resuming: isResumingAnalysis,
        });
        const quotaError = coerceQuotaError(error, tier);
        if (gaveWay()) {
          // This failure says nothing of the analysis that holds the dream now.
          forgetRequest();
          setLastAnalysisOutcome(null);
          throw quotaError ?? error;
        }
        if (disposition.kind === 'restore') {
          forgetRequest();
          setLastAnalysisOutcome(null);
          if (disposition.invalidateQuota) quotaService.invalidate(user);
          await withdrawRequest();
          throw error;
        }
        if (disposition.kind === 'pending') {
          if (disposition.clearOutcome) setLastAnalysisOutcome(null);
          analysisStatusOverridesRef.current.set(getDreamIdentityKey(dream), 'pending');
          await persistDreamClientState({
            ...resolveCurrentDream(currentDreamState),
            analysisStatus: 'pending', analysisRequestId: requestId,
          });
          throw quotaError ?? error;
        }

        setLastAnalysisOutcome({ dreamId, status: 'failed', completedAt: Date.now() });
        analysisStatusOverridesRef.current.set(getDreamIdentityKey(dream), 'failed');
        const failedDream: DreamAnalysis = {
          ...resolveCurrentDream(currentDreamState),
          analysisStatus: 'failed',
          ...(disposition.releaseRequest ? { analysisRequestId: undefined } : {}),
        };
        if (disposition.releaseRequest) {
          analysisRequestIdsRef.current.delete(getDreamIdentityKey(dream));
          quotaService.invalidate(user);
        }
        if (disposition.persistence === 'client') {
          await persistDreamClientState(failedDream);
          throw quotaError ?? error;
        }
        try {
          await updateDream(failedDream);
        } catch {
          logger.error('[useDreamJournal] Failed to persist failed analysis state');
          // Persist locally even if Supabase sync fails
          if (canUseRemoteSync) {
            await persistRemoteDreams((prev) => upsertDream(prev, failedDream));
          } else {
            const currentDreams = dreamsRef.current;
            const newDreams = currentDreams.map((d) => (matchesDreamTarget(d, dream) ? failedDream : d));
            await persistLocalDreams(newDreams);
          }
        }
        throw quotaError ?? error;
      } finally {
        setActiveAnalysis(null);
      }
    },
    [
      canUseRemoteSync,
      dreamsRef,
      isMockMode,
      persistLocalDreams,
      persistDreamClientState,
      persistRemoteDreams,
      registerPendingImageJob,
      resolveCurrentDream,
      submitImageJobForDream,
      syncPendingMutations,
      updateDream,
      user,
      userScope,
      tier,
      livePendingMutationsRef,
      subscribeToJobUpdates,
      hasLiveUpdates,
    ]
  );

  return {
    accountId: user?.id,
    dreams,
    loaded,
    persistenceState,
    refreshState,
    completeness,
    localFirstPage,
    remotePreviewAllowed,
    activeAnalysis,
    lastAnalysisOutcome,
    addDream,
    updateDream,
    applyServerDreamState,
    loadRemoteDreamForPreview,
    applyDreamCategorization,
    deleteDream,
    toggleFavorite,
    retryDreamSync,
    resolveDreamConflict,
    generateDreamImage,
    analyzeDream,
    reloadDreams,
    retryPersistence,
  };
};
