# TesterArmy E2E

See [complete campaign and focused commands](CAMPAIGN.md) for the web runner
and [native coverage](NATIVE-MATRIX.md) for Release profiles. TesterArmy became
the default for new journeys on 2026-10-05.

## SDK version notes

What each SDK version changed for this harness is in [SDK-NOTES.md](SDK-NOTES.md), newest
first. Add a section there with each upgrade.

## Upgrading the SDK

Review peer requirements and the installed SDK guidance. Update this isolated
package and lockfile, then pilot collection, a real journey, reporting and cleanup.
[Qualification](qualification.mjs) derives exact SDK pins from the manifest.
Keep existing provider and spending boundaries.

## Dreamer reminder settings diagnostic

Use the [settings diagnostic](manual/dreamer-settings.ts) to inspect dream
reminder and weekly recap switches from a fresh mock guest.

```sh
mise exec -- npm --prefix tools/e2e run diagnostic:settings -- web
E2E_RELEASE_RECEIPT=ANDROID_RELEASE_JSON mise exec -- npm --prefix tools/e2e run diagnostic:settings -- android
E2E_RELEASE_RECEIPT=IOS_RELEASE_JSON mise exec -- npm --prefix tools/e2e run diagnostic:settings -- ios
```

On native, use an identified `mock-persistent` Release and an owned virtual
device with fresh guest data. The diagnostic only completes first launch.

Choose at most one mode. Default navigation is deterministic. `--agent`
discovers settings using the saved QA login. `--replay-only` uses an existing
path for that platform and locale without model calls. `--extract` uses the
QA login to read the values and compares them with the controls.

Inspect `tools/e2e/.e2e/diagnostic-settings/<platform>/<run>/diagnostic.json`
and, on native, `end.json`. Use the qualifying journeys for PR or Release evidence.

## Feature personas (opt-in pilot)

Dreamer’s English goals exercise the French UI with synthetic profiles.
See [persona definitions](dreamer-personas.ts), [web journeys](tests/dreamer-personas.web.e2e.ts)
and [native journeys](tests/dreamer-personas.mobile.e2e.ts). Each goal needs
an observable assertion after the agent acts. Never use a personal journal.

Use an existing ChatGPT Plus/Pro subscription through the SDK's supported login,
after the account owner has chosen that access. No API key or paid gateway is
enabled by installing the dependencies. Authentication stays outside Git:

```sh
cd tools/e2e
E2E_TELEMETRY_DISABLED=1 DO_NOT_TRACK=1 mise exec -- npx e2e login openai
E2E_TELEMETRY_DISABLED=1 DO_NOT_TRACK=1 mise exec -- npx e2e models openai
```

From the repository root, collect without login/model calls, pilot one persona,
then run the suite after the pilot works:

```sh
E2E_PERSONAS=1 E2E_WORKERS=1 E2E_WEB_LOCALE=fr-FR mise exec -- npm run test:testerarmy -- list --tag personas
E2E_PERSONAS=1 E2E_WORKERS=1 E2E_WEB_LOCALE=fr-FR mise exec -- npm run test:testerarmy -- run --tag persona-morning
E2E_PERSONAS=1 E2E_WORKERS=1 E2E_WEB_LOCALE=fr-FR mise exec -- npm run test:testerarmy -- run --tag personas
```

[Model defaults](persona-models.mjs) accept `E2E_PERSONA_MODEL` or
`E2E_PERSONA_ACT_MODEL` for the actor and `E2E_PERSONA_JUDGE_MODEL` for the judge.
Use the run’s own evidence. The browser `collect` command covers the locale
campaign, excluding personas. [Qualification tests](qualification.test.mjs)
check model calls, identity, requested media and cleanup.

