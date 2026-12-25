import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

import {
  handleProductAnalytics,
  partitionProductAnalyticsEvents,
  validateProductAnalyticsEvent,
  validFirstWeekCounter,
} from './analytics.ts';
import { createAnalyticsGuestToken } from '../lib/analyticsGuestToken.ts';

const now = Date.parse('2026-07-12T12:00:00.000Z');

function validEvent(overrides: Record<string, unknown> = {}) {
  return {
    event_id: '00000000-0000-4000-8000-000000000001',
    event_name: 'onboarding_step_viewed',
    schema_version: 1,
    occurred_at: '2026-07-12T12:00:00.000Z',
    journey_id: '00000000-0000-4000-8000-000000000002',
    platform: 'android',
    app_version: '2.0.2',
    locale: 'fr',
    properties: { step: 'intro' },
    ...overrides,
  };
}

function context(req: Request, user: unknown | null = { id: 'authenticated-user' }) {
  return {
    req,
    user,
    supabase: {},
    supabaseUrl: 'https://example.supabase.co',
    supabaseServiceRoleKey: 'service-role-test-key',
    storageBucket: 'dream-images',
  };
}

Deno.test('analytics validator accepts allowlisted Android and iOS envelopes', () => {
  assertEquals(validateProductAnalyticsEvent(validEvent(), now), true);
  assertEquals(validateProductAnalyticsEvent(validEvent({ platform: 'ios' }), now), true);
});

Deno.test('activation insight allowlist excludes dream-derived semantic properties', () => {
  const safeProperties = {
    surface: 'draft',
    capture_context: 'fresh',
    transcript_length_bucket: '0_100',
    language: 'fr',
  };
  assertEquals(validateProductAnalyticsEvent(validEvent({
    event_name: 'recording_activation_insight_shown',
    properties: safeProperties,
  }), now), true);
  assertEquals(validateProductAnalyticsEvent(validEvent({
    event_name: 'recording_activation_insight_shown',
    properties: {
      ...safeProperties,
      tone: 'signals',
      primary_signal_id: 'emotion',
      signal_ids: 'emotion,place',
      signal_count: 2,
    },
  }), now), false);
});

Deno.test('journal layout preference events accept categorical from/to/source only', () => {
  const safeProperties = {
    from: 'cards',
    to: 'compact',
    source: 'settings',
  };
  assertEquals(validateProductAnalyticsEvent(validEvent({
    event_name: 'journal_layout_preference_changed',
    properties: safeProperties,
  }), now), true);
  assertEquals(validateProductAnalyticsEvent(validEvent({
    event_name: 'journal_layout_preference_changed',
    properties: { from: 'cards', to: 'list', source: 'settings' },
  }), now), false);
  assertEquals(validateProductAnalyticsEvent(validEvent({
    event_name: 'journal_layout_preference_changed',
    properties: { from: 'cards', to: 'compact', source: 'settings', note: 'switched after reading more' },
  }), now), false);
});

Deno.test('home today events accept categorical state/reason/action only', () => {
  assertEquals(validateProductAnalyticsEvent(validEvent({
    event_name: 'home_today_viewed',
    properties: { state: 'empty', reason: 'first_use' },
  }), now), true);
  assertEquals(validateProductAnalyticsEvent(validEvent({
    event_name: 'home_today_cta_clicked',
    properties: { state: 'draft_resume', reason: 'saved_draft', action: 'resume_recording' },
  }), now), true);

  // Extra fields, identifiers, and free-form values are never accepted.
  assertEquals(validateProductAnalyticsEvent(validEvent({
    event_name: 'home_today_viewed',
    properties: { state: 'empty', reason: 'first_use', dream_id: '00000000-0000-4000-8000-000000000099' },
  }), now), false);
  assertEquals(validateProductAnalyticsEvent(validEvent({
    event_name: 'home_today_viewed',
    properties: { state: 'empty', reason: 'first_use', transcript: 'private dream' },
  }), now), false);
  assertEquals(validateProductAnalyticsEvent(validEvent({
    event_name: 'home_today_cta_clicked',
    properties: { state: 'empty', reason: 'first_use' },
  }), now), false);
  assertEquals(validateProductAnalyticsEvent(validEvent({
    event_name: 'home_today_cta_clicked',
    properties: { state: 'draft_resume', reason: 'saved_draft', action: 'resume_later' },
  }), now), false);
  assertEquals(validateProductAnalyticsEvent(validEvent({
    event_name: 'home_today_cta_clicked',
    properties: {
      state: 'continue_today',
      reason: 'today_dream_unanalyzed',
      action: 'open_dream',
      title: 'private dream',
    },
  }), now), false);
});

