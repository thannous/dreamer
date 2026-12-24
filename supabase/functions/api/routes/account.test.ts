import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

import { handleDeleteAccount } from './account.ts';

function context(overrides: Record<string, unknown> = {}) {
  return {
    req: new Request('https://example.supabase.co/api/account', { method: 'DELETE' }),
    user: { id: '00000000-0000-4000-8000-0000000000aa' },
    supabase: {},
    supabaseUrl: 'https://example.supabase.co',
    supabaseServiceRoleKey: 'service-role-test-key',
    storageBucket: 'dream-images',
    ...overrides,
  };
}

Deno.test('/account deletion requires an authenticated user', async () => {
  const res = await handleDeleteAccount(context({ user: null }) as never);
  assertEquals(res.status, 401);
  assertEquals(await res.json(), { error: 'Unauthorized' });
});

Deno.test('/account deletion is unavailable without a service role key', async () => {
  const res = await handleDeleteAccount(context({ supabaseServiceRoleKey: null }) as never);
  assertEquals(res.status, 503);
  assertEquals(await res.json(), { error: 'Service unavailable' });
});

type FakeAdminResults = {
  adoptions?: { fingerprint_hash: string; adopted_at: string }[];
  adoptionsError?: { code: string } | null;
  listError?: { message: string } | null;
  removeError?: { message: string } | null;
  quotaError?: { code: string } | null;
  deleteUserError?: { message: string } | null;
  identities?: { provider: string; identity_data?: { sub: string } }[];
  privateAppleToken?: string | null;
  privateAppleTokenError?: { message: string } | null;
};

function fakeAdminClient(results: FakeAdminResults = {}) {
  const calls: string[] = [];
  let listCalls = 0;
  const factory = (_url: string, _key: string) => {
    calls.push('factory');
    return {
      storage: {
        from: (bucket: string) => ({
          list: (prefix: string, _options: unknown) => {
            listCalls += 1;
            calls.push(`storage.list:${bucket}:${prefix}`);
            if (results.listError) return Promise.resolve({ data: null, error: results.listError });
            // First page holds one object, second page is empty: deletion terminates.
            const data = listCalls === 1 ? [{ id: 'obj-1', name: 'dream.png' }] : [];
            return Promise.resolve({ data, error: null });
          },
          remove: (paths: string[]) => {
            calls.push(`storage.remove:${paths.join(',')}`);
            return Promise.resolve({ error: results.removeError ?? null });
          },
        }),
      },
      from: (table: string) => ({
        select: () => ({
          eq: (column: string, value: string) => {
            calls.push(`db.select:${table}.${column}=${value}`);
            return Promise.resolve({ data: results.adoptionsError ? null : results.adoptions ?? [], error: results.adoptionsError ?? null });
          },
        }),
        delete: () => ({
          eq: (column: string, value: string) => {
            calls.push(`db.delete:${table}.${column}=${value}`);
            return Promise.resolve({ error: results.quotaError ?? null });
          },
        }),
      }),
      rpc: (name: string, args: { p_user_id: string }) => {
        calls.push(`rpc:${name}:${args.p_user_id}`);
        return Promise.resolve({ data: results.privateAppleToken ?? null, error: results.privateAppleTokenError ?? null });
      },
      auth: {
        admin: {
          getUserById: (id: string) => {
            calls.push(`auth.getUserById:${id}`);
            return Promise.resolve({
              data: {
                user: {
                  id,
                  identities: results.identities ?? [],
                  app_metadata: {},
                },
              },
              error: null,
            });
          },
          deleteUser: (id: string) => {
            calls.push(`auth.deleteUser:${id}`);
            return Promise.resolve({ error: results.deleteUserError ?? null });
          },
        },
      },
    };
  };
  return { factory, calls };
}

const USER_ID = '00000000-0000-4000-8000-0000000000aa';

Deno.test('/account deletion removes storage, prepared paintings included, quota rows, then the auth user', async () => {
  const { factory, calls } = fakeAdminClient();
  const res = await handleDeleteAccount(context() as never, factory);
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { deleted: true });
  assertEquals(calls, [
    'factory',
    `auth.getUserById:${USER_ID}`,
    `db.select:guest_image_adoptions.user_id=${USER_ID}`,
    `storage.list:dream-images:${USER_ID}/`,
    `storage.remove:${USER_ID}/dream.png`,
    `storage.list:dream-images:${USER_ID}/`,
    // The paintings of prepared analyses, kept out of the account's own prefix.
    `storage.list:dream-images:previews/${USER_ID}/`,
    `db.delete:quota_usage.user_id=${USER_ID}`,
    `auth.deleteUser:${USER_ID}`,
  ]);
});

