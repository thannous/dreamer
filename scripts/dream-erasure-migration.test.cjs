'use strict';
const { describe, it, before, after } = require('node:test');
const { expect } = require('expect');
const { applyMigration, replayMigrations } = require('./lib/migration-replay.cjs');

const ISOLATION = '20261224100000';
const ERASURE = '20261224101000';
const PREVIOUS = '20261214193000';
const OWNER = '00000000-0000-4000-8000-0000000000a1';
const OTHER = '00000000-0000-4000-8000-0000000000b2';
const FINGERPRINT = 'f'.repeat(64);
const uuid = (n) => `20000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const reference = (path) => `supabase-storage://dream-images/${path}`;
const signed = (path) => `https://example.supabase.co/storage/v1/object/sign/dream-images/${path}?token=a.b.c`;

/** Every tracked migration on synthetic accounts: the real triggers, constraints and grants. */
async function open(through) {
  const db = await replayMigrations({ through });
  await db.query('insert into auth.users (id, email) values ($1, $2), ($3, $4)', [OWNER, 'a@example.test', OTHER, 'b@example.test']);
  const rows = async (sql, params = []) => (await db.query(sql, params)).rows;
  const as = async (role, sub, run) => {
    await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ role, sub })]);
    await db.exec(`set role ${role}`);
    try { return await run(); } finally { await db.exec('reset role'); await db.query(`select set_config('request.jwt.claims', '', false)`); }
  };
  const syncAll = (mutations, user = OWNER) => as('authenticated', user, async () =>
    (await rows('select public.sync_dream_mutations($1::jsonb) as result', [JSON.stringify(mutations)]))[0].result);
  const change = (n, operation, payload) =>
    ({ mutation_id: `m${n}`, client_request_id: uuid(n), operation, entity_key: `d${n}`, payload });
  const sync = async (n, operation, payload, user) => (await syncAll([change(n, operation, payload)], user))[0];
  const receipt = async (n) => (await rows('select * from public.dream_sync_receipts where client_request_id = $1', [uuid(n)]))[0];
  const queued = async () => (await rows('select object_path from public.dream_image_erasures order by object_path')).map((row) => row.object_path);
  const service = (sql, params) => as('service_role', undefined, () => rows(sql, params));
  return { db, rows, as, sync, syncAll, change, receipt, queued, service };
}