Deno.test('purchase funnel events accept categorical properties only', () => {
  const accepted: [string, Record<string, unknown>][] = [
    ['paywall_plan_selected', { trigger: 'analysis_limit', plan: 'annual', tier: 'free' }],
    ['purchase_started', { trigger: 'settings', plan: 'monthly', tier: 'free' }],
    ['purchase_completed', { trigger: 'settings', plan: 'monthly', tier: 'plus' }],
    ['purchase_failed', { trigger: 'stats_profile', plan: 'annual', reason: 'cancelled' }],
    ['restore_completed', { trigger: 'direct', outcome: 'nothing_to_restore' }],
    ['paywall_dismissed', { trigger: 'exploration_limit', tier: 'guest', plan_selected: false }],
    ['paywall_plan_selected', { trigger: 'chat_limit', plan: 'monthly', tier: 'free' }],
  ];
  for (const [event_name, properties] of accepted) {
    assertEquals(validateProductAnalyticsEvent(validEvent({ event_name, properties }), now), true, event_name);
  }

  // Price, currency, product or receipt identifiers are never accepted.
  assertEquals(validateProductAnalyticsEvent(validEvent({
    event_name: 'purchase_completed',
    properties: { trigger: 'settings', plan: 'monthly', tier: 'plus', price: 3.49 },
  }), now), false);
  assertEquals(validateProductAnalyticsEvent(validEvent({
    event_name: 'purchase_completed',
    properties: { trigger: 'settings', plan: 'monthly', tier: 'plus', product_id: 'noctalia_plus' },
  }), now), false);
  assertEquals(validateProductAnalyticsEvent(validEvent({
    event_name: 'purchase_failed',
    properties: { trigger: 'settings', plan: 'monthly', reason: 'Card declined for user' },
  }), now), false);
  assertEquals(validateProductAnalyticsEvent(validEvent({
    event_name: 'paywall_plan_selected',
    properties: { trigger: 'settings', plan: 'lifetime', tier: 'free' },
  }), now), false);
});

Deno.test('analytics validator rejects content, unknown fields, stale events, and non-mobile envelopes', () => {
  assertEquals(validateProductAnalyticsEvent(validEvent({
    properties: { step: 'intro', transcript: 'private dream' },
  }), now), false);
  assertEquals(validateProductAnalyticsEvent(validEvent({
    properties: { step: 'intro', message: 'private dream' },
  }), now), false);
  assertEquals(validateProductAnalyticsEvent(validEvent({
    properties: { step: 'private dream' },
  }), now), false);
  assertEquals(validateProductAnalyticsEvent({ ...validEvent(), user_id: 'forbidden' }, now), false);
  assertEquals(validateProductAnalyticsEvent(validEvent({
    occurred_at: '2026-07-01T12:00:00.000Z',
  }), now), false);
  assertEquals(validateProductAnalyticsEvent(validEvent({ platform: 'unknown' }), now), false);
  assertEquals(validateProductAnalyticsEvent(validEvent({
    event_name: 'onboarding_choice_selected',
    properties: {
      surface: 'recording_onboarding',
      step: 'capture_mode',
      choice: 'library',
    },
  }), now), false);
});

Deno.test('analytics batch partition supports valid and rejected events without rejecting the whole batch', () => {
  const invalid = validEvent({
    event_id: '00000000-0000-4000-8000-000000000003',
    properties: { step: 'intro', title: 'private' },
  });
  const result = partitionProductAnalyticsEvents([validEvent(), invalid], now);

  assertEquals(result.accepted.length, 1);
  assertEquals(result.rejectedEventIds, ['00000000-0000-4000-8000-000000000003']);
  assertEquals(result.rejectedCount, 1);
});

Deno.test('analytics ingest kill switch fails closed while deletion remains a separate route', async () => {
  const previous = Deno.env.get('PRODUCT_ANALYTICS_INGEST_ENABLED');
  Deno.env.set('PRODUCT_ANALYTICS_INGEST_ENABLED', 'false');
  try {
    const req = new Request('https://example.supabase.co/functions/v1/api/analytics/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events: [validEvent()] }),
    });
    const response = await handleProductAnalytics(context(req));
    assertEquals(response.status, 503);
    assertEquals((await response.json()).error.code, 'ANALYTICS_INGEST_DISABLED');
  } finally {
    if (previous == null) Deno.env.delete('PRODUCT_ANALYTICS_INGEST_ENABLED');
    else Deno.env.set('PRODUCT_ANALYTICS_INGEST_ENABLED', previous);
  }
});

Deno.test('analytics ingest accepts the dedicated guest session without consulting quota fingerprint headers', async () => {
  const previous = Deno.env.get('GUEST_SESSION_SECRET');
  const previousIngest = Deno.env.get('PRODUCT_ANALYTICS_INGEST_ENABLED');
  Deno.env.set('GUEST_SESSION_SECRET', 'analytics-test-secret-with-sufficient-entropy');
  Deno.env.set('PRODUCT_ANALYTICS_INGEST_ENABLED', 'true');
  try {
    const session = await createAnalyticsGuestToken();
    const req = new Request('https://example.supabase.co/functions/v1/api/analytics/events', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-analytics-guest-token': session.token,
        'x-guest-fingerprint': 'must-be-ignored',
      },
      body: JSON.stringify({ invalid: true }),
    });

    const response = await handleProductAnalytics(context(req, null));
    assertEquals(response.status, 400);
  } finally {
    if (previous == null) Deno.env.delete('GUEST_SESSION_SECRET');
    else Deno.env.set('GUEST_SESSION_SECRET', previous);
    if (previousIngest == null) Deno.env.delete('PRODUCT_ANALYTICS_INGEST_ENABLED');
    else Deno.env.set('PRODUCT_ANALYTICS_INGEST_ENABLED', previousIngest);
  }
});

