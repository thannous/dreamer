import { addNetworkStateListener } from 'expo-network';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/shared/auth/AuthContext';
import { whileHeld } from '@/shared/platform/attempt';
import { isMockModeEnabled } from '@/shared/platform/env';
import { getBadgeLedgerSnapshot, mergeRemoteBadgeLedger, useBadgeLedger } from '@/apps/dreamer/features/badges/ledgerStore';
import { setBadgeSyncStatus } from '@/apps/dreamer/features/badges/syncStatus';
import { synchronizeBadgeLedger } from '@/apps/dreamer/features/badges/ledgerSync';

/** One account-bound worker; local changes, foreground and connectivity all retry safely. */
export function BadgeSyncHost() {
  const { user, loading } = useAuth();
  const { scope, ready, ledger } = useBadgeLedger();

  useEffect(() => {
    if (isMockModeEnabled() || loading || !user?.id || !ready || scope !== `user:${user.id}`) return;
    setBadgeSyncStatus(user.id, 'pending');
    let cancelled = false;
    const running = { current: false };
    let retry: ReturnType<typeof setTimeout> | undefined;
    const expectedScope = scope;
    const current = () => !cancelled && getBadgeLedgerSnapshot().scope === expectedScope;
    const run = async () => {
      if (!current() || running.current || AppState.currentState === 'background') return;
      await whileHeld(running, async () => {
        const merged = await synchronizeBadgeLedger(user.id, getBadgeLedgerSnapshot().ledger, undefined, current);
        if (merged && current()) {
          mergeRemoteBadgeLedger(expectedScope, merged);
          setBadgeSyncStatus(user.id, 'synced');
        }
      }, {
        catch: () => {
          // Local progress stays available, including when the migration is not deployed yet.
          if (current()) setBadgeSyncStatus(user.id, 'unavailable');
        },
        finally: () => {
          if (current()) retry = setTimeout(() => { void run(); }, 30_000);
        },
      });
    };
    const start = setTimeout(() => { void run(); }, 1_500);
    const foreground = AppState.addEventListener('change', (state) => {
      if (state === 'active') { clearTimeout(retry); void run(); }
    });
    const network = addNetworkStateListener((state) => {
      if (state.isConnected && state.isInternetReachable !== false) { clearTimeout(retry); void run(); }
    });
    return () => {
      cancelled = true;
      clearTimeout(start);
      clearTimeout(retry);
      foreground.remove();
      network.remove();
    };
  }, [user?.id, loading, scope, ready, ledger]);
  return null;
}