Deno.test('/account deletion stops before touching the auth user when storage fails', async () => {
  const { factory, calls } = fakeAdminClient({ listError: { message: 'boom' } });
  const res = await handleDeleteAccount(context() as never, factory);
  assertEquals(res.status, 500);
  assertEquals(await res.json(), { error: 'Deletion failed' });
  assertEquals(calls.includes('auth.deleteUser:' + USER_ID), false);
  assertEquals(calls.some((call) => call.startsWith('db.delete:')), false);
});

Deno.test('/account deletion stops before the auth user when quota deletion fails', async () => {
  const { factory, calls } = fakeAdminClient({ quotaError: { code: 'XX000' } });
  const res = await handleDeleteAccount(context() as never, factory);
  assertEquals(res.status, 500);
  assertEquals(await res.json(), { error: 'Deletion failed' });
  assertEquals(calls.includes('auth.deleteUser:' + USER_ID), false);
});

Deno.test('/account deletion reports a failure when the auth deletion fails', async () => {
  const { factory } = fakeAdminClient({ deleteUserError: { message: 'nope' } });
  const res = await handleDeleteAccount(context() as never, factory);
  assertEquals(res.status, 500);
  assertEquals(await res.json(), { error: 'Deletion failed' });
});

Deno.test('/account deletion revokes Apple tokens before deleting an Apple user', async () => {
  const { factory, calls } = fakeAdminClient({
    identities: [{ provider: 'apple' }],
    privateAppleToken: 'apple-refresh',
  });
  const revokeCalls: { refreshToken?: string | null }[] = [];
  const res = await handleDeleteAccount(context() as never, factory, async (input) => {
    revokeCalls.push(input);
    calls.push('apple.revoke');
  });
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { deleted: true });
  assertEquals(revokeCalls, [{ refreshToken: 'apple-refresh' }]);
  assertEquals(calls.includes(`auth.getUserById:${USER_ID}`), true);
  assertEquals(calls.includes(`auth.deleteUser:${USER_ID}`), true);
  assertEquals(calls.indexOf(`rpc:read_apple_refresh_token:${USER_ID}`) < calls.indexOf('apple.revoke'), true);
  // Revoked before anything is deleted, so a refusal leaves the account whole.
  assertEquals(calls.indexOf('apple.revoke') < calls.indexOf(`storage.list:dream-images:${USER_ID}/`), true);
  assertEquals(calls.indexOf('apple.revoke') < calls.indexOf(`auth.deleteUser:${USER_ID}`), true);
});

Deno.test('/account deletion skips Apple revoke for non-Apple users', async () => {
  const { factory } = fakeAdminClient({ identities: [{ provider: 'google' }] });
  let revoked = false;
  const res = await handleDeleteAccount(context() as never, factory, async () => {
    revoked = true;
  });
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { deleted: true });
  assertEquals(revoked, false);
});

Deno.test('/account deletion deletes nothing when Apple revoke fails', async () => {
  const { factory, calls } = fakeAdminClient({
    identities: [{ provider: 'apple' }],
    privateAppleToken: 'apple-refresh',
  });
  const res = await handleDeleteAccount(context() as never, factory, async () => {
    throw new Error('Apple token revocation is not configured');
  });
  assertEquals(res.status, 503);
  assertEquals(await res.json(), { error: 'Apple token revocation failed' });
  assertEquals(calls.some((call) => call.startsWith('storage.')), false);
  assertEquals(calls.some((call) => call.startsWith('db.delete:')), false);
  assertEquals(calls.includes(`auth.deleteUser:${USER_ID}`), false);
});

// Isolation gap: real Apple provider failures cannot be safely forced by a local
// Auth journey. These cases protect fail-closed deletion without provider calls.
Deno.test('/account preserves the Apple user when private credentials cannot be read', async () => {
  const { factory, calls } = fakeAdminClient({
    identities: [{ provider: 'apple' }],
    privateAppleTokenError: { message: 'private storage unavailable' },
  });
  let revoked = false;
  const res = await handleDeleteAccount(context() as never, factory, async () => { revoked = true; });
  assertEquals(res.status, 503);
  assertEquals(await res.json(), { error: 'Apple token revocation failed' });
  assertEquals(revoked, false);
  assertEquals(calls.some((call) => call.startsWith('storage.')), false);
  assertEquals(calls.includes(`auth.deleteUser:${USER_ID}`), false);
});

