import AsyncStorage from '@react-native-async-storage/async-storage';
import * as StoreReview from 'expo-store-review';
import { openBrowserAsync } from 'expo-web-browser';
import { Linking, Platform } from 'react-native';
import { isMockModeEnabled } from '@/shared/platform/env';
import {
  canOpenStoreReviewPage,
  markStoreReviewPaywallSeen,
  openStoreReviewPage,
  recordStoreReviewAnalysisRead,
  requestStoreReviewIfDue,
} from '@/apps/dreamer/core/lib/storeReview';

jest.mock('@/shared/platform/env', () => ({ isMockModeEnabled: jest.fn(() => false) }));
// Changing Platform.OS alone does not make Jest pick the Android file.
jest.mock('../openStoreLink', () => jest.requireActual('../openStoreLink.android'));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(async () => ({ type: 'opened' })) }));
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-store-review', () => ({
  isAvailableAsync: jest.fn(async () => true),
  requestReview: jest.fn(async () => undefined),
}));

// The native sheet cannot be observed by an E2E journey, so these cases pin the
// pacing that keeps the app from asking too early, too often or after the paywall.
const DAY_MS = 24 * 60 * 60 * 1000;
const START = Date.UTC(2026, 9, 1, 9);

beforeEach(() => jest.clearAllMocks());

async function readAnalyses(count: number) {
  for (let i = 0; i < count; i += 1) await recordStoreReviewAnalysisRead();
}

