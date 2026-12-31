import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

import { RevenueCatHttpError } from '../api/services/revenuecat.ts';
import { handleRevenueCatWebhook, type WebhookDependencies } from './handler.ts';

const NOW = Date.parse('2026-12-24T12:00:00Z');
const SECRET = 'webhook-test-secret';
const BUYER = '11111111-1111-4111-8111-111111111111';
const FORMER = '22222222-2222-4222-8222-222222222222';
const DELETED = '33333333-3333-4333-8333-333333333333';
const ANONYMOUS = '$RCAnonymousID:abc';

type Customer = 'plus' | 'free' | 'unknown-product' | 'missing' | 'down';
type Applied = { user: string; tier: string; active: boolean; event: string | null; at: string };

/** RevenueCat, Supabase Auth and the subscription state, as the webhook sees them. */
function world(options: {
  customers?: Record<string, Customer>;
  aliases?: Record<string, string[]>;
  users?: Record<string, 'free' | 'plus'>;
  authDown?: string[];
  entitlements?: 'down';
}) {
  const applied: Applied[] = [];
  const customers = options.customers ?? {};
  const users = options.users ?? {};
  const httpError = (status: number) => new RevenueCatHttpError({ status, statusText: 'x', url: 'https://example.test', bodyText: '' });
  const admin = {
    auth: { admin: { getUserById: async (id: string) => {
      if (options.authDown?.includes(id)) return { data: { user: null }, error: { status: 503, message: 'down' } };
      const tier = users[id];
      return tier
        ? { data: { user: { id, app_metadata: { tier } } }, error: null }
        : { data: { user: null }, error: { status: 404, message: 'User not found' } };
    } } },
    rpc: async (name: string, args: Record<string, unknown>) => {
      assertEquals(name, 'apply_subscription_state_update');
      const tier = String(args.p_tier);
      applied.push({ user: String(args.p_user_id), tier, active: args.p_is_active === true,
        event: args.p_source_event_id as string | null, at: String(args.p_source_updated_at) });
      return { data: { ok: true, changed: true, tier, isActive: args.p_is_active === true, version: 2, outcome: 'updated' }, error: null };
    },
  };
  const deps: WebhookDependencies = {
    webhookSecret: () => SECRET,
    createAdminClient: () => admin as never,
    fetchCustomer: async (id) => {
      const customer = customers[id] ?? 'missing';
      if (customer === 'missing') throw httpError(404);
      if (customer === 'down') throw httpError(503);
      const items = customer === 'free' ? []
        : [{ entitlement_id: customer === 'plus' ? 'entl_plus' : 'entl_other', expires_at: NOW + 86_400_000, product_id: 'plus_monthly' }];
      return { id, active_entitlements: { items } };
    },
    fetchAliases: async (id) => options.aliases?.[id] ?? [id],
    fetchEntitlementLookup: async () => {
      if (options.entitlements === 'down') throw httpError(503);
      return { entl_plus: 'noctalia_plus', entl_other: 'something_else' };
    },
    now: () => NOW,
  };
  const send = async (event: Record<string, unknown>, authorization = `Bearer ${SECRET}`) => {
    const response = await handleRevenueCatWebhook(new Request('https://example.test/revenuecat-webhook', {
      method: 'POST', headers: { Authorization: authorization },
      body: JSON.stringify({ api_version: '1.0', event: { id: 'evt_1', event_timestamp_ms: NOW - 1000, ...event } }),
    }), deps);
    return { status: response.status, body: await response.json() };
  };
  return { applied, send };
}

const at = new Date(NOW - 1000).toISOString();
const applied = (user: string, tier: 'free' | 'plus'): Applied => ({ user, tier, active: tier === 'plus', event: 'evt_1', at });
const transfer = (from: string[], to: string[]) => ({ type: 'TRANSFER', transferred_from: from, transferred_to: to });

