/**
 * Lightweight behavioral tests for useSubscription.
 * We mock subscriptionService to avoid RevenueCat/native dependencies.
 *
 * @jest-environment jsdom
 */
import React, { type PropsWithChildren } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { SubscriptionProvider } from '../SubscriptionContext';
import type { UseSubscriptionOptions } from '../useSubscription';
import type { SubscriptionStatus } from '@/shared/subscription/types';
import type { SubscriptionSyncResponse } from '@/shared/subscription/serverSync';

// Mock __DEV__ global
(globalThis as any).__DEV__ = true;
let mockSelectedSubscriptionMock = false;

jest.mock('@/shared/subscription/store', () => {
  return {
    get isMockSubscriptionService() { return mockSelectedSubscriptionMock; },
    getGuestStoreCustomerId: jest.fn(async () => 'guest-device'),
    initializeSubscription: jest.fn(async () => ({ tier: 'free', isActive: false })),
    isSubscriptionInitialized: jest.fn(() => false),
    getSubscriptionStatus: jest.fn(async () => ({ tier: 'free', isActive: false })),
    refreshSubscriptionStatus: jest.fn(async () => ({ tier: 'free', isActive: false })),
    loadSubscriptionPackages: jest.fn(async () => [
      { id: 'mock_monthly', interval: 'monthly', priceFormatted: '$4.99', currency: 'USD' },
    ]),
    purchaseSubscriptionPackage: jest.fn(async () => ({ tier: 'plus', isActive: true })),
    restoreSubscriptionPurchases: jest.fn(async () => ({ tier: 'plus', isActive: true })),
    syncSubscriptionPurchases: jest.fn(async () => {}),
    addSubscriptionStatusUpdateListener: jest.fn(() => () => {}),
  };
});

// Guest purchase: what the device remembers, and whether the server can make a silent account.
const mockGuestPurchase = {
  available: false,
  pending: null as 'purchase' | 'restore' | null,
  handover: null as import('@/shared/subscription/guestPurchase').SilentPlusHandover | null,
  attempt: null as import('@/shared/subscription/guestPurchase').GuestPurchaseAttempt | null,
};
jest.mock('@/shared/subscription/guestPurchase', () => ({
  isGuestPurchaseEnabled: true,
  isSilentAccountAvailable: jest.fn(async () => mockGuestPurchase.available),
  readGuestPurchasePending: jest.fn(async () => mockGuestPurchase.pending),
  markGuestPurchasePending: jest.fn(async (kind: 'purchase' | 'restore') => { mockGuestPurchase.pending = kind; }),
  clearGuestPurchasePending: jest.fn(async () => { mockGuestPurchase.pending = null; mockGuestPurchase.attempt = null; }),
  readGuestPurchaseAttempt: jest.fn(async () => mockGuestPurchase.attempt),
  saveGuestPurchaseAttempt: jest.fn(async (attempt: typeof mockGuestPurchase.attempt) => { mockGuestPurchase.attempt = attempt; }),
  clearGuestPurchaseAttempt: jest.fn(async () => { mockGuestPurchase.attempt = null; }),
  readSilentPlusHandover: jest.fn(async () => mockGuestPurchase.handover),
  setSilentPlusHandover: jest.fn(async (handover: typeof mockGuestPurchase.handover) => { mockGuestPurchase.handover = handover; }),
  handGuestPurchaseOutcomeToPaywall: jest.fn(),
  takeGuestPurchaseOutcome: jest.fn(() => null),
  carryGuestOnboardingToNextAccount: jest.fn(),
}));
jest.mock('@/shared/subscription/silentAccountMedia', () => ({ adoptSilentAccountGuestImages: jest.fn(async () => {}) }));
const mockCreateSilentAccount = jest.fn(async (): Promise<unknown> => ({ id: 'silent-1', is_anonymous: true }));
jest.mock('@/shared/auth/auth', () => ({
  createSilentAccount: () => mockCreateSilentAccount(),
}));

jest.mock('@/shared/subscription/serverSync', () => ({
  syncSubscriptionFromServer: jest.fn(),
}));

const mockMapStatusFromInfo = jest.fn((..._args: unknown[]) => ({ tier: 'free', isActive: false }));
const mockIsEntitlementExpired = jest.fn((..._args: unknown[]) => false);

jest.mock('@/shared/subscription/revenuecat', () => ({
  isEntitlementExpired: (...args: unknown[]) => mockIsEntitlementExpired(...args),
  mapStatus: (...args: unknown[]) => mockMapStatusFromInfo(...args),
}));

let mockCurrentUser: any = { id: 'user-1', app_metadata: { subscription_version: 1 }, user_metadata: {} };
let mockGeneration = 1;
let mockSessionReady = true;
const mockIsCurrentSession = (id: string | null, generation: number) =>
  (mockCurrentUser?.id ?? null) === id && mockGeneration === generation;
const mockRefreshUser = jest.fn(async () => mockCurrentUser);
const mockSetUserTierLocally = jest.fn();

const mockSubscriptionMonitor = jest.fn();
const mockForegroundListener = jest.fn();
const mockCustomerInfoListener = jest.fn();
jest.mock('@/shared/platform/useAppState', () => ({
  useAppState: (onForeground: () => Promise<void>) => mockForegroundListener(onForeground),
}));
jest.mock('../internal/useSubscriptionMonitor', () => ({
  useSubscriptionMonitor: (...args: Parameters<typeof import('../internal/useSubscriptionMonitor').useSubscriptionMonitor>) => {
    mockSubscriptionMonitor(...args);
    const actual = jest.requireActual('../internal/useSubscriptionMonitor') as typeof import('../internal/useSubscriptionMonitor');
    actual.useSubscriptionMonitor(...args);
  },
}));
jest.mock('../internal/useSubscriptionCustomerInfoListener', () => ({
  useSubscriptionCustomerInfoListener: (...args: unknown[]) => mockCustomerInfoListener(...args),
}));

jest.mock('@/shared/auth/AuthContext', () => ({
  useAuth: () => ({
    user: mockCurrentUser,
    sessionReady: mockSessionReady,
    sessionGeneration: mockGeneration,
    isCurrentSession: mockIsCurrentSession,
    loading: false,
    refreshUser: mockRefreshUser,
    setUserTierLocally: mockSetUserTierLocally,
  }),
}));

jest.mock('react-native-purchases', () => ({
  __esModule: true,
  default: {
    addCustomerInfoUpdateListener: jest.fn(),
    removeCustomerInfoUpdateListener: jest.fn(),
    syncPurchases: jest.fn().mockResolvedValue(undefined),
    invalidateCustomerInfoCache: jest.fn(),
    getCustomerInfo: jest.fn().mockResolvedValue({}),
  },
}));

jest.mock('expo-router', () => ({
  router: {
    back: jest.fn(),
    canGoBack: jest.fn(() => false),
    push: jest.fn(),
    replace: jest.fn(),
  },
}));

jest.mock('react-native', () => ({
  AppState: {
    currentState: 'active',
    addEventListener: () => ({ remove: () => {} }),
  },
  Platform: {
    OS: 'ios',
    select: (spec: Record<string, unknown>) => (spec as any).ios ?? spec.default,
  },
  NativeModules: {
    ExponentConstants: {},
  },
  TurboModuleRegistry: {
    get: () => null,
  },
}));

const { useSubscription } = require('../useSubscription');

const wrapper = ({ children }: PropsWithChildren) => (
  <SubscriptionProvider>{children}</SubscriptionProvider>
);

