-- Deleting a dream now deletes what the server still held of it.
--
-- 1. The sync receipts kept the whole dream (text, reading, conversation) in as
--    many copies as it had changes, until the account was deleted. The rows stay:
--    without its receipt, a creation sent again by a phone that was offline would
--    bring the deleted dream back. Only the copy of the dream leaves them.
-- 2. The Lucid receipts did the same with a deleted observation.
-- 3. Its illustration, its thumbnail and its prepared painting stayed in Storage.
--    Storage has no foreign keys and its files only leave through its API, so
--    their paths wait in a queue that the api function empties every hour
--    (POST /maintenance/erase-deleted-images). This replaces the choice written in
--    20261021235000, where they stayed until the account was deleted.
--
-- Both parts also clear what earlier deletions left behind.

create index if not exists dream_sync_receipts_user_dream_idx
  on public.dream_sync_receipts (user_id, dream_id);

-- Which guest folders were copied into which account, and until when. The copy
-- leaves the originals under guest_<fingerprint>/, where nothing named their new
-- owner: the account's deletion could not find them.
create table public.guest_image_adoptions (
  user_id uuid not null references auth.users(id) on delete cascade,
  fingerprint_hash text not null check (fingerprint_hash ~ '^[A-Za-z0-9_-]{8,128}$'),
  adopted_at timestamptz not null default now(),
  primary key (user_id, fingerprint_hash)
);

comment on table public.guest_image_adoptions is
  'Guest image folders copied into an account, so deleting a dream or the account also deletes the originals. Service role only.';

alter table public.guest_image_adoptions enable row level security;
revoke all on table public.guest_image_adoptions from public, anon, authenticated;
grant select on table public.guest_image_adoptions to service_role;

insert into public.guest_image_adoptions (user_id, fingerprint_hash, adopted_at)
select l.user_id, l.fingerprint_hash, l.last_seen_at
from public.device_account_links l
where l.fingerprint_hash ~ '^[A-Za-z0-9_-]{8,128}$'
on conflict (user_id, fingerprint_hash) do nothing;