// Each account must get the state of its own RevenueCat customer: the one that
// gives the purchase away loses Plus, the one that receives it gets Plus.
const TRANSFERS: { name: string; from: string[]; to: string[]; world: Parameters<typeof world>[0]; expected: Applied[]; status?: number }[] = [
  {
    name: 'a guest purchase reaches the account that signs in',
    from: [ANONYMOUS], to: [BUYER],
    world: { customers: { [ANONYMOUS]: 'free', [BUYER]: 'plus' }, users: { [BUYER]: 'plus' } },
    expected: [applied(BUYER, 'plus')],
  },
  {
    name: 'a purchase restored after the first account was deleted reaches the new one',
    from: [DELETED], to: [BUYER],
    world: { customers: { [DELETED]: 'free', [BUYER]: 'plus' }, users: { [BUYER]: 'free' } },
    expected: [applied(BUYER, 'plus')],
  },
  {
    name: 'both accounts exist: one loses Plus, the other gets it',
    from: [ANONYMOUS, FORMER], to: [BUYER],
    world: { customers: { [ANONYMOUS]: 'free', [FORMER]: 'free', [BUYER]: 'plus' }, users: { [FORMER]: 'plus', [BUYER]: 'free' } },
    expected: [applied(FORMER, 'free'), applied(BUYER, 'plus')],
  },
  {
    name: 'the former account keeps Plus from another product',
    from: [FORMER], to: [BUYER],
    world: { customers: { [FORMER]: 'plus', [BUYER]: 'plus' }, users: { [FORMER]: 'plus', [BUYER]: 'free' } },
    expected: [applied(FORMER, 'plus'), applied(BUYER, 'plus')],
  },
  {
    name: 'the former customer is gone from RevenueCat',
    from: [FORMER], to: [BUYER],
    world: { customers: { [BUYER]: 'plus' }, users: { [FORMER]: 'plus', [BUYER]: 'free' } },
    expected: [applied(FORMER, 'free'), applied(BUYER, 'plus')],
  },
  {
    name: 'no account of ours is concerned',
    from: [ANONYMOUS], to: ['$RCAnonymousID:def', DELETED],
    world: { customers: { [DELETED]: 'plus' } },
    expected: [],
  },
  {
    name: 'the new customer cannot be read: asked again, nobody is downgraded',
    from: [ANONYMOUS], to: [BUYER],
    world: { customers: { [ANONYMOUS]: 'free', [BUYER]: 'down' }, users: { [BUYER]: 'plus' } },
    expected: [], status: 503,
  },
  {
    name: 'the new customer is not there yet: asked again, nobody is downgraded',
    from: [ANONYMOUS], to: [BUYER],
    world: { customers: { [ANONYMOUS]: 'free' }, users: { [BUYER]: 'plus' } },
    expected: [], status: 503,
  },
  {
    name: 'one side fails: the other is still applied, and the event asked again',
    from: [FORMER], to: [BUYER],
    world: { customers: { [FORMER]: 'down', [BUYER]: 'plus' }, users: { [FORMER]: 'plus', [BUYER]: 'free' } },
    expected: [applied(BUYER, 'plus')], status: 503,
  },
  {
    name: 'accounts cannot be read: asked again',
    from: [ANONYMOUS], to: [BUYER],
    world: { customers: { [BUYER]: 'plus' }, users: { [BUYER]: 'free' }, authDown: [BUYER] },
    expected: [], status: 503,
  },
  {
    name: 'entitlement names are unavailable: asked again',
    from: [ANONYMOUS], to: [BUYER],
    world: { customers: { [BUYER]: 'plus' }, users: { [BUYER]: 'free' }, entitlements: 'down' },
    expected: [], status: 503,
  },
  {
    name: 'a product that is not Plus changes nothing',
    from: [ANONYMOUS], to: [BUYER],
    world: { customers: { [BUYER]: 'unknown-product' }, users: { [BUYER]: 'free' } },
    expected: [],
  },
];

for (const { name, from, to, world: setup, expected, status = 200 } of TRANSFERS) {
  Deno.test(`TRANSFER: ${name}`, async () => {
    const { send, applied: states } = world(setup);
    const answer = await send(transfer(from, to));
    assertEquals(answer.status, status);
    assertEquals(states, expected);
  });
}

