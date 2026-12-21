import { randomUUID } from 'node:crypto';
import { admin, client, expect, test } from '../backend-fixtures';
import {
  applySubscriptionStateUpdate,
  buildSubscriptionSnapshotFromCustomer,
} from '../../../supabase/functions/api/lib/subscriptionState.ts';

// Only RevenueCat's response and the dream text are fixtures. The entitlement mapper,
// database, authenticated session, quota and analysis admission are the real ones.
test('Plus opens a blocked fourth analysis with the original Free session and ignores stale events', {
  tags: ['plus-activation'], timeout: 90_000,
}, async ({ accounts }) => {
  const owner = client();
  const userId = accounts.free.id;
  const signedIn = await owner.auth.signInWithPassword(accounts.free);
  expect(signedIn.error).toBeNull();
  try {
    const saved = await owner.from('dreams').insert({
      user_id: userId, title: 'The fourth crossing', transcript: 'I sailed across a lake on a paper boat.',
      interpretation: '', shareable_quote: '', dream_type: 'Everyday Dream', client_request_id: randomUUID(),
    }).select('id').single();
    expect(saved.error).toBeNull();
    const dreamId = saved.data!.id;
    const used = await admin().from('quota_usage').insert(
      Array.from({ length: 3 }, () => ({ user_id: userId, quota_type: 'analysis', occurred_at: new Date().toISOString() })),
    );
    expect(used.error).toBeNull();
    const quota = async () => {
      const result = await owner.rpc('get_authenticated_quota_snapshot', { p_target_dream_id: dreamId });
      expect(result.error).toBeNull();
      return result.data;
    };
    const requestId = randomUUID();
    const admit = async () => {
      const result = await admin().rpc('admit_authenticated_analysis_job', {
        p_job_id: randomUUID(), p_user_id: userId, p_dream_id: dreamId, p_analysis_request_id: requestId,
        p_lang: 'fr', p_replace_existing_image: false, p_max_attempts: 3, p_max_active_per_actor: 10,
        p_window_seconds: 600, p_max_created_in_window: 100, p_max_global_active: 1000,
      });
      expect(result.error).toBeNull();
      return result.data;
    };
    const now = Date.now();
    const update = (expiresAt: number, eventTime: number, eventId: string) => {
      const snapshot = buildSubscriptionSnapshotFromCustomer({
        id: userId,
        active_entitlements: { items: [{ entitlement_id: 'ent_test', product_id: 'test_annual', expires_at: expiresAt }] },
      }, now, { ent_test: 'noctalia_plus' });
      if (!snapshot) throw new Error('Unrecognized test entitlement');
      return applySubscriptionStateUpdate(admin(), {
        ...snapshot, userId, source: 'local-e2e', sourceEventId: eventId,
        sourceUpdatedAt: new Date(eventTime).toISOString(),
      });
    };
    const before = await quota();
    expect(before).toMatchObject({ tier: 'free', canAnalyze: false, usage: { analysis: { remaining: 0 } } });
    expect(await admit()).toMatchObject({ allowed: false, code: 'QUOTA_EXCEEDED', tier: 'free' });

    const purchaseId = randomUUID();
    const activation = await update(now + 3_600_000, now, purchaseId);
    expect(activation).toMatchObject({ tier: 'plus', isActive: true });
    expect(await update(now + 3_600_000, now, purchaseId)).toMatchObject({
      outcome: 'duplicate', version: activation.version, tier: 'plus',
    });
    expect(await update(now - 1_000, now - 2_000, randomUUID())).toMatchObject({
      outcome: 'stale', version: activation.version, tier: 'plus',
    });

    // No new login or token refresh. A second tap must not queue or charge twice.
    expect(await quota()).toMatchObject({ tier: 'plus', canAnalyze: true, usage: { analysis: { limit: null } } });
    const first = await admit();
    expect(first).toMatchObject({ allowed: true, tier: 'plus', duplicate: false, job: { dream_id: dreamId } });
    expect(await admit()).toMatchObject({ allowed: true, duplicate: true, job: { id: first.job.id } });
    const receipts = await admin().from('quota_usage').select('id')
      .eq('user_id', userId).eq('quota_type', 'analysis').eq('dream_id', dreamId);
    expect(receipts.error).toBeNull();
    expect(receipts.data).toHaveLength(1);
    expect(await update(now - 1, now + 1_000, randomUUID())).toMatchObject({ tier: 'free', isActive: false });
    expect(await quota()).toMatchObject({ tier: 'free', canAnalyze: false });
  } finally {
    await owner.auth.signOut({ scope: 'local' });
  }
});
