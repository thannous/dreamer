/** React lifecycle adapter for the durable Journal synchronization engine. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import type { DreamTarget } from '@/apps/dreamer/core/dream/identity';
import { createJournalSyncEngine, matchesInitialJournalScope, type JournalSyncOptions } from './engine';
import { getNetworkStateAsync } from 'expo-network';
import { AppState } from 'react-native';
import { getAccessToken } from '@/shared/auth/auth';
import { useAuth } from '@/shared/auth/AuthContext';
import { nextJournalRetryDelayMs } from './queueTransitions';
import { logger } from '@/shared/platform/logger';
import { recordSyncReplayMetrics, reportSyncQueueMetrics } from './observability';
import type { DreamMutation } from '@/apps/dreamer/core/types';
import type { DreamListUpdater } from '@/apps/dreamer/core/dream/utils';
import { savePendingDreamMutations } from '@/apps/dreamer/features/journal/storage';
import {
  createDreamInSupabase,
  deleteDreamFromSupabase,
  syncDreamMutationsInSupabase,
  updateDreamInSupabase,
} from '../remote/supabaseDreamService';

export type UseOfflineSyncQueueOptions = JournalSyncOptions;

const EMPTY_MUTATIONS: DreamMutation[] = [];
export type SyncReplayOptions = { refreshNetworkState?: boolean; target?: DreamTarget };

async function readCurrentConnectivity(): Promise<boolean> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const state = await Promise.race([
      getNetworkStateAsync(),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Network state check timed out')), 5000);
      }),
    ]);
    return state.isInternetReachable ?? state.isConnected ?? true;
  } finally {
    clearTimeout(timeout);
  }
}

export type UseOfflineSyncQueueResult = {
  pendingMutationsRef: React.RefObject<DreamMutation[]>;
  queueOfflineOperation: (mutation: DreamMutation, updater: DreamListUpdater) => Promise<void>;
  clearQueuedMutationsForDream: (dreamId: DreamTarget) => Promise<boolean>;
  retryDreamMutations: (dreamId: DreamTarget) => Promise<boolean>;
  syncPendingMutations: (options?: SyncReplayOptions) => Promise<void>;
  generateMutationId: () => string;
  setPendingMutations: (mutations: DreamMutation[]) => void;
};

export function useOfflineSyncQueue(options: UseOfflineSyncQueueOptions): UseOfflineSyncQueueResult {
  const { user } = useAuth();
  const { canUseRemoteSync, hasNetwork, userScope, persistRemoteDreams,
    initialMutations = EMPTY_MUTATIONS, remoteSnapshot } = options;
  const initialSnapshotMatchesScope = matchesInitialJournalScope(options);
  const [engine] = useState(() => createJournalSyncEngine({
    savePendingDreamMutations, createDreamInSupabase, updateDreamInSupabase,
    deleteDreamFromSupabase, syncDreamMutationsInSupabase,
    canSendForAccount: () => getAccessToken().then(() => true, () => false),
    reportSyncQueueMetrics, recordSyncReplayMetrics, logger,
  }, options));
  const persistence = useMemo(() => engine.bindPersistence({ canUseRemoteSync, userScope }),
    [engine, canUseRemoteSync, userScope]);
  const queueOfflineOperation = useCallback((mutation: DreamMutation, updater: DreamListUpdater) =>
    persistence.queueOfflineOperation(mutation, updater, persistRemoteDreams), [persistence, persistRemoteDreams]);
  const commands = useMemo(() => engine.bind({
    canUseRemoteSync, hasNetwork, userScope,
    persistRemoteDreams
  }, user, persistence), [engine, canUseRemoteSync, hasNetwork, userScope, persistRemoteDreams, user, persistence]);

  const syncPendingMutations = useCallback(async ({ refreshNetworkState = false, target }: SyncReplayOptions = {}) => {
    if (!refreshNetworkState || !canUseRemoteSync || !user) {
      return commands.syncPendingMutations(target);
    }
    // A native connectivity event may have been missed while the app was asleep.
    // Bind this attempt to the fresh snapshot, not the render's cached boolean.
    const connected = await readCurrentConnectivity();
    if (!connected) throw new Error('Journal sync requires an internet connection');
    return engine.bind({ canUseRemoteSync, hasNetwork: connected, userScope, persistRemoteDreams },
      user, persistence).syncPendingMutations(target);
  }, [commands, canUseRemoteSync, user, engine, userScope, persistRemoteDreams, persistence]);

  useLayoutEffect(() => {
    engine.activate(userScope, initialSnapshotMatchesScope);
  }, [engine, initialSnapshotMatchesScope, userScope]);
  useEffect(() => {
    engine.setMounted(true);
    return () => engine.setMounted(false);
  }, [engine]);
  useEffect(() => {
    persistence.hydrate(initialMutations, initialSnapshotMatchesScope);
  }, [persistence, initialMutations, initialSnapshotMatchesScope]);
  useEffect(() => commands.subscribeSnapshot(remoteSnapshot, initialSnapshotMatchesScope),
    [commands, remoteSnapshot, initialSnapshotMatchesScope]);
  useEffect(() => {
    if (!initialSnapshotMatchesScope) return;
    void commands.syncPendingMutations().catch(() => {
      logger.warn('Offline dream sync could not complete');
    });
    // Hydration can complete without changing commands (stable account/network).
  }, [commands, initialMutations, initialSnapshotMatchesScope]);
  // A change that failed while the device is online would otherwise wait for an
  // unrelated trigger (foreground, connectivity change, another save) and sit
  // marked as failed in the meantime. Replay it after a growing, bounded wait.
  useEffect(() => {
    if (!initialSnapshotMatchesScope || !canUseRemoteSync || !hasNetwork) return;
    const delay = nextJournalRetryDelayMs(initialMutations);
    if (delay === null) return;
    const timer = setTimeout(() => {
      void syncPendingMutations({ refreshNetworkState: true }).catch(() => {
        logger.warn('Automatic dream sync retry could not complete');
      });
    }, delay);
    return () => clearTimeout(timer);
  }, [canUseRemoteSync, hasNetwork, initialMutations, initialSnapshotMatchesScope, syncPendingMutations]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !initialSnapshotMatchesScope || !persistence.pendingMutationsRef.current.length) return;
      void syncPendingMutations({ refreshNetworkState: true }).catch(() => {
        logger.warn('Foreground dream sync could not complete');
      });
    });
    return () => subscription.remove();
  }, [initialSnapshotMatchesScope, persistence, syncPendingMutations]);

  return {
    pendingMutationsRef: persistence.pendingMutationsRef, queueOfflineOperation,
    clearQueuedMutationsForDream: persistence.clearQueuedMutationsForDream,
    retryDreamMutations: persistence.retryDreamMutations,
    syncPendingMutations,
    generateMutationId: persistence.generateMutationId,
    setPendingMutations: persistence.setPendingMutations
  };

}
