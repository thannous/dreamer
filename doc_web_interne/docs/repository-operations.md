# Repository operations

[Repository rules](../../AGENTS.md) · [App boundaries](../../specs/adr-003-trois-apps-et-code-partage.md) · [Command catalog](../../scripts/list-scripts.js)

## Runtime and prerequisites

Use `scripts/setup_agent_session.sh` for a fresh checkout. Add `--meditation` for
the separate app. Use `mise exec --` when the pinned tools are absent from PATH.
For Expo Go set `NOCTALIA_DISABLE_RC_WEB_STUB=1` to bundle the real RevenueCat web SDK.
See [Android prerequisites](../../scripts/README.md#local-android-prerequisites).

### Local development backend

Production stays production: for daily work on a phone, the Simulator or the web, run a
persistent local backend instead (macOS 14+ on Apple silicon or Linux glibc 2.35+, no Docker):

```sh
mise exec -- node tools/dev-local/dev-local.mjs            # Ctrl-C stops and keeps the data
mise exec -- node scripts/expo-safe-runner.js --profile outputs/dev-local/expo.env start --dev-client --lan --port 8081
mise exec -- node tools/dev-local/check.mjs                # guest and signed-in proof through the real API
```

Use a QA install. A local login can import the guest journal from a personal
install. Local HTTP traffic carries test tokens on the private network.
The local backend uses deterministic AI, test sign-in and device verifiers.
Purchases, provider quality, Google/Apple login and e-mail need separate evidence.
`--reset` destroys local state. To renew one guest, empty only the owned QA
journal and use « Nouvel invité » in Settings.

## Local validation and CI

[Validation](circleci-migration.md) · [Check selection](../../verify-local.config.mjs) · [Native backend](e2e-backend-qualification.md)

`npm run verify:pr -- --plan` previews checks for the committed tree. Fetch
`origin/master` first. Use `npm run verify:pr:status` only when posting the result
to GitHub is intended. An installed hook is local to the clone.

Setting `OPENAI_API_KEY` enables the optional [journey filter](../../tools/e2e/zones.mjs)
which sends the committed code diff and test sources for model review. Leave it
unset to use local selection alone. For a diff over 60 kB, only the files that
local selection does not know are sent.

A PR runs the web journeys of the screens it touches, plus those the filter adds.
An update of `package-lock.json`, `patches/` or the end-to-end lockfile runs every
web journey of the apps it serves, and the first two also run every Jest test.

Before an app release, run `npm run test:bugbash:prerelease` on Dreamer web in
mock mode (the script refuses a production Supabase ref). Each confirmed bug
becomes a failing test under `tools/e2e/tests/bugbash/`, tagged `bugbash`.
`verify:release` runs those tests (`bugbash-repros` / `npm run test:bugbash:repros`).
The exploration launcher retains one receipt per campaign and returns 1 for
observations awaiting triage, or 2 for incomplete exploration. Follow the
[triage procedure](../../tools/e2e/tests/bugbash/README.md); an empty repro suite
does not prove that the exploration was completed.

For a guarded test backend, see [test accounts](test-login.md). Use only
approved test identities. A retired Maestro run does not qualify native login.

## Focused check entry points

Choose one appropriate entry point; these are alternatives, not a sequence:

| Surface | Commands and guide |
| --- | --- |
| Jest | `test:related -- <files>`, `test:file -- <tests>`, `test:changed`, or `npm test` for justified broader coverage; `test:node` and `test:expo` select projects. Use `--watchman=false` when Watchman is blocked. |
| Types, lint, performance | `typecheck:app`, `typecheck:tests`, `npx expo lint <paths>`, `lint`; `test:perf` owns performance tests, and `verify:pr` runs the two time budgets under `tests/perf` (check `time-budgets`) when app code changes. |
| Site | Edit source, then `docs:build` and `docs:check`; the build includes `docs-src/experience/`. Use `docs:dev` and the [single-page loop](../../docs-src/README.md#iterate-quickly-on-one-generated-page); `docs:release-check` is for release-ready work. |
| Backend | `db:contract:check` or `db:contract:check:local`; [owned native stack qualification](e2e-backend-qualification.md) runs on the native Supabase runtime (no Docker); `test:e2e:backend -- --qualify-ti528` adds the TI528 cases to the release gate's browser journeys. |
| Android | `android:gates`, `security:audit:mobile`, and the smallest affected TesterArmy selection (`test:testerarmy:mobile -- <product> android --grep ...`). |

## Styling and Motion

[Styling decisions](../../specs/adr-001-nativewind-vs-uniwind.md) · [Migration](../../specs/uniwind-migration-guide.md)

Migrate a component as a unit. Keep prop colours on the theme. Prefer static
tabs and reserve motion for changes that would otherwise be hard to follow.

## Candidate and QA continuity

[Mobile versions](MOBILE_VERSIONING.md) · [Build counters](mobile-build-version-sync.md)

Before retrying a submission, verify the provider's state. An interrupted
transfer may already have succeeded. For migration drift compare the applied
history, schema and tracked migrations before proposing a repair.

## Native journeys and inspection

[TesterArmy](../../tools/e2e/README.md) · [Simlock](../../tools/e2e/README.md#automatic-simlock-reservation) · [Android](android-expo57-qa-runbook.md) · [RevenueCat](revenuecat-qa-workflow.md)

Keep native generation isolated from other tasks. Confirm the installed
binary, source, signing identity and supported entry points before device work.
On 14 October 2026 the team retired the physical Motorola/Maestro harness.
On 17 October thanh made the Android real voice check optional. Inspection
alone cannot qualify an interaction.

## Requested media

For Higgsfield, check the installed workflow policy and current provider
catalog before submitting. If either is missing, keep preparation local.

## Publishing to production

After an authorized publish, check the affected live pages and record the
deployment and commit. A rollback requires a separate decision: see
[Rolling back](#rolling-back).

### Vercel (noctalia.vercel.app and dream.noctalia.app)

For the web app, use `npm run verify:release` then `npm run web:deploy:prod`
with `VERCEL_TOKEN`. See [publisher](../../scripts/web-deploy.js).
Use a separate user or container to isolate credentials from dependency scripts.
If interrupted during upload, check the dashboard before retrying.

When upgrading the pinned CLI check that the integrity hash covers the actual
executable and that the CLI supports the pinned Node version. Versions after
65.2.0 may delegate to a separate package or binary.

### Cloudflare Pages (https://noctalia.app)

The Git integration is controlled in the Pages dashboard. Confirm production
branch auto-deploy is disabled and preview branches are set to None. A Git
push cannot apply this setting.

For the site, use `npm run verify:release:site` then `npm run docs:deploy:prod`
with `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
See [publisher](../../scripts/docs-deploy.js).

### Supabase (migrations and Edge Functions)

With `SUPABASE_ACCESS_TOKEN` in the environment:

```sh
mise exec -- node scripts/server-deploy.js plan   # reads production, writes nothing
mise exec -- npm run verify:release
mise exec -- node scripts/server-deploy.js prod   # migrations, then every function
```

Read the plan first. `prod` publishes the exact `origin/master` commit that passed
`verify:release`, then reads production again to check it. It refuses, without an
override, when production runs a migration or a function that was never on master:
someone published it from elsewhere, and this publish would erase it. Merge that
work, then start again. Never publish a function or a migration by hand, from the
dashboard or from a branch. See [publisher](../../scripts/server-deploy.js).

- Migrations go first: the functions of the new commit may need them. When a
  migration removes or renames what the running functions use, add
  `--functions-first`, and only merge functions that work before and after it.
- A pending migration older than the newest applied one needs `--include-older`,
  once a replay shows that it gives the same schema when it comes last.
- If a step fails, part of it may be live. Run `plan`, then the same command again.

## Rolling back

Going back is a publication: it needs its own approval. Say what is broken, which
version comes back and what people lose meanwhile. Prefer a fix on master when it
can wait for its checks. Check the live result, then record both versions.

| Surface | Going back | Then |
| --- | --- | --- |
| Web app (Vercel) | Dashboard, project `noctalia`, Instant Rollback. The Hobby plan only offers the previous production deployment. | Vercel stops giving the production domains to new deployments. After the fixed publish, promote it (`vercel promote <url>`), then check `dream.noctalia.app`. |
| Site (Cloudflare Pages) | Dashboard, Deployments, menu of the wanted production deployment, « Rollback to this deployment ». | The next `docs:deploy:prod` replaces it. |
| Mobile JavaScript (EAS Update) | `npx eas-cli@28.5.0 update:rollback <group id>`, with the faulty update, which must be the latest of its runtime version. The update before it comes back, or the JavaScript embedded in the build if there was none. | The next `mobile-release.js update` replaces it. Phones may need two launches. |
| Mobile binary (stores) | Phones already updated: none, submit a higher build number. To stop the spread, use **Halt rollout** in Play Console, even at 100 %: the previous full release is served again (not for the first release of a track). In App Store Connect, pause the phased release; anyone can still download it by hand. | |
| Edge Functions | `node scripts/server-deploy.js rollback <sha> [function...]`, with a commit of master that production ran. | The next `prod` publishes master again. |
| Database | Never backwards. Write a new migration that repairs the schema, and publish it like any other. | |

Before rolling functions back, read the migrations the command lists as kept: the
older code runs against the current schema. If a migration removed what that code
uses, repair forward instead.

Each server publish and rollback saves the functions that production ran, with their
versions and the applied migrations, under `.git/server-deploys/` of the machine that
published. A rollback also overwrites a function that never reached master: its only
other copy may be there.

Data lost or damaged by a migration comes back only from a Supabase backup. A restore
replaces the whole database, including everything written since: stop and ask.

## Official references

- [Expo documentation](https://docs.expo.dev/llms-full.txt)
- [React Native documentation](https://reactnative.dev/docs/getting-started)
- [TesterArmy with Expo](https://docs.expo.dev/guides/using-e2e/)
