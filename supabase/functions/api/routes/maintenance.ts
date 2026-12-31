import { createClient } from 'jsr:@supabase/supabase-js@2.120.1';

import { timingSafeEqual } from '../../_shared/timingSafeEqual.ts';
import { eraseQueuedDreamImages } from '../lib/dreamImageErasure.ts';
import { jsonResponse } from '../lib/http.ts';
import { getReconcileSecret } from '../services/revenuecat.ts';
import type { ApiContext } from '../types.ts';

type Dependencies = {
  // deno-lint-ignore no-explicit-any
  createAdminClient?: (url: string, key: string) => any;
};

/**
 * Called every hour by the database (20261224101000) when pictures of deleted
 * dreams are due. It carries the secret of the database's scheduled calls, the
 * one the nightly subscription check already uses.
 */
export async function handleEraseDeletedImages(ctx: ApiContext, deps: Dependencies = {}): Promise<Response> {
  const secret = getReconcileSecret();
  if (!secret) return jsonResponse({ error: 'Scheduled calls are not configured' }, 500);
  const provided = (ctx.req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!provided || !timingSafeEqual(provided, secret)) return jsonResponse({ error: 'Invalid authentication' }, 401);
  if (!ctx.supabaseServiceRoleKey) return jsonResponse({ error: 'Service unavailable' }, 503);

  const createAdmin = deps.createAdminClient ?? ((url: string, key: string) =>
    createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } }));
  try {
    const result = await eraseQueuedDreamImages(createAdmin(ctx.supabaseUrl, ctx.supabaseServiceRoleKey), ctx.storageBucket);
    // Counts only: a path holds an account id.
    console.log('[api] /maintenance/erase-deleted-images', result);
    return jsonResponse({ ok: result.failed === 0, ...result }, result.failed ? 502 : 200);
  } catch {
    console.error('[api] /maintenance/erase-deleted-images failed');
    return jsonResponse({ error: 'Erasure failed' }, 500);
  }
}
