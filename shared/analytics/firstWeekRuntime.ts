import AsyncStorage from '@react-native-async-storage/async-storage';
import { nativeApplicationVersion } from 'expo-application';
import Constants from 'expo-constants';
import { channel } from 'expo-updates';
import { Platform } from 'react-native';

import { isLucidTrainer } from '@/shared/platform/appVariant';
import { sendFirstWeekCounter } from './guestSession';
import { getProductAnalyticsPreference } from './productAnalytics';

// The cohort is calculated on this device. No account, receipt, dream, event ID
// or exact opening time is attached to the weekly counters.
const KEY = 'noctalia.first-week.43';
const DAY = 86400000;
const steps = ['opened', 'saved', 'offer', 'checkout', 'plus', 'returned'] as const;
type Step = (typeof steps)[number];
type State = { start: number; savedDay?: number; counted: Step[] };
const previous = { saved: 'opened', offer: 'saved', checkout: 'offer', plus: 'checkout', returned: 'saved' } as const;

export function firstWeekAvailable() {
  const extra = Constants.expoConfig?.extra;
  const storeKey = Platform.OS === 'ios'
    ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY ?? extra?.revenuecatIosKey
    : process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY ?? extra?.revenuecatAndroidKey;
  return process.env.EXPO_PUBLIC_FIRST_WEEK_ENABLED === 'true' && !__DEV__ &&
    extra?.firstWeekStoreBuild === true && typeof storeKey === 'string' &&
    storeKey.startsWith(Platform.OS === 'ios' ? 'appl_' : 'goog_') &&
    !isLucidTrainer && nativeApplicationVersion === '4.3.0' && channel === 'production' &&
    (Platform.OS === 'ios' || Platform.OS === 'android') &&
    process.env.EXPO_PUBLIC_MOCK_MODE === 'false' &&
    process.env.EXPO_PUBLIC_PRODUCT_ANALYTICS_QA !== 'true' &&
    process.env.EXPO_PUBLIC_GUEST_QA_LAB !== 'true';
}

export function nextStep(state: State | null, action: Exclude<Step, 'returned'>, now: number) {
  if (!state && action !== 'opened') return null;
  const local = state ?? { start: now, counted: [] as Step[] };
  if (!Number.isSafeInteger(local.start) || now < local.start || now - local.start >= 7 * DAY ||
      !Array.isArray(local.counted) || !local.counted.every(s => steps.includes(s))) return null;
  const day = Math.floor(now / DAY);
  const step: Step = action === 'saved' && local.savedDay != null && day > local.savedDay ? 'returned' : action;
  if (local.counted.includes(step) || (step !== 'opened' && !local.counted.includes(previous[step]))) return null;
  const monday = new Date(local.start);
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  const week = monday.toISOString().slice(0, 10);
  return { week, step, state: {
    ...local, ...(step === 'saved' ? { savedDay: day } : {}), counted: [...local.counted, step],
  } };
}

let chain = Promise.resolve();
let epoch = 0;
let stopped = false;
function enqueue(task: () => Promise<void>) {
  // A failure is never allowed to affect saving, navigation or payment.
  chain = chain.then(task).catch(() => undefined);
  return chain;
}

export function pruneFirstWeek() {
  return enqueue(async () => {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return;
    let start: unknown;
    try {
      start = JSON.parse(raw)?.start;
    } catch {
      start = null;
    }
    const now = Date.now();
    if (typeof start !== 'number' || !Number.isSafeInteger(start) || now < start || now - start >= 7 * DAY ||
        !firstWeekAvailable() || (await getProductAnalyticsPreference()) !== 'enabled') {
      await AsyncStorage.removeItem(KEY);
    }
  });
}

export function forgetFirstWeek() {
  stopped = true;
  epoch++;
  return enqueue(() => AsyncStorage.removeItem(KEY));
}

export function countFirstWeek(action: Exclude<Step, 'returned'>) {
  if (!firstWeekAvailable()) return Promise.resolve();
  if (action === 'opened') stopped = false;
  const generation = epoch;
  const now = Date.now();
  const allowed = () => !stopped && epoch === generation && firstWeekAvailable();
  return enqueue(async () => {
    if (!allowed()) return;
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw && action !== 'opened') return;
    if ((await getProductAnalyticsPreference()) !== 'enabled' || !allowed()) return;
    const state: State | null = raw ? JSON.parse(raw) : null;
    if (state && now - state.start >= 7 * DAY) {
      await AsyncStorage.removeItem(KEY);
      return;
    }
    const next = nextStep(state, action, now);
    if (!next || !allowed()) return;
    // At most once, even on a timeout. If delivery is uncertain stop the
    // branch instead of retrying an increment or reporting a later step.
    await AsyncStorage.setItem(KEY, JSON.stringify(next.state));
    if (!allowed()) return;
    try {
      await sendFirstWeekCounter(next.week, next.step, allowed);
    } catch {
      await AsyncStorage.removeItem(KEY);
    }
  });
}
