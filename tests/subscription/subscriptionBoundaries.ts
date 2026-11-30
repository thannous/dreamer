/**
 * The real boundaries of the subscription provider, as test doubles that record one ordered
 * call log: device storage (an in-memory AsyncStorage), the HTTP layer (the "is anonymous
 * sign-in allowed" settings request and the guest-image adoption request), the auth module
 * (`createSilentAccount`), the store, the server sync, the signed-in session and the OS app state.
 *
 * Each test file wires them with one-line `jest.mock(path, () => require(this file).x)` calls and
 * calls `resetSubscriptionBoundaries()` in `beforeEach`. Nothing here imports a subscription module.
 */
import { jest } from '@jest/globals';
import type { User } from '@supabase/supabase-js';

import type { SubscriptionStatus } from '@/shared/subscription/types';
import type { SubscriptionSyncResponse } from '@/shared/subscription/serverSync';

/** Every boundary call, in order, as a short readable line. */
export const callLog: string[] = [];
const log = (entry: string) => {
  callLog.push(entry);
};

export const FREE: SubscriptionStatus = { tier: 'free', isActive: false };
export const PLUS: SubscriptionStatus = { tier: 'plus', isActive: true };

// ---------------------------------------------------------------- device storage
export const storedValues = new Map<string, string>();
export const asyncStorage = {
  getItem: jest.fn(async (key: string): Promise<string | null> => storedValues.get(key) ?? null),
  setItem: jest.fn(async (key: string, value: string): Promise<void> => {
    log(`storage.setItem ${key} ${value}`);
    storedValues.set(key, value);
  }),
  removeItem: jest.fn(async (key: string): Promise<void> => {
    log(`storage.removeItem ${key}`);
    storedValues.delete(key);
  }),
  multiRemove: jest.fn(async (keys: string[]): Promise<void> => {
    log(`storage.multiRemove ${keys.join(',')}`);
    keys.forEach(key => storedValues.delete(key));
  }),
};
export const asyncStorageModule = { __esModule: true, default: asyncStorage };

// ---------------------------------------------------------------- HTTP
export const PROJECT_URL = 'https://project.supabase.test';
export const SETTINGS_URL = `${PROJECT_URL}/auth/v1/settings`;
export const network = {
  /** What the settings endpoint answers for `external.anonymous_users`, or a failed request. */
  anonymousUsers: true as boolean | 'unreachable',
  /** Whether the guest-image adoption request fails. */
  adoptionFails: false,
};
export const fetchJSON = jest.fn(async (url: string, _options?: unknown): Promise<unknown> => {
  if (url === SETTINGS_URL) {
    log('http GET /auth/v1/settings');
    if (network.anonymousUsers === 'unreachable') throw new Error('Network request failed');
    return { external: { anonymous_users: network.anonymousUsers } };
  }
  if (url.endsWith('/auth/adopt-guest-images')) {
    log('http POST /auth/adopt-guest-images');
    if (network.adoptionFails) throw new Error('Temporary outage');
    return { ok: true };
  }
  throw new Error(`Unexpected request in a subscription test: ${url}`);
});
export const httpModule = { fetchJSON };
export const supabaseModule = {
  getSupabasePublicConfiguration: () => ({ projectUrl: PROJECT_URL, publicKey: 'test-public-key' }),
};
/** The device proof the guest-image adoption sends (`shared/auth/guestSession`). */
export const guestSessionModule = {
  backendStorageKey: (base: string) => base,
  getGuestHeaders: async () => ({ 'x-guest-token': 'test-guest-proof', 'x-guest-fingerprint': 'test-fingerprint' }),
};

// ---------------------------------------------------------------- auth module
/** What account creation answers; the call itself is logged by the module double. */
export const createSilentAccount = jest.fn(async (): Promise<unknown> => ({ id: 'silent-1', is_anonymous: true }));
export const authModule = {
  createSilentAccount: () => {
    log('auth.createSilentAccount');
    return createSilentAccount();
  },
  getAccessToken: async () => 'test-access-token',
};