describe('store review pacing', () => {
  let now = START;

  beforeEach(async () => {
    now = START;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    await AsyncStorage.clear();
    jest.mocked(StoreReview.requestReview).mockClear();
    markStoreReviewPaywallSeen(START - 365 * DAY_MS);
  });

  afterEach(() => jest.restoreAllMocks());

  it('waits for the third analysis read and two days after first use', async () => {
    await readAnalyses(2);
    now = START + 3 * DAY_MS;
    await expect(requestStoreReviewIfDue({ kind: 'analysis_read' })).resolves.toBe(false);

    now = START;
    await readAnalyses(1);
    await expect(requestStoreReviewIfDue({ kind: 'analysis_read' })).resolves.toBe(false);

    now = START + 2 * DAY_MS;
    await expect(requestStoreReviewIfDue({ kind: 'analysis_read' })).resolves.toBe(true);
    expect(StoreReview.requestReview).toHaveBeenCalledTimes(1);
  });

  it('asks at most once every 30 days, even when the store request fails', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    jest.mocked(StoreReview.requestReview).mockRejectedValueOnce(new Error('no activity'));
    await readAnalyses(3);
    now = START + 3 * DAY_MS;
    await expect(requestStoreReviewIfDue({ kind: 'analysis_read' })).resolves.toBe(true);

    now += 29 * DAY_MS;
    await expect(requestStoreReviewIfDue({ kind: 'weekly_recap', dreamCount: 6 })).resolves.toBe(false);

    now += DAY_MS;
    await expect(requestStoreReviewIfDue({ kind: 'weekly_recap', dreamCount: 6 })).resolves.toBe(true);
    expect(StoreReview.requestReview).toHaveBeenCalledTimes(2);
  });

  it('needs three dreams in the weekly recap', async () => {
    await recordStoreReviewAnalysisRead();
    now = START + 3 * DAY_MS;
    await expect(requestStoreReviewIfDue({ kind: 'weekly_recap', dreamCount: 2 })).resolves.toBe(false);
    await expect(requestStoreReviewIfDue({ kind: 'weekly_recap', dreamCount: 3 })).resolves.toBe(true);
  });

  it('lets Android journal readers reach the native prompt without buying an analysis', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const visit = { kind: 'journal_read', nights: 3, readAnalysis: false } as const;
    await expect(requestStoreReviewIfDue(visit)).resolves.toBe(false);
    now += 2 * DAY_MS;
    await expect(requestStoreReviewIfDue({ ...visit, nights: 2 })).resolves.toBe(false);
    jest.mocked(isMockModeEnabled).mockReturnValueOnce(true);
    await expect(requestStoreReviewIfDue(visit)).resolves.toBe(false);
    jest.replaceProperty(Platform, 'OS', 'ios');
    await expect(requestStoreReviewIfDue(visit)).resolves.toBe(false);
    jest.replaceProperty(Platform, 'OS', 'android');
    markStoreReviewPaywallSeen(now);
    await expect(requestStoreReviewIfDue(visit)).resolves.toBe(false);
    now += 10 * 60 * 1000;
    await expect(requestStoreReviewIfDue(visit)).resolves.toBe(true);
    await expect(requestStoreReviewIfDue({ kind: 'weekly_recap', dreamCount: 6 })).resolves.toBe(false);
    expect(StoreReview.requestReview).toHaveBeenCalledTimes(1);
  });

  it('preserves the analysis milestone on a journal visit with fewer than three nights', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await readAnalyses(3);
    now += 2 * DAY_MS;
    await expect(requestStoreReviewIfDue({ kind: 'journal_read', nights: 1, readAnalysis: true })).resolves.toBe(true);
  });

  it('falls back to the Play website and gives a successful visit the shared cooldown', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.mocked(openBrowserAsync).mockRejectedValueOnce(new Error('no market'));
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await readAnalyses(3);
    now += 3 * DAY_MS;
    await expect(openStoreReviewPage()).resolves.toBe(true);
    expect(openURL).toHaveBeenCalledWith('https://play.google.com/store/apps/details?id=com.tanuki75.noctalia');
    now += 29 * DAY_MS;
    await expect(requestStoreReviewIfDue({ kind: 'analysis_read' })).resolves.toBe(false);
    expect(StoreReview.requestReview).not.toHaveBeenCalled();
    now += DAY_MS;
    await expect(requestStoreReviewIfDue({ kind: 'analysis_read' })).resolves.toBe(true);
  });

  it('allows another attempt when neither Play nor a browser is available', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.mocked(openBrowserAsync).mockRejectedValueOnce(new Error('no market'));
    jest.spyOn(Linking, 'openURL').mockRejectedValueOnce(new Error('no handler'));
    await readAnalyses(3);
    now += 3 * DAY_MS;
    await expect(openStoreReviewPage()).resolves.toBe(false);
    await expect(requestStoreReviewIfDue({ kind: 'analysis_read' })).resolves.toBe(true);
  });

  it('stays quiet for ten minutes after the paywall', async () => {
    await readAnalyses(3);
    now = START + 3 * DAY_MS;
    markStoreReviewPaywallSeen(now);

    now += 9 * 60 * 1000;
    await expect(requestStoreReviewIfDue({ kind: 'analysis_read' })).resolves.toBe(false);

    now += 60 * 1000;
    await expect(requestStoreReviewIfDue({ kind: 'analysis_read' })).resolves.toBe(true);
  });

  it('does not ask when the store cannot show the sheet', async () => {
    jest.mocked(StoreReview.isAvailableAsync).mockResolvedValueOnce(false);
    await readAnalyses(3);
    now = START + 3 * DAY_MS;
    await expect(requestStoreReviewIfDue({ kind: 'analysis_read' })).resolves.toBe(false);
    await expect(requestStoreReviewIfDue({ kind: 'analysis_read' })).resolves.toBe(true);
  });
});

// Settings shows "Rate app" only where the store page that takes a review exists.
describe('store review page from Settings', () => {
  afterEach(() => jest.restoreAllMocks());

  it('offers the Play Store page, and no App Store page before the first iOS release is on sale', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    jest.replaceProperty(Platform, 'OS', 'android');
    expect(canOpenStoreReviewPage()).toBe(true);
    await expect(openStoreReviewPage()).resolves.toBe(true);
    expect(openBrowserAsync).toHaveBeenCalledWith('https://play.google.com/store/apps/details?id=com.tanuki75.noctalia',
      { browserPackage: 'com.android.vending', createTask: false });

    jest.replaceProperty(Platform, 'OS', 'ios');
    expect(canOpenStoreReviewPage()).toBe(false);
    await expect(openStoreReviewPage()).resolves.toBe(false);
    jest.replaceProperty(Platform, 'OS', 'web');
    expect(canOpenStoreReviewPage()).toBe(false);
    await expect(openStoreReviewPage()).resolves.toBe(false);
    expect(openBrowserAsync).toHaveBeenCalledTimes(1);
    expect(openURL).not.toHaveBeenCalled();
  });
});
