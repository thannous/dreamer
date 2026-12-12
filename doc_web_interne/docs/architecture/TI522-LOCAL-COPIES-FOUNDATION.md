# TI-522 local import foundation

A confirmation in the app cannot establish authority to read a journal.
The [reader](../../../apps/lucid/features/journal-import/reader.ts) needs an
authenticated session and the [grant](TI560-JOURNAL-IMPORT-GRANTS.md).
Cancellation cannot undo an atomic OS write already issued in the old
namespace. Independent engines writing to the same destination are unsupported.

The storage test used 2,501 Unicode transcripts exceeding 1.5 MB under a
mocked crypto limit. Materializing a snapshot per page still costs memory.
The unpublished v1 prototype had no migration to v2.

Nineteen focused deterministic tests cover 0/1/2,501 entries, cancellation/source/destination switches during reads, storage/read failures and durable resume, deduplication, local conflicts, tombstones, grant expiry and strict field projection. Native encryption/device behavior and a real scoped RPC are not qualified here.

## Scoped RPC reader preparation

Seventeen additional reader tests cover opaque pagination, exact mapping, denied/malformed results, source/destination/client changes, expiry and generation changes. These use an injected RPC stub; no claim is made that an OAuth client or deployed migration is active. That test run excluded the consent UI and real scoped clients.
