import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as Network from 'expo-network';
import { Platform } from 'react-native';

import {
  flushProductAnalytics,
  initializeProductAnalytics,
  resetProductAnalyticsForTesting,
  setProductAnalyticsCohort,
  setProductAnalyticsEnabled,
  trackProductAnalyticsCohort,
} from '@/shared/analytics/productAnalytics';
import { dreamSaveCohort } from '@/apps/dreamer/core/lib/dreamSaveMilestone';
import { canDeliverProductAnalytics, fetchProductAnalyticsJSON } from '@/shared/analytics/guestSession';

// Dreamer's dream-save cohort run through the shared product analytics module
// (moved from shared/analytics/__tests__/productAnalytics.test.ts, same setup).
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'fr' }],
}));

jest.mock('expo-network', () => ({
  NetworkStateType: { NONE: 'NONE', WIFI: 'WIFI' },
  getNetworkStateAsync: jest.fn(),
  addNetworkStateListener: jest.fn(() => ({ remove: jest.fn() })),
}));

jest.mock('@/shared/analytics/guestSession', () => ({
  fetchProductAnalyticsJSON: jest.fn(),
  resetProductAnalyticsGuestSessionForTesting: jest.fn(async () => undefined),
  canDeliverProductAnalytics: jest.fn(async () => true),
}));

jest.mock('@/shared/network/config', () => ({
  getApiBaseUrl: () => 'https://example.test/api',
}));

const mockFetch = jest.mocked(fetchProductAnalyticsJSON);
const mockCanDeliver = jest.mocked(canDeliverProductAnalytics);
const mockNetworkState = jest.mocked(Network.getNetworkStateAsync);
// Dreamer's cohort, as its root layout registers it and its capture save passes it.
const trackDreamSaveMilestone = (isFirstDream: boolean) => trackProductAnalyticsCohort(dreamSaveCohort, isFirstDream);
const COHORT_KEY = 'product-analytics-dream-save-cohort-v1';

describe('first-party product analytics', () => {
  const originalPlatform = Platform.OS;
  const originalFlag = process.env.EXPO_PUBLIC_PRODUCT_ANALYTICS_ENABLED;
  let uuidCounter = 0;

  beforeEach(async () => {
    await AsyncStorage.clear();
    await resetProductAnalyticsForTesting();
    setProductAnalyticsCohort(dreamSaveCohort);
    await AsyncStorage.setItem('product-analytics-preference-v1', 'enabled');
    Platform.OS = 'android';
    process.env.EXPO_PUBLIC_PRODUCT_ANALYTICS_ENABLED = 'true';
    uuidCounter = 0;
    jest.mocked(Crypto.randomUUID).mockImplementation(
      () => `00000000-0000-4000-8000-${String(++uuidCounter).padStart(12, '0')}`
    );
    mockNetworkState.mockResolvedValue({
      isConnected: false,
      isInternetReachable: false,
      type: Network.NetworkStateType.NONE,
    });
    mockFetch.mockReset();
    mockCanDeliver.mockReset().mockResolvedValue(true);
  });

  afterEach(async () => {
    await resetProductAnalyticsForTesting();
    jest.restoreAllMocks();
    Platform.OS = originalPlatform;
    if (originalFlag === undefined) delete process.env.EXPO_PUBLIC_PRODUCT_ANALYTICS_ENABLED;
    else process.env.EXPO_PUBLIC_PRODUCT_ANALYTICS_ENABLED = originalFlag;
  });

  it('does not record milestones without opt-in or in an explicitly marked QA build', async () => {
    await AsyncStorage.removeItem('product-analytics-preference-v1');
    await trackDreamSaveMilestone(true);
    expect(await AsyncStorage.getItem('product-analytics-dream-save-cohort-v1')).toBeNull();
    await AsyncStorage.setItem('product-analytics-preference-v1', 'enabled');
    await resetProductAnalyticsForTesting();
    const originalQa = process.env.EXPO_PUBLIC_PRODUCT_ANALYTICS_QA;
    process.env.EXPO_PUBLIC_PRODUCT_ANALYTICS_QA = 'true';
    try {
      await trackDreamSaveMilestone(true);
      expect(await AsyncStorage.getItem('product-analytics-queue-v1')).toBeNull();
    } finally {
      if (originalQa === undefined) delete process.env.EXPO_PUBLIC_PRODUCT_ANALYTICS_QA;
      else process.env.EXPO_PUBLIC_PRODUCT_ANALYTICS_QA = originalQa;
    }
  });

  it('records one first save and one later-day return despite journey rotation', async () => {
    const first = Date.parse('2026-09-01T12:00:00Z');
    const clock = jest.spyOn(Date, 'now').mockReturnValue(first);
    await Promise.all([trackDreamSaveMilestone(true), trackDreamSaveMilestone(true)]);
    clock.mockReturnValue(first + 60_000);
    await trackDreamSaveMilestone(false); // Same-day saves do not count as returns.
    await AsyncStorage.removeItem('product-analytics-journey-v1');
    clock.mockReturnValue(first + 7 * 86400_000);
    await Promise.all([trackDreamSaveMilestone(false), trackDreamSaveMilestone(false)]);
    const queue = JSON.parse((await AsyncStorage.getItem('product-analytics-queue-v1')) ?? '[]');
    expect(queue.map((e: { properties: unknown }) => e.properties)).toEqual([
      { stage: 'first', cohort_day: Math.floor(first / 86400_000) },
      { stage: 'return_7d', cohort_day: Math.floor(first / 86400_000) },
    ]);
    expect(queue[0].journey_id).not.toBe(queue[1].journey_id);
    await setProductAnalyticsEnabled(false);
    expect(await AsyncStorage.getItem('product-analytics-dream-save-cohort-v1')).toBeNull();
  });

  it('does not enroll an existing journal as a first-save cohort', async () => {
    await trackDreamSaveMilestone(false);
    expect(await AsyncStorage.getItem('product-analytics-dream-save-cohort-v1')).toBeNull();
    expect(await AsyncStorage.getItem('product-analytics-queue-v1')).toBeNull();
  });

  it('queues consented web saves separately and does not send without authenticated delivery', async () => {
    Platform.OS = 'web';
    mockCanDeliver.mockResolvedValue(false);
    await trackDreamSaveMilestone(true);
    await flushProductAnalytics();
    const queue = JSON.parse((await AsyncStorage.getItem('product-analytics-queue-v1')) ?? '[]');
    expect(queue[0].platform).toBe('web');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('prunes a cohort state past its return window at start-up when the app registered the cohort', async () => {
    const first = Date.parse('2026-09-01T12:00:00Z');
    jest.spyOn(Date, 'now').mockReturnValue(first + 7 * 86400_000 + 1);
    await AsyncStorage.setItem(COHORT_KEY, JSON.stringify({ firstSavedAt: first, returned: false }));
    await initializeProductAnalytics();
    expect(await AsyncStorage.getItem(COHORT_KEY)).toBeNull();
  });

  it('keeps a cohort state inside its return window at start-up', async () => {
    const first = Date.parse('2026-09-01T12:00:00Z');
    jest.spyOn(Date, 'now').mockReturnValue(first + 7 * 86400_000);
    const stored = JSON.stringify({ firstSavedAt: first, returned: false });
    await AsyncStorage.setItem(COHORT_KEY, stored);
    await initializeProductAnalytics();
    expect(await AsyncStorage.getItem(COHORT_KEY)).toBe(stored);
  });

});