const EVENTS: { name: string; event: Record<string, unknown>; world: Parameters<typeof world>[0]; expected: Applied[]; status?: number; body?: Record<string, unknown> }[] = [
  {
    name: 'a purchase gives Plus',
    event: { type: 'INITIAL_PURCHASE', app_user_id: BUYER, entitlement_ids: ['noctalia_plus'] },
    world: { customers: { [BUYER]: 'plus' }, users: { [BUYER]: 'free' } },
    expected: [applied(BUYER, 'plus')],
  },
  {
    name: 'a renewal keeps Plus',
    event: { type: 'RENEWAL', app_user_id: BUYER, entitlement_ids: ['noctalia_plus'] },
    world: { customers: { [BUYER]: 'plus' }, users: { [BUYER]: 'plus' } },
    expected: [applied(BUYER, 'plus')],
  },
  {
    name: 'an expiration ends Plus',
    event: { type: 'EXPIRATION', app_user_id: BUYER },
    world: { customers: { [BUYER]: 'free' }, users: { [BUYER]: 'plus' } },
    expected: [applied(BUYER, 'free')],
  },
  {
    name: 'an expiration leaves Plus to an account with another product',
    event: { type: 'EXPIRATION', app_user_id: BUYER },
    world: { customers: { [BUYER]: 'plus' }, users: { [BUYER]: 'plus' } },
    expected: [applied(BUYER, 'plus')],
  },
  {
    name: 'a cancellation keeps Plus until the end of the paid period',
    event: { type: 'CANCELLATION', app_user_id: BUYER, expiration_at_ms: NOW + 1000 },
    world: { customers: { [BUYER]: 'plus' }, users: { [BUYER]: 'plus' } },
    expected: [applied(BUYER, 'plus')],
  },
  {
    name: 'a cancellation that arrives after the expiration never brings Plus back',
    event: { type: 'CANCELLATION', app_user_id: BUYER, expiration_at_ms: NOW - 1000, entitlement_ids: ['noctalia_plus'] },
    world: { customers: { [BUYER]: 'free' }, users: { [BUYER]: 'free' } },
    expected: [applied(BUYER, 'free')],
  },
  {
    name: 'an account known only by its RevenueCat alias is found',
    event: { type: 'RENEWAL', app_user_id: ANONYMOUS },
    world: { customers: { [ANONYMOUS]: 'plus' }, aliases: { [ANONYMOUS]: [ANONYMOUS, BUYER] }, users: { [BUYER]: 'free' } },
    expected: [applied(BUYER, 'plus')],
  },
  {
    name: 'a guest purchase waits for the sign-in',
    event: { type: 'INITIAL_PURCHASE', app_user_id: ANONYMOUS },
    world: { customers: { [ANONYMOUS]: 'plus' } },
    expected: [], body: { ok: true, skipped: true, reason: 'anonymous_user' },
  },
  {
    name: 'an account that does not exist is refused',
    event: { type: 'RENEWAL', app_user_id: DELETED },
    world: { customers: { [DELETED]: 'plus' } },
    expected: [], status: 404,
  },
  {
    name: 'a purchase RevenueCat cannot confirm is applied from the event itself',
    event: { type: 'INITIAL_PURCHASE', app_user_id: BUYER, entitlement_ids: ['noctalia_plus'] },
    world: { customers: { [BUYER]: 'down' }, users: { [BUYER]: 'free' } },
    expected: [applied(BUYER, 'plus')],
  },
  {
    name: 'an expiration RevenueCat cannot confirm is asked again',
    event: { type: 'EXPIRATION', app_user_id: BUYER },
    world: { customers: { [BUYER]: 'down' }, users: { [BUYER]: 'plus' } },
    expected: [], status: 503,
  },
  {
    name: 'a customer missing from RevenueCat never loses Plus on the event alone',
    event: { type: 'EXPIRATION', app_user_id: BUYER },
    world: { users: { [BUYER]: 'plus' } },
    expected: [], status: 503,
  },
  {
    name: 'an event about a product that is not Plus changes nothing',
    event: { type: 'INITIAL_PURCHASE', app_user_id: BUYER, entitlement_ids: ['entl_other'] },
    world: { customers: { [BUYER]: 'unknown-product' }, users: { [BUYER]: 'free' } },
    expected: [], body: { ok: true, skipped: true },
  },
];

for (const { name, event, world: setup, expected, status = 200, body } of EVENTS) {
  Deno.test(`${event.type}: ${name}`, async () => {
    const { send, applied: states } = world(setup);
    const answer = await send(event);
    assertEquals(answer.status, status);
    assertEquals(states, expected);
    if (body) assertEquals(answer.body, body);
  });
}

Deno.test('nothing is read or written for a sender without the secret, or an unreadable body', async () => {
  const closed: Partial<WebhookDependencies> = {
    webhookSecret: () => SECRET,
    createAdminClient: () => { throw new Error('must not be reached'); },
    fetchCustomer: () => { throw new Error('must not be reached'); },
  };
  const post = (authorization: string, body: string, method = 'POST') => handleRevenueCatWebhook(new Request('https://example.test', {
    method, headers: { Authorization: authorization }, ...(method === 'POST' ? { body } : {}),
  }), closed);
  assertEquals((await post('Bearer wrong', '{}')).status, 401);
  assertEquals((await post(`Bearer ${SECRET}`, '{')).status, 400);
  assertEquals((await post(`Bearer ${SECRET}`, '{"event":{"type":"RENEWAL"}}')).status, 400);
  assertEquals((await post(`Bearer ${SECRET}`, '', 'GET')).status, 405);
  assertEquals((await handleRevenueCatWebhook(new Request('https://example.test', { method: 'POST', body: '{}' }), { ...closed, webhookSecret: () => '' })).status, 500);
});
