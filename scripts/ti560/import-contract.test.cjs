const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');

const migrations = path.join(__dirname, '../../supabase/migrations');
const read = (name) => fs.readFileSync(path.join(migrations, name), 'utf8');
const scope = read('20260909010000_scope_oauth_product_access.sql');
const imports = read('20260909020000_journal_import_grants.sql');

const OWNER = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000002';

// Synthetic PostgreSQL run of the journal import RPCs: the product registry and
// resolver come from the scope migration, auth and dreams are minimal stand-ins.
async function database() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.jwt() returns jsonb language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
    $$;
    create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
    create table public.dreams (
      id bigint primary key, user_id uuid not null, client_request_id text, revision_id uuid default gen_random_uuid(),
      created_at timestamptz not null default now(), transcript text,
      image_url text, audio_url text, interpretation text, analysis jsonb
    );
    insert into auth.users values ('${OWNER}'), ('${OTHER}');
  `);
  // Only the registry and the resolver: the rest of the scope migration targets tables stubbed out here.
  await db.exec(scope.slice(0, scope.indexOf('-- Remove unused DDL-like')));
  await db.exec(imports);
  await db.exec(`insert into app_authorization_private.oauth_clients values
    ('journal-app', 'journal'), ('lucid-app', 'lucid'), ('lucid-other', 'lucid')`);
  const as = (sub, clientId) => db.exec(`select set_config('request.jwt.claims', '${JSON.stringify(
    clientId === undefined ? { sub } : { sub, client_id: clientId })}', false)`);
  const call = async (statement, params) => (await db.query(`select ${statement} as result`, params)).rows[0].result;
  const grant = async (selected = null) => {
    await as(OWNER, 'journal-app');
    return call('public.create_journal_import_grant($1, $2)', ['lucid-app', selected]);
  };
  const page = (cursor, limit = 100) => call('public.read_journal_import_page($1, $2)', [cursor, limit]);
  const seed = (ids, user = OWNER) => db.query(
    `insert into public.dreams (id, user_id, client_request_id, transcript, image_url, audio_url, interpretation, analysis)
     select id, $2, 'req-' || id, 'dream ' || id, 'img', 'audio', 'meaning', '{"health":1}'::jsonb
     from unnest($1::bigint[]) as id`, [ids, user]);
  return { db, as, call, grant, page, seed };
}

const refused = (promise, code = '42501') => assert.rejects(promise, (error) => error.code === code);

test('grant lifetime and identity are server controlled', { timeout: 30000 }, async () => {
  const { db, as, call, grant, page, seed } = await database();
  try {
    await seed([1, 2]);
    const before = Date.now();
    const created = await grant();
    const lifetime = new Date(created.expiresAt).getTime() - before;
    assert.ok(lifetime > 14 * 60_000 && lifetime <= 15 * 60_000 + 5_000, `lifetime ${lifetime} ms`);
    const stored = await db.query('select owner_uid, source_client_id, destination_client_id from app_authorization_private.journal_import_grants');
    assert.deepEqual(stored.rows, [{ owner_uid: OWNER, source_client_id: 'journal-app', destination_client_id: 'lucid-app' }]);

    // Only the owner, through the destination Lucid client, reads the grant.
    await as(OWNER, 'lucid-app');
    assert.equal((await page(created.cursor)).items.length, 2);
    await as(OTHER, 'lucid-app');
    await refused(page(created.cursor));
    await as(OWNER, 'lucid-other');
    await refused(page(created.cursor));
    // A legacy token without client_id has no import access on either side.
    await as(OWNER);
    await refused(page(created.cursor));
    await refused(call('public.create_journal_import_grant($1)', ['lucid-app']));

    // Only the source client of the owner revokes, and a revoked grant is refused.
    const revocable = await grant();
    await as(OTHER, 'journal-app');
    await refused(call('public.revoke_journal_import_grant($1)', [revocable.grantId]));
    await as(OWNER, 'journal-app');
    assert.equal(await call('public.revoke_journal_import_grant($1)', [revocable.grantId]), true);
    await as(OWNER, 'lucid-app');
    await refused(page(revocable.cursor));

    // An expired grant is refused, as is one whose source client was deregistered.
    const expiring = await grant();
    await db.query(`update app_authorization_private.journal_import_grants
      set expires_at = clock_timestamp() - interval '1 second' where id = $1`, [expiring.grantId]);
    await as(OWNER, 'lucid-app');
    await refused(page(expiring.cursor));
    const orphan = await grant();
    await db.exec(`delete from app_authorization_private.oauth_clients where client_id = 'journal-app'`);
    await as(OWNER, 'lucid-app');
    await refused(page(orphan.cursor));
  } finally {
    await db.close();
  }
});

test('opaque cursor stores boundaries and no copied dream content', { timeout: 30000 }, async () => {
  const { db, as, grant, page, seed } = await database();
  try {
    const columns = await db.query(`select column_name from information_schema.columns
      where table_schema = 'app_authorization_private' and table_name = 'journal_import_cursors' order by column_name`);
    assert.deepEqual(columns.rows.map((row) => row.column_name),
      ['end_id', 'grant_id', 'id', 'last_id', 'next_cursor', 'processed', 'selected_row_ids']);

    await seed([1, 2, 3]);
    const created = await grant();
    await as(OWNER, 'lucid-app');
    const first = await page(created.cursor, 2);
    assert.deepEqual(first.items.map((item) => item.id), ['1', '2']);
    const stored = await db.query(`select last_id, end_id, selected_row_ids, processed
      from app_authorization_private.journal_import_cursors where id = $1`, [created.cursor]);
    assert.deepEqual(stored.rows, [{ last_id: 0, end_id: 2, selected_row_ids: [1, 2], processed: true }]);

    // A replayed cursor answers from its stored boundaries, never admitting a later dream.
    await db.query(`update public.dreams set transcript = 'edited' where id = 1`);
    await seed([4]);
    const replay = await page(created.cursor, 2);
    assert.deepEqual(replay.items.map((item) => [item.id, item.transcript]), [['1', 'edited'], ['2', 'dream 2']]);
    assert.equal(replay.nextCursor, first.nextCursor);
    const last = await page(first.nextCursor, 2);
    assert.deepEqual(last.items.map((item) => item.id), ['3']);
    assert.equal(last.done, true);

    const tooMany = Array.from({ length: 201 }, (_, index) => index + 1);
    await refused(db.query(`insert into app_authorization_private.journal_import_cursors (grant_id, selected_row_ids)
      values ($1, $2)`, [created.grantId, tooMany]), '23514');
  } finally {
    await db.close();
  }
});

test('projection excludes media and interpretation', { timeout: 30000 }, async () => {
  const { db, as, call, grant, page, seed } = await database();
  try {
    await seed([1]);
    const created = await grant();
    await as(OWNER, 'lucid-app');
    const { items } = await page(created.cursor);
    assert.deepEqual(Object.keys(items[0]).sort(), ['clientRequestId', 'createdAt', 'id', 'revision', 'transcript']);
    assert.equal(items[0].transcript, 'dream 1');

    await refused(page(created.cursor, 201), '22023');
    await refused(page(created.cursor, 0), '22023');
    await as(OWNER, 'journal-app');
    const tooMany = Array.from({ length: 10001 }, (_, index) => index + 1);
    await refused(call('public.create_journal_import_grant($1, $2)', ['lucid-app', tooMany]), '22023');
  } finally {
    await db.close();
  }
});