Deno.test('analytics route rejects payloads over 32 KiB before ingestion', async () => {
  const req = new Request('https://example.supabase.co/functions/v1/api/analytics/events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ events: [], padding: 'x'.repeat(33 * 1024) }),
  });

  const response = await handleProductAnalytics(context(req));
  assertEquals(response.status, 413);
});

Deno.test('analytics deletion accepts only UUID journey identifiers', async () => {
  const req = new Request('https://example.supabase.co/functions/v1/api/analytics/events', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ journey_ids: ['not-a-uuid'] }),
  });

  const response = await handleProductAnalytics(context(req));
  assertEquals(response.status, 400);
});

Deno.test('dream save cohorts validate dates and reject private or arbitrary properties', () => {
  const cohortDay = Math.floor(now / 86400_000);
  const make = (stage: string, day: number, extra = {}) => validEvent({
    event_name: 'dream_save_milestone', properties: { stage, cohort_day: day, ...extra },
  });
  assertEquals(validateProductAnalyticsEvent(make('first', cohortDay), now), true);
  assertEquals(validateProductAnalyticsEvent(make('return_7d', cohortDay - 7), now), true);
  for (const event of [make('first', cohortDay - 1), make('return_7d', cohortDay),
    make('return_7d', cohortDay - 8), make('return_7d', cohortDay + 1),
    make('first', cohortDay, { dream_id: 'private' }), make('unknown', cohortDay)]) {
    assertEquals(validateProductAnalyticsEvent(event, now), false);
  }
});

Deno.test('analytics validator accepts web events without accepting an arbitrary platform', () => {
  assertEquals(validateProductAnalyticsEvent(validEvent({ platform: 'web' }), now), true);
  assertEquals(validateProductAnalyticsEvent(validEvent({ platform: 'desktop' }), now), false);
});

Deno.test('weekly production counters never accept metadata, test builds or stale cohorts', () => {
  const row = { version: '4.3.0', channel: 'production', week: '2026-07-06', step: 'saved' };
  for (const step of ['opened', 'saved', 'offer', 'checkout', 'plus', 'returned']) {
    assertEquals(validFirstWeekCounter({ ...row, step }, now), true);
  }
  for (const patch of [{ account: 'private' }, { dream: 'private' }, { step: 'restore' },
    { version: '4.3.0-beta' }, { channel: 'internal' }, { week: '2026-07-05' }, { week: '2026-06-22' },
    { week: '2026-07-13' }, { week: '2026-02-30' }]) {
    assertEquals(validFirstWeekCounter({ ...row, ...patch }, now), false);
  }
});

Deno.test('counter requires a guest proof and its own switch and forwards only the aggregate bucket', async () => {
  const env = ['GUEST_SESSION_SECRET', 'NOCTALIA_FIRST_WEEK_ENABLED'];
  const original = env.map(key => Deno.env.get(key));
  const realFetch = globalThis.fetch;
  try {
    Deno.env.set(env[0], 'analytics-test-secret-with-sufficient-entropy');
    Deno.env.delete(env[1]);
    const session = await createAnalyticsGuestToken();
    const date = new Date();
    date.setUTCDate(date.getUTCDate() - (date.getUTCDay()+6)%7);
    const week = date.toISOString().slice(0,10);
    const counter = { version: '4.3.0', channel: 'production', week, step: 'saved' };
    const send = (payload: unknown, proof: string, user: unknown = null) =>
      handleProductAnalytics(context(new Request('https://example.supabase.co/functions/v1/api/analytics/events', {
        method: 'POST', headers: { 'x-analytics-guest-token': proof }, body: JSON.stringify(payload),
      }), user));
    assertEquals((await send({ counter }, '')).status, 401);
    assertEquals((await send({ counter }, session.token)).status, 503);
    Deno.env.set(env[1], 'true');
    assertEquals((await send({ counter }, session.token, { id: 'test' })).status, 403);
    assertEquals((await send({ counter, identifier: 'invalid' }, session.token)).status, 400);
    const writes: unknown[] = [];
    globalThis.fetch = async (input, init) => {
      const request = new Request(input, init);
      assertEquals(new URL(request.url).pathname, '/rest/v1/rpc/count_noctalia_first_week');
      writes.push(await request.json());
      return new Response(null, { status: 204 });
    };
    assertEquals((await send({ counter }, session.token)).status, 200);
    assertEquals(writes, [{ p_week: week, p_step: 'saved' }]);
  } finally {
    globalThis.fetch = realFetch;
    env.forEach((key,i) => {
      const value = original[i];
      if (value == null) Deno.env.delete(key);
      else Deno.env.set(key, value);
    });
  }
});
