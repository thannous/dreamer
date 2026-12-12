# Spec 05: Harden Guest Session Issuance and Make Guest Quota Failure Modes Explicit

The March 15 review corrected the original diagnosis. Local recording has
to survive an unavailable guest service. An optimistic local counter would
risk authorizing paid work during an outage.

The [guest provider cases](../../../apps/dreamer/features/quota/providers/__tests__/RemoteGuestQuotaProvider.test.ts),
[session tests](../../../shared/auth/__tests__/guestSession.test.ts) and
[issuance tests](../../../supabase/functions/api/routes/guestSession.test.ts)
supersede the March platform matrix.

The proposed alert levels were Android issuance success below 98% or degraded
usage over five times baseline. Their usefulness depends on production traffic
and the user experience when a platform cannot issue a session.
