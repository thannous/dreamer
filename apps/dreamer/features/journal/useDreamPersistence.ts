import { JOURNAL_PAGE_SIZE } from './useJournalListPagination';
import { markPerformance } from '@/shared/platform/performanceTrace';
import { mergeDreamSnapshot, retainCaptureSources } from './storage/snapshotMerge';
/**
 * useDreamPersistence - Handles dream storage and loading
 *
 * Responsibilities:
 * - Load dreams from local storage (guest) or Supabase (authenticated)
 * - Persist dreams to appropriate storage
 * - Migrate guest dreams to Supabase on login
 * - Normalize dream images (derive thumbnails)
 *
 * This hook is extracted from useDreamJournal for better separation of concerns.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { useAuth } from '@/shared/auth/AuthContext';
import { getAccessToken } from '@/shared/auth/auth';
import { fnv1a32Hex } from '@/apps/dreamer/features/analysis/freshness';
import { getDreamIdentityKey, matchesDreamTarget, resolveDreamTarget } from '@/apps/dreamer/core/dream/identity';
import { DreamPersistenceError, GuestDreamConflictError } from './storage/storageRead';
import { IncompleteJournalAckError } from './remote/errors';
import type { JournalCursor } from './remote/readContracts';
import { logger } from '@/shared/platform/logger';
import { reportSyncQueueMetrics } from './sync/observability';
import type { DreamAnalysis, DreamListReadResult, DreamMutation } from '@/apps/dreamer/core/types';
import {
  applyPendingMutations,
  areDreamsEqualForLocalState,
  getDreamSyncState,
  getMutationDreamTarget,
  getMutationRemoteId,
  isConflictError,
  isNotFoundError,
  type DreamListUpdater,
  normalizeDreamList,
  resolveDreamListUpdater,
  removeDream,
  sortDreams,
  setDreamSyncState,
  upsertDream,
} from '@/apps/dreamer/core/dream/utils';
import {
  commitWebGuestDreams,
  getServerDreamCheckpoint,
  saveServerDreamCheckpoint,
  getDreamsMigrationSynced,
  getGuestDreamMigrationOwner,
  getCachedRemoteDreams,
  getPendingDreamMutations,
  getSavedDreams,
  saveCachedRemoteDreams,
  setDreamsMigrationSynced,
  saveDreams,
  setGuestDreamMigrationOwner,
} from '@/apps/dreamer/features/journal/storage';
import {
  createDreamInSupabase,
  deleteDreamFromSupabase,
  fetchDreamFullPage,
} from './remote/supabaseDreamService';

export type UseDreamPersistenceOptions = {
  /** Whether remote sync is enabled (authenticated + not mock mode) */
  canUseRemoteSync: boolean;
};

export type JournalCompletenessState = { status: 'local' | 'loading' | 'complete' | 'incomplete' };

export type DreamRefreshState = { status: 'idle' | 'refreshing' | 'error' };

type LoadOperation = { isCurrent: () => boolean };
type PendingGuestAdditionOutcome = 'saved' | 'absent' | 'unknown';

export type DreamPersistenceState =
  | { status: 'loading' | 'ready' | 'saving'; target: 'device' | 'remote-cache' }
  | {
      status: 'error';
      operation: 'read' | 'write';
      target: 'device' | 'remote-cache';
    };

type LocalDreamWriteOptions = {
  base?: DreamAnalysis[];
  /** A new guest save is only shown after its journal write is durable. */
  publishAfterWrite?: boolean;
  /** Keep the capture draft, rather than an unsaved optimistic journal row. */
  discardFailedWrite?: boolean;
  /** Rebase other local writes on this new dream while its save is in flight. */
  pendingDream?: DreamAnalysis;
  /** Settle the quota reservation before concurrent writes may rebase this dream. */
  onPendingWriteFailure?: () => Promise<PendingGuestAdditionOutcome>;
};

type PendingGuestAddition = {
  dream: DreamAnalysis;
  settled: Promise<PendingGuestAdditionOutcome>;
  resolve: (outcome: PendingGuestAdditionOutcome) => void;
  outcome: PendingGuestAdditionOutcome | null;
};

export type LocalJournalFirstPage = {
  dreams: DreamAnalysis[];
  // Actions wait until the same read has hydrated the complete, writable journal.
  ready: () => Promise<boolean>;
};

export type UseDreamPersistenceResult = {
  localFirstPage: LocalJournalFirstPage | null;
  /** Current list of dreams */
  dreams: DreamAnalysis[];
  /** Whether initial load has completed */
  loaded: boolean;
  /** Pending mutations loaded from storage */
  pendingMutations: DreamMutation[];
  /** Whether the durable mutation queue was read successfully for this scope. */
  pendingMutationsLoaded: boolean;
  /** Storage scope that produced the pending mutation snapshot. */
  pendingMutationsScope: string | null;
  /** Device persistence state, separate from per-dream cloud synchronization. */
  persistenceState: DreamPersistenceState;
  refreshState: DreamRefreshState;
  completeness: JournalCompletenessState;
  remotePreviewAllowed: boolean;
  remoteSnapshot: { userScope: string | null; dreams: DreamAnalysis[] } | null;
  /** Ref to current dreams for use in callbacks */
  dreamsRef: React.RefObject<DreamAnalysis[]>;
  /** Persist dreams to local storage (guest mode) */
  persistLocalDreams: (dreams: DreamAnalysis[], options?: LocalDreamWriteOptions) => Promise<void>;
  /** Persist dreams to remote cache (authenticated mode) */
  persistRemoteDreams: (updater: DreamListUpdater) => Promise<void>;
  /** Persist an explicit conflict choice in the owner-attributed guest migration. */
  persistMigrationResolution: (dream: DreamAnalysis, resolved: DreamAnalysis) => Promise<void>;
  /** Reload dreams from storage/server */
  reloadDreams: (options?: { quiet?: boolean }) => Promise<void>;
  /** Retry the last failed read or write for the active scope. */
  retryPersistence: () => Promise<void>;
};

type WriteScopeState = {
  durable: DreamAnalysis[] | null;
  hydrated: boolean;
  conflictGeneration: number;
  sequence: number;
  pendingCount: number;
  tail: Promise<void>;
  failed: { sequence: number; dreams: DreamAnalysis[]; base?: DreamAnalysis[] } | null;
  loadToken: number;
  queuedWrite?: {
    dreams: DreamAnalysis[];
    sequence: number;
    writer: (dreams: DreamAnalysis[]) => Promise<void>;
    promise: Promise<void>;
    options: LocalDreamWriteOptions;
  };
};

type GuestMigrationClaimOutcome<T> = {
  value: T;
  release: boolean;
};

const guestMigrationClaim: {
  ownerUserId: string | null;
  tail: Promise<void>;
} = {
  ownerUserId: null,
  tail: Promise.resolve(),
};

const runWithGuestMigrationClaim = async <T,>(
  ownerUserId: string,
  skippedValue: T,
  task: () => Promise<GuestMigrationClaimOutcome<T>>
): Promise<T> => {
  if (guestMigrationClaim.ownerUserId && guestMigrationClaim.ownerUserId !== ownerUserId) {
    const capturedTail = guestMigrationClaim.tail;
    await capturedTail;
    return skippedValue;
  }

  if (!guestMigrationClaim.ownerUserId) {
    guestMigrationClaim.ownerUserId = ownerUserId;
  }

  const run = guestMigrationClaim.tail.catch(() => undefined).then(async () => {
    if (guestMigrationClaim.ownerUserId !== ownerUserId) return skippedValue;
    const outcome = await task();
    if (outcome.release && guestMigrationClaim.ownerUserId === ownerUserId) {
      guestMigrationClaim.ownerUserId = null;
    }
    return outcome.value;
  });
  guestMigrationClaim.tail = run.then(
    () => undefined,
    () => undefined
  );
  return run;
};

const areDreamListsEqual = (left: DreamAnalysis[], right: DreamAnalysis[]): boolean => {
  if (left === right) return true;
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (!areDreamsEqualForLocalState(left[index], right[index])) {
      return false;
    }
  }
  return true;
};

const getMigrationDreamKey = (dream: DreamAnalysis): string =>
  dream.clientRequestId ?? `id-${dream.id}`;