Personas cannot establish human usability, physical performance or Store
behavior. Adding a provider route that could see private content requires
owner approval. See the [subscription guide](https://e2e.tester.army/docs/subscriptions).

### Lucid and Meditation personas

See [companion goals](companion-personas.ts) and the [product contract](persona-contract.mjs)
for the allowed agents and native profiles.

```sh
E2E_PERSONAS=1 E2E_WORKERS=1 mise exec -- node tools/e2e/run.mjs lucid web run --tag personas
E2E_PERSONAS=1 E2E_WORKERS=1 mise exec -- node tools/e2e/run.mjs meditation web run --tag personas
# Native: one worker is enforced. Use the product's identified Release receipt.
E2E_PERSONAS=1 E2E_SIMLOCK_PHYSICAL=never E2E_RELEASE_RECEIPT=path/to/release.json \
  mise exec -- node tools/e2e/run.mjs lucid ios run --tag personas
```

Use `lucid-mock` for Lucid and `meditation-local` for bundled Meditation audio.
If running web apps concurrently, give Meditation its own temporary `TMPDIR`:
its cold Metro cache purge must not race another active Metro cache.

### Dreamer native personas with Sol

The 2026-10-20 native campaign (Git history)
records four passing personas on each platform, the exact builds and rerun commands.

First prepare an isolated native project and create its `mock-persistent`
`release.json` with the [native Release runner](#native-release-provenance-and-diagnostic-handoff).
Compile with mock persistence/audio enabled, the standard QA fixtures
(`EXPO_PUBLIC_MOCK_SHOWCASE` unset), and OTA disabled. Reuse an unchanged native
Release after test-only changes: the runner checks both app and native input
hashes, and records build-source and test-source revisions separately.

Collection below makes no model call and needs no device or receipt. For a run,
set an exact available Simulator UDID or dedicated emulator serial plus its AVD
name, and resolve the receipt to that platform's immutable build output:

```sh
E2E_PERSONAS=1 mise exec -- npm run test:testerarmy:mobile -- dreamer ios list --tag personas
E2E_PERSONAS=1 mise exec -- npm run test:testerarmy:mobile -- dreamer android list --tag personas

E2E_PERSONAS=1 \
  E2E_DEVICE=SIMULATOR_UDID E2E_RELEASE_RECEIPT=IOS_BUILD_RUN/release.json \
  mise exec -- npm run test:testerarmy:mobile -- dreamer ios run --install-release --tag persona-morning
E2E_PERSONAS=1 \
  E2E_DEVICE=emulator-5554 E2E_AVD_NAME=Noctalia_Personas_QA \
  E2E_RELEASE_RECEIPT=ANDROID_BUILD_RUN/release.json \
  mise exec -- npm run test:testerarmy:mobile -- dreamer android run --install-release --tag persona-morning
```

After the pilot, replace `persona-morning` with `personas` to run the full selection.
Leave `E2E_WORKERS` unset for native.

## Historical Dreamer UI parity

The migration retained 83 browser cases in 16 families, tightened quota checks
and standardized the Europe/Paris timezone. The former Playwright suite was
removed on 2026-10-21 (#529). Preserve the historical result when a product
change supersedes an assertion.

Use [traced tests](traced-parity-test.ts) and [shared web actions](web-journeys.ts).
Raw Playwright actions lack the SDK trace and masking. Move a legacy
`surfaceOf()` interaction only after its replacement journey passes.
The [parity fixture](web-parity-fixtures.ts) allows slow first renders because
a fresh Linux locale build once spent 57 seconds compiling its first bundle.

Cases requiring French or German use actual locale contexts, including
`navigator.language`, `Intl` and `Accept-Language`, through `E2E_WEB_LOCALE`.
Other locale cases are skipped with the exact rerun instruction, never counted
as passed. Four commands jointly qualify all cases:

```sh
EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED=true E2E_WEB_LOCALE=en-US mise exec -- node tools/e2e/run.mjs dreamer web run
EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED=true E2E_WEB_LOCALE=fr-FR mise exec -- node tools/e2e/run.mjs dreamer web run --tag locale-fr-FR
EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED=true E2E_WEB_LOCALE=de-DE mise exec -- node tools/e2e/run.mjs dreamer web run --tag locale-de-DE
EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED=false E2E_WEB_LOCALE=en-US mise exec -- node tools/e2e/run.mjs dreamer web run --grep 'feature sheets stay disabled when switched off'
```

Set `E2E_WEB_PORT` to pin the web port. The [campaign contexts](campaign-contexts.mjs)
define the four selections used by the release check.

Two historical selectors changed with responsive navigation: Today exposes a
back button on desktop and a tab on mobile, while Journal uses its visible
navigation ID. The reading-content assertion now requires substantive text
across words instead of requiring one twenty-character word, which the mock
French copy never contains. Remaining transcript, questions, symbols, state,
geometry and action assertions are retained. Results cover the mock browser UI only.

## Dreamer native recovery journeys

Run `npm run release:simulators` for one managed candidate. The `--suites all`
option adds production-profile and local-backend coverage. See
[simulator tests](../../doc_web_interne/docs/tests-simulateurs.md) and the
[native journey runbook](native-journeys.md) for commands, stack locking,
gesture timing and platform cleanup. The historical composite campaign
excluded iOS speech. File recognition does not qualify physical capture.

## Android release evidence

TesterArmy replaced Maestro for Android on 2026-10-14. Build with
`E2E_BUILD_PROFILE=production-apk` and run the complete suite.

```sh
E2E_DEVICE=emulator-5554 E2E_RELEASE_RECEIPT=ANDROID_BUILD_RUN/release.json \
  mise exec -- npm run test:testerarmy:mobile -- dreamer android run --install-release
```

Set `QA_ANDROID_RELEASE_APK` to the candidate APK and `QA_ANDROID_VERSION_CODE`
if overriding the configured version. Run `npm run android:gates:strict`.
The [gate tests](../../scripts/check-android-release-gates.test.js) check the
unfiltered report, commit, installed binary and artifact integrity.

These journeys stay offline. See the [manual voice checklist](../../doc_web_interne/docs/android-release-checklist.md#checklist-manuelle-voix)
and [RevenueCat Test Store workflow](../../doc_web_interne/docs/revenuecat-qa-workflow.md).
The owner made the voice check optional on 2026-10-17.

## Native Release provenance and diagnostic handoff

Keep the original source and build identities for historical evidence.
Reuse a compatible project or generate one in the isolated checkout after
SDK and profile checks (`prebuild --no-install`). Do not regenerate another
task’s project. A local build request grants no authority to erase personal
data, change access, add a provider, run EAS builds or publish.

`run.mjs <product> <platform> build` needs an existing native project.
Use Java 17 and the Android SDK, or Xcode with Pods and a Simulator build.
See the [Release contract](native-release.test.mjs) for accepted build commands
and embedded bundle checks.

### Automatic Simlock reservation

Without `E2E_DEVICE`, a native run leases a Simlock device and installs
the identified Release. iOS uses Simulators. On Android the default
`E2E_SIMLOCK_PHYSICAL=auto` tries a free enrolled fleet phone before an
emulator. Use `never` for virtual devices only or `only` for an authorized fleet
phone. Never supply a phone serial as `E2E_DEVICE`. Leave personal devices alone.

The [lease checks](simlock-native.test.mjs) cover existing apps, device identity,
fallback, lost leases and confirmed release. Journeys that change device-wide
settings skip on a phone. Keep `simlock-lease.json`, `simlock-release.json`
and the final `end.json` together.

```sh
E2E_RELEASE_RECEIPT=PATH_TO_IOS_RELEASE_JSON \
  mise exec -- npm run test:testerarmy:mobile -- dreamer ios run --grep 'onboarding'
E2E_RELEASE_RECEIPT=PATH_TO_ANDROID_RELEASE_JSON \
  mise exec -- npm run test:testerarmy:mobile -- dreamer android run --grep 'onboarding'
```

The configured machine uses `~/Projects/infra-ops/simlock-pilot/simlock`; on
another machine use `E2E_SIMLOCK_BIN` or a `simlock` executable on `PATH`.
Optional `E2E_SIMLOCK_MODEL` and `E2E_SIMLOCK_OS` select an installed catalog
entry; `E2E_SIMLOCK_TIMEOUT_SECONDS` bounds the wait (default 180), and
`E2E_SIMLOCK_NO_WAIT=1` refuses when capacity is unavailable. The pool resets
devices on release, so never place personal data or unique evidence there.

Use the [lease-aware shim](simlock-driver.mjs) for device commands. The private
Android emulator server is shared across leases. A queued reservation may still
be granted after a client disconnects. Interrupt the runner and let it release
its grant or time out. Killing the queued holder can tie up the pool for the
lease lifetime.

Before reserving on the Mac mini, follow
`~/Projects/infra-ops/storage-guard/AGENT_RULES.md`: scan, register the campaign
with an honest device/build budget, and finish it afterward. The runner does not
register that storage campaign automatically.

Set `E2E_DEVICE` for an owned emulator or Simulator outside the pool.
Prefer an unambiguous Simulator UDID. `list`, `build`, `inspect` and `mcp`
do not auto-reserve a device. A lease does not establish app identity.

Example from an isolated checkout with an existing Android project:

```sh
EXPO_NO_DOTENV=1 EXPO_OFFLINE=1 E2E_BUILD_PROFILE=production-apk \
  EXPO_PUBLIC_MOCK_MODE=false EXPO_PUBLIC_MOCK_PERSISTENCE=false \
  EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED=true \
  E2E_BUILD_COMMAND='["./gradlew",":app:assembleRelease","--no-daemon"]' \
  E2E_RELEASE_BINARY=android/app/build/outputs/apk/release/app-release.apk \
  mise exec -- node tools/e2e/run.mjs dreamer android build
E2E_DEVICE=emulator-5554 E2E_AVD_NAME=MyDedicatedQA \
  E2E_RELEASE_RECEIPT=tools/e2e/.e2e/dreamer-android/BUILD_RUN/release.json \
  mise exec -- node tools/e2e/run.mjs dreamer android run --install-release
```

Point `JAVA_HOME` at Java 17. Replace `BUILD_RUN` with the exact receipt
directory from your build. A test-only change may reuse an unchanged candidate.
New app or native inputs require a rebuild. The [qualification suite](qualification.test.mjs)
checks profile isolation against the real [Metro configuration](https://metrobundler.dev/docs/configuration/#cacheversion).

An explicit virtual target requires `--install-release` to install. For an
existing installation the runner checks identity. Under the
[diagnostic policy](GUARD-FAILURE-MODEL.md), failed identity cannot yield
a qualified result even if the UI test runs.

For mock profiles load `.env.mock` or `.env.lucid.mock` through
`E2E_BUILD_ENV_FILE`. Pass persistence, audio and feature flags explicitly. Lucid
Simulator persistence journeys require the existing entitlements and ad hoc local
signing (`CODE_SIGNING_ALLOWED=YES`, `CODE_SIGN_IDENTITY=-`); retain the signature
verification in the receipt. This is not a Store candidate.

### Android memory snapshots

With the matching mock Release receipt, run one journey per Simlock emulator.
Use the installed API level from the catalog (36 or 37.0 on the test host).

```sh
E2E_RELEASE_RECEIPT=PATH_TO_RELEASE_JSON E2E_SIMLOCK_PHYSICAL=never \
  E2E_SIMLOCK_MODEL="Pixel 9" E2E_SIMLOCK_OS=36 E2E_ANDROID_MEMORY=1 \
  mise exec -- node tools/e2e/run.mjs meditation android run --grep 'plays a bundled session'
```

For `dreamer` select `sleep sound keeps its timer`. For `lucid` select
`completes its local plan`. The [probe](test-support/android-memory.ts) writes
three snapshots each on the active screen, after Home and after returning under
`android-memory/` in the run directory. Check process state, installation hash
and clean release of the lease. A service playing audio can remain active after
Home. Missing counters are unknown. Total PSS and RSS are diagnostic values,
distinct from Android vitals' seven-day assessment of daily P90s.

For [Journal concurrency](tests/dreamer.categorization.mobile.e2e.ts), compile
`mock-persistent` with `EXPO_PUBLIC_MOCK_CATEGORIZATION_DELAY_MS=30000`.
See [native profile coverage](NATIVE-MATRIX.md).

For a focused browser run use `mise exec -- npm run test:testerarmy -- run --grep 'account allowance'`.
The [Lucid visual inspection](manual/lucid-visual-journey.mjs) runs from a browser
REPL. Use [the native suite](tests/lucid.mobile.e2e.ts) to qualify native Lucid.

## Complete verdict and immutable evidence

Keep the run folder under `tools/e2e/.e2e/<product>-<platform>/`. The
[qualification checks](qualification.test.mjs) cover immutable output,
source and installed identity, setup order, traces, media and cleanup.
Use `qualification.json` for the SDK result and `end.json` for the final verdict.

Keep one canonical output. Share only the relevant media, source, build, device,
verdict and rerun command. Recheck integrity after transfers or suspected
corruption. Keep private data local. A recorded `hostStalls` gap can explain
a timeout. Investigate on a quiet host while preserving the original failure.

For a browser campaign set one unique `E2E_CAMPAIGN_ID` on every invocation,
then run `node tools/e2e/run.mjs <product> web collect` locally.
Use `--shard <index>/<total>` to split one context. Use the resulting
`campaign.json` for the passed union. Skips, exclusions and missing slices
do not establish coverage. Start and end snapshots detect persistent changes
but can miss a mutation restored between them.

The site's release check uses four sequential [SDK shards](https://e2e.com/docs/ci).
Each batch holds the fleet lock through teardown. Local Macs with at least
16 cores and 64 GiB can admit two heavy jobs and one light check from
separate verifications. Either heavy slot can take a build, an app PR
gate (up to twelve browser workers) or a site shard (up to four workers).
Each can use the next available slot regardless of arrival order. Two
shards, two builds or two app gates cannot run together.
The light slot takes TesterArmy type checking or a PR gate whose diff
requires no browser. The gate runs its selector
again and fails if a browser is now required.

On this Mac profile, the Dreamer and Lucid mock web servers started by
the PR gate share four Metro transform workers by default. A single
lane, including the smoke suite, gets all four. Two parallel lanes
get two each. The SDK's browser worker budget is separate.

On any machine with four cores or more, the PR gate has at least four
browser workers. Its two lanes share them, three for the English pass
on four cores. `E2E_WORKERS` replaces that budget.

Alongside browsers, the build slot can also take one PR batch if every
check opts in with `shareBuild`. Up to four run at a time, longest
median duration first when local timings are available. History only
affects the order. Each check keeps its own result.
The changed Jest suites still follow that batch and use the same build
slot with at most three workers while browsers run. A solo PR keeps its
normal parallelism. Timing tests and installations remain exclusive.

Joining a running job requires normal memory pressure and six idle cores
over 150 ms (two for light checks). When the CPU is busy, a job can start
alone. Each arrival samples the load again. Missing readings, elevated
memory pressure, unknown commands and older exclusive locks prevent
sharing. Set `VERIFY_LOCAL_SERIAL=1` to serialize a run.
The verifier can give live PRs in the same verification directory up to two
minutes of priority across a release. A site build or shard can request
admission while every such PR holds the app slot. A running test
is never suspended.
A long test or a job using the previous verifier can still hold up a PR.
`npm run test:verify-local` exercises these locks on Macs with `flock`
and as part of Linux native qualification.

On a PR, both app gates run before the site build rewrites tracked assets.
This keeps the checkout clean for the [journey filter](journey-passes.mjs).
When a follow-up fixes one journey, the filter can reuse a previous pass
for an unchanged journey only on the same merge-base tree, with matching
inputs, product, locale and feature flags. It checks the source commit
again. Missing evidence, a changed checkout, an open failure on the same
commit or `npm run verify:pr -- --force` makes the gate run those tests.
The smoke suite and release never use individual journey passes.

After the final browser group exits, the verifier runs
`node tools/e2e/run.mjs site web collect` in the same isolated copy. This
step lists tests and validates evidence without requesting the heavy lock
or another PR turn. It can overlap another job's CPU and disk use. The
verifier still waits for collection and rejects a failed or interrupted run.

On an isolated Mac with at least 16 cores, 64 GiB and spare capacity, a
site release can run two shards under one exclusive fleet lock with three
workers each. Both finish before the next pair. A failed or missing receipt
blocks collection. With pressure or `VERIFY_LOCAL_SERIAL=1`, automatic Mac
budgets use one shard at a time with up to four workers on large machines. Standalone runs (including manual
`--shard`) still default to half the logical cores, up to eight.
CI defaults to one. Set `E2E_WORKERS` to compare budgets.
Every site journey gets an isolated browser context, even within one
file. Keep site tests independent of worker-local
state and shared hooks. Collection checks the four shard identities, the
source and generated assets, and the complete unfiltered SDK inventory.
A missing, repeated, failed or skipped case prevents a passing verdict.
Standalone `npm run test:testerarmy:site` still runs the entire site in one go.

The dictionary has 259 entries plus the tiger, which has its own journey.
Every run of the complete site checks all 1,554 generated documents for
those entries. It checks each canonical URL, title, interpretation, three
readings, artwork configuration and app or guide destinations locally.
It never signs in or visits the store. A missing entry or duplicate URL
fails discovery. A missing document or invalid reading fails its batch.

Twelve examples cover the reading variants, longest headings and known
artwork regressions. Each starts in its own browser context and tests the
actual desktop and phone layouts, consent, deep links, three choices and
reduced motion. Other unchanged entries are fetched in batches from that
origin and parsed without running their scripts. The original 36 Atlas
entries retain their text, FAQ and structured data checks. Eight examples
also test keyboard navigation, animations and the fixed navigation on a
phone. The historical illustration lots check their six sets of names and
routes and exercise a rotating language sample alongside French. The boat
also keeps its English visit and the German masked highlights at 14 seconds.

New paths, changed markup, long unbroken words and changes outside the
selected prose paragraphs get their own browser visits. Plain text in simple
paragraphs, leads and scene excerpts can share a visit. Only the current build
stamp on the five known stylesheets and scripts is normalized. Each pack
includes the byte hashes of the scripts and stylesheets its six pages load.
The [profile](site-pack-profile.ts) follows static imports, re-exports and
literal lazy imports. A changed stylesheet used only by pricing and comparison
pages leaves the symbol groups intact. A change to a script used by a subset
of symbols expands those packs. A missing dependency, CSS import or computed
module path requires individual visits for the affected packs. Fonts, media,
the generator and the common tooling still apply to all packs. The pricing,
comparison and other independent journeys remain in the campaign.
A plain SDK list without a site snapshot shows
the conservative full inventory. The release collector lists against the
same generated site as the four shards. Each shard retains a hashed
`symbol-pages-<id>.json` per completed group with the visited entry and the
paths actually checked. Collection matches them to the browser visits and
all six generated paths per catalogue entry, refusing omissions, duplicates
and missing file hashes. Detached checks
cannot detect a rendering problem specific to an individual text edit.
A direct `--grep` restores individual visits for selection by name.
Use `E2E_SITE_ALL_LOCALES=1` for exhaustive rendering.

[The reference](site-pack-reference.json) records the six generated pages
per symbol and shared inputs from a full interaction run. Missing shared inputs
or changes to the common resources, generator, preview server or dependency
locks restore the full journeys. The runner never updates the reference or reuses
a test verdict. To refresh after an exhaustive four-shard campaign, check
the successful collection and matching revision, then review the output
of `node tools/e2e/site-pack-profile.ts <path-to-source-start.json>` on that
checkout before replacing the reference.

The symbol journeys read the generated HTML for every translation. They
exercise the shared layout at both widths on representative French pages and check
the longest translated heading in each other language. The 37-page Atlas
series also renders a sample of each FAQ variant per language. A translation
with missing or different styles, script tags, body or article tags, or hero
picture markup (except translated alt text) gets both real visits. Language
switching, search and other locale-specific interactions still use the browser.
Detached HTML checks cannot detect a layout problem specific to one translation.
For changes to localized styles or font metrics, render every translation at
both widths after building the docs:

```sh
E2E_SITE_ALL_LOCALES=1 npm run test:testerarmy:site -- run
```

`npm run test:testerarmy:guards` exercises observed failure modes with public
synthetic fixtures, without starting an engine or device. These controls supplement
real journeys and never establish application or physical qualification.

The optional [PR decision filter](decision-verdict.mjs) uses `OPENAI_API_KEY`
when configured. Keep a provider barrier when replay must make no model calls.
A cache miss alone cannot enforce this. Retain relevant backend and local
checks until a reviewed replacement passes. When a diff is over 60 kB, the
filter reads only the files that no [zone](zones.mjs) names. An updated
lockfile or patch runs every journey of its apps, whatever the filter
answers (`DEPENDENCIES`).

## agent-device inspection and live exploration

Use the [local package](package.json) for the matching device driver.
Consult `help workflow` or `help debugging` for that version.

```sh
mise exec -- npm run test:testerarmy:doctor   # e2e doctor: config, browser, models
E2E_DEVICE=emulator-5554 mise exec -- node tools/e2e/run.mjs dreamer android doctor   # agent-device, toolchain, device
mise exec -- npm run agent-device:doctor   # agent-device daemon only
E2E_DEVICE=emulator-5554 E2E_RELEASE_RECEIPT=ANDROID_BUILD_RUN/release.json mise exec -- npm run agent-device:inspect -- dreamer android
E2E_DEVICE='iPhone 17e' E2E_RELEASE_RECEIPT=IOS_BUILD_RUN/release.json mise exec -- npm run agent-device:inspect -- dreamer ios
E2E_DEVICE='iPhone 17e' E2E_RELEASE_RECEIPT=IOS_BUILD_RUN/release.json mise exec -- npm run agent-device:mcp -- dreamer ios
```

Replace `dreamer` with `lucid` or `meditation` to select that app. From
`apps/meditation`, with the same explicit `E2E_DEVICE` and `E2E_RELEASE_RECEIPT`,
use `npm run agent-device:inspect -- android` or `npm run agent-device:mcp -- ios`.
Supply the exact receipt for the installed binary. The flag
`--release-receipt <path>` also works after the platform. Keep the build
output available. Inspection captures the initial UI tree and a PNG.
It does not qualify a journey.

For live inspection, open the MCP session, call `observe` for nodes and
use `run_code` to check a destination assertion. Close the session before
running a test. Keep device ownership checks in place. Turn a reproduced
defect into a TesterArmy journey. The separate physical iPhone workflow
requires pairing, Developer Mode and runner signing.

Limit a run with `--max-failures <n>` or `--max-duration <ms>`.
Inspect `failure-limit` and `time-limit` skips before deciding what remains.

## Red runs, liveness and interrupted campaign evidence

Inspect `sdk.log` and the failure digest in stderr. Terminal heartbeats
show elapsed time only. The digest identifies the failing test, code and
`trace.md` without quoting user content.
`verify:pr` and `verify:release` delete their isolated copy when they end, traces
included: the digest's codes and lines remain in the terminal. Keep the copy with
`VERIFY_LOCAL_KEEP_FAILED=1` or by rerunning the same command with `-- --keep`
(`verify:pr`, `verify:release` or `verify:release:site`), or rerun the check in the
main checkout, for example `npm run test:e2e:parcours` / `test:e2e:smoke` for the
PR gate.

After interruption, `web collect` writes `campaign-incomplete.json`
for missing evidence. Retain partial reports and media for diagnosis.

## Physical iPhone Apple Sandbox billing

The opt-in `run-iphone-sandbox-local.mjs` uses the existing developer-signed app on an owned
physical iPhone. It does not install/reset the app or change macOS security settings.
Configure the ignored `.env.ios-sandbox.local` from `.env.ios-sandbox.example`, retaining the
existing signed runner, device/account identity and private evidence/preflight. Start the
canonical local Metro profile before `--check` or a run; `--list` needs no device/Metro.

```sh
mise exec -- node tools/e2e/run-iphone-sandbox-local.mjs --check
mise exec -- node tools/e2e/run-iphone-sandbox-local.mjs --list --grep 'restores receipt'
mise exec -- node tools/e2e/run-iphone-sandbox-local.mjs --grep 'restores receipt'
```

An explicit `--grep` is required. One worker and zero retries cannot be overridden through
this wrapper. Fresh purchases also require `--allow-sandbox-purchase`; verify the actual
Apple test-only/no-charge sheet and expected account before physical confirmation. The
native sheet may be absent from the app accessibility tree. Resume an already completed
purchase with the continuation test; do not tap Buy again to check it. Original failures,
human steps and continuation passes stay distinct evidence.

See the [reusable iOS runbook](../../doc_web_interne/docs/revenuecat-qa-workflow.md#ios-physique--réutiliser-la-préparation-sandbox)
and the dated qualification (Git history).
This developer-client proof does not qualify Release/TestFlight or production delivery.

A purchase continuation requires `--resume-attempt <id>` within 15 minutes
and an attempt-bound `purchase-attestation.json`. See the private fields
in the runbook. Run `mise exec -- node --test tools/e2e/iphone-sandbox-guards.test.mjs`
to check stale-evidence and unsafe-device cases without a phone.

### PR #633 collection native qualification

Use the `pr633-collection` tag on an identified `mock-persistent` Release.
The [collection journey](tests/dreamer.collection.mobile.e2e.ts) checks the
single-tap transition. Inspect the screenshots and verify the full 720 px
source through the native cache or image-decoder trace. An accessible
wrapper alone does not establish that the artwork loaded.
