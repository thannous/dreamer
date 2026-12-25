import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { countFirstWeek, firstWeekAvailable, forgetFirstWeek, pruneFirstWeek } from '../firstWeek';
import { nextStep } from '../firstWeekRuntime';
import { sendFirstWeekCounter } from '../guestSession';
import { getProductAnalyticsPreference } from '../productAnalytics';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('expo-constants', () => ({ expoConfig: { extra: { firstWeekStoreBuild: true } } }));
jest.mock('expo-updates', () => ({ channel: 'production' }));
jest.mock('expo-application', () => ({ nativeApplicationVersion: '4.3.0' }));
jest.mock('../guestSession', () => ({ sendFirstWeekCounter: jest.fn() }));
jest.mock('../productAnalytics', () => ({ getProductAnalyticsPreference: jest.fn() }));

const original = { dev: __DEV__, platform: Platform.OS, env: { ...process.env } };
const now = Date.parse('2027-01-03T08:30:00Z');
const day = 86400000;
const send = jest.mocked(sendFirstWeekCounter);
const consent = jest.mocked(getProductAnalyticsPreference);

beforeEach(async () => {
  Object.assign(globalThis, { __DEV__: false });
  Platform.OS = 'ios';
  process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY = 'appl_fixture';
  process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY = 'goog_fixture';
  process.env.EXPO_PUBLIC_FIRST_WEEK_ENABLED = 'true';
  process.env.EXPO_PUBLIC_MOCK_MODE = 'false';
  process.env.EXPO_PUBLIC_PRODUCT_ANALYTICS_QA = 'false';
  process.env.EXPO_PUBLIC_GUEST_QA_LAB = 'false';
  await AsyncStorage.clear();
  send.mockReset();
  consent.mockResolvedValue('enabled');
});
afterEach(() => {
  Object.assign(globalThis, { __DEV__: original.dev });
  Platform.OS = original.platform;
  for (const key of ['EXPO_PUBLIC_REVENUECAT_IOS_KEY', 'EXPO_PUBLIC_REVENUECAT_ANDROID_KEY',
    'EXPO_PUBLIC_FIRST_WEEK_ENABLED', 'EXPO_PUBLIC_MOCK_MODE',
    'EXPO_PUBLIC_PRODUCT_ANALYTICS_QA', 'EXPO_PUBLIC_GUEST_QA_LAB']) {
    if (original.env[key] === undefined) delete process.env[key];
    else process.env[key] = original.env[key];
  }
});

test('one local sequence, one return on a later day, Monday cohort stays fixed across New Year', () => {
  expect(nextStep(null, 'saved', now)).toBeNull();
  const opened = nextStep(null, 'opened', now)!;
  expect(opened.week).toBe('2026-12-28');
  expect(nextStep(opened.state, 'offer', now)).toBeNull();
  const saved = nextStep(opened.state, 'saved', now)!;
  expect(nextStep(saved.state, 'saved', now)).toBeNull();
  const later = nextStep(saved.state, 'saved', now + day)!;
  expect(later).toMatchObject({ week: opened.week, step: 'returned' });
  expect(nextStep(later.state, 'saved', now + 2 * day)).toBeNull();
  expect(nextStep(later.state, 'offer', now + 7 * day)).toBeNull();
});

test('no consent, development, QA, mock, web and withdrawn consent send nothing', async () => {
  consent.mockResolvedValueOnce('disabled');
  await countFirstWeek('opened');
  await countFirstWeek('saved');
  expect(send).not.toHaveBeenCalled();
  expect(firstWeekAvailable()).toBe(true);
  for (const key of ['EXPO_PUBLIC_GUEST_QA_LAB', 'EXPO_PUBLIC_PRODUCT_ANALYTICS_QA', 'EXPO_PUBLIC_MOCK_MODE']) {
    process.env[key] = 'true';
    expect(firstWeekAvailable()).toBe(false);
    process.env[key] = 'false';
  }
  process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY = 'test_fixture';
  expect(firstWeekAvailable()).toBe(false);
  Platform.OS = 'web';
  expect(firstWeekAvailable()).toBe(false);
  Platform.OS = 'android';
  Object.assign(globalThis, { __DEV__: true });
  expect(firstWeekAvailable()).toBe(false);
  Object.assign(globalThis, { __DEV__: false });
  await countFirstWeek('opened');
  await forgetFirstWeek();
  await countFirstWeek('saved');
  expect(send).toHaveBeenCalledTimes(1);
});

test('deduplicates concurrent actions and rejects skipped steps and ambiguous delivery', async () => {
  await Promise.all((['opened', 'opened', 'saved', 'plus', 'offer', 'offer', 'checkout', 'plus', 'plus'] as const).map(countFirstWeek));
  expect(send.mock.calls.map(call => call[1])).toEqual(['opened', 'saved', 'offer', 'checkout', 'plus']);
  await forgetFirstWeek();
  send.mockRejectedValueOnce(new Error('offline'));
  await countFirstWeek('opened');
  await countFirstWeek('saved');
  expect(send).toHaveBeenCalledTimes(6);
});

test('expired data is pruned on startup even without a new action', async () => {
  await countFirstWeek('opened');
  expect(await AsyncStorage.getItem('noctalia.first-week.43')).not.toBeNull();
  const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 8 * day);
  try {
    await pruneFirstWeek();
    expect(await AsyncStorage.getItem('noctalia.first-week.43')).toBeNull();
  } finally { clock.mockRestore(); }
});
