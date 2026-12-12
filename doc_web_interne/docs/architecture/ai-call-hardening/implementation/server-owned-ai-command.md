# Implementation Plan: Server-Owned Durable AI Command

## Selected Design And Constraints

The selected design is Option 2 from the hardening proposal: one idempotent server command owns quota authorization, durable state transitions, analysis persistence, and image enqueueing. Local capture remains available independently. Native speech files with pre-existing changes are outside this plan.

## Source Revision And Drift Check

- Design revision: `5a675e0d2d6ff164e3b43f6c28216fa602c14c8b`
- Evidence digest: `b00837e3c7968f3bf46eca3353eecda08aa2db4c5612a153f9bf7dc7028c1c6c`
- Initial drift: unrelated user-owned speech changes only

## Compatibility And Migration

All schema changes are additive first. Existing `generate_image` jobs keep their current worker. The client accepts both synchronous analysis results and `202` job acknowledgements during rollout. Old endpoints remain until telemetry proves no supported build calls them.

Realtime is deliberately deferred in this implementation. `ai_jobs` has no client-readable RLS policy and is intentionally service-only; exposing it merely to save a handful of bounded, backoff-controlled status reads would enlarge the privacy boundary. Foreground-aware polling reads one job and then one dream. A private, user-scoped completion channel can be added later if measured polling volume justifies that boundary.

The [admission](../../../../../scripts/ti528/admission-local.test.ts),
[job](../../../../../scripts/ti528/jobs-local.test.ts) and
[lease](../../../../../scripts/ti528/leases-local.test.ts) suites exercise
the database. The [route tests](../../../../../supabase/functions/api/routes/analysisJobs.test.ts)
exercise the command boundary.

## Tests And Security Validation

Database validation now covers both the full repository history and focused behavior:

- the first tracked migration contains the recovered, idempotent baseline for the Dashboard-created `public.dreams`, `public.quota_usage`, and `public.waitlist_subscribers` tables, so later historical `ALTER TABLE` statements have a reproducible starting point;
- the historical waitlist `bigint` to UUID conversion now changes the column type before installing its UUID default, and the generated Realtime trigger is conditional because `realtime.subscription` is platform-owned and may not yet exist during application migration replay;
- `supabase db reset --local --no-seed` recreates the database and applies all 44 tracked migrations through `20260722134500_add_idempotent_chat_turns.sql`, including the service-only `ai_jobs` grant correction;
- `supabase migration list --local` reports the same 44 versions locally and in the reset database, `npm run db:contract:check:local` passes all 46 checks, and Supabase database lint reports no errors;
- all five new migrations also apply in order on an isolated PostgreSQL 17.6 harness, where behavior assertions cover actor/global rate limits, exact quota consumption, idempotency input binding, job completion with prompt reuse, chat replay/concurrency/attempt leases, normalized quota counts, and absence of direct client grants.

The final source snapshot also passes:

- all 204 Jest suites (1,929 tests), including native speech-recognition and Android fallback coverage;
- all 76 Deno API and webhook tests and `deno check --frozen` for the API, analysis worker, and image worker;
- application and test TypeScript checks;
- full lint with zero errors (the repository still reports 57 non-blocking React/lint warnings outside this hardening gate);
- a full tracked local Supabase reset, migration-history alignment, and all 46 database contract checks (database lint retains one non-blocking unused-variable warning in `complete_authenticated_chat_turn`);
- the mobile security audit with zero failed automated checks; dynamic device, release-artifact, and supply-chain checks remain explicit manual/release gates.

## Performance And Resource Benchmarks

Record command acknowledgement latency, provider latency, queue age, attempts, terminal failures, per-dream fetch bytes, polling requests per completed job, and Gemini calls per analyzed dream. Compare the current flow with the candidate on the same scripted workload; no percentage target is claimed before a baseline exists.

## Rollout And Rollback

The backend rollout completed in production on 2026-07-22: the service-only grant correction and five additive migrations were applied, followed by the API function, analysis worker, and updated image worker. Android build 3.0.0 (41) was then built from commit `2b0b8c9de` with the isolated `ai-internal` profile and `EXPO_PUBLIC_ANALYSIS_JOBS_ENABLED=true`, and submitted to Google Play Internal Testing. The public production profile remains unchanged. Disable the flag to return a flagged client to synchronous analysis. Keep new rows readable and drain queued jobs before removing worker code. Database rollback is forward-compatible: stop creating the new job type before removing any additive object.

## Production Rollout Evidence And Remaining Gates

- Authenticated analysis defaults: one active/free, two active/Plus, four/free and twelve/Plus per ten-minute window, three worker attempts, and a global backlog ceiling of 200. All are bounded environment overrides.
- Quick categorization remains optional and non-blocking; it never delays durable save and has no automatic transport retry.
- Guest analysis remains synchronous behind signed guest identity and atomic quotas; the authenticated job flag does not change guest behavior.
- Production migration history contains the same 44 versions as the tracked repository. The latest deployed versions are `20260722120413`, `20260722123000`, `20260722124500`, `20260722130000`, `20260722133000`, and `20260722134500`.
- Production Edge Functions are active as `api` v92, `analysis-job-worker` v1, and `image-job-worker` v11. External unauthenticated worker probes return `401`, while the API CORS probe returns `200`.
- `anon` and `authenticated` have no direct table privileges on `ai_jobs`; `service_role` retains only `SELECT`, `INSERT`, `UPDATE`, and `DELETE`. The authenticated command RPCs are deliberately executable only by `authenticated` and `service_role`, with an empty `search_path`.
- Post-rollout Supabase advisors add only expected notices for private RLS tables without client policies, authenticated command RPCs, and new/unused indexes. The unindexed `dream_chat_messages.user_id` foreign key remains a non-blocking performance follow-up.
- Production telemetry must prove supported-client usage before any legacy endpoint is removed.
- EAS build `d9138dcf-d9a3-4360-bf2c-9e791187fcd8` finished as Android 3.0.0 (41), and submission `ef35c406-fbd8-483b-b35e-0d982fd6bb3c` completed for Google Play Internal Testing. A real authenticated device test and production telemetry remain required before promoting the feature to the public production profile.
