# Supabase backend

Start with the [local backend and database checks](../../supabase/README.md).
The [migrations](../../supabase/migrations/) define the database.
Run `npm run migrations:grants` to check permissions and row security.

For an approved Expo target, `npm run start:supabase` uses the private
`.env.supabase` profile. Match the Supabase URL, public client key and API
endpoint to the same project. Keep [server credentials](../../supabase/functions/.env.example)
out of client profiles and Git. Creating projects, changing secrets and
deploying each require authorization.

## Analysis refunds

On a backend that predates the [refund migration](../../supabase/migrations/20261025160000_refund_failed_text_analysis.sql),
the database must be ready before rolling out `analysis-job-worker`, `api`
and `capture-recall`, in that order. Older synchronous callers cannot request
the new refunds. See [the failure cases](../../supabase/functions/api/lib/textAnalysisRefund.test.ts).

## iOS guest App Attest release preparation

Coordinate server activation with binary availability. Older iOS builds
can lose access to guest AI until updated. Local journal recording remains
available. Qualify Lucid analytics separately from Dreamer guest AI.

1. Check the [migration history](../../supabase/migrations/20261021201025_ios_guest_app_attest.sql),
   App Attest capability and provisioning profile for each signed app.
2. Match `IOS_APP_ATTEST_ALLOWED_APPS` to the signed bundle, App ID prefix,
   entitlement, distribution method, native build number and target API.
   Check the [allowlist examples and refusal cases](../../supabase/functions/api/routes/guestSession.test.ts)
   before retiring an older build. An exact exception can keep it eligible
   below the minimum. Some supported iOS versions omit the authenticated
   build number, so the minimum alone cannot guarantee retirement.
3. On an owned physical iPhone against a matching non-production backend,
   exercise initial attestation, refresh, access and refusals with fresh
   sessions. Simulator results and [fixture tests](../../supabase/functions/api/lib/appleAppAttest.test.ts)
   cannot establish physical device behavior.

Apple documents [attestation validation](https://developer.apple.com/documentation/devicecheck/validating-apps-that-connect-to-your-server)
and [environment selection](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.developer.devicecheck.appattest-environment).