// ---------------------------------------------------------------- store
/** What the store answers; a test replaces any of these functions. */
export const storeAnswers = {
  mockService: false,
  customerId: 'guest-device',
  initialize: async (_userId: string | null): Promise<SubscriptionStatus> => FREE,
  refresh: async (): Promise<SubscriptionStatus> => FREE,
  purchase: async (_id: string): Promise<SubscriptionStatus> => PLUS,
  restore: async (): Promise<SubscriptionStatus> => PLUS,
};
const defaultStoreAnswers = { ...storeAnswers };
const describeOptions = (options: unknown) => (options === undefined ? '' : ' ' + JSON.stringify(options));
export const store = {
  getGuestStoreCustomerId: jest.fn(async () => {
    log('store.getGuestStoreCustomerId');
    return storeAnswers.customerId;
  }),
  initializeSubscription: jest.fn(async (userId: string | null) => {
    log(`store.initializeSubscription ${userId}`);
    return storeAnswers.initialize(userId);
  }),
  isSubscriptionInitialized: jest.fn(() => false),
  getSubscriptionStatus: jest.fn(async () => {
    log('store.getSubscriptionStatus');
    return storeAnswers.refresh();
  }),
  refreshSubscriptionStatus: jest.fn(async () => {
    log('store.refreshSubscriptionStatus');
    return storeAnswers.refresh();
  }),
  loadSubscriptionPackages: jest.fn(async () => {
    log('store.loadSubscriptionPackages');
    return [{ id: 'monthly', interval: 'monthly', priceFormatted: '$4.99', currency: 'USD' }];
  }),
  purchaseSubscriptionPackage: jest.fn(async (id: string, options?: unknown) => {
    log(`store.purchaseSubscriptionPackage ${id}${describeOptions(options)}`);
    return storeAnswers.purchase(id);
  }),
  restoreSubscriptionPurchases: jest.fn(async (options?: unknown) => {
    log(`store.restoreSubscriptionPurchases${describeOptions(options)}`);
    return storeAnswers.restore();
  }),
  syncSubscriptionPurchases: jest.fn(async () => {
    log('store.syncSubscriptionPurchases');
  }),
  addSubscriptionStatusUpdateListener: jest.fn(() => () => {}),
};
// Defined as a getter after the spread: a spread would read it once.
export const storeModule: typeof store & { isMockSubscriptionService: boolean; isSubscriptionStoreUnavailable: boolean } =
  Object.defineProperty({ ...store, isSubscriptionStoreUnavailable: false }, 'isMockSubscriptionService', {
    enumerable: true,
    get: () => storeAnswers.mockService,
  }) as never;

// ---------------------------------------------------------------- server sync
export const serverAnswer = {
  respond: async (source: string): Promise<SubscriptionSyncResponse | null> => {
    const explicit = source === 'purchase' || source === 'restore' || source === 'manual_refresh';
    return { ok: true, tier: explicit ? 'plus' : 'free', isActive: explicit, version: 1, changed: explicit };
  },
};
const defaultServerAnswer = { ...serverAnswer };
export const syncSubscriptionFromServer = jest.fn(async (source: string) => {
  log(`server.sync ${source}`);
  return serverAnswer.respond(source);
});
export const serverSyncModule = { syncSubscriptionFromServer };

// ---------------------------------------------------------------- signed-in session
export const SIGNED_IN_USER = { id: 'user-1', app_metadata: { subscription_version: 1 }, user_metadata: {} } as unknown as User;
export const SILENT_USER = { id: 'silent-1', is_anonymous: true, app_metadata: { subscription_version: 1 }, user_metadata: {} } as unknown as User;
export const session = { user: null as User | null, generation: 1 };
const isCurrentSession = (id: string | null, generation: number) =>
  (session.user?.id ?? null) === id && session.generation === generation;
const refreshUser = jest.fn(async () => session.user);
const setUserTierLocally = jest.fn();
export const authContextModule = {
  useAuth: () => ({
    user: session.user,
    sessionGeneration: session.generation,
    isCurrentSession,
    loading: false,
    refreshUser,
    setUserTierLocally,
  }),
};

// ---------------------------------------------------------------- OS app state
type AppStateListener = (state: string) => void;
const appStateListeners = new Set<AppStateListener>();
export function reactNativeModule() {
  const actual = jest.requireActual('@/tests/react-native-stub') as Record<string, unknown>;
  return {
    ...actual,
    AppState: {
      currentState: 'active',
      addEventListener: (_event: 'change', listener: AppStateListener) => {
        appStateListeners.add(listener);
        return { remove: () => appStateListeners.delete(listener) };
      },
    },
    Platform: { OS: 'ios', select: (spec: Record<string, unknown>) => spec.ios ?? spec.default },
  };
}
/** The app goes to the background and returns: every foreground listener runs. */
export function returnToForeground(): void {
  [...appStateListeners].forEach(listener => listener('background'));
  [...appStateListeners].forEach(listener => listener('active'));
}

export function resetSubscriptionBoundaries(): void {
  callLog.length = 0;
  storedValues.clear();
  Object.assign(network, { anonymousUsers: true, adoptionFails: false });
  Object.assign(storeAnswers, defaultStoreAnswers);
  Object.assign(serverAnswer, defaultServerAnswer);
  Object.assign(session, { user: null, generation: 1 });
  [asyncStorage.getItem, asyncStorage.setItem, asyncStorage.removeItem, asyncStorage.multiRemove,
    fetchJSON, createSilentAccount, syncSubscriptionFromServer, refreshUser, setUserTierLocally,
    ...Object.values(store)].forEach(mock => mock.mockClear());
  createSilentAccount.mockReset();
  createSilentAccount.mockImplementation(async () => ({ id: 'silent-1', is_anonymous: true }));
}

/** Calls whose line starts with one of these prefixes, in order. */
export function callsTo(...prefixes: string[]): string[] {
  return callLog.filter(entry => prefixes.some(prefix => entry.startsWith(prefix)));
}

/**
 * Lets every promise chain already started settle. The doubles above answer at once, so one
 * macrotask drains all their continuations; with fake timers, use `jest.advanceTimersByTimeAsync`.
 */
export function settle(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 0));
}
