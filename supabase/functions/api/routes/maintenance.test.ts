import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

import type { ApiContext } from '../types.ts';
import { handleEraseDeletedImages } from './maintenance.ts';

const SECRET = 'scheduled-test-secret';

const context = (authorization?: string, serviceRoleKey: string | null = 'service-role-key'): ApiContext => ({
  req: new Request('https://example.test/functions/v1/api/maintenance/erase-deleted-images', {
    method: 'POST', headers: authorization ? { Authorization: authorization } : {}, body: '{}',
  }),
  user: null,
  supabase: {} as ApiContext['supabase'],
  supabaseUrl: 'https://example.test',
  supabaseServiceRoleKey: serviceRoleKey,
  storageBucket: 'dream-images',
});

async function withSecret(value: string | null, run: () => Promise<void>) {
  const previous = Deno.env.get('REVENUECAT_RECONCILE_SECRET');
  if (value === null) Deno.env.delete('REVENUECAT_RECONCILE_SECRET');
  else Deno.env.set('REVENUECAT_RECONCILE_SECRET', value);
  try { await run(); } finally {
    if (previous === undefined) Deno.env.delete('REVENUECAT_RECONCILE_SECRET');
    else Deno.env.set('REVENUECAT_RECONCILE_SECRET', previous);
  }
}

const admin = (removeError: unknown = null) => ({
  createAdminClient: () => ({
    rpc: async (name: string) => ({ data: name.startsWith('claim') ? ['u/a.png'] : 1, error: null }),
    storage: { from: () => ({ remove: async () => ({ error: removeError }) }) },
  }),
});

Deno.test('erases only for the database, never for a caller without its secret', async () => {
  const closed = { createAdminClient: () => { throw new Error('must not be reached'); } };
  await withSecret(SECRET, async () => {
    for (const authorization of [undefined, 'Bearer wrong', 'Bearer ']) {
      assertEquals((await handleEraseDeletedImages(context(authorization), closed)).status, 401);
    }
    assertEquals((await handleEraseDeletedImages(context(`Bearer ${SECRET}`, null), closed)).status, 503);
  });
  await withSecret(null, async () => {
    assertEquals((await handleEraseDeletedImages(context('Bearer x'), closed)).status, 500);
  });
});

Deno.test('reports what left Storage, and a refusal as a failed call', async () => {
  await withSecret(SECRET, async () => {
    const done = await handleEraseDeletedImages(context(`Bearer ${SECRET}`), admin());
    assertEquals([done.status, await done.json()], [200, { ok: true, erased: 1, failed: 0 }]);
    const refused = await handleEraseDeletedImages(context(`Bearer ${SECRET}`), admin(new Error('down')));
    assertEquals([refused.status, await refused.json()], [502, { ok: false, erased: 0, failed: 1 }]);
  });
});
