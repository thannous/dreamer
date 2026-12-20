import type { AuthClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

type RefreshClient = Pick<InstanceType<typeof AuthClient>, 'initialize' | 'startAutoRefresh' | 'stopAutoRefresh'>;

// Supabase otherwise checks SecureStore every 30 s, even while iOS has locked the keychain.
export function observeIosSessionRefresh(auth: RefreshClient) {
  if (Platform.OS !== 'ios') return;

  // SDK initialization starts its own timer. Apply the latest app state after that
  // and serialize the async stop/start calls across fast lock and unlock events.
  let pending = auth.initialize().then(() => {});
  let active: boolean | undefined;
  const sync = (next: boolean) => {
    if (active === next) return;
    active = next;
    pending = pending.then(async () => {
      if (active !== next) return;
      if (next) await auth.startAutoRefresh();
      else await auth.stopAutoRefresh();
    }).catch(() => {
      if (active === next) active = undefined;
      console.warn('[Auth] Could not update iOS session refresh state');
    });
  };

  const subscription = AppState.addEventListener('change', state => sync(state === 'active'));
  sync(AppState.currentState === 'active');
  return () => {
    subscription.remove();
    sync(false);
  };
}
