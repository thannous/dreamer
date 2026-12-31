import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

import type { ApiContext } from '../types.ts';
import { handleSubscriptionRefresh } from './subscription.ts';

const USER = '11111111-1111-4111-8111-111111111111';
const ENV: Record<string, string> = { REVENUECAT_SECRET_API_KEY: 'sk_test_only', REVENUECAT_PROJECT_ID: 'proj_test_only' };

type State = { tier: 'free' | 'plus'; is_active: boolean; version: number; source_updated_at: string | null };
type Applied = Record<string, unknown>;

const context = (overrides: Partial<ApiContext> = {}): ApiContext => ({
  req: new Request('https://example.test/functions/v1/api/subscription/refresh', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ source: 'foreground' }),
  }),
  user: { id: USER } as ApiContext['user'],
  supabase: {} as ApiContext['supabase'],
  supabaseUrl: 'https://example.test',
  supabaseServiceRoleKey: 'service-role-key',
  storageBucket: 'dream-images',
  ...overrides,
});

/** Runs a refresh against a RevenueCat that answers `customer`: a status, or its active entitlements. */
async function refresh(customer: number | string[], state: State | null = null, ctx = context()) {
  const applied: Applied[] = [];
  const asked: string[] = [];
  const previousFetch = globalThis.fetch;
  const previousEnv = Object.fromEntries(Object.keys(ENV).map((name) => [name, Deno.env.get(name)]));
  for (const [name, value] of Object.entries(ENV)) Deno.env.set(name, value);
  globalThis.fetch = async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.endsWith('/entitlements')) {
      return Response.json({ items: [{ id: 'entl_plus', lookup_key: 'noctalia_plus' }, { id: 'entl_other', lookup_key: 'something_else' }] });
    }
    asked.push(url);
    if (typeof customer === 'number') return new Response('{}', { status: customer });
    return Response.json({ id: USER, active_entitlements: {
      items: customer.map((entitlement_id) => ({ entitlement_id, expires_at: Date.now() + 86_400_000, product_id: 'plus_monthly' })),
    } });
  };
  const admin = {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: state && { user_id: USER, updated_at: '', ...state }, error: null }) }) }) }),
    rpc: async (_name: string, args: Applied) => {
      applied.push(args);
      return { data: { ok: true, changed: true, tier: args.p_tier, isActive: args.p_is_active, version: 2 }, error: null };
    },
  };
  try {
    const response = await handleSubscriptionRefresh(ctx, { createAdminClient: () => admin as never });
    return { status: response.status, body: await response.json(), applied, asked };
  } finally {
    globalThis.fetch = previousFetch;
    for (const [name, value] of Object.entries(previousEnv)) {
      if (value === undefined) Deno.env.delete(name);
      else Deno.env.set(name, value);
    }
  }
}

Deno.test('a refresh gives the signed-in account the state of its own RevenueCat customer', async () => {
  const known: State = { tier: 'free', is_active: false, version: 4, source_updated_at: '2026-12-01T00:00:00.000Z' };
  const paying = await refresh(['entl_plus'], known);
  assertEquals([paying.status, paying.body.tier, paying.body.isActive, paying.body.requestedSource], [200, 'plus', true, 'foreground']);
  assertEquals(paying.asked, [`https://api.revenuecat.com/v2/projects/proj_test_only/customers/${USER}`]);
  assertEquals(paying.applied[0], {
    p_user_id: USER, p_tier: 'plus', p_is_active: true, p_product_id: 'plus_monthly', p_entitlement_id: 'noctalia_plus',
    p_source: 'subscription_refresh', p_source_event_id: null,
    // A reading without a date of its own never passes for newer than a webhook event.
    p_source_updated_at: '2026-12-01T00:00:00.000Z', p_revenuecat_customer_id: USER, p_metadata: { requestedSource: 'foreground' },
  });
  for (const gone of [[], 404] as const) {
    const free = await refresh(gone as string[] | number, { ...known, tier: 'plus', is_active: true });
    assertEquals([free.status, free.applied[0].p_tier, free.applied[0].p_is_active], [200, 'free', false]);
  }
  assertEquals((await refresh(['entl_plus'])).applied[0].p_source_updated_at, '1970-01-01T00:00:00.000Z');
});

Deno.test('a refresh keeps the known state when the active product is not recognised', async () => {
  const result = await refresh(['entl_other'], { tier: 'plus', is_active: true, version: 7, source_updated_at: null });
  assertEquals([result.status, result.body.outcome, result.body.tier, result.body.isActive, result.body.version], [200, 'unknown_entitlement', 'plus', true, 7]);
  assertEquals(result.applied, []);
});

Deno.test('a refresh changes nothing when RevenueCat fails, and says whether to try again', async () => {
  for (const [upstream, expected] of [[429, 503], [500, 503], [503, 503], [401, 500], [400, 502]]) {
    const result = await refresh(upstream, { tier: 'plus', is_active: true, version: 7, source_updated_at: null });
    assertEquals([result.status, result.applied], [expected, []], String(upstream));
  }
});

Deno.test('a refresh needs an account and a configured server', async () => {
  assertEquals((await refresh([], null, context({ user: null }))).status, 401);
  assertEquals((await refresh([], null, context({ supabaseServiceRoleKey: null }))).status, 500);
});
