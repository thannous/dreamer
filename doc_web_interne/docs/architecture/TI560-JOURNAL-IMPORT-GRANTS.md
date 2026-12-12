# TI-560: explicit Journal import grant transport

The [transport types](../../../scripts/ti560/import-contract.d.ts),
[source checks](../../../scripts/ti560/import-contract.test.cjs) and
[disposable database tests](../../../scripts/ti560/qualify-import-local.cjs)
cover distinct parts of the grant protocol. A cursor alone cannot authorize
a read. Source checks cannot establish whether a deployed issuer recognizes
the expected clients.

Pages use ascending ID keysets bounded by the grant watermark. This is not a
transactional snapshot across pages. A grant share lock serializes each page
against revocation; an already executing page can complete before revocation
returns. Revocation prevents later page calls. Received client copies cannot be
revoked remotely by this transport.

A future bounded TTL cleanup should delete expired grants; no production cron is
created here. Unlimited repeated grant creation is not claimed abuse-resistant;
rate limiting and UI activation are rollout gates.
