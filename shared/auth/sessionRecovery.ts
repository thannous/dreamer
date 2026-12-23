import type { AuthClient } from '@supabase/supabase-js';
import * as Network from 'expo-network';
import { AppState, Platform } from 'react-native';

import { isAuthServerUnreachable } from '@/shared/network/supabaseFetch';

type RecoveryClient = Pick<InstanceType<typeof AuthClient>, 'getSession'>;

/**
 * After a renewal that failed, the auth library repeats the same answer for a minute before
 * it asks the server again. The network or the person coming back is a reason to ask now.
 */
export function observeSessionRecovery(auth: RecoveryClient) {
  if (Platform.OS === 'web') return;

  let running = false;
  const recover = async () => {
    if (running || AppState.currentState !== 'active') return;
    running = true;
    try {
      // Joins a renewal still running, or reads the remembered failure.
      const { error } = await auth.getSession();
      if (!isAuthServerUnreachable(error)) return;
      // The library has no public way to forget it. Its own timer still recovers without this.
      (auth as unknown as { lastRefreshFailure: null }).lastRefreshFailure = null;
      await auth.getSession();
    } catch {
      // The next event, or the library's timer, tries again.
    } finally {
      running = false;
    }
  };

  // Android also reports every change of signal: ask only when the network comes back. Its
  // state is unknown at launch, so the first event counts.
  let online = false;
  const network = Network.addNetworkStateListener(state => {
    const next = state.isInternetReachable ?? state.isConnected ?? true;
    if (next && !online) void recover();
    online = next;
  });
  const app = AppState.addEventListener('change', state => {
    if (state === 'active') void recover();
  });
  return () => {
    network.remove();
    app.remove();
  };
}
