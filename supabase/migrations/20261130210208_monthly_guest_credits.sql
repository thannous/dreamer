-- Keep the existing allowance through the deployment month. Subsequent
-- months start with two fresh credits for each of reading and illustration.
alter table public.guest_usage
  add column quota_month date not null default date_trunc('month', now() at time zone 'UTC')::date,
  add column first_dream_bonus_available boolean not null default true,
  add column first_dream_bonus_request_id uuid,
  add column first_dream_bonus_image_job_id uuid;
alter table public.guest_analysis_quota_claims
  add column quota_month date not null default date_trunc('month', now() at time zone 'UTC')::date;

-- A guest who already had a reading keeps the current counters and does not
-- acquire another first dream. The bonus fields are independent of quota_month.
update public.guest_usage g set first_dream_bonus_available = false
where g.analysis_count > 0 or exists (
  select 1 from public.guest_analysis_quota_claims c where c.fingerprint_hash = g.fingerprint_hash
);

-- Called after creating the device row and before checking its allowance.
-- The strict comparison prevents an older transaction from reopening a past period.
create function private.refresh_guest_quota_month(p_fingerprint text)
returns void language sql set search_path = '' as $$
  update public.guest_usage
  set analysis_count = 0, image_count = 0,
      quota_month = date_trunc('month', now() at time zone 'UTC')::date
  where fingerprint_hash = p_fingerprint
    and quota_month < date_trunc('month', now() at time zone 'UTC')::date;
$$;
revoke all on function private.refresh_guest_quota_month(text) from public, anon, authenticated, service_role;

create or replace function public.get_guest_quota_status(
  p_fingerprint text
)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  quota_month_value date := date_trunc('month', now() at time zone 'UTC')::date;
  analysis_count_value integer := 0;
  exploration_count_value integer := 0;
  image_count_value integer := 0;
  bonus_available boolean;
  bonus_request_id uuid;
  risk jsonb;
  level text;
  analysis_limit integer;
  message_limit integer;
  image_limit integer;
begin
  select case when g.quota_month = quota_month_value then g.analysis_count else 0 end,
         g.exploration_count,
         case when g.quota_month = quota_month_value then g.image_count else 0 end,
         g.first_dream_bonus_available, g.first_dream_bonus_request_id
  into analysis_count_value, exploration_count_value, image_count_value, bonus_available, bonus_request_id
  from public.guest_usage g
  where g.fingerprint_hash = p_fingerprint;

  risk := public.get_guest_abuse_risk(p_fingerprint);
  level := coalesce(risk ->> 'risk_level', 'low');
  analysis_limit := case when level = 'high' then 0 when level = 'elevated' then 1 else 2 end;
  message_limit := case when level = 'high' then 3 when level = 'elevated' then 5 else 10 end;
  image_limit := case when level = 'high' then 0 when level = 'elevated' then 1 else 2 end;

  return jsonb_build_object(
    'quota_resets_at', (quota_month_value + interval '1 month') at time zone 'UTC',
    'first_dream_bonus_available', coalesce(bonus_available, true) and analysis_limit > 0,
    'first_dream_bonus_request_id', bonus_request_id,
    'analysis_count', coalesce(analysis_count_value, 0),
    'exploration_count', coalesce(exploration_count_value, 0),
    'image_count', coalesce(image_count_value, 0),
    'is_upgraded', false,
    'effective_analysis_limit', analysis_limit,
    'effective_message_limit', message_limit,
    'effective_image_limit', image_limit,
    'risk_score', (risk ->> 'risk_score')::integer,
    'risk_level', level
  );
end;
$$;

create or replace function public.increment_guest_quota(
  p_fingerprint text,
  p_quota_type text,
  p_limit integer
)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  quota_month_value date;
  analysis_count_value integer := 0;
  exploration_count_value integer := 0;
  image_count_value integer := 0;
  current_count integer := 0;
  effective_limit integer := p_limit;
  allowed boolean := false;
  risk jsonb;
  level text;
