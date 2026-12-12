# Spec 04: Treat the Database as a Versioned Contract and Detect Drift Early

The March 15 review found no readiness check. The
[manifest](../../../supabase/db-contract.manifest.json),
[checker](../../../scripts/check-db-contract.js) and
[local database evidence](NOCTALIA-TI528-LOCAL-QUALIFICATION.md)
now document the scope of local validation.

The operational question is whether a deployed database diverges from that
scope. Local migration replay cannot exclude unmanaged production changes.
The original proposals included a remote schema comparison before rollout,
a diagnostic version table, and alerts after two consecutive canary failures.
This record establishes no hosted result.