const hasClaimedMigrationRemainder = (
  retained: DreamAnalysis[],
  claimedIds: ReadonlySet<DreamAnalysis['id']>
): boolean => retained.some((dream) => claimedIds.has(dream.id));

const retainFailedMigration = (dream: DreamAnalysis, error: unknown): DreamAnalysis => {
  if (error instanceof IncompleteJournalAckError && error.migrationRecovery) {
    return setDreamSyncState({ ...dream, migrationRecovery: error.migrationRecovery }, 'pending');
  }
  if (dream.migrationRecovery && isConflictError(error)) {
    // A conflicted deletion restores the local version for an explicit choice.
    return setDreamSyncState({ ...dream, migrationRecovery: { ...dream.migrationRecovery, operation: undefined } }, 'conflict', {
      lastSyncError: error.message,
      conflictRemoteDream: error.remoteDream,
    });
  }
  return dream;
};

const digestWriting = (dream: DreamAnalysis): string =>
  fnv1a32Hex(JSON.stringify([dream.title, dream.transcript, dream.personalNotes ?? null, dream.chatHistory ?? null]));

/** `isAsSent`: nothing was written in this copy since it was first sent. */
const migrateDream = async (dream: DreamAnalysis, userId: string, isAsSent: boolean): Promise<DreamAnalysis | null> => {
  const recovery = dream.migrationRecovery;
  if (recovery?.operation === 'delete') {
    if (recovery.userId !== userId) throw new Error('Dream migration belongs to another account');
    await deleteDreamFromSupabase(recovery.remoteId, recovery.revisionId, recovery);
    return null;
  }
  try {
    return await createDreamInSupabase(dream, userId);
  } catch (error) {
    // Its first creation arrived, only the answer was lost, and the dream was
    // deleted since: nothing is left to move, unless this copy holds newer writing.
    if (!recovery && isAsSent && isNotFoundError(error)) return null;
    throw error;
  }
};

const EMPTY_DREAMS_REF: React.RefObject<DreamAnalysis[]> = { current: [] };

/**
 * Hook for managing dream persistence (storage/loading)
 *
 * @param options - Configuration options
 * @returns Dream persistence state and actions
 */
