import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as Network from 'expo-network';
import { Platform } from 'react-native';

import {
  createProductAnalyticsProvider,
  flushProductAnalytics,
  getProductAnalyticsPreference,
  initializeProductAnalytics,
  isProductAnalyticsAvailable,
  resetProductAnalyticsForTesting,
  resolveDefaultProductAnalyticsPreference,
  setProductAnalyticsLocale,
  setProductAnalyticsCohort,
  setProductAnalyticsEnabled,
  trackProductAnalyticsCohort,
} from '@/shared/analytics/productAnalytics';
import { dreamSaveCohort } from '@/apps/dreamer/core/lib/dreamSaveMilestone';
import { canDeliverProductAnalytics, fetchProductAnalyticsJSON } from '@/shared/analytics/guestSession';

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

  it('is available on Android and iOS when the client feature flag is enabled', () => {
    expect(isProductAnalyticsAvailable()).toBe(true);
    Platform.OS = 'ios';
    expect(isProductAnalyticsAvailable()).toBe(true);
    Platform.OS = 'web';
    expect(isProductAnalyticsAvailable()).toBe(true);
    Platform.OS = 'android';
    process.env.EXPO_PUBLIC_PRODUCT_ANALYTICS_ENABLED = 'false';
    expect(isProductAnalyticsAvailable()).toBe(false);
  });

  it('records consented iOS events with an iOS envelope', async () => {
    Platform.OS = 'ios';
    const provider = createProductAnalyticsProvider();
    await provider.track('onboarding_step_viewed', { step: 'intro' });

    const queue = JSON.parse((await AsyncStorage.getItem('product-analytics-queue-v1')) ?? '[]');
    expect(queue).toHaveLength(1);
    expect(queue[0]).toEqual(expect.objectContaining({
      event_name: 'onboarding_step_viewed',
      platform: 'ios',
      locale: 'fr',
      properties: { step: 'intro' },
    }));
  });

  it('keeps queued iOS guest events local until an authenticated delivery path exists', async () => {
    Platform.OS = 'ios';
    mockCanDeliver.mockResolvedValue(false);
    mockNetworkState.mockResolvedValue({
      isConnected: true,
      isInternetReachable: true,
      type: Network.NetworkStateType.WIFI,
    });

    const provider = createProductAnalyticsProvider();
    await provider.track('onboarding_step_viewed', { step: 'intro' });
    await flushProductAnalytics();

    const queue = JSON.parse((await AsyncStorage.getItem('product-analytics-queue-v1')) ?? '[]');
    expect(queue).toHaveLength(1);
    expect(queue[0].platform).toBe('ios');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('persists an event before a network send and never stores content fields', async () => {
    const provider = createProductAnalyticsProvider();
    await provider.track('onboarding_step_viewed', { step: 'intro' });

    const raw = await AsyncStorage.getItem('product-analytics-queue-v1');
    const queue = JSON.parse(raw ?? '[]');
    expect(queue).toHaveLength(1);
    expect(queue[0]).toEqual(expect.objectContaining({
      event_name: 'onboarding_step_viewed',
      platform: 'android',
      locale: 'fr',
      properties: { step: 'intro' },
    }));
    expect(JSON.stringify(queue)).not.toMatch(/transcript|fingerprint|user_id|dream_id/);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('rejects forbidden, unknown, and free-form runtime properties before local storage', async () => {
    const provider = createProductAnalyticsProvider();
    await provider.track('onboarding_step_viewed', {
      step: 'intro',
      transcript: 'private dream',
    } as never);
    await provider.track('onboarding_step_viewed', {
      step: 'intro',
      message: 'mon rêve privé',
    } as never);
    await provider.track('onboarding_step_viewed', {
      step: 'mon rêve privé',
    } as never);
    await provider.track('onboarding_choice_selected', {
      surface: 'recording_onboarding',
      step: 'capture_mode',
      choice: 'library',
    } as never);

    expect(await AsyncStorage.getItem('product-analytics-queue-v1')).toBeNull();
  });

  // Lucid's unused event builder had these privacy checks, but its live callers
  // send through this provider. Verify the boundary that actually queues data;
  // browser journeys cannot safely inject private or malformed runtime payloads.
  it('queues the five Lucid event families with only their coarse allowlisted properties', async () => {
    const provider = createProductAnalyticsProvider();
    const events = [
      ['lucid_activation_completed', { goal: 'lucidity', experience: 'new', reminder_frequency: 'medium' }],
      ['lucid_training_completed', { technique: 'ssild', phase: 'night', outcome: 'completed', duration: 'under_5m' }],
      ['lucid_retention_observed', { week: 'week_2_4', active_days: '3_4', status: 'returning' }],
      ['lucid_noctalia_handoff', { action: 'transfer_summary', outcome: 'fallback', transfer: 'experiment_summary' }],
      ['lucid_conversion', { surface: 'paywall', action: 'restored', tier: 'plus' }],
    ] as const;

    for (const [eventName, properties] of events) {
      await provider.track(eventName, properties);
    }

    const queue = JSON.parse((await AsyncStorage.getItem('product-analytics-queue-v1')) ?? '[]');
    expect(queue.map((event: { event_name: string; properties: unknown }) => [event.event_name, event.properties]))
      .toEqual(events);
  });

  it('rejects private, precise, and malformed Lucid properties before storage and delivery', async () => {
    const provider = createProductAnalyticsProvider();
    const properties = { technique: 'mild', phase: 'bedtime', outcome: 'completed', duration: '5_15m' };
    const rejected = [
      { ...properties, note: 'I dreamed about a private event' },
      { ...properties, userId: 'user-123' },
      { ...properties, occurredAt: 1_700_000_000_000 },
      { ...properties, phase: '03:42' },
      { ...properties, technique: 'private dream' },
      { technique: 'mild', phase: 'bedtime', outcome: 'completed' },
    ];

    for (const payload of rejected) {
      await provider.track('lucid_training_completed', payload as never);
    }

    expect(await AsyncStorage.getItem('product-analytics-queue-v1')).toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('keeps Lucid events out of storage and delivery without explicit consent', async () => {
    await AsyncStorage.setItem('product-analytics-preference-v1', 'disabled');
    const provider = createProductAnalyticsProvider();

    await provider.track('lucid_training_completed', {
      technique: 'mild', phase: 'bedtime', outcome: 'completed', duration: '5_15m',
    });

    expect(await AsyncStorage.getItem('product-analytics-queue-v1')).toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('accepts journal layout preference changes and rejects free-form values', async () => {
    const provider = createProductAnalyticsProvider();
    const safeProperties = {
      from: 'cards',
      to: 'compact',
      source: 'settings',
    } as const;

    await provider.track('journal_layout_preference_changed', safeProperties);
    await provider.track('journal_layout_preference_changed', {
      from: 'cards',
      to: 'list',
      source: 'settings',
    } as never);
    await provider.track('journal_layout_preference_changed', {
      from: 'cards',
      to: 'compact',
      source: 'settings',
      note: 'switched after reading more',
    } as never);

    const queue = JSON.parse((await AsyncStorage.getItem('product-analytics-queue-v1')) ?? '[]');
    expect(queue).toHaveLength(1);
    expect(queue[0]).toEqual(expect.objectContaining({
      event_name: 'journal_layout_preference_changed',
      properties: safeProperties,
    }));
  });

  it('keeps activation insight analytics free of dream-derived semantic properties', async () => {
    const provider = createProductAnalyticsProvider();
    const safeProperties = {
      surface: 'draft',
      capture_context: 'fresh',
      transcript_length_bucket: '0_100',
      language: 'fr',
    } as const;

    await provider.track('recording_activation_insight_shown', safeProperties);
    await provider.track('recording_activation_insight_shown', {
      ...safeProperties,
      tone: 'signals',
      primary_signal_id: 'emotion',
      signal_ids: 'emotion,place',
      signal_count: 2,
    } as never);

    const queue = JSON.parse((await AsyncStorage.getItem('product-analytics-queue-v1')) ?? '[]');
    expect(queue).toHaveLength(1);
    expect(queue[0].properties).toEqual(safeProperties);
  });

  it('deduplicates first_value_viewed once per seven-day journey', async () => {
    const provider = createProductAnalyticsProvider();
    const properties = {
      value: 'recording_insight',
      onboarding_path: 'skip',
      hours_since_onboarding_bucket: '0_1h',
    } as const;

    await provider.track('first_value_viewed', properties);
    await provider.track('first_value_viewed', properties);

    const queue = JSON.parse((await AsyncStorage.getItem('product-analytics-queue-v1')) ?? '[]');
    expect(queue.filter((item: { event_name: string }) => item.event_name === 'first_value_viewed')).toHaveLength(1);
  });

  it('purges a corrupt FIFO head instead of blocking later valid events', async () => {
    await AsyncStorage.setItem('product-analytics-queue-v1', JSON.stringify([{
      event_id: 'not-a-uuid',
      event_name: 'unknown_event',
      schema_version: 1,
      occurred_at: new Date().toISOString(),
      journey_id: null,
      platform: 'android',
      app_version: '2.0.2',
      locale: 'fr',
      properties: { transcript: 'private' },
    }]));

    const provider = createProductAnalyticsProvider();
    await provider.track('onboarding_step_viewed', { step: 'path' });

    const queue = JSON.parse((await AsyncStorage.getItem('product-analytics-queue-v1')) ?? '[]');
    expect(queue).toHaveLength(1);
    expect(queue[0].event_name).toBe('onboarding_step_viewed');
    expect(queue[0].event_id).toMatch(/^[0-9a-f-]{36}$/i);
  });

  it('removes a malformed queue JSON blob before accepting a valid event', async () => {
    await AsyncStorage.setItem('product-analytics-queue-v1', '{not-json');

    const provider = createProductAnalyticsProvider();
    await provider.track('onboarding_step_viewed', { step: 'intro' });

    const raw = await AsyncStorage.getItem('product-analytics-queue-v1');
    expect(() => JSON.parse(raw ?? '')).not.toThrow();
    expect(JSON.parse(raw ?? '[]')).toHaveLength(1);
  });

  it('persists an opposition even when analytics transport is unavailable', async () => {
    Platform.OS = 'web';

    await setProductAnalyticsEnabled(false);

    expect(await getProductAnalyticsPreference()).toBe('disabled');
    expect(await AsyncStorage.getItem('product-analytics-preference-v1')).toBe('disabled');
  });

  it('fails closed when the stored preference cannot be read', async () => {
    jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('storage unavailable'));

    await expect(getProductAnalyticsPreference()).resolves.toBe('disabled');
  });

  it('fails closed for unknown and absent preferences', async () => {
    await AsyncStorage.setItem('product-analytics-preference-v1', 'unexpected-value');
    await resetProductAnalyticsForTesting();
    expect(await getProductAnalyticsPreference()).toBe('disabled');

    await AsyncStorage.removeItem('product-analytics-preference-v1');
    await resetProductAnalyticsForTesting();
    expect(await getProductAnalyticsPreference()).toBe('disabled');
  });

  it('fails closed before explicit consent in the Lucid Trainer companion', () => {
    expect(resolveDefaultProductAnalyticsPreference(true)).toBe('disabled');
    expect(resolveDefaultProductAnalyticsPreference(false)).toBe('disabled');
  });

  it('uses the effective app locale supplied by the bootstrap', async () => {
    setProductAnalyticsLocale('it');
    const provider = createProductAnalyticsProvider();
    await provider.track('onboarding_started', { experience_version: 2 });

    const queue = JSON.parse((await AsyncStorage.getItem('product-analytics-queue-v1')) ?? '[]');
    expect(queue[0].locale).toBe('it');
  });

  it('purges queued data for the session even if persisting an opposition fails', async () => {
    const provider = createProductAnalyticsProvider();
    await provider.track('onboarding_started', { experience_version: 2 });
    jest.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error('storage unavailable'));

    await expect(setProductAnalyticsEnabled(false)).rejects.toThrow('storage unavailable');

    expect(await AsyncStorage.getItem('product-analytics-queue-v1')).toBeNull();
    expect(await getProductAnalyticsPreference()).toBe('disabled');
  });

  it('purges queued events immediately and requests deletion of known journeys', async () => {
    const provider = createProductAnalyticsProvider();
    await provider.track('onboarding_started', { experience_version: 2 });
    mockNetworkState.mockResolvedValue({
      isConnected: true,
      isInternetReachable: true,
      type: Network.NetworkStateType.WIFI,
    });
    mockFetch.mockResolvedValue({ deleted: true });

    await setProductAnalyticsEnabled(false);

    expect(await AsyncStorage.getItem('product-analytics-queue-v1')).toBeNull();
    expect(await AsyncStorage.getItem('product-analytics-journey-v1')).toBeNull();
    expect(mockFetch).toHaveBeenCalledWith(
      'https://example.test/api/analytics/events',
      expect.objectContaining({ method: 'DELETE' })
    );
  });

  it('serializes an in-flight POST before the final opt-out DELETE', async () => {
    mockNetworkState.mockResolvedValue({
      isConnected: true,
      isInternetReachable: true,
      type: Network.NetworkStateType.WIFI,
    });
    let releasePost: () => void = () => undefined;
    const postGate = new Promise<void>((resolve) => {
      releasePost = resolve;
    });
    mockFetch.mockImplementation(async (_url, options) => {
      if (options.method === 'POST') {
        await postGate;
        const ids = ((options.body as { events: { event_id: string }[] }).events)
          .map((event) => event.event_id);
        return { accepted_event_ids: ids };
      }
      return { deleted: true };
    });

    const provider = createProductAnalyticsProvider();
    await provider.track('onboarding_started', { experience_version: 2 });
    for (let index = 0; index < 20 && !mockFetch.mock.calls.some(([, options]) => options.method === 'POST'); index += 1) {
      await Promise.resolve();
    }
    expect(mockFetch.mock.calls.some(([, options]) => options.method === 'POST')).toBe(true);

    const disablePromise = setProductAnalyticsEnabled(false);
    await Promise.resolve();
    expect(mockFetch.mock.calls.some(([, options]) => options.method === 'DELETE')).toBe(false);
    releasePost();
    await disablePromise;

    const methods = mockFetch.mock.calls.map(([, options]) => options.method);
    expect(methods).toEqual(['POST', 'DELETE']);
    expect(await AsyncStorage.getItem('product-analytics-queue-v1')).toBeNull();
  });

  it('batches more than 20 pending deletions without loss', async () => {
    const baseNow = Date.now();
    const pending = Array.from({ length: 25 }, (_, index) => ({
      journeyId: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
      expiresAt: baseNow + 7 * 24 * 60 * 60 * 1000,
    }));
    await AsyncStorage.setItem('product-analytics-pending-deletion-v1', JSON.stringify(pending));
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(baseNow);

    await initializeProductAnalytics();
    expect(JSON.parse((await AsyncStorage.getItem('product-analytics-pending-deletion-v1')) ?? '[]')).toHaveLength(25);

    mockNetworkState.mockResolvedValue({
      isConnected: true,
      isInternetReachable: true,
      type: Network.NetworkStateType.WIFI,
    });
    mockFetch.mockResolvedValue({ deleted: true });
    await initializeProductAnalytics();

    const deleteCalls = mockFetch.mock.calls.filter(([, options]) => options.method === 'DELETE');
    expect(deleteCalls).toHaveLength(2);
    expect((deleteCalls[0][1].body as { journey_ids: string[] }).journey_ids).toHaveLength(20);
    expect((deleteCalls[1][1].body as { journey_ids: string[] }).journey_ids).toHaveLength(5);
    expect(await AsyncStorage.getItem('product-analytics-pending-deletion-v1')).toBeNull();
    nowSpy.mockRestore();
  });

  it('drops pending deletion identifiers after seven days even when remote deletion fails', async () => {
    const baseNow = Date.now();
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(baseNow);
    const provider = createProductAnalyticsProvider();
    await provider.track('onboarding_started', { experience_version: 2 });
    nowSpy.mockReturnValue(baseNow + 6 * 24 * 60 * 60 * 1000);
    mockNetworkState.mockResolvedValue({
      isConnected: true,
      isInternetReachable: true,
      type: Network.NetworkStateType.WIFI,
    });
    mockFetch.mockRejectedValue(new Error('remote unavailable'));

    await setProductAnalyticsEnabled(false);

    const pendingRaw = await AsyncStorage.getItem('product-analytics-pending-deletion-v1');
    const pending = JSON.parse(pendingRaw ?? '[]');
    expect(pending).toHaveLength(1);
    expect(pending[0].expiresAt).toBe(baseNow + 7 * 24 * 60 * 60 * 1000);

    nowSpy.mockReturnValue(baseNow + 7 * 24 * 60 * 60 * 1000 + 1);
    mockNetworkState.mockResolvedValue({
      isConnected: false,
      isInternetReachable: false,
      type: Network.NetworkStateType.NONE,
    });
    await initializeProductAnalytics();

    expect(await AsyncStorage.getItem('product-analytics-pending-deletion-v1')).toBeNull();
    nowSpy.mockRestore();
  });

  it('purges without backfill when the server kill switch is disabled', async () => {
    mockNetworkState.mockResolvedValue({
      isConnected: true,
      isInternetReachable: true,
      type: Network.NetworkStateType.WIFI,
    });
    mockFetch.mockRejectedValue({
      status: 503,
      body: { error: { code: 'ANALYTICS_INGEST_DISABLED' } },
    });

    const provider = createProductAnalyticsProvider();
    await provider.track('onboarding_started', { experience_version: 2 });
    await flushProductAnalytics();

    expect(await AsyncStorage.getItem('product-analytics-queue-v1')).toBeNull();
    expect(await AsyncStorage.getItem('product-analytics-journey-v1')).toBeNull();
    expect(isProductAnalyticsAvailable()).toBe(false);
    const callsAfterDisable = mockFetch.mock.calls.length;

    await provider.track('onboarding_step_viewed', { step: 'path' });
    await flushProductAnalytics();
    expect(mockFetch).toHaveBeenCalledTimes(callsAfterDisable);
    expect(await AsyncStorage.getItem('product-analytics-queue-v1')).toBeNull();
  });
  it('retains a deletion retry after the server kill switch purges a previously sent journey', async () => {
    const provider = createProductAnalyticsProvider();
    await provider.track('onboarding_started', { experience_version: 2 });
    const journey = JSON.parse((await AsyncStorage.getItem('product-analytics-journey-v1')) ?? '{}');
    mockNetworkState.mockResolvedValue({
      isConnected: true,
      isInternetReachable: true,
      type: Network.NetworkStateType.WIFI,
    });
    mockFetch.mockImplementation(async (_url, options) => {
      if (options?.method === 'DELETE') throw new Error('temporary deletion failure');
      const events = (options?.body as { events: { event_id: string }[] }).events;
      return { accepted_event_ids: events.map((event) => event.event_id), rejected_event_ids: [] };
    });
    await flushProductAnalytics();
    await provider.track('onboarding_step_viewed', { step: 'path' });
    mockFetch.mockRejectedValue({
      status: 503,
      body: { error: { code: 'ANALYTICS_INGEST_DISABLED' } },
    });
    await flushProductAnalytics();

    expect(await AsyncStorage.getItem('product-analytics-journey-v1')).toBeNull();
    expect(await AsyncStorage.getItem('product-analytics-queue-v1')).toBeNull();
    const pending = JSON.parse((await AsyncStorage.getItem('product-analytics-pending-deletion-v1')) ?? '[]');
    expect(pending).toEqual([expect.objectContaining({ journeyId: journey.id })]);
    mockFetch.mockResolvedValue({});
    await setProductAnalyticsEnabled(false);
    expect(mockFetch).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({
      method: 'DELETE', body: { journey_ids: [journey.id] },
    }));
    expect(await AsyncStorage.getItem('product-analytics-pending-deletion-v1')).toBeNull();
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

  it('without a registered cohort, neither prunes nor purges any cohort state', async () => {
    setProductAnalyticsCohort(null);
    await AsyncStorage.setItem(COHORT_KEY, 'corrupt');
    await initializeProductAnalytics();
    expect(await AsyncStorage.getItem(COHORT_KEY)).toBe('corrupt');
    await setProductAnalyticsEnabled(false);
    expect(await AsyncStorage.getItem(COHORT_KEY)).toBe('corrupt');
    expect(await AsyncStorage.getItem('product-analytics-queue-v1')).toBeNull();
  });

  it('stores the state and the event the passed cohort decides, under its own key', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-09-01T12:00:00Z'));
    await trackProductAnalyticsCohort({
      storageKey: 'test-cohort',
      isStale: () => false,
      advance: (stored: unknown, input: string) => ({
        state: { seen: input },
        event: stored === null ? { name: 'dream_save_milestone', properties: { stage: 'first', cohort_day: 20_000 } } : null,
      }),
    }, 'a');
    expect(await AsyncStorage.getItem('test-cohort')).toBe('{"seen":"a"}');
    const queue = JSON.parse((await AsyncStorage.getItem('product-analytics-queue-v1')) ?? '[]');
    expect(queue).toEqual([expect.objectContaining({
      event_name: 'dream_save_milestone', properties: { stage: 'first', cohort_day: 20_000 },
    })]);
    expect(await AsyncStorage.getItem(COHORT_KEY)).toBeNull();
  });

});
