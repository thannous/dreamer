-- The admission and its disclosure version must commit together, before a worker can
-- claim the job. Preserve the original recipient on replay, including pre-v3 jobs.
create function public.admit_authenticated_analysis_job_v3(
  p_job_id uuid,
  p_user_id uuid,
  p_dream_id bigint,
  p_analysis_request_id uuid,
  p_lang text,
  p_replace_existing_image boolean,
  p_max_attempts integer,
  p_max_active_per_actor integer,
  p_window_seconds integer,
  p_max_created_in_window integer,
  p_max_global_active integer
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  admission jsonb;
  admitted public.ai_jobs%rowtype;
begin
  admission := public.admit_authenticated_analysis_job(
    p_job_id, p_user_id, p_dream_id, p_analysis_request_id, p_lang, p_replace_existing_image,
    p_max_attempts, p_max_active_per_actor, p_window_seconds, p_max_created_in_window, p_max_global_active
  );
  if admission @> '{"allowed": true, "duplicate": false}'::jsonb then
    update public.ai_jobs
    set request_payload = request_payload || '{"aiConsentVersion": 3}'::jsonb
    where id = p_job_id and user_id = p_user_id and job_type = 'analyze_dream'
      and client_request_id = p_analysis_request_id::text and status = 'queued'
    returning * into strict admitted;
    admission := jsonb_set(admission, '{job}', to_jsonb(admitted));
  end if;
  return admission;
end;
$$;

revoke all on function public.admit_authenticated_analysis_job_v3(uuid, uuid, bigint, uuid, text, boolean, integer, integer, integer, integer, integer)
  from public, anon, authenticated;
grant execute on function public.admit_authenticated_analysis_job_v3(uuid, uuid, bigint, uuid, text, boolean, integer, integer, integer, integer, integer)
  to service_role;