function deleteRequest(body: unknown) {
  return new Request('https://example.supabase.co/api/account', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

// No refresh token is kept when the Apple exchange failed at sign-in (secrets missing).
Deno.test('/account asks the app for a fresh Apple authorization when none was kept, deleting nothing', async () => {
  const { factory, calls } = fakeAdminClient({ identities: [{ provider: 'apple' }], privateAppleToken: null });
  let revoked = false;
  const res = await handleDeleteAccount(context() as never, factory, async () => { revoked = true; });
  assertEquals(res.status, 409);
  assertEquals(await res.json(), { error: 'Apple authorization required', code: 'apple_authorization_required' });
  assertEquals(revoked, false);
  assertEquals(calls.some((call) => call.startsWith('storage.')), false);
  assertEquals(calls.includes(`auth.deleteUser:${USER_ID}`), false);
});

Deno.test('/account revokes the token from a fresh Apple authorization, then deletes the account', async () => {
  const { factory, calls } = fakeAdminClient({ identities: [{ provider: 'apple', identity_data: { sub: 'apple-sub-1' } }], privateAppleToken: null });
  const exchanged: string[] = [];
  const revokeCalls: { refreshToken?: string | null }[] = [];
  const res = await handleDeleteAccount(
    context({ req: deleteRequest({ appleAuthorizationCode: ' fresh-code ' }) }) as never,
    factory,
    async (input) => { revokeCalls.push(input); calls.push('apple.revoke'); },
    async (code) => { exchanged.push(code); return { refreshToken: 'fresh-refresh', subject: 'apple-sub-1' }; },
  );
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { deleted: true });
  assertEquals(exchanged, ['fresh-code']);
  assertEquals(revokeCalls, [{ refreshToken: 'fresh-refresh' }]);
  assertEquals(calls.indexOf('apple.revoke') < calls.indexOf(`storage.list:dream-images:${USER_ID}/`), true);
  assertEquals(calls.includes(`auth.deleteUser:${USER_ID}`), true);
});

Deno.test('/account keeps everything when the fresh Apple authorization cannot be exchanged', async () => {
  const { factory, calls } = fakeAdminClient({ identities: [{ provider: 'apple' }], privateAppleToken: null });
  let revoked = false;
  const res = await handleDeleteAccount(
    context({ req: deleteRequest({ appleAuthorizationCode: 'expired-code' }) }) as never,
    factory,
    async () => { revoked = true; },
    () => Promise.reject(new Error('Apple token exchange failed (400)')),
  );
  assertEquals(res.status, 503);
  assertEquals(await res.json(), { error: 'Apple token revocation failed' });
  assertEquals(revoked, false);
  assertEquals(calls.some((call) => call.startsWith('storage.')), false);
  assertEquals(calls.includes(`auth.deleteUser:${USER_ID}`), false);
});

Deno.test('/account refuses a fresh Apple authorization from another Apple account, revoking and deleting nothing', async () => {
  const { factory, calls } = fakeAdminClient({ identities: [{ provider: 'apple', identity_data: { sub: 'apple-sub-1' } }], privateAppleToken: null });
  let revoked = false;
  const res = await handleDeleteAccount(
    context({ req: deleteRequest({ appleAuthorizationCode: 'other-code' }) }) as never,
    factory,
    async () => { revoked = true; },
    async () => ({ refreshToken: 'other-refresh', subject: 'apple-sub-2' }),
  );
  assertEquals(res.status, 403);
  assertEquals(await res.json(), { error: 'Apple account mismatch' });
  assertEquals(revoked, false);
  assertEquals(calls.some((call) => call.startsWith('storage.')), false);
  assertEquals(calls.includes(`auth.deleteUser:${USER_ID}`), false);
});

Deno.test('/account uses the kept Apple token over a code sent with the request', async () => {
  const { factory } = fakeAdminClient({ identities: [{ provider: 'apple' }], privateAppleToken: 'kept-refresh' });
  const revokeCalls: { refreshToken?: string | null }[] = [];
  let exchanged = false;
  const res = await handleDeleteAccount(
    context({ req: deleteRequest({ appleAuthorizationCode: 'fresh-code' }) }) as never,
    factory,
    async (input) => { revokeCalls.push(input); },
    async () => { exchanged = true; return { refreshToken: 'unused', subject: 'unused' }; },
  );
  assertEquals(res.status, 200);
  assertEquals(revokeCalls, [{ refreshToken: 'kept-refresh' }]);
  assertEquals(exchanged, false);
});

// A bucket that lists one folder level at a time, like Supabase Storage:
// files carry an id, folders have a null id and vanish once emptied.
function storageTree(paths: string[]) {
  const objects = new Set(paths);
  const listed: string[] = [];
  const storage = {
    from: (_bucket: string) => ({
      list: (prefix: string, _options: unknown) => {
        listed.push(prefix);
        const entries = new Map<string, { id: string | null; name: string }>();
        for (const path of objects) {
          if (!path.startsWith(prefix)) continue;
          const [name, ...rest] = path.slice(prefix.length).split('/');
          entries.set(name, { id: rest.length ? null : `id:${path}`, name });
        }
        return Promise.resolve({ data: [...entries.values()], error: null });
      },
      remove: (removed: string[]) => {
        removed.forEach((path) => objects.delete(path));
        return Promise.resolve({ error: null });
      },
    }),
  };
  return { storage, objects, listed };
}

Deno.test('/account deletion removes objects nested in folders under the user prefix', async () => {
  const otherUserObject = '00000000-0000-4000-8000-0000000000bb/kept.png';
  const tree = storageTree([
    `${USER_ID}/dream.png`,
    `${USER_ID}/nested/a.png`,
    `${USER_ID}/nested/deeper/b.png`,
    `${USER_ID}/nested/deeper/c.png`,
    `previews/${USER_ID}/painting.png`,
    `previews/${USER_ID}/drafts/older.png`,
    otherUserObject,
  ]);
  const { factory, calls } = fakeAdminClient();
  const res = await handleDeleteAccount(
    context() as never,
    (url, key) => ({ ...factory(url, key), storage: tree.storage })
  );
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { deleted: true });
  assertEquals([...tree.objects], [otherUserObject]);
  assertEquals(tree.listed.includes(`${USER_ID}/nested/deeper/`), true);
  assertEquals(calls.includes(`auth.deleteUser:${USER_ID}`), true);
});