begin
  if p_quota_type not in ('analysis', 'exploration', 'image') then
    raise exception 'invalid quota_type';
  end if;
  if p_limit is null or p_limit < 0 then
    raise exception 'p_limit must be non-negative';
  end if;

  insert into public.guest_usage (fingerprint_hash, is_upgraded)
  values (p_fingerprint, false)
  on conflict (fingerprint_hash) do nothing;

  perform private.refresh_guest_quota_month(p_fingerprint);

  select g.analysis_count, g.exploration_count, g.image_count, g.quota_month
  into analysis_count_value, exploration_count_value, image_count_value, quota_month_value
  from public.guest_usage g
  where g.fingerprint_hash = p_fingerprint
  for update;

  risk := public.get_guest_abuse_risk(p_fingerprint);
  level := coalesce(risk ->> 'risk_level', 'low');
  if p_quota_type in ('analysis', 'image') then
    effective_limit := case
      when level = 'high' then 0
      when level = 'elevated' then least(p_limit, 1)
      else p_limit
    end;
  end if;

  current_count := case p_quota_type
    when 'analysis' then analysis_count_value
    when 'exploration' then exploration_count_value
    else image_count_value
  end;
  allowed := current_count < effective_limit;

  if allowed then
    if p_quota_type = 'analysis' then
      update public.guest_usage
      set analysis_count = analysis_count + 1, first_dream_bonus_available = false,
          last_seen_at = now(), is_upgraded = false
      where fingerprint_hash = p_fingerprint
      returning analysis_count into current_count;
    elsif p_quota_type = 'exploration' then
      update public.guest_usage
      set exploration_count = exploration_count + 1, last_seen_at = now(), is_upgraded = false
      where fingerprint_hash = p_fingerprint
      returning exploration_count into current_count;
    else
      update public.guest_usage
      set image_count = image_count + 1, last_seen_at = now(), is_upgraded = false
      where fingerprint_hash = p_fingerprint
      returning image_count into current_count;
    end if;
  end if;

  return jsonb_build_object(
    'allowed', allowed,
    'claimed_at', case when allowed then greatest(now(), quota_month_value::timestamp at time zone 'UTC') end,
    'new_count', coalesce(current_count, 0),
    'limit', effective_limit,
    'is_upgraded', false,
    'risk_score', (risk ->> 'risk_score')::integer,
    'risk_level', level
  );
end;
$$;