const renderSubscriptionHook = (options?: UseSubscriptionOptions) =>
  renderHook(() => useSubscription(options), { wrapper });

describe('useSubscription', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    mockSelectedSubscriptionMock = false;
    mockGeneration = 1;
    mockSessionReady = true;
    Object.assign(mockGuestPurchase, { available: false, pending: null, handover: null, attempt: null });
    mockCreateSilentAccount.mockReset().mockImplementation(async () => ({ id: 'silent-1', is_anonymous: true }));
    const { Platform } = require('react-native');
    Platform.OS = 'ios';
    mockCurrentUser = { id: 'user-1', app_metadata: { subscription_version: 1 }, user_metadata: {} };
    const { syncSubscriptionFromServer } = require('@/shared/subscription/serverSync');
    syncSubscriptionFromServer.mockReset().mockImplementation(async (source: string) => {
      const explicit = source === 'purchase' || source === 'restore' || source === 'manual_refresh';
      const isActive = explicit || mockCurrentUser?.app_metadata?.tier === 'plus';
      return { ok: true, tier: isActive ? 'plus' : 'free', isActive, version: 1, changed: explicit };
    });
    mockIsEntitlementExpired.mockReturnValue(false);
    mockMapStatusFromInfo.mockReturnValue({ tier: 'free', isActive: false });

    const service = require('@/shared/subscription/store');
    jest.mocked(service.initializeSubscription).mockResolvedValue({ tier: 'free', isActive: false } as any);
    jest.mocked(service.isSubscriptionInitialized).mockReturnValue(false);
    jest.mocked(service.getSubscriptionStatus).mockResolvedValue({ tier: 'free', isActive: false } as any);
    jest.mocked(service.refreshSubscriptionStatus).mockResolvedValue({ tier: 'free', isActive: false } as any);
    jest.mocked(service.loadSubscriptionPackages).mockResolvedValue([
      { id: 'mock_monthly', interval: 'monthly', priceFormatted: '$4.99', currency: 'USD' },
    ] as any);
    jest.mocked(service.purchaseSubscriptionPackage).mockResolvedValue({ tier: 'plus', isActive: true } as any);
    jest.mocked(service.restoreSubscriptionPurchases).mockResolvedValue({ tier: 'plus', isActive: true } as any);
    jest.mocked(service.syncSubscriptionPurchases).mockResolvedValue(undefined as any);
    jest.mocked(service.addSubscriptionStatusUpdateListener).mockReturnValue(() => {});
  });

  it.each(['resume', 'customer_info_free'])('handles a background 401 from %s without rejecting or changing the user tier', async (source: string) => {
    const { syncSubscriptionFromServer } = require('@/shared/subscription/serverSync');
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const now = jest.spyOn(Date, 'now');
    try {
      const { result } = renderSubscriptionHook();
      await waitFor(() => expect(result.current.loading).toBe(false));
      mockSetUserTierLocally.mockClear();
      now.mockReturnValue(Date.now() + 61_000);
      syncSubscriptionFromServer.mockRejectedValueOnce(Object.assign(new Error('HTTP 401'), {
        status: 401, bodyText: 'private response', url: 'https://private.example',
      }));
      const hook = source === 'resume' ? mockSubscriptionMonitor : mockCustomerInfoListener;
      const callback = hook.mock.calls.at(-1)?.[0] as (status: { tier: string; isActive: boolean }) => void;
      await act(async () => {
        callback({ tier: 'free', isActive: false });
      });
      await waitFor(() => expect(warn).toHaveBeenCalledWith(
        '[useSubscription] Background sync failed', { source, status: 401 }
      ));
      expect(mockSetUserTierLocally).not.toHaveBeenCalled();
      expect(result.current.loading).toBe(false);
    } finally {
      now.mockRestore();
      warn.mockRestore();
    }
  });

  it('waits for the token of the account, then asks the server at once', async () => {
    const { syncSubscriptionFromServer } = require('@/shared/subscription/serverSync');
    mockSessionReady = false;
    const { result, rerender } = renderSubscriptionHook();
    await waitFor(() => expect(result.current.loading).toBe(false));
    const resume = mockForegroundListener.mock.calls.at(-1)?.[0] as () => Promise<void>;
    await act(async () => { await resume(); });
    expect(syncSubscriptionFromServer).not.toHaveBeenCalled();

    mockSessionReady = true;
    await act(async () => { rerender(); });
    expect(syncSubscriptionFromServer).toHaveBeenCalledTimes(1);
    expect(syncSubscriptionFromServer).toHaveBeenCalledWith('status_change');
  });

  it.each([['status_change', 'plus'], ['resume', 'plus'], ['resume', 'free']] as const)(
    'publishes the confirmed %s result (%s) when the SDK reports Free',
    async (source: 'status_change' | 'resume', expectedTier: 'plus' | 'free') => {
      const free = { tier: 'free', isActive: false } as const;
      const plus = { tier: 'plus', isActive: true } as const;
      const { syncSubscriptionFromServer } = require('@/shared/subscription/serverSync');
      let confirm!: (value: SubscriptionSyncResponse) => void;
      const hold = () => new Promise<SubscriptionSyncResponse>(resolve => { confirm = resolve; });
      if (source === 'resume') {
        syncSubscriptionFromServer.mockResolvedValueOnce({ ok: true, ...free, version: 1, changed: false });
      } else {
        syncSubscriptionFromServer.mockImplementationOnce(hold);
      }

      const { result } = renderSubscriptionHook();
      await waitFor(() => expect(result.current.loading).toBe(false));
      expect(result.current.status).toMatchObject(free);

      if (source === 'resume') {
        const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 61_000);
        syncSubscriptionFromServer.mockImplementationOnce(hold);
        try {
          const resume = mockForegroundListener.mock.calls.at(-1)?.[0] as () => Promise<void>;
          await act(async () => { await resume(); });
        } finally {
          clock.mockRestore();
        }
      }
      expect(syncSubscriptionFromServer).toHaveBeenCalledWith(source);

      const confirmed = expectedTier === 'plus' ? plus : free;
      await act(async () => {
        confirm({ ok: true, ...confirmed, version: 1, changed: true });
      });
      expect(result.current.status).toMatchObject(confirmed);
      expect(result.current.isActive).toBe(confirmed.isActive);
      expect(mockSetUserTierLocally).toHaveBeenLastCalledWith(
        expect.objectContaining(confirmed), { userId: 'user-1', generation: mockGeneration },
      );
    },
  );

  it('protects an active receipt after relaunch while the server is unavailable, then retries without a sale', async () => {
    const service = require('@/shared/subscription/store');
    const sync = require('@/shared/subscription/serverSync').syncSubscriptionFromServer;
    const active = { tier: 'plus', isActive: true, willRenew: true };
    service.initializeSubscription.mockResolvedValue(active);
    service.refreshSubscriptionStatus.mockResolvedValue(active);
    sync.mockRejectedValueOnce(new Error('temporarily offline'));
    const { result } = renderSubscriptionHook();
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.isActive).toBe(false);
    expect(result.current.activationPending).toBe(true);
    await act(async () => {
      await expect(result.current.purchase('mock_monthly')).rejects.toThrow('subscription_operation_pending');
    });

    sync.mockResolvedValueOnce({ ...active, ok: true, version: 1, changed: false });
    await act(async () => { await result.current.refreshSubscription(); });

    expect(result.current.activationPending).toBe(false);
    expect(result.current.isActive).toBe(true);
    expect(service.purchaseSubscriptionPackage).not.toHaveBeenCalled();
    expect(service.restoreSubscriptionPurchases).not.toHaveBeenCalled();
  });

  it('keeps a confirmed unexpired subscriber on Plus during a transient empty foreground store read', async () => {
    const service = require('@/shared/subscription/store');
    const sync = require('@/shared/subscription/serverSync').syncSubscriptionFromServer;
    const paid = { tier: 'plus', isActive: true, expiryDate: new Date(Date.now() + 86_400_000).toISOString() };
    mockCurrentUser = { ...mockCurrentUser, app_metadata: { tier: 'plus', subscription_version: 1 } };
    service.initializeSubscription.mockResolvedValue(paid);
    const { result } = renderSubscriptionHook();
    await waitFor(() => expect(result.current.status).toMatchObject(paid));
    const resume = mockSubscriptionMonitor.mock.calls.at(-1)?.[0] as (next: SubscriptionStatus) => void;
    const free = { tier: 'free', isActive: false } as const;

    await act(async () => { resume(free); });
    expect(result.current.status).toMatchObject(paid);

    const now = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 61_000);
    try {
      sync.mockResolvedValueOnce({ ok: true, ...free, version: 2, changed: true });
      await act(async () => { resume(free); });
      expect(result.current.status).toMatchObject(free);
    } finally {
      now.mockRestore();
    }
  });

  it('rereads renewal details for the current account after a native customer-info signal', async () => {
    const prior: SubscriptionStatus = {
      tier: 'plus', isActive: true, willRenew: false,
      expiryDate: new Date(Date.now() + 86_400_000).toISOString(),
    };
    const renewed = { ...prior, willRenew: true, expiryDate: new Date(Date.now() + 30 * 86_400_000).toISOString() };
    const { initializeSubscription, refreshSubscriptionStatus } = require('@/shared/subscription/store');
    mockCurrentUser = { ...mockCurrentUser, app_metadata: { tier: 'plus', subscription_version: 1 } };
    initializeSubscription.mockResolvedValue(prior);
    refreshSubscriptionStatus.mockResolvedValue(renewed);
    const { result } = renderSubscriptionHook();
    await waitFor(() => expect(result.current.status).toMatchObject(prior));

    const callback = mockCustomerInfoListener.mock.calls.at(-1)?.[0] as (status: SubscriptionStatus) => void;
    await act(async () => { callback(prior); });

    expect(result.current.status).toMatchObject(renewed);
    expect(refreshSubscriptionStatus).toHaveBeenCalledTimes(1);
  });

  it('discards a native customer-info reread when its session changes', async () => {
    const paid: SubscriptionStatus = { tier: 'plus', isActive: true, willRenew: true };
    const free: SubscriptionStatus = { tier: 'free', isActive: false };
    const { initializeSubscription, refreshSubscriptionStatus } = require('@/shared/subscription/store');
    mockCurrentUser = { ...mockCurrentUser, app_metadata: { tier: 'plus', subscription_version: 1 } };
    initializeSubscription.mockResolvedValueOnce(paid).mockResolvedValue(free);
    let finish!: (status: SubscriptionStatus) => void;
    refreshSubscriptionStatus.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const { result, rerender } = renderSubscriptionHook();
    await waitFor(() => expect(result.current.status).toMatchObject(paid));
    const callback = mockCustomerInfoListener.mock.calls.at(-1)?.[0] as (status: SubscriptionStatus) => void;
    await act(async () => { callback(paid); });

    mockCurrentUser = { ...mockCurrentUser, id: 'user-2', app_metadata: { tier: 'free', subscription_version: 1 } };
    mockGeneration++;
    rerender();
    await waitFor(() => expect(result.current.status).toMatchObject(free));
    mockSetUserTierLocally.mockClear();
    await act(async () => { finish(paid); });

    expect(result.current.status).toMatchObject(free);
    expect(mockSetUserTierLocally).not.toHaveBeenCalled();
  });

  it.each(['customer info', 'resume'] as const)('keeps confirmed Free when a %s read returns old Plus', async (source: 'customer info' | 'resume') => {
    const paid: SubscriptionStatus = { tier: 'plus', isActive: true, willRenew: true };
    const free: SubscriptionStatus = { tier: 'free', isActive: false };
    const { initializeSubscription, refreshSubscriptionStatus } = require('@/shared/subscription/store');
    const { syncSubscriptionFromServer } = require('@/shared/subscription/serverSync');
    mockCurrentUser = { ...mockCurrentUser, app_metadata: { tier: 'plus', subscription_version: 1 } };
    initializeSubscription.mockResolvedValue(paid);
    const { result } = renderSubscriptionHook();
    await waitFor(() => expect(result.current.status).toMatchObject(paid));

    let finish!: (status: SubscriptionStatus) => void;
    refreshSubscriptionStatus.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const resume = mockForegroundListener.mock.calls.at(-1)?.[0] as () => Promise<void>;
    const customerInfo = mockCustomerInfoListener.mock.calls.at(-1)?.[0] as (status: SubscriptionStatus) => void;
    let foregroundRead: Promise<void> | undefined;
    await act(async () => {
      if (source === 'resume') foregroundRead = resume();
      else customerInfo(paid);
    });
    expect(refreshSubscriptionStatus).toHaveBeenCalledTimes(1);

    let finishManual!: (status: SubscriptionStatus) => void;
    refreshSubscriptionStatus.mockImplementationOnce(() => new Promise(resolve => { finishManual = resolve; }));
    syncSubscriptionFromServer.mockResolvedValueOnce({ ok: true, ...free, version: 1, changed: true });
    let manualRefresh: Promise<unknown> | undefined;
    await act(async () => { manualRefresh = result.current.refreshSubscription(); });
    await act(async () => {
      customerInfo(paid);
      void resume();
    });
    expect(refreshSubscriptionStatus).toHaveBeenCalledTimes(2);

    await act(async () => {
      finishManual(free);
      await manualRefresh;
    });
    expect(result.current.status).toMatchObject(free);
    mockSetUserTierLocally.mockClear();

    await act(async () => {
      finish(paid);
      await foregroundRead;
    });
    expect(result.current.status).toMatchObject(free);
    expect(mockSetUserTierLocally).not.toHaveBeenCalled();
  });

  describe('authentication handling', () => {
    it('does not transfer Play purchases automatically when switching accounts on Android', async () => {
      const { Platform } = require('react-native');
      const { initializeSubscription, syncSubscriptionPurchases } = require('@/shared/subscription/store');
      Platform.OS = 'android';

      const { rerender } = renderSubscriptionHook();

      await waitFor(() => {
        expect(initializeSubscription).toHaveBeenCalledWith('user-1');
      });

      mockCurrentUser = {
        id: 'free-user-2',
        app_metadata: { tier: 'free', subscription_version: 1 },
        user_metadata: {},
      };
      rerender();

      await waitFor(() => {
        expect(initializeSubscription).toHaveBeenCalledWith('free-user-2');
      });

      expect(syncSubscriptionPurchases).not.toHaveBeenCalled();
    });

    // Where the server cannot make a silent account, a guest is never taken to the store:
    // a payment the app could not attach to an account must not happen.
    it('given unauthenticated user and no silent account on the server then requires auth', async () => {
      mockCurrentUser = null;
      const { result } = renderSubscriptionHook();

      await waitFor(() => expect(result.current.loading).toBe(false));
      expect(result.current.requiresAuth).toBe(true);
      expect(result.current.status).toBeNull();
      expect(result.current.packages).toHaveLength(0);
    });

    it('given unauthenticated user and no silent account on the server when loading packages then shows prices without enabling purchase', async () => {
      mockCurrentUser = null;
      const { initializeSubscription, loadSubscriptionPackages, purchaseSubscriptionPackage } = require('@/shared/subscription/store');
      const { result } = renderSubscriptionHook({ loadPackages: true });

      await waitFor(() => {
        expect(result.current.packages).toHaveLength(1);
      });

      expect(initializeSubscription).toHaveBeenCalledWith(null);
      expect(loadSubscriptionPackages).toHaveBeenCalledTimes(1);
      expect(result.current.requiresAuth).toBe(true);
      await expect(result.current.purchase('mock_monthly')).rejects.toThrow('auth_required');
      expect(purchaseSubscriptionPackage).not.toHaveBeenCalled();
    });

    it('given unauthenticated user when purchasing then rejects with auth error', async () => {
      mockCurrentUser = null;
      const { result } = renderSubscriptionHook();

      // When/Then
      await expect(result.current.purchase('mock_monthly')).rejects.toThrow('auth_required');
    });

    it('given unauthenticated user when restoring then rejects with auth error', async () => {
      mockCurrentUser = null;
      const { result } = renderSubscriptionHook();

      // When/Then
      await expect(result.current.restore()).rejects.toThrow('auth_required');
    });

    it('given unauthenticated user when refreshing then rejects with auth error', async () => {
      mockCurrentUser = null;
      const { result } = renderSubscriptionHook();

      await expect(result.current.refreshSubscription()).rejects.toThrow('auth_required');
    });
  });

  // App Review 5.1.1(v), 2026-11-25: a guest buys without registering. The store is paid on
  // its anonymous customer; the silent account is made only once the store confirms.
  describe('guest purchase without registering', () => {
    const renderGuestPaywall = async () => {
      mockCurrentUser = null;
      mockGuestPurchase.available = true;
      const hook = renderSubscriptionHook({ loadPackages: true });
      await waitFor(() => expect(hook.result.current.packages).toHaveLength(1));
      return hook;
    };

    it('lets a guest buy, then makes the silent account once the store confirms', async () => {
      const { purchaseSubscriptionPackage } = require('@/shared/subscription/store');
      const { syncSubscriptionFromServer } = require('@/shared/subscription/serverSync');
      const { result } = await renderGuestPaywall();
      expect(result.current.requiresAuth).toBe(false);

      let outcome: any;
      await act(async () => { outcome = await result.current.purchase('mock_monthly'); });

      expect(purchaseSubscriptionPackage).toHaveBeenCalledWith('mock_monthly', { allowAnonymous: true });
      expect(mockCreateSilentAccount).toHaveBeenCalledTimes(1);
      expect(mockCreateSilentAccount.mock.invocationCallOrder[0])
        .toBeGreaterThan(jest.mocked(purchaseSubscriptionPackage).mock.invocationCallOrder[0]);
      expect(mockGuestPurchase.pending).toBe('purchase');
      expect(outcome).toEqual(expect.objectContaining({ storeActive: true, serverConfirmed: false }));
      // The guest session never asks the server: only the account confirms Plus.
      expect(syncSubscriptionFromServer).not.toHaveBeenCalled();
    });

    it('revalidates eligibility when the guest presses buy', async () => {
      const { purchaseSubscriptionPackage } = require('@/shared/subscription/store');
      const { result } = await renderGuestPaywall();
      mockGuestPurchase.available = false;

      await act(async () => {
        await expect(result.current.purchase('mock_monthly')).rejects.toThrow('auth_required');
      });

      expect(purchaseSubscriptionPackage).not.toHaveBeenCalled();
      expect(result.current.requiresAuth).toBe(true);
    });

    it('makes no account when the guest cancels the purchase', async () => {
      const { purchaseSubscriptionPackage } = require('@/shared/subscription/store');
      jest.mocked(purchaseSubscriptionPackage).mockRejectedValueOnce(Object.assign(new Error('cancelled'), { userCancelled: true }));
      const { result } = await renderGuestPaywall();

      await act(async () => { await expect(result.current.purchase('mock_monthly')).rejects.toThrow('cancelled'); });

      expect(mockCreateSilentAccount).not.toHaveBeenCalled();
      expect(mockGuestPurchase.pending).toBeNull();
      expect(result.current.error).toBeNull();
      expect(result.current.activationPending).toBe(false);
      expect(mockGuestPurchase.attempt).toBeNull();
    });

    it('makes no account when a guest restores and the store holds nothing', async () => {
      const { restoreSubscriptionPurchases } = require('@/shared/subscription/store');
      jest.mocked(restoreSubscriptionPurchases).mockResolvedValueOnce({ tier: 'free', isActive: false } as any);
      const { result } = await renderGuestPaywall();

      let outcome: any;
      await act(async () => { outcome = await result.current.restore(); });

      expect(restoreSubscriptionPurchases).toHaveBeenCalledWith({ allowAnonymous: true });
      expect(outcome).toEqual({ tier: 'free', isActive: false, serverConfirmed: true, storeActive: false });
      expect(mockCreateSilentAccount).not.toHaveBeenCalled();
    });

    it('keeps a paid purchase pending when the account cannot be made, and retries without a second payment', async () => {
      const { purchaseSubscriptionPackage, refreshSubscriptionStatus } = require('@/shared/subscription/store');
      mockCreateSilentAccount.mockRejectedValueOnce(new Error('Network request failed'));
      const { result } = await renderGuestPaywall();

      await act(async () => { await expect(result.current.purchase('mock_monthly')).rejects.toThrow('silent_account_failed'); });

      expect(result.current.error?.message).toBe('subscription.error.account_setup');
      expect(result.current.activationPending).toBe(true);
      expect(mockGuestPurchase.pending).toBe('purchase');
      // A second purchase is refused while the first one waits for its account.
      await act(async () => { await expect(result.current.purchase('mock_monthly')).rejects.toThrow('subscription_operation_pending'); });

      jest.mocked(refreshSubscriptionStatus).mockResolvedValue({ tier: 'plus', isActive: true } as any);
      await act(async () => { await result.current.refreshSubscription(); });

      expect(mockCreateSilentAccount).toHaveBeenCalledTimes(2);
      expect(purchaseSubscriptionPackage).toHaveBeenCalledTimes(1);
    });

    it('finishes at the next launch a purchase whose account was never made', async () => {
      const { refreshSubscriptionStatus } = require('@/shared/subscription/store');
      jest.mocked(refreshSubscriptionStatus).mockResolvedValue({ tier: 'plus', isActive: true } as any);
      mockCurrentUser = null;
      mockGuestPurchase.available = true;
      mockGuestPurchase.pending = 'purchase';

      renderSubscriptionHook();

      await waitFor(() => expect(mockCreateSilentAccount).toHaveBeenCalledTimes(1));
    });

    it('recovers a guest payment accepted before JavaScript could record confirmation', async () => {
      const { purchaseSubscriptionPackage, refreshSubscriptionStatus } = require('@/shared/subscription/store');
      const checkout = await renderGuestPaywall();
      let finishPurchase!: (status: SubscriptionStatus) => void;
      jest.mocked(purchaseSubscriptionPackage).mockImplementationOnce(() => new Promise(resolve => {
        finishPurchase = resolve;
      }));
      let dispatched!: Promise<unknown>;
      await act(async () => {
        dispatched = checkout.result.current.purchase('mock_monthly').catch((error: unknown) => error);
      });
      expect(purchaseSubscriptionPackage).toHaveBeenCalledTimes(1);
      expect(mockGuestPurchase.pending).toBeNull();
      expect(mockGuestPurchase.attempt).toMatchObject({ kind: 'purchase', customerId: 'guest-device' });
      checkout.unmount();

      jest.mocked(refreshSubscriptionStatus).mockResolvedValue({ tier: 'plus', isActive: true });
      renderSubscriptionHook();
      await waitFor(() => expect(mockCreateSilentAccount).toHaveBeenCalledTimes(1));
      await act(async () => { finishPurchase({ tier: 'plus', isActive: true }); await dispatched; });
      expect(purchaseSubscriptionPackage).toHaveBeenCalledTimes(1);
    });

    it('keeps the handover pending if the destination has a different active subscription', async () => {
      const { initializeSubscription, refreshSubscriptionStatus, syncSubscriptionPurchases } = require('@/shared/subscription/store');
      const destinationStatus = { tier: 'plus', isActive: true, deviceStoreReceipts: ['destination-receipt'] };
      mockGuestPurchase.handover = { sourceUserId: 'silent-1', receipts: ['source-receipt'] };
      jest.mocked(initializeSubscription).mockResolvedValue(destinationStatus);
      jest.mocked(refreshSubscriptionStatus).mockResolvedValue(destinationStatus);

      const hook = renderSubscriptionHook();
      await waitFor(() => expect(hook.result.current.loading).toBe(false));
      expect(syncSubscriptionPurchases).toHaveBeenCalledTimes(1);
      expect(mockGuestPurchase.handover).toMatchObject({ receipts: ['source-receipt'], targetUserId: 'user-1' });
      hook.unmount();

      jest.mocked(refreshSubscriptionStatus).mockResolvedValue({
        ...destinationStatus, deviceStoreReceipts: ['destination-receipt', 'source-receipt'],
      });
      renderSubscriptionHook();
      await waitFor(() => expect(mockGuestPurchase.handover).toBeNull());
    });

    it('never makes an account for an active store customer the guest did not buy or restore as', async () => {
      const { refreshSubscriptionStatus } = require('@/shared/subscription/store');
      // A lost session can leave the store on an account's customer, active.
      jest.mocked(refreshSubscriptionStatus).mockResolvedValue({ tier: 'plus', isActive: true } as any);
      const { result } = await renderGuestPaywall();

      await act(async () => { await expect(result.current.refreshSubscription()).rejects.toThrow('auth_required'); });

      expect(mockCreateSilentAccount).not.toHaveBeenCalled();
    });

    it('opens the purchase to a guest once the server answers, after a first failed check', async () => {
      mockCurrentUser = null;
      mockGuestPurchase.available = false;
      const { result } = renderSubscriptionHook({ loadPackages: true });
      await waitFor(() => expect(result.current.packages).toHaveLength(1));
      expect(result.current.requiresAuth).toBe(true);

      mockGuestPurchase.available = true;
      // Several hooks listen for the foreground: the app coming back reaches each of them.
      const listeners = mockForegroundListener.mock.calls.map((call: unknown[]) => call[0] as () => void);
      await act(async () => { listeners.forEach((listener: () => void) => listener()); });

      await waitFor(() => expect(result.current.requiresAuth).toBe(false));
    });

    it('shows a paid purchase as pending, not a second sale, while the server cannot be reached', async () => {
      mockCurrentUser = null;
      mockGuestPurchase.available = false;
      mockGuestPurchase.pending = 'purchase';
      const { result } = renderSubscriptionHook({ loadPackages: true });

      await waitFor(() => expect(result.current.activationPending).toBe(true));
      expect(mockCreateSilentAccount).not.toHaveBeenCalled();
      await act(async () => { await expect(result.current.purchase('mock_monthly')).rejects.toThrow(); });
      expect(require('@/shared/subscription/store').purchaseSubscriptionPackage).not.toHaveBeenCalled();
    });

    it('confirms Plus with the server once the silent account is signed in, then forgets the pending purchase', async () => {
      const { initializeSubscription } = require('@/shared/subscription/store');
      const { syncSubscriptionFromServer } = require('@/shared/subscription/serverSync');
      jest.mocked(initializeSubscription).mockResolvedValue({ tier: 'plus', isActive: true, deviceStoreReceipts: ['source-receipt'] });
      mockCurrentUser = { id: 'silent-1', is_anonymous: true, app_metadata: {}, user_metadata: {} };
      mockGuestPurchase.pending = 'purchase';

      const { result } = renderSubscriptionHook();

      await waitFor(() => expect(result.current.isActive).toBe(true));
      expect(syncSubscriptionFromServer).toHaveBeenCalledWith('purchase');
      await waitFor(() => expect(mockGuestPurchase.pending).toBeNull());
      // While the account is still silent, the next account signed in here takes Plus over.
      await waitFor(() => expect(mockGuestPurchase.handover).toEqual({ sourceUserId: 'silent-1', receipts: ['source-receipt'] }));
    });

    it('keeps activation pending and retries a failed store login on foreground', async () => {
      const { initializeSubscription, refreshSubscriptionStatus, syncSubscriptionPurchases } = require('@/shared/subscription/store');
      const paid = { tier: 'plus', isActive: true };
      mockCurrentUser = { id: 'silent-1', is_anonymous: true, app_metadata: {}, user_metadata: {} };
      mockGuestPurchase.pending = 'purchase';
      jest.mocked(initializeSubscription).mockRejectedValueOnce(new Error('Offline')).mockResolvedValue(paid);
      jest.mocked(refreshSubscriptionStatus)
        .mockResolvedValueOnce({ tier: 'free', isActive: false })
        .mockResolvedValue(paid);
      const { result } = renderSubscriptionHook();

      await waitFor(() => expect(result.current.loading).toBe(false));
      expect(result.current.activationPending).toBe(true);
      expect(mockGuestPurchase.pending).toBe('purchase');
      expect(refreshSubscriptionStatus).not.toHaveBeenCalled();

      const listeners = mockForegroundListener.mock.calls.map((call: unknown[]) => call[0] as () => void);
      await act(async () => { listeners.forEach((listener: () => void) => listener()); });
      await waitFor(() => expect(result.current.isActive).toBe(true));
      expect(initializeSubscription).toHaveBeenCalledTimes(2);
      expect(syncSubscriptionPurchases).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(mockGuestPurchase.pending).toBeNull());
    });

    it('moves Plus from the silent account to the account that signs in after it', async () => {
      const { initializeSubscription, refreshSubscriptionStatus, syncSubscriptionPurchases } = require('@/shared/subscription/store');
      const { syncSubscriptionFromServer } = require('@/shared/subscription/serverSync');
      // The store still holds the subscription under the silent account's customer.
      jest.mocked(initializeSubscription).mockResolvedValue({ tier: 'free', isActive: false } as any);
      jest.mocked(refreshSubscriptionStatus).mockResolvedValue({ tier: 'plus', isActive: true, deviceStoreReceipts: ['source-receipt'] });
      mockGuestPurchase.handover = { sourceUserId: 'silent-1', receipts: ['source-receipt'] };

      const { result } = renderSubscriptionHook();

      await waitFor(() => expect(result.current.isActive).toBe(true));
      expect(syncSubscriptionPurchases).toHaveBeenCalledTimes(1);
      expect(syncSubscriptionFromServer).toHaveBeenCalledWith('restore');
      expect(mockGuestPurchase.handover).toBeNull();
    });
  });

  describe('initialization and loading', () => {
    it('given authenticated user when initializing then loads subscription data', async () => {
      const { result } = renderSubscriptionHook({ loadPackages: true });

      await act(async () => {});

      await waitFor(() => {
        expect(result.current.packages).toHaveLength(1);
      });
      expect(result.current.loading).toBe(false);
      expect(result.current.status?.tier).toBe('free');
      expect(result.current.requiresAuth).toBe(false);
    });

    it('given authenticated user when initializing without packages then skips package loading', async () => {
      const { loadSubscriptionPackages } = require('@/shared/subscription/store');
      const { result } = renderSubscriptionHook();

      await act(async () => {});

      expect(result.current.loading).toBe(false);
      expect(result.current.packages).toHaveLength(0);
      expect(jest.mocked(loadSubscriptionPackages)).not.toHaveBeenCalled();
    });

    it('given authenticated user when initializing then handles errors gracefully', async () => {
      const { initializeSubscription } = require('@/shared/subscription/store');
      jest.mocked(initializeSubscription).mockRejectedValue(new Error('Purchases not initialized'));
      
      const { result } = renderSubscriptionHook();

      await act(async () => {});

      expect(result.current.loading).toBe(false);
      expect(result.current.error?.message).toBe('subscription.error.not_initialized');
    });
  });

  describe('purchase functionality', () => {
    // The web E2E fixture enforces global mock mode and blocks real Auth/backend
    // traffic. Cover the selected-service fallback separately with owned auth data.
    it.each(['purchase', 'restore'])('confirms fallback mock %s without contacting the backend when global mock mode is off', async (action: string) => {
      const mockMode = jest.spyOn(require('@/shared/platform/env'), 'isMockModeEnabled').mockReturnValue(false);
      mockSelectedSubscriptionMock = true;
      const { syncSubscriptionFromServer } = require('@/shared/subscription/serverSync');
      syncSubscriptionFromServer.mockRejectedValue(new Error('Mock receipts cannot be confirmed by the real backend'));
      try {
        const { result } = renderSubscriptionHook();
        await act(async () => {});
        let outcome: any;
        await act(async () => {
          outcome = action === 'purchase' ? await result.current.purchase('mock_monthly') : await result.current.restore();
        });
        expect(outcome).toEqual(expect.objectContaining({ tier: 'plus', isActive: true, serverConfirmed: true }));
        expect(syncSubscriptionFromServer).not.toHaveBeenCalled();
      } finally {
        mockMode.mockRestore();
        syncSubscriptionFromServer.mockReset().mockResolvedValue({ ok: true, tier: 'plus', isActive: true, version: 1, changed: true });
      }
    });

    it('given authenticated user when purchasing successfully then upgrades subscription', async () => {
      const { result } = renderSubscriptionHook();
      await act(async () => {});

      await act(async () => {
        await result.current.purchase('mock_monthly');
      });

      expect(result.current.isActive).toBe(true);
      expect(result.current.processing).toBe(false);
      expect(mockSetUserTierLocally).toHaveBeenCalledWith(expect.objectContaining({ tier: 'plus' }), { userId: 'user-1', generation: mockGeneration });
    });

    it.each(['purchase', 'restore'])('does not claim server confirmation when %s succeeds locally but synchronization fails', async (action: string) => {
      const { result } = renderSubscriptionHook();
      await act(async () => {});
      const { syncSubscriptionFromServer } = require('@/shared/subscription/serverSync');
      syncSubscriptionFromServer.mockRejectedValueOnce(new Error('temporary sync failure'));
      let outcome: any;
      await act(async () => {
        outcome = action === 'purchase' ? await result.current.purchase('mock_monthly') : await result.current.restore();
      });
      expect(outcome).toEqual(expect.objectContaining({ isActive: false, storeActive: true, serverConfirmed: false }));
      expect(result.current.isActive).toBe(false);
      expect(result.current.activationPending).toBe(true);
      expect(result.current.processing).toBe(false);
    });

    it.each(['purchase', 'restore'])('rechecks a stale %s after the webhook won the race, with one store operation', async (action: string) => {
      const service = require('@/shared/subscription/store');
      const sync = require('@/shared/subscription/serverSync').syncSubscriptionFromServer;
      sync.mockResolvedValueOnce({ ok: true, tier: 'free', isActive: false, version: 1, changed: false });
      const { result } = renderSubscriptionHook();
      await waitFor(() => expect(result.current.loading).toBe(false));
      const active = { ok: true, tier: 'plus', isActive: true, version: 2, changed: false };
      sync.mockClear().mockResolvedValueOnce({ ...active, skipped: true, outcome: 'stale' })
        .mockResolvedValueOnce({ ...active, outcome: 'refreshed' });
      mockRefreshUser.mockResolvedValueOnce({ id: 'user-1', app_metadata: { tier: 'plus', subscription_version: 2 } });

      await act(async () => {
        const outcome = action === 'purchase' ? await result.current.purchase('mock_monthly') : await result.current.restore();
        expect(outcome).toMatchObject({ serverConfirmed: true, isActive: true, tier: 'plus' });
      });

      expect(sync.mock.calls).toEqual([[action], ['manual_refresh']]);
      expect(result.current.activationPending).toBe(false);
      expect(service.purchaseSubscriptionPackage).toHaveBeenCalledTimes(action === 'purchase' ? 1 : 0);
      expect(service.restoreSubscriptionPurchases).toHaveBeenCalledTimes(action === 'restore' ? 1 : 0);
    });

    it('never grants Plus from a stale report when rechecking does not confirm the paid receipt', async () => {
      const sync = require('@/shared/subscription/serverSync').syncSubscriptionFromServer;
      const free = { ok: true, tier: 'free', isActive: false, version: 1, changed: false };
      sync.mockResolvedValueOnce(free);
      const { result } = renderSubscriptionHook();
      await waitFor(() => expect(result.current.loading).toBe(false));
      sync.mockClear().mockResolvedValueOnce({ ...free, tier: 'plus', isActive: true, skipped: true, outcome: 'stale' })
        .mockResolvedValueOnce({ ...free, outcome: 'stale' });

      await act(async () => {
        const outcome = await result.current.purchase('mock_monthly');
        expect(outcome).toMatchObject({ serverConfirmed: false, isActive: false, storeActive: true });
      });

      expect(sync).toHaveBeenCalledTimes(2);
      expect(result.current.activationPending).toBe(true);
      expect(result.current.isActive).toBe(false);
    });

    it('confirms a paid purchase by itself once the server answers, without the user retrying', async () => {
      const { ACTIVATION_RETRY_DELAYS_MS } = require('../internal/useSubscriptionInternal');
      const { result } = renderSubscriptionHook();
      await act(async () => {});
      const service = require('@/shared/subscription/store');
      const { syncSubscriptionFromServer } = require('@/shared/subscription/serverSync');

      // The retry timer starts when the purchase is left pending, so the clock is faked first.
      jest.useFakeTimers();
      try {
        syncSubscriptionFromServer.mockRejectedValueOnce(new Error('temporary sync failure'));
        await act(async () => {
          await result.current.purchase('mock_monthly');
        });
        expect(result.current.activationPending).toBe(true);
        expect(result.current.isActive).toBe(false);

        service.refreshSubscriptionStatus.mockResolvedValue({ tier: 'plus', isActive: true });
        // The first automatic attempt fails as well, silently; the second one reaches the server.
        syncSubscriptionFromServer.mockRejectedValueOnce(new Error('still offline'));
        await act(async () => {
          await jest.advanceTimersByTimeAsync(ACTIVATION_RETRY_DELAYS_MS[0]);
        });
        expect(service.refreshSubscriptionStatus).toHaveBeenCalledTimes(1);
        expect(result.current.activationPending).toBe(true);
        expect(result.current.error).toBeNull();

        syncSubscriptionFromServer.mockResolvedValueOnce({ ok: true, tier: 'plus', isActive: true, changed: true });
        await act(async () => {
          await jest.advanceTimersByTimeAsync(ACTIVATION_RETRY_DELAYS_MS[1]);
        });
        expect(result.current.activationPending).toBe(false);
        expect(result.current.isActive).toBe(true);
      } finally {
        jest.useRealTimers();
      }
    });

    it.each(['purchase', 'restore'])('marks %s as confirmed only after the server responds', async (action: string) => {
      const { result } = renderSubscriptionHook();
      await act(async () => {});
      const { syncSubscriptionFromServer } = require('@/shared/subscription/serverSync');
      let finish!: (value: any) => void;
      syncSubscriptionFromServer.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
      let operation!: Promise<any>;
      let completed = false;
      await act(async () => {
        operation = action === 'purchase' ? result.current.purchase('mock_monthly') : result.current.restore();
        void operation.then(() => { completed = true; });
      });
      expect(completed).toBe(false);
      expect(result.current.processing).toBe(true);
      let outcome: any;
      await act(async () => {
        finish({ ok: true, tier: 'plus', isActive: true, version: 1, changed: true });
        outcome = await operation;
      });
      expect(outcome).toEqual(expect.objectContaining({ tier: 'plus', isActive: true, serverConfirmed: true }));
    });

    it('given authenticated user when purchasing fails then sets error and throws', async () => {
      const { purchaseSubscriptionPackage } = require('@/shared/subscription/store');
      jest.mocked(purchaseSubscriptionPackage).mockRejectedValue(new Error('Purchase failed'));
      
      const { result } = renderSubscriptionHook();

      // When/Then
      await act(async () => {
        await expect(result.current.purchase('mock_monthly')).rejects.toThrow('Purchase failed');
      });

      expect(result.current.processing).toBe(false);
      expect(result.current.error?.message).toBe('Purchase failed');
    });

    it('given authenticated user when purchasing with initialization error then formats error message', async () => {
      const { purchaseSubscriptionPackage } = require('@/shared/subscription/store');
      jest.mocked(purchaseSubscriptionPackage).mockRejectedValue(new Error('Purchases not initialized'));
      
      const { result } = renderSubscriptionHook();

      await act(async () => {
        await result.current.purchase('mock_monthly').catch(() => {});
      });

      expect(result.current.error?.message).toBe('subscription.error.not_initialized');
    });
  });

  describe('restore functionality', () => {
    it.each(['empty', 'paid'] as const)('uses the receipt to decide whether to block purchases after %s restore if the server is unavailable', async (receipt: 'empty' | 'paid') => {
      const free: SubscriptionStatus = { tier: 'free', isActive: false };
      const plus: SubscriptionStatus = { tier: 'plus', isActive: true };
      const receiptActive = receipt === 'paid';
      const { restoreSubscriptionPurchases, purchaseSubscriptionPackage } = require('@/shared/subscription/store');
      const { syncSubscriptionFromServer } = require('@/shared/subscription/serverSync');
      syncSubscriptionFromServer.mockResolvedValueOnce({ ok: true, ...free, version: 1, changed: false });
      const { result } = renderSubscriptionHook();
      await waitFor(() => expect(result.current.loading).toBe(false));
      mockSetUserTierLocally.mockClear();
      restoreSubscriptionPurchases.mockResolvedValueOnce(receiptActive ? plus : free);
      syncSubscriptionFromServer.mockRejectedValueOnce(new Error('Backend unavailable'));

      await act(async () => {
        await expect(result.current.restore()).resolves.toMatchObject({ ...free, storeActive: receiptActive, serverConfirmed: false });
      });
      expect(result.current.status).toMatchObject(free);
      expect(result.current.activationPending).toBe(receiptActive);
      expect(mockSetUserTierLocally).not.toHaveBeenCalled();

      await act(async () => {
        if (receiptActive) {
          await expect(result.current.purchase('mock_monthly')).rejects.toThrow('subscription_operation_pending');
        } else {
          syncSubscriptionFromServer.mockResolvedValueOnce({ ok: true, ...plus, version: 1, changed: true });
          await expect(result.current.purchase('mock_monthly')).resolves.toMatchObject({ ...plus, serverConfirmed: true });
        }
      });
      expect(purchaseSubscriptionPackage).toHaveBeenCalledTimes(receiptActive ? 0 : 1);
    });

    it('given authenticated user when restoring successfully then updates subscription', async () => {
      const { restoreSubscriptionPurchases } = require('@/shared/subscription/store');
      const { result } = renderSubscriptionHook();
      await act(async () => {});

      await act(async () => {
        await result.current.restore();
      });

      expect(result.current.isActive).toBe(true);
      expect(result.current.processing).toBe(false);
      expect(restoreSubscriptionPurchases).toHaveBeenCalledTimes(1);
      expect(mockSetUserTierLocally).toHaveBeenCalledWith(expect.objectContaining({ tier: 'plus' }), { userId: 'user-1', generation: mockGeneration });
    });

    it('given backend sync succeeds when restoring then logs convergence completion', async () => {
      const consoleLogSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
      const { result } = renderSubscriptionHook();
      await act(async () => {});

      try {
        await act(async () => {
          await result.current.restore();
        });

        expect(consoleLogSpy).toHaveBeenCalledWith(
          '[useSubscription] Subscription convergence completed',
          expect.objectContaining({
            userId: 'user-1',
            source: 'restore',
            syncedTier: 'plus',
            isActive: true,
            version: 1,
            changed: true,
          })
        );
      } finally {
        consoleLogSpy.mockRestore();
      }
    });

    it('given authenticated user when restoring fails then sets error and throws', async () => {
      const { restoreSubscriptionPurchases } = require('@/shared/subscription/store');
      jest.mocked(restoreSubscriptionPurchases).mockRejectedValue(new Error('Restore failed'));
      
      const { result } = renderSubscriptionHook();

      // When/Then
      await act(async () => {
        await expect(result.current.restore()).rejects.toThrow('Restore failed');
      });

      expect(result.current.processing).toBe(false);
      expect(result.current.error?.message).toBe('Restore failed');
    });

    it('keeps the secondary account free when RevenueCat rejects a receipt owned by another account', async () => {
      const { restoreSubscriptionPurchases } = require('@/shared/subscription/store');
      const { syncSubscriptionFromServer } = require('@/shared/subscription/serverSync');
      const receiptAlreadyInUseError = Object.assign(
        new Error('Receipt already in use by another App User ID'),
        { code: 'RECEIPT_ALREADY_IN_USE' }
      );
      jest.mocked(restoreSubscriptionPurchases).mockRejectedValue(receiptAlreadyInUseError);
      mockCurrentUser = {
        id: 'free-user-2',
        app_metadata: { tier: 'free', subscription_version: 1 },
        user_metadata: {},
      };

      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      const { result } = renderSubscriptionHook();
      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });
      jest.mocked(syncSubscriptionFromServer).mockClear();
      mockSetUserTierLocally.mockClear();

      try {
        await act(async () => {
          await expect(result.current.restore()).rejects.toBe(receiptAlreadyInUseError);
        });

        expect(result.current.status).toMatchObject({ tier: 'free', isActive: false });
        expect(result.current.isActive).toBe(false);
        expect(result.current.error?.message).toBe('subscription.error.receipt_already_in_use');
        expect(restoreSubscriptionPurchases).toHaveBeenCalledTimes(1);
        expect(syncSubscriptionFromServer).not.toHaveBeenCalled();
        expect(mockSetUserTierLocally).not.toHaveBeenCalledWith(
          expect.objectContaining({ tier: 'plus' }), expect.anything()
        );
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('given authenticated user when restoring with initialization error then formats error message', async () => {
      const { restoreSubscriptionPurchases } = require('@/shared/subscription/store');
      jest.mocked(restoreSubscriptionPurchases).mockRejectedValue(new Error('Purchases not initialized'));
      
      const { result } = renderSubscriptionHook();

      await act(async () => {
        await result.current.restore().catch(() => {});
      });

      expect(result.current.error?.message).toBe('subscription.error.not_initialized');
    });
  });

  describe('refresh and cancellation flows', () => {
    it.each([false, true])('discards a refresh from an older session (same account returns: %s)', async (returnToSame: boolean) => {
      const { result, rerender } = renderSubscriptionHook();
      await waitFor(() => expect(result.current.loading).toBe(false));
      const sync = jest.mocked(require('@/shared/subscription/serverSync').syncSubscriptionFromServer);
      let finish!: (value: SubscriptionSyncResponse) => void;
      sync.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
      let obsolete!: Promise<unknown>;
      await act(async () => { obsolete = result.current.refreshSubscription().catch((error: unknown) => error); });
      const firstUser = mockCurrentUser;
      mockCurrentUser = { ...firstUser, id: 'user-2' };
      mockGeneration++;
      rerender();
      if (returnToSame) {
        mockCurrentUser = firstUser;
        mockGeneration++;
        rerender();
      }
      await waitFor(() => expect(result.current.loading).toBe(false));
      mockSetUserTierLocally.mockClear();
      await act(async () => {
        finish({ ok: true, tier: 'plus', isActive: true, version: 1, changed: true });
        expect(await obsolete).toMatchObject({ message: 'subscription_session_changed' });
      });
      expect(result.current.status?.tier).toBe('free');
      expect(result.current.error).toBeNull();
      expect(result.current.refreshing).toBe(false);
      expect(mockSetUserTierLocally).not.toHaveBeenCalled();
    });

    it.each(['plus', 'free'] as const)('keeps the last confirmed right through unknown and settles confirmed %s on retry', async (tier: 'plus' | 'free') => {
      const plus = { tier: 'plus', isActive: true } as const;
      const free = { tier: 'free', isActive: false } as const;
      const prior = tier === 'free' ? plus : free;
      mockCurrentUser = { ...mockCurrentUser, app_metadata: { tier: prior.tier, subscription_version: 1 } };
      const service = require('@/shared/subscription/store');
      service.initializeSubscription.mockResolvedValue(prior);
      const sync = jest.mocked(require('@/shared/subscription/serverSync').syncSubscriptionFromServer);
      const { result } = renderSubscriptionHook();
      await waitFor(() => expect(result.current.status).toMatchObject(prior));
      const unknown = { ok: true, ...free, version: 1, changed: false, outcome: 'unknown_entitlement' };
      sync.mockResolvedValueOnce(unknown);
      await act(async () => {
        await expect(result.current.restore()).resolves.toMatchObject({ storeActive: true, serverConfirmed: false });
      });
      expect(result.current.status).toMatchObject(prior);
      expect(result.current.activationPending).toBe(true);
      service.refreshSubscriptionStatus.mockResolvedValue(tier === 'plus' ? plus : free);
      sync.mockResolvedValueOnce({ ok: true, ...(tier === 'plus' ? plus : free), version: 1, changed: true });
      await act(async () => {
        await expect(result.current.refreshSubscription()).resolves.toMatchObject({ tier, serverConfirmed: true });
      });
      expect(result.current.status?.tier).toBe(tier);
      expect(result.current.activationPending).toBe(false);
      expect(service.restoreSubscriptionPurchases).toHaveBeenCalledTimes(1);
      expect(service.purchaseSubscriptionPackage).not.toHaveBeenCalled();
    });

    it('refreshes subscription status from RevenueCat', async () => {
      const { refreshSubscriptionStatus } = require('@/shared/subscription/store');
      jest.mocked(refreshSubscriptionStatus).mockResolvedValueOnce({ tier: 'plus', isActive: true } as any);

      const { result } = renderSubscriptionHook();
      await act(async () => {});

      await act(async () => {
        await result.current.refreshSubscription();
      });

      expect(refreshSubscriptionStatus).toHaveBeenCalled();
      expect(result.current.status?.tier).toBe('plus');
      expect(result.current.refreshing).toBe(false);
    });

    it('does not set error state when purchase is cancelled', async () => {
      const { purchaseSubscriptionPackage } = require('@/shared/subscription/store');
      jest.mocked(purchaseSubscriptionPackage).mockRejectedValueOnce({ userCancelled: true, message: 'cancelled' });

      const { result } = renderSubscriptionHook();

      await act(async () => {
        await expect(result.current.purchase('mock_monthly')).rejects.toBeDefined();
      });

      await waitFor(() => {
        expect(result.current.error).toBeNull();
      });
    });

    it('refreshes status when entitlement is expired', async () => {
      const { initializeSubscription } = require('@/shared/subscription/store');
      const expired = { tier: 'plus', isActive: true, expiryDate: '2020-01-01T00:00:00Z' };
      // The store first answers with a Plus status whose term is over, then with the refreshed one.
      jest.mocked(initializeSubscription)
        .mockResolvedValueOnce(expired as any)
        .mockResolvedValue({ tier: 'free', isActive: false } as any);
      mockIsEntitlementExpired.mockImplementation((date: unknown) => date === expired.expiryDate);
      // The account is Plus on the server, so the store's dated status reaches the hook.
      mockCurrentUser = { id: 'user-1', app_metadata: { subscription_version: 1, tier: 'plus' }, user_metadata: {} };

      const { result } = renderSubscriptionHook();

      await waitFor(() => {
        expect(initializeSubscription).toHaveBeenCalledTimes(2);
      });
      expect(mockIsEntitlementExpired).toHaveBeenCalledWith(expired.expiryDate);
      await waitFor(() => {
        expect(result.current.status).toEqual({ tier: 'free', isActive: false });
      });
    });
  });

  describe('error handling and formatting', () => {
    it('given unknown error when formatting then returns generic error message', async () => {
      const { purchaseSubscriptionPackage } = require('@/shared/subscription/store');
      // Not an Error, so it carries no message the hook could recognise or pass through.
      jest.mocked(purchaseSubscriptionPackage).mockRejectedValueOnce({ code: 'UNEXPECTED_STORE_FAILURE' });

      const { result } = renderSubscriptionHook();

      await act(async () => {
        await result.current.purchase('mock_monthly').catch(() => {});
      });

      expect(result.current.error?.message).toBe('subscription.error.unknown');
      expect(result.current.processing).toBe(false);
    });
  });

  // Dreamer invalidates its dream quotas from here; Lucid passes nothing.
  it('tells the host app once the server has confirmed access', async () => {
    const onAccessConfirmed = jest.fn();
    const hostWrapper = ({ children }: PropsWithChildren) => (
      <SubscriptionProvider onAccessConfirmed={onAccessConfirmed}>{children}</SubscriptionProvider>
    );

    const { result } = renderHook(() => useSubscription(), { wrapper: hostWrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => { await result.current.refreshSubscription(); });

    await waitFor(() => expect(onAccessConfirmed).toHaveBeenCalledWith(expect.objectContaining({ id: 'user-1' })));
  });
});
