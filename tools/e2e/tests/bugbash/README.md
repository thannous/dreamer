# Bug bash repros

A pre-release bug bash (`npm run test:bugbash:prerelease`) explores Dreamer
web in mock mode. A confirmed bug is a test in this directory that fails on
the assertion that describes the expected behaviour, tagged `bugbash`.

GitHub Actions does not run these tests, which fail until the bug is fixed. Replay
them with `npm run test:bugbash:repros` (`--tag bugbash`). After the fix, remove the
tag and keep the test with the other journeys. An empty repro directory means no
repros were selected; it does not prove an exploration or triage took place.

Run `npm run test:bugbash:prerelease -- --plan` for current charters
or `--charter saisies-limites` for a bounded pilot. These are guest sessions.
A browser storage snapshot cannot restore the in-memory mock identity.
Use the live persona suite for signed-in Plus discovery.

Read `.e2e/bugbash/<id>/receipt.json` and the [outcome checks](../../bugbash-prerelease.test.mjs).
Exit 0 means no observations, 1 needs triage and 2 means incomplete execution.
Findings remain unconfirmed.

Keep the raw receipt intact. Save `triage.json` beside it, keyed by each finding's
`id`, with `status` (`rejected`, `warning`, `confirmed`, `unresolved`), `reason`,
`reproTest`, `reproReport` and `reproResult`. Check the original trace and screen;
reject fixture/intended-behavior/environment issues with a concrete reason.
A confirmed bug needs a tagged repro that actually failed with `ASSERTION_FAILED`,
not a selector error or the explorer's own judgment. Keep unresolved observations
explicit; a campaign exit code alone never establishes release readiness.
