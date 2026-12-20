import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const {
  mockGetMockMode,
  mockSetMockMode,
  mockGetPlatformOS,
  mockSetPlatformOS,
  mockGetLucidTrainer,
  mockSetLucidTrainer,
  mockGetPublicEnv,
  mockSetPublicEnv,
  mockClearPublicEnv,
  mockService,
  mockRealService,
} = ((factory: any) => factory())(() => {
  let mockMode = false;
  let platformOS = 'ios';
  let lucidTrainer = false;
  const publicEnv = new Map<string, string>();

  const buildService = () => ({
    initialize: jest.fn(),
    isInitialized: jest.fn(),
    getStoreMode: jest.fn(() => 'test-mode'),
    getStatus: jest.fn(),
    refreshStatus: jest.fn(),
    loadOfferings: jest.fn(),
    purchasePackage: jest.fn(),
    restorePurchases: jest.fn(),
    syncPurchases: jest.fn(),
    addStatusUpdateListener: jest.fn(() => () => {}),
    logOutUser: jest.fn(),
  });

  return {
    mockGetMockMode: () => mockMode,
    mockSetMockMode: (value: boolean) => {
      mockMode = value;
    },
    mockGetPlatformOS: () => platformOS,
    mockSetPlatformOS: (value: string) => {
      platformOS = value;
    },
    mockGetLucidTrainer: () => lucidTrainer,
    mockSetLucidTrainer: (value: boolean) => {
      lucidTrainer = value;
    },
    mockGetPublicEnv: (key: string) => publicEnv.get(key),
    mockSetPublicEnv: (key: string, value: string) => publicEnv.set(key, value),
    mockClearPublicEnv: () => publicEnv.clear(),
    mockService: buildService(),
    mockRealService: buildService(),
  };
});

jest.mock('@/shared/platform/env', () => ({
  getExpoPublicEnvValue: (key: string) => mockGetPublicEnv(key),
  isMockModeEnabled: () => mockGetMockMode(),
}));

jest.mock('@/shared/platform/appVariant', () => ({
  get isLucidTrainer() {
    return mockGetLucidTrainer();
  },
}));

jest.mock('react-native', () => ({
  Platform: {
    get OS() {
      return mockGetPlatformOS();
    },
    select: (spec: Record<string, unknown>) => (spec as any)[mockGetPlatformOS()] ?? spec.default,
  },
}));

jest.mock('../mock', () => mockService);
jest.mock('../real', () => mockRealService);

