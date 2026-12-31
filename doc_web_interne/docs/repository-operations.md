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

## Validation and CI

[Validation](validation.md) · [Check selection](../../ci-checks.config.mjs) · [Native backend](e2e-backend-qualification.md)

GitHub Actions decides whether a pull request can merge (check `CI`). Push the
branch, open the pull request, and replay a failed check on any system with the
command its summary gives (`node scripts/ci-checks.mjs run <check>`). No local
run is needed before a push; the hook only refuses secrets, forbidden or
oversized files, and a push straight to `master`.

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
Replay those tests with `npm run test:bugbash:repros`.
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
| Types, lint, performance | `typecheck:app`, `typecheck:tests`, `npx expo lint <paths>`, `lint`; `test:perf` owns performance tests, and a PR runs the two time budgets under `tests/perf` (check `time-budgets`) when app code changes. |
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

[TesterArmy](../../tools/e2e/README.md) · [Simlock](../../tools/e2e/README.md#automatic-simlock-reservation) · [Android](android-release-checklist.md) · [RevenueCat](revenuecat-qa-workflow.md)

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
deployment and commit. A rollback requires a separate decision.

### Vercel (noctalia.vercel.app and dream.noctalia.app)

For the web app, use `npm run web:deploy:prod` with `VERCEL_TOKEN`.
It refuses a commit [GitHub Actions did not pass](validation.md#publier). See [publisher](../../scripts/web-deploy.js).
Use a separate user or container to isolate credentials from dependency scripts.
If interrupted during upload, check the dashboard before retrying.

When upgrading the pinned CLI check that the integrity hash covers the actual
executable and that the CLI supports the pinned Node version. Versions after
65.2.0 may delegate to a separate package or binary.

### Cloudflare Pages (https://noctalia.app)

The Git integration is controlled in the Pages dashboard. Confirm production
branch auto-deploy is disabled and preview branches are set to None. A Git
push cannot apply this setting.

For the site, use `npm run docs:deploy:prod` with `CLOUDFLARE_API_TOKEN` and
`CLOUDFLARE_ACCOUNT_ID`. It has the same guard, then builds and checks the site.
See [publisher](../../scripts/docs-deploy.js).

## Official references

- [Expo documentation](https://docs.expo.dev/llms-full.txt)
- [React Native documentation](https://reactnative.dev/docs/getting-started)
- [TesterArmy with Expo](https://docs.expo.dev/guides/using-e2e/)