export function useDreamPersistence({
  canUseRemoteSync,
}: UseDreamPersistenceOptions): UseDreamPersistenceResult {
  const { user, sessionReady } = useAuth();
  // ✅ FIX: Extract only userId to prevent unnecessary re-renders when user object changes
  const userId = user?.id;
  const userScope = userId ? `user:${userId}` : null;
  const authSessionReady = Boolean(userId) && sessionReady;
  const activeScopeKey = canUseRemoteSync ? `remote:${userScope ?? 'anonymous'}` : 'local';
  const [dreams, setDreams] = useState<DreamAnalysis[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [pendingMutations, setPendingMutations] = useState<DreamMutation[]>([]);
  const [pendingMutationsLoaded, setPendingMutationsLoaded] = useState(!canUseRemoteSync);
  const [pendingMutationsScope, setPendingMutationsScope] = useState<string | null>(
    canUseRemoteSync ? userScope : null
  );
  const [persistenceState, setPersistenceState] = useState<DreamPersistenceState>({
    status: 'loading',
    target: canUseRemoteSync ? 'remote-cache' : 'device',
  });
  const dreamsRef = useRef<DreamAnalysis[]>([]);
  const pendingGuestAdditionRef = useRef<PendingGuestAddition | null>(null);
  const [publishedScopeKey, setPublishedScopeKey] = useState(activeScopeKey);
  const [completeness, setCompleteness] = useState<JournalCompletenessState>({ status: 'loading' });
  const [localFirstPage, setLocalFirstPage] = useState<LocalJournalFirstPage | null>(null);
  const [remotePreviewAllowed, setRemotePreviewAllowed] = useState(false);
  const [loadInputs, setLoadInputs] = useState({ activeScopeKey, authSessionReady });
  if (loadInputs.activeScopeKey !== activeScopeKey || loadInputs.authSessionReady !== authSessionReady) {
    setLoadInputs({ activeScopeKey, authSessionReady });
    setLocalFirstPage(null);
    setRemotePreviewAllowed(false);
    setCompleteness({ status: 'loading' });
  }
  const traversalRef = useRef<{ scopeKey: string; sequence: number; cursor: JournalCursor | null; items: DreamAnalysis[] } | null>(null);
  const [refreshState, setRefreshState] = useState<DreamRefreshState>({ status: 'idle' });
  const [remoteSnapshot, setRemoteSnapshot] = useState<{ userScope: string | null; dreams: DreamAnalysis[] } | null>(null);
  // Only complete server reads are reusable. Durable caches may contain local
  // edits or truncated chat histories and must never masquerade as server data.
  const serverSnapshotRef = useRef<{ scopeKey: string; dreams: DreamAnalysis[]; persisted: boolean } | null>(null);
  const mountedRef = useRef(true);
  useLayoutEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  const activeScopeKeyRef = useRef(activeScopeKey);
  const previousScopeKeyRef = useRef(activeScopeKey);
  const writeScopesRef = useRef<Map<string, WriteScopeState>>(new Map());
  const pendingHydrationRef = useRef({ loaded: pendingMutationsLoaded, scope: pendingMutationsScope });
  useLayoutEffect(() => {
    pendingHydrationRef.current = { loaded: pendingMutationsLoaded, scope: pendingMutationsScope };
  }, [pendingMutationsLoaded, pendingMutationsScope]);

  useLayoutEffect(() => {
    if (activeScopeKeyRef.current !== activeScopeKey) {
      traversalRef.current = null;
      serverSnapshotRef.current = null;
    }
    activeScopeKeyRef.current = activeScopeKey;
  }, [activeScopeKey]);

  const getWriteScope = useCallback((scopeKey: string): WriteScopeState => {
    const existing = writeScopesRef.current.get(scopeKey);
    if (existing) return existing;
    const created: WriteScopeState = {
      durable: null,
      conflictGeneration: 0,
      hydrated: false,
      sequence: 0,
      pendingCount: 0,
      tail: Promise.resolve(),
      failed: null,
      loadToken: 0,
    };
    writeScopesRef.current.set(scopeKey, created);
    return created;
  }, []);

  const setStateForScope = useCallback(
    (scopeKey: string, next: DreamPersistenceState) => {
      if (mountedRef.current && activeScopeKeyRef.current === scopeKey) {
        setPublishedScopeKey(scopeKey);
        setPersistenceState(next);
      }
    },
    []
  );

  const setDreamsForScope = useCallback(
    (scopeKey: string, nextDreams: DreamAnalysis[]) => {
      if (!mountedRef.current || activeScopeKeyRef.current !== scopeKey) return;
      setPublishedScopeKey(scopeKey);
      if (!areDreamListsEqual(dreamsRef.current, nextDreams)) {
        const previous = new Map(dreamsRef.current.map(dream => [getDreamIdentityKey(dream), dream]));
        const stable = nextDreams.map(dream => {
          const old = previous.get(getDreamIdentityKey(dream));
          return old && areDreamsEqualForLocalState(old, dream) ? old : dream;
        });
        dreamsRef.current = stable;
        setDreams(stable);
      }
    },
    []
  );

  const hydrateWriteScope = useCallback(
    (
      scopeKey: string,
      result: DreamListReadResult,
      options?: { preserveWriteAuthority?: boolean }
    ): DreamAnalysis[] | null => {
      if (result.status === 'error') return null;
      const value = result.status === 'loaded' ? result.value : [];
      const normalized = sortDreams(normalizeDreamList(value));
      const scope = getWriteScope(scopeKey);
      if (!options?.preserveWriteAuthority) scope.durable = normalized;
      scope.hydrated = true;
      return normalized;
    },
    [getWriteScope]
  );

  const enqueueWrite = useCallback(
    async (
      scopeKey: string,
      target: 'device' | 'remote-cache',
      nextDreams: DreamAnalysis[],
      writer: (dreams: DreamAnalysis[]) => Promise<void>,
      publishOptimistically: boolean,
      options: LocalDreamWriteOptions = {}
    ): Promise<void> => {
      // A projection must never reintroduce a row hidden by a local mutation.
      if (activeScopeKeyRef.current === scopeKey) setRemotePreviewAllowed(false);
      const scope = getWriteScope(scopeKey);
      if (!scope.hydrated) {
        setStateForScope(scopeKey, { status: 'error', operation: 'read', target });
        throw new DreamPersistenceError('read', target);
      }

      const prepared = normalizeDreamList(nextDreams);
      // Local upserts normally preserve order; only reorder when an ID moved.
      const normalized = prepared.every((dream, index) => index === 0 || prepared[index - 1].id >= dream.id)
        ? prepared : sortDreams(prepared);
      if (publishOptimistically) setDreamsForScope(scopeKey, normalized);
      if (
        !options.base &&
        scope.pendingCount === 0 &&
        scope.durable &&
        areDreamListsEqual(scope.durable, normalized) &&
        !scope.failed
      ) {
        if (options.publishAfterWrite) setDreamsForScope(scopeKey, normalized);
        return;
      }

      const sequence = ++scope.sequence;
      const conflictGeneration = scope.conflictGeneration;
      setStateForScope(scopeKey, { status: 'saving', target });
      // The running write remains immutable. Waiters for superseded queued
      // snapshots all wait for the newest snapshot to become durable (or fail).
      if (scope.queuedWrite) {
        scope.queuedWrite.dreams = normalized;
        scope.queuedWrite.sequence = sequence;
        scope.queuedWrite.writer = writer;
        scope.queuedWrite.options = options;
        await scope.queuedWrite.promise;
        return;
      }
      const job = { dreams: normalized, sequence, writer, promise: Promise.resolve(), options };
      scope.pendingCount += 1;
      if (scope.pendingCount > 1) scope.queuedWrite = job;
      const run = scope.tail.catch(() => undefined).then(async () => {
        if (scope.queuedWrite === job) scope.queuedWrite = undefined;
        try {
          if (scope.conflictGeneration !== conflictGeneration) throw new DreamPersistenceError('write', target);
          let committed = job.dreams;
          if (scopeKey === 'local' && commitWebGuestDreams) {
            committed = await commitWebGuestDreams(job.options.base ?? scope.durable ?? [], job.dreams);
          } else {
            await job.writer(job.dreams);
          }
          // A queued snapshot still reflects this tab's view before the external changes.
          scope.durable = scope.sequence === job.sequence ? committed : job.dreams;
          if (scope.failed && scope.failed.sequence <= job.sequence) scope.failed = null;
          if (scope.sequence === job.sequence) {
            if (job.options.publishAfterWrite || committed !== job.dreams) setDreamsForScope(scopeKey, committed);
            setStateForScope(scopeKey, { status: 'ready', target });
          }
        } catch (error) {
          if (scope.conflictGeneration !== conflictGeneration) throw error;
          if (error instanceof GuestDreamConflictError) {
            // Queued snapshots predate this conflict. Replaying them could delete unseen entries.
            scope.conflictGeneration++;
            scope.queuedWrite = undefined;
            scope.durable = error.current;
            scope.failed = null;
            setDreamsForScope(scopeKey, error.current);
            setStateForScope(scopeKey, { status: 'ready', target });
            throw new DreamPersistenceError('write', target);
          }
          if (job.options.discardFailedWrite) {
            if (scope.failed && scope.failed.sequence <= job.sequence) scope.failed = null;
          } else {
            scope.failed = { sequence: job.sequence, dreams: job.dreams, base: job.options.base };
          }
          if (scope.sequence === job.sequence) {
            setStateForScope(scopeKey, { status: 'error', operation: 'write', target });
          }
          throw new DreamPersistenceError('write', target);
        } finally {
          scope.pendingCount = Math.max(0, scope.pendingCount - 1);
        }
      });
      job.promise = run;
      scope.tail = run.then(
        () => undefined,
        () => undefined
      );
      await run;
    },
    [getWriteScope, setDreamsForScope, setStateForScope]
  );

  const ensureAccessToken = useCallback(
    async (options?: { retries?: number; delayMs?: number; logLabel?: string; isCurrent?: () => boolean }): Promise<boolean> => {
      const retries = options?.retries ?? 0;
      const delayMs = options?.delayMs ?? 200;

      for (let attempt = 0; attempt <= retries; attempt += 1) {
        if (options?.isCurrent && !options.isCurrent()) return false;
        const token = await getAccessToken().catch(() => null);
        if (options?.isCurrent && !options.isCurrent()) return false;
        if (token) return true;
        if (attempt < retries) {
          await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
      }

      if (options?.logLabel) {
        logger.warn(options.logLabel);
      }
      return false;
    },
    []
  );

  const ensureRetainedLocalWriteIsDurable = useCallback(
    async (ownerScopeKey: string, operation: LoadOperation): Promise<void> => {
      const localScope = getWriteScope('local');
      await localScope.tail;
      if (!operation.isCurrent()) return;
      const failed = localScope.failed;
      if (!failed) return;

      try {
        await enqueueWrite('local', 'device', failed.dreams, saveDreams, false, { base: failed.base });
      } catch (error) {
        setStateForScope(ownerScopeKey, {
          status: 'error',
          operation: 'write',
          target: 'device',
        });
        throw error;
      }
    },
    [enqueueWrite, getWriteScope, setStateForScope]
  );

  const persistLocalMigrationResult = useCallback(
    async (
      ownerScopeKey: string,
      migrationSnapshot: DreamAnalysis[],
      remainingSnapshotDreams: DreamAnalysis[]
    ): Promise<DreamAnalysis[]> => {
      try {
        const localScope = getWriteScope('local');
        let latestLocalDreams: DreamAnalysis[];

        // A guest can capture another dream while a signed-in migration is uploading.
        // Read after earlier local writes settle and repeat if a newer write was queued
        // while this read was in flight, so only the migrated snapshot is removed.
        for (;;) {
          await localScope.tail;
          if (localScope.failed) {
            await enqueueWrite('local', 'device', localScope.failed.dreams, saveDreams, false, { base: localScope.failed.base });
          }
          const sequenceBeforeRead = localScope.sequence;
          const latestResult = await getSavedDreams();
          if (latestResult.status === 'error') {
            throw new DreamPersistenceError('read', 'device');
          }
          if (localScope.sequence !== sequenceBeforeRead || localScope.pendingCount > 0) {
            continue;
          }
          latestLocalDreams = sortDreams(
            normalizeDreamList(latestResult.status === 'loaded' ? latestResult.value : [])
          );
          break;
        }

        const snapshotByKey = new Map(
          migrationSnapshot.map((dream) => [getMigrationDreamKey(dream), dream])
        );
        const remainingByKey = new Map(
          remainingSnapshotDreams.map((dream) => [getMigrationDreamKey(dream), dream])
        );
        const nextDreams = latestLocalDreams.flatMap((dream) => {
          const key = getMigrationDreamKey(dream);
          const snapshotDream = snapshotByKey.get(key);
          if (!snapshotDream) return [dream];

          // A same-identity dream changed after the snapshot. Preserve its newer
          // local version instead of erasing it after uploading the older version.
          if (!areDreamsEqualForLocalState(dream, snapshotDream)) return [dream];

          const remainingDream = remainingByKey.get(key);
          if (!remainingDream) return [];
          return [remainingDream];
        });

        const sortedNextDreams = sortDreams(nextDreams);
        await enqueueWrite('local', 'device', sortedNextDreams, saveDreams, false, {
          base: latestLocalDreams, publishAfterWrite: true,
        });
        return localScope.durable ?? sortedNextDreams;
      } catch (error) {
        setStateForScope(ownerScopeKey, {
          status: 'error',
          operation: error instanceof DreamPersistenceError ? error.operation : 'write',
          target: 'device',
        });
        throw error instanceof DreamPersistenceError
          ? error
          : new DreamPersistenceError('write', 'device');
      }
    },
    [enqueueWrite, getWriteScope, setStateForScope]
  );

  useEffect(() => {
    if (previousScopeKeyRef.current !== activeScopeKey) {
      dreamsRef.current = [];
      setDreams([]);
      setPendingMutations([]);
      setPendingMutationsLoaded(!canUseRemoteSync);
      setPendingMutationsScope(canUseRemoteSync ? userScope : null);
      setLoaded(false);
      setRefreshState({ status: 'idle' });
      setPublishedScopeKey(activeScopeKey);
      setPersistenceState({
        status: 'loading',
        target: canUseRemoteSync ? 'remote-cache' : 'device',
      });
    }
    previousScopeKeyRef.current = activeScopeKey;
  }, [activeScopeKey, canUseRemoteSync, userScope]);

  /**
   * Persist dreams to local storage (for guest users)
   */
  const persistLocalDreams = useCallback(async (
    newDreams: DreamAnalysis[],
    options: LocalDreamWriteOptions = {}
  ) => {
    if (activeScopeKeyRef.current !== 'local') {
      throw new Error('Journal account changed before this save could start.');
    }
    if (options.discardFailedWrite && getWriteScope('local').failed) {
      throw new DreamPersistenceError('write', 'device');
    }
    if (options.pendingDream) {
      let resolve!: (outcome: PendingGuestAdditionOutcome) => void;
      const settled = new Promise<PendingGuestAdditionOutcome>((done) => { resolve = done; });
      const pending: PendingGuestAddition = {
        dream: options.pendingDream, settled, resolve, outcome: null,
      };
      pendingGuestAdditionRef.current = pending;
      try {
        await enqueueWrite('local', 'device', newDreams, saveDreams, false, options);
        pending.outcome = 'saved';
        pending.resolve('saved');
        if (pendingGuestAdditionRef.current === pending) pendingGuestAdditionRef.current = null;
      } catch (error) {
        // Keep other writers parked until the caller has reconciled the quota
        // reservation and, for a saved dream, published the durable journal.
        let outcome: PendingGuestAdditionOutcome = 'unknown';
        try {
          outcome = await options.onPendingWriteFailure?.() ?? 'unknown';
        } catch {
          // An unreadable journal leaves both the reservation and rebase uncertain.
        }
        pending.outcome = outcome;
        pending.resolve(outcome);
        if (outcome !== 'unknown' && pendingGuestAdditionRef.current === pending) {
          pendingGuestAdditionRef.current = null;
        }
        throw error;
      }
      return;
    }

    const pending = pendingGuestAdditionRef.current;
    const visibleBeforePending = dreamsRef.current;
    const outcome = pending ? await pending.settled : 'absent';
    if (outcome === 'unknown' || (pending && outcome === 'absent' && newDreams.some(
      (dream) => matchesDreamTarget(dream, pending.dream)
    ))) {
      throw new DreamPersistenceError('read', 'device');
    }
    const rebasedDreams = pending && outcome === 'saved' && !newDreams.some(
      (dream) => matchesDreamTarget(dream, pending.dream)
    ) ? upsertDream(newDreams, pending.dream) : newDreams;
    const writeOptions = pending && outcome === 'saved' && commitWebGuestDreams
      ? { ...options, base: upsertDream(visibleBeforePending, pending.dream) } : options;
    await enqueueWrite('local', 'device', rebasedDreams, saveDreams, true, writeOptions);
  }, [enqueueWrite, getWriteScope]);

  /**
   * Persist dreams to remote cache (for authenticated users)
   */
  const persistRemoteDreams = useCallback(
    async (updater: DreamListUpdater) => {
      if (!canUseRemoteSync) return;
      const scopeKey = `remote:${userScope ?? 'anonymous'}`;
      if (activeScopeKeyRef.current !== scopeKey) {
        throw new Error('Journal account changed before this save could start.');
      }
      const currentDreams = publishedScopeKey === scopeKey ? dreamsRef.current : [];
      const resolved = resolveDreamListUpdater(updater, currentDreams);
      await enqueueWrite(
        scopeKey,
        'remote-cache',
        resolved,
        (value) => saveCachedRemoteDreams(value, userScope),
        true
      );
    },
    [canUseRemoteSync, enqueueWrite, publishedScopeKey, userScope]
  );

  const persistMigrationResolution = useCallback(async (dream: DreamAnalysis, resolved: DreamAnalysis) => {
    if (!canUseRemoteSync || !userId || dream.migrationRecovery?.userId !== userId) {
      throw new Error('Dream migration belongs to another account');
    }
    const ownerScopeKey = `remote:${userScope}`;
    await runWithGuestMigrationClaim(userId, undefined, async () => {
      const owner = await getGuestDreamMigrationOwner();
      if (owner && owner.userId !== userId) throw new Error('Dream migration belongs to another account');
      const local = await getSavedDreams();
      if (local.status === 'error') throw new DreamPersistenceError('read', 'device');
      const snapshot = local.status === 'loaded'
        ? local.value.filter(candidate => owner?.dreamIds.includes(candidate.id) && matchesDreamTarget(candidate, dream)) : [];
      // A cache-only recovery must remain eligible after a previously completed migration.
      if (resolved.migrationRecovery) await setDreamsMigrationSynced(userId, false);
      // The account copy is durable before changing or removing the guest copy.
      await persistRemoteDreams(prev => upsertDream(prev, resolved));
      const remaining = resolved.migrationRecovery
        ? snapshot.map(candidate => ({ ...resolved, id: candidate.id, clientRequestId: candidate.clientRequestId })) : [];
      const retained = await persistLocalMigrationResult(ownerScopeKey, snapshot, remaining);
      const hasRemainder = hasClaimedMigrationRemainder(retained, new Set(owner?.dreamIds ?? []));
      if (owner && !hasRemainder) await setGuestDreamMigrationOwner(null);
      return { value: undefined, release: !hasRemainder };
    });
  }, [canUseRemoteSync, userId, userScope, persistRemoteDreams, persistLocalMigrationResult]);

  /**
   * Migrate guest dreams to Supabase when user logs in
   */
  const migrateGuestDreamsToSupabase = useCallback(async (operation: LoadOperation) => {
    if (!canUseRemoteSync || !userId || !operation.isCurrent()) return;
    const ownerScopeKey = `remote:${userScope}`;
    await runWithGuestMigrationClaim(userId, undefined, async () => {
      if (!operation.isCurrent()) return { value: undefined, release: false };
      await ensureRetainedLocalWriteIsDurable(ownerScopeKey, operation);
      if (!operation.isCurrent()) return { value: undefined, release: false };
      const localResult = await getSavedDreams();
      if (!operation.isCurrent()) return { value: undefined, release: false };
      const localDreams = hydrateWriteScope('local', localResult);
      if (!localDreams) throw new DreamPersistenceError('read', 'device');

      const durableOwner = await getGuestDreamMigrationOwner();
      if (!operation.isCurrent()) return { value: undefined, release: false };
      if (localResult.status === 'absent' || localDreams.length === 0) {
        if (durableOwner) await setGuestDreamMigrationOwner(null);
        return { value: undefined, release: true };
      }
      if (durableOwner && durableOwner.userId !== userId) {
        guestMigrationClaim.ownerUserId = durableOwner.userId;
        return { value: undefined, release: false };
      }
      const claimedIds = new Set(durableOwner?.dreamIds ?? localDreams.map((dream) => dream.id));
      const claimedDreams = localDreams.filter((dream) => claimedIds.has(dream.id));
      if (!claimedDreams.length) {
        await setGuestDreamMigrationOwner(null);
        return { value: undefined, release: true };
      }
      const sent = durableOwner
        ? durableOwner.sent : Object.fromEntries(claimedDreams.map(dream => [dream.id, digestWriting(dream)]));
      if (!durableOwner) {
        await setGuestDreamMigrationOwner({ userId, dreamIds: [...claimedIds], sent });
        if (!operation.isCurrent()) return { value: undefined, release: false };
      }

      const hasSession = await ensureAccessToken({
        isCurrent: operation.isCurrent,
        retries: 1,
        delayMs: 150,
        logLabel: '[useDreamPersistence] Skipping guest dream migration: auth session not ready',
      });
      if (!hasSession || !operation.isCurrent()) return { value: undefined, release: false };

      const unsynced = claimedDreams.filter((dream) => !dream.remoteId);
      const settleClaimedMigration = async (
        remainingSnapshotDreams: DreamAnalysis[]
      ): Promise<GuestMigrationClaimOutcome<void>> => {
        const retained = await persistLocalMigrationResult(
          ownerScopeKey,
          claimedDreams,
          remainingSnapshotDreams
        );
        const hasClaimedRemainder = hasClaimedMigrationRemainder(retained, claimedIds);
        if (!hasClaimedRemainder) await setGuestDreamMigrationOwner(null);
        return { value: undefined, release: !hasClaimedRemainder };
      };
      if (!unsynced.length) {
        return settleClaimedMigration([]);
      }

      const remaining: typeof unsynced = [];
      for (const [index, dream] of unsynced.entries()) {
        if (!operation.isCurrent()) {
          remaining.push(...unsynced.slice(index));
          break;
        }
        if (dream.migrationRecovery && getDreamSyncState(dream) === 'conflict') {
          remaining.push(dream);
          await persistRemoteDreams(prev => upsertDream(prev, dream));
          continue;
        }
        const clientRequestId =
          dream.clientRequestId ?? (typeof dream.id === 'number' ? `dream-${dream.id}` : undefined);
        const dreamToSync = clientRequestId ? { ...dream, clientRequestId } : dream;
        try {
          const synced = await migrateDream(dreamToSync, userId, sent?.[dream.id] === digestWriting(dream));
          if (synced === null) {
            await persistRemoteDreams(prev => removeDream(prev, dream));
          } else if (dream.captureOriginalTranscript || dream.migrationRecovery) {
            // Preserve the local source durably in the owning account before guest cleanup.
            await persistRemoteDreams((prev) => upsertDream(prev, {
              ...synced, captureOriginalTranscript: dream.captureOriginalTranscript,
            }));
          }
        } catch (error) {
          logger.warn('Guest dream migration failed for dream', dream.id, error);
          // Keep the guest copy unpromoted until its notes are acknowledged. The
          // owner claim and this durable receipt survive restarts/network failures.
          const retained = retainFailedMigration(dream, error);
          remaining.push(retained);
          if (retained.migrationRecovery) {
            await persistRemoteDreams(prev => upsertDream(prev, retained));
          }
        }
      }

      if (remaining.length === 0) {
        return settleClaimedMigration([]);
      }

      return settleClaimedMigration(remaining);
    });
  }, [
    canUseRemoteSync,
    ensureAccessToken,
    ensureRetainedLocalWriteIsDurable,
    hydrateWriteScope,
    persistRemoteDreams,
    persistLocalMigrationResult,
    userId,
    userScope,
  ]); // ✅ FIX: Depend on userId instead of full user object

  /**
   * Migrate unsynced dreams to Supabase (one-shot migration)
   * Pulls unsynced creations from local storage/pending queue instead of remote cache
   */
  const migrateUnsyncedDreams = useCallback(async (operation: LoadOperation) => {
    // Guard: only if authenticated + remote sync enabled + network available
    if (!canUseRemoteSync || !userId || !operation.isCurrent()) return;

    const ownerScopeKey = `remote:${userScope}`;
    const migrationScope = getWriteScope(ownerScopeKey);
    let expectedWriteSequence = migrationScope.sequence;
    const isMigrationCurrent = () => operation.isCurrent() &&
      migrationScope.sequence === expectedWriteSequence;

    await runWithGuestMigrationClaim(userId, undefined, async () => {
      if (!isMigrationCurrent()) return { value: undefined, release: false };
      await ensureRetainedLocalWriteIsDurable(ownerScopeKey, { isCurrent: isMigrationCurrent });
      if (!isMigrationCurrent()) return { value: undefined, release: false };
      const localResult = await getSavedDreams();
      if (!isMigrationCurrent()) return { value: undefined, release: false };
      const localDreams = hydrateWriteScope('local', localResult);
      if (!localDreams) throw new DreamPersistenceError('read', 'device');
      const durableOwner = await getGuestDreamMigrationOwner();
      if (!isMigrationCurrent()) return { value: undefined, release: false };
      if (localResult.status === 'absent' || localDreams.length === 0) {
        if (durableOwner) await setGuestDreamMigrationOwner(null);
      } else if (durableOwner && durableOwner.userId !== userId) {
        guestMigrationClaim.ownerUserId = durableOwner.userId;
        return { value: undefined, release: false };
      }

      const claimedIds = new Set(durableOwner?.dreamIds ?? []);
      const claimedDreams = localDreams.filter((dream) => claimedIds.has(dream.id));
      if (durableOwner && !claimedDreams.length) await setGuestDreamMigrationOwner(null);

      if (!isMigrationCurrent()) return { value: undefined, release: false };
      const alreadyMigrated = await getDreamsMigrationSynced(userId);
      if (!isMigrationCurrent()) return { value: undefined, release: false };
      if (alreadyMigrated) {
        return {
          value: undefined,
          release: claimedDreams.length === 0,
        };
      }

      const hasSession = await ensureAccessToken({
        isCurrent: isMigrationCurrent,
        retries: 3,
        delayMs: 200,
        logLabel: '[useDreamPersistence] Skipping unsynced dream migration: auth session not ready',
      });
      if (!hasSession || !isMigrationCurrent()) return { value: undefined, release: false };

      // Prefer local sources: pending mutation queue + cached/local storage
      const [pendingMutationsFromStorage, cachedResult] = await Promise.all([
        getPendingDreamMutations(userScope),
        getCachedRemoteDreams(userScope),
      ]);
      if (!isMigrationCurrent()) return { value: undefined, release: false };
      const cachedRemoteDreams = hydrateWriteScope(`remote:${userScope}`, cachedResult, { preserveWriteAuthority: true });
      if (!cachedRemoteDreams) {
        throw new Error('Dream migration storage could not be read');
      }
      reportSyncQueueMetrics({
        mutations: pendingMutationsFromStorage,
        reason: 'bootstrap_pending_queue',
        userScope,
      });

      // Notes already owned by the durable queue must not acquire a second
      // migration writer with another receipt/revision.
      const queuedNoteDreams = pendingMutationsFromStorage
        .filter(mutation => mutation.operation === 'create' && mutation.payload.dream?.personalNotes !== undefined)
        .map(mutation => mutation.payload.dream!);
      const queueOwnsNotes = (dream: DreamAnalysis) => queuedNoteDreams.some(queued => matchesDreamTarget(queued, dream));
      const deferMigration = (dream: DreamAnalysis) => queueOwnsNotes(dream) ||
        Boolean(dream.migrationRecovery && getDreamSyncState(dream) === 'conflict');
      const deferredClaimedDreams = claimedDreams.filter(deferMigration);
      const hasDeferredRecovery = cachedRemoteDreams.some(dream => dream.migrationRecovery && deferMigration(dream));
      const candidates: DreamAnalysis[] = [
        ...pendingMutationsFromStorage
          .filter((mutation) => mutation.operation === 'create' && mutation.payload.dream)
          .map((mutation) => mutation.payload.dream!)
          .filter((dream) => !dream.remoteId),
        ...cachedRemoteDreams.filter((dream) => !dream.remoteId),
        ...claimedDreams.filter((dream) => !dream.remoteId),
      ].filter(dream => !deferMigration(dream));

      const seen = new Set<string>();
      const unsynced = candidates.filter((dream) => {
        const key = getMigrationDreamKey(dream);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });

      if (unsynced.length === 0) {
        if (deferredClaimedDreams.length || hasDeferredRecovery) return { value: undefined, release: false };
        if (claimedDreams.length > 0) {
          const retained = await persistLocalMigrationResult(ownerScopeKey, claimedDreams, []);
          const hasClaimedRemainder = hasClaimedMigrationRemainder(retained, claimedIds);
          if (!hasClaimedRemainder) await setGuestDreamMigrationOwner(null);
          if (!isMigrationCurrent()) return { value: undefined, release: false };
          await setDreamsMigrationSynced(userId, true);
          return { value: undefined, release: !hasClaimedRemainder };
        }
        if (!isMigrationCurrent()) return { value: undefined, release: false };
        await setDreamsMigrationSynced(userId, true);
        return { value: undefined, release: true };
      }

      logger.debug(`Migrating ${unsynced.length} unsynced dreams`);

      // Sync each dream one by one
      let hadFailures = false;
      let retainedClaimedDreams = claimedDreams;
      for (const dream of unsynced) {
        if (!isMigrationCurrent()) return { value: undefined, release: false };
        try {
          // Ensure clientRequestId for idempotence (prevent duplicates if dream already on server)
          const dreamToSync = dream.clientRequestId
            ? dream
            : { ...dream, clientRequestId: `dream-${dream.id}` };

          // createDreamInSupabase does upsert on (user_id, client_request_id)
          // If dream exists on server, fetches just remoteId without creating duplicate
          // Without a digest, as for the account's own queue and cache, a copy may hold newer writing: it stays.
          const isAsSent = durableOwner?.sent?.[dream.id] === digestWriting(dream);
          const synced = await migrateDream(dreamToSync, userId, isAsSent);

          // IMPORTANT: synced.id may differ from dream.id (reconstructed from server's created_at)
          // upsertDream matches by id OR remoteId, so will correctly update the dream
          if (!isMigrationCurrent()) return { value: undefined, release: false };
          const sequenceBeforeMigrationWrite = migrationScope.sequence;
          const migrationWrite = persistRemoteDreams((prev) => synced !== null
            ? upsertDream(prev, dream.captureOriginalTranscript ? { ...synced, captureOriginalTranscript: dream.captureOriginalTranscript } : synced)
            : removeDream(prev, dream));
          expectedWriteSequence += migrationScope.sequence - sequenceBeforeMigrationWrite;
          await migrationWrite;

          logger.debug(`Migrated dream ${dream.id} → remoteId ${synced?.remoteId ?? 'deleted'}`);
        } catch (error) {
          logger.warn('Migration failed for dream', dream.id, error);
          hadFailures = true;
          const retained = retainFailedMigration(dream, error);
          if (retained !== dream && retained.migrationRecovery && isMigrationCurrent()) {
            const sequenceBeforeRecoveryWrite = migrationScope.sequence;
            const recoveryWrite = persistRemoteDreams(prev => upsertDream(prev, retained));
            expectedWriteSequence += migrationScope.sequence - sequenceBeforeRecoveryWrite;
            await recoveryWrite;
            retainedClaimedDreams = retainedClaimedDreams.map(claimed =>
              matchesDreamTarget(claimed, dream) ? { ...retained, id: claimed.id, clientRequestId: claimed.clientRequestId } : claimed);
          }
          // Continue with others (don't block entire migration)
        }
      }

      if (!isMigrationCurrent()) return { value: undefined, release: false };
      if (hadFailures && retainedClaimedDreams !== claimedDreams) {
        await persistLocalMigrationResult(ownerScopeKey, claimedDreams, retainedClaimedDreams);
      }
      if (!hadFailures) {
        if (hasDeferredRecovery && claimedDreams.length === 0) return { value: undefined, release: false };
        if (claimedDreams.length > 0) {
          const retained = await persistLocalMigrationResult(ownerScopeKey, claimedDreams, deferredClaimedDreams);
          const hasClaimedRemainder = hasClaimedMigrationRemainder(retained, claimedIds);
          if (!hasClaimedRemainder) await setGuestDreamMigrationOwner(null);
          if (!isMigrationCurrent() || deferredClaimedDreams.length || hasDeferredRecovery) return { value: undefined, release: false };
          await setDreamsMigrationSynced(userId, true);
          return { value: undefined, release: !hasClaimedRemainder };
        }
        if (!isMigrationCurrent()) return { value: undefined, release: false };
        await setDreamsMigrationSynced(userId, true);
        return { value: undefined, release: true };
      }
      return { value: undefined, release: claimedDreams.length === 0 };
    });
  }, [
    canUseRemoteSync,
    ensureAccessToken,
    ensureRetainedLocalWriteIsDurable,
    hydrateWriteScope,
    getWriteScope,
    persistLocalMigrationResult,
    userId,
    userScope,
    persistRemoteDreams,
  ]);

  /**
   * Load dreams from storage/server
   */
  const loadDreams = useCallback((mounted: { current: boolean }) => {
    const scopeKey = canUseRemoteSync ? `remote:${userScope ?? 'anonymous'}` : 'local';
    const target = canUseRemoteSync ? 'remote-cache' : 'device';
    const scope = getWriteScope(scopeKey);
    const loadToken = ++scope.loadToken;
    const writeSequenceAtStart = scope.sequence;
    let refreshWriteCount = 0;
    let baseline = scope.hydrated
      ? (scope.pendingCount > 0 || scope.failed ? scope.durable ?? dreamsRef.current : dreamsRef.current)
      : null;
    const isCurrent = () =>
      mounted.current && mountedRef.current &&
      activeScopeKeyRef.current === scopeKey &&
      getWriteScope(scopeKey).loadToken === loadToken;
    const mustPreserveWriteAuthority = () => {
      const currentScope = getWriteScope(scopeKey);
      return (
        currentScope.sequence !== writeSequenceAtStart + refreshWriteCount ||
        currentScope.pendingCount > 0 ||
        currentScope.failed !== null
      );
    };
    let pendingMutations: DreamMutation[] = [];
    // Publish from the storage response. Scope/load tokens were captured before
    // these reads so intervening edits and account changes keep their authority.
    const publishFirstPage = (page: DreamAnalysis[]) => {
      if (!isCurrent() || scope.hydrated || mustPreserveWriteAuthority()) return;
      setLocalFirstPage({
        dreams: normalizeDreamList(page),
        ready: async () => {
          await finished;
          return isCurrent() && scope.hydrated && !mustPreserveWriteAuthority();
        },
      });
      markPerformance('journal.local_first_page', { count: page.length });
    };
    const initialRead = canUseRemoteSync
      ? Promise.allSettled([getPendingDreamMutations(userScope), getCachedRemoteDreams(userScope)])
        .then(results => ({ kind: 'remote', results } as const))
      : Promise.allSettled([!scope.hydrated && !userId
          ? getSavedDreams({ size: JOURNAL_PAGE_SIZE, publish: publishFirstPage })
          : getSavedDreams()])
        .then(([result]) => ({ kind: 'local', result } as const));
    const finished = initialRead.then(async read => {
      try {
        if (!isCurrent()) return { pendingMutations };
        // A failed write belongs to its account even after visiting another
        // account. Restore that payload before considering the durable read.
        if (scope.failed) setDreamsForScope(scopeKey, scope.failed.dreams);
        if (read.kind === 'local') {
          if (read.result.status === 'rejected') throw read.result.reason;
          const localResult = read.result.value;
          if (!isCurrent()) return { pendingMutations: [] };
          const preserveWriteAuthority = mustPreserveWriteAuthority();
          const localDreams = hydrateWriteScope(scopeKey, localResult, {
            preserveWriteAuthority,
          });
          if (localDreams && isCurrent()) {
            const currentScope = getWriteScope(scopeKey);
            if (!preserveWriteAuthority) {
              setDreamsForScope(scopeKey, localDreams);
              // A fresh authoritative read lets later edits recover from an
              // earlier ambiguous write without trusting a stale snapshot.
              if (pendingGuestAdditionRef.current?.outcome === 'unknown') {
                pendingGuestAdditionRef.current = null;
              }
            }
            setPendingMutations([]);
            setPendingMutationsLoaded(true);
            setPendingMutationsScope(null);
            setStateForScope(
              scopeKey,
              currentScope.failed
                ? { status: 'error', operation: 'write', target }
                : currentScope.pendingCount > 0
                  ? { status: 'saving', target }
                : { status: 'ready', target }
            );
          } else if (isCurrent()) {
            setStateForScope(scopeKey, { status: 'error', operation: 'read', target });
          }
          setCompleteness({ status: localResult.status !== 'error' ? 'local' : 'incomplete' });
          return { pendingMutations: [] };
        }

        // Parallelize initial reads - fetch pending mutations and cached dreams simultaneously
        const [pendingResult, cachedResult] = read.results;

        if (!isCurrent()) return { pendingMutations: [] };

        const pendingReadSucceeded = pendingResult.status === 'fulfilled';
        pendingMutations = pendingReadSucceeded ? pendingResult.value : [];
        const preserveWriteAuthorityAfterRead = mustPreserveWriteAuthority();
        const cacheWasLoaded =
          cachedResult.status === 'fulfilled' && cachedResult.value.status === 'loaded';
        const cacheRead = cachedResult.status === 'fulfilled'
          ? hydrateWriteScope(scopeKey, cachedResult.value, {
              preserveWriteAuthority: preserveWriteAuthorityAfterRead,
            })
          : null;
        const storageReadSucceeded = pendingReadSucceeded && cacheRead !== null;
        reportSyncQueueMetrics({
          mutations: pendingMutations,
          reason: 'reload_pending_queue',
          userScope,
        });
        // A replay or user action can consume this queue while the cache read waits.
        // Keep the already hydrated queue instead of reintroducing its old snapshot.
        const queueSnapshotIsObsolete = scope.sequence !== writeSequenceAtStart ||
          (preserveWriteAuthorityAfterRead && pendingHydrationRef.current.loaded &&
            pendingHydrationRef.current.scope === userScope);
        if (isCurrent() && !queueSnapshotIsObsolete) {
          setPendingMutations(pendingMutations);
          setPendingMutationsLoaded(pendingReadSucceeded);
          setPendingMutationsScope(userScope);
        }

        // Publish the durable local snapshot before authentication or network work.
        if (storageReadSucceeded) {
          if (!preserveWriteAuthorityAfterRead) {
            setDreamsForScope(scopeKey, normalizeDreamList(applyPendingMutations(cacheRead!, pendingMutations)));
          }
          setLoaded(true);
          setStateForScope(scopeKey, scope.failed
            ? { status: 'error', operation: 'write', target }
            : scope.pendingCount > 0 ? { status: 'saving', target } : { status: 'ready', target });
        } else {
          setStateForScope(scopeKey, { status: 'error', operation: 'read', target });
        }
        baseline ??= normalizeDreamList(applyPendingMutations(cacheRead ?? [], pendingMutations));
        setRefreshState({ status: 'refreshing' });
        setRemotePreviewAllowed(storageReadSucceeded && pendingReadSucceeded &&
          cacheRead?.length === 0 && pendingMutations.length === 0 && scope.sequence === 0);
        try {
          const hasSession = authSessionReady || await ensureAccessToken({
            isCurrent,
            retries: 5,
            delayMs: 250,
            logLabel: '[useDreamPersistence] Skipping remote dream load: auth session not ready',
          });

          if (!isCurrent()) return { pendingMutations };
          if (!hasSession) {
            setRefreshState({ status: 'error' });
            setCompleteness({ status: 'incomplete' });
            const preserveWriteAuthority = mustPreserveWriteAuthority();
            if (cacheWasLoaded && cacheRead && isCurrent() && !preserveWriteAuthority) {
              setDreamsForScope(
                scopeKey,
                normalizeDreamList(applyPendingMutations(cacheRead, pendingMutations))
              );
            }
            if (isCurrent()) {
              const currentScope = getWriteScope(scopeKey);
              setStateForScope(
                scopeKey,
                currentScope.failed
                  ? { status: 'error', operation: 'write', target }
                  : currentScope.pendingCount > 0
                    ? { status: 'saving', target }
                  : pendingReadSucceeded && cacheWasLoaded
                  ? { status: 'ready', target }
                  : { status: 'error', operation: 'read', target }
              );
            }
            return { pendingMutations };
          }

          try {
            await migrateGuestDreamsToSupabase({ isCurrent });
          } catch (migrationError) {
            logger.warn('Failed to migrate guest dreams', migrationError);
            if (
              migrationError instanceof DreamPersistenceError &&
              migrationError.target === 'device'
            ) {
              if (isCurrent()) {
                setCompleteness({ status: 'incomplete' });
                setStateForScope(scopeKey, {
                  status: 'error',
                  operation: migrationError.operation,
                  target: 'device',
                });
              }
              return { pendingMutations };
            }
          }

          if (!isCurrent()) return { pendingMutations };
          // Resume partial traversal in memory; partial pages never replace the
          // durable cache or become an authoritative deletion/sync snapshot.
          const traversal = traversalRef.current?.scopeKey === scopeKey && traversalRef.current.sequence === scope.sequence
            ? traversalRef.current
            : { scopeKey, sequence: scope.sequence, cursor: null, items: [] };
          traversalRef.current = traversal;
          const previous = serverSnapshotRef.current?.scopeKey === scopeKey ? serverSnapshotRef.current : null;
          const previousServerDreams = previous?.dreams ?? await getServerDreamCheckpoint(userScope!);
          if (!isCurrent()) return { pendingMutations };
          const cachedDreams = new Map<number, DreamAnalysis>();
          for (const dream of previousServerDreams) {
            if (dream.remoteId && dream.revisionId) cachedDreams.set(dream.remoteId, dream);
          }
          while (true) {
            const page = await fetchDreamFullPage(userId!, { cursor: traversal.cursor, cachedDreams });
            if (!isCurrent()) return { pendingMutations };
            if (!page.complete && !page.nextCursor) throw new Error('Incomplete journal page has no continuation');
            traversal.items.push(...page.items);
            traversal.cursor = page.nextCursor;
            if (page.complete) break;
          }
          const remoteDreams = traversal.items;
          traversalRef.current = null;
          if (!isCurrent()) return { pendingMutations };
          // Only a successful save or a nonempty checkpoint read proves the
          // same immutable server rows are already durable. Retry failed saves.
          const persisted = (previous?.persisted ?? previousServerDreams.length > 0)
            && previousServerDreams.length === remoteDreams.length
            && remoteDreams.every((row, i) => row === previousServerDreams[i]);
          const snapshot = { scopeKey, dreams: remoteDreams, persisted };
          serverSnapshotRef.current = snapshot;
          markPerformance('journal.sync_complete', { count: remoteDreams.length });
          // Never serialize local overlays as server authority. Only a completed
          // traversal can replace this checkpoint; cache failure leaves sync usable.
          if (!persisted) {
            void saveServerDreamCheckpoint(remoteDreams, userScope!).then(
              () => { snapshot.persisted = true; },
              () => { logger.warn('Server journal checkpoint could not be persisted'); },
            );
          }
          setRefreshState({ status: 'idle' });
          setRemoteSnapshot({ userScope, dreams: remoteDreams });
          const normalizedRemote = normalizeDreamList(retainCaptureSources(remoteDreams, dreamsRef.current));
          // A failed migration has a separate local receipt, not a synced remoteId.
          // Keep its writing visible while auth reload reads the legacy server row.
          const withMigrationRecoveries = dreamsRef.current.filter(dream => dream.migrationRecovery)
            .reduce((rows, dream) => upsertDream(rows.filter(row => row.remoteId !== dream.migrationRecovery!.remoteId), dream), normalizedRemote);
          const sortedRemote = sortDreams(withMigrationRecoveries);
          const nextDreams = pendingMutations.length
            ? normalizeDreamList(applyPendingMutations(sortedRemote, pendingMutations))
            : sortedRemote;
          if (!isCurrent()) return { pendingMutations };
          const preserveWriteAuthority = mustPreserveWriteAuthority();
          setCompleteness({ status: storageReadSucceeded && !preserveWriteAuthority ? 'complete' : 'incomplete' });
          if (storageReadSucceeded && preserveWriteAuthority && !scope.failed) {
            const mergeAfterWrites = async () => {
              await scope.tail;
              if (!isCurrent() || scope.failed) return;
              // The answer to a creation is saved in the journal first, then in the queue: a change
              // still without its id there, while its dream has it here, is already in the journal.
              const latestPending = (await getPendingDreamMutations(userScope)).filter((mutation) =>
                getMutationRemoteId(mutation) != null ||
                resolveDreamTarget(dreamsRef.current, getMutationDreamTarget(mutation))?.remoteId == null);
              if (!isCurrent() || scope.failed) return;
              const merged = normalizeDreamList(applyPendingMutations(
                mergeDreamSnapshot(baseline ?? [], dreamsRef.current, sortedRemote), latestPending
              ));
              // Reserve after existing writes; newer edits reserve after this merge.
              await enqueueWrite(scopeKey, target, merged,
                async (value) => {
                  if (scope.failed) throw new DreamPersistenceError('write', target);
                  await saveCachedRemoteDreams(value, userScope);
                }, true);
              if (isCurrent() && !scope.failed) setCompleteness({ status: 'complete' });
            };
            // Reload must not wait for an unrelated user write to finish.
            void mergeAfterWrites().catch(() => {
              if (isCurrent() && !scope.failed) setRefreshState({ status: 'error' });
            });
          } else if (storageReadSucceeded && !preserveWriteAuthority) {
            if (isCurrent()) setDreamsForScope(scopeKey, nextDreams);
            try {
              const sequenceBeforeRefreshWrite = scope.sequence;
              const refreshWrite = enqueueWrite(
                scopeKey,
                target,
                nextDreams,
                (value) => saveCachedRemoteDreams(value, userScope),
                false
              );
              // enqueueWrite reserves its sequence synchronously. Discount only
              // this refresh's own write; subsequent user writes still invalidate it.
              refreshWriteCount += scope.sequence - sequenceBeforeRefreshWrite;
              await refreshWrite;
            } catch {
              // enqueueWrite exposes the recoverable cache write state.
            }
          } else if (isCurrent()) {
            const currentScope = getWriteScope(scopeKey);
            setStateForScope(
              scopeKey,
              currentScope.failed
                ? { status: 'error', operation: 'write', target }
                : currentScope.pendingCount > 0
                  ? { status: 'saving', target }
                  : storageReadSucceeded
                    ? { status: 'ready', target }
                    : { status: 'error', operation: 'read', target }
            );
          }
        } catch (error) {
          if (!isCurrent()) return { pendingMutations };
          setRefreshState({ status: 'error' });
          setCompleteness({ status: 'incomplete' });
          logger.error('Failed to load dreams from remote', error);
          const preserveWriteAuthority = mustPreserveWriteAuthority();
          if (cacheWasLoaded && cacheRead && isCurrent() && !preserveWriteAuthority) {
            setDreamsForScope(
              scopeKey,
              normalizeDreamList(applyPendingMutations(cacheRead, pendingMutations))
            );
          }
          if (isCurrent()) {
            const currentScope = getWriteScope(scopeKey);
            setStateForScope(
              scopeKey,
              currentScope.failed
                ? { status: 'error', operation: 'write', target }
                : currentScope.pendingCount > 0
                  ? { status: 'saving', target }
                : pendingReadSucceeded && cacheWasLoaded
                ? { status: 'ready', target }
                : { status: 'error', operation: 'read', target }
            );
          }
        }

        // Run unsynced dreams migration in background (one-shot, non-blocking)
        if (isCurrent() && !mustPreserveWriteAuthority()) migrateUnsyncedDreams({ isCurrent }).catch((err) => {
          logger.warn('Background migration of unsynced dreams failed', err);
        });

        return { pendingMutations };
      } catch (error) {
        logger.error('Failed to load dreams', error);
        if (isCurrent()) {
          setCompleteness({ status: 'incomplete' });
          setStateForScope(scopeKey, { status: 'error', operation: 'read', target });
        }
        return { pendingMutations };
      } finally {
        if (isCurrent()) {
          setLocalFirstPage(null);
          setLoaded(true);
        }
      }
    });
    return finished;
  }, [
    authSessionReady,
    canUseRemoteSync,
    enqueueWrite,
    ensureAccessToken,
    getWriteScope,
    hydrateWriteScope,
    migrateGuestDreamsToSupabase,
    migrateUnsyncedDreams,
    setDreamsForScope,
    setStateForScope,
    userScope,
    userId,
  ]);

  /**
   * Public reload function
   */
  const reloadDreams = useCallback(async (options?: { quiet?: boolean }) => {
    const mounted = { current: true };
    if (mountedRef.current && activeScopeKeyRef.current === activeScopeKey) {
      const scope = getWriteScope(activeScopeKey);
      // A quiet reload (back to the app) keeps the journal on screen while it reads:
      // a hydrated journal is only replaced by the newer read.
      if (!options?.quiet || !scope.hydrated) {
        setRemotePreviewAllowed(false);
        setCompleteness({ status: 'loading' });
      }
      if (!scope.hydrated) {
        setLoaded(false);
        setStateForScope(activeScopeKey, { status: 'loading', target: canUseRemoteSync ? 'remote-cache' : 'device' });
      }
      if (scope.failed) setDreamsForScope(activeScopeKey, scope.failed.dreams);
    }
    await loadDreams(mounted);
  }, [activeScopeKey, canUseRemoteSync, getWriteScope, loadDreams, setDreamsForScope, setStateForScope]);

  // Read when the retry runs: as a dependency, each write's saving and ready states would
  // change this action, and re-render every screen that only uses the actions.
  const persistenceStateRef = useRef(persistenceState);
  useLayoutEffect(() => {
    persistenceStateRef.current = persistenceState;
  }, [persistenceState]);

  const retryPersistence = useCallback(async () => {
    try {
      if (activeScopeKeyRef.current !== activeScopeKey) return;
      const persistenceState = persistenceStateRef.current;
      if (persistenceState.status !== 'error' || persistenceState.operation === 'read') {
        await reloadDreams();
        return;
      }

      const scopeKey = activeScopeKey;
      if (
        scopeKey.startsWith('remote:') &&
        persistenceState.target === 'device'
      ) {
        const localFailure = getWriteScope('local').failed;
        if (localFailure) {
          await enqueueWrite('local', 'device', localFailure.dreams, saveDreams, false, { base: localFailure.base });
        }
        await reloadDreams();
        return;
      }
      const failed = getWriteScope(scopeKey).failed;
      if (!failed) {
        await reloadDreams();
        return;
      }

      if (scopeKey === 'local') {
        await enqueueWrite(scopeKey, 'device', failed.dreams, saveDreams, false, { base: failed.base });
        return;
      }

      await enqueueWrite(
        scopeKey,
        'remote-cache',
        failed.dreams,
        (value) => saveCachedRemoteDreams(value, userScope),
        false
      );
      setDreamsForScope(scopeKey, failed.dreams);
    } catch {
      // The observable error state remains active for another user-triggered retry.
    }
  }, [
    activeScopeKey,
    enqueueWrite,
    getWriteScope,
    reloadDreams,
    setDreamsForScope,
    userScope,
  ]);

  // Load the external storage for this scope, including its observable loading/error
  // state. Keep cancellation and scope checks around every asynchronous publication.
  // Initial load effect
  useEffect(() => {
    const mounted = { current: true };
    loadDreams(mounted);
    return () => {
      mounted.current = false;
    };
  }, [loadDreams]);

  const snapshotMatchesActiveScope = publishedScopeKey === activeScopeKey;
  const mutationSnapshotMatchesActiveScope =
    snapshotMatchesActiveScope &&
    (!canUseRemoteSync || pendingMutationsScope === userScope);

  return {
    localFirstPage: snapshotMatchesActiveScope && !canUseRemoteSync && !userId && !loaded ? localFirstPage : null,
    dreams: snapshotMatchesActiveScope ? dreams : [],
    loaded: snapshotMatchesActiveScope ? loaded : false,
    pendingMutations: mutationSnapshotMatchesActiveScope ? pendingMutations : [],
    pendingMutationsLoaded: mutationSnapshotMatchesActiveScope
      ? pendingMutationsLoaded
      : !canUseRemoteSync,
    pendingMutationsScope: mutationSnapshotMatchesActiveScope ? pendingMutationsScope : null,
    persistenceState: snapshotMatchesActiveScope
      ? persistenceState
      : {
          status: 'loading',
          target: canUseRemoteSync ? 'remote-cache' : 'device',
        },
    remoteSnapshot: remoteSnapshot?.userScope === userScope ? remoteSnapshot : null,
    refreshState: snapshotMatchesActiveScope ? refreshState : { status: 'idle' },
    completeness: snapshotMatchesActiveScope ? completeness : { status: 'loading' },
    remotePreviewAllowed: snapshotMatchesActiveScope && remotePreviewAllowed && completeness.status !== 'complete',
    dreamsRef: snapshotMatchesActiveScope ? dreamsRef : EMPTY_DREAMS_REF,
    persistLocalDreams,
    persistRemoteDreams,
    persistMigrationResolution,
    reloadDreams,
    retryPersistence,
  };
}
