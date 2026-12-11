import { readFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
const { PGlite } = process.argv[2]
  ? await import(pathToFileURL(process.argv[2]).href)
  : createRequire(import.meta.url)('@electric-sql/pglite');
const db = new PGlite();
await db.exec(`
create role service_role; create role authenticated; create role anon; create role supabase_admin;
create schema auth;
create schema private;
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('role', current_setting('test.jwt_role', true)) $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
create table public.dreams (id bigint primary key, user_id uuid, transcript text not null, analysis_request_id uuid, analysis_status text default 'none', is_analyzed boolean default false, analyzed_at timestamptz, interpretation text, exploration_started_at timestamptz, chat_history jsonb default '[]'::jsonb, client_request_id uuid);
create table public.quota_limits(tier text,period text,quota_type text,quota_limit integer);
insert into public.quota_limits values('free','monthly','analysis',3),('free','monthly','exploration',2);
create table public.quota_usage(id uuid primary key default gen_random_uuid(),user_id uuid,dream_id bigint,quota_type text,occurred_at timestamptz default now(),metadata jsonb);
create table public.ai_jobs(id uuid primary key,user_id uuid,guest_fingerprint text,dream_id bigint,job_type text,status text,request_payload jsonb,client_request_id text,max_attempts integer,quota_claimed boolean,quota_claimed_at timestamptz,created_at timestamptz default now());
create table public.guest_usage(fingerprint_hash text primary key,analysis_count integer default 0,is_upgraded boolean default false,last_seen_at timestamptz);
create table public.guest_analysis_quota_claims(fingerprint_hash text,analysis_request_id uuid,claimed_at timestamptz default now(),primary key(fingerprint_hash,analysis_request_id));
create function public.get_guest_abuse_risk(text) returns jsonb language sql as $$ select '{"risk_level":"low","risk_score":0}'::jsonb $$;
create function public.get_effective_subscription_tier(uuid) returns text language sql as $$ select coalesce(nullif(current_setting('test.tier', true), ''), 'free')::text $$;
create function public.claim_guest_analysis_quota(text,uuid,integer) returns jsonb language sql as $$ select '{}'::jsonb $$;
create table public.dream_chat_turns(dream_id bigint,user_id uuid,request_id uuid,status text,user_message jsonb,model_message jsonb,error_code text,attempt_count integer,updated_at timestamptz,finished_at timestamptz,primary key(dream_id,request_id));
create table public.dream_chat_messages(id uuid default gen_random_uuid(),dream_id bigint,user_id uuid,request_id uuid,role text,message jsonb,legacy_ordinal bigint,created_at timestamptz default now(),unique(dream_id,request_id,role));
create function public.complete_authenticated_chat_turn(bigint,uuid,integer,jsonb) returns jsonb language sql as $$ select '{}'::jsonb $$;
create function private.claim_guest_analysis_import(uuid,uuid,uuid,text,timestamptz,text) returns boolean language sql as $$ select false $$;
revoke all on public.dream_chat_messages from public, anon, authenticated;
`);
for (const name of ['20261021201021_bind_analysis_receipts_to_transcript.sql','20261021201023_trust_server_exploration_started_at.sql','20261022013139_retire_unbound_authenticated_analysis_quota.sql']) {
  try { await db.exec(readFileSync(new URL(`../supabase/migrations/${name}`, import.meta.url),'utf8')); console.log('migration parsed',name); }
  catch(error) { console.error('migration error',name,error.message); throw error; }
}
const extractFunction = (name, start) => {
  const sql = readFileSync(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8');
  const begin = sql.indexOf(start);
  assert.ok(begin >= 0, `missing function ${start}`);
  const end = sql.indexOf('$$;', begin);
  assert.ok(end >= 0, `unterminated function ${start}`);
  return sql.slice(begin, end + 3);
};
await db.exec(extractFunction('20260928150227_claim_guest_analysis_imports.sql',
  'create or replace function public.enforce_authenticated_monthly_quota()'));
await db.exec(extractFunction('20251220000000_unify_quota_tables.sql',
  'CREATE OR REPLACE FUNCTION public.log_user_quota_event()'));
await db.exec(`
create trigger trg_10_enforce_authenticated_monthly_quota before insert or update on public.dreams
  for each row execute function public.enforce_authenticated_monthly_quota();
create trigger trg_log_quota_event_on_dreams after insert or update on public.dreams
  for each row execute function public.log_user_quota_event();
create function public.fixture_sync_marker(bigint,timestamptz) returns void language plpgsql security definer
  set search_path = '' as $$ begin update public.dreams set exploration_started_at=$2 where id=$1; end $$;
`);
const uid='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const rid='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const rid2='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const failedTurnRequest='99999999-9999-4999-8999-999999999999';
await db.exec(`select set_config('test.jwt_role','service_role',false); select set_config('test.uid','',false);`);
await db.query(`insert into public.dreams(id,user_id,transcript,analysis_request_id,analysis_status) values(1,$1,'dream A',$2,'pending')`,[uid,rid]);
const hashA=(await db.query(`select encode(pg_catalog.sha256(convert_to('dream A','UTF8')),'hex') h`)).rows[0].h;
const hashB=(await db.query(`select encode(pg_catalog.sha256(convert_to('dream B','UTF8')),'hex') h`)).rows[0].h;
const unicodeTranscript='  Étoile 🌙\n';
const sqlHash=(await db.query(`select encode(pg_catalog.sha256(convert_to($1::text,'UTF8')),'hex') h`,[unicodeTranscript])).rows[0].h;
assert.equal(sqlHash,createHash('sha256').update(unicodeTranscript,'utf8').digest('hex'));
const authClaim=async hash => (await db.query(`select public.claim_authenticated_analysis_quota_bound($1::uuid,1,$2::uuid,$3::text) result`,[uid,rid,hash])).rows[0].result;
assert.equal((await authClaim(hashA)).allowed,true);
assert.equal((await authClaim(hashA)).code,'ANALYSIS_ALREADY_CLAIMED');
assert.equal((await authClaim(hashB)).code,'ANALYSIS_TRANSCRIPT_MISMATCH');
const crossPathJob='11111111-1111-4111-8111-111111111111';
const crossPathAttempt=(await db.query(`select public.admit_authenticated_analysis_job($1::uuid,$2::uuid,1,$3::uuid,'en',false,3,10,600,100,1000) result`,[crossPathJob,uid,rid])).rows[0].result;
assert.equal(crossPathAttempt.allowed,false);
assert.equal(crossPathAttempt.code,'ANALYSIS_ALREADY_CLAIMED');
assert.equal((await db.query(`select count(*)::integer n from public.ai_jobs where id=$1`,[crossPathJob])).rows[0].n,0);
assert.equal((await db.query(`select analysis_status from public.dreams where id=1`)).rows[0].analysis_status,'pending');
await db.query(`insert into public.dreams(id,user_id,transcript,analysis_request_id,analysis_status) values(3,$1,'legacy receipt',$2,'pending')`,[uid,rid2]);
await db.query(`insert into public.quota_usage(user_id,dream_id,quota_type,metadata) values($1,3,'analysis',jsonb_build_object('analysis_request_id',$2::text))`,[uid,rid2]);
const legacyHash=(await db.query(`select encode(pg_catalog.sha256(convert_to('legacy receipt','UTF8')),'hex') h`)).rows[0].h;
assert.equal((await db.query(`select public.claim_authenticated_analysis_quota_bound($1::uuid,3,$2::uuid,$3::text) result`,[uid,rid2,legacyHash])).rows[0].result.code,'ANALYSIS_TRANSCRIPT_MISMATCH');
await db.query(`insert into public.dreams(id,user_id,transcript) values(4,$1,$2)`,[uid,unicodeTranscript]);
const jobRequest='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const admit=async () => (await db.query(`select public.admit_authenticated_analysis_job($1::uuid,$2::uuid,4,$3::uuid,'en',false,3,10,600,100,1000) result`,[jobRequest,uid,jobRequest])).rows[0].result;
const admitted=await admit();
assert.equal(admitted.allowed,true);
assert.equal(admitted.job.request_payload.transcript_sha256,sqlHash);
assert.equal((await admit()).duplicate,true);
await db.query(`update public.dreams set transcript='different dream' where id=4`);
assert.equal((await admit()).code,'ANALYSIS_IDEMPOTENCY_KEY_REUSED');
await db.query(`update public.dreams set transcript='dream B' where id=1`);
assert.equal((await authClaim(hashB)).code,'ANALYSIS_TRANSCRIPT_MISMATCH');
const guestClaim=async hash => (await db.query(`select public.claim_guest_analysis_quota('fingerprint',$1::uuid,1,$2::text) result`,[rid,hash])).rows[0].result;
assert.equal((await guestClaim(hashA)).allowed,true);
assert.equal((await guestClaim(hashA)).code,'ANALYSIS_ALREADY_CLAIMED');
assert.equal((await guestClaim(hashA)).allowed,false);
assert.equal((await guestClaim(hashB)).code,'ANALYSIS_TRANSCRIPT_MISMATCH');
await db.query(`insert into public.guest_analysis_quota_claims(fingerprint_hash,analysis_request_id) values('legacy',$1::uuid)`,[rid]);
assert.equal((await db.query(`select public.claim_guest_analysis_quota('legacy',$1::uuid,1,$2::text) result`,[rid,hashA])).rows[0].result.code,'ANALYSIS_TRANSCRIPT_MISMATCH');
// The transcript-binding migration must retain master's newer Plus limit of
// ten new analyses in a rolling 24-hour window, including the queued path.
await db.exec(`select set_config('test.tier','plus',false)`);
const recentCount=(await db.query(`select count(*)::integer n from public.quota_usage where user_id=$1 and quota_type='analysis' and metadata ? 'analysis_request_id' and occurred_at > now()-interval '24 hours'`,[uid])).rows[0].n;
for(let index=recentCount;index<10;index++) {
  const requestId=`eeeeeeee-eeee-4eee-8eee-${String(index).padStart(12,'0')}`;
  await db.query(`insert into public.quota_usage(user_id,dream_id,quota_type,metadata) values($1,1,'analysis',jsonb_build_object('analysis_request_id',$2::text))`,[uid,requestId]);
}
const dailyRequest='ffffffff-ffff-4fff-8fff-ffffffffffff';
await db.query(`insert into public.dreams(id,user_id,transcript,analysis_request_id,analysis_status) values(5,$1,'Plus dream',$2,'pending')`,[uid,dailyRequest]);
const dailyHash=createHash('sha256').update('Plus dream','utf8').digest('hex');
const dailyDenied=(await db.query(`select public.claim_authenticated_analysis_quota_bound($1::uuid,5,$2::uuid,$3::text) result`,[uid,dailyRequest,dailyHash])).rows[0].result;
assert.equal(dailyDenied.code,'DAILY_ANALYSIS_LIMIT');
assert.equal(dailyDenied.daily_limit,10);
assert.ok(dailyDenied.retry_after_seconds>0);
assert.equal((await db.query(`select count(*)::integer n from public.quota_usage where user_id=$1 and dream_id=5 and quota_type='analysis'`,[uid])).rows[0].n,0);
assert.equal((await authClaim(hashB)).code,'ANALYSIS_TRANSCRIPT_MISMATCH');
await db.query(`update public.quota_usage set occurred_at=now()-interval '25 hours' where user_id=$1 and dream_id=1 and metadata->>'analysis_request_id'=$2`,[uid,rid]);
assert.equal((await db.query(`select public.claim_authenticated_analysis_quota_bound($1::uuid,5,$2::uuid,$3::text) result`,[uid,dailyRequest,dailyHash])).rows[0].result.allowed,true);
// The API passes every AI_LANGUAGES entry to the queued path. Until
// 20261022040000 the admission refused 'pt', so every Portuguese account's
// analysis job failed before reaching the provider.
const aiLanguages=[...readFileSync(new URL('../supabase/functions/api/lib/aiLanguage.ts', import.meta.url),'utf8')
  .match(/AI_LANGUAGES = \[([^\]]+)\] as const/)[1].matchAll(/'([a-z]{2})'/g)].map(([,lang])=>lang);
assert.ok(aiLanguages.includes('pt'));
const langUser='abababab-abab-4bab-8bab-abababababab';
const admitLang=async (dreamId,lang) => {
  const requestId=`12121212-1212-4212-8212-${String(dreamId).padStart(12,'0')}`;
  await db.query(`insert into public.dreams(id,user_id,transcript) values($1,$2,$3)`,[dreamId,langUser,`dream in ${lang}`]);
  return (await db.query(`select public.admit_authenticated_analysis_job($1::uuid,$2::uuid,$3,$1::uuid,$4,false,3,10,600,100,1000) result`,[requestId,langUser,dreamId,lang])).rows[0].result;
};
await assert.rejects(() => admitLang(20,'pt'),error=>error.message==='unsupported analysis language');
await db.exec(readFileSync(new URL('../supabase/migrations/20261022040000_admit_portuguese_analysis_jobs.sql', import.meta.url),'utf8'));
for (const [index,lang] of aiLanguages.entries()) {
  const admittedLang=await admitLang(21+index,lang);
  assert.equal(admittedLang.allowed,true,lang);
  assert.equal(admittedLang.job.request_payload.lang,lang);
}
await assert.rejects(() => admitLang(30,'nl'),error=>error.message==='unsupported analysis language');
assert.equal((await db.query(`select has_function_privilege('authenticated','public.admit_authenticated_analysis_job(uuid,uuid,bigint,uuid,text,boolean,integer,integer,integer,integer,integer)','EXECUTE') granted`)).rows[0].granted,false);
await db.exec(`select set_config('test.tier','free',false)`);
await db.exec(`select set_config('test.jwt_role','authenticated',false); select set_config('test.uid','${uid}',false);`);
const permissions=(await db.query(`select
  to_regprocedure('public.complete_authenticated_chat_turn(bigint,uuid,integer,jsonb)') old_overload,
  to_regprocedure('public.fail_authenticated_chat_turn(bigint,uuid,integer,text)') old_fail_overload,
  has_function_privilege('authenticated','public.complete_authenticated_chat_turn(uuid,bigint,uuid,integer,jsonb)','EXECUTE') client_completion,
  has_function_privilege('authenticated','public.fail_authenticated_chat_turn(uuid,bigint,uuid,integer,text)','EXECUTE') client_failure,
  has_function_privilege('service_role','public.fail_authenticated_chat_turn(uuid,bigint,uuid,integer,text)','EXECUTE') service_failure,
  has_table_privilege('authenticated','public.dream_chat_messages','INSERT') client_model_insert`)).rows[0];
assert.equal(permissions.old_overload,null);
assert.equal(permissions.old_fail_overload,null);
assert.equal(permissions.client_completion,false);
assert.equal(permissions.client_failure,false);
assert.equal(permissions.service_failure,true);
assert.equal(permissions.client_model_insert,false);
await assert.rejects(() => db.query(`select public.complete_authenticated_chat_turn($1::uuid,2,$2::uuid,1,'{"role":"model","text":"forged"}'::jsonb)`,[uid,rid2]),error=>error.code==='42501');
await db.query(`insert into public.dream_chat_turns(dream_id,user_id,request_id,status,user_message,attempt_count) values(2,$1,$2,'pending','{"role":"user","text":"hi"}'::jsonb,1)`,[uid,failedTurnRequest]);
await assert.rejects(() => db.query(`select public.fail_authenticated_chat_turn($1::uuid,2,$2::uuid,1,'CLIENT_ABORT')`,[uid,failedTurnRequest]),error=>error.code==='42501');
assert.equal((await db.query(`select status from public.dream_chat_turns where request_id=$1`,[failedTurnRequest])).rows[0].status,'pending');
await db.query(`insert into public.dreams(id,user_id,transcript,exploration_started_at,chat_history) values(2,$1,'imported','2000-01-01','[{"role":"model","text":"forged"}]'::jsonb)`,[uid]);
assert.equal((await db.query(`select exploration_started_at from public.dreams where id=2`)).rows[0].exploration_started_at,null);
await db.query(`select public.fixture_sync_marker(2,'2000-01-01'::timestamptz)`);
assert.equal((await db.query(`select exploration_started_at from public.dreams where id=2`)).rows[0].exploration_started_at,null);
assert.equal((await db.query(`select count(*)::integer n from public.quota_usage where user_id=$1 and quota_type='exploration'`,[uid])).rows[0].n,0);
await db.query(`update public.dreams set exploration_started_at='2000-01-01',chat_history='[{"role":"model","text":"forged again"}]'::jsonb where id=2`);
assert.equal((await db.query(`select exploration_started_at from public.dreams where id=2`)).rows[0].exploration_started_at,null);
await db.query(`insert into public.dream_chat_turns(dream_id,user_id,request_id,status,user_message,attempt_count) values(2,$1,$2,'pending','{"role":"user","text":"hi"}'::jsonb,1)`,[uid,rid2]);
await db.exec(`select set_config('test.jwt_role','service_role',false); select set_config('test.uid','',false);`);
assert.equal((await db.query(`select public.fail_authenticated_chat_turn($1::uuid,2,$2::uuid,2,'WRONG_ATTEMPT') result`,[uid,failedTurnRequest])).rows[0].result,false);
assert.equal((await db.query(`select public.fail_authenticated_chat_turn('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid,2,$1::uuid,1,'WRONG_OWNER') result`,[failedTurnRequest])).rows[0].result,false);
assert.equal((await db.query(`select public.fail_authenticated_chat_turn($1::uuid,2,$2::uuid,1,'PROVIDER_FAILED') result`,[uid,failedTurnRequest])).rows[0].result,true);
assert.equal((await db.query(`select public.fail_authenticated_chat_turn($1::uuid,2,$2::uuid,1,'REPLAY') result`,[uid,failedTurnRequest])).rows[0].result,false);
const complete=(await db.query(`select public.complete_authenticated_chat_turn($1::uuid,2,$2::uuid,1,'{"role":"model","text":"real"}'::jsonb) result`,[uid,rid2])).rows[0].result;
assert.equal(complete.completed,true);
const marker=(await db.query(`select exploration_started_at from public.dreams where id=2`)).rows[0].exploration_started_at;
assert.ok(marker); assert.ok(Math.abs(Date.now()-new Date(marker).getTime())<30_000);
const explorationUsage=(await db.query(`select occurred_at from public.quota_usage where user_id=$1 and dream_id=2 and quota_type='exploration'`,[uid])).rows;
assert.equal(explorationUsage.length,1);
assert.equal(new Date(explorationUsage[0].occurred_at).getUTCMonth(),new Date().getUTCMonth());
assert.equal((await db.query(`select public.complete_authenticated_chat_turn($1::uuid,2,$2::uuid,1,'{"role":"model","text":"real"}'::jsonb) result`,[uid,rid2])).rows[0].result.duplicate,true);
assert.equal((await db.query(`select count(*)::integer n from public.quota_usage where user_id=$1 and dream_id=2 and quota_type='exploration'`,[uid])).rows[0].n,1);
await db.exec(`select set_config('test.jwt_role','authenticated',false); select set_config('test.uid','${uid}',false);`);
await db.query(`update public.dreams set exploration_started_at='2000-01-01' where id=2`);
assert.equal(new Date((await db.query(`select exploration_started_at from public.dreams where id=2`)).rows[0].exploration_started_at).getTime(),new Date(marker).getTime());
console.log('PASS bound receipts reject changed transcripts and repeat spend; legacy receipts denied; every AI language admitted to queued analysis; direct backdate stripped; service-only chat failure and completion; immutable server marker');
// Exact reservation refunds are necessary when Claude fails with no alternate provider.
await db.exec('alter table public.dreams add column revision_id uuid, add column updated_at timestamptz; alter table public.ai_jobs add column error_code text');
await db.exec(readFileSync(new URL('../supabase/migrations/20261025160000_refund_failed_text_analysis.sql', import.meta.url), 'utf8'));
await db.exec("select set_config('test.jwt_role','service_role',false)");
// Migration-first rollout: the previous API still calls this unchanged RPC,
// inserting no reservation_id. Its default must keep that contract usable.
const legacyGuestClaim = (await db.query("select public.claim_guest_analysis_quota('legacy-after-refund',$1,1,$2) result", [rid,hashA])).rows[0].result;
assert.equal(legacyGuestClaim.allowed, true);
assert.equal((await db.query("select count(*)::integer n from guest_analysis_quota_claims where fingerprint_hash='legacy-after-refund' and reservation_id is not null")).rows[0].n, 1);
assert.equal((await db.query("select public.claim_guest_analysis_quota('legacy-after-refund',$1,1,$2) result", [rid,hashA])).rows[0].result.code, 'ANALYSIS_ALREADY_CLAIMED');
console.log('PASS migration-first legacy guest RPC and insert compatibility');
const refundGuest = async token => (await db.query("select public.release_guest_text_analysis('refund-guest',$1,'ANALYSIS_PROVIDER_UNAVAILABLE') result", [token])).rows[0].result;
const reserveGuest = async () => (await db.query("select public.reserve_guest_text_analysis('refund-guest',$1,1,$2) result", [rid,hashA])).rows[0].result;
const firstReservation = await reserveGuest();
assert.equal(firstReservation.allowed, true);
assert.ok(firstReservation.reservation_id);
assert.equal((await reserveGuest()).code, 'ANALYSIS_ALREADY_CLAIMED');
assert.equal(await refundGuest(firstReservation.reservation_id), true);
assert.equal(await refundGuest(firstReservation.reservation_id), false);
assert.equal((await db.query("select analysis_count from guest_usage where fingerprint_hash='refund-guest'")).rows[0].analysis_count, 0);
const retryReservation = await reserveGuest();
assert.equal(retryReservation.allowed, true);
assert.notEqual(retryReservation.reservation_id, firstReservation.reservation_id);
assert.equal(await refundGuest(firstReservation.reservation_id), false); // a late failure cannot refund the retry
assert.equal((await db.query("select analysis_count from guest_usage where fingerprint_hash='refund-guest'")).rows[0].analysis_count, 1);
const receiptId = '75000000-0000-4000-8000-000000000001';
await db.query("insert into quota_usage(id,user_id,dream_id,quota_type,metadata) values($1,$2,1,'analysis','{\"source\":\"api_pre_provider\"}')",[receiptId,uid]);
assert.equal((await db.query("select release_authenticated_text_analysis($1,$2,'ANALYSIS_PROVIDER_UNAVAILABLE') result",['bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',receiptId])).rows[0].result,false);
assert.equal((await db.query("select release_authenticated_text_analysis($1,$2,'ANALYSIS_PROVIDER_UNAVAILABLE') result",[uid,receiptId])).rows[0].result,true);
assert.equal((await db.query("select release_authenticated_text_analysis($1,$2,'ANALYSIS_PROVIDER_UNAVAILABLE') result",[uid,receiptId])).rows[0].result,false);
const jobId = '75000000-0000-4000-8000-000000000002';
const workerRequest = '75000000-0000-4000-8000-000000000003';
await db.query("update dreams set analysis_status='pending',analysis_request_id=$1 where id=1",[workerRequest]);
const workerHash = (await db.query("select encode(pg_catalog.sha256(convert_to(transcript,'UTF8')),'hex') hash from dreams where id=1")).rows[0].hash;
await db.query("insert into quota_usage(id,user_id,dream_id,quota_type,metadata) values($1,$2,1,'analysis',jsonb_build_object('source','analysis_job_admission','analysis_request_id',$3::text))",[receiptId,uid,workerRequest]);
await db.query("insert into ai_jobs(id,user_id,dream_id,job_type,status,client_request_id) values($1,$2,1,'analyze_dream','running',$3)",[jobId,uid,workerRequest]);
await db.query("update ai_jobs set status='queued' where id=$1",[jobId]);
assert.equal((await db.query('select count(*)::integer n from quota_usage where id=$1',[receiptId])).rows[0].n,1);
await db.query("update ai_jobs set status='failed',error_code='ANALYSIS_PROVIDER_UNAVAILABLE' where id=$1",[jobId]);
assert.equal((await db.query('select count(*)::integer n from quota_usage where id=$1',[receiptId])).rows[0].n,0);
assert.equal((await db.query("select analysis_status from dreams where id=1")).rows[0].analysis_status,'failed');
assert.equal((await db.query("select public.claim_authenticated_analysis_quota_bound($1,1,$2,$3) result",[uid,workerRequest,workerHash])).rows[0].result.code,'ANALYSIS_NOT_PENDING');
await db.query("update dreams set analysis_status='pending',analysis_request_id=$1 where id=1",[rid2]);
// Repeated failed status and an image job must not refund unrelated quota.
await db.query("insert into quota_usage(id,user_id,dream_id,quota_type,metadata) values($1,$2,1,'analysis',jsonb_build_object('source','analysis_job_admission','analysis_request_id',$3::text))",[receiptId,uid,workerRequest]);
await db.query("update ai_jobs set status='failed',error_code='ANALYSIS_PROVIDER_UNAVAILABLE' where id=$1",[jobId]);
assert.equal((await db.query('select count(*)::integer n from quota_usage where id=$1',[receiptId])).rows[0].n,1);
assert.equal((await db.query("select analysis_status from dreams where id=1")).rows[0].analysis_status,'pending');
await db.query("update ai_jobs set job_type='generate_image',status='running' where id=$1",[jobId]);
await db.query("update ai_jobs set status='failed',error_code='ANALYSIS_PROVIDER_UNAVAILABLE' where id=$1",[jobId]);
assert.equal((await db.query('select count(*)::integer n from quota_usage where id=$1',[receiptId])).rows[0].n,1);
assert.equal((await db.query("select analysis_status from dreams where id=1")).rows[0].analysis_status,'pending');
await db.query("update ai_jobs set job_type='analyze_dream',status='running' where id=$1",[jobId]);
await db.query("update ai_jobs set status='failed',error_code='ANALYSIS_PROVIDER_UNAVAILABLE' where id=$1",[jobId]);
assert.equal((await db.query("select analysis_status,analysis_request_id from dreams where id=1")).rows[0].analysis_request_id,rid2);
assert.equal((await db.query("select analysis_status from dreams where id=1")).rows[0].analysis_status,'pending');
assert.equal((await db.query('select count(*)::integer n from quota_usage where id=$1',[receiptId])).rows[0].n,0);
// A committed reading must retain its receipt, even after a lost reply or
// a legacy worker's unconditional requeue. Check the trigger as defense in depth.
for (const priorStatus of ['succeeded', 'queued', 'running']) {
  await db.query("update ai_jobs set status=$2 where id=$1", [jobId, priorStatus]);
  await db.query("update dreams set analysis_status='done',is_analyzed=true,analysis_request_id=$1 where id=1", [workerRequest]);
  await db.query("insert into quota_usage(id,user_id,dream_id,quota_type,metadata) values($1,$2,1,'analysis',jsonb_build_object('source','analysis_job_admission','analysis_request_id',$3::text)) on conflict(id) do nothing", [receiptId,uid,workerRequest]);
  await db.query("update ai_jobs set status='failed',error_code='ANALYSIS_PROVIDER_UNAVAILABLE' where id=$1", [jobId]);
  assert.equal((await db.query('select count(*)::integer n from quota_usage where id=$1', [receiptId])).rows[0].n, 1, `completed reading keeps receipt after ${priorStatus}->failed`);
  assert.equal((await db.query('select analysis_status from dreams where id=1')).rows[0].analysis_status, 'done');
}
console.log('PASS completed readings keep receipts across succeeded, queued and running failure writes');
// A model call whose completion is rejected because the client edited its
// transcript has already consumed its reservation. Repeating it cannot be free.
await db.query("update ai_jobs set status='running' where id=$1", [jobId]);
await db.query("update dreams set analysis_status='pending',is_analyzed=false where id=1");
await db.query("update ai_jobs set status='failed',error_code='ANALYSIS_TRANSCRIPT_CHANGED' where id=$1", [jobId]);
assert.equal((await db.query('select count(*)::integer n from quota_usage where id=$1', [receiptId])).rows[0].n, 1, 'client transcript changes must retain the consumed receipt');
assert.equal((await db.query('select analysis_status from dreams where id=1')).rows[0].analysis_status, 'failed');
console.log('PASS client transcript changes close the request without refunding it');
// Shared fail-closed policy: actual SQL RPCs and trigger must agree with TS.
const refundPolicySource = readFileSync(new URL('../supabase/functions/api/lib/textAnalysisRefund.ts', import.meta.url), 'utf8');
const refundAllowlist = refundPolicySource.match(/REFUNDABLE_TEXT_ANALYSIS_FAILURE_CODES = \[([\s\S]*?)\] as const/)?.[1] ?? '';
const refundableCodes = [...refundAllowlist.matchAll(/'([A-Z_]+)'/g)].map(match => match[1]);
assert.equal(refundableCodes.length, 8);
const retainedCodes = ['ANALYSIS_TRANSCRIPT_CHANGED', 'DREAM_NOT_FOUND', 'ANALYSIS_REQUEST_STALE',
  'ANALYSIS_STATE_CONFLICT', 'INVALID_TRANSCRIPT', 'ANALYSIS_CLIENT_CANCELLED', 'ANALYSIS_JOB_FAILED',
  'ANALYSIS_TRANSIENT', 'UNKNOWN_FUTURE_FAILURE', null];
for (const code of [...refundableCodes, ...retainedCodes]) {
  const refundable = refundableCodes.includes(code);
  assert.equal((await db.query('select private.is_refundable_text_analysis_failure($1) allowed', [code])).rows[0].allowed, refundable, `SQL/TS policy drift for ${code}`);
  await db.query("update dreams set analysis_status='pending' where id=1");
  await db.query("update ai_jobs set status='running' where id=$1", [jobId]);
  await db.query("insert into quota_usage(id,user_id,dream_id,quota_type,metadata) values($1,$2,1,'analysis',jsonb_build_object('source','analysis_job_admission','analysis_request_id',$3::text)) on conflict(id) do nothing", [receiptId,uid,workerRequest]);
  await db.query("update ai_jobs set status='failed',error_code=$2 where id=$1", [jobId,code]);
  assert.equal((await db.query('select count(*)::integer n from quota_usage where id=$1', [receiptId])).rows[0].n, refundable ? 0 : 1, `job refund policy: ${code}`);
  assert.equal((await db.query('select analysis_status from dreams where id=1')).rows[0].analysis_status, 'failed');
  await db.query('delete from quota_usage where id=$1', [receiptId]);
  await db.query("insert into quota_usage(id,user_id,dream_id,quota_type,metadata) values($1,$2,1,'analysis','{\"source\":\"api_pre_provider\"}')", [receiptId,uid]);
  assert.equal((await db.query('select public.release_authenticated_text_analysis($1,$2,$3) released', [uid,receiptId,code])).rows[0].released, refundable, `account refund policy: ${code}`);
  assert.equal((await db.query('select count(*)::integer n from quota_usage where id=$1', [receiptId])).rows[0].n, refundable ? 0 : 1);
  await db.query('delete from quota_usage where id=$1', [receiptId]);
  const reservation = await reserveGuest();
  const token = reservation.reservation_id ?? retryReservation.reservation_id;
  assert.equal((await db.query("select public.release_guest_text_analysis('refund-guest',$1,$2) released", [token,code])).rows[0].released, refundable, `guest refund policy: ${code}`);
  assert.equal((await db.query("select analysis_count from guest_usage where fingerprint_hash='refund-guest'")).rows[0].analysis_count, refundable ? 0 : 1);
  // Restore quota for the next negative control without changing its token.
  if (!refundable) assert.equal((await db.query("select public.release_guest_text_analysis('refund-guest',$1,'ANALYSIS_PROVIDER_UNAVAILABLE') released", [token])).rows[0].released, true);
}
console.log('PASS all eight service codes refund; client, unknown, legacy generic and missing codes retain quota across jobs, account and guest RPCs');
await db.exec("select set_config('test.jwt_role','authenticated',false)");
await assert.rejects(reserveGuest, /Service role required/);
await assert.rejects(() => refundGuest(retryReservation.reservation_id), /Service role required/);
await assert.rejects(() => db.query("select release_authenticated_text_analysis($1,$2,'ANALYSIS_PROVIDER_UNAVAILABLE')",[uid,receiptId]), /Service role required/);
assert.equal((await db.query("select has_function_privilege('authenticated','public.release_authenticated_text_analysis(uuid,uuid,text)','execute') allowed")).rows[0].allowed,false);
console.log('PASS text analysis refunds: service-only, owner-bound, idempotent, stale-token safe; retries hold quota; terminal service failures refund; client failures only close pending state; newer requests and image failures unchanged');


// Check both completion orders against the migrated procedures. A smaller
// harness already exercises the quota and transcript binding above.
await db.exec(`
  alter table public.dreams add column title text, add column shareable_quote text,
    add column theme text, add column precise_theme text, add column dream_type text,
    add column analysis_details jsonb, add column image_url text,
    add column image_generation_failed boolean, add column image_generation_error_code text;
  alter table public.ai_jobs add column result_payload jsonb, add column error_message text,
    add column attempt_count integer default 0, add column started_at timestamptz, add column finished_at timestamptz;
  create function public.legacy_dream_theme(text) returns text language sql as $$ select $1 $$;
  select set_config('test.jwt_role','service_role',false), set_config('test.uid','',false);
`);
await db.exec(extractFunction('20260916115955_harden_image_retry_exhaustion_and_role_errors.sql',
  'create or replace function public.admit_ai_job('));
await db.exec(readFileSync(new URL('../supabase/migrations/20261211133025_parallel_dream_illustration.sql', import.meta.url), 'utf8'));
const row = async (sql, args) => (await db.query(sql, args)).rows[0];
const reading = { title: 'The dream', interpretation: 'A reading', theme: 'calm', imagePrompt: 'Prompt for a serial illustration' };
const directReading = { ...reading, imagePrompt: '', illustrationFromTranscript: true, analysisTranscriptHash: 'v1:01234567' };
const scenarios = ['image-first', 'reading-first', 'no-early-admission', 'transcript-edited', 'reading-failed', 'no-consent', 'existing-image'];
for (const [index, state] of scenarios.entries()) {
  const readingId = randomUUID();
  const imageId = randomUUID();
  const analysisRequest = randomUUID();
  const dreamId = 100 + index;
  const oldImage = state === 'existing-image' ? 'existing-image' : null;
  await db.query("insert into dreams(id,user_id,transcript,analysis_status,analysis_request_id,image_url) values($1,$2,'dream A','pending',$3,$4)", [dreamId, uid, analysisRequest, oldImage]);
  await db.query(`insert into ai_jobs(id,user_id,dream_id,job_type,status,client_request_id,request_payload)
    values($1,$2,$3,'analyze_dream','running',$4,jsonb_build_object('transcript_sha256',$5::text,'replaceExistingImage',$6::boolean))`,
    [readingId, uid, dreamId, analysisRequest, hashA, state !== 'no-consent']);
  const admitImage = id => row('select public.admit_parallel_dream_illustration($1,$2,3,10,600,100,1000) r', [readingId, id]);
  if (state === 'no-early-admission') {
    const { r } = await row('select public.complete_authenticated_analysis_job($1,$2,$3,3,10,600,100,1000) r',
      [readingId, JSON.stringify(directReading), imageId]);
    assert.equal(r.image_job.status, 'queued');
    assert.equal(r.image_job.request_payload.analysisTranscriptSha256, hashA);
    assert.equal(r.image_job.request_payload.prompt, undefined);
    const { analysis_details: details } = await row('select analysis_details from dreams where id=$1', [dreamId]);
    assert.equal(details.illustrationJobId, imageId);
    assert.equal(details.analysisTranscriptHash, directReading.analysisTranscriptHash);
    continue;
  }
  const admission = (await admitImage(imageId)).r;
  if (state === 'no-consent' || oldImage) {
    assert.equal(admission, null, state);
    continue;
  }
  assert.equal(admission.job.id, imageId);
  assert.equal((await admitImage(randomUUID())).r.job.id, imageId, 'duplicate admission retains the job and provider budget');
  await db.query("update ai_jobs set status='running',attempt_count=1 where id=$1", [imageId]);
  const finish = async () => (await row("select public.finish_parallel_dream_illustration($1,'published-image') r", [imageId])).r;
  const complete = async () => (await row('select public.complete_authenticated_analysis_job($1,$2,$3,3,10,600,100,1000) r',
    [readingId, JSON.stringify(directReading), randomUUID()])).r;
  const dreamImage = async () => (await row('select image_url from dreams where id=$1', [dreamId])).image_url;
  if (state === 'transcript-edited') {
    await db.query("update dreams set transcript='dream B' where id=$1", [dreamId]);
    assert.equal(await finish(), 'stale');
    assert.equal((await complete()).code, 'ANALYSIS_TRANSCRIPT_CHANGED');
    assert.equal(await dreamImage(), null);
    continue;
  }
  if (state === 'reading-first') {
    assert.equal((await complete()).image_job.status, 'running');
    assert.equal((await row('select analysis_details from dreams where id=$1', [dreamId])).analysis_details.illustrationJobId, imageId);
  }
  assert.equal(await finish(), 'complete');
  assert.equal(await finish(), 'complete', 'retrying after a lost response commits once');
  if (state !== 'reading-first') {
    assert.equal(await dreamImage(), null, 'the image remains private while the reading is pending');
    assert.equal((await row('select result_payload from ai_jobs where id=$1', [imageId])).result_payload, null);
  }
  if (state === 'reading-failed') {
    await db.query("update ai_jobs set status='failed',error_code='ANALYSIS_PROVIDER_UNAVAILABLE' where id=$1", [readingId]);
    const discard = async () => (await row('select public.discard_unpublished_dream_illustration($1) r', [readingId])).r;
    assert.equal(await discard(), 'published-image');
    assert.equal(await discard(), null);
    assert.equal(await dreamImage(), null);
    continue;
  }
  if (state === 'image-first') assert.equal((await complete()).image_job.status, 'succeeded');
  assert.equal(await dreamImage(), 'published-image');
  assert.equal((await row('select result_payload from ai_jobs where id=$1', [imageId])).result_payload.imageUrl, 'published-image');
}
console.log('PASS parallel illustration admission and both finish orders, edit protection, discarded orphans and opt-in');

// The local backend runs without the Realtime process. Exercise the actual
// migration against a minimal Realtime schema to verify the SQL boundary.
await db.exec(`
  create schema realtime;
  create table realtime.messages(topic text, extension text, event text, payload jsonb, private boolean);
  alter table realtime.messages enable row level security;
  grant usage on schema realtime, auth to authenticated;
  grant select, insert on realtime.messages to authenticated;
  create function realtime.topic() returns text language sql stable as $$
    select current_setting('test.realtime_topic', true)
  $$;
  create function realtime.send(p jsonb,e text,t text,v boolean) returns void language sql as $$
    insert into realtime.messages values(t,'broadcast',e,p,v)
  $$;
`);
const migrations = new URL('../supabase/migrations/', import.meta.url);
await db.exec(readFileSync(new URL('20261211153626_dream_ai_job_updates.sql', migrations), 'utf8'));
await db.query("update ai_jobs set status='running' where id=$1", [jobId]);
await db.query("update ai_jobs set status='succeeded' where id=$1", [jobId]);
const event = await row('select topic,event,payload,private from realtime.messages', []);
assert.deepEqual(event, {
  topic: 'dream-jobs:' + uid, event: 'job_finished', private: true,
  payload: { dreamId: 1, requestId: workerRequest, jobType: 'analyze_dream' },
});
await db.exec('set role authenticated');
await db.query("select set_config('test.realtime_topic',$1,false),set_config('test.uid',$2,false)", [event.topic, uid]);
assert.equal((await row('select count(*)::integer n from realtime.messages', [])).n, 1);
await assert.rejects(() => db.query("insert into realtime.messages values($1,'broadcast','job_finished','{}',true)", [event.topic]), /row-level security/);
await db.query("select set_config('test.uid',$1,false)", [randomUUID()]);
assert.equal((await row('select count(*)::integer n from realtime.messages', [])).n, 0);
await db.exec('reset role');
await db.exec(`
  create or replace function realtime.send(p jsonb,e text,t text,v boolean) returns void language plpgsql as $$
  begin raise exception 'Fixture realtime temporarily unavailable'; end $$;
`);
await db.query("update ai_jobs set status='running' where id=$1", [jobId]);
await db.query("update ai_jobs set status='succeeded' where id=$1", [jobId]);
assert.equal((await row('select status from ai_jobs where id=$1', [jobId])).status, 'succeeded');
console.log('PASS private job invalidation, no cross-account read or client send, and durable completion when Realtime fails');

await db.close();
