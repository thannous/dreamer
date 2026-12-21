-- Broadcast only an invalidation. The existing authenticated API owns status and results.
-- Lightweight local stacks can run with Realtime disabled.
do $$
begin
  if to_regclass('realtime.messages') is not null and to_regprocedure('realtime.topic()') is not null then
    execute $policy$
      create policy "Dreamer can receive its own job updates"
        on realtime.messages for select to authenticated
        using (
          extension = 'broadcast'
          and topic = (select realtime.topic())
          and topic = 'dream-jobs:' || (select auth.uid())::text
        )
    $policy$;
  end if;
end;
$$;

create or replace function private.notify_dream_job_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
    perform realtime.send(
      jsonb_build_object('dreamId', new.dream_id, 'requestId', new.client_request_id, 'jobType', new.job_type),
      'job_finished', 'dream-jobs:' || new.user_id::text, true
    );
  end if;
  return new;
exception
  when others then
    -- Completion must remain durable if the notification service is unavailable.
    raise debug 'Dream job notification unavailable (%).', sqlstate;
    return new;
end;
$$;

revoke all on function private.notify_dream_job_update() from public, anon, authenticated;

create trigger notify_dream_job_update
  after update of status on public.ai_jobs
  for each row
  when (new.status in ('succeeded', 'failed') and new.status is distinct from old.status
    and new.user_id is not null and new.dream_id is not null and new.guest_fingerprint is null
    and new.job_type in ('analyze_dream', 'generate_image'))
  execute function private.notify_dream_job_update();