create function private.claim_guest_analysis_quota(
  p_fingerprint text,
  p_analysis_request_id uuid,
  p_limit integer,
  p_transcript_sha256 text,
  p_first_dream_bonus boolean
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  quota_month_value date;
  current_count integer := 0;
  already_claimed boolean := false;
  bonus_available boolean;
  use_bonus boolean;
  claimed_transcript_sha256 text;
  effective_limit integer := p_limit;
  risk jsonb;
  level text;
begin
  if nullif(btrim(p_fingerprint), '') is null then
    raise exception 'p_fingerprint is required';
  end if;
  if p_analysis_request_id is null then
    raise exception 'p_analysis_request_id is required';
  end if;
  if p_transcript_sha256 is null or p_transcript_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'p_transcript_sha256 must be a lowercase SHA-256 digest';
  end if;
  if p_limit is null or p_limit < 0 then
    raise exception 'p_limit must be non-negative';
  end if;

  insert into public.guest_usage (fingerprint_hash, is_upgraded)
  values (p_fingerprint, false)
  on conflict (fingerprint_hash) do nothing;

  perform private.refresh_guest_quota_month(p_fingerprint);

  select g.analysis_count, g.quota_month, g.first_dream_bonus_available
  into current_count, quota_month_value, bonus_available
  from public.guest_usage g
  where g.fingerprint_hash = p_fingerprint
  for update;

  select c.transcript_sha256
  into claimed_transcript_sha256
  from public.guest_analysis_quota_claims c
  where c.fingerprint_hash = p_fingerprint
    and c.analysis_request_id = p_analysis_request_id;
  already_claimed := found;

  risk := public.get_guest_abuse_risk(p_fingerprint);
  level := coalesce(risk ->> 'risk_level', 'low');
  effective_limit := case
    when level = 'high' then 0
    when level = 'elevated' then least(p_limit, 1)
    else p_limit
  end;

  if already_claimed then
    -- Historical unbound claims cannot authorize a fresh provider request.
    if claimed_transcript_sha256 is distinct from p_transcript_sha256 then
      return jsonb_build_object(
        'allowed', false,
        'code', 'ANALYSIS_TRANSCRIPT_MISMATCH',
        'new_count', coalesce(current_count, 0),
        'claimed', false,
        'duplicate', true
      );
    end if;
    return jsonb_build_object(
      'allowed', false,
      'code', 'ANALYSIS_ALREADY_CLAIMED',
      'new_count', coalesce(current_count, 0),
      'limit', effective_limit,
      'is_upgraded', false,
      'claimed', false,
      'duplicate', true,
      'risk_score', (risk ->> 'risk_score')::integer,
      'risk_level', level
    );
  end if;

  use_bonus := p_first_dream_bonus is true and bonus_available and effective_limit > 0;
  if not use_bonus and current_count >= effective_limit then
    return jsonb_build_object(
      'allowed', false,
      'new_count', coalesce(current_count, 0),
      'limit', effective_limit,
      'is_upgraded', false,
      'claimed', false,
      'duplicate', false,
      'risk_score', (risk ->> 'risk_score')::integer,
      'risk_level', level
    );
  end if;

  insert into public.guest_analysis_quota_claims (
    fingerprint_hash,
    analysis_request_id,
    transcript_sha256,
    quota_month
  ) values (
    p_fingerprint,
    p_analysis_request_id,
    p_transcript_sha256,
    quota_month_value
  );

  update public.guest_usage
  set analysis_count = analysis_count + case when use_bonus then 0 else 1 end,
      first_dream_bonus_available = false,
      first_dream_bonus_request_id = case when use_bonus then p_analysis_request_id else first_dream_bonus_request_id end,
      last_seen_at = now(), is_upgraded = false
  where fingerprint_hash = p_fingerprint
  returning analysis_count into current_count;

  return jsonb_build_object(
    'allowed', true,
    'new_count', current_count,
    'limit', effective_limit,
    'is_upgraded', false,
    'claimed', true,
    'duplicate', false,
    'risk_score', (risk ->> 'risk_score')::integer,
    'risk_level', level
  );
end;
$$;

revoke all on function private.claim_guest_analysis_quota(text, uuid, integer, text, boolean)
  from public, anon, authenticated, service_role;

create or replace function public.claim_guest_analysis_quota(
  p_fingerprint text, p_analysis_request_id uuid, p_limit integer, p_transcript_sha256 text
) returns jsonb language sql security definer set search_path = '' as $$
  select private.claim_guest_analysis_quota(p_fingerprint, p_analysis_request_id, p_limit, p_transcript_sha256, false);
$$;

-- Keep the four-argument RPC for older API deployments. The bonus starts when
-- the API opts in, after the image worker can recognize its linked request.
create function public.reserve_guest_text_analysis(
  p_fingerprint text, p_analysis_request_id uuid, p_limit integer, p_transcript_sha256 text, p_first_dream_bonus boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  result jsonb;
  reservation uuid;
begin
  if coalesce(auth.jwt()->>'role', '') not in ('service_role', 'supabase_admin') then
    raise exception using errcode = '42501', message = 'Service role required';
  end if;
  result := private.claim_guest_analysis_quota(p_fingerprint, p_analysis_request_id, p_limit, p_transcript_sha256, p_first_dream_bonus);
  if (result->>'claimed')::boolean then
    select c.reservation_id into reservation from public.guest_analysis_quota_claims c
    where c.fingerprint_hash = p_fingerprint and c.analysis_request_id = p_analysis_request_id;
    result := result || jsonb_build_object('reservation_id', reservation);
  end if;
  return result;
end;
$$;
revoke all on function public.reserve_guest_text_analysis(text, uuid, integer, text, boolean)
  from public, anon, authenticated;
grant execute on function public.reserve_guest_text_analysis(text, uuid, integer, text, boolean) to service_role;

create or replace function public.release_guest_text_analysis(p_fingerprint text, p_reservation_id uuid, p_failure_code text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  request_id uuid;
  claimed_month date;
begin
  if coalesce(auth.jwt()->>'role', '') not in ('service_role', 'supabase_admin') then
    raise exception using errcode = '42501', message = 'Service role required';
  end if;
  if not private.is_refundable_text_analysis_failure(p_failure_code) then return false; end if;
  -- Same lock order as admission. A repeated refund cannot release a later retry.
  perform 1 from public.guest_usage where fingerprint_hash = p_fingerprint for update;
  delete from public.guest_analysis_quota_claims
    where fingerprint_hash = p_fingerprint and reservation_id = p_reservation_id
    returning analysis_request_id, quota_month into request_id, claimed_month;
  if not found then return false; end if;
  perform private.invalidate_refunded_analysis_admission('guest:' || p_fingerprint, request_id);
  if exists (
    select 1 from public.guest_usage g
    where g.fingerprint_hash = p_fingerprint and g.first_dream_bonus_request_id = request_id
  ) then
    -- Restore a failed bonus reading unless its linked illustration has already
    -- claimed the bundle. This never decrements either monthly pool.
    update public.guest_usage
    set first_dream_bonus_available = true, first_dream_bonus_request_id = null
    where fingerprint_hash = p_fingerprint and first_dream_bonus_image_job_id is null;
  else
    update public.guest_usage set analysis_count = greatest(analysis_count - 1, 0)
      where fingerprint_hash = p_fingerprint and quota_month = claimed_month;
  end if;
  return true;
end;
$$;

-- Use the same job → device lock order as expiry. The job and its monthly
-- reservation commit together. The bonus job ID survives job retention, and
-- retries of that job keep the bonus without ever refunding a monthly credit.
create function public.claim_guest_image_job_quota(p_job_id uuid, p_limit integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  job public.ai_jobs%rowtype;
  device public.guest_usage%rowtype;
  result jsonb;
begin
  if coalesce(auth.jwt()->>'role', '') not in ('service_role', 'supabase_admin') then
    raise exception using errcode = '42501', message = 'Service role required';
  end if;

  select * into job from public.ai_jobs
  where id = p_job_id and job_type = 'generate_image' and status = 'running'
    and user_id is null and guest_fingerprint is not null
  for update;
  if not found then return null; end if;
  if job.quota_claimed then return jsonb_build_object('allowed', true); end if;

  select * into device from public.guest_usage
  where fingerprint_hash = job.guest_fingerprint for update;
  if device.first_dream_bonus_request_id::text = job.client_request_id
     and (device.first_dream_bonus_image_job_id is null or device.first_dream_bonus_image_job_id = job.id)
     and p_limit > 0
     and (public.get_guest_abuse_risk(job.guest_fingerprint) ->> 'risk_level') is distinct from 'high' then
    update public.guest_usage set first_dream_bonus_image_job_id = job.id
    where fingerprint_hash = job.guest_fingerprint;
    return jsonb_build_object('allowed', true);
  end if;

  result := public.increment_guest_quota(job.guest_fingerprint, 'image', p_limit);
  if (result ->> 'allowed')::boolean then
    update public.ai_jobs
    set quota_claimed = true, quota_claimed_at = (result ->> 'claimed_at')::timestamptz
    where id = job.id;
  end if;
  return result;
end;
$$;
revoke all on function public.claim_guest_image_job_quota(uuid, integer) from public, anon, authenticated;
grant execute on function public.claim_guest_image_job_quota(uuid, integer) to service_role;

-- Use the time returned by the reservation or stored on its job. A refund
-- from a prior month cannot restore a credit used in the current month.
create function public.release_guest_quota_claim(
  p_fingerprint text,
  p_quota_type text,
  p_claimed_at timestamptz
) returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_count integer;
begin
  if p_quota_type is null or p_quota_type not in ('analysis', 'exploration', 'image') then
    raise exception 'invalid quota_type';
  end if;

  update public.guest_usage
  set analysis_count = case when p_quota_type = 'analysis' then greatest(analysis_count - 1, 0) else analysis_count end,
      exploration_count = case when p_quota_type = 'exploration' then greatest(exploration_count - 1, 0) else exploration_count end,
      image_count = case when p_quota_type = 'image' then greatest(image_count - 1, 0) else image_count end,
      last_seen_at = now()
  where fingerprint_hash = p_fingerprint
    and (p_quota_type = 'exploration' or quota_month = date_trunc('month', p_claimed_at at time zone 'UTC')::date)
  returning case p_quota_type
    when 'analysis' then analysis_count
    when 'exploration' then exploration_count
    else image_count
  end into current_count;

  return json_build_object('released', found, 'new_count', coalesce(current_count, 0));
end;
$$;
revoke all on function public.release_guest_quota_claim(text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.release_guest_quota_claim(text, text, timestamptz) to service_role;

-- During a staged deploy an older edge function may omit the period. Its
-- monthly reservation cannot safely be refunded without that information.
create or replace function public.release_guest_quota_claim(
  p_fingerprint text,
  p_quota_type text
) returns json
language sql
security definer
set search_path = ''
as $$
  select public.release_guest_quota_claim(p_fingerprint, p_quota_type, null::timestamptz);
$$;

create or replace function public.expire_abandoned_ai_jobs(
  p_now timestamptz default now(),
  p_lease interval default interval '10 minutes',
  p_batch_size integer default 100
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  stale_job record;
  expired_count integer := 0;
  orphaned_count integer := 0;
begin
  if p_now is null
     or p_lease < interval '3 minutes'
     or p_lease > interval '1 day'
     or p_batch_size not between 1 and 1000 then
    raise exception 'invalid AI job lease policy';
  end if;

  for stale_job in
    select
      j.id,
      j.user_id,
      j.dream_id,
      j.client_request_id,
      j.job_type,
      j.guest_fingerprint,
      j.quota_claimed,
      j.quota_claimed_at,
      j.request_payload
    from public.ai_jobs j
    where j.status in ('queued', 'running')
      and coalesce(j.started_at, j.created_at) <= p_now - p_lease
    order by coalesce(j.started_at, j.created_at), j.id
    limit p_batch_size
    for update skip locked
  loop
    if stale_job.job_type = 'generate_image'
       and stale_job.guest_fingerprint is not null
       and stale_job.quota_claimed then
      perform public.release_guest_quota_claim(stale_job.guest_fingerprint, 'image', stale_job.quota_claimed_at);
    end if;

    update public.ai_jobs
    set
      status = 'failed',
      request_payload = case
        when stale_job.job_type = 'generate_image' then
          jsonb_build_object(
            'redacted', true,
            'hadPrompt', nullif(btrim(coalesce(stale_job.request_payload ->> 'prompt', '')), '') is not null,
            'hadTranscript', nullif(btrim(coalesce(stale_job.request_payload ->> 'transcript', '')), '') is not null,
            'hadPreviousImage', nullif(btrim(coalesce(stale_job.request_payload ->> 'previousImageUrl', '')), '') is not null
          )
        else stale_job.request_payload
      end,
      error_code = 'AI_JOB_LEASE_EXPIRED',
      error_message = 'The AI job was abandoned before completion.',
      quota_claimed = case
        when stale_job.job_type = 'generate_image' and stale_job.guest_fingerprint is not null
          then false
        else quota_claimed
      end,
      quota_claimed_at = case
        when stale_job.job_type = 'generate_image' and stale_job.guest_fingerprint is not null
          then null
        else quota_claimed_at
      end,
      finished_at = p_now
    where id = stale_job.id
      and status in ('queued', 'running');

    if found then
      expired_count := expired_count + 1;

      if stale_job.job_type = 'analyze_dream'
         and stale_job.user_id is not null
         and stale_job.dream_id is not null then
        update public.dreams
        set
          analysis_status = 'failed',
          revision_id = gen_random_uuid(),
          updated_at = p_now
        where id = stale_job.dream_id
          and user_id = stale_job.user_id
          and analysis_status = 'pending'
          and is_analyzed is not true
          and analysis_request_id::text = stale_job.client_request_id;
      end if;
    end if;
  end loop;

  -- A pending dream without active analysis work cannot complete by itself.
  -- Reconcile it in the same bounded cron pass so legacy or interrupted client
  -- flows do not leave the UI permanently waiting.
  with orphaned_dreams as (
    select d.id
    from public.dreams d
    where d.analysis_status = 'pending'
      and d.is_analyzed is not true
      and d.updated_at <= p_now - greatest(p_lease, interval '30 minutes')
      and not exists (
        select 1
        from public.ai_jobs j
        where j.dream_id = d.id
          and j.job_type = 'analyze_dream'
          and j.status in ('queued', 'running')
      )
    order by d.updated_at, d.id
    limit greatest(p_batch_size - expired_count, 0)
    for update skip locked
  )
  update public.dreams d
  set
    analysis_status = 'failed',
    revision_id = gen_random_uuid(),
    updated_at = p_now
  from orphaned_dreams orphaned
  where d.id = orphaned.id;

  get diagnostics orphaned_count = row_count;
  return expired_count + orphaned_count;
end;
$$;

-- Keep these internal RPCs restricted to the service role.
revoke all on function public.get_guest_quota_status(text) from public, anon, authenticated;
grant execute on function public.get_guest_quota_status(text) to service_role;
revoke all on function public.increment_guest_quota(text, text, integer) from public, anon, authenticated;
grant execute on function public.increment_guest_quota(text, text, integer) to service_role;
revoke all on function public.claim_guest_analysis_quota(text, uuid, integer, text) from public, anon, authenticated;
grant execute on function public.claim_guest_analysis_quota(text, uuid, integer, text) to service_role;
revoke all on function public.release_guest_text_analysis(text, uuid, text) from public, anon, authenticated;
grant execute on function public.release_guest_text_analysis(text, uuid, text) to service_role;
revoke all on function public.release_guest_quota_claim(text, text) from public, anon, authenticated;
grant execute on function public.release_guest_quota_claim(text, text) to service_role;
revoke all on function public.expire_abandoned_ai_jobs(timestamptz, interval, integer) from public, anon, authenticated;
grant execute on function public.expire_abandoned_ai_jobs(timestamptz, interval, integer) to service_role;
