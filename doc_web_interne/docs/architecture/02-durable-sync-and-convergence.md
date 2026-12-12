# Spec 02: Make Offline Sync Durable and Convergent

Closed on 2026-03-16.

The March 15 review traced loss risk to account changes clearing a shared
queue and to missing conflict markers. Restart already reloaded pending work.
Recovery must protect work left by the previous account, even on a shared device.

[Replay and queue tests](../../../apps/dreamer/features/journal/sync/__tests__/)
and [database qualification](../../../scripts/ti528/journal-local.test.ts)
cover the two sides. Historical device results are in [TI-531](NOCTALIA-TI531-JOURNAL-QUALIFICATION.md).

## Open Questions

- whether failed queues should be exportable for support/debugging
- whether guest-created local dreams should migrate through the same sync log once authenticated