describe('one refused dream change leaves the others saved', () => {
  let t;
  before(async () => { t = await open(ISOLATION); });
  after(() => t.db.close());

  it('answers for each change, saves the valid ones and says nothing of the writing', async () => {
    const secret = 'a very private dream';
    const results = await t.syncAll([
      t.change(1, 'create', { transcript: 'before' }),
      t.change(2, 'create', { transcript: secret, analysis_status: secret }),
      t.change(3, 'create', { transcript: secret, analysis_request_id: secret }),
      t.change(4, 'create', { transcript: secret, precise_theme: secret }),
      t.change(5, 'create', { transcript: 'after' }),
    ]);
    expect(results.map((entry) => entry.status)).toEqual(['ack', 'failed', 'failed', 'failed', 'ack']);
    expect(results.slice(1, 4).map((entry) => entry.error)).toEqual([
      'DREAM_CONSTRAINT_REFUSED: dreams_analysis_status_check',
      'DREAM_CHANGE_REFUSED: 22P02',
      'DREAM_CONSTRAINT_REFUSED: dreams_precise_theme_check',
    ]);
    expect(JSON.stringify(results.slice(1, 4))).not.toContain(secret);
    expect(results[1]).toMatchObject({ mutation_id: 'm2', client_request_id: uuid(2), operation: 'create' });
    expect((await t.rows('select transcript from public.dreams order by id')).map((row) => row.transcript)).toEqual(['before', 'after']);
    expect(await t.receipt(2)).toBeUndefined();
    // No receipt: the same request passes once its cause is gone, and is then replayed.
    const corrected = await t.sync(2, 'create', { transcript: secret });
    expect(corrected.status).toBe('ack');
    expect(await t.sync(2, 'create', { transcript: 'ignored' })).toEqual(corrected);
  });

  it('keeps our own refusal codes, and the refused dream as it was', async () => {
    const plain = await t.sync(10, 'create', { transcript: 'not analyzed' });
    await t.db.exec(`create function public.test_quota() returns trigger language plpgsql as $$
        begin if new.is_analyzed then raise exception 'QUOTA_ANALYSIS_LIMIT_REACHED' using errcode = 'P0001'; end if; return new; end $$;
      create trigger zz_test_quota before update on public.dreams for each row execute function public.test_quota();`);
    const [refused, renamed] = await t.syncAll([
      t.change(11, 'update', { remote_id: plain.remote_id, is_analyzed: true, analysis_status: 'done', title: 'lost' }),
      t.change(12, 'update', { remote_id: plain.remote_id, title: 'kept' }),
    ]);
    expect(refused).toMatchObject({ status: 'failed', error: 'QUOTA_ANALYSIS_LIMIT_REACHED' });
    expect(renamed).toMatchObject({ status: 'ack', dream: { title: 'kept', is_analyzed: false } });
    await t.db.exec('drop trigger zz_test_quota on public.dreams; drop function public.test_quota()');
  });

  it('still fails the whole call when the next try can pass as it is', async () => {
    await t.db.exec(`create function public.test_deadlock() returns trigger language plpgsql as $$
        begin if new.title = 'deadlock' then raise exception 'busy' using errcode = '40P01'; end if; return new; end $$;
      create trigger zz_test_deadlock before insert on public.dreams for each row execute function public.test_deadlock();`);
    await expect(t.syncAll([
      t.change(20, 'create', { transcript: 'undone with the call' }),
      t.change(21, 'create', { transcript: 'x', title: 'deadlock' }),
    ])).rejects.toMatchObject({ code: '40P01' });
    expect(await t.receipt(20)).toBeUndefined();
    await t.db.exec('drop trigger zz_test_deadlock on public.dreams; drop function public.test_deadlock()');
  });

  it('keeps the function closed to visitors', async () => {
    await expect(t.as('anon', undefined, () => t.rows(`select public.sync_dream_mutations('[]')`))).rejects.toMatchObject({ code: '42501' });
  });
});

