-- One durable 1K illustration can start alongside an authorized queued analysis.
-- The image job records the authorized transcript hash without duplicating the dream text.
create function public.admit_parallel_dream_illustration(
  p_analysis_job_id uuid,
  p_image_job_id uuid,
  p_image_max_attempts integer,
  p_image_max_active_per_actor integer,
  p_image_window_seconds integer,
  p_image_max_created_in_window integer,
  p_max_global_active integer
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  reading public.ai_jobs%rowtype;
  dream public.dreams%rowtype;
  authorized_hash text;
begin
  select * into reading from public.ai_jobs where id = p_analysis_job_id and job_type = 'analyze_dream';
  if not found or reading.user_id is null then return null; end if;

  perform pg_advisory_xact_lock(hashtext('ai_jobs:admission:global'));
  perform pg_advisory_xact_lock(hashtext('ai_jobs:admission:user:' || reading.user_id::text));
  select * into reading from public.ai_jobs where id = p_analysis_job_id for update;
  if not found or reading.status <> 'running'
     or reading.request_payload -> 'replaceExistingImage' is distinct from 'true'::jsonb then
    return null;
  end if;

  select * into dream from public.dreams where id = reading.dream_id and user_id = reading.user_id for update;
  authorized_hash := reading.request_payload ->> 'transcript_sha256';
  if not found or dream.analysis_request_id::text is distinct from reading.client_request_id
     or dream.analysis_status is distinct from 'pending'
     or nullif(btrim(dream.image_url), '') is not null
     or authorized_hash is null
     or encode(pg_catalog.sha256(convert_to(dream.transcript, 'UTF8')), 'hex') is distinct from authorized_hash then
    return null;
  end if;

  return public.admit_ai_job(
    p_image_job_id, reading.user_id, null, reading.dream_id, 'generate_image',
    jsonb_build_object('analysisTranscriptSha256', authorized_hash), reading.client_request_id,
    p_image_max_attempts, p_image_max_active_per_actor, p_image_window_seconds,
    p_image_max_created_in_window, p_max_global_active
  );
end;
$$;

revoke execute on function public.admit_parallel_dream_illustration(uuid, uuid, integer, integer, integer, integer, integer)
  from public, anon, authenticated;
grant execute on function public.admit_parallel_dream_illustration(uuid, uuid, integer, integer, integer, integer, integer)
  to service_role;

create function public.finish_parallel_dream_illustration(p_image_job_id uuid, p_image_url text)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  painting public.ai_jobs%rowtype;
  dream public.dreams%rowtype;
  authorized_hash text;
  stale boolean;
  held boolean;
begin
  select * into painting from public.ai_jobs where id = p_image_job_id and job_type = 'generate_image';
  if not found or painting.user_id is null or not (painting.request_payload ? 'analysisTranscriptSha256') then
    return 'stale';
  end if;

  perform pg_advisory_xact_lock(hashtext('ai_jobs:admission:global'));
  perform pg_advisory_xact_lock(hashtext('ai_jobs:admission:user:' || painting.user_id::text));
  select * into painting from public.ai_jobs where id = p_image_job_id for update;
  if not found then return 'stale'; end if;
  if painting.status = 'succeeded' and p_image_url in (
    painting.result_payload ->> 'imageUrl', painting.request_payload ->> 'pendingImageUrl'
  ) then return 'complete'; end if;
  if painting.status <> 'running' then return 'stale'; end if;

  select * into dream from public.dreams where id = painting.dream_id and user_id = painting.user_id for update;
  authorized_hash := painting.request_payload ->> 'analysisTranscriptSha256';
  stale := not found or dream.analysis_request_id::text is distinct from painting.client_request_id
    or coalesce(dream.analysis_status, '') not in ('pending', 'done')
    or nullif(btrim(dream.image_url), '') is not null
    or encode(pg_catalog.sha256(convert_to(dream.transcript, 'UTF8')), 'hex') is distinct from authorized_hash;
  if not stale and dream.analysis_status = 'pending' then
    stale := not exists (
      select 1 from public.ai_jobs reading
      where reading.user_id = painting.user_id and reading.dream_id = painting.dream_id
        and reading.client_request_id = painting.client_request_id and reading.job_type = 'analyze_dream'
        and reading.status in ('queued', 'running')
    );
  end if;
  held := not stale and dream.analysis_status = 'pending';

  if not stale and not held then
    update public.dreams set image_url = p_image_url, image_generation_failed = false, image_generation_error_code = null
    where id = dream.id and user_id = dream.user_id;
  end if;

  update public.ai_jobs
  set status = case when stale then 'failed' else 'succeeded' end,
      request_payload = request_payload || jsonb_build_object('redacted', true)
        || case when held then jsonb_build_object('pendingImageUrl', p_image_url) else '{}'::jsonb end,
      result_payload = case when not stale and not held then jsonb_build_object('imageUrl', p_image_url) end,
      error_code = case when stale then 'IMAGE_REQUEST_SUPERSEDED' end,
      error_message = case when stale then 'The dream changed before illustration' end,
      finished_at = now()
  where id = painting.id;

  return case when stale then 'stale' else 'complete' end;
end;
$$;

revoke execute on function public.finish_parallel_dream_illustration(uuid, text) from public, anon, authenticated;
grant execute on function public.finish_parallel_dream_illustration(uuid, text) to service_role;

-- Return an unpublished object only after its owning analysis has failed or
-- finished with a different image already attached. The worker deletes it via Storage.
create function public.discard_unpublished_dream_illustration(p_analysis_job_id uuid)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  reading public.ai_jobs%rowtype;
  painting public.ai_jobs%rowtype;
  pending_url text;
begin
  select * into reading from public.ai_jobs where id = p_analysis_job_id and job_type = 'analyze_dream';
  if not found or reading.user_id is null or reading.status not in ('failed', 'succeeded') then return null; end if;

  perform pg_advisory_xact_lock(hashtext('ai_jobs:admission:global'));
  perform pg_advisory_xact_lock(hashtext('ai_jobs:admission:user:' || reading.user_id::text));
  select * into painting from public.ai_jobs
  where user_id = reading.user_id and dream_id = reading.dream_id
    and client_request_id = reading.client_request_id and job_type = 'generate_image'
    and request_payload ->> 'analysisTranscriptSha256' = reading.request_payload ->> 'transcript_sha256'
    and request_payload ? 'pendingImageUrl'
  for update;
  if not found then return null; end if;
  pending_url := painting.request_payload ->> 'pendingImageUrl';

  if exists (select 1 from public.dreams
      where id = painting.dream_id and user_id = painting.user_id and image_url = pending_url) then
    return null;
  end if;

  update public.ai_jobs
  set request_payload = request_payload - 'pendingImageUrl',
      status = 'failed', error_code = 'IMAGE_REQUEST_SUPERSEDED',
      error_message = 'Illustration was not attached to its dream'
  where id = painting.id;
  return pending_url;
end;
$$;

revoke execute on function public.discard_unpublished_dream_illustration(uuid) from public, anon, authenticated;
grant execute on function public.discard_unpublished_dream_illustration(uuid) to service_role;

create or replace function public.complete_authenticated_analysis_job(
  p_job_id uuid,
  p_analysis_result jsonb,
  p_image_job_id uuid,
  p_image_max_attempts integer,
  p_image_max_active_per_actor integer,
  p_image_window_seconds integer,
  p_image_max_created_in_window integer,
  p_max_global_active integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_role text := coalesce((select auth.jwt() ->> 'role'), '');
  initial_job public.ai_jobs%rowtype;
  analysis_job public.ai_jobs%rowtype;
  completed_job public.ai_jobs%rowtype;
  dream_row public.dreams%rowtype;
  image_admission jsonb;
  image_job jsonb;
  early_image public.ai_jobs%rowtype;
  image_error_code text;
  replace_existing_image boolean := false;
  title_value text;
  interpretation_value text;
  quote_value text;
  theme_value text;
  dream_type_value text;
  image_prompt_value text;
  illustration_from_transcript boolean;
  analysis_details_value jsonb;
begin
  if caller_role not in ('service_role', 'supabase_admin') then
    raise exception 'insufficient_privilege'
      using errcode = '42501', message = 'complete_authenticated_analysis_job requires service role access';
  end if;

  if p_job_id is null or p_image_job_id is null then
    raise exception 'job identifiers are required';
  end if;
  if p_analysis_result is null
     or jsonb_typeof(p_analysis_result) <> 'object'
     or pg_column_size(p_analysis_result) > 65536 then
    raise exception 'invalid analysis result';
  end if;

  select *
  into initial_job
  from public.ai_jobs j
  where j.id = p_job_id
    and j.job_type = 'analyze_dream';

  if not found then
    return jsonb_build_object('completed', false, 'code', 'ANALYSIS_JOB_NOT_FOUND');
  end if;

  -- Keep completion lock order compatible with every admission path before
  -- touching the job or dream rows.
  perform pg_advisory_xact_lock(hashtext('ai_jobs:admission:global'));
  perform pg_advisory_xact_lock(
    hashtext('ai_jobs:admission:user:' || initial_job.user_id::text)
  );

  select *
  into analysis_job
  from public.ai_jobs j
  where j.id = p_job_id
    and j.job_type = 'analyze_dream'
  for update;

  if analysis_job.status = 'succeeded' then
    return jsonb_build_object(
      'completed', true,
      'duplicate', true,
      'job', to_jsonb(analysis_job),
      'image_job', analysis_job.result_payload -> 'imageJob'
    );
  end if;
  if analysis_job.status <> 'running' then
    return jsonb_build_object('completed', false, 'code', 'ANALYSIS_JOB_NOT_RUNNING');
  end if;

  select *
  into dream_row
  from public.dreams d
  where d.id = analysis_job.dream_id
    and d.user_id = analysis_job.user_id
  for update;

  if not found then
    return jsonb_build_object('completed', false, 'code', 'DREAM_NOT_FOUND');
  end if;
  if dream_row.analysis_request_id::text is distinct from analysis_job.client_request_id then
    return jsonb_build_object('completed', false, 'code', 'ANALYSIS_REQUEST_STALE');
  end if;

  -- The worker may spend time with the model after its initial transcript read.
  -- Recheck the authorized bytes while holding the dream row lock, before any write.
  if analysis_job.request_payload ->> 'transcript_sha256' is null
     or analysis_job.request_payload ->> 'transcript_sha256' !~ '^[0-9a-f]{64}$'
     or dream_row.transcript is null
     or encode(pg_catalog.sha256(convert_to(dream_row.transcript, 'UTF8')), 'hex')
        is distinct from analysis_job.request_payload ->> 'transcript_sha256' then
    return jsonb_build_object('completed', false, 'code', 'ANALYSIS_TRANSCRIPT_CHANGED');
  end if;

  title_value := btrim(coalesce(p_analysis_result ->> 'title', ''));
  interpretation_value := btrim(coalesce(p_analysis_result ->> 'interpretation', ''));
  quote_value := btrim(coalesce(p_analysis_result ->> 'shareableQuote', ''));
  theme_value := btrim(coalesce(p_analysis_result ->> 'theme', 'surreal'));
  dream_type_value := btrim(coalesce(p_analysis_result ->> 'dreamType', 'Symbolic Dream'));
  image_prompt_value := btrim(coalesce(p_analysis_result ->> 'imagePrompt', ''));
  illustration_from_transcript := p_analysis_result -> 'illustrationFromTranscript' is not distinct from 'true'::jsonb;

  if title_value = '' or length(title_value) > 500
     or interpretation_value = '' or length(interpretation_value) > 20000
     or length(quote_value) > 2000
     or theme_value not in ('surreal', 'mystical', 'calm', 'noir', 'luminous', 'nostalgic')
     or length(dream_type_value) > 200
     or (not illustration_from_transcript and image_prompt_value = '')
     or length(image_prompt_value) > 1000 then
    raise exception 'analysis result fields are invalid';
  end if;

  analysis_details_value := jsonb_build_object(
    'symbols', case
      when jsonb_typeof(p_analysis_result -> 'symbols') = 'array'
        then p_analysis_result -> 'symbols'
      else '[]'::jsonb
    end,
    'emotions', case
      when jsonb_typeof(p_analysis_result -> 'emotions') = 'array'
        then p_analysis_result -> 'emotions'
      else '[]'::jsonb
    end,
    'reflectionQuestions', case
      when jsonb_typeof(p_analysis_result -> 'reflectionQuestions') = 'array'
        then p_analysis_result -> 'reflectionQuestions'
      else '[]'::jsonb
    end
  );
  -- Prompt/schema version stamped by the API (services/dreamAnalysis.ts) so a
  -- quality regression can be attributed to a prompt change. Short, categorical.
  if jsonb_typeof(p_analysis_result -> 'promptVersion') = 'string'
     and length(p_analysis_result ->> 'promptVersion') between 1 and 64 then
    analysis_details_value := analysis_details_value
      || jsonb_build_object('promptVersion', p_analysis_result ->> 'promptVersion');
  end if;
  if p_analysis_result ->> 'analysisTranscriptHash' ~ '^v1:[0-9a-f]{8}$' then
    analysis_details_value := analysis_details_value
      || jsonb_build_object('analysisTranscriptHash', p_analysis_result ->> 'analysisTranscriptHash');
  end if;
  if pg_column_size(analysis_details_value) > 32768 then
    raise exception 'analysis details are too large';
  end if;

  update public.dreams
  set
    title = title_value,
    interpretation = interpretation_value,
    shareable_quote = quote_value,
    precise_theme = theme_value,
    theme = public.legacy_dream_theme(theme_value),
    dream_type = dream_type_value,
    analysis_details = analysis_details_value,
    is_analyzed = true,
    analyzed_at = now(),
    analysis_status = 'done',
    revision_id = gen_random_uuid(),
    updated_at = now()
  where id = dream_row.id
    and user_id = dream_row.user_id;

  replace_existing_image := coalesce(
    (analysis_job.request_payload ->> 'replaceExistingImage')::boolean,
    false
  );

  if replace_existing_image then
    select * into early_image
    from public.ai_jobs
    where job_type = 'generate_image' and user_id = analysis_job.user_id
      and dream_id = analysis_job.dream_id and client_request_id = analysis_job.client_request_id
      and request_payload ->> 'analysisTranscriptSha256' = analysis_job.request_payload ->> 'transcript_sha256';

    if found then
      if early_image.status = 'failed' then
        image_error_code := case when early_image.attempt_count >= early_image.max_attempts
          then 'AI_JOB_ATTEMPTS_EXHAUSTED' else coalesce(early_image.error_code, 'IMAGE_JOB_FAILED') end;
        if nullif(btrim(dream_row.image_url), '') is null then
          update public.dreams set image_generation_error_code = image_error_code, image_generation_failed = true
          where id = dream_row.id and user_id = dream_row.user_id;
        end if;
      else
        -- A faster illustration waits privately until this transaction publishes the reading.
        if early_image.status = 'succeeded' and early_image.request_payload ? 'pendingImageUrl' then
          if nullif(btrim(dream_row.image_url), '') is null then
            update public.dreams
            set image_url = early_image.request_payload ->> 'pendingImageUrl',
                image_generation_failed = false, image_generation_error_code = null
            where id = dream_row.id and user_id = dream_row.user_id;
            update public.ai_jobs
            set result_payload = jsonb_build_object('imageUrl', request_payload ->> 'pendingImageUrl'),
                request_payload = request_payload - 'pendingImageUrl'
            where id = early_image.id
            returning * into early_image;
          end if;
        end if;
        image_job := jsonb_build_object('id', early_image.id, 'status', early_image.status,
          'client_request_id', early_image.client_request_id, 'dream_id', early_image.dream_id);
      end if;
    elsif not illustration_from_transcript or nullif(btrim(dream_row.image_url), '') is null then
      image_admission := public.admit_ai_job(
        p_image_job_id,
        analysis_job.user_id,
        null,
        analysis_job.dream_id,
        'generate_image',
        case when illustration_from_transcript then
          jsonb_build_object('analysisTranscriptSha256', analysis_job.request_payload ->> 'transcript_sha256')
        else
          jsonb_build_object(
            'prompt', image_prompt_value,
            'transcript', null,
            'previousImageUrl', nullif(dream_row.image_url, '')
          )
        end,
        analysis_job.client_request_id,
        p_image_max_attempts,
        p_image_max_active_per_actor,
        p_image_window_seconds,
        p_image_max_created_in_window,
        p_max_global_active
      );

      if coalesce((image_admission ->> 'allowed')::boolean, false) then
        image_job := image_admission -> 'job';
      else
        image_error_code := coalesce(image_admission ->> 'code', 'IMAGE_JOB_ADMISSION_DENIED');
      end if;
    end if;
  end if;

  -- A fresh client can discover a paired image while the reading is already visible.
  if image_job ->> 'status' in ('queued', 'running') then
    update public.dreams
    set analysis_details = analysis_details || jsonb_build_object('illustrationJobId', image_job ->> 'id')
    where id = dream_row.id and user_id = dream_row.user_id;
  end if;

  update public.ai_jobs
  set
    status = 'succeeded',
    result_payload = jsonb_strip_nulls(jsonb_build_object(
      'dreamId', analysis_job.dream_id,
      'imageJob', image_job,
      'imageJobErrorCode', image_error_code
    )),
    error_code = null,
    error_message = null,
    finished_at = now()
  where id = analysis_job.id
  returning * into completed_job;

  return jsonb_build_object(
    'completed', true,
    'duplicate', false,
    'job', to_jsonb(completed_job),
    'image_job', image_job,
    'discard_unpublished_image', early_image.request_payload ? 'pendingImageUrl',
    'image_error_code', image_error_code
  );
end;
$$;

revoke execute on function public.complete_authenticated_analysis_job(
  uuid, jsonb, uuid, integer, integer, integer, integer, integer
) from public, anon, authenticated;

grant execute on function public.complete_authenticated_analysis_job(
  uuid, jsonb, uuid, integer, integer, integer, integer, integer
) to service_role;

-- Keep early/stale attempts out of the public dream. Completion publishes the matching
-- failure if the renderer reached a terminal state while analysis was still pending.
create or replace function public.project_image_job_failure_reason()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.job_type <> 'generate_image' or new.user_id is null or new.dream_id is null then
    return new;
  end if;
  if new.status in ('failed', 'succeeded') then
    update public.dreams d
    set analysis_details = d.analysis_details - 'illustrationJobId'
    where d.id = new.dream_id and d.user_id = new.user_id
      and d.analysis_details ->> 'illustrationJobId' = new.id::text;
  end if;
  if new.request_payload ? 'analysisTranscriptSha256' and (
    new.status <> 'failed' or not exists (
      select 1 from public.dreams d
      where d.id = new.dream_id and d.user_id = new.user_id
        and d.analysis_request_id::text = new.client_request_id and d.analysis_status = 'done'
        and encode(pg_catalog.sha256(convert_to(d.transcript, 'UTF8')), 'hex') = new.request_payload ->> 'analysisTranscriptSha256'
    )
  ) then return new; end if;

  -- An older worker finishing late must not replace a more recent job's reason.
  if exists (
    select 1 from public.ai_jobs j
    where j.job_type = 'generate_image' and j.user_id = new.user_id and j.dream_id = new.dream_id
      and (j.created_at, j.id) > (new.created_at, new.id)
  ) then return new; end if;

  update public.dreams d set image_generation_failed = case
    when new.request_payload ? 'analysisTranscriptSha256' and nullif(btrim(d.image_url), '') is null then true
    else d.image_generation_failed
  end,
  image_generation_error_code = case
    when new.status <> 'failed' or nullif(btrim(d.image_url), '') is not null then null
    when new.error_code in ('FREE_IMAGE_ANALYSIS_REQUIRED', 'FREE_IMAGE_ANALYSIS_CLAIM_PENDING', 'HD_IMAGE_PLUS_REQUIRED') then new.error_code
    when new.attempt_count >= new.max_attempts then 'AI_JOB_ATTEMPTS_EXHAUSTED'
    else coalesce(new.error_code, 'IMAGE_JOB_FAILED')
  end
  where d.id = new.dream_id and d.user_id = new.user_id;
  return new;
end;
$$;
