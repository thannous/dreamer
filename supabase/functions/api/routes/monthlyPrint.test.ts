import { assertEquals, assert } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { handleGenerateImage } from './images.ts';
import type { ApiContext } from '../types.ts';

const design = {
  action: 'create', owner: 'demo', year: 2025, month: 8, offset: -120, setting: 'forest',
  figure: 'door', ink: 'jade', horizon: 'rose', variation: 2,
};

function studio() {
  const files = new Set<string>();
  const prompts: string[] = [];
  let denies = false;
  let spent = false;
  let fail = false;
  let admissions = 0;
  const bucket = {
    list: (prefix: string, query: { search: string }) => ({
      data: [...files].filter(path => path.startsWith(prefix + '/' + query.search))
        .map(path => ({
          name: path.substring(prefix.length + 1),
          created_at: path.endsWith('-pending-0.png') ? new Date(0).toISOString() : new Date().toISOString(),
        })),
    }),
    upload: (key: string, _bytes: Uint8Array, opts: { upsert: boolean }) => {
      assertEquals(opts.upsert, false);
      if (files.has(key)) return { error: 'conflict' };
      files.add(key);
      return { data: { path: key } };
    },
    remove: (keys: string[]) => { for (const key of keys) files.delete(key); },
    createSignedUrls: (paths: string[]) => ({ data: paths.map(path => ({ path, signedUrl: 'signed/' + path })) }),
  };
  const history = {
    select() { return this; }, eq() { return this; }, neq() { return this; },
    gt() { return this; }, order() { return this; },
    limit() { return { data: spent ? Array(10).fill({ created_at: new Date().toISOString() }) : [] }; },
  };
  const call = (overrides: Record<string, unknown> = {}, tier = 'plus', owner: string | null = 'demo') => {
    const ctx: ApiContext = {
      req: new Request('https://example.test/functions/v1/api/generateImage', {
        method: 'POST', body: JSON.stringify({ monthlyPrint: { ...design, ...overrides } }),
      }),
      user: owner ? { id: owner } : null,
      supabase: { rpc: () => ({ data: tier }) },
      supabaseUrl: 'https://example.test', supabaseServiceRoleKey: 'dummy', storageBucket: 'dream-images',
    };
    return handleGenerateImage(ctx, {
      createAdminClient: (() => ({ from: () => history, storage: { from: () => bucket } })) as never,
      admitRequest: async () => {
        admissions++;
        return denies ? new Response(null, { status: 429 }) : { tier: 'plus', actorClass: 'PLUS' };
      },
      paintPrint: async prompt => {
        prompts.push(prompt);
        if (fail) throw new Error('test-only image failure');
        return new Uint8Array([0, 1, 2]);
      },
    });
  };
  return {
    call, files, prompts, admissions: () => admissions,
    limits: (daily: boolean, admission: boolean) => { spent = daily; denies = admission; },
    fail: (value: boolean) => { fail = value; },
  };
}

Deno.test('a gallery read and duplicate submissions never spend twice or mix months and owners', async () => {
  const s = studio();
  const gallery = () => s.call({ action: 'gallery' });
  assertEquals(await (await gallery()).json(), { images: {} });
  const result = await Promise.all([s.call(), s.call()]);
  assertEquals(result.map(r => r.status).sort(), [200, 409]);
  assertEquals((await s.call()).status, 200);
  assertEquals(s.admissions(), 1);
  assertEquals(s.prompts.length, 1);
  assertEquals([...s.files], ['demo/monthly-print-2025-08.jpg']);
  assertEquals((await s.call({ month: 9 })).status, 200);
  assertEquals(s.prompts.length, 2);
  assertEquals(await (await gallery()).json(), {
    images: { 8: 'signed/demo/monthly-print-2025-08.jpg', 9: 'signed/demo/monthly-print-2025-09.jpg' },
  });
  assertEquals(await (await s.call({ action: 'gallery', year: 2024 })).json(), { images: {} });
  assertEquals(await (await s.call({ action: 'gallery', owner: 'second' }, 'plus', 'second')).json(), { images: {} });
});

Deno.test('two devices can recover an interrupted print without taking a fresh reservation', async () => {
  const s = studio();
  s.files.add('demo/monthly-print-2025-08-pending-0.png');
  s.files.add('demo/monthly-print-2025-08-pending-1.png');
  assertEquals((await s.call()).status, 409);
  assertEquals(s.admissions(), 0);
  s.files.delete('demo/monthly-print-2025-08-pending-1.png');
  const result = await Promise.all([s.call(), s.call()]);
  assertEquals(result.map(r => r.status).sort(), [200, 409]);
  assertEquals(s.prompts.length, 1);
  assertEquals([...s.files], ['demo/monthly-print-2025-08.jpg']);
});

Deno.test('prints check the account and month, reject unknown recipes and never interpolate client text', async () => {
  const s = studio();
  assertEquals((await s.call({}, 'free')).status, 402);
  assertEquals((await s.call({}, 'plus', null)).status, 403);
  assertEquals((await s.call({}, 'plus', 'different')).status, 403);
  for (const invalid of [{ year: 9999 }, { month: 0 }, { month: 13 }, { variation: -1 }, { figure: 'constructor' },
    { setting: 'untrusted text' }, { ink: '__proto__' }, { offset: -841 }]) {
    assertEquals((await s.call(invalid)).status, 400);
  }
  assertEquals(s.prompts.length, 0);
  assertEquals((await s.call({ transcript: 'private', title: 'private', personalKey: 'private' })).status, 200);
  assert(!s.prompts[0].includes('private'));
  assert(!s.prompts[0].includes('demo'));
  assert(s.prompts[0].includes('door') && s.prompts[0].includes('pines'));
});

Deno.test('daily ceiling, admission and provider failures release the reservation', async () => {
  const s = studio();
  s.limits(true, false);
  assertEquals((await s.call()).status, 429);
  assertEquals(s.admissions(), 0);
  s.limits(false, true);
  assertEquals((await s.call()).status, 429);
  assertEquals(s.prompts.length, 0);
  assertEquals(s.files.size, 0);
  s.limits(false, false);
  s.fail(true);
  assert((await s.call()).status >= 400);
  assertEquals(s.files.size, 0);
  s.fail(false);
  assertEquals((await s.call()).status, 200);
  assertEquals(s.files.size, 1);
});
