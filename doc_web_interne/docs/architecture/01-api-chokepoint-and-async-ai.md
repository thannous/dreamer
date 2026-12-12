# Spec 01: Break Up the API Chokepoint and Move AI Work Off the Request Path

## Verification Snapshot (2026-07-22)

- The recovered historical schema baseline now survives a full `supabase db reset --local --no-seed`: all 44 tracked migrations apply and all 46 database contract checks pass.
- The production backend now contains the same 44 migration versions and active `api` v92, `analysis-job-worker` v1, and `image-job-worker` v11 deployments. Android build 3.0.0 (41) enables the authenticated analysis client flag only on the `ai-internal` channel and has been submitted to Google Play Internal Testing; the public production profile remains unchanged.
- The remaining operational risk is source-derived rather than measured: unrelated command, quota, subscription, chat, transcription, and synchronous analysis requests still share the `api` function failure domain.
- The migrations and backend functions are production-deployed, and the durable authenticated-analysis path is available to the Google Play internal build. It is not yet validated on a real authenticated device or promoted to the public production profile.
- The full local migration reset and focused PostgreSQL 17.6 behavior checks pass, and the production schema/function rollout is verified. End-to-end promotion remains gated on an authenticated internal-device test and telemetry from build 41.

## Unresolved design

Splitting guest, quota, commands, chat and subscription traffic is worthwhile
only if measurements show correlated latency or saturation. The
[decision record](ai-call-hardening/proposals/centralize-ai-command-ownership.md)
weighs that cost against worker isolation and recovery polling.
[Admission tests](../../../scripts/ti528/jobs-local.test.ts) exercise durable
jobs. A provider outage still needs a separate isolation measurement.

The original timeout proposals were 5–10 s for guest and command calls, 3–5 s
for quota, 8–10 s for subscriptions and 20–30 s for chat. The proposed alerts
were analysis queue age above two minutes, over 2% server errors in five
minutes, or over 5% worker failures in fifteen minutes. These remain proposals.
