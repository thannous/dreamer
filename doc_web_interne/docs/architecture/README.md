# Architecture Remediation Specs

This folder contains implementation specs for the top architecture failure modes identified from the repo.

## Specs

- [Noctalia — premier lot de fiabilité](./NOCTALIA-RELIABILITY-LOT-A.md)
- [01-api-chokepoint-and-async-ai.md](./01-api-chokepoint-and-async-ai.md)
- [02-durable-sync-and-convergence.md](./02-durable-sync-and-convergence.md)
- [03-subscription-entitlement-convergence.md](./03-subscription-entitlement-convergence.md)
- [04-database-contract-and-schema-drift.md](./04-database-contract-and-schema-drift.md)
- [05-guest-session-and-quota-hardening.md](./05-guest-session-and-quota-hardening.md)
- [AI call ownership and abuse hardening](./ai-call-hardening/hardening.md)

## Scope

These specs are based on confirmed repo evidence in:

- `apps/dreamer/features/journal/useDreamJournal.ts`
- `apps/dreamer/features/journal/useDreamPersistence.ts`
- `apps/dreamer/features/journal/sync/useOfflineSyncQueue.ts`
- `apps/dreamer/features/analysis/ai/real.ts`
- `shared/subscription/serverSync.ts`
- `apps/dreamer/features/quota/providers/RemoteGuestQuotaProvider.ts`
- `apps/dreamer/features/quota/providers/SupabaseQuotaProvider.ts`
- `supabase/functions/api/*`
- `supabase/functions/revenuecat-webhook/index.ts`
- `supabase/migrations/*`

They are written as internal implementation docs, not user-facing product documentation.
