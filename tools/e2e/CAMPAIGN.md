# Complete campaign and focused commands

The overview of the TesterArmy journeys: how to run the complete web campaign, the
command for each scope, and what a pass does and does not prove. Native Release
runs and evidence rules are in the [TesterArmy guide](README.md).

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

The [campaign runner](full-campaign.mjs) includes the built site, all three web apps,
Dreamer’s [locale and feature contexts](campaign-contexts.mjs), personas using
the saved ChatGPT login, and the owned local backend. Keep login data outside Git.
Check each step in `tools/e2e/.e2e/full/<campaign>/report.json`. Independent steps
can succeed after another step has failed.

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
| Native Release | `test:testerarmy:mobile -- <dreamer\|lucid\|meditation> <android\|ios> run` | One identified Release on an [owned target](README.md#automatic-simlock-reservation). Use `E2E_SIMLOCK_PHYSICAL=never` for virtual devices only. |

Use `--grep` or `--tag` to select a focused journey, for example:

```sh
mise exec -- npm run test:e2e:web -- run --tag consent
E2E_WORKERS=1 mise exec -- npm run test:testerarmy:meditation -- run --tag persistence
```

The native device and build contract is in the [native matrix](NATIVE-MATRIX.md).
Keep specialized security, concurrency, backend and native isolation controls that
cover failures a UI journey cannot safely reproduce.

## Evidence boundaries

Mock UI, [local backend](../../doc_web_interne/docs/e2e-backend-qualification.md)
and native Release results have different scopes. Backend traces omit raw Playwright
and Supabase calls. Review the assertions, outcome screenshots and logs.

The optional hosted branch needs an allowlisted test target. Do not create a
replacement account. Physical capture, real billing, production and deployment
each need separate evidence.
