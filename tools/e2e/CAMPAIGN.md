# Complete campaign and focused commands

The overview of the TesterArmy journeys: how to run the complete web campaign, the
command for each scope, and what a pass does and does not prove. Versions, workers,
authoring, native Release runs and evidence rules are in the [TesterArmy guide](README.md).

## Run the complete web campaign

```sh
mise exec -- npm ci
mise exec -- npm run test:testerarmy:setup
mise exec -- npm ci --prefix apps/meditation
mise exec -- npm run test:testerarmy:browsers
# Only when no saved ChatGPT login exists:
mise exec -- npm run test:testerarmy:login
mise exec -- npm run test:testerarmy:all
```

The complete command builds the site, runs Dreamer with English/French/German
and feature sheets enabled plus English with sheets disabled, verifies their
coverage union, runs Lucid, Meditation and the site, executes the personas of
the three apps through the saved ChatGPT Pro login, and qualifies the real local
backend. Missing login, failed assertions, missing evidence or changing source fail
the campaign. Authentication stays outside Git.

One compact `tools/e2e/.e2e/full/<campaign>/report.json` references each immutable
child report, command and environment. A failed step keeps the full result red;
the runner continues independent steps so their evidence is still available.

## Focused commands

| Scope | Command | What it exercises |
| --- | --- | --- |
| Dreamer web | `test:e2e:web -- run` (alias of `test:testerarmy`) | Real UI, mocked auth/AI/billing, persistent local preferences and drafts. |
| Dreamer report | `test:e2e:web:report` | Integrity-checks and prints the latest completed TesterArmy report. |
| Lucid | `test:testerarmy:lucid -- run` | Onboarding, sleep safeguards, morning capture, signs/Atlas, exercises, recovery and local progress. |
| Meditation | `test:testerarmy:meditation -- run` | Onboarding, navigation, favourites, playback/resume/completion, history and streak after restart. |
| Marketing site | `test:testerarmy:site -- run` | Generated multilingual pages and interactions; run `docs:build` first. |
| Real local backend | `test:e2e:backend` | Owned disposable Supabase Auth/Postgres/PostgREST: durability, account isolation, offline recovery, server quotas, theme compatibility and Apple-token privacy. |
| Optional hosted test branch | `test:e2e:branch` | Saved free/premium sessions; production and unlisted targets fail before network access. |
| Native Release | `test:testerarmy:mobile -- <dreamer\|lucid\|meditation> <android\|ios> run` | One identified Release and one owned emulator/Simulator: automatically leased with Simlock when `E2E_DEVICE` is unset, or explicitly selected. |

Use `--grep` or `--tag` to select a focused journey, for example:

```sh
mise exec -- npm run test:e2e:web -- run --tag consent
E2E_WORKERS=1 mise exec -- npm run test:testerarmy:meditation -- run --tag persistence
```

The native device and build contract is in the [native matrix](NATIVE-MATRIX.md).
Keep specialized security, concurrency, backend and native isolation controls that
cover failures a UI journey cannot safely reproduce.

## Evidence boundaries

Mock UI passes prove the exercised interface and its local state transitions.
The owned backend separately proves real local persistence/Auth/RLS; it blocks
external AI, OAuth, analytics and billing. See the
[backend qualification](../../doc_web_interne/docs/e2e-backend-qualification.md).
Each backend test keeps a trace.md, but backend bodies drive the raw Playwright
page and Supabase clients, which the trace does not record; the evidence is the
assertion result, the outcome screenshot and the logs. No HTTP token payload is
recorded.

The persistent Supabase branch is optional and excluded from the complete command:
its committed allowlist is empty, so it remains refused until an owned test branch
exists. No account is created to bypass that guard. Native Release runs require
their own compiled candidate and device evidence and are not represented as web
passes. Real microphone/OS permissions, background audio, Store purchase/restore,
production services and deployment remain separate qualification boundaries.