describe('subscriptionService', () => {
  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    mockSetMockMode(false);
    mockSetPlatformOS('ios');
    mockSetLucidTrainer(false);
    mockClearPublicEnv();
    mockService.refreshStatus = jest.fn();
    mockRealService.refreshStatus = jest.fn();
    mockService.syncPurchases = jest.fn();
    mockRealService.syncPurchases = jest.fn();
    mockService.addStatusUpdateListener = jest.fn(() => () => {});
    mockRealService.addStatusUpdateListener = jest.fn(() => () => {});
  });

  it('given mock mode__when initializing subscription__then uses mock implementation', async () => {
    mockSetMockMode(true);

    const service = require('@/shared/subscription/store');
    await service.initializeSubscription();

    expect(mockService.initialize).toHaveBeenCalled();
    expect(mockRealService.initialize).not.toHaveBeenCalled();
  });

  it('given web without key__when loading service__then uses mock implementation', async () => {
    mockSetMockMode(false);
    mockSetPlatformOS('web');

    const service = require('@/shared/subscription/store');
    expect(service.isMockSubscriptionService).toBe(true);
    await service.getSubscriptionStatus();

    expect(mockService.getStatus).toHaveBeenCalled();
    expect(mockRealService.getStatus).not.toHaveBeenCalled();
  });

  it('given a release web build without key__when loading service__then sells nothing', async () => {
    mockSetMockMode(false);
    mockSetPlatformOS('web');
    const globals = globalThis as { __DEV__?: boolean };
    const previousDev = globals.__DEV__;
    globals.__DEV__ = false;
    try {
      const service = require('@/shared/subscription/store');
      // The tier the server holds can still be read through the fallback...
      expect(service.isMockSubscriptionService).toBe(true);
      expect(service.isSubscriptionStoreUnavailable).toBe(true);
      // ...but the simulated store, whose purchases need no payment, is never reached.
      await expect(service.loadSubscriptionPackages()).resolves.toEqual([]);
      await expect(service.purchaseSubscriptionPackage('mock_annual')).rejects.toThrow('ITEM_UNAVAILABLE');
      await expect(service.restoreSubscriptionPurchases()).rejects.toThrow('ITEM_UNAVAILABLE');
      expect(mockService.loadOfferings).not.toHaveBeenCalled();
      expect(mockService.purchasePackage).not.toHaveBeenCalled();
      expect(mockService.restorePurchases).not.toHaveBeenCalled();
    } finally {
      globals.__DEV__ = previousDev;
    }
  });

  it('given the mock profile or a development build__when loading service__then keeps the simulated store', () => {
    const { isSubscriptionStoreUnavailableFor } = require('@/shared/subscription/store');
    const webRelease = {
      isMockMode: false, isDev: false, isLucidTrainer: false, platform: 'web',
      hasWebKey: false, hasAndroidKey: false, hasIosKey: false,
    };
    expect(isSubscriptionStoreUnavailableFor(webRelease)).toBe(true);
    expect(isSubscriptionStoreUnavailableFor({ ...webRelease, isMockMode: true })).toBe(false);
    expect(isSubscriptionStoreUnavailableFor({ ...webRelease, isDev: true })).toBe(false);
    expect(isSubscriptionStoreUnavailableFor({ ...webRelease, hasWebKey: true })).toBe(false);
  });

  it('given web with key__when loading service__then uses real implementation', async () => {
    mockSetMockMode(false);
    mockSetPlatformOS('web');
    mockSetPublicEnv('EXPO_PUBLIC_REVENUECAT_WEB_KEY', 'rc-web-key');

    const service = require('@/shared/subscription/store');
    expect(service.isMockSubscriptionService).toBe(false);
    await service.getSubscriptionStatus();

    expect(mockRealService.getStatus).toHaveBeenCalled();
    expect(mockService.getStatus).not.toHaveBeenCalled();
  });

  it('given ios dev without explicit key__when loading service__then uses mock implementation', async () => {
    mockSetMockMode(false);
    mockSetPlatformOS('ios');

    const service = require('@/shared/subscription/store');
    expect(service.isMockSubscriptionService).toBe(true);
    await service.getSubscriptionStatus();

    expect(mockService.getStatus).toHaveBeenCalled();
    expect(mockRealService.getStatus).not.toHaveBeenCalled();
  });

  it('never sells a local-only plan to an iOS client with real quotas and no store key', async () => {
    const service = require('@/shared/subscription/store');
    expect(service.isSubscriptionStoreUnavailable).toBe(true);
    await expect(service.loadSubscriptionPackages()).resolves.toEqual([]);
    await expect(service.purchaseSubscriptionPackage('mock_monthly')).rejects.toThrow('ITEM_UNAVAILABLE');
    await expect(service.restoreSubscriptionPurchases()).rejects.toThrow('ITEM_UNAVAILABLE');
    expect(mockService.purchasePackage).not.toHaveBeenCalled();
    expect(mockService.restorePurchases).not.toHaveBeenCalled();
  });

  it('keeps simulated purchases in the fully mocked iOS profile', async () => {
    mockSetMockMode(true);
    const service = require('@/shared/subscription/store');
    await service.purchaseSubscriptionPackage('mock_monthly');
    expect(mockService.purchasePackage).toHaveBeenCalled();
    expect(mockRealService.purchasePackage).not.toHaveBeenCalled();
  });

  it('given ios dev with explicit key__when loading service__then uses real implementation', async () => {
    mockSetMockMode(false);
    mockSetPlatformOS('ios');
    mockSetPublicEnv('EXPO_PUBLIC_REVENUECAT_IOS_KEY', 'test_ios_key');

    const service = require('@/shared/subscription/store');
    await service.getSubscriptionStatus();

    expect(mockRealService.getStatus).toHaveBeenCalled();
    expect(mockService.getStatus).not.toHaveBeenCalled();
  });

  it('exposes the store mode from the selected implementation', () => {
    mockSetMockMode(false);
    mockSetPlatformOS('android');
    mockSetPublicEnv('EXPO_PUBLIC_REVENUECAT_ANDROID_KEY', 'test_android_key');

    const service = require('@/shared/subscription/store');

    expect(service.getSubscriptionStoreMode()).toBe('test-mode');
    expect(mockRealService.getStoreMode).toHaveBeenCalledTimes(1);
  });

  it('given android dev without explicit key__when loading service__then uses mock implementation', async () => {
    mockSetMockMode(false);
    mockSetPlatformOS('android');

    const service = require('@/shared/subscription/store');
    await service.getSubscriptionStatus();

    expect(mockService.getStatus).toHaveBeenCalled();
    expect(mockRealService.getStatus).not.toHaveBeenCalled();
  });

  it('given android dev with explicit key__when loading service__then uses real implementation', async () => {
    mockSetMockMode(false);
    mockSetPlatformOS('android');
    mockSetPublicEnv('EXPO_PUBLIC_REVENUECAT_ANDROID_KEY', 'test_android_key');

    const service = require('@/shared/subscription/store');
    await service.getSubscriptionStatus();

    expect(mockRealService.getStatus).toHaveBeenCalled();
    expect(mockService.getStatus).not.toHaveBeenCalled();
  });

  it('given missing refreshStatus__when refreshing__then falls back to getStatus', async () => {
    mockSetMockMode(false);
    mockSetPlatformOS('ios');
    mockSetPublicEnv('EXPO_PUBLIC_REVENUECAT_IOS_KEY', 'test_ios_key');
    mockRealService.refreshStatus = undefined as unknown as typeof mockRealService.refreshStatus;

    const service = require('@/shared/subscription/store');
    await service.refreshSubscriptionStatus();

    expect(mockRealService.getStatus).toHaveBeenCalled();
  });

  it('given mock mode__when logging out subscription user__then uses mock implementation', async () => {
    mockSetMockMode(true);

    const service = require('@/shared/subscription/store');
    await service.logOutSubscriptionUser();

    expect(mockService.logOutUser).toHaveBeenCalled();
    expect(mockRealService.logOutUser).not.toHaveBeenCalled();
  });

  it('given Lucid companion without a dedicated key__when loading service__then uses real implementation', async () => {
    mockSetMockMode(false);
    mockSetLucidTrainer(true);
    mockSetPlatformOS('ios');

    const service = require('@/shared/subscription/store');
    await service.getSubscriptionStatus();

    expect(mockRealService.getStatus).toHaveBeenCalled();
    expect(mockService.getStatus).not.toHaveBeenCalled();
  });

  it('given Lucid companion on web without a dedicated key__when loading service__then uses real implementation', async () => {
    mockSetMockMode(false);
    mockSetLucidTrainer(true);
    mockSetPlatformOS('web');

    const service = require('@/shared/subscription/store');
    await service.getSubscriptionStatus();

    expect(mockRealService.getStatus).toHaveBeenCalled();
    expect(mockService.getStatus).not.toHaveBeenCalled();
  });

  it('given explicit mock mode on Lucid companion__when loading service__then uses mock implementation', async () => {
    mockSetMockMode(true);
    mockSetLucidTrainer(true);
    mockSetPlatformOS('android');

    const service = require('@/shared/subscription/store');
    await service.getSubscriptionStatus();

    expect(mockService.getStatus).toHaveBeenCalled();
    expect(mockRealService.getStatus).not.toHaveBeenCalled();
  });

  it('selects mock only for explicit mock mode or Noctalia fallback, never for a keyless Lucid companion', () => {
    const { shouldUseMockSubscriptionService } = require('@/shared/subscription/store');
    const noctaliaIosDev = {
      isMockMode: false,
      isDev: true,
      isLucidTrainer: false,
      platform: 'ios',
      hasWebKey: false,
      hasAndroidKey: false,
      hasIosKey: false,
    };

    expect(shouldUseMockSubscriptionService(noctaliaIosDev)).toBe(true);
    expect(
      shouldUseMockSubscriptionService({
        ...noctaliaIosDev,
        isLucidTrainer: true,
      })
    ).toBe(false);
    expect(
      shouldUseMockSubscriptionService({
        ...noctaliaIosDev,
        isLucidTrainer: true,
        platform: 'web',
      })
    ).toBe(false);
    expect(
      shouldUseMockSubscriptionService({
        ...noctaliaIosDev,
        isLucidTrainer: true,
        isMockMode: true,
      })
    ).toBe(true);
    expect(
      shouldUseMockSubscriptionService({
        ...noctaliaIosDev,
        isDev: false,
      })
    ).toBe(false);
  });
});