create or replace function public.record_guest_image_adoption(p_user_id uuid, p_fingerprint text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.guest_image_adoptions as known (user_id, fingerprint_hash)
  values (p_user_id, p_fingerprint)
  on conflict (user_id, fingerprint_hash) do update set adopted_at = greatest(known.adopted_at, now());
$$;

revoke all on function public.record_guest_image_adoption(uuid, text) from public, anon, authenticated;
grant execute on function public.record_guest_image_adoption(uuid, text) to service_role;

create table public.dream_image_erasures (
  -- An object of the dream-images bucket. Its -thumb twin goes with it.
  object_path text primary key,
  -- No foreign key: the picture still has to go once the account is gone.
  user_id uuid not null,
  queued_at timestamptz not null default now(),
  -- A day's delay: a dream written again meanwhile, as when a person keeps their
  -- version of a dream deleted elsewhere, still finds its picture.
  due_at timestamptz not null default now() + interval '1 day',
  attempts integer not null default 0
);

create index dream_image_erasures_due_idx on public.dream_image_erasures (due_at);

comment on table public.dream_image_erasures is
  'Pictures of deleted dreams waiting to leave Storage. Service role only.';

alter table public.dream_image_erasures enable row level security;
revoke all on table public.dream_image_erasures from public, anon, authenticated;
grant select on table public.dream_image_erasures to service_role;

-- The objects a dream's image link names. The account writes image_url itself, so
-- a link only counts inside the account's own folders, or inside a guest folder
-- the server copied into that account: it can never name someone else's picture.
create or replace function public.dream_image_objects(p_user_id uuid, p_image_url text)
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  with link as (
    select substring(
      p_image_url
      from '^(?:supabase-storage://|https?://[^/?#]+/storage/v1/(?:object|render/image)/(?:sign|public|authenticated)/)dream-images/([A-Za-z0-9._/-]+)(?:[?#].*)?$'
    ) as path
  ),
  named as (
    select path, substring(path from '^guest_([A-Za-z0-9_-]{8,128})/') as fingerprint
    from link
    where path is not null and path !~ '(^|/)\.{1,2}(/|$)' and path !~ '//' and path !~ '/$'
  )
  select path from named
  where path like p_user_id::text || '/%' or path like 'previews/' || p_user_id::text || '/%'
  union
  -- A guest's link names the original; the account reads the copy.
  select unnest(array[path, p_user_id::text || substring(path from '/.*$')])
  from named
  where exists (
    select 1 from public.guest_image_adoptions a
    where a.user_id = p_user_id and a.fingerprint_hash = named.fingerprint
  );
$$;

revoke all on function public.dream_image_objects(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.dream_image_objects(uuid, text) to postgres;

create or replace function public.erase_copies_of_deleted_dream()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.dream_image_erasures (object_path, user_id)
  select distinct object_path, old.user_id
  from (
    select public.dream_image_objects(old.user_id, link.url) as object_path
    from (
      select old.image_url as url
      union
      -- pendingImageUrl: painted, and waiting for the reading to be written.
      select unnest(array[j.result_payload->>'imageUrl', j.request_payload->>'pendingImageUrl'])
      from public.ai_jobs j
      where j.dream_id = old.id and j.user_id = old.user_id
      union
      select r.response#>>'{dream,image_url}' from public.dream_sync_receipts r
      where r.user_id = old.user_id and r.dream_id = old.id
    ) link
    union
    select unnest(array[p.image_path, p.band_path]) from public.analysis_previews p
    where p.user_id = old.user_id and p.dream_id = old.id
  ) objects
  where object_path is not null
  on conflict (object_path) do nothing;

  update public.dream_sync_receipts r
  set response = r.response - 'dream'
  where r.user_id = old.user_id
    and r.dream_id = old.id
    and r.response ? 'dream';
  return old;
end;
$$;

revoke execute on function public.erase_copies_of_deleted_dream() from public, anon, authenticated, service_role;
grant execute on function public.erase_copies_of_deleted_dream() to postgres;

-- Before, not after: the dream's image jobs leave with it.
create trigger trg_erase_copies_of_deleted_dream
before delete on public.dreams
for each row
execute function public.erase_copies_of_deleted_dream();

-- What the hourly run may erase now. A picture another dream of the account still
-- shows leaves the queue instead. A path taken here comes back an hour later, then
-- later each time, unless finish_dream_image_erasures says it is gone.
create or replace function public.claim_dream_image_erasures(p_limit integer default 200)
returns setof text
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.dream_image_erasures e
  where e.due_at <= now()
    and exists (
      select 1 from public.dreams d
      where d.user_id = e.user_id
        and d.image_url is not null
        -- A shown object always keeps the file name of its link. This cheap test
        -- runs first and spares the function below for nearly every pair.
        and strpos(d.image_url, substring(e.object_path from '[^/]+$')) > 0
        and e.object_path in (select public.dream_image_objects(d.user_id, d.image_url))
    );
  return query
  with due as (
    select e.object_path
    from public.dream_image_erasures e
    where e.due_at <= now()
    order by e.due_at
    limit least(greatest(coalesce(p_limit, 200), 1), 500)
    for update skip locked
  )
  update public.dream_image_erasures e
  set attempts = e.attempts + 1,
    due_at = now() + interval '1 hour' * least(power(2, e.attempts), 168)
  from due
  where e.object_path = due.object_path
  returning e.object_path;
end;
$$;

create or replace function public.finish_dream_image_erasures(p_object_paths text[])
returns integer
language sql
security definer
set search_path = ''
as $$
  with gone as (
    delete from public.dream_image_erasures where object_path = any(p_object_paths) returning 1
  )
  select count(*)::integer from gone;
$$;

revoke all on function public.claim_dream_image_erasures(integer) from public, anon, authenticated;
revoke all on function public.finish_dream_image_erasures(text[]) from public, anon, authenticated;
grant execute on function public.claim_dream_image_erasures(integer) to service_role;
grant execute on function public.finish_dream_image_erasures(text[]) to service_role;

-- Dreams deleted before today: their receipts are the only trace of their pictures.
insert into public.dream_image_erasures (object_path, user_id)
select distinct objects.object_path, r.user_id
from public.dream_sync_receipts r
cross join lateral public.dream_image_objects(r.user_id, r.response#>>'{dream,image_url}') as objects(object_path)
where r.dream_id is not null
  and r.response ? 'dream'
  and not exists (select 1 from public.dreams d where d.id = r.dream_id and d.user_id = r.user_id)
on conflict (object_path) do nothing;

insert into public.dream_image_erasures (object_path, user_id)
select distinct objects.object_path, p.user_id
from public.analysis_previews p
cross join lateral unnest(array[p.image_path, p.band_path]) as objects(object_path)
where objects.object_path is not null
  and not exists (select 1 from public.dreams d where d.id = p.dream_id and d.user_id = p.user_id)
on conflict (object_path) do nothing;

update public.dream_sync_receipts r
set response = r.response - 'dream'
where r.response ? 'dream'
  and not exists (select 1 from public.dreams d where d.id = r.dream_id and d.user_id = r.user_id);

-- Lucid. A deleted entity keeps its row without its value; its receipts now do too.
create index if not exists lucid_trainer_sync_receipts_entity_idx
  on public.lucid_trainer_sync_receipts (
    user_id, (result#>>'{remote_entity,entityType}'), (result#>>'{remote_entity,entityKey}')
  )
  where result ? 'remote_entity';

create or replace function public.erase_receipts_of_deleted_lucid_entity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.lucid_trainer_sync_receipts r
  set result = r.result - 'remote_entity'
  where r.user_id = new.user_id
    and r.result ? 'remote_entity'
    and r.result#>>'{remote_entity,entityType}' = new.entity_type
    and r.result#>>'{remote_entity,entityKey}' = new.entity_key;
  return null;
end;
$$;

revoke execute on function public.erase_receipts_of_deleted_lucid_entity() from public, anon, authenticated, service_role;
grant execute on function public.erase_receipts_of_deleted_lucid_entity() to postgres;

create trigger trg_erase_receipts_of_deleted_lucid_entity
after update on public.lucid_trainer_entities
for each row
when (new.deleted_at is not null and old.deleted_at is null)
execute function public.erase_receipts_of_deleted_lucid_entity();

update public.lucid_trainer_sync_receipts r
set result = r.result - 'remote_entity'
from public.lucid_trainer_entities e
where e.user_id = r.user_id
  and e.deleted_at is not null
  and r.result ? 'remote_entity'
  and r.result#>>'{remote_entity,entityType}' = e.entity_type
  and r.result#>>'{remote_entity,entityKey}' = e.entity_key;

-- Every hour, and only when something is due. The api function checks the same
-- secret as the nightly subscription check, the only other call the database makes.
select cron.schedule(
  'erase_deleted_dream_images_hourly',
  '37 * * * *',
  $job$
    select net.http_post(
      url := 'https://usuyppgsmmowzizhaoqj.functions.supabase.co/api/maintenance/erase-deleted-images',
      headers := jsonb_build_object('Authorization', 'Bearer ' || s.decrypted_secret, 'Content-Type', 'application/json'),
      body := jsonb_build_object('source', 'cron')
    )
    from vault.decrypted_secrets s
    where s.name = 'revenuecat_reconcile_secret'
      and exists (select 1 from public.dream_image_erasures where due_at <= now())
    limit 1;
  $job$
);
