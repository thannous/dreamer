// Native-only stand-in for @supabase/realtime-js inside supabase-js (see
// scripts/metro-native-stubs.js). supabase-js always constructs a
// RealtimeClient and keeps its token in sync. Only for builds without
// subscriptions (Lucid and the fixed mock profile).
export class RealtimeClient {
  constructor() {
    this.channels = [];
  }

  setAuth() {
    return Promise.resolve();
  }

  channel() {
    throw new Error('Supabase Realtime is not bundled in this profile.');
  }

  getChannels() {
    return this.channels;
  }

  removeChannel() {
    return Promise.resolve('ok');
  }

  removeAllChannels() {
    return Promise.resolve([]);
  }
}
