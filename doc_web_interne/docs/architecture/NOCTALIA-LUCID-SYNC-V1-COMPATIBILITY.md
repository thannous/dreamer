# Lucid autonomous decisions and sync v1

PR #114 introduces autonomous `sign:lucid:*` decisions. Older clients derive only Journal signs and can upload deletion tombstones for these unfamiliar IDs. They also reconcile the shared Atlas singleton against their own sources.

Until a server protocol v2 provides an isolated namespace, the client keeps autonomous sign decisions and the entire Atlas overlay local. Legacy sign decisions and compatible training entities, including observations, continue synchronizing. Local storage, account/guest merging and exports retain the autonomous data. This is a temporary loss of cross-device synchronization for these two domains, not a cloud migration.

[Sync tests](../../../apps/lucid/core/services/__tests__/sync.test.ts) cover
quarantine and replay.

An older binary installed over the same local storage can still reconcile these IDs destructively. This patch does not guarantee binary downgrade safety. Protocol v2 must isolate both reads and writes from old clients, define migration/recovery of pre-existing remote values, and validate mixed-version behavior before re-enabling synchronization.