// 130 pictures made before the last copy, then one made on the device since.
Deno.test('/account deletion removes the guest originals copied into the account, and no later one', async () => {
  const fingerprint = 'f'.repeat(64);
  const guest = `guest_${fingerprint}`;
  const made = new Map<string, string>(Array.from({ length: 130 }, (_, index) =>
    [`${guest}/${String(index).padStart(3, '0')}.png`, '2026-12-01T00:00:00Z'] as [string, string]));
  made.set(`${guest}/050-later.png`, '2026-12-20T00:00:00Z');
  const other = `guest_${'e'.repeat(64)}/kept.png`;
  made.set(other, '2026-12-01T00:00:00Z');
  const storage = {
    from: (_bucket: string) => ({
      list: async (prefix: string, options: { limit: number; offset?: number }) => {
        const folder = prefix.replace(/\/$/, '');
        const names = [...made.keys()].filter((path) => path.startsWith(`${folder}/`)).sort();
        const data = names.slice(options.offset ?? 0, (options.offset ?? 0) + options.limit)
          .map((path) => ({ id: path, name: path.slice(folder.length + 1), created_at: made.get(path) }));
        return { data, error: null };
      },
      remove: async (paths: string[]) => { paths.forEach((path) => made.delete(path)); return { error: null }; },
    }),
  };
  const { factory, calls } = fakeAdminClient({ adoptions: [{ fingerprint_hash: fingerprint, adopted_at: '2026-12-10T00:00:00Z' }] });
  const res = await handleDeleteAccount(context() as never, (url, key) => ({ ...factory(url, key), storage }));
  assertEquals(res.status, 200);
  assertEquals([...made.keys()].sort(), [other, `${guest}/050-later.png`].sort());
  assertEquals(calls.includes(`auth.deleteUser:${USER_ID}`), true);
});

Deno.test('/account deletion goes on without the adoption table, and stops when it cannot be read', async () => {
  for (const [code, status] of [['42P01', 200], ['PGRST205', 200], ['57014', 500]] as const) {
    const { factory, calls } = fakeAdminClient({ adoptionsError: { code } });
    const res = await handleDeleteAccount(context() as never, factory);
    assertEquals(res.status, status);
    assertEquals(calls.includes(`auth.deleteUser:${USER_ID}`), status === 200);
  }
});

Deno.test('/account deletion keeps the auth user when nesting exceeds the folder depth cap', async () => {
  const tree = storageTree([`${USER_ID}/${'f/'.repeat(10)}deep.png`]);
  const { factory, calls } = fakeAdminClient();
  const res = await handleDeleteAccount(
    context() as never,
    (url, key) => ({ ...factory(url, key), storage: tree.storage })
  );
  assertEquals(res.status, 500);
  assertEquals(await res.json(), { error: 'Deletion failed' });
  assertEquals(tree.objects.size, 1);
  assertEquals(calls.includes(`auth.deleteUser:${USER_ID}`), false);
});

Deno.test('appleSubjectOf reads the Apple user from an id_token and refuses one without it', async () => {
  const { appleSubjectOf } = await import('../lib/appleTokenRevoke.ts');
  const encode = (value: unknown) => btoa(JSON.stringify(value)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  assertEquals(appleSubjectOf(`${encode({ alg: 'RS256' })}.${encode({ sub: '001234.abcd.0042', aud: 'com.tanuki75.noctalia' })}.sig`), '001234.abcd.0042');
  let refused = 0;
  for (const token of [undefined, 'not-a-jwt', `${encode({})}.${encode({ aud: 'x' })}.sig`]) {
    try { appleSubjectOf(token); } catch { refused += 1; }
  }
  assertEquals(refused, 3);
});