describe('deleting a dream deletes its copies', () => {
  it('leaves receipts without the dream, which a late creation cannot bring back', async () => {
    const t = await open(ERASURE);
    try {
      const created = await t.sync(1, 'create', { transcript: 'intimate', interpretation: 'reading' });
      await t.sync(2, 'update', { remote_id: created.remote_id, title: 'second copy' });
      const kept = await t.sync(3, 'create', { transcript: 'kept' });
      expect((await t.receipt(2)).response.dream.transcript).toBe('intimate');
      expect((await t.sync(4, 'delete', { remote_id: created.remote_id })).status).toBe('ack');
      const all = JSON.stringify(await t.rows('select * from public.dream_sync_receipts'));
      expect(all).not.toContain('intimate');
      expect(all).not.toContain('reading');
      expect((await t.receipt(3)).response.dream.id).toBe(kept.remote_id);
      // A phone that never got the answer sends its creation again.
      expect(await t.sync(1, 'create', { transcript: 'intimate' }))
        .toEqual({ mutation_id: 'm1', client_request_id: uuid(1), operation: 'create', status: 'ack', remote_id: created.remote_id });
      expect((await t.rows('select transcript from public.dreams')).map((row) => row.transcript)).toEqual(['kept']);
      // Deleting the account still works, and leaves no receipt.
      await t.db.query('delete from auth.users where id = $1', [OWNER]);
      expect(await t.rows('select 1 from public.dream_sync_receipts')).toEqual([]);
    } finally { await t.db.close(); }
  });

  it('queues only the pictures of its account, and spares one another dream shows', async () => {
    const t = await open(ERASURE);
    try {
      await t.db.query('insert into public.guest_image_adoptions (user_id, fingerprint_hash) values ($1, $2)', [OWNER, FINGERPRINT]);
      const add = async (n, imageUrl) => (await t.sync(n, 'create', { transcript: `dream ${n}`, image_url: imageUrl })).remote_id;
      const shared = reference(`${OWNER}/shared.webp`);
      const ids = [
        await add(1, reference(`${OWNER}/dream-1.webp`)),
        await add(2, signed(`${OWNER}/1700-abc.png`)),
        await add(3, signed(`guest_${FINGERPRINT}/2.png`)),
        await add(4, shared),
        await add(5, signed(`previews/${OWNER}/p.png`)),
        // Links the account wrote to pictures that are not its own.
        await add(6, reference(`${OTHER}/dream-9.webp`)),
        await add(7, signed(`guest_${'e'.repeat(64)}/2.png`)),
        await add(8, reference(`${OWNER}/../${OTHER}/dream-9.webp`)),
        await add(9, 'https://example.test/elsewhere.png'),
        await add(10, null),
      ];
      await add(11, shared);
      await t.db.query(`insert into public.ai_jobs (user_id, dream_id, job_type, status, request_payload, result_payload, client_request_id)
        values ($1, $2, 'generate_image', 'succeeded', $3, $4, 'r1')`,
      [OWNER, ids[0], { pendingImageUrl: signed(`${OWNER}/held.png`) }, { imageUrl: signed(`${OWNER}/former.png`) }]);
      await t.db.query(`insert into public.analysis_previews (user_id, dream_id, status, lang, transcript_sha256, image_status, image_path, band_path)
        values ($1, $2, 'used', 'fr', $3, 'used', $4, $5)`,
      [OWNER, ids[4], 'a'.repeat(64), `previews/${OWNER}/p.png`, `previews/${OWNER}/p-band.jpg`]);

      await t.sync(50, 'delete', { remote_id: ids[0] });
      // A direct Data API deletion goes the same way.
      await t.as('authenticated', OWNER, () => t.rows('delete from public.dreams where id = any($1)', [ids.slice(1)]));
      const own = [
        `${OWNER}/1700-abc.png`, `${OWNER}/2.png`, `${OWNER}/dream-1.webp`, `${OWNER}/former.png`, `${OWNER}/held.png`, `${OWNER}/shared.webp`,
        `guest_${FINGERPRINT}/2.png`, `previews/${OWNER}/p-band.jpg`, `previews/${OWNER}/p.png`,
      ].sort();
      expect((await t.queued()).sort()).toEqual(own);

      const claim = async (limit) => (await t.service('select public.claim_dream_image_erasures($1) as path', [limit])).map((row) => row.path);
      expect(await claim(200)).toEqual([]);
      await t.db.exec(`update public.dream_image_erasures set due_at = now() - interval '1 minute'`);
      expect(await claim(1)).toHaveLength(1);
      expect(await claim(200)).toHaveLength(own.length - 2);
      expect(await t.queued()).not.toContain(`${OWNER}/shared.webp`);
      // Taken once: it comes back only if nobody says it is gone, later each time.
      expect(await claim(200)).toEqual([]);
      expect((await t.service('select public.finish_dream_image_erasures($1) as n', [[`${OWNER}/dream-1.webp`]]))[0].n).toBe(1);
      expect(await t.queued()).toHaveLength(own.length - 2);
      expect((await t.rows('select min(attempts) as least, max(attempts) as most from public.dream_image_erasures'))[0]).toEqual({ least: 1, most: 1 });
    } finally { await t.db.close(); }
  });

  it('resolves only the links that can show a due picture', async () => {
    const t = await open(ERASURE);
    try {
      await t.db.query(`insert into public.dreams (user_id, transcript, title, interpretation, shareable_quote, dream_type, image_url)
        select $1::uuid, 'dream', '', '', '', 'Symbolic Dream', 'supabase-storage://dream-images/' || $1 || '/kept-' || n || '.webp' from generate_series(1, 200) n`, [OWNER]);
      await t.db.query(`insert into public.dream_image_erasures (object_path, user_id, due_at)
        select $1 || '/' || case when n = 1 then 'kept-1' else 'gone-' || n end || '.webp', $1::uuid, now() from generate_series(1, 200) n`, [OWNER]);
      // Resolving every link for every picture took seconds, enough for the hourly call to time out for good.
      await t.db.exec(`set track_functions = 'all'; begin`);
      await t.rows('select public.claim_dream_image_erasures(500)');
      const [{ calls }] = await t.rows(`select coalesce(sum(calls), 0)::int as calls from pg_stat_xact_user_functions where funcname = 'dream_image_objects'`);
      await t.db.exec('commit');
      expect(calls).toBeLessThanOrEqual(1);
      expect(await t.queued()).toHaveLength(199);
      expect(await t.queued()).not.toContain(`${OWNER}/kept-1.webp`);
    } finally { await t.db.close(); }
  });

  it('clears what earlier deletions left, and nothing of the dreams still there', async () => {
    const t = await open(PREVIOUS);
    try {
      await t.db.query(`insert into public.device_account_links (fingerprint_hash, user_id, integrity_provider, account_created_at)
        values ($1, $2, 'unknown', now())`, [FINGERPRINT, OWNER]);
      const gone = await t.sync(1, 'create', { transcript: 'gone', image_url: signed(`guest_${FINGERPRINT}/g.png`) });
      const kept = await t.sync(2, 'create', { transcript: 'kept', image_url: reference(`${OWNER}/kept.webp`) });
      await t.sync(3, 'delete', { remote_id: gone.remote_id });
      expect((await t.receipt(1)).response.dream.transcript).toBe('gone');

      await applyMigration(t.db, ISOLATION);
      await applyMigration(t.db, ERASURE);

      expect((await t.receipt(1)).response).toEqual({ mutation_id: 'm1', client_request_id: uuid(1), operation: 'create', status: 'ack', remote_id: gone.remote_id });
      expect((await t.receipt(2)).response).toEqual(kept);
      expect(await t.queued()).toEqual([`${OWNER}/g.png`, `guest_${FINGERPRINT}/g.png`]);
      const adoptions = await t.rows('select user_id, fingerprint_hash from public.guest_image_adoptions');
      expect(adoptions).toEqual([{ user_id: OWNER, fingerprint_hash: FINGERPRINT }]);
    } finally { await t.db.close(); }
  });

  it('empties the Lucid receipts of a deleted observation only', async () => {
    const t = await open(ERASURE);
    try {
      const send = (n, key, operation, revision, text) => t.as('authenticated', OWNER, async () =>
        (await t.rows('select public.sync_lucid_trainer_mutations($1::jsonb) as result', [JSON.stringify([{
          mutation_id: `m${n}`, client_request_id: uuid(n), entity_type: 'experiment', entity_key: key, operation,
          base_revision: revision, client_updated_at: '2026-12-24T08:00:00Z',
          payload: { entity: { entityType: 'experiment', entityKey: key, value: { notes: text } } },
        }])]))[0].result[0]);
      expect(await send(1, 'a', 'upsert', null, 'intimate')).toMatchObject({ status: 'ack', remote_revision: '1' });
      expect(await send(2, 'b', 'upsert', null, 'kept')).toMatchObject({ status: 'ack' });
      expect(await send(3, 'a', 'delete', '1')).toMatchObject({ status: 'ack', remote_revision: '2' });
      const receipts = JSON.stringify(await t.rows('select result from public.lucid_trainer_sync_receipts'));
      expect(receipts).not.toContain('intimate');
      expect(receipts).toContain('kept');
      expect(await send(1, 'a', 'upsert', null, 'intimate')).toEqual({ mutation_id: 'm1', status: 'ack', remote_revision: '1' });
      expect((await t.rows(`select value, deleted_at is not null as deleted from public.lucid_trainer_entities where entity_key = 'a'`))[0])
        .toEqual({ value: null, deleted: true });
    } finally { await t.db.close(); }
  });

  it('opens nothing to accounts or visitors, and calls the server only when a picture is due', async () => {
    const t = await open(ERASURE);
    try {
      const refused = [
        'select * from public.dream_image_erasures', 'select * from public.guest_image_adoptions',
        'select public.claim_dream_image_erasures(1)', `select public.finish_dream_image_erasures('{}')`,
        `select public.dream_image_objects('${OWNER}', '')`,
      ];
      for (const role of ['anon', 'authenticated']) {
        for (const sql of refused) await expect(t.as(role, OWNER, () => t.rows(sql))).rejects.toMatchObject({ code: '42501' });
      }
      const [job] = await t.rows(`select command from cron.job where jobname = 'erase_deleted_dream_images_hourly'`);
      await t.db.query(`insert into vault.decrypted_secrets values ('revenuecat_reconcile_secret', 'synthetic')`);
      expect(await t.rows(job.command)).toEqual([]);
      await t.db.query(`insert into public.dream_image_erasures (object_path, user_id, due_at) values ('x', $1, now())`, [OWNER]);
      expect(await t.rows(job.command)).toHaveLength(1);
    } finally { await t.db.close(); }
  });
});
