# Spec 03: Converge Subscription State on a Single Server-Side Source of Truth

The March 15 review identified a purchase race. A JWT issued before a
subscription change could outlive a webhook and keep a paying user on free
quotas. The May 8 review confirmed the [server-owned state](../../../supabase/migrations/20260316140000_add_subscription_state_convergence.sql).
The [server update tests](../../../supabase/functions/api/lib/subscriptionState.test.ts)
and [client reconciliation tests](../../../shared/subscription/__tests__/serverSync.test.ts)
cover different parts of that race.

The review left Test Store and Play Internal purchase, restore and webhook
convergence unverified. It proposed investigating delays above 60 seconds,
webhook failures above 1% in 15 minutes and unexpected reconcile spikes.

## Risks

- changing quota enforcement touches critical DB triggers and RPCs
- backfilling existing users into `subscription_state` needs careful rollout

## Open Questions

- whether `premium` should remain as an alias or be removed entirely from all client/server types
- whether to expose subscription version to the app via auth refresh or a dedicated endpoint only
