/** @jest-environment jsdom */
import { act, renderHook } from '@testing-library/react';
import type { SubscriptionStatus } from '@/shared/subscription/types';
import { getSubscriptionStatus, refreshSubscriptionStatus } from '@/shared/subscription/store';
import { syncSubscriptionFromServer } from '@/shared/subscription/serverSync';
import { useQuota } from '@/apps/dreamer/features/quota/useQuota';
import { useSubscriptionExpiryTimer } from '@/shared/subscription/internal/useSubscriptionExpiryTimer';

// Dreamer's useQuota under the shared subscription expiry timer (moved from
// shared/subscription/internal/__tests__/useSubscriptionExpiryTimer.test.tsx, same mocks).
jest.mock('@/shared/subscription/store', () => ({ getSubscriptionStatus: jest.fn(), refreshSubscriptionStatus: jest.fn() }));
jest.mock('@/shared/subscription/serverSync', () => ({ syncSubscriptionFromServer: jest.fn() }));
jest.mock('@/shared/platform/env', () => ({ isMockModeEnabled: () => false }));
jest.mock('@/shared/auth/AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock('@/shared/subscription/useSubscription', () => ({ useSubscription: () => ({ status: mockStatus, loading: false }) }));
jest.mock('@/apps/dreamer/features/quota/service', () => ({ quotaService: {
  getQuotaStatus: jest.fn(async () => ({ tier: 'free', usage: {}, canAnalyze: false, canExplore: false })),
  invalidateAll: jest.fn(), subscribe: () => () => {},
} }));
jest.mock('@/shared/auth/guestSession', () => ({
  getGuestBootstrapState: () => ({ status: 'ready' }), subscribeGuestBootstrapState: () => () => {},
}));

const refresh = jest.mocked(refreshSubscriptionStatus);
const cached = jest.mocked(getSubscriptionStatus);
const sync = jest.mocked(syncSubscriptionFromServer);
const start = Date.parse('2026-10-19T00:00:00Z');
const hour = 60 * 60 * 1000;
const mockUser = { id: 'timer-quota', app_metadata: { tier: 'plus' } };
let mockStatus: SubscriptionStatus;
beforeEach(() => {
  jest.clearAllMocks(); jest.useFakeTimers(); jest.setSystemTime(start);
  mockStatus = { tier: 'plus', isActive: true, expiryDate: new Date(start + 60000).toISOString(), willRenew: false };
  refresh.mockResolvedValue({ tier: 'free', isActive: false });
  cached.mockResolvedValue(mockStatus);
  sync.mockRejectedValue(new Error('offline'));
});
afterEach(() => { jest.useRealTimers(); });

// Store/browser journeys cannot hold a cached entitlement unchanged while advancing
// a day and failing both subscription/backend refreshes without a real purchase.
it('keeps the expiry+1min refresh and ends local24h quota allowance even when RevenueCat stays cached offline', async () => {
  refresh.mockRejectedValue(new Error('RevenueCat offline'));
  const updates = jest.fn();
  const { result, unmount } = renderHook(() => {
    useSubscriptionExpiryTimer({ status: mockStatus, userId: mockUser.id, onStatusChange: updates });
    return useQuota();
  });
  await act(async () => { jest.advanceTimersByTime(120000 - 1); });
  expect(refresh).not.toHaveBeenCalled();
  await act(async () => { jest.advanceTimersByTime(1); });
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(updates).toHaveBeenLastCalledWith(mockStatus);
  expect(mockStatus.tier).toBe('plus');
  expect(result.current.tier).toBe('plus');
  await act(async () => { jest.advanceTimersByTime(24 * hour - 60000); });
  expect(result.current.tier).toBe('plus');
  await act(async () => { jest.advanceTimersByTime(1); });
  expect(result.current.tier).toBe('free');
  expect(result.current.canGenerateImageNow).toBe(false);
  expect(mockStatus.tier).toBe('plus');
  unmount();
});
